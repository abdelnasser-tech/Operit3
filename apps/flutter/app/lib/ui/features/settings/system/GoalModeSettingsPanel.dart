// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../main/navigation/AppNavigationModels.dart';

/// Native Settings entry for Goal Mode judging and budgets.
///
/// The controls live in the independent Goal Mode ToolPkg: judge model,
/// evidence rule, completion criteria, round and budget limits,
/// persistent goal file, and heartbeat advancement. This panel keeps
/// the feature searchable in Settings and opens that screen.
class GoalModeSettingsPanel extends StatelessWidget {
  const GoalModeSettingsPanel({super.key});

  static const String routeId = 'toolpkg:com.operit.goal_mode_bundle:ui:settings';

  void _open(BuildContext context) {
    try {
      AppRouterGateway.navigate(routeId: routeId);
    } catch (error) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Goal Mode package is not available yet: $error'),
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
          Text('Goal Mode', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text(
            'Give a chat a goal with completion criteria. A separate '
            'judge model checks completion after each response. The '
            'judge cannot complete a goal on the worker model\'s '
            'assertion alone: with the evidence rule on, a completed '
            'verdict must cite quotes that actually appear in tool '
            'results, and every criterion must be marked met with '
            'evidence.',
          ),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: () => _open(context),
            icon: const Icon(Icons.flag_outlined),
            label: const Text('Open Goal Mode'),
          ),
          const SizedBox(height: 16),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.gavel_outlined),
            title: Text('Judge model and evidence'),
            subtitle: Text(
              'Judge Functional Config, CHAT inherits the chat model, '
              'require tool-result evidence default on, evidence '
              'character limit, and verdict history limit.',
            ),
          ),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.checklist_outlined),
            title: Text('Completion criteria'),
            subtitle: Text(
              'Default criteria for new goals, one per line. Set '
              'criteria on one goal with /goal criteria first; second, '
              'or edit the persistent goal file.',
            ),
          ),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.timer_outlined),
            title: Text('Rounds and budgets'),
            subtitle: Text(
              'Max judged rounds, goal token budget, goal cost budget, '
              'and goal time budget. 0 means off or unlimited. Pauses '
              'happen at the round boundary with exact numbers, and '
              'cost never pauses while token prices are unknown.',
            ),
          ),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.description_outlined),
            title: Text('Persistent goal file'),
            subtitle: Text(
              'Each goal is written to a Markdown file and re-read '
              'every round, so editing Objective or Completion '
              'criteria in the file steers the next round.',
            ),
          ),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.favorite_border_outlined),
            title: Text('Heartbeat advancement'),
            subtitle: Text(
              'Default off. When on, an idle active goal advances one '
              'round per heartbeat interval on the background '
              'schedule. Paused, completed, budget-paused, and '
              'manually turned-off goals never advance.',
            ),
          ),
        ],
      ),
    );
  }
}
