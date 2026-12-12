import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/chat/voice_input/WakeWordSettings.dart';

void main() {
  group('WakeWordSettings', () {
    test('defaults port Operit 1', () {
      const settings = WakeWordSettings();
      expect(settings.alwaysListeningEnabled, isFalse);
      expect(settings.wakePhrase, 'Xiao Ou');
      expect(settings.wakePhraseRegexEnabled, isFalse);
      expect(settings.wakeRecognitionMode, WakeRecognitionMode.stt);
      expect(settings.voiceCallInactivityTimeoutSeconds, 5);
      expect(settings.wakeGreetingEnabled, isTrue);
      expect(settings.wakeGreetingText, "I'm here");
      expect(settings.wakeCreateNewChatOnWakeEnabled, isFalse);
      expect(settings.autoNewChatGroup, 'Global Assistant');
      expect(settings.voiceAutoAttachEnabled, isTrue);
      expect(settings.sensitivity, 0.865);
      expect(settings.language, 'en-US');
      expect(settings.voiceAutoAttachItems, hasLength(4));
      expect(settings.voiceAutoAttachItems.last.keywords, 'Time|What time');
    });

    test('map round trip keeps every field', () {
      const settings = WakeWordSettings(
        alwaysListeningEnabled: true,
        wakePhrase: 'hey operit',
        wakePhraseRegexEnabled: true,
        wakeRecognitionMode: WakeRecognitionMode.personalTemplate,
        personalTemplateCount: 3,
        voiceCallInactivityTimeoutSeconds: 30,
        wakeGreetingEnabled: false,
        wakeGreetingText: 'Ready',
        wakeCreateNewChatOnWakeEnabled: true,
        autoNewChatGroup: 'Voice',
        voiceAutoAttachEnabled: false,
        sensitivity: 0.9,
        language: 'zh-CN',
      );
      final restored = WakeWordSettings.fromMap(
        settings.toMap().cast<Object?, Object?>(),
      );
      expect(restored.alwaysListeningEnabled, isTrue);
      expect(restored.wakePhrase, 'hey operit');
      expect(restored.wakePhraseRegexEnabled, isTrue);
      expect(
        restored.wakeRecognitionMode,
        WakeRecognitionMode.personalTemplate,
      );
      expect(restored.personalTemplateCount, 3);
      expect(restored.voiceCallInactivityTimeoutSeconds, 30);
      expect(restored.wakeGreetingEnabled, isFalse);
      expect(restored.wakeGreetingText, 'Ready');
      expect(restored.wakeCreateNewChatOnWakeEnabled, isTrue);
      expect(restored.autoNewChatGroup, 'Voice');
      expect(restored.voiceAutoAttachEnabled, isFalse);
      expect(restored.sensitivity, 0.9);
      expect(restored.language, 'zh-CN');
    });

    test('ranges clamp like Operit 1', () {
      const settings = WakeWordSettings();
      expect(
        settings
            .copyWith(voiceCallInactivityTimeoutSeconds: 0)
            .voiceCallInactivityTimeoutSeconds,
        1,
      );
      expect(
        settings
            .copyWith(voiceCallInactivityTimeoutSeconds: 9999)
            .voiceCallInactivityTimeoutSeconds,
        600,
      );
      expect(settings.copyWith(sensitivity: 0.1).sensitivity, 0.50);
      expect(settings.copyWith(sensitivity: 2).sensitivity, 0.99);
    });

    test('keyword attachments match Operit 1 splitting', () {
      const time = VoiceAutoAttachItem(
        id: 'time',
        type: VoiceAutoAttachType.time,
        enabled: true,
        keywords: 'Time|What time',
      );
      expect(time.matches('what time is it'), isTrue);
      expect(time.matches('hello'), isFalse);
      expect(time.copyWith(enabled: false).matches('time'), isFalse);
    });
  });
}
