// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';

import '../../data/preferences/SystemSettings.dart';
import '../../data/preferences/SystemSettingsStore.dart';
import '../bridge/ProxyCoreRuntimeBridge.dart';
import '../logging/ClientLogger.dart';
import '../proxy/generated/CoreProxyClients.g.dart';
import '../proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// Scheduled automations backed by native exact alarms.
///
/// Definitions live in Dart settings. Every change syncs to native
/// code, which arms exact alarms, unique WorkManager work and a boot
/// receiver. Schedules fire at the exact time with the process dead
/// and after reboot, as agent execution in a background chat, not as
/// a notification. Missed slots catch up once, catch up all, or
/// skip, per schedule. Unacknowledged deliveries retry. Manual
/// schedules fire from Run now. No slot fires twice: native code
/// persists the next slot before dispatch and dedups delivery ids.
/// Force-stop is the one Android state nothing can wake from until
/// the app is opened once, which re-arms everything.
class ScheduledAutomationService {
  ScheduledAutomationService({GeneratedCoreProxyClients? clients})
    : _clients =
          clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  static final ScheduledAutomationService instance =
      ScheduledAutomationService();

  final GeneratedCoreProxyClients _clients;
  Timer? _timer;
  bool _checking = false;

  static const MethodChannel _triggerChannel = MethodChannel(
    'operit/background_triggers',
  );

  /// Syncs definitions to native alarms and keeps them synced.
  /// Safe to call repeatedly. Native code owns timed firing, so this
  /// timer never fires a slot itself and cannot double-fire.
  void initialize() {
    if (_timer != null) return;
    unawaited(syncToNative());
    _timer = Timer.periodic(const Duration(minutes: 1), (_) {
      unawaited(syncToNative());
    });
  }

  /// Pushes every schedule definition to native exact alarms.
  Future<int> syncToNative() async {
    try {
      final settings = await SystemSettingsStore.instance.load();
      final armed = await _triggerChannel.invokeMethod<int>(
        'syncScheduler',
        <String, Object?>{
          'schedules': jsonEncode(<Map<String, Object?>>[
            for (final schedule in settings.schedules) schedule.toJson(),
          ]),
        },
      );
      return armed ?? 0;
    } catch (error, stackTrace) {
      ClientLogger.e(
        'scheduler native sync failed',
        tag: 'Scheduler',
        error: error,
        stackTrace: stackTrace,
      );
      return 0;
    }
  }

  void dispose() {
    _timer?.cancel();
    _timer = null;
  }

  /// Re-arms native alarms from current definitions. Timed firing is
  /// native, with the process dead and after reboot, so there is no
  /// Dart due check to double-fire a slot. Returns schedules armed.
  Future<int> checkNow({DateTime? now}) async {
    if (_checking) return 0;
    _checking = true;
    try {
      return await syncToNative();
    } finally {
      _checking = false;
    }
  }

  /// Fires one schedule now, whatever its kind. Manual schedules and
  /// the Scheduler panel Run now button use this. Records the fire
  /// first, same no-double-send rule as timed firing.
  Future<bool> runNow(String scheduleId) async {
    final settings = await SystemSettingsStore.instance.load();
    final schedule = settings.schedules
        .where((item) => item.id == scheduleId)
        .firstOrNull;
    if (schedule == null) return false;
    final at = DateTime.now();
    await SystemSettingsStore.instance.save(
      settings.copyWith(
        schedules: <ScheduledAutomation>[
          for (final item in settings.schedules)
            item.id == scheduleId
                ? item.copyWith(
                    lastFiredAtMs: at.millisecondsSinceEpoch,
                    snoozedUntilMs: 0,
                    enabled: item.kind == ScheduleKind.once
                        ? false
                        : item.enabled,
                  )
                : item,
        ],
      ),
    );
    unawaited(syncToNative());
    return _fire(schedule);
  }

  /// Snoozes a reminder: it fires again after [minutes], once.
  Future<void> snooze(String scheduleId, {int minutes = 10}) async {
    final settings = await SystemSettingsStore.instance.load();
    final until = DateTime.now().add(Duration(minutes: minutes));
    await SystemSettingsStore.instance.save(
      settings.copyWith(
        schedules: <ScheduledAutomation>[
          for (final item in settings.schedules)
            item.id == scheduleId
                ? item.copyWith(
                    snoozedUntilMs: until.millisecondsSinceEpoch,
                    enabled: true,
                  )
                : item,
        ],
      ),
    );
    await syncToNative();
  }

  /// Marks a schedule done: clears any snooze, records done time,
  /// and disables once schedules. Recurring schedules stay enabled
  /// for their next slot.
  Future<void> markDone(String scheduleId) async {
    final settings = await SystemSettingsStore.instance.load();
    final at = DateTime.now();
    await SystemSettingsStore.instance.save(
      settings.copyWith(
        schedules: <ScheduledAutomation>[
          for (final item in settings.schedules)
            item.id == scheduleId
                ? item.copyWith(
                    doneAtMs: at.millisecondsSinceEpoch,
                    snoozedUntilMs: 0,
                    enabled: item.kind == ScheduleKind.once
                        ? false
                        : item.enabled,
                  )
                : item,
        ],
      ),
    );
    await syncToNative();
  }

  /// Executes one schedule in chat now. Every action executes the
  /// agent. Notify and reminder also post a notification. A send
  /// failure posts the prompt as a notification so nothing is lost.
  Future<bool> _fire(ScheduledAutomation schedule) async {
    final title = schedule.title.isEmpty
        ? 'Scheduled automation'
        : schedule.title;
    try {
      {
        var chatId = await _clients.chatRuntimeHolderMain
            .currentChatIdFlow()
            .first;
        chatId ??= await _clients.chatRuntimeHolderMain.createNewChat(
          setAsCurrentChat: true,
          sourceChatId: null,
          parentChatId: null,
          workspaceId: null,
          input: null,
        );
        await _clients.chatRuntimeHolderMain.sendUserMessage(
          promptFunctionType: core_proxy.PromptFunctionType.chat,
          participantId: null,
          chatIdOverride: chatId,
          messageText: schedule.prompt,
          proxySenderNameOverride: null,
          chatProviderIdOverride: null,
          chatModelIdOverride: null,
          attachments: const <core_proxy.AttachmentInfo>[],
          replyToMessage: null,
          turnOptions: const core_proxy.ChatTurnOptions(
            persistTurn: true,
            notifyReply: null,
            hideUserMessage: false,
            disableWarning: false,
            continuation: null,
            chatInputSubmitRequestedHandled: true,
          ),
        );
        if (schedule.action != ScheduleAction.executeInChat) {
          await _clients.servicesRuntimeHostInteractionService
              .sendSystemNotification(
                title: schedule.action == ScheduleAction.reminder
                    ? 'Reminder: $title'
                    : title,
                message: schedule.prompt,
                chatId: chatId,
              );
        }
        return true;
      }
    } catch (error, stackTrace) {
      ClientLogger.e(
        'scheduled automation fire failed id=${schedule.id}',
        tag: 'Scheduler',
        error: error,
        stackTrace: stackTrace,
      );
      {
        try {
          await _clients.servicesRuntimeHostInteractionService
              .sendSystemNotification(
                title: title,
                message: schedule.prompt,
                chatId: null,
              );
          return true;
        } catch (_) {
          return false;
        }
      }
      return false;
    }
  }
}
