import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/SystemSettings.dart';
import 'package:operit2/ui/features/settings/system/ChatAgentBehaviorSettingsPanel.dart';

void main() {
  group('Chat and agent behavior defaults', () {
    test('defaults match Harness where safe', () {
      const display = DisplaySettings();
      expect(display.keepThinkingCollapsed, isTrue);
      expect(display.tipsWhileAgentWorks, isFalse);
      expect(display.startScreen, StartScreen.lastUsed);
      const prompt = PromptSettings();
      expect(prompt.imageFrequency, ImageFrequency.defaultLevel);
      expect(prompt.chatInstructionOverrides, isEmpty);
    });

    test('round trips through json', () {
      const settings = SystemSettings(
        display: DisplaySettings(
          keepThinkingCollapsed: false,
          tipsWhileAgentWorks: true,
          startScreen: StartScreen.browser,
        ),
        prompt: PromptSettings(
          imageFrequency: ImageFrequency.moreOften,
          chatInstructionOverrides: <String, ChatInstructionOverride>{
            'chat-1': ChatInstructionOverride(
              mode: 'replace',
              text: 'Be terse.',
            ),
            'chat-2': ChatInstructionOverride(mode: 'off'),
          },
        ),
      );
      final restored = SystemSettings.fromJson(settings.toJson());
      expect(restored.display.keepThinkingCollapsed, isFalse);
      expect(restored.display.tipsWhileAgentWorks, isTrue);
      expect(restored.display.startScreen, StartScreen.browser);
      expect(restored.prompt.imageFrequency, ImageFrequency.moreOften);
      expect(
        restored.prompt.chatInstructionOverrides['chat-1']?.mode,
        'replace',
      );
      expect(
        restored.prompt.chatInstructionOverrides['chat-1']?.text,
        'Be terse.',
      );
      expect(restored.prompt.chatInstructionOverrides['chat-2']?.mode, 'off');
    });

    test('unknown stored values fall back to defaults', () {
      final display = DisplaySettings.fromJson(<String, Object?>{
        'startScreen': 'nope',
      });
      expect(display.startScreen, StartScreen.lastUsed);
      final prompt = PromptSettings.fromJson(<String, Object?>{
        'imageFrequency': 'sometimes',
        'chatInstructionOverrides': <String, Object?>{
          'chat-1': <String, Object?>{'mode': 'bogus', 'text': 'x'},
        },
      });
      expect(prompt.imageFrequency, ImageFrequency.defaultLevel);
      expect(prompt.chatInstructionOverrides['chat-1']?.mode, 'keep');
    });

    test('every level and screen has a label and description', () {
      for (final level in ImageFrequency.values) {
        expect(ImageFrequencyLabels.label(level), isNotEmpty);
        expect(ImageFrequencyLabels.description(level), isNotEmpty);
      }
      for (final screen in StartScreen.values) {
        expect(StartScreenLabels.label(screen), isNotEmpty);
        expect(StartScreenLabels.description(screen), isNotEmpty);
      }
    });
  });
}
