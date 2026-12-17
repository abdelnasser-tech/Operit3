import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/model/EnvQuickImport.dart';

void main() {
  group('parseEnvText', () {
    test('parses plain, export, commented, and blank lines', () {
      final result = parseEnvText(
        '# a comment\n'
        '\n'
        'OPENAI_API_KEY=sk-test-1234567890\n'
        'export ANTHROPIC_API_KEY=sk-ant-test-0987654321\n'
        'OPENAI_BASE_URL=https://example.test/v1 # relay\n',
      );
      expect(result.issues, isEmpty);
      expect(result.entries, hasLength(3));
      expect(result.entries[0].key, 'OPENAI_API_KEY');
      expect(result.entries[1].value, 'sk-ant-test-0987654321');
      expect(result.entries[2].value, 'https://example.test/v1');
    });

    test('parses single and double quoted values with escapes', () {
      final result = parseEnvText(
        "A_KEY='literal # not a comment'\n"
        'B_KEY="with \\"quote\\" and \\n newline" # trailing\n'
        'C_KEY="multi\nline"\n',
      );
      expect(result.issues, isEmpty);
      expect(result.entries[0].value, 'literal # not a comment');
      expect(result.entries[1].value, 'with "quote" and \n newline');
      expect(result.entries[2].value, 'multi\nline');
    });

    test('keeps duplicates and marks occurrences explicitly', () {
      final result = parseEnvText(
        'OPENAI_API_KEY=first-value-1111\n'
        'openai_api_key=second-value-2222\n',
      );
      expect(result.entries, hasLength(2));
      expect(result.entries[0].occurrence, 1);
      expect(result.entries[1].occurrence, 2);
      expect(result.entries[1].isDuplicate, isTrue);
      expect(result.duplicateKeys, <String>['OPENAI_API_KEY']);
    });

    test('reports malformed lines by number without echoing content', () {
      final result = parseEnvText(
        'NOT A PAIR WITH SECRET sk-hidden-123456\n'
        '9BAD=value\n'
        'BROKEN="unterminated\n'
        'GOOD_KEY=ok-value-123456\n',
      );
      expect(result.entries, hasLength(1));
      expect(result.issues, hasLength(3));
      expect(result.issues.map((issue) => issue.lineNumber), <int>[1, 2, 3]);
      for (final issue in result.issues) {
        expect(issue.reason, isNot(contains('sk-hidden')));
      }
    });

    test('empty values parse and stay visible', () {
      final result = parseEnvText('OPENAI_API_KEY=\n');
      expect(result.entries.single.isEmpty, isTrue);
      expect(result.entries.single.maskedValue, '(empty)');
    });
  });

  group('masking', () {
    test('never shows the full secret', () {
      const secret = 'sk-proj-abcdefghijklmnop';
      final masked = maskEnvSecret(secret);
      expect(masked, isNot(contains('abcdefghij')));
      expect(masked, contains('sk-'));
      expect(maskEnvSecret('short'), isNot(contains('short')));
    });

    test('masks url query strings', () {
      final masked = maskEnvUrl('https://example.test/v1?key=sk-hidden-1234');
      expect(masked, 'https://example.test/v1?•••');
      expect(masked, isNot(contains('sk-hidden')));
    });
  });

  group('classifyEnvKey', () {
    const catalog = <String>{'OPENAI', 'ANTHROPIC', 'GOOGLE', 'DEEPSEEK'};

    test('maps common key and base url names to catalog providers', () {
      expect(
        classifyEnvKey('OPENAI_API_KEY', catalog).providerTypeId,
        'OPENAI',
      );
      expect(classifyEnvKey('CLAUDE_API_KEY', catalog).providerTypeId,
          'ANTHROPIC');
      expect(
        classifyEnvKey('GEMINI_API_KEY', catalog).providerTypeId,
        'GOOGLE',
      );
      final url = classifyEnvKey('DEEPSEEK_BASE_URL', catalog);
      expect(url.field, EnvField.endpoint);
      expect(url.providerTypeId, 'DEEPSEEK');
    });

    test('generic names need a hand-picked target', () {
      final generic = classifyEnvKey('API_KEY', catalog);
      expect(generic.field, EnvField.apiKey);
      expect(generic.providerTypeId, isNull);
      expect(classifyEnvKey('BASE_URL', catalog).field, EnvField.endpoint);
    });

    test('unknown keys stay unknown and listed, never dropped', () {
      final unknown = classifyEnvKey('SOME_RANDOM_SETTING', catalog);
      expect(unknown.field, EnvField.unknown);
      expect(unknown.providerTypeId, isNull);
    });

    test('a provider outside the catalog is not suggested', () {
      final mapping = classifyEnvKey('GROQ_API_KEY', catalog);
      expect(mapping.providerTypeId, isNull);
    });
  });

  group('expandEnvBaseUrl', () {
    test('expands a version base to the stored endpoint shape', () {
      expect(
        expandEnvBaseUrl(
          'https://api.example.test/v1',
          'https://api.example.test/v1/chat/completions',
        ),
        'https://api.example.test/v1/chat/completions',
      );
      expect(
        expandEnvBaseUrl(
          'https://relay.example.test/api/v1/',
          'https://api.example.test/v1/chat/completions',
        ),
        'https://relay.example.test/api/v1/chat/completions',
      );
      expect(
        expandEnvBaseUrl(
          'https://relay.example.test',
          'https://api.example.test/v1/messages',
        ),
        'https://relay.example.test/v1/messages',
      );
    });

    test('keeps a full endpoint exactly as written', () {
      expect(
        expandEnvBaseUrl(
          'https://relay.example.test/custom/path',
          'https://api.example.test/v1/chat/completions',
        ),
        'https://relay.example.test/custom/path',
      );
    });
  });

  group('validateEnvImportSelections', () {
    EnvEntry entry(String key, String value) =>
        EnvEntry(key: key, value: value, lineNumber: 1, occurrence: 1);

    test('conflicting targets are an explicit problem', () {
      final problems = validateEnvImportSelections(<EnvImportSelection>[
        EnvImportSelection(
          entry: entry('OPENAI_API_KEY', 'value-one-123456'),
          field: EnvField.apiKey,
          target: 'existing:p1',
        ),
        EnvImportSelection(
          entry: entry('API_KEY', 'value-two-123456'),
          field: EnvField.apiKey,
          target: 'existing:p1',
        ),
      ]);
      expect(problems, hasLength(1));
      expect(problems.single, contains('Keep only one'));
    });

    test('key pool additions may stack, urls must have a scheme', () {
      final problems = validateEnvImportSelections(<EnvImportSelection>[
        EnvImportSelection(
          entry: entry('OPENAI_API_KEY', 'value-one-123456'),
          field: EnvField.apiKey,
          target: 'existing:p1',
          addToKeyPool: true,
        ),
        EnvImportSelection(
          entry: entry('BACKUP_KEY', 'value-two-123456'),
          field: EnvField.apiKey,
          target: 'existing:p1',
          addToKeyPool: true,
        ),
        EnvImportSelection(
          entry: entry('OPENAI_BASE_URL', 'example.test/v1'),
          field: EnvField.endpoint,
          target: 'existing:p1',
        ),
      ]);
      expect(problems, hasLength(1));
      expect(problems.single, contains('http'));
    });

    test('skipped and clean selections pass', () {
      final problems = validateEnvImportSelections(<EnvImportSelection>[
        EnvImportSelection(
          entry: entry('RANDOM', 'whatever'),
          field: EnvField.unknown,
          target: 'skip',
        ),
        EnvImportSelection(
          entry: entry('OPENAI_API_KEY', 'value-one-123456'),
          field: EnvField.apiKey,
          target: 'create:OPENAI',
        ),
        EnvImportSelection(
          entry: entry('OPENAI_BASE_URL', 'https://example.test/v1'),
          field: EnvField.endpoint,
          target: 'create:OPENAI',
        ),
      ]);
      expect(problems, isEmpty);
    });
  });
}
