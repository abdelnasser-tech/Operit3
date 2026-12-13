// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:operit_ui/operit_ui.dart' show OperitFontWeight;

import '../../../../../../../core/browser/BrowserDiagnostics.dart';
import 'package:operit2/l10n/AppLocalization.dart';
import '../userscripts/WorkspaceUserscriptModels.dart';

class WorkspaceBrowserMenuSheet extends StatefulWidget {
  const WorkspaceBrowserMenuSheet({
    super.key,
    required this.onHistory,
    required this.onBookmarks,
    required this.onDownloads,
    required this.onUserscripts,
    required this.onPermissions,
    required this.onClearStorage,
    required this.zoomLabel,
    required this.onZoomOut,
    required this.zoomButtonKey,
    required this.onZoomMenuRequested,
    required this.onZoomIn,
    required this.desktopMode,
    required this.onDesktopModeChanged,
    required this.onLoadMenuCommands,
    required this.onRunMenuCommand,
    required this.activeDownloadCount,
    this.onOpenExternal,
    this.onFindInPage,
    this.onSendPageToChat,
    this.onNewTab,
    this.onNewPrivateTab,
    this.onShare,
    this.onCopyLink,
    this.onHome,
    this.onCloseCurrentTab,
    this.onCloseAllTabs,
    this.onMinimize,
    this.contentBlockingEnabled,
    this.onContentBlockingChanged,
    this.onSelectElement,
    this.onDevTools,
    this.onFullscreen,
    this.isFullscreen = false,
    this.onCloseBrowser,
    this.onDiagnostics,
  });

  final VoidCallback onHistory;
  final VoidCallback onBookmarks;
  final VoidCallback onDownloads;
  final VoidCallback onUserscripts;
  final VoidCallback onPermissions;
  final VoidCallback onClearStorage;
  final String zoomLabel;
  final VoidCallback onZoomOut;
  final GlobalKey zoomButtonKey;
  final VoidCallback onZoomMenuRequested;
  final VoidCallback onZoomIn;
  final bool desktopMode;
  final ValueChanged<bool> onDesktopModeChanged;
  final Future<List<WorkspaceUserscriptMenuCommand>> Function()
  onLoadMenuCommands;
  final ValueChanged<int> onRunMenuCommand;
  final int activeDownloadCount;
  final VoidCallback? onOpenExternal;
  final VoidCallback? onFindInPage;
  final VoidCallback? onSendPageToChat;
  final VoidCallback? onNewTab;
  final VoidCallback? onNewPrivateTab;
  final VoidCallback? onShare;
  final VoidCallback? onCopyLink;
  final VoidCallback? onHome;
  final VoidCallback? onCloseCurrentTab;
  final VoidCallback? onCloseAllTabs;
  final VoidCallback? onMinimize;
  final bool? contentBlockingEnabled;
  final ValueChanged<bool>? onContentBlockingChanged;

  /// Operit 1 and AndroidHarness overflow entries: Select element to
  /// fix, DevTools, Fullscreen, and Close.
  final VoidCallback? onSelectElement;
  final VoidCallback? onDevTools;
  final VoidCallback? onFullscreen;
  final bool isFullscreen;
  final VoidCallback? onCloseBrowser;

  /// One-tap diagnostics export. The footer below always shows the
  /// baked build head, so a menu screenshot proves the installed build.
  final VoidCallback? onDiagnostics;

  @override
  State<WorkspaceBrowserMenuSheet> createState() =>
      _WorkspaceBrowserMenuSheetState();
}

class _WorkspaceBrowserMenuSheetState extends State<WorkspaceBrowserMenuSheet> {
  late final Future<List<WorkspaceUserscriptMenuCommand>> _menuCommandsFuture;

  @override
  void initState() {
    super.initState();
    _menuCommandsFuture = widget.onLoadMenuCommands();
  }

  /// Builds browser actions and explicitly renders userscript menu errors.
  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    return SingleChildScrollView(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (widget.onOpenExternal != null)
            _MenuTile(
              icon: Icons.open_in_new,
              title: l10n.openExternalApplication,
              onTap: widget.onOpenExternal!,
            ),
          if (widget.onFindInPage != null)
            _MenuTile(
              icon: Icons.search,
              title: l10n.browserFindInPage,
              onTap: widget.onFindInPage!,
            ),
          if (widget.onSendPageToChat != null)
            _MenuTile(
              icon: Icons.chat_bubble_outline,
              title: l10n.browserSendPageToChat,
              onTap: widget.onSendPageToChat!,
            ),
          if (widget.onNewPrivateTab != null)
            _MenuTile(
              icon: Icons.visibility_off_outlined,
              title: l10n.browserNewPrivateTab,
              onTap: widget.onNewPrivateTab!,
            ),
          if (widget.onNewTab != null)
            _MenuTile(
              icon: Icons.add,
              title: l10n.newTab,
              onTap: widget.onNewTab!,
            ),
          if (widget.onHome != null)
            _MenuTile(
              icon: Icons.home_outlined,
              title: l10n.home,
              onTap: widget.onHome!,
            ),
          if (widget.onShare != null)
            _MenuTile(
              icon: Icons.share_outlined,
              title: l10n.browserSharePage,
              onTap: widget.onShare!,
            ),
          if (widget.onCopyLink != null)
            _MenuTile(
              icon: Icons.link,
              title: l10n.browserCopyLink,
              onTap: widget.onCopyLink!,
            ),
          if (widget.contentBlockingEnabled != null &&
              widget.onContentBlockingChanged != null)
            _MenuTile(
              icon: Icons.block_outlined,
              title: l10n.browserContentBlocking,
              value: widget.contentBlockingEnabled!
                  ? l10n.enable
                  : l10n.disable,
              selected: widget.contentBlockingEnabled!,
              onTap: () => widget.onContentBlockingChanged!(
                !widget.contentBlockingEnabled!,
              ),
            ),
          _MenuTile(
            icon: Icons.history,
            title: l10n.history,
            onTap: widget.onHistory,
          ),
          _MenuTile(
            icon: Icons.star_border,
            title: l10n.bookmarks,
            onTap: widget.onBookmarks,
          ),
          _MenuTile(
            icon: Icons.download_outlined,
            title: l10n.downloads,
            value: widget.activeDownloadCount > 0
                ? widget.activeDownloadCount.toString()
                : '',
            onTap: widget.onDownloads,
          ),
          _MenuTile(
            icon: Icons.extension_outlined,
            title: l10n.scripts,
            onTap: widget.onUserscripts,
          ),
          FutureBuilder<List<WorkspaceUserscriptMenuCommand>>(
            future: _menuCommandsFuture,
            builder: (context, snapshot) {
              if (snapshot.connectionState != ConnectionState.done) {
                return const LinearProgressIndicator();
              }
              if (snapshot.hasError) {
                return ListTile(
                  leading: const Icon(Icons.error_outline),
                  title: Text(context.l10n.uiWorkspaceBrowserMenuSheetTitle),
                  subtitle: Text('${snapshot.error}'),
                  textColor: Theme.of(context).colorScheme.error,
                  iconColor: Theme.of(context).colorScheme.error,
                );
              }
              final commands = snapshot.requireData;
              if (commands.isEmpty) {
                return const SizedBox.shrink();
              }
              return Column(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  for (final command in commands)
                    _MenuTile(
                      icon: Icons.extension,
                      title: command.caption,
                      value: command.scriptName,
                      onTap: () => widget.onRunMenuCommand(command.index),
                    ),
                ],
              );
            },
          ),
          _MenuTile(
            icon: Icons.lock_outline,
            title: l10n.permissionsTitle,
            onTap: widget.onPermissions,
          ),
          _MenuActionRow(
            icon: Icons.zoom_out_map_outlined,
            title: l10n.zoom,
            value: widget.zoomLabel,
            onZoomOut: widget.onZoomOut,
            zoomButtonKey: widget.zoomButtonKey,
            onZoomMenuRequested: widget.onZoomMenuRequested,
            onZoomIn: widget.onZoomIn,
          ),
          _MenuTile(
            icon: Icons.desktop_windows_outlined,
            title: l10n.desktopMode,
            value: widget.desktopMode ? l10n.enable : l10n.disable,
            selected: widget.desktopMode,
            onTap: () => widget.onDesktopModeChanged(!widget.desktopMode),
          ),
          _MenuTile(
            icon: Icons.cleaning_services_outlined,
            title: l10n.browserClearBrowsingData,
            onTap: widget.onClearStorage,
          ),
          if (widget.onSelectElement != null)
            _MenuTile(
              icon: Icons.bug_report_outlined,
              title: l10n.browserSelectElementToFix,
              onTap: widget.onSelectElement!,
            ),
          if (widget.onDevTools != null)
            _MenuTile(
              icon: Icons.developer_mode_outlined,
              title: l10n.browserDevTools,
              onTap: widget.onDevTools!,
            ),
          if (widget.onFullscreen != null)
            _MenuTile(
              icon: widget.isFullscreen
                  ? Icons.fullscreen_exit
                  : Icons.fullscreen,
              title: widget.isFullscreen
                  ? l10n.browserExitFullscreen
                  : l10n.browserFullscreen,
              selected: widget.isFullscreen,
              onTap: widget.onFullscreen!,
            ),
          if (widget.onMinimize != null)
            _MenuTile(
              icon: Icons.minimize,
              title: l10n.browserMinimizeBrowser,
              onTap: widget.onMinimize!,
            ),
          if (widget.onCloseCurrentTab != null)
            _MenuTile(
              icon: Icons.close,
              title: l10n.browserCloseTab,
              onTap: widget.onCloseCurrentTab!,
            ),
          if (widget.onCloseBrowser != null)
            _MenuTile(
              icon: Icons.power_settings_new_outlined,
              title: l10n.browserCloseBrowser,
              danger: true,
              onTap: widget.onCloseBrowser!,
            ),
          if (widget.onCloseAllTabs != null)
            _MenuTile(
              icon: Icons.close,
              title: l10n.browserCloseAllTabs,
              danger: true,
              onTap: widget.onCloseAllTabs!,
            ),
          if (widget.onDiagnostics != null)
            _MenuTile(
              icon: Icons.bug_report_outlined,
              title: 'Browser diagnostics',
              value: BrowserDiagnostics.buildHeadShort,
              onTap: widget.onDiagnostics!,
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: Text(
              'Built-in browser · build '
              '${BrowserDiagnostics.buildHeadLabel}',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
                fontFamily: 'monospace',
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _MenuActionRow extends StatelessWidget {
  const _MenuActionRow({
    required this.icon,
    required this.title,
    required this.value,
    required this.onZoomOut,
    required this.zoomButtonKey,
    required this.onZoomMenuRequested,
    required this.onZoomIn,
  });

  final IconData icon;
  final String title;
  final String value;
  final VoidCallback onZoomOut;
  final GlobalKey zoomButtonKey;
  final VoidCallback onZoomMenuRequested;
  final VoidCallback onZoomIn;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 46),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Row(
          children: <Widget>[
            Icon(icon, size: 17, color: colorScheme.onSurfaceVariant),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: textTheme.bodySmall!.copyWith(
                  color: colorScheme.onSurface,
                ),
              ),
            ),
            IconButton(
              tooltip: context.l10n.zoomOut,
              onPressed: onZoomOut,
              icon: const Icon(Icons.remove, size: 18),
              visualDensity: VisualDensity.compact,
              style: const ButtonStyle(
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              constraints: const BoxConstraints.tightFor(width: 28, height: 28),
              padding: EdgeInsets.zero,
            ),
            const SizedBox(width: 4),
            GestureDetector(
              key: zoomButtonKey,
              behavior: HitTestBehavior.opaque,
              onTap: onZoomMenuRequested,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                child: Text(
                  value,
                  style: textTheme.bodySmall!.copyWith(
                    color: colorScheme.onSurfaceVariant,
                    fontWeight: OperitFontWeight.bold,
                  ),
                ),
              ),
            ),
            const SizedBox(width: 4),
            IconButton(
              tooltip: context.l10n.zoomIn,
              onPressed: onZoomIn,
              icon: const Icon(Icons.add, size: 18),
              visualDensity: VisualDensity.compact,
              style: const ButtonStyle(
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              constraints: const BoxConstraints.tightFor(width: 28, height: 28),
              padding: EdgeInsets.zero,
            ),
          ],
        ),
      ),
    );
  }
}

class _MenuTile extends StatelessWidget {
  const _MenuTile({
    required this.icon,
    required this.title,
    required this.onTap,
    this.value = '',
    this.selected = false,
    this.danger = false,
  });

  final IconData icon;
  final String title;
  final VoidCallback onTap;
  final String value;
  final bool selected;
  final bool danger;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return InkWell(
      onTap: onTap,
      child: ColoredBox(
        color: selected
            ? colorScheme.primaryContainer.withValues(alpha: 0.18)
            : Colors.transparent,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 46),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              children: <Widget>[
                Icon(
                  icon,
                  size: 17,
                  color: danger
                      ? colorScheme.error
                      : selected
                      ? colorScheme.primary
                      : colorScheme.onSurfaceVariant,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: textTheme.bodySmall!.copyWith(
                      color: danger
                          ? colorScheme.error
                          : selected
                          ? colorScheme.primary
                          : colorScheme.onSurface,
                      fontWeight: selected
                          ? OperitFontWeight.bold
                          : OperitFontWeight.regular,
                    ),
                  ),
                ),
                if (value.trim().isNotEmpty) ...<Widget>[
                  const SizedBox(width: 8),
                  Flexible(
                    child: Text(
                      value,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.end,
                      style: textTheme.bodySmall!.copyWith(
                        color: selected
                            ? colorScheme.primary
                            : colorScheme.onSurfaceVariant,
                        fontWeight: OperitFontWeight.bold,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
