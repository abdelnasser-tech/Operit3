import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/chat/components/CodeConversation.dart';

void main() {
  group('Code conversation defaults', () {
    test('live code and to-do list default on, no custom commands', () {
      const settings = CodeConversationSettings();
      expect(settings.showLiveCode, isTrue);
      expect(settings.showTodoList, isTrue);
      expect(settings.customSlashCommands, isEmpty);
    });

    test('round trips and drops invalid or duplicate commands', () {
      final settings = CodeConversationSettings.fromJson(<String, Object?>{
        'showLiveCode': false,
        'customSlashCommands': <Object?>[
          <String, Object?>{
            'name': '/Review',
            'description': 'Review code',
            'template': 'Review: \$ARGUMENTS',
          },
          <String, Object?>{
            'name': 'review',
            'description': 'duplicate',
            'template': 'again',
          },
          <String, Object?>{'name': 'bad name!', 'template': 'x'},
          <String, Object?>{'name': 'empty', 'template': '  '},
        ],
      });
      expect(settings.showLiveCode, isFalse);
      expect(settings.showTodoList, isTrue);
      expect(settings.customSlashCommands, hasLength(1));
      expect(settings.customSlashCommands.single.name, 'review');
      final restored = CodeConversationSettings.fromJson(settings.toJson());
      expect(restored.customSlashCommands.single.template, 'Review: \$ARGUMENTS');
    });
  });

  group('Custom slash command expansion', () {
    test('expands ARGUMENTS, args, and positional placeholders', () {
      const all = CustomSlashCommand(
        name: 'review',
        template: 'Review \$ARGUMENTS and {{args}}',
      );
      expect(all.expand(<String>['a.dart', 'b.dart']),
          'Review a.dart b.dart and a.dart b.dart');
      const positional = CustomSlashCommand(
        name: 'compare',
        template: 'Compare \$1 with \$2, ignore \$3',
      );
      expect(positional.expand(<String>['x', 'y']), 'Compare x with y, ignore');
    });

    test('appends arguments when the template has no placeholder', () {
      const command = CustomSlashCommand(name: 'fix', template: 'Fix this:');
      expect(command.expand(<String>['the', 'bug']), 'Fix this:\n\nthe bug');
      expect(command.expand(const <String>[]), 'Fix this:');
    });

    test('normalizes names and rejects invalid ones', () {
      expect(CustomSlashCommand.normalizeName('/My-Cmd_1'), 'my-cmd_1');
      expect(CustomSlashCommand.normalizeName('bad name'), isNull);
      expect(CustomSlashCommand.normalizeName(''), isNull);
    });
  });

  group('Agent to-do parsing', () {
    test('parses JSON items with states', () {
      final items = AgentTodoItem.parsePayload(
        '{"items":[{"text":"Audit","state":"done"},'
        '{"text":"Build","state":"in_progress"},'
        '{"text":"Test","state":"pending"}]}',
      );
      expect(items, hasLength(3));
      expect(items![0].state, AgentTodoState.done);
      expect(items[1].state, AgentTodoState.inProgress);
      expect(items[2].state, AgentTodoState.pending);
    });

    test('parses line markers and rejects empty payloads', () {
      final items = AgentTodoItem.parsePayload('- [x] Audit\n- [~] Build\n- [ ] Test');
      expect(items, hasLength(3));
      expect(items![1].state, AgentTodoState.inProgress);
      expect(AgentTodoItem.parsePayload('   '), isNull);
    });
  });

  test('token estimate matches the tool display heuristic', () {
    expect(estimateCodeTokens('abcd'), 1);
    expect(estimateCodeTokens(''), 0);
    expect(estimateCodeTokens('中文'), 3);
  });
}
