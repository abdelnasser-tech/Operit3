// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../main/navigation/AppNavigationModels.dart';

/// Native Settings entry for Reclusive recursive self-improvement.
///
/// The ledger, gate controls, reflection controls, RSI metrics, evals,
/// import, and export live in the independent Self-Improvement ToolPkg.
/// This panel keeps the feature searchable in Settings and provides a
/// disable path that does not depend on any lesson or gate state.
class SelfImprovementSettingsPanel extends StatelessWidget {
  const SelfImprovementSettingsPanel({super.key});

  static const String routeId =
      'toolpkg:com.operit.self_improvement:ui:settings';

  void _open(BuildContext context) {
    try {
      AppRouterGateway.navigate(routeId: routeId);
    } catch (error) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Self-Improvement package is not available yet: $error',
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: <Widget>[
          Text('Self-Improvement', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text(
            'Reclusive recursive self-improvement with a structured lesson '
            'ledger, capture from corrections and repeated failures, a '
            'pre-action gate, observed verification counts, reflection, '
            'effectiveness metrics, refinement proposals, bounded '
            'self-tuning, evals, and a capability growth timeline.',
          ),
          const SizedBox(height: 12),
          const Text(
            'Observe-only by default. The master switch, blocking, '
            'reflection, self-tuning, and scheduled evals are all off '
            'until you enable them. Blocking never applies to lesson '
            'tools or package-disable tools, so the disable path cannot '
            'deadlock. RSI adjusts lessons and bounded thresholds only. '
            'It never modifies code, permissions, or safety settings.',
          ),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: () => _open(context),
            icon: const Icon(Icons.psychology_outlined),
            label: const Text('Open Self-Improvement'),
          ),
          const SizedBox(height: 16),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.fact_check_outlined),
            title: Text('Lesson ledger'),
            subtitle: Text(
              'Candidates, active, verified, retired, stale, evidence, '
              'version history, import, and export.',
            ),
          ),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.shield_outlined),
            title: Text('Pre-action gate'),
            subtitle: Text(
              'Prompt injection and tool-call matching with gate logs, '
              'violations, and observed verified applications.',
            ),
          ),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.auto_graph_outlined),
            title: Text('Recursive self-improvement'),
            subtitle: Text(
              'Meta-lessons, effectiveness metrics, refinement proposals, '
              'bounded self-tuning, eval pass rate, and growth timeline.',
            ),
          ),
        ],
      ),
    );
  }
}
