// ignore_for_file: file_names

import 'dart:async';

import '../../data/preferences/SystemSettings.dart';
import '../../data/preferences/SystemSettingsStore.dart';
import '../bridge/ProxyCoreRuntimeBridge.dart';
import '../logging/ClientLogger.dart';
import '../proxy/generated/CoreProxyClients.g.dart';
import '../proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// Fires scheduled automations while the app process is alive.
///
/// AndroidHarness scheduled automations: once, daily, hourly, and
/// manual, with pause, resume, and cancel, and no double-send. The
/// no-double-send rule is enforced by recording lastFiredAtMs and
/// persisting it before the notification is sent, so a restart or a
/// second timer tick in the same slot cannot fire again. With
/// background keep-alive on, the process stays alive to fire.
class ScheduledAutomationService {
  ScheduledAutomationService({GeneratedCoreProxyClients? clients})
    : _clients =
          clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  static final ScheduledAutomationService instance =
      ScheduledAutomationService();

  final GeneratedCoreProxyClients _clients;
  Timer? _timer;
  bool _checking = false;

  /// Starts the once-a-minute due check. Safe to call repeatedly.
  void initialize() {
    if (_timer != null) return;
    unawaited(SystemSettingsStore.instance.load().then((_) => checkNow()));
    _timer = Timer.periodic(const Duration(minutes: 1), (_) {
      unawaited(checkNow());
    });
  }

  void dispose() {
    _timer?.cancel();
    _timer = null;
  }

  /// Fires every schedule due at [now]. Returns how many fired.
  Future<int> checkNow({DateTime? now}) async {
    if (_checking) return 0;
    _checking = true;
    try {
      final at = now ?? DateTime.now();
      final settings = await SystemSettingsStore.instance.load();
      final due = settings.schedules
          .where((schedule) => schedule.isDue(at))
          .toList(growable: false);
      if (due.isEmpty) return 0;
      // Record the fire first, then notify. If sending fails, the
      // slot is still consumed, which is the no-double-send rule.
      final updated = <ScheduledAutomation>[
        for (final schedule in settings.schedules)
          due.any((item) => item.id == schedule.id)
              ? schedule.copyWith(
                  lastFiredAtMs: at.millisecondsSinceEpoch,
                  snoozedUntilMs: 0,
                  enabled: schedule.kind == ScheduleKind.once
                      ? false
                      : schedule.enabled,
                )
              : schedule,
      ];
      await SystemSettingsStore.instance.save(
        settings.copyWith(schedules: updated),
      );
      var fired = 0;
      for (final schedule in due) {
        if (await _fire(schedule)) fired++;
      }
      return fired;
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
  }

  /// Delivers one fired schedule by its action. Execute in chat sends
  /// the prompt as a user message in the current chat, creating one
  /// when none is current, and falls back to a notification carrying
  /// the prompt when sending fails so nothing is silently lost.
  Future<bool> _fire(ScheduledAutomation schedule) async {
    final title = schedule.title.isEmpty
        ? 'Scheduled automation'
        : schedule.title;
    try {
      if (schedule.action == ScheduleAction.executeInChat) {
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
        return true;
      }
      await _clients.servicesRuntimeHostInteractionService
          .sendSystemNotification(
            title: schedule.action == ScheduleAction.reminder
                ? 'Reminder: $title'
                : title,
            message: schedule.prompt,
            chatId: null,
          );
      return true;
    } catch (error, stackTrace) {
      ClientLogger.e(
        'scheduled automation fire failed id=${schedule.id}',
        tag: 'Scheduler',
        error: error,
        stackTrace: stackTrace,
      );
      if (schedule.action == ScheduleAction.executeInChat) {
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
