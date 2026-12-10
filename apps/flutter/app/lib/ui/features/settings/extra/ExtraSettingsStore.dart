// ignore_for_file: file_names

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// The storage behind the extra Operit 1 settings screen: Tag Market.
///
/// Operit 1 had a Tag Market screen (`TagMarketScreen.kt`), but Operit 2
/// has no screen for it, and the Rust side is mostly stubs: `PromptTag`
/// only exists as a legacy Operit 1 migration type, and there is no live
/// tag-market store. (The Persona Card screen was removed Dec 10, 2026
/// at the user's request.) So this screen persists through Core's generic
/// preference store, the same store
/// the sidebar layout and the saved model filters use, in one file
/// `extra_settings.preferences.json`, one key per screen. Nothing is kept
/// in memory only: every add, edit, enable, or delete writes through.
///
/// This file is pure Dart plus the Core storage adapter at the bottom, so
/// the models and the store can be unit-tested with an in-memory fake.

/// What a prompt tag groups. Operit 1's `PromptTag` had a tag type; the
/// kinds here are the ones the migration code knows about, plus the two
/// Operit 1 `TagType` values the Tag Market presets use: TONE and FUNCTION.
/// `system` is kept for tags saved by earlier Operit 3 builds.
enum PromptTagKind { character, system, custom, tone, function }

/// One prompt tag in the Tag Market.
///
/// Operit 1's `PromptTag` (`data/model/PromptTag.kt`): id, name,
/// description, promptContent (the prompt text the tag adds when it
/// applies), tagType, createdAt, updatedAt. A tag groups prompts and
/// character cards: in Operit 1 a character card carries `attachedTagIds`,
/// and when the card is used the attached tags' promptContent is appended
/// to the system prompt (`CharacterCardManager`). Here a tag carries the
/// names of the prompts and character cards it applies to (there is no
/// central prompt or character-card registry in this screen to pick
/// from), and
/// [promptContentForTags] builds the prompt text for the enabled tags.
/// A disabled tag is kept in the list but does not apply.
class PromptTagItem {
  const PromptTagItem({
    required this.id,
    required this.name,
    this.kind = PromptTagKind.custom,
    this.enabled = true,
    this.description = '',
    this.promptContent = '',
    this.category = '',
    this.isPreset = false,
    this.promptIds = const <String>[],
    this.characterCardIds = const <String>[],
    this.createdAt = 0,
    this.updatedAt = 0,
  });

  /// Creates a tag with a fresh id, for a tag the user just added.
  factory PromptTagItem.create({
    required String name,
    PromptTagKind kind = PromptTagKind.custom,
    bool enabled = true,
    String description = '',
    String promptContent = '',
    String category = '',
    bool isPreset = false,
    List<String> promptIds = const <String>[],
    List<String> characterCardIds = const <String>[],
  }) {
    final now = DateTime.now().millisecondsSinceEpoch;
    return PromptTagItem(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      name: name.trim(),
      kind: kind,
      enabled: enabled,
      description: description,
      promptContent: promptContent,
      category: category,
      isPreset: isPreset,
      promptIds: List<String>.unmodifiable(promptIds),
      characterCardIds: List<String>.unmodifiable(characterCardIds),
      createdAt: now,
      updatedAt: now,
    );
  }

  /// Decodes a tag stored by [toJson]. Unknown kinds fall back to custom,
  /// so a tag saved by a newer build still loads, and tags saved by
  /// earlier Operit 3 builds, which had no description, prompt content,
  /// category, or grouping, load with those fields empty.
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
      description: json['description'] as String? ?? '',
      promptContent: json['promptContent'] as String? ?? '',
      category: json['category'] as String? ?? '',
      isPreset: json['isPreset'] as bool? ?? false,
      promptIds: <String>[
        for (final entry in (json['promptIds'] as List? ?? const <Object?>[]))
          if (entry is String) entry,
      ],
      characterCardIds: <String>[
        for (final entry
            in (json['characterCardIds'] as List? ?? const <Object?>[]))
          if (entry is String) entry,
      ],
      createdAt: json['createdAt'] as int? ?? 0,
      updatedAt: json['updatedAt'] as int? ?? 0,
    );
  }

  final String id;
  final String name;
  final PromptTagKind kind;
  final bool enabled;

  /// What the tag is for, shown on its market card and in the library.
  final String description;

  /// The prompt text this tag adds when it applies, Operit 1's
  /// `promptContent`. Empty for a tag that only groups things.
  final String promptContent;

  /// The market category the tag belongs to, for example "Tone Style".
  /// Empty for a custom tag with no category.
  final String category;

  /// True when this tag was installed from a Tag Market preset.
  final bool isPreset;

  /// The prompts this tag applies to, by name.
  final List<String> promptIds;

  /// The character cards this tag applies to, by card name.
  final List<String> characterCardIds;

  final int createdAt;
  final int updatedAt;

  /// How many prompts and character cards this tag groups, for the
  /// library row: "2 prompts · 1 character card", or the empty text.
  String get usageLabel {
    final prompts = promptIds.length;
    final cards = characterCardIds.length;
    if (prompts == 0 && cards == 0) {
      return 'No prompts or cards yet';
    }
    final parts = <String>[
      if (prompts > 0) '$prompts prompt${prompts == 1 ? '' : 's'}',
      if (cards > 0)
        '$cards character card${cards == 1 ? '' : 's'}',
    ];
    return parts.join(' · ');
  }

  PromptTagItem copyWith({
    String? id,
    String? name,
    PromptTagKind? kind,
    bool? enabled,
    String? description,
    String? promptContent,
    String? category,
    bool? isPreset,
    List<String>? promptIds,
    List<String>? characterCardIds,
    int? createdAt,
    int? updatedAt,
  }) {
    return PromptTagItem(
      id: id ?? this.id,
      name: name ?? this.name,
      kind: kind ?? this.kind,
      enabled: enabled ?? this.enabled,
      description: description ?? this.description,
      promptContent: promptContent ?? this.promptContent,
      category: category ?? this.category,
      isPreset: isPreset ?? this.isPreset,
      promptIds: promptIds ?? this.promptIds,
      characterCardIds: characterCardIds ?? this.characterCardIds,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'id': id,
      'name': name,
      'kind': kind.name,
      'enabled': enabled,
      'description': description,
      'promptContent': promptContent,
      'category': category,
      'isPreset': isPreset,
      'promptIds': promptIds,
      'characterCardIds': characterCardIds,
      'createdAt': createdAt,
      'updatedAt': updatedAt,
    };
  }

  /// The prompt text the enabled tags add, in order, blank lines between
  /// tags. This is what Operit 1 appends when a character card's attached
  /// tags apply (`CharacterCardManager`): each attached tag's
  /// `promptContent`, skipped when blank. A disabled tag contributes
  /// nothing.
  static String promptContentForTags(List<PromptTagItem> tags) {
    final parts = <String>[
      for (final tag in tags)
        if (tag.enabled && tag.promptContent.trim().isNotEmpty)
          tag.promptContent,
    ];
    return parts.join('\n\n');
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

/// Loads and saves the Tag Market list.
///
/// Stored in Core's preference store, file
/// `extra_settings.preferences.json`, one key per screen, so a list
/// survives a restart. A name must be non-empty and unique within its
/// list (case-insensitive); [addTag] throws an
/// [ArgumentError] otherwise, and the panel shows that message instead of
/// adding a duplicate.
class ExtraSettingsStore {
  ExtraSettingsStore(this._storage);

  /// Builds a store backed by the Core preference store.
  factory ExtraSettingsStore.withClients(GeneratedCoreProxyClients clients) {
    return ExtraSettingsStore(CoreExtraSettingsStorage(clients));
  }

  static const String fileName = 'extra_settings.preferences.json';
  static const String tagsKey = 'prompt_tags';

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

  /// Installs one Tag Market preset into the library, Operit 1's
  /// `TagMarketScreen` Add flow: the preset's description, prompt content,
  /// category, and tag type are copied as-is, only the name is editable
  /// (it defaults to the preset name). Throws [ArgumentError] when a tag
  /// with that name is already in the library. The preset itself is
  /// passed as plain fields so this store does not import the presets
  /// file, which imports this store for [PromptTagKind].
  Future<List<PromptTagItem>> installPreset({
    required String name,
    required String description,
    required String promptContent,
    required String category,
    required PromptTagKind kind,
  }) async {
    return addTag(
      PromptTagItem.create(
        name: name.trim(),
        kind: kind,
        description: description,
        promptContent: promptContent,
        category: category,
        isPreset: true,
      ),
    );
  }

  /// Replaces one tag, keeping the rest in order. Operit 1 stamps
  /// `updatedAt` on every edit, so this does too.
  Future<List<PromptTagItem>> updateTag(PromptTagItem tag) async {
    final tags = await loadTags();
    final others = tags.where((item) => item.id != tag.id).toList();
    _checkName(tag.name, others.map((item) => item.name).toList());
    final updated = <PromptTagItem>[
      for (final item in tags)
        item.id == tag.id
            ? tag.copyWith(
                updatedAt: DateTime.now().millisecondsSinceEpoch,
              )
            : item,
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
}
