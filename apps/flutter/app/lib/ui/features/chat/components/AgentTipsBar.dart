// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../data/preferences/SystemSettingsStore.dart';

/// Short feature tips shown while a task runs, only when the
/// Tips while the agent works setting is on. Default off.
const List<String> agentWorkTips = <String>[
  'Tip: Steering and Queue settings choose what send does while the model works.',
  'Tip: Loop Guard stops weak models repeating the same failing tool call.',
  'Tip: Provider fallback can switch models on quota errors, with a visible note.',
  'Tip: Self-Improvement turns repeated failures into verified lessons.',
  'Tip: Per-chat instruction overrides keep, replace, or turn off global instructions.',
  'Tip: Image frequency controls how often replies include pictures.',
];

/// Rotating tip bar above the composer while [working] is true.
class AgentTipsBar extends StatefulWidget {
  const AgentTipsBar({super.key, required this.working});

  final bool working;

  @override
  State<AgentTipsBar> createState() => _AgentTipsBarState();
}

class _AgentTipsBarState extends State<AgentTipsBar> {
  Timer? _timer;
  int _index = 0;

  bool get _enabled =>
      widget.working &&
      SystemSettingsStore.current.value.display.tipsWhileAgentWorks;

  @override
  void didUpdateWidget(AgentTipsBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    _syncTimer();
  }

  @override
  void initState() {
    super.initState();
    _syncTimer();
  }

  void _syncTimer() {
    if (_enabled && _timer == null) {
      _timer = Timer.periodic(const Duration(seconds: 12), (_) {
        if (mounted) {
          setState(() => _index = (_index + 1) % agentWorkTips.length);
        }
      });
    } else if (!_enabled) {
      _timer?.cancel();
      _timer = null;
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_enabled) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
      child: Text(
        agentWorkTips[_index],
        style: theme.textTheme.bodySmall?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
        ),
        textAlign: TextAlign.center,
      ),
    );
  }
}
