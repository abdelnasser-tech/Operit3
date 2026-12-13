// ignore_for_file: file_names

import 'dart:async';

import '../../data/preferences/SystemSettings.dart';
import '../../data/preferences/SystemSettingsStore.dart';
import '../bridge/ProxyCoreRuntimeBridge.dart';
import '../logging/ClientLogger.dart';
import '../proxy/generated/CoreProxyClients.g.dart';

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
        try {
          await _clients.servicesRuntimeHostInteractionService
              .sendSystemNotification(
                title: schedule.title.isEmpty
                    ? 'Scheduled automation'
                    : schedule.title,
                message: schedule.prompt,
                chatId: null,
              );
          fired++;
        } catch (error, stackTrace) {
          ClientLogger.e(
            'scheduled automation notification failed id=${schedule.id}',
            tag: 'Scheduler',
            error: error,
            stackTrace: stackTrace,
          );
        }
      }
      return fired;
    } finally {
      _checking = false;
    }
  }
}
