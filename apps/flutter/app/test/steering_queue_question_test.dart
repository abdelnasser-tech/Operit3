import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/ui/features/chat/components/ChatQuestionPanel.dart';
import 'package:operit2/ui/features/chat/components/style/input/common/ChatPendingMessageQueuePanel.dart';
import 'package:operit2/ui/features/chat/components/style/input/common/PendingQueueMessageItem.dart';
import 'package:operit2/ui/features/settings/system/SteeringQueueSettingsPanel.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

Widget _themed(Widget child) {
  return OperitTheme(
    initialThemePreferenceSnapshot:
        UserPreferencesManager.defaultThemePreferenceSnapshot,
    initialThemeIsReady: false,
    unconfiguredChildEnabled: true,
    hostInteractionHostsEnabled: false,
    child: Scaffold(body: child),
  );
}

void main() {
  test('steering settings default to afterTask and auto-continue off', () {
    final settings = SteeringQueueSettings.fromJson(null);
    expect(settings.defaultMode, SteeringMode.afterTask);
    expect(settings.questionAutoContinue, isFalse);
    expect(settings.questionAutoContinueMinutes, 5);
    expect(settings.questionNotification, isTrue);
  });

  test('steering settings clamp and normalize stored values', () {
    final settings = SteeringQueueSettings.fromJson(<String, Object?>{
      'defaultMode': 'whenever',
      'questionAutoContinue': true,
      'questionAutoContinueMinutes': 999,
      'questionNotification': false,
    });
    expect(settings.defaultMode, SteeringMode.afterTask);
    expect(settings.questionAutoContinue, isTrue);
    expect(settings.questionAutoContinueMinutes, 120);
    expect(settings.questionNotification, isFalse);
    expect(
      SteeringQueueSettings.fromJson(settings.toJson()).toJson(),
      settings.toJson(),
    );
  });

  test('steering mode cycle visits every mode and wraps', () {
    expect(SteeringMode.next(SteeringMode.afterTask), SteeringMode.steer);
    expect(SteeringMode.next(SteeringMode.steer), SteeringMode.hold);
    expect(SteeringMode.next(SteeringMode.hold), SteeringMode.afterTask);
    expect(SteeringMode.next('bogus'), SteeringMode.steer);
  });

  testWidgets('queue panel shows mode chip and reorder actions', (
    tester,
  ) async {
    final actions = <String>[];
    await tester.pumpWidget(
      _themed(
        ChatPendingMessageQueuePanel(
          queuedMessages: const <PendingQueueMessageItem>[
            PendingQueueMessageItem(
              id: 1,
              text: 'first',
              attachments: [],
              mode: 'hold',
            ),
            PendingQueueMessageItem(
              id: 2,
              text: 'second',
              attachments: [],
              mode: 'steer',
            ),
          ],
          expanded: true,
          canGuide: true,
          onExpandedChange: (_) {},
          onDeleteMessage: (_) {},
          onEditMessage: (_) {},
          onSendMessage: (_) {},
          onGuideMessage: (_) {},
          onMoveMessage: (id, index) => actions.add('move:$id:$index'),
          onCycleModeMessage: (id) => actions.add('mode:$id'),
        ),
      ),
    );

    expect(find.text('Hold'), findsOneWidget);
    expect(find.text('Steer'), findsOneWidget);
    await tester.tap(
      find.byKey(const ValueKey<String>('chat.pending-queue.mode.hold')),
    );
    // Second item moves up, first item moves down.
    await tester.tap(find.byIcon(Icons.keyboard_arrow_up_rounded).last);
    await tester.tap(find.byIcon(Icons.keyboard_arrow_down_rounded).first);
    expect(actions, <String>['mode:1', 'move:2:0', 'move:1:1']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('question card answers by option and free text', (tester) async {
    final answers = <String>[];
    await tester.pumpWidget(
      _themed(
        ChatQuestionPanel(
          request: const core_proxy.RuntimeHostInteractionQuestionRequest(
            requestId: 'req-1',
            chatId: 'chat-1',
            question: 'Which approach?',
            options: <String>['Fast', 'Careful'],
            recommendedIndex: 1,
            allowFreeText: true,
            requestedAtMillis: 0,
            autoContinueAtMillis: null,
          ),
          onAnswer: (chatId, requestId, answer) async {
            answers.add('$chatId:$requestId:$answer');
          },
        ),
      ),
    );

    expect(find.text('Which approach?'), findsOneWidget);
    expect(find.text('Recommended'), findsOneWidget);
    await tester.tap(
      find.byKey(const ValueKey<String>('chat.question.option.1')),
    );
    await tester.pump();
    expect(answers, <String>['chat-1:req-1:Careful']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('question card shows auto-continue notice when armed', (
    tester,
  ) async {
    await tester.pumpWidget(
      _themed(
        ChatQuestionPanel(
          request: core_proxy.RuntimeHostInteractionQuestionRequest(
            requestId: 'req-2',
            chatId: 'chat-1',
            question: 'Proceed?',
            options: const <String>['Yes', 'No'],
            recommendedIndex: 0,
            allowFreeText: false,
            requestedAtMillis: 0,
            autoContinueAtMillis: DateTime.now()
                .add(const Duration(minutes: 5))
                .millisecondsSinceEpoch,
          ),
          onAnswer: (_, _, _) async {},
        ),
      ),
    );

    expect(find.textContaining('Auto-continue picks'), findsOneWidget);
    expect(
      find.byKey(const ValueKey<String>('chat.question.free-text')),
      findsNothing,
    );
    expect(tester.takeException(), isNull);
  });
}
