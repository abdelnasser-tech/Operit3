// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// Steering modes for a message sent while the model is working.
///
/// Values match the Rust pending queue modes exactly.
abstract final class SteeringMode {
  /// Send automatically after the current task finishes. The default.
  static const String afterTask = 'afterTask';

  /// Steer the active turn after its current step, without interrupting it.
  static const String steer = 'steer';

  /// Hold in the queue until sent manually. Never auto-sends.
  static const String hold = 'hold';

  static const List<String> all = <String>[afterTask, steer, hold];

  static String normalize(Object? value) =>
      all.contains(value) ? value! as String : afterTask;

  static String label(String mode) => switch (mode) {
    steer => 'Steer after step',
    hold => 'Hold in queue',
    _ => 'Send after task',
  };

  static String description(String mode) => switch (mode) {
    steer =>
      'Guide the running turn at its next step, without interrupting it. '
          'Text only, attachments queue instead.',
    hold => 'Stay in the queue until you send it manually. Never auto-sends.',
    _ => 'Queue it and send automatically when the current reply finishes.',
  };

  /// Next mode in the cycle used by the queue panel mode button.
  static String next(String mode) =>
      all[(all.indexOf(normalize(mode)) + 1) % all.length];
}

/// Steering, queue, and question card settings.
///
/// Stored in extra_settings steering_queue_v1. The native question broker
/// reads the same key for auto-continue, so defaults here and in Rust must
/// agree: auto-continue off, 5 minute timeout when enabled, notification on.
class SteeringQueueSettings {
  const SteeringQueueSettings({
    this.defaultMode = SteeringMode.afterTask,
    this.questionAutoContinue = false,
    this.questionAutoContinueMinutes = 5,
    this.questionNotification = true,
  });

  static const String fileName = 'extra_settings.preferences.json';
  static const String key = 'steering_queue_v1';

  /// Mode applied when the user taps send while the model is working.
  /// The send-options menu always offers every mode per message.
  final String defaultMode;

  /// Pick the recommended question option after the timeout. Off by
  /// default: acting without the user's choice must be explicit opt-in.
  final bool questionAutoContinue;

  /// Minutes before auto-continue picks the recommended option, 1 to 120.
  final int questionAutoContinueMinutes;

  /// Notify when a question card is waiting, tap opens the chat.
  final bool questionNotification;

  factory SteeringQueueSettings.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    return SteeringQueueSettings(
      defaultMode: SteeringMode.normalize(json['defaultMode']),
      questionAutoContinue: json['questionAutoContinue'] as bool? ?? false,
      questionAutoContinueMinutes:
          ((json['questionAutoContinueMinutes'] as num?)?.toInt() ?? 5).clamp(
            1,
            120,
          ),
      questionNotification: json['questionNotification'] as bool? ?? true,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'defaultMode': defaultMode,
    'questionAutoContinue': questionAutoContinue,
    'questionAutoContinueMinutes': questionAutoContinueMinutes,
    'questionNotification': questionNotification,
  };

  SteeringQueueSettings copyWith({
    String? defaultMode,
    bool? questionAutoContinue,
    int? questionAutoContinueMinutes,
    bool? questionNotification,
  }) {
    return SteeringQueueSettings(
      defaultMode: defaultMode ?? this.defaultMode,
      questionAutoContinue: questionAutoContinue ?? this.questionAutoContinue,
      questionAutoContinueMinutes:
          questionAutoContinueMinutes ?? this.questionAutoContinueMinutes,
      questionNotification: questionNotification ?? this.questionNotification,
    );
  }

  /// Loads settings, falling back to defaults on any storage failure.
  static Future<SteeringQueueSettings> load([
    GeneratedCoreProxyClients? clients,
  ]) async {
    try {
      final stored =
          await (clients ??
                  const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()))
              .preferencesPreferenceStorageManager
              .getPreference(fileName: fileName, key: key);
      return SteeringQueueSettings.fromJson(stored);
    } catch (_) {
      return const SteeringQueueSettings();
    }
  }
}

class SteeringQueueSettingsPanel extends StatefulWidget {
  const SteeringQueueSettingsPanel({super.key});

  @override
  State<SteeringQueueSettingsPanel> createState() =>
      _SteeringQueueSettingsPanelState();
}

class _SteeringQueueSettingsPanelState
    extends State<SteeringQueueSettingsPanel> {
  final GeneratedCoreProxyClients _clients = const GeneratedCoreProxyClients(
    ProxyCoreRuntimeBridge(),
  );
  SteeringQueueSettings _settings = const SteeringQueueSettings();
  bool _loaded = false;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    final settings = await SteeringQueueSettings.load(_clients);
    if (!mounted) return;
    setState(() {
      _settings = settings;
      _loaded = true;
    });
  }

  Future<void> _save(SteeringQueueSettings next) async {
    setState(() => _settings = next);
    try {
      await _clients.preferencesPreferenceStorageManager.setPreference(
        fileName: SteeringQueueSettings.fileName,
        key: SteeringQueueSettings.key,
        value: next.toJson(),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Steering and Queue save failed: $error')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final s = _settings;
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: <Widget>[
          Text('Steering and Queue', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text(
            'What happens when you send while the model is working, and how '
            'structured question cards behave. Queued messages persist '
            'across restarts, can be edited, reordered, removed, steered, '
            'held, or sent now from the queue panel above the composer.',
          ),
          if (!_loaded) const LinearProgressIndicator(),
          const SizedBox(height: 16),
          Text('Default send mode', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          const Text(
            'Applied when you tap send during a running turn. The '
            'send-options menu next to send always lets you choose per '
            'message, including interrupt and send now.',
          ),
          const SizedBox(height: 8),
          for (final mode in SteeringMode.all)
            RadioListTile<String>(
              contentPadding: EdgeInsets.zero,
              title: Text(SteeringMode.label(mode)),
              subtitle: Text(SteeringMode.description(mode)),
              value: mode,
              groupValue: s.defaultMode,
              onChanged: (value) {
                if (value != null) {
                  unawaited(_save(s.copyWith(defaultMode: value)));
                }
              },
            ),
          const Divider(height: 32),
          Text('Question cards', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          const Text(
            'When the model asks a structured question, a card appears in '
            'chat with tappable options and optional free text.',
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Question notification'),
            subtitle: const Text(
              'Notify when a question is waiting. Tapping opens the chat '
              'at the card.',
            ),
            value: s.questionNotification,
            onChanged: (v) =>
                unawaited(_save(s.copyWith(questionNotification: v))),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Auto-continue questions'),
            subtitle: const Text(
              'Off by default. When on, the recommended option is picked '
              'after the timeout below and the model is told it was '
              'auto-continued, never silently.',
            ),
            value: s.questionAutoContinue,
            onChanged: (v) =>
                unawaited(_save(s.copyWith(questionAutoContinue: v))),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Auto-continue timeout'),
            subtitle: Text(
              'Minutes before the recommended option is picked. '
              'Default 5, range 1 to 120.',
            ),
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                IconButton(
                  icon: const Icon(Icons.remove_circle_outline),
                  onPressed:
                      s.questionAutoContinue &&
                          s.questionAutoContinueMinutes > 1
                      ? () => unawaited(
                          _save(
                            s.copyWith(
                              questionAutoContinueMinutes:
                                  s.questionAutoContinueMinutes - 1,
                            ),
                          ),
                        )
                      : null,
                ),
                Text(
                  '${s.questionAutoContinueMinutes}',
                  style: theme.textTheme.titleMedium,
                ),
                IconButton(
                  icon: const Icon(Icons.add_circle_outline),
                  onPressed:
                      s.questionAutoContinue &&
                          s.questionAutoContinueMinutes < 120
                      ? () => unawaited(
                          _save(
                            s.copyWith(
                              questionAutoContinueMinutes:
                                  s.questionAutoContinueMinutes + 1,
                            ),
                          ),
                        )
                      : null,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
