// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// Where a flagship preset model id came from. Presets never invent a
/// model id, endpoint, or key: ids come from configured providers, the
/// provider catalog fixed list, or an editable field the user fills in.
enum FlagshipModelSource { configured, catalog, editable }

class FlagshipPreset {
  const FlagshipPreset({
    required this.providerTypeId,
    required this.providerDisplayName,
    required this.category,
    required this.modelId,
    required this.source,
    this.providerId,
    this.providerName,
    this.hasApiKey = false,
  });

  final String providerTypeId;
  final String providerDisplayName;
  final String category;

  /// Empty for [FlagshipModelSource.editable], the user types the model id.
  final String modelId;
  final FlagshipModelSource source;

  /// Set when a configured provider profile already carries this model.
  final String? providerId;
  final String? providerName;
  final bool hasApiKey;

  /// True when one tap can bind this preset with no further input.
  bool get readyToApply =>
      providerId != null && modelId.isNotEmpty && hasApiKey;

  String get sourceLabel => switch (source) {
    FlagshipModelSource.configured => 'Already configured',
    FlagshipModelSource.catalog => 'Provider catalog',
    FlagshipModelSource.editable => 'Enter a model ID',
  };
}

class FlagshipGroup {
  const FlagshipGroup({required this.title, required this.presets});

  final String title;
  final List<FlagshipPreset> presets;
}

const Map<String, String> _categoryTitles = <String, String>{
  'vendor': 'Model vendors',
  'relay': 'Relays and aggregators',
  'subscription': 'Subscriptions',
  'custom': 'Custom endpoints',
  'local': 'Local providers',
};

const List<String> _categoryOrder = <String>[
  'vendor',
  'relay',
  'subscription',
  'custom',
  'local',
];

/// Ranks a model id as a flagship candidate. Larger, newer, non-lite ids
/// rank higher. This only orders ids that already exist in the tree or in
/// the user's configuration, it never creates one.
int flagshipModelScore(String modelId) {
  final id = modelId.toLowerCase();
  var score = 0;
  for (final token in const <String>[
    'opus',
    'ultra',
    'max',
    'pro',
    'flagship',
    'reasoner',
    'thinking',
    'large',
  ]) {
    if (id.contains(token)) score += 20;
  }
  for (final token in const <String>[
    'mini',
    'lite',
    'nano',
    'tiny',
    'small',
    'haiku',
    'embedding',
    'embed',
    'whisper',
    'tts',
    'moderation',
    'rerank',
    'image',
    'audio',
    'video',
    'guard',
    'distill',
  ]) {
    if (id.contains(token)) score -= 40;
  }
  for (final match in RegExp(r'(\d+)(?:\.(\d+))?').allMatches(id)) {
    final major = int.tryParse(match.group(1) ?? '') ?? 0;
    final minor = int.tryParse(match.group(2) ?? '') ?? 0;
    if (major < 100) score += major * 2 + minor;
  }
  return score;
}

/// Builds collapsible flagship groups from the live catalog plus the
/// user's configured providers and models. Providers with no known model
/// still appear once, with an editable model id, so every provider type
/// stays reachable. Configured models keep their sync state untouched,
/// including unavailable and custom entries, this only reads them.
List<FlagshipGroup> buildFlagshipGroups({
  required List<core_proxy.ProviderCatalogEntry> catalog,
  required List<core_proxy.ProviderProfile> providers,
  required List<core_proxy.ProviderModelSummary> summaries,
  int maxConfiguredPerProvider = 3,
}) {
  final providersById = <String, core_proxy.ProviderProfile>{
    for (final provider in providers) provider.id: provider,
  };
  final presetsByCategory = <String, List<FlagshipPreset>>{};
  for (final entry in catalog) {
    final presets = <FlagshipPreset>[];
    final configured =
        summaries
            .where((summary) => summary.providerTypeId == entry.providerTypeId)
            .toList()
          ..sort(
            (a, b) => flagshipModelScore(
              b.modelId,
            ).compareTo(flagshipModelScore(a.modelId)),
          );
    final seenModels = <String>{};
    for (final summary in configured) {
      if (!seenModels.add('${summary.providerId}|${summary.modelId}')) {
        continue;
      }
      final provider = providersById[summary.providerId];
      presets.add(
        FlagshipPreset(
          providerTypeId: entry.providerTypeId,
          providerDisplayName: entry.displayName,
          category: entry.category,
          modelId: summary.modelId,
          source: FlagshipModelSource.configured,
          providerId: summary.providerId,
          providerName: summary.providerName,
          hasApiKey: (provider?.apiKey.trim().isNotEmpty ?? false) ||
              (provider?.apiKeyPool.isNotEmpty ?? false),
        ),
      );
      if (presets.length >= maxConfiguredPerProvider) break;
    }
    if (presets.isEmpty) {
      final catalogModels = List<core_proxy.ModelCatalogEntry>.of(entry.models)
        ..sort(
          (a, b) => flagshipModelScore(
            b.modelId,
          ).compareTo(flagshipModelScore(a.modelId)),
        );
      final existingProvider = providers
          .where((p) => p.providerTypeId == entry.providerTypeId)
          .firstOrNull;
      if (catalogModels.isNotEmpty) {
        for (final model in catalogModels.take(maxConfiguredPerProvider)) {
          presets.add(
            FlagshipPreset(
              providerTypeId: entry.providerTypeId,
              providerDisplayName: entry.displayName,
              category: entry.category,
              modelId: model.modelId,
              source: FlagshipModelSource.catalog,
              providerId: existingProvider?.id,
              providerName: existingProvider?.name,
              hasApiKey:
                  (existingProvider?.apiKey.trim().isNotEmpty ?? false) ||
                  (existingProvider?.apiKeyPool.isNotEmpty ?? false),
            ),
          );
        }
      } else {
        presets.add(
          FlagshipPreset(
            providerTypeId: entry.providerTypeId,
            providerDisplayName: entry.displayName,
            category: entry.category,
            modelId: '',
            source: FlagshipModelSource.editable,
            providerId: existingProvider?.id,
            providerName: existingProvider?.name,
            hasApiKey:
                (existingProvider?.apiKey.trim().isNotEmpty ?? false) ||
                (existingProvider?.apiKeyPool.isNotEmpty ?? false),
          ),
        );
      }
    }
    presetsByCategory.putIfAbsent(entry.category, () => []).addAll(presets);
  }
  final groups = <FlagshipGroup>[];
  final orderedCategories = <String>[
    ..._categoryOrder.where(presetsByCategory.containsKey),
    ...presetsByCategory.keys.where((c) => !_categoryOrder.contains(c)),
  ];
  for (final category in orderedCategories) {
    final presets = presetsByCategory[category]!;
    if (presets.isEmpty) continue;
    groups.add(
      FlagshipGroup(
        title: _categoryTitles[category] ?? category,
        presets: presets,
      ),
    );
  }
  return groups;
}

/// The editable fields behind one preset application. Every field can be
/// changed before applying, and an empty [apiKey] keeps the existing key.
class FlagshipApplyDraft {
  const FlagshipApplyDraft({
    required this.providerName,
    required this.endpoint,
    required this.apiKey,
    required this.modelId,
    required this.functions,
    required this.allFunctionsFollowChat,
  });

  final String providerName;
  final String endpoint;
  final String apiKey;
  final String modelId;
  final Set<core_proxy.FunctionType> functions;
  final bool allFunctionsFollowChat;
}

/// Plain-language reasons a draft cannot apply yet, empty when it can.
List<String> validateFlagshipDraft(FlagshipApplyDraft draft) {
  final problems = <String>[];
  if (draft.providerName.trim().isEmpty) {
    problems.add('Provider name is empty.');
  }
  if (draft.modelId.trim().isEmpty) {
    problems.add('Model ID is empty. Type the exact model ID to use.');
  }
  if (draft.endpoint.trim().isNotEmpty &&
      Uri.tryParse(draft.endpoint.trim())?.hasScheme != true) {
    problems.add('Endpoint must start with http:// or https://.');
  }
  if (draft.functions.isEmpty && !draft.allFunctionsFollowChat) {
    problems.add('Choose at least one function to assign.');
  }
  return problems;
}

core_proxy.ApiProviderType _providerTypeForId(String id) =>
    id.toLowerCase().startsWith('toolpkg:')
    ? core_proxy.ApiProviderType.other
    : core_proxy.ApiProviderType.fromJson(id);

/// Applies one preset: creates or updates the provider profile without
/// touching its models or sync state, adds the model when missing, then
/// binds the chosen functions. Existing custom fields are only replaced
/// when the draft carries a different value, which the caller confirms
/// with the user first. Returns a result line with no secret values.
Future<String> applyFlagshipPreset({
  required GeneratedCoreProxyClients clients,
  required FlagshipPreset preset,
  required FlagshipApplyDraft draft,
  required List<core_proxy.ProviderProfile> providers,
  required List<core_proxy.ProviderCatalogEntry> catalog,
}) async {
  final catalogEntry = catalog
      .where((c) => c.providerTypeId == preset.providerTypeId)
      .firstOrNull;
  final existing = preset.providerId == null
      ? null
      : providers.where((p) => p.id == preset.providerId).firstOrNull;
  final endpoint = draft.endpoint.trim().isEmpty
      ? (existing?.endpoint ?? catalogEntry?.defaultEndpoint ?? '')
      : draft.endpoint.trim();
  final modelId = draft.modelId.trim();
  core_proxy.ProviderProfile provider;
  if (existing == null) {
    provider = await clients.application.createProviderProfile(
      provider: core_proxy.ProviderProfile(
        id: '',
        name: draft.providerName.trim(),
        providerTypeId: preset.providerTypeId,
        providerType: _providerTypeForId(preset.providerTypeId),
        authMethodId: catalogEntry?.authMethods.firstOrNull?.id,
        endpoint: endpoint,
        apiKey: draft.apiKey.trim(),
        useMultipleApiKeys: false,
        apiKeyPool: const <core_proxy.ApiKeyInfo>[],
        currentKeyIndex: 0,
        keyRotationMode: 'STICKY_FAILOVER',
        customHeaders: '{}',
        requestLimitPerMinute: 0,
        maxConcurrentRequests: 1,
        models: const <core_proxy.ModelProfile>[],
        modelListCustomized: false,
        lastModelSyncAtMillis: 0,
        lastModelSyncError: null,
      ),
    );
  } else {
    final nameChanged = draft.providerName.trim() != existing.name;
    final endpointChanged = endpoint != existing.endpoint;
    final keyChanged =
        draft.apiKey.trim().isNotEmpty &&
        draft.apiKey.trim() != existing.apiKey.trim();
    provider = existing;
    if (nameChanged || endpointChanged || keyChanged) {
      provider = await clients.preferencesModelConfigManager
          .updateProviderProfile(
            provider: core_proxy.ProviderProfile(
              id: existing.id,
              name: draft.providerName.trim(),
              providerTypeId: existing.providerTypeId,
              providerType: existing.providerType,
              authMethodId: existing.authMethodId,
              endpoint: endpoint,
              apiKey: keyChanged ? draft.apiKey.trim() : existing.apiKey,
              useMultipleApiKeys: existing.useMultipleApiKeys,
              apiKeyPool: existing.apiKeyPool,
              currentKeyIndex: existing.currentKeyIndex,
              keyRotationMode: existing.keyRotationMode,
              customHeaders: existing.customHeaders,
              requestLimitPerMinute: existing.requestLimitPerMinute,
              maxConcurrentRequests: existing.maxConcurrentRequests,
              models: existing.models,
              modelListCustomized: existing.modelListCustomized,
              lastModelSyncAtMillis: existing.lastModelSyncAtMillis,
              lastModelSyncError: existing.lastModelSyncError,
            ),
          );
    }
  }
  final hasModel = provider.models.any((model) => model.id == modelId);
  if (!hasModel) {
    await clients.preferencesModelConfigManager.createProviderModel(
      providerId: provider.id,
      modelId: modelId,
    );
  }
  final functions = <core_proxy.FunctionType>{
    ...draft.functions,
    if (draft.allFunctionsFollowChat) core_proxy.FunctionType.chat,
  };
  for (final function in functions) {
    await clients.preferencesFunctionalConfigManager.setModelForFunction(
      functionType: function,
      providerId: provider.id,
      modelId: modelId,
    );
  }
  if (draft.allFunctionsFollowChat) {
    await clients.preferencesFunctionalConfigManager
        .setAllFunctionsFollowChat();
  }
  return '${provider.name} / $modelId assigned to '
      '${functions.map((f) => f.value).join(', ')}'
      '${draft.allFunctionsFollowChat ? ', other functions follow chat' : ''}.';
}

/// Opens flagship quick setup inside Functional Config. Returns true when
/// a preset was applied.
Future<bool> showFlagshipQuickSetupDialog({
  required BuildContext context,
  required GeneratedCoreProxyClients clients,
  required List<core_proxy.ProviderProfile> providers,
  required List<core_proxy.ProviderModelSummary> summaries,
  required core_proxy.FunctionModelBinding chatBinding,
}) async {
  final catalog = await clients.application.getProviderCatalogEntries();
  if (!context.mounted) return false;
  final applied = await showDialog<bool>(
    context: context,
    builder: (context) => _FlagshipQuickSetupDialog(
      clients: clients,
      providers: providers,
      summaries: summaries,
      catalog: catalog,
      chatBinding: chatBinding,
    ),
  );
  return applied ?? false;
}

String _functionLabel(core_proxy.FunctionType function) => switch (function) {
  core_proxy.FunctionType.chat => 'Chat',
  core_proxy.FunctionType.summary => 'Summary',
  core_proxy.FunctionType.titleGeneration => 'Title generation',
  core_proxy.FunctionType.memory => 'Memory',
  core_proxy.FunctionType.uiController => 'UI controller',
  core_proxy.FunctionType.translation => 'Translation',
  core_proxy.FunctionType.grep => 'Search',
  core_proxy.FunctionType.roleResponsePlanner => 'Role response planner',
  core_proxy.FunctionType.imageRecognition => 'Image recognition',
  core_proxy.FunctionType.audioRecognition => 'Audio recognition',
  core_proxy.FunctionType.videoRecognition => 'Video recognition',
};

class _FlagshipQuickSetupDialog extends StatefulWidget {
  const _FlagshipQuickSetupDialog({
    required this.clients,
    required this.providers,
    required this.summaries,
    required this.catalog,
    required this.chatBinding,
  });

  final GeneratedCoreProxyClients clients;
  final List<core_proxy.ProviderProfile> providers;
  final List<core_proxy.ProviderModelSummary> summaries;
  final List<core_proxy.ProviderCatalogEntry> catalog;
  final core_proxy.FunctionModelBinding chatBinding;

  @override
  State<_FlagshipQuickSetupDialog> createState() =>
      _FlagshipQuickSetupDialogState();
}

class _FlagshipQuickSetupDialogState extends State<_FlagshipQuickSetupDialog> {
  final _searchController = TextEditingController();
  bool _busy = false;
  String? _status;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<FlagshipGroup> get _groups {
    final groups = buildFlagshipGroups(
      catalog: widget.catalog,
      providers: widget.providers,
      summaries: widget.summaries,
    );
    final query = _searchController.text.trim().toLowerCase();
    if (query.isEmpty) return groups;
    return <FlagshipGroup>[
      for (final group in groups)
        if (group.presets.any((preset) => _matches(preset, query)))
          FlagshipGroup(
            title: group.title,
            presets: group.presets
                .where((preset) => _matches(preset, query))
                .toList(),
          ),
    ];
  }

  bool _matches(FlagshipPreset preset, String query) =>
      preset.providerDisplayName.toLowerCase().contains(query) ||
      preset.modelId.toLowerCase().contains(query) ||
      (preset.providerName?.toLowerCase().contains(query) ?? false);

  FlagshipApplyDraft _defaultDraft(FlagshipPreset preset) {
    final existing = preset.providerId == null
        ? null
        : widget.providers.where((p) => p.id == preset.providerId).firstOrNull;
    final catalogEntry = widget.catalog
        .where((c) => c.providerTypeId == preset.providerTypeId)
        .firstOrNull;
    var providerName = existing?.name ?? preset.providerDisplayName;
    if (existing == null) {
      final occupied = widget.providers.map((p) => p.name.trim()).toSet();
      var suffix = 2;
      final base = providerName;
      while (occupied.contains(providerName)) {
        providerName = '$base $suffix';
        suffix++;
      }
    }
    return FlagshipApplyDraft(
      providerName: providerName,
      endpoint: existing?.endpoint ?? catalogEntry?.defaultEndpoint ?? '',
      apiKey: '',
      modelId: preset.modelId,
      functions: const <core_proxy.FunctionType>{
        core_proxy.FunctionType.chat,
      },
      allFunctionsFollowChat: false,
    );
  }

  /// Changes an apply would make to existing configuration, for the
  /// explicit confirmation. Empty means nothing existing is overwritten.
  List<String> _overwriteLines(
    FlagshipPreset preset,
    FlagshipApplyDraft draft,
  ) {
    final lines = <String>[];
    final existing = preset.providerId == null
        ? null
        : widget.providers.where((p) => p.id == preset.providerId).firstOrNull;
    if (existing != null) {
      if (draft.providerName.trim() != existing.name) {
        lines.add(
          'Provider name ${existing.name} becomes ${draft.providerName.trim()}',
        );
      }
      if (draft.endpoint.trim().isNotEmpty &&
          draft.endpoint.trim() != existing.endpoint) {
        lines.add(
          'Endpoint for ${existing.name} changes from '
          '${existing.endpoint} to ${draft.endpoint.trim()}',
        );
      }
      if (draft.apiKey.trim().isNotEmpty &&
          draft.apiKey.trim() != existing.apiKey.trim()) {
        lines.add('API key for ${existing.name} is replaced');
      }
    }
    final bindsChat =
        draft.functions.contains(core_proxy.FunctionType.chat) ||
        draft.allFunctionsFollowChat;
    final sameChat =
        preset.providerId != null &&
        widget.chatBinding.providerId == preset.providerId &&
        widget.chatBinding.modelId == draft.modelId.trim();
    if (bindsChat && !sameChat) {
      lines.add(
        'Chat model changes from ${widget.chatBinding.providerId} / '
        '${widget.chatBinding.modelId} to ${draft.providerName.trim()} / '
        '${draft.modelId.trim()}',
      );
    }
    if (draft.allFunctionsFollowChat) {
      lines.add('Every other function is set to follow the chat model');
    }
    return lines;
  }

  Future<void> _apply(FlagshipPreset preset, FlagshipApplyDraft draft) async {
    final problems = validateFlagshipDraft(draft);
    if (problems.isNotEmpty) {
      setState(() => _status = problems.join('\n'));
      return;
    }
    final overwrites = _overwriteLines(preset, draft);
    if (overwrites.isNotEmpty) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Apply flagship preset?'),
          content: Text(overwrites.join('\n')),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Apply'),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
    }
    setState(() {
      _busy = true;
      _status = null;
    });
    try {
      final result = await applyFlagshipPreset(
        clients: widget.clients,
        preset: preset,
        draft: draft,
        providers: widget.providers,
        catalog: widget.catalog,
      );
      if (!mounted) return;
      setState(() {
        _busy = false;
        _status = result;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _status = 'Could not apply preset: $error';
      });
    }
  }

  Future<void> _editAndApply(FlagshipPreset preset) async {
    final draft = await showDialog<FlagshipApplyDraft>(
      context: context,
      builder: (context) => _FlagshipEditDialog(
        preset: preset,
        initial: _defaultDraft(preset),
      ),
    );
    if (draft == null || !mounted) return;
    await _apply(preset, draft);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final groups = _groups;
    return AlertDialog(
      title: const Text('Flagship quick setup'),
      content: SizedBox(
        width: 560,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              const Text(
                'One tap assigns a flagship model to chat. Edit opens every '
                'field first. Nothing existing is overwritten without a '
                'confirmation that lists the change.',
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _searchController,
                onChanged: (_) => setState(() {}),
                decoration: const InputDecoration(
                  labelText: 'Search providers and models',
                  prefixIcon: Icon(Icons.search),
                  border: OutlineInputBorder(),
                ),
              ),
              if (_status != null) ...<Widget>[
                const SizedBox(height: 10),
                Text(
                  _status!,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.primary,
                  ),
                ),
              ],
              for (final group in groups)
                ExpansionTile(
                  title: Text(group.title),
                  subtitle: Text('${group.presets.length} presets'),
                  initiallyExpanded: group.title == 'Model vendors',
                  children: <Widget>[
                    for (final preset in group.presets) _presetRow(preset),
                  ],
                ),
              if (groups.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(top: 12),
                  child: Text('No presets match that search.'),
                ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: _busy
              ? null
              : () => Navigator.of(context).pop(_status != null),
          child: const Text('Close'),
        ),
      ],
    );
  }

  Widget _presetRow(FlagshipPreset preset) {
    final theme = Theme.of(context);
    final title = preset.modelId.isEmpty
        ? preset.providerDisplayName
        : '${preset.providerDisplayName} / ${preset.modelId}';
    return ListTile(
      dense: true,
      title: Text(title, maxLines: 2),
      subtitle: Text(
        '${preset.sourceLabel}'
        '${preset.providerName == null ? '' : ' · ${preset.providerName}'}'
        '${preset.readyToApply ? '' : ' · setup needed'}',
        maxLines: 2,
        style: theme.textTheme.bodySmall,
      ),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          IconButton(
            tooltip: 'Edit every field',
            onPressed: _busy ? null : () => _editAndApply(preset),
            icon: const Icon(Icons.edit_outlined, size: 18),
          ),
          FilledButton.tonal(
            onPressed: _busy
                ? null
                : preset.readyToApply
                ? () => _apply(preset, _defaultDraft(preset))
                : () => _editAndApply(preset),
            child: Text(preset.readyToApply ? 'Apply' : 'Set up'),
          ),
        ],
      ),
    );
  }
}

class _FlagshipEditDialog extends StatefulWidget {
  const _FlagshipEditDialog({required this.preset, required this.initial});

  final FlagshipPreset preset;
  final FlagshipApplyDraft initial;

  @override
  State<_FlagshipEditDialog> createState() => _FlagshipEditDialogState();
}

class _FlagshipEditDialogState extends State<_FlagshipEditDialog> {
  late final TextEditingController _nameController;
  late final TextEditingController _endpointController;
  late final TextEditingController _apiKeyController;
  late final TextEditingController _modelController;
  late Set<core_proxy.FunctionType> _functions;
  late bool _followChat;
  bool _showKey = false;

  @override
  void initState() {
    super.initState();
    _nameController = TextEditingController(text: widget.initial.providerName);
    _endpointController = TextEditingController(text: widget.initial.endpoint);
    _apiKeyController = TextEditingController();
    _modelController = TextEditingController(text: widget.initial.modelId);
    _functions = Set<core_proxy.FunctionType>.of(widget.initial.functions);
    _followChat = widget.initial.allFunctionsFollowChat;
  }

  @override
  void dispose() {
    _nameController.dispose();
    _endpointController.dispose();
    _apiKeyController.dispose();
    _modelController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('${widget.preset.providerDisplayName} quick setup'),
      content: SizedBox(
        width: 520,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              TextField(
                controller: _nameController,
                decoration: const InputDecoration(
                  labelText: 'Provider name',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _endpointController,
                decoration: const InputDecoration(
                  labelText: 'Endpoint',
                  helperText: 'Catalog default, editable. Empty keeps current.',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _apiKeyController,
                obscureText: !_showKey,
                decoration: InputDecoration(
                  labelText: 'API key',
                  helperText: widget.preset.hasApiKey
                      ? 'Leave empty to keep the saved key.'
                      : 'No key is saved for this provider yet.',
                  border: const OutlineInputBorder(),
                  suffixIcon: IconButton(
                    tooltip: _showKey ? 'Hide key' : 'Show key',
                    onPressed: () => setState(() => _showKey = !_showKey),
                    icon: Icon(
                      _showKey
                          ? Icons.visibility_off_outlined
                          : Icons.visibility_outlined,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _modelController,
                decoration: InputDecoration(
                  labelText: 'Model ID',
                  helperText: widget.preset.source ==
                          FlagshipModelSource.editable
                      ? 'Editable default. Type the exact model ID, models '
                            'also sync from the provider after setup.'
                      : 'From ${widget.preset.sourceLabel.toLowerCase()}, editable.',
                  border: const OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 12),
              const Text('Assign to functions'),
              for (final function in core_proxy.FunctionType.values)
                CheckboxListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  value: _functions.contains(function),
                  onChanged: (value) => setState(() {
                    if (value ?? false) {
                      _functions.add(function);
                    } else {
                      _functions.remove(function);
                    }
                  }),
                  title: Text(_functionLabel(function)),
                ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: _followChat,
                onChanged: (value) => setState(() => _followChat = value),
                title: const Text('All other functions follow chat'),
                subtitle: const Text(
                  'Also assigns chat, then points every other function at it.',
                ),
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(
            FlagshipApplyDraft(
              providerName: _nameController.text,
              endpoint: _endpointController.text,
              apiKey: _apiKeyController.text,
              modelId: _modelController.text,
              functions: _functions,
              allFunctionsFollowChat: _followChat,
            ),
          ),
          child: const Text('Apply preset'),
        ),
      ],
    );
  }
}
