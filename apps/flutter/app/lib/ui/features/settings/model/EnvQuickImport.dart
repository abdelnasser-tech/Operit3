// ignore_for_file: file_names

import 'dart:convert';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// One parsed KEY=value line from pasted or picked .env text.
///
/// The raw [value] is only ever sent to the provider profile the user
/// confirms. It is never logged and never shown in full in the preview,
/// use [maskedValue] for display.
class EnvEntry {
  const EnvEntry({
    required this.key,
    required this.value,
    required this.lineNumber,
    required this.occurrence,
  });

  final String key;
  final String value;
  final int lineNumber;

  /// 1 for the first use of this key, 2 for the second, and so on.
  final int occurrence;

  bool get isDuplicate => occurrence > 1;
  bool get isEmpty => value.isEmpty;

  /// Display form that never reveals the full secret.
  String get maskedValue => maskEnvSecret(value);
}

/// A line that could not be parsed. Carries no raw line content, because a
/// malformed line can still contain a secret.
class EnvParseIssue {
  const EnvParseIssue({required this.lineNumber, required this.reason});

  final int lineNumber;
  final String reason;
}

class EnvParseResult {
  const EnvParseResult({required this.entries, required this.issues});

  final List<EnvEntry> entries;
  final List<EnvParseIssue> issues;

  /// Keys that appear more than once, in first-seen order.
  List<String> get duplicateKeys {
    final seen = <String>{};
    final duplicates = <String>[];
    for (final entry in entries) {
      if (!seen.add(entry.key.toUpperCase()) &&
          !duplicates.contains(entry.key.toUpperCase())) {
        duplicates.add(entry.key.toUpperCase());
      }
    }
    return duplicates;
  }
}

/// Masks a secret for preview display: a short prefix and suffix only.
String maskEnvSecret(String value) {
  if (value.isEmpty) return '(empty)';
  if (value.length <= 8) return '${'•' * value.length} (${value.length} chars)';
  return '${value.substring(0, 3)}${'•' * 6}'
      '${value.substring(value.length - 2)} (${value.length} chars)';
}

/// Masks any query string in a base URL, which can carry a key.
String maskEnvUrl(String value) {
  final uri = Uri.tryParse(value.trim());
  if (uri == null || !uri.hasScheme) return maskEnvSecret(value);
  final base = '${uri.scheme}://${uri.host}'
      '${uri.hasPort ? ':${uri.port}' : ''}${uri.path}';
  return uri.hasQuery ? '$base?•••' : base;
}

final RegExp _envKeyPattern = RegExp(r'^[A-Za-z_][A-Za-z0-9_.-]*$');

/// Parses .env text: KEY=value lines, comments, an optional export prefix,
/// single and double quoted values, inline comments after unquoted values,
/// and multiline double quoted values. Malformed lines are reported by
/// line number only and never silently dropped.
EnvParseResult parseEnvText(String text) {
  final entries = <EnvEntry>[];
  final issues = <EnvParseIssue>[];
  final occurrences = <String, int>{};
  var source = text;
  if (source.startsWith('\uFEFF')) source = source.substring(1);
  final lines = const LineSplitter().convert(source);

  var index = 0;
  while (index < lines.length) {
    final lineNumber = index + 1;
    var line = lines[index].trim();
    index++;
    if (line.isEmpty || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.substring(7).trimLeft();
    final equals = line.indexOf('=');
    if (equals <= 0) {
      issues.add(
        EnvParseIssue(
          lineNumber: lineNumber,
          reason: 'No KEY=value pair on this line, skipped.',
        ),
      );
      continue;
    }
    final key = line.substring(0, equals).trim();
    if (!_envKeyPattern.hasMatch(key)) {
      issues.add(
        EnvParseIssue(
          lineNumber: lineNumber,
          reason: 'Invalid variable name, skipped.',
        ),
      );
      continue;
    }
    var rawValue = line.substring(equals + 1).trim();
    String value;
    if (rawValue.startsWith('"')) {
      var collected = rawValue;
      while (!_doubleQuoteClosed(collected) && index < lines.length) {
        collected = '$collected\n${lines[index]}';
        index++;
      }
      final parsed = _parseDoubleQuoted(collected);
      if (parsed == null) {
        issues.add(
          EnvParseIssue(
            lineNumber: lineNumber,
            reason: 'Unterminated or malformed double quoted value, skipped.',
          ),
        );
        continue;
      }
      value = parsed;
    } else if (rawValue.startsWith("'")) {
      final end = rawValue.indexOf("'", 1);
      if (end < 0 || !_onlyCommentAfter(rawValue.substring(end + 1))) {
        issues.add(
          EnvParseIssue(
            lineNumber: lineNumber,
            reason: 'Unterminated or malformed single quoted value, skipped.',
          ),
        );
        continue;
      }
      value = rawValue.substring(1, end);
    } else {
      final comment = RegExp(r'\s#').firstMatch(rawValue);
      if (comment != null) rawValue = rawValue.substring(0, comment.start);
      value = rawValue.trim();
    }
    final upper = key.toUpperCase();
    final occurrence = (occurrences[upper] ?? 0) + 1;
    occurrences[upper] = occurrence;
    entries.add(
      EnvEntry(
        key: key,
        value: value,
        lineNumber: lineNumber,
        occurrence: occurrence,
      ),
    );
  }
  return EnvParseResult(entries: entries, issues: issues);
}

bool _doubleQuoteClosed(String value) {
  var escaped = false;
  for (var i = 1; i < value.length; i++) {
    final char = value[i];
    if (escaped) {
      escaped = false;
    } else if (char == r'\') {
      escaped = true;
    } else if (char == '"') {
      return true;
    }
  }
  return false;
}

bool _onlyCommentAfter(String rest) {
  final trimmed = rest.trim();
  return trimmed.isEmpty || trimmed.startsWith('#');
}

String? _parseDoubleQuoted(String raw) {
  final buffer = StringBuffer();
  var i = 1;
  var closed = false;
  while (i < raw.length) {
    final char = raw[i];
    if (char == r'\' && i + 1 < raw.length) {
      final next = raw[i + 1];
      buffer.write(switch (next) {
        'n' => '\n',
        'r' => '\r',
        't' => '\t',
        '"' => '"',
        r'\' => r'\',
        r'$' => r'$',
        _ => '\\$next',
      });
      i += 2;
      continue;
    }
    if (char == '"') {
      closed = true;
      i++;
      break;
    }
    buffer.write(char);
    i++;
  }
  if (!closed || !_onlyCommentAfter(raw.substring(i))) return null;
  return buffer.toString();
}

/// Which provider profile field an env value would fill.
enum EnvField { apiKey, endpoint, unknown }

/// A suggested mapping for one env key. [providerTypeId] is null when the
/// key name does not identify a catalog provider, the user then picks the
/// target by hand in the preview. Unknown keys are never dropped.
class EnvMapping {
  const EnvMapping({required this.field, this.providerTypeId});

  final EnvField field;
  final String? providerTypeId;
}

/// Common env name prefixes mapped to catalog provider type ids. A mapping
/// is only suggested when that provider type exists in the live catalog.
const Map<String, String> _envProviderPrefixes = <String, String>{
  'OPENAI': 'OPENAI',
  'ANTHROPIC': 'ANTHROPIC',
  'CLAUDE': 'ANTHROPIC',
  'GEMINI': 'GOOGLE',
  'GOOGLE': 'GOOGLE',
  'GOOGLE_AI': 'GOOGLE',
  'DEEPSEEK': 'DEEPSEEK',
  'XAI': 'XAI',
  'GROK': 'XAI',
  'MISTRAL': 'MISTRAL',
  'OPENROUTER': 'OPENROUTER',
  'GROQ': 'GROQ',
  'MOONSHOT': 'MOONSHOT',
  'KIMI': 'MOONSHOT',
  'ZHIPU': 'ZHIPU',
  'GLM': 'ZHIPU',
  'SILICONFLOW': 'SILICONFLOW',
  'NVIDIA': 'NVIDIA',
  'MINIMAX': 'MINIMAX',
  'DOUBAO': 'DOUBAO',
  'ARK': 'DOUBAO',
  'DASHSCOPE': 'ALIYUN',
  'ALIYUN': 'ALIYUN',
  'QWEN': 'ALIYUN',
  'BAIDU': 'BAIDU',
  'STEPFUN': 'STEPFUN',
  'NOVITA': 'NOVITA',
  'PPINFRA': 'PPINFRA',
  'OLLAMA': 'OLLAMA',
  'LMSTUDIO': 'LMSTUDIO',
  'LM_STUDIO': 'LMSTUDIO',
  'MIMO': 'MIMO',
  'LONGCAT': 'LONGCAT',
  'OPENCODE': 'OPENCODE',
  'NOUS': 'NOUS_PORTAL',
  'INFINIAI': 'INFINIAI',
};

const List<String> _envKeySuffixes = <String>[
  '_API_KEY',
  '_APIKEY',
  '_ACCESS_KEY',
  '_SECRET_KEY',
  '_TOKEN',
  '_KEY',
];

const List<String> _envUrlSuffixes = <String>[
  '_BASE_URL',
  '_API_BASE_URL',
  '_API_BASE',
  '_BASE',
  '_ENDPOINT',
  '_API_URL',
  '_URL',
];

/// Classifies one env key name against the provider types in the catalog.
EnvMapping classifyEnvKey(String key, Set<String> catalogProviderTypeIds) {
  final upper = key.trim().toUpperCase();
  String? providerFor(String prefix) {
    final typeId = _envProviderPrefixes[prefix];
    if (typeId != null && catalogProviderTypeIds.contains(typeId)) {
      return typeId;
    }
    return null;
  }

  for (final suffix in _envUrlSuffixes) {
    if (upper.endsWith(suffix) && upper.length > suffix.length) {
      final prefix = upper.substring(0, upper.length - suffix.length);
      final typeId = providerFor(prefix);
      if (typeId != null) {
        return EnvMapping(field: EnvField.endpoint, providerTypeId: typeId);
      }
      if (prefix == 'API' || prefix.isEmpty) {
        return const EnvMapping(field: EnvField.endpoint);
      }
    }
  }
  if (upper == 'BASE_URL' || upper == 'API_BASE_URL' || upper == 'API_BASE') {
    return const EnvMapping(field: EnvField.endpoint);
  }
  for (final suffix in _envKeySuffixes) {
    if (upper.endsWith(suffix) && upper.length > suffix.length) {
      final prefix = upper.substring(0, upper.length - suffix.length);
      final typeId = providerFor(prefix);
      if (typeId != null) {
        return EnvMapping(field: EnvField.apiKey, providerTypeId: typeId);
      }
    }
  }
  if (upper == 'API_KEY' || upper == 'APIKEY') {
    return const EnvMapping(field: EnvField.apiKey);
  }
  return const EnvMapping(field: EnvField.unknown);
}

/// One user-confirmed row of the import preview.
class EnvImportSelection {
  const EnvImportSelection({
    required this.entry,
    required this.field,
    required this.target,
    this.addToKeyPool = false,
  });

  final EnvEntry entry;
  final EnvField field;

  /// 'existing:<providerId>', 'create:<providerTypeId>', or 'skip'.
  final String target;
  final bool addToKeyPool;
}

/// Validates confirmed selections. Returns plain-language problems, empty
/// when the plan can apply. Two values aimed at the same field of the same
/// target are a conflict the user must resolve, never last-one-wins.
List<String> validateEnvImportSelections(
  List<EnvImportSelection> selections,
) {
  final problems = <String>[];
  final claimed = <String, String>{};
  for (final selection in selections) {
    if (selection.target == 'skip') continue;
    if (selection.field == EnvField.unknown) {
      problems.add(
        '${selection.entry.key}: choose API key or base URL before importing.',
      );
      continue;
    }
    if (selection.entry.isEmpty) {
      problems.add('${selection.entry.key}: value is empty, nothing to import.');
      continue;
    }
    if (selection.field == EnvField.endpoint &&
        Uri.tryParse(selection.entry.value.trim())?.hasScheme != true) {
      problems.add(
        '${selection.entry.key}: base URL must start with http:// or https://.',
      );
      continue;
    }
    final claimKey = '${selection.target}|${selection.field.name}'
        '|${selection.addToKeyPool}';
    final prior = claimed[claimKey];
    if (prior != null && !selection.addToKeyPool) {
      problems.add(
        '${selection.entry.key} and $prior both target the same '
        '${selection.field == EnvField.apiKey ? 'API key' : 'base URL'} '
        'field. Keep only one.',
      );
    } else {
      claimed[claimKey] = selection.entry.key;
    }
  }
  return problems;
}

/// Expands an env base URL to the full endpoint shape Operit stores.
/// Env files usually carry https://host/v1 while profiles store
/// https://host/v1/chat/completions, so when the imported path is a
/// prefix of the reference endpoint path the missing suffix is appended.
/// A value that already carries a full path is kept exactly as written.
String expandEnvBaseUrl(String value, String referenceEndpoint) {
  final trimmed = value.trim().replaceAll(RegExp(r'/+$'), '');
  final imported = Uri.tryParse(trimmed);
  final reference = Uri.tryParse(referenceEndpoint.trim());
  if (imported == null || !imported.hasScheme || reference == null) {
    return trimmed;
  }
  final importedPath = imported.path.replaceAll(RegExp(r'/+$'), '');
  final referencePath = reference.path.replaceAll(RegExp(r'/+$'), '');
  if (referencePath.isEmpty ||
      importedPath == referencePath ||
      importedPath.endsWith(referencePath)) {
    return trimmed;
  }
  if (importedPath.isEmpty) return '$trimmed$referencePath';
  if (referencePath.startsWith('$importedPath/')) {
    return '$trimmed${referencePath.substring(importedPath.length)}';
  }
  // Same trailing version segment, for example /api/v1 against a
  // reference ending /v1/chat/completions: append the non-version suffix.
  final importedSegments =
      importedPath.split('/').where((part) => part.isNotEmpty).toList();
  final referenceSegments =
      referencePath.split('/').where((part) => part.isNotEmpty).toList();
  if (importedSegments.isNotEmpty &&
      referenceSegments.length > 1 &&
      importedSegments.last == referenceSegments.first) {
    return '$trimmed/${referenceSegments.skip(1).join('/')}';
  }
  return trimmed;
}

core_proxy.ApiProviderType _providerTypeForId(String id) =>
    id.toLowerCase().startsWith('toolpkg:')
    ? core_proxy.ApiProviderType.other
    : core_proxy.ApiProviderType.fromJson(id);

String _uniqueProviderName(String base, Set<String> occupied) {
  var name = base;
  var suffix = 2;
  while (occupied.contains(name)) {
    name = '$base $suffix';
    suffix++;
  }
  occupied.add(name);
  return name;
}

/// Applies confirmed selections. Existing profiles keep their models, sync
/// state, custom headers, limits, and every field the import does not name,
/// so provider auto sync state is untouched. Returns one result line per
/// target, with no secret values in any line.
Future<List<String>> applyEnvImportSelections({
  required GeneratedCoreProxyClients clients,
  required List<EnvImportSelection> selections,
  required List<core_proxy.ProviderProfile> providers,
  required List<core_proxy.ProviderCatalogEntry> catalog,
}) async {
  final results = <String>[];
  final byTarget = <String, List<EnvImportSelection>>{};
  for (final selection in selections) {
    if (selection.target == 'skip') continue;
    byTarget.putIfAbsent(selection.target, () => []).add(selection);
  }
  final occupiedNames = providers.map((p) => p.name.trim()).toSet();
  for (final group in byTarget.entries) {
    final target = group.key;
    final apiKeys = group.value
        .where((s) => s.field == EnvField.apiKey)
        .toList();
    final endpoints = group.value
        .where((s) => s.field == EnvField.endpoint)
        .toList();
    try {
      if (target.startsWith('existing:')) {
        final providerId = target.substring('existing:'.length);
        final provider = providers.firstWhere((p) => p.id == providerId);
        var apiKey = provider.apiKey;
        var pool = List<core_proxy.ApiKeyInfo>.of(provider.apiKeyPool);
        var usePool = provider.useMultipleApiKeys;
        for (final selection in apiKeys) {
          if (selection.addToKeyPool) {
            pool = <core_proxy.ApiKeyInfo>[
              ...pool,
              core_proxy.ApiKeyInfo(
                id: 'env-${DateTime.now().microsecondsSinceEpoch}',
                key: selection.entry.value.trim(),
                name: selection.entry.key,
                isEnabled: true,
                availabilityStatus:
                    core_proxy.ApiKeyAvailabilityStatus.untested,
                usageCount: 0,
                lastUsed: 0,
                errorCount: 0,
                weight: 1,
              ),
            ];
            usePool = pool.length > 1;
            if (apiKey.trim().isEmpty) apiKey = selection.entry.value.trim();
          } else {
            apiKey = selection.entry.value.trim();
            if (pool.isNotEmpty) {
              final first = pool.first;
              pool = <core_proxy.ApiKeyInfo>[
                core_proxy.ApiKeyInfo(
                  id: first.id,
                  key: apiKey,
                  name: first.name,
                  isEnabled: first.isEnabled,
                  availabilityStatus:
                      core_proxy.ApiKeyAvailabilityStatus.untested,
                  usageCount: first.usageCount,
                  lastUsed: first.lastUsed,
                  errorCount: 0,
                  weight: first.weight,
                ),
                ...pool.skip(1),
              ];
            }
          }
        }
        await clients.preferencesModelConfigManager.updateProviderProfile(
          provider: core_proxy.ProviderProfile(
            id: provider.id,
            name: provider.name,
            providerTypeId: provider.providerTypeId,
            providerType: provider.providerType,
            authMethodId: provider.authMethodId,
            endpoint: endpoints.isEmpty
                ? provider.endpoint
                : expandEnvBaseUrl(
                    endpoints.first.entry.value,
                    provider.endpoint,
                  ),
            apiKey: apiKey,
            useMultipleApiKeys: usePool,
            apiKeyPool: pool,
            currentKeyIndex: provider.currentKeyIndex,
            keyRotationMode: provider.keyRotationMode,
            customHeaders: provider.customHeaders,
            requestLimitPerMinute: provider.requestLimitPerMinute,
            maxConcurrentRequests: provider.maxConcurrentRequests,
            models: provider.models,
            modelListCustomized: provider.modelListCustomized,
            lastModelSyncAtMillis: provider.lastModelSyncAtMillis,
            lastModelSyncError: provider.lastModelSyncError,
          ),
        );
        results.add('Updated ${provider.name}.');
      } else if (target.startsWith('create:')) {
        final typeId = target.substring('create:'.length);
        final entry = catalog.firstWhere((c) => c.providerTypeId == typeId);
        final created = await clients.application.createProviderProfile(
          provider: core_proxy.ProviderProfile(
            id: '',
            name: _uniqueProviderName(entry.displayName, occupiedNames),
            providerTypeId: typeId,
            providerType: _providerTypeForId(typeId),
            authMethodId: entry.authMethods.firstOrNull?.id,
            endpoint: endpoints.isEmpty
                ? entry.defaultEndpoint
                : expandEnvBaseUrl(
                    endpoints.first.entry.value,
                    entry.defaultEndpoint,
                  ),
            apiKey: apiKeys.isEmpty ? '' : apiKeys.first.entry.value.trim(),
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
        results.add(
          'Created ${created.name}. Models will sync from the provider.',
        );
      }
    } catch (error) {
      results.add('Could not apply one target: $error');
    }
  }
  return results;
}

/// Opens the .env quick importer. Returns true when anything was applied.
Future<bool> showEnvQuickImportDialog({
  required BuildContext context,
  required GeneratedCoreProxyClients clients,
  required List<core_proxy.ProviderProfile> providers,
}) async {
  final catalog = await clients.application.getProviderCatalogEntries();
  if (!context.mounted) return false;
  final applied = await showDialog<bool>(
    context: context,
    builder: (context) => _EnvQuickImportDialog(
      clients: clients,
      providers: providers,
      catalog: catalog,
    ),
  );
  return applied ?? false;
}

class _EnvRowState {
  _EnvRowState(this.entry, this.mapping)
    : included = mapping.providerTypeId != null,
      field = mapping.field,
      target = 'skip';

  final EnvEntry entry;
  final EnvMapping mapping;
  bool included;
  EnvField field;
  String target;
  bool addToKeyPool = false;
}

class _EnvQuickImportDialog extends StatefulWidget {
  const _EnvQuickImportDialog({
    required this.clients,
    required this.providers,
    required this.catalog,
  });

  final GeneratedCoreProxyClients clients;
  final List<core_proxy.ProviderProfile> providers;
  final List<core_proxy.ProviderCatalogEntry> catalog;

  @override
  State<_EnvQuickImportDialog> createState() => _EnvQuickImportDialogState();
}

class _EnvQuickImportDialogState extends State<_EnvQuickImportDialog> {
  final _pasteController = TextEditingController();
  EnvParseResult? _parsed;
  List<_EnvRowState> _rows = const [];
  bool _busy = false;
  String? _status;

  @override
  void dispose() {
    _pasteController.dispose();
    super.dispose();
  }

  Set<String> get _catalogTypeIds =>
      widget.catalog.map((c) => c.providerTypeId).toSet();

  void _parse() {
    final parsed = parseEnvText(_pasteController.text);
    final rows = <_EnvRowState>[];
    for (final entry in parsed.entries) {
      final mapping = classifyEnvKey(entry.key, _catalogTypeIds);
      final row = _EnvRowState(entry, mapping);
      row.target = _defaultTarget(mapping);
      // Only the last occurrence of a duplicate key starts included, and
      // the preview says so. The user can switch occurrences by hand.
      final isLastOccurrence = !parsed.entries.any(
        (other) =>
            other.key.toUpperCase() == entry.key.toUpperCase() &&
            other.occurrence > entry.occurrence,
      );
      row.included = row.included && isLastOccurrence && !entry.isEmpty;
      rows.add(row);
    }
    setState(() {
      _parsed = parsed;
      _rows = rows;
      _status = parsed.entries.isEmpty
          ? 'No KEY=value lines found.'
          : null;
    });
  }

  String _defaultTarget(EnvMapping mapping) {
    final typeId = mapping.providerTypeId;
    if (typeId == null) return 'skip';
    final existing = widget.providers
        .where((p) => p.providerTypeId == typeId)
        .firstOrNull;
    return existing != null ? 'existing:${existing.id}' : 'create:$typeId';
  }

  Future<void> _pickFile() async {
    final file = await openFile(
      acceptedTypeGroups: const <XTypeGroup>[
        XTypeGroup(
          label: 'Env files',
          extensions: <String>['env', 'txt'],
          mimeTypes: <String>['text/plain'],
        ),
      ],
    );
    if (file == null || !mounted) return;
    try {
      final text = await file.readAsString();
      if (!mounted) return;
      _pasteController.text = text;
      _parse();
    } catch (error) {
      if (mounted) setState(() => _status = 'Could not read that file: $error');
    }
  }

  List<EnvImportSelection> get _selections => <EnvImportSelection>[
    for (final row in _rows)
      if (row.included)
        EnvImportSelection(
          entry: row.entry,
          field: row.field,
          target: row.target,
          addToKeyPool: row.addToKeyPool,
        ),
  ];

  /// Existing non-empty values this import would replace, described with
  /// masked values only, for the explicit overwrite confirmation.
  List<String> _overwrites() {
    final lines = <String>[];
    for (final selection in _selections) {
      if (!selection.target.startsWith('existing:')) continue;
      final provider = widget.providers
          .where((p) => 'existing:${p.id}' == selection.target)
          .firstOrNull;
      if (provider == null) continue;
      if (selection.field == EnvField.apiKey &&
          !selection.addToKeyPool &&
          provider.apiKey.trim().isNotEmpty &&
          provider.apiKey.trim() != selection.entry.value.trim()) {
        lines.add(
          '${provider.name} API key ${maskEnvSecret(provider.apiKey.trim())} '
          'becomes ${selection.entry.maskedValue}',
        );
      }
      if (selection.field == EnvField.endpoint &&
          provider.endpoint.trim().isNotEmpty &&
          provider.endpoint.trim() != selection.entry.value.trim()) {
        lines.add(
          '${provider.name} base URL ${maskEnvUrl(provider.endpoint)} '
          'becomes ${maskEnvUrl(selection.entry.value)}',
        );
      }
    }
    return lines;
  }

  Future<void> _apply() async {
    final selections = _selections;
    final problems = validateEnvImportSelections(selections);
    if (problems.isNotEmpty) {
      setState(() => _status = problems.join('\n'));
      return;
    }
    if (selections.isEmpty) {
      setState(() => _status = 'Nothing is selected to import.');
      return;
    }
    final overwrites = _overwrites();
    if (overwrites.isNotEmpty) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Replace existing values?'),
          content: Text(overwrites.join('\n')),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Replace'),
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
    final results = await applyEnvImportSelections(
      clients: widget.clients,
      selections: selections,
      providers: widget.providers,
      catalog: widget.catalog,
    );
    if (!mounted) return;
    _pasteController.clear();
    setState(() {
      _busy = false;
      _parsed = null;
      _rows = const [];
      _status = results.join('\n');
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AlertDialog(
      title: const Text('Import from .env'),
      content: SizedBox(
        width: 560,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              const Text(
                'Paste .env text or pick a file. Values are masked in the '
                'preview and nothing is applied until you confirm each row.',
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _pasteController,
                minLines: 4,
                maxLines: 8,
                obscureText: false,
                decoration: const InputDecoration(
                  labelText: '.env text',
                  hintText: 'OPENAI_API_KEY=...\nOPENAI_BASE_URL=...',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: <Widget>[
                  OutlinedButton.icon(
                    onPressed: _busy ? null : _pickFile,
                    icon: const Icon(Icons.folder_open, size: 18),
                    label: const Text('Pick .env file'),
                  ),
                  FilledButton.tonalIcon(
                    onPressed: _busy ? null : _parse,
                    icon: const Icon(Icons.preview_outlined, size: 18),
                    label: const Text('Preview mappings'),
                  ),
                ],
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
              if (_parsed != null) ...<Widget>[
                const SizedBox(height: 12),
                if (_parsed!.duplicateKeys.isNotEmpty)
                  Text(
                    'Duplicate keys: ${_parsed!.duplicateKeys.join(', ')}. '
                    'Only the last occurrence starts selected.',
                    style: theme.textTheme.bodySmall,
                  ),
                for (final issue in _parsed!.issues)
                  Text(
                    'Line ${issue.lineNumber}: ${issue.reason}',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.error,
                    ),
                  ),
                for (final row in _rows) _rowWidget(row),
              ],
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(_status != null && _parsed == null),
          child: const Text('Close'),
        ),
        FilledButton(
          onPressed: _busy || _parsed == null ? null : _apply,
          child: const Text('Import selected'),
        ),
      ],
    );
  }

  String _referenceEndpoint(_EnvRowState row) {
    final provider = widget.providers
        .where((p) => 'existing:${p.id}' == row.target)
        .firstOrNull;
    if (provider != null) return provider.endpoint;
    final typeId = row.target.startsWith('create:')
        ? row.target.substring('create:'.length)
        : row.mapping.providerTypeId;
    return widget.catalog
            .where((c) => c.providerTypeId == typeId)
            .firstOrNull
            ?.defaultEndpoint ??
        '';
  }

  Widget _rowWidget(_EnvRowState row) {
    final theme = Theme.of(context);
    final entry = row.entry;
    final unknown = row.mapping.providerTypeId == null;
    final targetOptions = <DropdownMenuItem<String>>[
      const DropdownMenuItem(value: 'skip', child: Text('Skip')),
      for (final provider in widget.providers)
        DropdownMenuItem(
          value: 'existing:${provider.id}',
          child: Text(provider.name, maxLines: 2),
        ),
      for (final catalogEntry in widget.catalog)
        DropdownMenuItem(
          value: 'create:${catalogEntry.providerTypeId}',
          child: Text('Create ${catalogEntry.displayName}', maxLines: 2),
        ),
    ];
    final targetProvider = widget.providers
        .where((p) => 'existing:${p.id}' == row.target)
        .firstOrNull;
    return Card(
      margin: const EdgeInsets.only(top: 8),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(8, 4, 12, 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              value: row.included,
              onChanged: (value) =>
                  setState(() => row.included = value ?? false),
              title: Text(
                '${entry.key} (line ${entry.lineNumber}'
                '${entry.isDuplicate ? ', occurrence ${entry.occurrence}' : ''})',
                maxLines: 2,
              ),
              subtitle: Text(
                entry.isEmpty
                    ? '(empty value)'
                    : row.field == EnvField.endpoint
                    ? maskEnvUrl(entry.value)
                    : entry.maskedValue,
                maxLines: 2,
              ),
            ),
            if (row.field == EnvField.endpoint && !entry.isEmpty)
              Text(
                'Stored as ${maskEnvUrl(expandEnvBaseUrl(entry.value, _referenceEndpoint(row)))}',
                maxLines: 2,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            if (unknown)
              Text(
                'Not recognized as a provider key or base URL. '
                'Assign it by hand or leave it skipped.',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            Wrap(
              spacing: 12,
              runSpacing: 4,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: <Widget>[
                DropdownButton<EnvField>(
                  value: row.field,
                  onChanged: (value) =>
                      setState(() => row.field = value ?? row.field),
                  items: const <DropdownMenuItem<EnvField>>[
                    DropdownMenuItem(
                      value: EnvField.apiKey,
                      child: Text('API key'),
                    ),
                    DropdownMenuItem(
                      value: EnvField.endpoint,
                      child: Text('Base URL'),
                    ),
                    DropdownMenuItem(
                      value: EnvField.unknown,
                      child: Text('Unassigned'),
                    ),
                  ],
                ),
                DropdownButton<String>(
                  value: row.target,
                  onChanged: (value) =>
                      setState(() => row.target = value ?? 'skip'),
                  items: targetOptions,
                ),
                if (row.field == EnvField.apiKey &&
                    targetProvider != null &&
                    targetProvider.apiKeyPool.isNotEmpty)
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Switch(
                        value: row.addToKeyPool,
                        onChanged: (value) =>
                            setState(() => row.addToKeyPool = value),
                      ),
                      const Text('Add to key pool'),
                    ],
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
