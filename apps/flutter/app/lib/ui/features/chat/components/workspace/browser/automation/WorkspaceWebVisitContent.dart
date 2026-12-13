// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:operit2/core/web_visit/RuntimeWebVisitRegistry.dart';
import 'package:operit2/core/web_visit/RuntimeWebVisitTask.dart';
import 'package:operit2/core/web_visit/WebVisitModels.dart';
import 'package:operit2/core/host/browser/RuntimeBrowserSurfaceRegistry.dart';
import '../../../../../browser/BrowserNavigation.dart';
import '../../../../../../../l10n/generated/app_localizations.dart';
import '../WorkspaceBrowserViewStore.dart';
import '../chrome/WorkspaceBrowserAgentBar.dart';
import '../surface/WorkspaceBrowserSurface.dart';

/// Displays the authoritative visit browser without creating or executing a second visit.
///
/// This is a tool-opened page, so it uses the same opaque themed chrome
/// as the standalone and workspace browsers: title and full URL in the
/// top bar, agent status under it, and the visit actions in a themed
/// bottom bar. It previously rendered a bare URL text row and plain
/// buttons on the workspace background, which read as a white bar with
/// a truncated grey URL next to the reworked browser.
class WorkspaceWebVisitContent extends StatefulWidget {
  /// Observes a runtime task whose completion is owned by the workspace presenter.
  const WorkspaceWebVisitContent({super.key, required this.request});

  final WebVisitRequest request;

  /// Creates an observer that retains surface attachment futures across state updates.
  @override
  State<WorkspaceWebVisitContent> createState() =>
      _WorkspaceWebVisitContentState();
}

class _WorkspaceWebVisitContentState extends State<WorkspaceWebVisitContent> {
  final Map<String, Future<WorkspaceBrowserTabState>> _attachments = {};

  /// Builds a real interactive browser surface with task-owned controls.
  @override
  Widget build(BuildContext context) {
    final task = RuntimeWebVisitRegistry.instance.sessionFor(
      widget.request.requestId,
    );
    if (task == null) return const Center(child: Text('Visit completed'));
    final store = WorkspaceBrowserViewStore.instance;
    return AnimatedBuilder(
      animation: Listenable.merge([task, store]),
      builder: (context, _) {
        final url = task.currentUrl.isEmpty
            ? widget.request.url
            : task.currentUrl;
        return Column(
          children: [
            _buildTopBar(context, task, url),
            const WorkspaceBrowserAgentBar(),
            Expanded(child: _surface(task, store)),
            _buildBottomBar(context, task, url),
          ],
        );
      },
    );
  }

  Widget _buildTopBar(
    BuildContext context,
    RuntimeWebVisitTask task,
    String url,
  ) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final title = task.pageTitle.trim();
    final isSecure = url.startsWith('https://');
    return Material(
      color: colorScheme.surface,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
            child: Row(
              children: <Widget>[
                Icon(
                  task.pageLoaded
                      ? Icons.smart_toy_outlined
                      : Icons.hourglass_top_outlined,
                  size: 20,
                  color: colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: colorScheme.surfaceContainerHigh,
                      borderRadius: BorderRadius.circular(24),
                      border: Border.all(color: colorScheme.outlineVariant),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(12, 5, 12, 5),
                      child: Row(
                        children: <Widget>[
                          Icon(
                            isSecure ? Icons.lock : Icons.lock_open_outlined,
                            size: 15,
                            color: isSecure
                                ? colorScheme.onSurfaceVariant
                                : colorScheme.error,
                          ),
                          const SizedBox(width: 7),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisSize: MainAxisSize.min,
                              children: <Widget>[
                                Text(
                                  title.isEmpty ? url : title,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    color: colorScheme.onSurface,
                                    fontWeight: FontWeight.w600,
                                    height: 1.15,
                                  ),
                                ),
                                if (title.isNotEmpty)
                                  Text(
                                    url,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: theme.textTheme.bodySmall?.copyWith(
                                      color: colorScheme.onSurfaceVariant,
                                      height: 1.15,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
                IconButton(
                  tooltip: AppLocalizations.of(context)!.browserOpenInBrowser,
                  onPressed: () => openBrowser(url: url),
                  icon: const Icon(Icons.open_in_browser, size: 21),
                  visualDensity: VisualDensity.compact,
                  constraints: const BoxConstraints.tightFor(
                    width: 42,
                    height: 42,
                  ),
                  padding: EdgeInsets.zero,
                ),
              ],
            ),
          ),
          if (!task.pageLoaded)
            LinearProgressIndicator(
              minHeight: 2.5,
              backgroundColor: colorScheme.surfaceContainerHighest,
              valueColor: AlwaysStoppedAnimation<Color>(colorScheme.primary),
            )
          else
            Divider(height: 1, thickness: 1, color: colorScheme.outlineVariant),
        ],
      ),
    );
  }

  Widget _buildBottomBar(
    BuildContext context,
    RuntimeWebVisitTask task,
    String url,
  ) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    return Material(
      color: colorScheme.surface,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Divider(height: 1, thickness: 1, color: colorScheme.outlineVariant),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 6, 12, 6),
              child: Row(
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        Text(
                          task.statusText,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: colorScheme.onSurface,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        if (task.helperText.trim().isNotEmpty)
                          Text(
                            task.helperText,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: colorScheme.onSurfaceVariant,
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  TextButton(
                    onPressed: task.handleLeftAction,
                    child: Text(task.leftButtonText),
                  ),
                  const SizedBox(width: 4),
                  FilledButton(
                    onPressed: task.handleRightAction,
                    child: Text(task.rightButtonText),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Selects the actual browser through the platform's presentation contract.
  Widget _surface(RuntimeWebVisitTask task, WorkspaceBrowserViewStore store) {
    final host = task.host;
    if (host != null) return host.buildSurface(task.request.requestId);
    final session = task.browserSession;
    if (session == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (store.usesNativeSurface) {
      return RuntimeBrowserSurfaceTarget(sessionId: session.sessionId);
    }
    return FutureBuilder<WorkspaceBrowserTabState>(
      future: _attachments.putIfAbsent(
        session.sessionId,
        () => store.attachSession(session),
      ),
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          return Center(
            child: Text('Browser presentation failed: ${snapshot.error}'),
          );
        }
        final tab = snapshot.data;
        if (tab == null) {
          return const Center(child: CircularProgressIndicator());
        }
        return WorkspaceBrowserSurface(tab: tab, store: store);
      },
    );
  }
}
