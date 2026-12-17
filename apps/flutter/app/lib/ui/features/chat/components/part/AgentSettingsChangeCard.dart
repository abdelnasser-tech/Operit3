// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../settings/system/AgentSettingsAccessSettingsPanel.dart';

/// Undo card shown in chat after an agent settings change applies.
///
/// Parses the SETTINGS_CHANGE_JSON marker the Rust gate appends to the
/// command result. Undo runs the stored inverse command through the core
/// command executor as a direct user action, restoring the exact before
/// value. Theme colors only, so AMOLED Red holds.
class AgentSettingsChangeCard extends StatefulWidget {
  const AgentSettingsChangeCard({super.key, required this.change});

  final AgentSettingsChange change;

  /// Builds a card when the tool result carries a settings change marker.
  static Widget? maybeFromResult(String result) {
    final change = AgentSettingsChange.fromToolResult(result);
    if (change == null || change.status != 'applied') return null;
    return AgentSettingsChangeCard(change: change);
  }

  @override
  State<AgentSettingsChangeCard> createState() =>
      _AgentSettingsChangeCardState();
}

class _AgentSettingsChangeCardState extends State<AgentSettingsChangeCard> {
  bool _undoing = false;
  bool _undone = false;
  String? _error;

  Future<void> _undo() async {
    setState(() {
      _undoing = true;
      _error = null;
    });
    try {
      const clients = GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
      final value = await clients.application.runCoreCommand(
        args: <String>['prefs', 'undo', widget.change.id],
      );
      if (value is Map) {
        final stderr = value['stderr']?.toString().trim() ?? '';
        if (stderr.isNotEmpty) throw StateError(stderr);
      }
      if (!mounted) return;
      setState(() => _undone = true);
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = '$error');
    } finally {
      if (mounted) setState(() => _undoing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final change = widget.change;
    return Container(
      margin: const EdgeInsets.only(top: 6, bottom: 4),
      padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerHighest.withValues(
          alpha: 0.45,
        ),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: theme.colorScheme.outlineVariant.withValues(alpha: 0.6),
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(
            change.sensitive
                ? Icons.lock_outline
                : Icons.settings_outlined,
            size: 18,
            color: theme.colorScheme.onSurfaceVariant,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  _undone
                      ? 'Settings change undone'
                      : 'Agent changed a setting',
                  style: theme.textTheme.labelLarge,
                ),
                const SizedBox(height: 2),
                Text(
                  '${change.setting}: ${change.before} -> ${change.after}'
                  '${change.sensitive ? ' (sensitive, you approved it)' : ''}',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
                if (_error != null)
                  Text(
                    'Undo failed: $_error',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.error,
                    ),
                  ),
              ],
            ),
          ),
          if (!_undone && change.undoAvailable)
            TextButton(
              onPressed: _undoing ? null : () => unawaited(_undo()),
              child: Text(_undoing ? 'Undoing' : 'Undo'),
            )
          else if (!_undone)
            Padding(
              padding: const EdgeInsets.only(right: 8, top: 8),
              child: Text(
                'No Undo',
                style: theme.textTheme.labelSmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ),
        ],
      ),
    );
  }
}
