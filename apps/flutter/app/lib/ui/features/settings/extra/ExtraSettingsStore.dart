// ignore_for_file: file_names

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// The storage behind the extra Operit 1 settings screens: Tag Market,
/// Persona Card, and Custom Emoji.
///
/// Operit 1 had a screen for each of these (`TagMarketScreen.kt`,
/// `PersonaCardGenerationScreen.kt`, `CustomEmojiManagementScreen.kt`), but
/// Operit 2 has no screen for any of them, and the Rust side is mostly
/// stubs: `CustomEmojiPreferences.rs` and `CustomEmojiRepository.rs` are
/// one-line structs, `PromptTag` only exists as a legacy Operit 1 migration
/// type, and there is no live tag-market or persona-card store. So these
/// screens persist through Core's generic preference store, the same store
/// the sidebar layout and the saved model filters use, in one file
/// `extra_settings.preferences.json`, one key per screen. Nothing is kept
/// in memory only: every add, edit, enable, or delete writes through.
///
/// This file is pure Dart plus the Core storage adapter at the bottom, so
/// the models and the store can be unit-tested with an in-memory fake.

/// What a prompt tag groups. Operit 1's `PromptTag` had a tag type; the
/// kinds here are the ones the migration code knows about.
enum PromptTagKind { character, system, custom }

/// One prompt tag in the Tag Market.
///
/// A tag groups prompts and character cards. A disabled tag is kept in the
/// list but does not apply.
class PromptTagItem {
  const PromptTagItem({
    required this.id,
    required this.name,
    this.kind = PromptTagKind.custom,
    this.enabled = true,
  });

  /// Creates a tag with a fresh id, for a tag the user just added.
  factory PromptTagItem.create({
    required String name,
    PromptTagKind kind = PromptTagKind.custom,
    bool enabled = true,
  }) {
    return PromptTagItem(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      name: name.trim(),
      kind: kind,
      enabled: enabled,
    );
  }

  /// Decodes a tag stored by [toJson]. Unknown kinds fall back to custom,
  /// so a tag saved by a newer build still loads.
  factory PromptTagItem.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    final kindName = json['kind'] as String?;
    return PromptTagItem(
      id: json['id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      kind: PromptTagKind.values.firstWhere(
        (kind) => kind.name == kindName,
        orElse: () => PromptTagKind.custom,
      ),
      enabled: json['enabled'] as bool? ?? true,
    );
  }

  final String id;
  final String name;
  final PromptTagKind kind;
  final bool enabled;

  PromptTagItem copyWith({
    String? id,
    String? name,
    PromptTagKind? kind,
    bool? enabled,
  }) {
    return PromptTagItem(
      id: id ?? this.id,
      name: name ?? this.name,
      kind: kind ?? this.kind,
      enabled: enabled ?? this.enabled,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'id': id,
      'name': name,
      'kind': kind.name,
      'enabled': enabled,
    };
  }
}

/// One persona card.
///
/// Operit 1's Persona Card generation screen built a card describing the
/// assistant persona: a name, a description, a greeting, and instructions
/// for how it should talk. Only one card is active at a time; the active
/// card is stored with the list in [PersonaCardSet].
class PersonaCardItem {
  const PersonaCardItem({
    required this.id,
    required this.name,
    this.description = '',
    this.greeting = '',
    this.instructions = '',
  });

  /// Creates a card with a fresh id, for a card the user just added.
  factory PersonaCardItem.create({
    required String name,
    String description = '',
    String greeting = '',
    String instructions = '',
  }) {
    return PersonaCardItem(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      name: name.trim(),
      description: description,
      greeting: greeting,
      instructions: instructions,
    );
  }

  /// Decodes a card stored by [toJson].
  factory PersonaCardItem.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    return PersonaCardItem(
      id: json['id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      description: json['description'] as String? ?? '',
      greeting: json['greeting'] as String? ?? '',
      instructions: json['instructions'] as String? ?? '',
    );
  }

  final String id;
  final String name;
  final String description;
  final String greeting;
  final String instructions;

  PersonaCardItem copyWith({
    String? id,
    String? name,
    String? description,
    String? greeting,
    String? instructions,
  }) {
    return PersonaCardItem(
      id: id ?? this.id,
      name: name ?? this.name,
      description: description ?? this.description,
      greeting: greeting ?? this.greeting,
      instructions: instructions ?? this.instructions,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'id': id,
      'name': name,
      'description': description,
      'greeting': greeting,
      'instructions': instructions,
    };
  }
}

/// All persona cards, plus which one is currently active.
class PersonaCardSet {
  const PersonaCardSet({this.cards = const <PersonaCardItem>[], this.activeId});

  /// Decodes a set stored by [toJson]. Core returns plain maps, so the
  /// decode accepts any map shape and falls back to an empty set.
  factory PersonaCardSet.fromJson(Object? value) {
    if (value is! Map) {
      return const PersonaCardSet();
    }
    final json = Map<String, Object?>.from(value);
    final cards = <PersonaCardItem>[];
    for (final entry in (json['cards'] as List? ?? const <Object?>[])) {
      if (entry is Map) {
        cards.add(PersonaCardItem.fromJson(entry));
      }
    }
    return PersonaCardSet(
      cards: cards,
      activeId: json['activeId'] as String?,
    );
  }

  final List<PersonaCardItem> cards;
  final String? activeId;

  /// The card currently active, if it still exists.
  PersonaCardItem? get active {
    final id = activeId;
    if (id == null) {
      return null;
    }
    for (final card in cards) {
      if (card.id == id) {
        return card;
      }
    }
    return null;
  }

  PersonaCardSet copyWith({
    List<PersonaCardItem>? cards,
    String? activeId,
    bool clearActive = false,
  }) {
    return PersonaCardSet(
      cards: cards ?? this.cards,
      activeId: clearActive ? null : (activeId ?? this.activeId),
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'cards': cards.map((card) => card.toJson()).toList(),
      'activeId': activeId,
    };
  }
}

/// One custom emoji.
///
/// This matches the Rust `CustomEmoji` model exactly (`id`, `name`,
/// `path`): the name is the shortcut, the path is the image file. The
/// Rust repository for it is a one-line stub, so the list lives here in
/// the preference store until a real repository exists.
class CustomEmojiItem {
  const CustomEmojiItem({
    required this.id,
    required this.name,
    this.path = '',
    this.enabled = true,
  });

  /// Creates an emoji with a fresh id, for an emoji the user just added.
  factory CustomEmojiItem.create({
    required String name,
    String path = '',
    bool enabled = true,
  }) {
    return CustomEmojiItem(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      name: name.trim(),
      path: path,
      enabled: enabled,
    );
  }

  /// Decodes an emoji stored by [toJson].
  factory CustomEmojiItem.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    return CustomEmojiItem(
      id: json['id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      path: json['path'] as String? ?? '',
      enabled: json['enabled'] as bool? ?? true,
    );
  }

  final String id;
  final String name;
  final String path;
  final bool enabled;

  CustomEmojiItem copyWith({
    String? id,
    String? name,
    String? path,
    bool? enabled,
  }) {
    return CustomEmojiItem(
      id: id ?? this.id,
      name: name ?? this.name,
      path: path ?? this.path,
      enabled: enabled ?? this.enabled,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'id': id,
      'name': name,
      'path': path,
      'enabled': enabled,
    };
  }
}

/// The Core preference store behind the extra settings screens. Kept behind
/// an interface so the store can be tested with an in-memory fake.
abstract class ExtraSettingsStorage {
  Future<Object?> read(String fileName, String key);
  Future<void> write(String fileName, String key, Object? value);
}

/// Stores the extra settings through Core's generic preference store, the
/// same store the sidebar layout and the saved model filters use.
class CoreExtraSettingsStorage implements ExtraSettingsStorage {
  CoreExtraSettingsStorage(this._clients);

  final GeneratedCoreProxyClients _clients;

  @override
  Future<Object?> read(String fileName, String key) {
    return _clients.preferencesPreferenceStorageManager.getPreference(
      fileName: fileName,
      key: key,
    );
  }

  @override
  Future<void> write(String fileName, String key, Object? value) {
    return _clients.preferencesPreferenceStorageManager.setPreference(
      fileName: fileName,
      key: key,
      value: value,
    );
  }
}

/// Loads and saves the Tag Market, Persona Card, and Custom Emoji lists.
///
/// Stored in Core's preference store, file
/// `extra_settings.preferences.json`, one key per screen, so a list
/// survives a restart. A name must be non-empty and unique within its
/// list (case-insensitive); [addTag], [addCard], and [addEmoji] throw an
/// [ArgumentError] otherwise, and the panels show that message instead of
/// adding a duplicate.
class ExtraSettingsStore {
  ExtraSettingsStore(this._storage);

  /// Builds a store backed by the Core preference store.
  factory ExtraSettingsStore.withClients(GeneratedCoreProxyClients clients) {
    return ExtraSettingsStore(CoreExtraSettingsStorage(clients));
  }

  static const String fileName = 'extra_settings.preferences.json';
  static const String tagsKey = 'prompt_tags';
  static const String personaCardsKey = 'persona_cards';
  static const String customEmojiKey = 'custom_emoji';

  final ExtraSettingsStorage _storage;

  /// Reads one key, returning null when Core cannot read the store at all
  /// (for example an undeclared preference owner on a build without the
  /// Rust declaration). Callers treat null as "nothing saved yet" instead
  /// of crashing the settings screen.
  Future<Object?> _read(String key) async {
    try {
      return await _storage.read(fileName, key);
    } catch (_) {
      return null;
    }
  }

  static String _cleanName(String name) => name.trim();

  static void _checkName(String name, List<String> taken) {
    final clean = _cleanName(name);
    if (clean.isEmpty) {
      throw ArgumentError('A name is required.');
    }
    if (taken.any((other) => other.toLowerCase() == clean.toLowerCase())) {
      throw ArgumentError('A "$clean" already exists.');
    }
  }

  // -- Prompt tags ----------------------------------------------------------

  /// Loads the prompt tags, empty when none were ever saved.
  Future<List<PromptTagItem>> loadTags() async {
    final stored = await _read(tagsKey);
    if (stored is! List) {
      return const <PromptTagItem>[];
    }
    return <PromptTagItem>[
      for (final entry in stored)
        if (entry is Map) PromptTagItem.fromJson(entry),
    ];
  }

  Future<void> _saveTags(List<PromptTagItem> tags) {
    return _storage.write(
      fileName,
      tagsKey,
      tags.map((tag) => tag.toJson()).toList(),
    );
  }

  /// Adds a tag. Throws [ArgumentError] on an empty or duplicate name.
  Future<List<PromptTagItem>> addTag(PromptTagItem tag) async {
    final tags = await loadTags();
    _checkName(tag.name, tags.map((item) => item.name).toList());
    final updated = <PromptTagItem>[...tags, tag];
    await _saveTags(updated);
    return updated;
  }

  /// Replaces one tag, keeping the rest in order.
  Future<List<PromptTagItem>> updateTag(PromptTagItem tag) async {
    final tags = await loadTags();
    final others = tags.where((item) => item.id != tag.id).toList();
    _checkName(tag.name, others.map((item) => item.name).toList());
    final updated = <PromptTagItem>[
      for (final item in tags) item.id == tag.id ? tag : item,
    ];
    await _saveTags(updated);
    return updated;
  }

  /// Enables or disables one tag.
  Future<List<PromptTagItem>> setTagEnabled(String id, bool enabled) async {
    final tags = await loadTags();
    final updated = <PromptTagItem>[
      for (final item in tags)
        item.id == id ? item.copyWith(enabled: enabled) : item,
    ];
    await _saveTags(updated);
    return updated;
  }

  /// Deletes one tag.
  Future<List<PromptTagItem>> deleteTag(String id) async {
    final tags = await loadTags();
    final updated = tags.where((item) => item.id != id).toList();
    await _saveTags(updated);
    return updated;
  }

  // -- Persona cards --------------------------------------------------------

  /// Loads the persona cards and the active card, empty when none were
  /// ever saved.
  Future<PersonaCardSet> loadPersonaCards() async {
    final stored = await _read(personaCardsKey);
    return PersonaCardSet.fromJson(stored);
  }

  Future<void> _savePersonaCards(PersonaCardSet set) {
    return _storage.write(fileName, personaCardsKey, set.toJson());
  }

  /// Adds a card. Throws [ArgumentError] on an empty or duplicate name.
  /// The first card added becomes the active one.
  Future<PersonaCardSet> addCard(PersonaCardItem card) async {
    final set = await loadPersonaCards();
    _checkName(card.name, set.cards.map((item) => item.name).toList());
    final updated = set.copyWith(
      cards: <PersonaCardItem>[...set.cards, card],
      activeId: set.activeId ?? card.id,
    );
    await _savePersonaCards(updated);
    return updated;
  }

  /// Replaces one card, keeping the rest in order.
  Future<PersonaCardSet> updateCard(PersonaCardItem card) async {
    final set = await loadPersonaCards();
    final others = set.cards.where((item) => item.id != card.id).toList();
    _checkName(card.name, others.map((item) => item.name).toList());
    final updated = set.copyWith(
      cards: <PersonaCardItem>[
        for (final item in set.cards) item.id == card.id ? card : item,
      ],
    );
    await _savePersonaCards(updated);
    return updated;
  }

  /// Makes one card the active persona.
  Future<PersonaCardSet> setActiveCard(String id) async {
    final set = await loadPersonaCards();
    final updated = set.copyWith(activeId: id);
    await _savePersonaCards(updated);
    return updated;
  }

  /// Deletes one card. If it was the active card, the first remaining
  /// card becomes active, or none if the list is now empty.
  Future<PersonaCardSet> deleteCard(String id) async {
    final set = await loadPersonaCards();
    final cards = set.cards.where((item) => item.id != id).toList();
    final updated = PersonaCardSet(
      cards: cards,
      activeId: set.activeId == id
          ? (cards.isEmpty ? null : cards.first.id)
          : set.activeId,
    );
    await _savePersonaCards(updated);
    return updated;
  }

  // -- Custom emoji ---------------------------------------------------------

  /// Loads the custom emoji, empty when none were ever saved.
  Future<List<CustomEmojiItem>> loadEmoji() async {
    final stored = await _read(customEmojiKey);
    if (stored is! List) {
      return const <CustomEmojiItem>[];
    }
    return <CustomEmojiItem>[
      for (final entry in stored)
        if (entry is Map) CustomEmojiItem.fromJson(entry),
    ];
  }

  Future<void> _saveEmoji(List<CustomEmojiItem> emoji) {
    return _storage.write(
      fileName,
      customEmojiKey,
      emoji.map((item) => item.toJson()).toList(),
    );
  }

  /// Adds an emoji. Throws [ArgumentError] on an empty or duplicate name.
  Future<List<CustomEmojiItem>> addEmoji(CustomEmojiItem emoji) async {
    final items = await loadEmoji();
    _checkName(emoji.name, items.map((item) => item.name).toList());
    final updated = <CustomEmojiItem>[...items, emoji];
    await _saveEmoji(updated);
    return updated;
  }

  /// Replaces one emoji, keeping the rest in order.
  Future<List<CustomEmojiItem>> updateEmoji(CustomEmojiItem emoji) async {
    final items = await loadEmoji();
    final others = items.where((item) => item.id != emoji.id).toList();
    _checkName(emoji.name, others.map((item) => item.name).toList());
    final updated = <CustomEmojiItem>[
      for (final item in items) item.id == emoji.id ? emoji : item,
    ];
    await _saveEmoji(updated);
    return updated;
  }

  /// Enables or disables one emoji.
  Future<List<CustomEmojiItem>> setEmojiEnabled(String id, bool enabled) async {
    final items = await loadEmoji();
    final updated = <CustomEmojiItem>[
      for (final item in items)
        item.id == id ? item.copyWith(enabled: enabled) : item,
    ];
    await _saveEmoji(updated);
    return updated;
  }

  /// Deletes one emoji.
  Future<List<CustomEmojiItem>> deleteEmoji(String id) async {
    final items = await loadEmoji();
    final updated = items.where((item) => item.id != id).toList();
    await _saveEmoji(updated);
    return updated;
  }
}
