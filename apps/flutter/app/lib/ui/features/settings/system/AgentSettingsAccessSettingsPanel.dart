// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// Agent settings access modes. Values match the Rust gate exactly.
abstract final class AgentSettingsAccessMode {
  /// The agent cannot change settings at all.
  static const String off = 'off';

  /// Every change asks on a card in chat. The default, narrower than
  /// Harness Allowed.
  static const String ask = 'ask';

  /// Non-sensitive changes apply right away with an Undo card.
  /// Sensitive changes still ask.
  static const String allowed = 'allowed';

  static const List<String> all = <String>[off, ask, allowed];

  static String normalize(Object? value) =>
      all.contains(value) ? value! as String : ask;

  static String label(String mode) => switch (mode) {
    off => 'Off',
    allowed => 'Allowed with Undo',
    _ => 'Ask first',
  };

  static String description(String mode) => switch (mode) {
    off => 'The agent cannot change settings. It can only tell you what '
        'to change.',
    allowed => 'Changes apply right away and show an Undo card in chat '
        'with before and after values. Sensitive settings still ask.',
    _ => 'Every settings change shows a card in chat with before and '
        'after values. Nothing applies until you tap Apply change. '
        'This is the default.',
  };
}

/// Sensitive categories that always ask, in every mode. Kept in step with
/// SENSITIVE_CATEGORIES in the Rust settings gate.
const List<String> agentSettingsSensitiveCategories = <String>[
  'App lock and biometric unlock',
  'API keys and provider credentials',
  'Provider endpoints, creation, deletion, import, and export',
  'Tool permissions and the global approval mode',
  'Root, Shizuku, accessibility, and device access',
  'Backup, export, storage migration, and sync state',
  'App updates',
  'The agent settings access mode itself',
];

/// Agent settings access, stored in extra_settings
/// agent_settings_access_v1. The Rust gate reads the same key and fails
/// closed to ask-first on any unknown value. The mode can only be changed
/// here, never by an agent command.
class AgentSettingsAccessSettings {
  const AgentSettingsAccessSettings({this.mode = AgentSettingsAccessMode.ask});

  static const String fileName = 'extra_settings.preferences.json';
  static const String key = 'agent_settings_access_v1';
  static const String changesKey = 'agent_settings_changes_v1';

  final String mode;

  factory AgentSettingsAccessSettings.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    return AgentSettingsAccessSettings(
      mode: AgentSettingsAccessMode.normalize(json['mode']),
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{'mode': mode};

  static Future<AgentSettingsAccessSettings> load([
    GeneratedCoreProxyClients? clients,
  ]) async {
    try {
      final stored =
          await (clients ??
                  const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()))
              .preferencesPreferenceStorageManager
              .getPreference(fileName: fileName, key: key);
      return AgentSettingsAccessSettings.fromJson(stored);
    } catch (_) {
      return const AgentSettingsAccessSettings();
    }
  }
}

/// One journaled agent settings change, as recorded by the Rust gate.
class AgentSettingsChange {
  const AgentSettingsChange({
    required this.id,
    required this.setting,
    required this.before,
    required this.after,
    required this.status,
    required this.sensitive,
    required this.undoAvailable,
  });

  final String id;
  final String setting;
  final String before;
  final String after;
  final String status;
  final bool sensitive;
  final bool undoAvailable;

  static String displayValue(Object? value) =>
      value is String ? value : '$value';

  factory AgentSettingsChange.fromJson(Map<String, Object?> json) {
    return AgentSettingsChange(
      id: json['id']?.toString() ?? '',
      setting: json['setting']?.toString() ?? 'Setting',
      before: displayValue(json['before']),
      after: displayValue(json['after']),
      status: json['status']?.toString() ?? '',
      sensitive: json['sensitive'] == true,
      undoAvailable: json['undoAvailable'] == true,
    );
  }

  /// Parses the SETTINGS_CHANGE_JSON marker line from a tool result.
  static AgentSettingsChange? fromToolResult(String result) {
    const marker = 'SETTINGS_CHANGE_JSON:';
    final index = result.lastIndexOf(marker);
    if (index < 0) return null;
    final line = result.substring(index + marker.length).split('\n').first;
    try {
      final decoded = jsonDecode(line);
      if (decoded is Map) {
        return AgentSettingsChange.fromJson(
          Map<String, Object?>.from(decoded),
        );
      }
    } catch (_) {
      return null;
    }
    return null;
  }
}

class AgentSettingsAccessSettingsPanel extends StatefulWidget {
  const AgentSettingsAccessSettingsPanel({super.key});

  @override
  State<AgentSettingsAccessSettingsPanel> createState() =>
      _AgentSettingsAccessSettingsPanelState();
}

class _AgentSettingsAccessSettingsPanelState
    extends State<AgentSettingsAccessSettingsPanel> {
  final GeneratedCoreProxyClients _clients = const GeneratedCoreProxyClients(
    ProxyCoreRuntimeBridge(),
  );
  AgentSettingsAccessSettings _settings =
      const AgentSettingsAccessSettings();
  List<AgentSettingsChange> _changes = const <AgentSettingsChange>[];
  bool _loaded = false;
  String? _undoingId;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    final settings = await AgentSettingsAccessSettings.load(_clients);
    var changes = const <AgentSettingsChange>[];
    try {
      final stored = await _clients.preferencesPreferenceStorageManager
          .getPreference(
            fileName: AgentSettingsAccessSettings.fileName,
            key: AgentSettingsAccessSettings.changesKey,
          );
      if (stored is List) {
        changes = stored
            .whereType<Map>()
            .map(
              (entry) => AgentSettingsChange.fromJson(
                Map<String, Object?>.from(entry),
              ),
            )
            .toList()
            .reversed
            .toList();
      }
    } catch (_) {
      changes = const <AgentSettingsChange>[];
    }
    if (!mounted) return;
    setState(() {
      _settings = settings;
      _changes = changes;
      _loaded = true;
    });
  }

  Future<void> _saveMode(String mode) async {
    final next = AgentSettingsAccessSettings(mode: mode);
    setState(() => _settings = next);
    try {
      await _clients.preferencesPreferenceStorageManager.setPreference(
        fileName: AgentSettingsAccessSettings.fileName,
        key: AgentSettingsAccessSettings.key,
        value: next.toJson(),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Agent settings access save failed: $error')),
      );
    }
  }

  Future<void> _undo(AgentSettingsChange change) async {
    setState(() => _undoingId = change.id);
    try {
      final value = await _clients.application.runCoreCommand(
        args: <String>['prefs', 'undo', change.id],
      );
      if (value is Map) {
        final stderr = value['stderr']?.toString().trim() ?? '';
        if (stderr.isNotEmpty) throw StateError(stderr);
      }
      await _load();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Undo failed: $error')));
    } finally {
      if (mounted) setState(() => _undoingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: <Widget>[
          Text('Agent settings access', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text(
            'Whether the agent may change settings from chat. Every change '
            'captures before and after values and shows an Undo card in '
            'chat. A change suggested by tool output or web content still '
            'has to pass this gate; the card is the approval, and the '
            'model cannot answer it itself.',
          ),
          if (!_loaded) const LinearProgressIndicator(),
          const SizedBox(height: 16),
          Text('Access mode', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          for (final mode in AgentSettingsAccessMode.all)
            RadioListTile<String>(
              contentPadding: EdgeInsets.zero,
              title: Text(AgentSettingsAccessMode.label(mode)),
              subtitle: Text(AgentSettingsAccessMode.description(mode)),
              value: mode,
              groupValue: _settings.mode,
              onChanged: (value) {
                if (value != null) unawaited(_saveMode(value));
              },
            ),
          const Divider(height: 32),
          Text(
            'Sensitive settings always ask',
            style: theme.textTheme.titleMedium,
          ),
          const SizedBox(height: 4),
          const Text(
            'In every mode, including Allowed with Undo, these ask on a '
            'card in chat first. Credential values are never shown or '
            'stored in the change history.',
          ),
          const SizedBox(height: 8),
          for (final category in agentSettingsSensitiveCategories)
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              leading: const Icon(Icons.lock_outline, size: 18),
              title: Text(category),
            ),
          const Divider(height: 32),
          Text('Recent agent changes', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          const Text(
            'Newest first. Undo restores the exact previous value.',
          ),
          const SizedBox(height: 8),
          if (_changes.isEmpty)
            const Text('No agent settings changes yet.')
          else
            for (final change in _changes.take(20))
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(change.setting),
                subtitle: Text(
                  '${change.before} -> ${change.after} [${change.status}]'
                  '${change.sensitive ? ' sensitive' : ''}',
                ),
                trailing:
                    change.status == 'applied' && change.undoAvailable
                    ? TextButton(
                        onPressed: _undoingId == change.id
                            ? null
                            : () => unawaited(_undo(change)),
                        child: const Text('Undo'),
                      )
                    : null,
              ),
        ],
      ),
    );
  }
}
