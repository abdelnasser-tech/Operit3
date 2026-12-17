import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/system/LoopGuardSettingsPanel.dart';

void main() {
  group('LoopGuardSettings', () {
    test('defaults are on and catch the third identical failure', () {
      const settings = LoopGuardSettings();
      expect(settings.enabled, isTrue);
      expect(settings.identicalFailureThreshold, 3);
      expect(settings.identicalCallThreshold, 4);
      expect(settings.windowSize, 24);
      expect(settings.cycleDetection, isTrue);
      expect(settings.nudge, isTrue);
      expect(settings.reflectGate, isTrue);
      expect(settings.hardCap, 5);
      expect(settings.pauseAndAsk, isTrue);
      expect(settings.pauseThreshold, 8);
      expect(settings.autoEscalate, isFalse);
    });

    test('small models are strict by default', () {
      const settings = LoopGuardSettings();
      expect(settings.profileFor('nvidia', 'inkling-2-small'), 'strict');
      expect(settings.profileFor('deepseek', 'deepseek-flash'), 'strict');
      expect(settings.profileFor('openai', 'gpt-5'), 'standard');
    });

    test('json round trip keeps assignments and clamps ranges', () {
      final settings = LoopGuardSettings.fromJson(<String, Object?>{
        'enabled': true,
        'identicalFailureThreshold': 999,
        'windowSize': 1,
        'profileAssignments': <Map<String, String>>[
          <String, String>{'pattern': 'MyModel', 'profile': 'relaxed'},
          <String, String>{'pattern': '', 'profile': 'strict'},
        ],
        'resetEpoch': 7,
      });
      expect(settings.identicalFailureThreshold, 50);
      expect(settings.windowSize, 4);
      expect(settings.profileFor('p', 'mymodel-v2'), 'relaxed');
      expect(settings.resetEpoch, 7);
      final again = LoopGuardSettings.fromJson(settings.toJson());
      expect(again.profileFor('p', 'mymodel-v2'), 'relaxed');
      expect(again.resetEpoch, 7);
    });
  });
}
