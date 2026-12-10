import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/extra/ExtraSettingsStore.dart';
import 'package:operit2/ui/features/settings/extra/TagMarketPresets.dart';

/// Verifies the Tag Market store: JSON round-trips, and duplicate and
/// empty names are rejected. Persona Card was removed at the user's
/// request, so it has no store entries here.
void main() {
  group('PromptTagItem', () {
    test('round-trips through JSON and falls back on an unknown kind', () {
      const tag = PromptTagItem(
        id: '1',
        name: 'coding',
        kind: PromptTagKind.system,
        enabled: false,
      );
      final decoded = PromptTagItem.fromJson(tag.toJson());
      expect(decoded.id, '1');
      expect(decoded.name, 'coding');
      expect(decoded.kind, PromptTagKind.system);
      expect(decoded.enabled, isFalse);

      final unknown = PromptTagItem.fromJson(<String, Object?>{
        'id': '2',
        'name': 'weird',
        'kind': 'not-a-kind',
        'enabled': true,
      });
      expect(unknown.kind, PromptTagKind.custom);
    });

    test('create trims the name', () {
      expect(
        PromptTagItem.create(name: '  coding  ').name,
        'coding',
      );
    });

    test('round-trips the Operit 1 fields and the grouping', () {
      final tag = PromptTagItem.create(
        name: 'coding',
        kind: PromptTagKind.tone,
        description: 'A tone tag',
        promptContent: 'Be concise.',
        category: 'Tone Style',
        isPreset: true,
        promptIds: const <String>['code review'],
        characterCardIds: const <String>['card-1', 'card-2'],
      );
      final decoded = PromptTagItem.fromJson(tag.toJson());
      expect(decoded.description, 'A tone tag');
      expect(decoded.promptContent, 'Be concise.');
      expect(decoded.category, 'Tone Style');
      expect(decoded.isPreset, isTrue);
      expect(decoded.promptIds, <String>['code review']);
      expect(decoded.characterCardIds, <String>['card-1', 'card-2']);
      expect(decoded.createdAt, isNonZero);
      expect(decoded.updatedAt, decoded.createdAt);
      expect(decoded.usageLabel, '1 prompt · 2 character cards');
      expect(
        const PromptTagItem(id: 'x', name: 'plain').usageLabel,
        'No prompts or cards yet',
      );
    });

    test('old tags without the new fields load with them empty', () {
      final decoded = PromptTagItem.fromJson(<String, Object?>{
        'id': 'old',
        'name': 'coding',
        'kind': 'system',
        'enabled': true,
      });
      expect(decoded.description, '');
      expect(decoded.promptContent, '');
      expect(decoded.category, '');
      expect(decoded.promptIds, isEmpty);
      expect(decoded.characterCardIds, isEmpty);
    });

    test('prompt content joins only the enabled tags with text', () {
      const tags = <PromptTagItem>[
        PromptTagItem(id: 'a', name: 'one', promptContent: 'First.'),
        PromptTagItem(
          id: 'b',
          name: 'two',
          promptContent: 'Second.',
          enabled: false,
        ),
        PromptTagItem(id: 'c', name: 'three', promptContent: '  '),
        PromptTagItem(id: 'd', name: 'four', promptContent: 'Fourth.'),
      ];
      expect(
        PromptTagItem.promptContentForTags(tags),
        'First.\n\nFourth.',
      );
    });
  });

  group('ExtraSettingsStore tags', () {
    test('add, enable, update, and delete persist through the store', () async {
      final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
      expect(await store.loadTags(), isEmpty);

      var tags = await store.addTag(
        PromptTagItem.create(name: 'coding', kind: PromptTagKind.system),
      );
      expect(tags, hasLength(1));
      expect(tags.first.name, 'coding');

      tags = await store.setTagEnabled(tags.first.id, false);
      expect(tags.first.enabled, isFalse);

      tags = await store.updateTag(
        tags.first.copyWith(name: 'code', kind: PromptTagKind.custom),
      );
      expect(tags.first.name, 'code');

      tags = await store.deleteTag(tags.first.id);
      expect(tags, isEmpty);
      expect(await store.loadTags(), isEmpty);
    });

    test('empty and duplicate tag names are rejected', () async {
      final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
      await store.addTag(PromptTagItem.create(name: 'coding'));

      await expectLater(
        store.addTag(PromptTagItem.create(name: '  ')),
        throwsArgumentError,
      );
      await expectLater(
        store.addTag(PromptTagItem.create(name: 'CODING')),
        throwsArgumentError,
      );
      expect(await store.loadTags(), hasLength(1));
    });

    test('installing a preset copies its fields and rejects a second copy',
        () async {
      final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
      var tags = await store.installPreset(
        name: 'Gentle Tone',
        description: 'Gentle, caring, and encouraging tone',
        promptContent: 'Your tone is always gentle.',
        category: 'Tone Style',
        kind: PromptTagKind.tone,
      );
      expect(tags, hasLength(1));
      final installed = tags.first;
      expect(installed.isPreset, isTrue);
      expect(installed.description, 'Gentle, caring, and encouraging tone');
      expect(installed.promptContent, 'Your tone is always gentle.');
      expect(installed.category, 'Tone Style');
      expect(installed.kind, PromptTagKind.tone);

      await expectLater(
        store.installPreset(
          name: 'gentle tone',
          description: '',
          promptContent: '',
          category: '',
          kind: PromptTagKind.tone,
        ),
        throwsArgumentError,
      );
      expect(await store.loadTags(), hasLength(1));
    });

    test('the 13 Operit 1 presets are all present and grouped', () {
      expect(tagMarketPresets, hasLength(13));
      expect(
        tagMarketPresets.map((preset) => preset.category).toSet(),
        <String>{
          'Tone Style',
          'Character Setting',
          'Special Function',
          'Creative Writing',
        },
      );
      expect(
        tagMarketPresets
            .where((preset) => preset.category == 'Tone Style')
            .map((preset) => preset.name),
        <String>['Gentle Tone', 'Sunny Cheerful', 'Natural Dialogue'],
      );
      for (final preset in tagMarketPresets) {
        expect(preset.name, isNotEmpty);
        expect(preset.description, isNotEmpty);
        expect(preset.promptContent, isNotEmpty);
        expect(preset.icon, isNotEmpty);
      }
    });
  });

  test('the tag list is stored on its own', () async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await store.addTag(PromptTagItem.create(name: 'coding'));
    expect(await store.loadTags(), hasLength(1));
  });
}

class _InMemoryExtraSettingsStorage implements ExtraSettingsStorage {
  final Map<String, Map<String, Object?>> _files =
      <String, Map<String, Object?>>{};

  @override
  Future<Object?> read(String fileName, String key) async {
    return _files[fileName]?[key];
  }

  @override
  Future<void> write(String fileName, String key, Object? value) async {
    _files.putIfAbsent(fileName, () => <String, Object?>{})[key] = value;
  }
}
