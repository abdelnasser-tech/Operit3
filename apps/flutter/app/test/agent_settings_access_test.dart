import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/system/AgentSettingsAccessSettingsPanel.dart';

void main() {
  group('AgentSettingsAccessSettings', () {
    test('defaults to ask first', () {
      expect(
        const AgentSettingsAccessSettings().mode,
        AgentSettingsAccessMode.ask,
      );
      expect(
        AgentSettingsAccessSettings.fromJson(null).mode,
        AgentSettingsAccessMode.ask,
      );
      expect(
        AgentSettingsAccessSettings.fromJson(<String, Object?>{
          'mode': 'nonsense',
        }).mode,
        AgentSettingsAccessMode.ask,
      );
    });

    test('round trips allowed and off', () {
      for (final mode in AgentSettingsAccessMode.all) {
        final settings = AgentSettingsAccessSettings(mode: mode);
        expect(
          AgentSettingsAccessSettings.fromJson(settings.toJson()).mode,
          mode,
        );
      }
    });

    test('sensitive list covers the required categories', () {
      final joined = agentSettingsSensitiveCategories.join(' ').toLowerCase();
      for (final term in <String>[
        'app lock',
        'api keys',
        'permissions',
        'root',
        'accessibility',
        'backup',
        'export',
        'access mode itself',
      ]) {
        expect(joined, contains(term), reason: term);
      }
    });
  });

  group('AgentSettingsChange.fromToolResult', () {
    test('parses the gate marker line', () {
      const result =
          'Stream output: off\n'
          'Settings change applied: Stream output (on -> off). '
          'Undo with: operit2 prefs undo chg-1-0\n'
          'SETTINGS_CHANGE_JSON:{"id":"chg-1-0","setting":"Stream output",'
          '"sensitive":false,"before":"on","after":"off",'
          '"undoAvailable":true,"status":"applied","chatId":"chat-1"}\n';
      final change = AgentSettingsChange.fromToolResult(result);
      expect(change, isNotNull);
      expect(change!.id, 'chg-1-0');
      expect(change.setting, 'Stream output');
      expect(change.before, 'on');
      expect(change.after, 'off');
      expect(change.undoAvailable, isTrue);
      expect(change.sensitive, isFalse);
    });

    test('returns null without a marker', () {
      expect(AgentSettingsChange.fromToolResult('plain result'), isNull);
      expect(
        AgentSettingsChange.fromToolResult('SETTINGS_CHANGE_JSON:not json'),
        isNull,
      );
    });
  });
}
