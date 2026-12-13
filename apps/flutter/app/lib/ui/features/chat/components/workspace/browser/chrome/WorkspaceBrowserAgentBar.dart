// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../../../../core/browser/BrowserAgentActivity.dart';
import '../../../../../../../l10n/generated/app_localizations.dart';

/// The agent status bar under the address bar, ported from Operit 1 and
/// AndroidHarness: current agent action, for example "Completed, Wait
/// for page", a Stop agent control while it runs, and a dismiss control
/// once it finishes. Opaque and theme painted like the rest of the
/// chrome, so AMOLED Red stays pure black with red accents.
class WorkspaceBrowserAgentBar extends StatelessWidget {
  const WorkspaceBrowserAgentBar({super.key, this.activity});

  /// Injectable for tests. Defaults to the shared activity tracker that
  /// the automation bridge publishes every browser tool call to.
  final BrowserAgentActivity? activity;

  @override
  Widget build(BuildContext context) {
    final tracker = activity ?? BrowserAgentActivity.instance;
    return AnimatedBuilder(
      animation: tracker,
      builder: (context, child) {
        if (!tracker.isVisible) {
          return const SizedBox.shrink();
        }
        final theme = Theme.of(context);
        final colorScheme = theme.colorScheme;
        final l10n = AppLocalizations.of(context)!;
        final running = tracker.isRunning;
        final icon = switch (tracker.state) {
          BrowserAgentActionState.running => Icons.smart_toy_outlined,
          BrowserAgentActionState.completed => Icons.check_circle_outline,
          BrowserAgentActionState.failed => Icons.error_outline,
          BrowserAgentActionState.stopped => Icons.stop_circle_outlined,
          BrowserAgentActionState.idle => Icons.smart_toy_outlined,
        };
        return Material(
          color: colorScheme.surfaceContainerLow,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 4, 4, 4),
                child: Row(
                  children: <Widget>[
                    if (running)
                      SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: colorScheme.primary,
                        ),
                      )
                    else
                      Icon(
                        icon,
                        size: 19,
                        color: tracker.state == BrowserAgentActionState.failed
                            ? colorScheme.error
                            : colorScheme.primary,
                      ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          Text(
                            tracker.statusText,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: colorScheme.onSurface,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          if (tracker.detail.isNotEmpty)
                            Text(
                              tracker.detail,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: colorScheme.onSurfaceVariant,
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (running)
                      TextButton.icon(
                        onPressed: tracker.requestStop,
                        icon: const Icon(Icons.stop, size: 17),
                        label: Text(l10n.browserStopAgent),
                        style: TextButton.styleFrom(
                          foregroundColor: colorScheme.error,
                          visualDensity: VisualDensity.compact,
                        ),
                      )
                    else
                      IconButton(
                        tooltip: l10n.browserDismissAgentStatus,
                        onPressed: tracker.dismiss,
                        icon: const Icon(Icons.close, size: 18),
                        visualDensity: VisualDensity.compact,
                        constraints: const BoxConstraints.tightFor(
                          width: 36,
                          height: 36,
                        ),
                        padding: EdgeInsets.zero,
                      ),
                  ],
                ),
              ),
              Divider(
                height: 1,
                thickness: 1,
                color: colorScheme.outlineVariant,
              ),
            ],
          ),
        );
      },
    );
  }
}
