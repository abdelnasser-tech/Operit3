// ignore_for_file: file_names

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// One capability a saved model filter can require.
enum ModelFilterCapability { tools, image, audio, video, thinking }

/// Whether a model matches a search query, case-insensitive, against its id,
/// display name, provider name, capability tags (Tools, Image, Audio, Video,
/// Thinking, Free, Vision, Text-only), context size label, custom flag, and
/// sync state. Unavailable and hidden models remain searchable by those
/// state names; this matcher never excludes a model for either state.
/// Every word in the query must match somewhere, so `qwen image` finds Qwen
/// models with image support and `text-only` finds models with no direct
/// image, audio, or video input, the ones that need a separate
/// IMAGE_RECOGNITION binding to read an attached image.
bool modelMatchesSearchQuery({
  required String modelId,
  required String displayName,
  required String providerName,
  required core_proxy.ModelCapabilities capabilities,
  required String? contextLabel,
  required bool custom,
  bool unavailable = false,
  bool hiddenFromPicker = false,
  required String query,
  bool thinkingSupported = false,
  bool free = false,
}) {
  final words = query
      .trim()
      .toLowerCase()
      .split(RegExp(r'\s+'))
      .where((word) => word.isNotEmpty)
      .toList(growable: false);
  if (words.isEmpty) {
    return true;
  }
  final haystack = <String>[
    modelId,
    displayName,
    providerName,
    if (capabilities.toolCall) 'tools tool toolcall',
    if (capabilities.directImage) 'image vision',
    if (capabilities.directAudio) 'audio',
    if (capabilities.directVideo) 'video',
    if (!capabilities.directImage &&
        !capabilities.directAudio &&
        !capabilities.directVideo)
      'text-only textonly',
    if (thinkingSupported) 'thinking reasoning',
    if (free) 'free',
    ?contextLabel,
    if (custom) 'custom',
    if (unavailable) 'unavailable',
    if (hiddenFromPicker) 'hidden hidden-from-picker',
  ].join(' ').toLowerCase();
  return words.every(haystack.contains);
}

/// Whether the provider's list says the plan serves this model free (a 0x
/// credit rate). The Settings list and the in-chat picker share this rule.
bool modelIsFree(core_proxy.ModelProfile? model) =>
    model?.listed?.creditRate == 0;

/// One saved filter / saved model list for one provider.
///
/// A filter is only a view: it never deletes or hides models permanently.
/// When [modelIds] is empty the filter matches by capability, price, context
/// and query. When it is not empty only those exact models match, so a saved
/// list is a short list the user picked.
class SavedModelFilter {
  const SavedModelFilter({
    required this.id,
    required this.name,
    this.query = '',
    this.capabilities = const <ModelFilterCapability>{},
    this.freeOnly = false,
    this.minContextTokens,
    this.modelIds = const <String>{},
  });

  /// Creates a filter with a fresh id, for a filter the user just saved.
  factory SavedModelFilter.create({
    required String name,
    String query = '',
    Set<ModelFilterCapability> capabilities = const <ModelFilterCapability>{},
    bool freeOnly = false,
    int? minContextTokens,
    Set<String> modelIds = const <String>{},
  }) {
    return SavedModelFilter(
      id: DateTime.now().microsecondsSinceEpoch.toString(),
      name: name,
      query: query,
      capabilities: capabilities,
      freeOnly: freeOnly,
      minContextTokens: minContextTokens,
      modelIds: modelIds,
    );
  }

  /// Decodes a filter stored by [toJson]. Unknown capability names are
  /// ignored, so a filter saved by a newer build still loads.
  factory SavedModelFilter.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    return SavedModelFilter(
      id: json['id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      query: json['query'] as String? ?? '',
      capabilities: <ModelFilterCapability>{
        for (final name in (json['capabilities'] as List? ?? const <Object?>[]))
          if (ModelFilterCapability.values.any(
            (capability) => capability.name == name,
          ))
            ModelFilterCapability.values.firstWhere(
              (capability) => capability.name == name,
            ),
      },
      freeOnly: json['freeOnly'] as bool? ?? false,
      minContextTokens: (json['minContextTokens'] as num?)?.toInt(),
      modelIds: <String>{
        for (final id in (json['modelIds'] as List? ?? const <Object?>[]))
          id.toString(),
      },
    );
  }

  final String id;
  final String name;
  final String query;
  final Set<ModelFilterCapability> capabilities;
  final bool freeOnly;
  final int? minContextTokens;
  final Set<String> modelIds;

  /// Whether the filter narrows the list at all.
  bool get isEmpty =>
      query.trim().isEmpty &&
      capabilities.isEmpty &&
      !freeOnly &&
      minContextTokens == null &&
      modelIds.isEmpty;

  /// Whether the filter pins an exact list of models.
  bool get pinsModels => modelIds.isNotEmpty;

  SavedModelFilter copyWith({
    String? id,
    String? name,
    String? query,
    Set<ModelFilterCapability>? capabilities,
    bool? freeOnly,
    int? minContextTokens,
    Set<String>? modelIds,
  }) {
    return SavedModelFilter(
      id: id ?? this.id,
      name: name ?? this.name,
      query: query ?? this.query,
      capabilities: capabilities ?? this.capabilities,
      freeOnly: freeOnly ?? this.freeOnly,
      minContextTokens: minContextTokens ?? this.minContextTokens,
      modelIds: modelIds ?? this.modelIds,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'id': id,
      'name': name,
      'query': query,
      'capabilities': capabilities
          .map((capability) => capability.name)
          .toList(),
      'freeOnly': freeOnly,
      'minContextTokens': minContextTokens,
      'modelIds': modelIds.toList(),
    };
  }
}

/// All saved filters of one provider, plus which one is currently applied.
/// The active filter is stored with the list so it survives a restart and
/// switching providers and back.
class ProviderModelFilterSet {
  const ProviderModelFilterSet({
    this.saved = const <SavedModelFilter>[],
    this.activeId,
  });

  /// Decodes a set stored by [toJson]. Core returns plain maps, so the
  /// decode accepts any map shape and falls back to an empty set.
  factory ProviderModelFilterSet.fromJson(Object? value) {
    if (value is! Map) {
      return const ProviderModelFilterSet();
    }
    final json = Map<String, Object?>.from(value);
    final saved = <SavedModelFilter>[];
    for (final entry in (json['saved'] as List? ?? const <Object?>[])) {
      if (entry is Map) {
        saved.add(SavedModelFilter.fromJson(entry));
      }
    }
    return ProviderModelFilterSet(
      saved: saved,
      activeId: json['activeId'] as String?,
    );
  }

  final List<SavedModelFilter> saved;
  final String? activeId;

  /// The filter currently applied to this provider, if it still exists.
  SavedModelFilter? get active {
    final id = activeId;
    if (id == null) {
      return null;
    }
    for (final filter in saved) {
      if (filter.id == id) {
        return filter;
      }
    }
    return null;
  }

  ProviderModelFilterSet copyWith({
    List<SavedModelFilter>? saved,
    String? activeId,
    bool clearActive = false,
  }) {
    return ProviderModelFilterSet(
      saved: saved ?? this.saved,
      activeId: clearActive ? null : (activeId ?? this.activeId),
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'saved': saved.map((filter) => filter.toJson()).toList(),
      'activeId': activeId,
    };
  }
}

/// Indexes a provider's model summaries by model id, in O(n). The list used
/// to do one linear scan of all summaries per model, O(n squared) for a
/// 439-model provider on every rebuild.
Map<String, core_proxy.ProviderModelSummary> providerModelSummaryMap(
  List<core_proxy.ProviderModelSummary> summaries,
  String providerId,
) {
  final map = <String, core_proxy.ProviderModelSummary>{};
  for (final summary in summaries) {
    if (summary.providerId == providerId) {
      map[summary.modelId] = summary;
    }
  }
  return map;
}

/// Whether one model passes [filter] combined with a live [query].
/// The live query narrows the saved filter further; an empty live query
/// falls back to the filter's own stored query.
bool modelMatchesSavedFilter({
  required String modelId,
  required String displayName,
  required String providerName,
  required core_proxy.ModelCapabilities capabilities,
  required bool thinkingSupported,
  required int? contextTokens,
  required String? contextLabel,
  required bool free,
  required bool custom,
  bool unavailable = false,
  bool hiddenFromPicker = false,
  required String query,
  SavedModelFilter? filter,
}) {
  final effective = filter;
  if (effective != null) {
    if (effective.pinsModels && !effective.modelIds.contains(modelId)) {
      return false;
    }
    for (final capability in effective.capabilities) {
      switch (capability) {
        case ModelFilterCapability.tools:
          if (!capabilities.toolCall) return false;
        case ModelFilterCapability.image:
          if (!capabilities.directImage) return false;
        case ModelFilterCapability.audio:
          if (!capabilities.directAudio) return false;
        case ModelFilterCapability.video:
          if (!capabilities.directVideo) return false;
        case ModelFilterCapability.thinking:
          if (!thinkingSupported) return false;
      }
    }
    if (effective.freeOnly && !free) {
      return false;
    }
    final minimum = effective.minContextTokens;
    if (minimum != null && (contextTokens == null || contextTokens < minimum)) {
      return false;
    }
  }
  final effectiveQuery = query.trim().isNotEmpty
      ? query
      : (effective?.query ?? '');
  return modelMatchesSearchQuery(
    modelId: modelId,
    displayName: displayName,
    providerName: providerName,
    capabilities: capabilities,
    contextLabel: contextLabel,
    custom: custom,
    unavailable: unavailable,
    hiddenFromPicker: hiddenFromPicker,
    query: effectiveQuery,
    thinkingSupported: thinkingSupported,
    free: free,
  );
}

/// The Core preference store behind saved model filters. Kept behind an
/// interface so the store can be tested with an in-memory fake.
abstract class ModelFilterStorage {
  Future<Object?> read(String fileName, String key);
  Future<void> write(String fileName, String key, Object? value);
  Future<void> remove(String fileName, String key);
}

/// Stores saved model filters through Core's generic preference store, the
/// same store the sidebar layout uses.
class CoreModelFilterStorage implements ModelFilterStorage {
  CoreModelFilterStorage(this._clients);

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

  @override
  Future<void> remove(String fileName, String key) {
    return _clients.preferencesPreferenceStorageManager.removePreference(
      fileName: fileName,
      key: key,
    );
  }
}

/// Loads and saves per-provider model filters.
///
/// Stored in Core's preference store, file `model_filters.preferences.json`,
/// one key per provider (`provider:<providerId>`), so a saved filter survives
/// a restart and switching providers and back. Nothing is kept in memory
/// only: every save writes through to the store.
class ModelFilterStore {
  ModelFilterStore(this._storage);

  /// Builds a store backed by the Core preference store.
  factory ModelFilterStore.withClients(GeneratedCoreProxyClients clients) {
    return ModelFilterStore(CoreModelFilterStorage(clients));
  }

  static const String fileName = 'model_filters.preferences.json';

  static String keyForProvider(String providerId) => 'provider:$providerId';

  final ModelFilterStorage _storage;

  /// Loads one provider's saved filters and active filter, empty when none
  /// were ever saved for that provider.
  ///
  /// A Core error reading the store (for example an undeclared preference
  /// owner on a build without the Rust declaration) must never crash the
  /// model picker: fall back to no saved filters instead.
  Future<ProviderModelFilterSet> load(String providerId) async {
    try {
      final stored = await _storage.read(fileName, keyForProvider(providerId));
      return ProviderModelFilterSet.fromJson(stored);
    } catch (_) {
      return const ProviderModelFilterSet();
    }
  }

  /// Saves one provider's whole filter set.
  Future<void> saveSet(String providerId, ProviderModelFilterSet set) {
    return _storage.write(fileName, keyForProvider(providerId), set.toJson());
  }

  /// Adds or replaces one saved filter for a provider, keeping the rest.
  Future<ProviderModelFilterSet> saveFilter(
    String providerId,
    SavedModelFilter filter,
  ) async {
    final set = await load(providerId);
    final saved = <SavedModelFilter>[
      for (final existing in set.saved)
        if (existing.id != filter.id) existing,
      filter,
    ];
    final updated = set.copyWith(saved: saved);
    await saveSet(providerId, updated);
    return updated;
  }

  /// Applies one saved filter for a provider, or clears the active filter
  /// when [filterId] is null. Clearing restores the full model list.
  Future<ProviderModelFilterSet> setActive(
    String providerId,
    String? filterId,
  ) async {
    final set = await load(providerId);
    final updated = filterId == null
        ? set.copyWith(clearActive: true)
        : set.copyWith(activeId: filterId);
    await saveSet(providerId, updated);
    return updated;
  }

  /// Deletes one saved filter for a provider. If it was the active filter,
  /// the provider falls back to the full list.
  Future<ProviderModelFilterSet> deleteFilter(
    String providerId,
    String filterId,
  ) async {
    final set = await load(providerId);
    final saved = <SavedModelFilter>[
      for (final filter in set.saved)
        if (filter.id != filterId) filter,
    ];
    final updated = ProviderModelFilterSet(
      saved: saved,
      activeId: set.activeId == filterId ? null : set.activeId,
    );
    await saveSet(providerId, updated);
    return updated;
  }

  /// Removes every saved filter for a provider.
  Future<void> clearProvider(String providerId) {
    return _storage.remove(fileName, keyForProvider(providerId));
  }
}
