import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/extra/ExtraSettingsStore.dart';

/// Verifies the Tag Market, Persona Card, and Custom Emoji stores: JSON
/// round-trips, duplicate and empty names are rejected, and the active
/// persona follows add and delete.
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
  });

  group('PersonaCardSet', () {
    test('round-trips and the active card follows the active id', () {
      const set = PersonaCardSet(
        cards: <PersonaCardItem>[
          PersonaCardItem(id: 'a', name: 'Helper'),
          PersonaCardItem(id: 'b', name: 'Coder', greeting: 'Hi'),
        ],
        activeId: 'b',
      );
      final decoded = PersonaCardSet.fromJson(set.toJson());
      expect(decoded.cards, hasLength(2));
      expect(decoded.active?.name, 'Coder');
      expect(decoded.active?.greeting, 'Hi');
    });

    test('a missing active id means no active card', () {
      const set = PersonaCardSet(
        cards: <PersonaCardItem>[PersonaCardItem(id: 'a', name: 'Helper')],
        activeId: 'gone',
      );
      expect(set.active, isNull);
    });
  });

  group('CustomEmojiItem', () {
    test('round-trips in the Rust CustomEmoji shape', () {
      const emoji = CustomEmojiItem(
        id: '1',
        name: 'wave',
        path: '/sdcard/emoji/wave.png',
      );
      final json = emoji.toJson();
      expect(json['id'], '1');
      expect(json['name'], 'wave');
      expect(json['path'], '/sdcard/emoji/wave.png');
      final decoded = CustomEmojiItem.fromJson(json);
      expect(decoded.name, 'wave');
      expect(decoded.enabled, isTrue);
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
  });

  group('ExtraSettingsStore persona cards', () {
    test('the first card becomes active, and deleting it activates the next',
        () async {
      final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
      var set = await store.addCard(
        PersonaCardItem.create(name: 'Helper', greeting: 'Hello'),
      );
      expect(set.active?.name, 'Helper');

      set = await store.addCard(PersonaCardItem.create(name: 'Coder'));
      expect(set.active?.name, 'Helper');
      expect(set.cards, hasLength(2));

      set = await store.setActiveCard(set.cards.last.id);
      expect(set.active?.name, 'Coder');

      set = await store.deleteCard(set.cards.last.id);
      expect(set.cards, hasLength(1));
      expect(set.active?.name, 'Helper');
    });

    test('duplicate card names are rejected', () async {
      final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
      await store.addCard(PersonaCardItem.create(name: 'Helper'));
      await expectLater(
        store.addCard(PersonaCardItem.create(name: 'helper')),
        throwsArgumentError,
      );
    });
  });

  group('ExtraSettingsStore custom emoji', () {
    test('add, disable, and delete persist through the store', () async {
      final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
      var items = await store.addEmoji(
        CustomEmojiItem.create(name: 'wave', path: '/sdcard/wave.png'),
      );
      expect(items, hasLength(1));

      items = await store.setEmojiEnabled(items.first.id, false);
      expect(items.first.enabled, isFalse);

      items = await store.deleteEmoji(items.first.id);
      expect(items, isEmpty);
    });

    test('empty and duplicate emoji names are rejected', () async {
      final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
      await store.addEmoji(CustomEmojiItem.create(name: 'wave'));
      await expectLater(
        store.addEmoji(CustomEmojiItem.create(name: '')),
        throwsArgumentError,
      );
      await expectLater(
        store.addEmoji(CustomEmojiItem.create(name: 'WAVE')),
        throwsArgumentError,
      );
    });
  });

  test('the three lists are stored independently', () async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await store.addTag(PromptTagItem.create(name: 'coding'));
    await store.addCard(PersonaCardItem.create(name: 'Helper'));
    await store.addEmoji(CustomEmojiItem.create(name: 'wave'));
    expect(await store.loadTags(), hasLength(1));
    expect((await store.loadPersonaCards()).cards, hasLength(1));
    expect(await store.loadEmoji(), hasLength(1));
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
