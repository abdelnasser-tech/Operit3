// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// Loop guard settings, stored in extra_settings loop_guard_v1 and
/// read by the native guard in the tool execution path. On by default.
/// Defaults catch a repeated identical failure by the third attempt:
/// nudge, then reflect gate, then hard cap, then pause and ask.
class LoopGuardSettings {
  const LoopGuardSettings({
    this.enabled = true,
    this.identicalCallThreshold = 4,
    this.identicalFailureThreshold = 3,
    this.windowSize = 24,
    this.cycleDetection = true,
    this.cycleThreshold = 3,
    this.nudge = true,
    this.reflectGate = true,
    this.hardCap = 5,
    this.pauseAndAsk = true,
    this.pauseThreshold = 8,
    this.autoEscalate = false,
    this.noProgressThreshold = 10,
    this.profileAssignments = defaultProfileAssignments,
    this.resetEpoch = 0,
  });

  static const List<Map<String, String>> defaultProfileAssignments =
      <Map<String, String>>[
        <String, String>{'pattern': 'small', 'profile': 'strict'},
        <String, String>{'pattern': 'mini', 'profile': 'strict'},
        <String, String>{'pattern': 'nano', 'profile': 'strict'},
        <String, String>{'pattern': 'tiny', 'profile': 'strict'},
        <String, String>{'pattern': 'lite', 'profile': 'strict'},
        <String, String>{'pattern': 'flash', 'profile': 'strict'},
        <String, String>{'pattern': 'inkling', 'profile': 'strict'},
        <String, String>{'pattern': 'haiku', 'profile': 'strict'},
        <String, String>{'pattern': '7b', 'profile': 'strict'},
        <String, String>{'pattern': '8b', 'profile': 'strict'},
        <String, String>{'pattern': '3b', 'profile': 'strict'},
        <String, String>{'pattern': '1b', 'profile': 'strict'},
        <String, String>{'pattern': '0.5b', 'profile': 'strict'},
      ];

  final bool enabled;
  final int identicalCallThreshold;
  final int identicalFailureThreshold;
  final int windowSize;
  final bool cycleDetection;
  final int cycleThreshold;
  final bool nudge;
  final bool reflectGate;
  final int hardCap;
  final bool pauseAndAsk;
  final int pauseThreshold;
  final bool autoEscalate;
  final int noProgressThreshold;
  final List<Map<String, String>> profileAssignments;
  final int resetEpoch;

  factory LoopGuardSettings.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    int num_(String key, int fallback, int min, int max) =>
        ((json[key] as num?)?.toInt() ?? fallback).clamp(min, max);
    bool flag(String key, bool fallback) => json[key] as bool? ?? fallback;
    final rawAssignments = json['profileAssignments'];
    final assignments = rawAssignments is List
        ? rawAssignments
              .whereType<Map>()
              .map(
                (row) => <String, String>{
                  'pattern': '${row['pattern'] ?? ''}'.trim().toLowerCase(),
                  'profile': '${row['profile'] ?? 'standard'}'
                      .trim()
                      .toLowerCase(),
                },
              )
              .where(
                (row) =>
                    row['pattern']!.isNotEmpty &&
                    const <String>{
                      'strict',
                      'standard',
                      'relaxed',
                    }.contains(row['profile']),
              )
              .toList()
        : <Map<String, String>>[];
    return LoopGuardSettings(
      enabled: flag('enabled', true),
      identicalCallThreshold: num_('identicalCallThreshold', 4, 2, 50),
      identicalFailureThreshold: num_('identicalFailureThreshold', 3, 2, 50),
      windowSize: num_('windowSize', 24, 4, 200),
      cycleDetection: flag('cycleDetection', true),
      cycleThreshold: num_('cycleThreshold', 3, 2, 20),
      nudge: flag('nudge', true),
      reflectGate: flag('reflectGate', true),
      hardCap: num_('hardCap', 5, 2, 100),
      pauseAndAsk: flag('pauseAndAsk', true),
      pauseThreshold: num_('pauseThreshold', 8, 3, 200),
      autoEscalate: flag('autoEscalate', false),
      noProgressThreshold: num_('noProgressThreshold', 10, 3, 200),
      profileAssignments: assignments.isEmpty
          ? defaultProfileAssignments
          : assignments,
      resetEpoch: (json['resetEpoch'] as num?)?.toInt() ?? 0,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'enabled': enabled,
    'identicalCallThreshold': identicalCallThreshold,
    'identicalFailureThreshold': identicalFailureThreshold,
    'windowSize': windowSize,
    'cycleDetection': cycleDetection,
    'cycleThreshold': cycleThreshold,
    'nudge': nudge,
    'reflectGate': reflectGate,
    'hardCap': hardCap,
    'pauseAndAsk': pauseAndAsk,
    'pauseThreshold': pauseThreshold,
    'autoEscalate': autoEscalate,
    'noProgressThreshold': noProgressThreshold,
    'profileAssignments': profileAssignments,
    'resetEpoch': resetEpoch,
  };

  String profileFor(String providerId, String modelId) {
    final identity = '$providerId:$modelId'.toLowerCase();
    for (final row in profileAssignments) {
      if (identity.contains(row['pattern']!)) return row['profile']!;
    }
    return 'standard';
  }

  LoopGuardSettings copyWith({
    bool? enabled,
    int? identicalCallThreshold,
    int? identicalFailureThreshold,
    int? windowSize,
    bool? cycleDetection,
    int? cycleThreshold,
    bool? nudge,
    bool? reflectGate,
    int? hardCap,
    bool? pauseAndAsk,
    int? pauseThreshold,
    bool? autoEscalate,
    int? noProgressThreshold,
    List<Map<String, String>>? profileAssignments,
    int? resetEpoch,
  }) {
    return LoopGuardSettings(
      enabled: enabled ?? this.enabled,
      identicalCallThreshold:
          identicalCallThreshold ?? this.identicalCallThreshold,
      identicalFailureThreshold:
          identicalFailureThreshold ?? this.identicalFailureThreshold,
      windowSize: windowSize ?? this.windowSize,
      cycleDetection: cycleDetection ?? this.cycleDetection,
      cycleThreshold: cycleThreshold ?? this.cycleThreshold,
      nudge: nudge ?? this.nudge,
      reflectGate: reflectGate ?? this.reflectGate,
      hardCap: hardCap ?? this.hardCap,
      pauseAndAsk: pauseAndAsk ?? this.pauseAndAsk,
      pauseThreshold: pauseThreshold ?? this.pauseThreshold,
      autoEscalate: autoEscalate ?? this.autoEscalate,
      noProgressThreshold: noProgressThreshold ?? this.noProgressThreshold,
      profileAssignments: profileAssignments ?? this.profileAssignments,
      resetEpoch: resetEpoch ?? this.resetEpoch,
    );
  }
}

class LoopGuardSettingsPanel extends StatefulWidget {
  const LoopGuardSettingsPanel({super.key});

  @override
  State<LoopGuardSettingsPanel> createState() => _LoopGuardSettingsPanelState();
}

class _LoopGuardSettingsPanelState extends State<LoopGuardSettingsPanel> {
  static const String _fileName = 'extra_settings.preferences.json';
  static const String _key = 'loop_guard_v1';
  static const String _statsKey = 'loop_guard_stats_v1';

  final GeneratedCoreProxyClients _clients = const GeneratedCoreProxyClients(
    ProxyCoreRuntimeBridge(),
  );
  LoopGuardSettings _settings = const LoopGuardSettings();
  Map<String, Object?> _stats = const <String, Object?>{};
  bool _loaded = false;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      final stored = await _clients.preferencesPreferenceStorageManager
          .getPreference(fileName: _fileName, key: _key);
      final stats = await _clients.preferencesPreferenceStorageManager
          .getPreference(fileName: _fileName, key: _statsKey);
      if (!mounted) return;
      setState(() {
        _settings = LoopGuardSettings.fromJson(stored);
        _stats = stats is Map
            ? Map<String, Object?>.from(stats)
            : const <String, Object?>{};
        _loaded = true;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loaded = true);
    }
  }

  Future<void> _save(LoopGuardSettings next) async {
    setState(() => _settings = next);
    try {
      await _clients.preferencesPreferenceStorageManager.setPreference(
        fileName: _fileName,
        key: _key,
        value: next.toJson(),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Loop Guard save failed: $error')));
    }
  }

  Future<void> _resetCounters() async {
    await _save(_settings.copyWith(resetEpoch: _settings.resetEpoch + 1));
    try {
      await _clients.preferencesPreferenceStorageManager.setPreference(
        fileName: _fileName,
        key: _statsKey,
        value: const <String, Object?>{},
      );
    } catch (_) {}
    if (!mounted) return;
    setState(() => _stats = const <String, Object?>{});
  }

  Widget _switch(
    String title,
    String subtitle,
    bool value,
    ValueChanged<bool> onChanged,
  ) {
    return SwitchListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(title),
      subtitle: Text(subtitle),
      value: value,
      onChanged: _settings.enabled || title.startsWith('Loop guard')
          ? onChanged
          : null,
    );
  }

  Widget _stepper(
    String title,
    String subtitle,
    int value,
    int min,
    int max,
    ValueChanged<int> onChanged,
  ) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(title),
      subtitle: Text(subtitle),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          IconButton(
            icon: const Icon(Icons.remove_circle_outline),
            onPressed: value > min ? () => onChanged(value - 1) : null,
          ),
          Text('$value', style: Theme.of(context).textTheme.titleMedium),
          IconButton(
            icon: const Icon(Icons.add_circle_outline),
            onPressed: value < max ? () => onChanged(value + 1) : null,
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final s = _settings;
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: <Widget>[
          Text('Loop Guard', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text(
            'Stops weak models looping on the same failing tool call. '
            'Detection runs in the host tool path for every provider and '
            'model, including local and package providers. Ladder: nudge, '
            'reflect gate, hard cap, pause and ask. User messages and stop '
            'are never blocked, history is never deleted, and guard errors '
            'fail open.',
          ),
          if (!_loaded) const LinearProgressIndicator(),
          const SizedBox(height: 12),
          _switch(
            'Loop guard enabled',
            'Master switch. On by default.',
            s.enabled,
            (v) => unawaited(_save(s.copyWith(enabled: v))),
          ),
          _stepper(
            'Identical failure threshold',
            'Nudge when an identical call has failed this many times counting the next attempt. Default 3 catches the third attempt.',
            s.identicalFailureThreshold,
            2,
            50,
            (v) => unawaited(_save(s.copyWith(identicalFailureThreshold: v))),
          ),
          _stepper(
            'Identical call threshold',
            'Nudge on this many identical calls in the window, success or failure. Default 4.',
            s.identicalCallThreshold,
            2,
            50,
            (v) => unawaited(_save(s.copyWith(identicalCallThreshold: v))),
          ),
          _stepper(
            'Window size',
            'Recent calls remembered per chat, across turns. Default 24.',
            s.windowSize,
            4,
            200,
            (v) => unawaited(_save(s.copyWith(windowSize: v))),
          ),
          _switch(
            'Cycle detection',
            'Detect A-B-A-B and A-B-C-A-B-C repeating sequences.',
            s.cycleDetection,
            (v) => unawaited(_save(s.copyWith(cycleDetection: v))),
          ),
          _stepper(
            'Cycle repetitions',
            'Repetitions of a cycle before it counts as a loop. Default 3.',
            s.cycleThreshold,
            2,
            20,
            (v) => unawaited(_save(s.copyWith(cycleThreshold: v))),
          ),
          _stepper(
            'No-progress threshold',
            'Calls with no successful result and no new output before nudging. Default 10.',
            s.noProgressThreshold,
            3,
            200,
            (v) => unawaited(_save(s.copyWith(noProgressThreshold: v))),
          ),
          _switch(
            'Nudge',
            'First step: refuse the repeat once, naming tool, count, and error signature.',
            s.nudge,
            (v) => unawaited(_save(s.copyWith(nudge: v))),
          ),
          _switch(
            'Reflect gate',
            'After a nudge, identical calls need a short plan in text first.',
            s.reflectGate,
            (v) => unawaited(_save(s.copyWith(reflectGate: v))),
          ),
          _stepper(
            'Hard cap',
            'Identical failures at which identical calls are blocked outright. Other tools still work. Default 5.',
            s.hardCap,
            2,
            100,
            (v) => unawaited(_save(s.copyWith(hardCap: v))),
          ),
          _switch(
            'Pause and ask',
            'Stop the turn with a summary card: continue, switch model, or stop.',
            s.pauseAndAsk,
            (v) => unawaited(_save(s.copyWith(pauseAndAsk: v))),
          ),
          _stepper(
            'Pause threshold',
            'Identical attempts, including blocked ones, before pausing. Default 8.',
            s.pauseThreshold,
            3,
            200,
            (v) => unawaited(_save(s.copyWith(pauseThreshold: v))),
          ),
          _switch(
            'Auto-escalate offer',
            'On pause, offer the first configured fallback model. Never switches silently.',
            s.autoEscalate,
            (v) => unawaited(_save(s.copyWith(autoEscalate: v))),
          ),
          const Divider(height: 32),
          Text('Strictness profiles', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          const Text(
            'First matching model name pattern wins. Strict catches one '
            'failure earlier, relaxed allows two more. Small models are '
            'strict by default. Edit or remove any assignment.',
          ),
          const SizedBox(height: 8),
          for (var i = 0; i < s.profileAssignments.length; i++)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(s.profileAssignments[i]['pattern']!),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  DropdownButton<String>(
                    value: s.profileAssignments[i]['profile'],
                    items: const <DropdownMenuItem<String>>[
                      DropdownMenuItem(value: 'strict', child: Text('Strict')),
                      DropdownMenuItem(
                        value: 'standard',
                        child: Text('Standard'),
                      ),
                      DropdownMenuItem(
                        value: 'relaxed',
                        child: Text('Relaxed'),
                      ),
                    ],
                    onChanged: (profile) {
                      if (profile == null) return;
                      final rows = List<Map<String, String>>.from(
                        s.profileAssignments,
                      );
                      rows[i] = <String, String>{
                        'pattern': rows[i]['pattern']!,
                        'profile': profile,
                      };
                      unawaited(_save(s.copyWith(profileAssignments: rows)));
                    },
                  ),
                  IconButton(
                    icon: const Icon(Icons.delete_outline),
                    onPressed: () {
                      final rows = List<Map<String, String>>.from(
                        s.profileAssignments,
                      )..removeAt(i);
                      unawaited(_save(s.copyWith(profileAssignments: rows)));
                    },
                  ),
                ],
              ),
            ),
          OutlinedButton.icon(
            onPressed: () async {
              final controller = TextEditingController();
              final pattern = await showDialog<String>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: const Text('Add model pattern'),
                  content: TextField(
                    controller: controller,
                    decoration: const InputDecoration(
                      labelText: 'Model name contains',
                      hintText: 'for example qwen',
                    ),
                  ),
                  actions: <Widget>[
                    TextButton(
                      onPressed: () => Navigator.pop(dialogContext),
                      child: const Text('Cancel'),
                    ),
                    FilledButton(
                      onPressed: () =>
                          Navigator.pop(dialogContext, controller.text),
                      child: const Text('Add strict'),
                    ),
                  ],
                ),
              );
              final cleaned = pattern?.trim().toLowerCase() ?? '';
              if (cleaned.isEmpty) return;
              final rows = List<Map<String, String>>.from(s.profileAssignments)
                ..insert(0, <String, String>{
                  'pattern': cleaned,
                  'profile': 'strict',
                });
              await _save(s.copyWith(profileAssignments: rows));
            },
            icon: const Icon(Icons.add),
            label: const Text('Add model pattern'),
          ),
          const Divider(height: 32),
          Text('Counters', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          Text(
            'Calls ${_stats['calls'] ?? 0}, repeats blocked '
            '${_stats['repeatsBlocked'] ?? 0}, nudges ${_stats['nudges'] ?? 0}, '
            'reflect blocks ${_stats['reflectBlocks'] ?? 0}, hard caps '
            '${_stats['hardCaps'] ?? 0}, pauses ${_stats['pauses'] ?? 0}. '
            'Exact counts from the native guard, never estimated.',
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => unawaited(_resetCounters()),
            icon: const Icon(Icons.restart_alt),
            label: const Text('Reset counters'),
          ),
        ],
      ),
    );
  }
}
