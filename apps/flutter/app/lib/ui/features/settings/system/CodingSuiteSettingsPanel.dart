// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../main/navigation/AppNavigationModels.dart';

/// Native Settings entry for Coding Suite project instructions.
///
/// The editor lives in the independent Coding Suite ToolPkg: workspace
/// picker, source path, character count, truncation warning, and a
/// conflict-checked save for the workspace AGENTS.md file. This panel
/// keeps the feature searchable in Settings and opens that screen.
class CodingSuiteSettingsPanel extends StatelessWidget {
  const CodingSuiteSettingsPanel({super.key});

  static const String routeId = 'toolpkg:com.operit.coding_suite:ui:settings';

  void _open(BuildContext context) {
    try {
      AppRouterGateway.navigate(routeId: routeId);
    } catch (error) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Coding Suite package is not available yet: $error'),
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
          Text('Coding Suite', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text(
            'Coding instructions, project instructions, verification and '
            'file scope settings, and a project timeline. Coding Suite '
            'runs alongside character cards; both add instructions to '
            'the system prompt.',
          ),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: () => _open(context),
            icon: const Icon(Icons.code_outlined),
            label: const Text('Open Coding Suite'),
          ),
          const SizedBox(height: 16),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.description_outlined),
            title: Text('Project instructions (AGENTS.md)'),
            subtitle: Text(
              'View or edit the rules for your current workspace, with '
              'the source path, character count, truncation limit, and '
              'a conflict check if the file changed on disk. A missing '
              'file can be created from a template.',
            ),
          ),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.fact_check_outlined),
            title: Text('Verification and file scope'),
            subtitle: Text(
              'Check command, timeout, failed verification limit, diff '
              'review, and file scope allowlist and denylist. These are '
              'instructions to the model, not a sandbox.',
            ),
          ),
          const ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(Icons.timeline_outlined),
            title: Text('Project memory'),
            subtitle: Text(
              'Background conversation summaries in a project timeline '
              'file, with auto-load and retention limits.',
            ),
          ),
        ],
      ),
    );
  }
}
