import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/SystemSettings.dart';
import 'package:operit2/l10n/generated/app_localizations_en.dart';
import 'package:operit2/ui/features/chat/components/part/ThinkToolsXmlNodeGrouper.dart';
import 'package:operit2/ui/features/settings/models/SettingsModels.dart';

/// Consumers wired after the settings categories landed: scheduler
/// actions with snooze and done, floating saved window state, tool
/// collapse read-only classification, and settings search by
/// individual control name.
void main() {
  group('scheduler action, snooze, done', () {
    final base = ScheduledAutomation(
      id: 'a',
      title: 'Water',
      prompt: 'Drink water',
      kind: ScheduleKind.daily,
      hour: 9,
      minute: 0,
      action: ScheduleAction.reminder,
    );

    test('round trips action, snooze, and done', () {
      final original = base.copyWith(snoozedUntilMs: 123, doneAtMs: 456);
      final restored = ScheduledAutomation.fromJson(original.toJson());
      expect(restored.action, ScheduleAction.reminder);
      expect(restored.snoozedUntilMs, 123);
      expect(restored.doneAtMs, 456);
    });

    test('execute in chat action round trips', () {
      final original = base.copyWith(action: ScheduleAction.executeInChat);
      expect(
        ScheduledAutomation.fromJson(original.toJson()).action,
        ScheduleAction.executeInChat,
      );
    });

    test('interval and cron schedules round trip with native options', () {
      final interval = base.copyWith(
        kind: ScheduleKind.interval,
        intervalSeconds: 45,
        exact: true,
        missedPolicy: 'catch_up_all',
        maxCatchUp: 3,
        retryCount: 0,
      );
      final restored = ScheduledAutomation.fromJson(interval.toJson());
      expect(restored.kind, ScheduleKind.interval);
      expect(restored.intervalSeconds, 45);
      expect(restored.missedPolicy, 'catch_up_all');
      expect(restored.maxCatchUp, 3);
      final cron = base.copyWith(kind: ScheduleKind.cron, cron: '0 9 * * 1-5');
      expect(ScheduledAutomation.fromJson(cron.toJson()).cron, '0 9 * * 1-5');
    });

    test('snoozed reminder is due only after the snooze ends, once', () {
      final snoozeEnd = DateTime(2026, 12, 12, 10, 10);
      final snoozed = base.copyWith(
        snoozedUntilMs: snoozeEnd.millisecondsSinceEpoch,
      );
      expect(snoozed.isDue(DateTime(2026, 12, 12, 10, 5)), isFalse);
      expect(snoozed.isDue(DateTime(2026, 12, 12, 10, 11)), isTrue);
      final fired = snoozed.copyWith(
        lastFiredAtMs: snoozeEnd.millisecondsSinceEpoch,
      );
      expect(fired.isDue(DateTime(2026, 12, 12, 10, 12)), isFalse);
      final done = snoozed.copyWith(doneAtMs: snoozeEnd.millisecondsSinceEpoch);
      expect(done.isDue(DateTime(2026, 12, 12, 10, 12)), isFalse);
    });
  });

  test('floating saved window state round trips', () {
    const original = FloatingSettings(
      savedX: 12,
      savedY: 340,
      savedWidth: 320,
      savedHeight: 420,
    );
    final restored = FloatingSettings.fromJson(original.toJson());
    expect(restored.savedX, 12);
    expect(restored.savedY, 340);
    expect(restored.savedWidth, 320);
    expect(restored.savedHeight, 420);
  });

  group('tool collapse read-only classification', () {
    test('reads and searches are read-only', () {
      expect(isReadOnlyToolName('read_file'), isTrue);
      expect(isReadOnlyToolName('search_web'), isTrue);
      expect(isReadOnlyToolName('list_files'), isTrue);
      expect(isReadOnlyToolName('get_page_info'), isTrue);
    });

    test('writes and execution are not read-only', () {
      expect(isReadOnlyToolName('write_file'), isFalse);
      expect(isReadOnlyToolName('execute_command'), isFalse);
      expect(isReadOnlyToolName('read_and_write'), isFalse);
      expect(isReadOnlyToolName('delete_chat'), isFalse);
    });
  });

  group('settings search individual controls', () {
    final l10n = AppLocalizationsEn();

    test('ball size finds the Floating control', () {
      final matches = searchSettingsCategories('ball size', l10n);
      expect(
        matches.any(
          (match) =>
              match.category == SettingsCategory.floating &&
              match.controlTitle == 'Ball size',
        ),
        isTrue,
      );
    });

    test('root scope finds the Device control', () {
      final matches = searchSettingsCategories('root scope', l10n);
      expect(
        matches.any(
          (match) =>
              match.category == SettingsCategory.device &&
              match.controlTitle == 'Root scope limit',
        ),
        isTrue,
      );
    });

    test('empty query has no control matches', () {
      final matches = searchSettingsCategories('', l10n);
      expect(matches.every((match) => match.controlTitle == null), isTrue);
    });
  });
}
