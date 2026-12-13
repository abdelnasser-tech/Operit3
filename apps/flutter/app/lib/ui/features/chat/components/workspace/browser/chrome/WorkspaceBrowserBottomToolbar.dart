// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../../../../l10n/generated/app_localizations.dart';

/// The bottom browser toolbar: back, forward, new tab, tabs, and menu.
///
/// This is the Operit 1 split. Keeping navigation down here leaves the
/// top address pill the full width, and the controls stay in thumb reach.
/// The bar is opaque and theme painted, so it matches AMOLED Red and
/// every other app theme instead of floating translucent over the page.
class WorkspaceBrowserBottomToolbar extends StatelessWidget {
  const WorkspaceBrowserBottomToolbar({
    super.key,
    required this.canGoBack,
    required this.canGoForward,
    required this.tabCount,
    required this.onBack,
    required this.onForward,
    required this.onNewTab,
    required this.onOpenTabs,
    required this.onOpenMenu,
    this.onBackLongPress,
    this.onForwardLongPress,
    this.menuButtonKey,
    this.onSelectElement,
  });

  final bool canGoBack;
  final bool canGoForward;
  final int tabCount;
  final VoidCallback onBack;
  final VoidCallback onForward;
  final VoidCallback onNewTab;
  final VoidCallback onOpenTabs;
  final VoidCallback onOpenMenu;

  /// Long-press back or forward opens history, like a real browser.
  final VoidCallback? onBackLongPress;
  final VoidCallback? onForwardLongPress;
  final Key? menuButtonKey;

  /// Bug icon, Select element to fix, as in Operit 1 and Harness.
  final VoidCallback? onSelectElement;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final l10n = AppLocalizations.of(context)!;
    return Material(
      color: colorScheme.surface,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Divider(height: 1, thickness: 1, color: colorScheme.outlineVariant),
          SafeArea(
            top: false,
            child: SizedBox(
              height: 52,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceAround,
                children: <Widget>[
                  _ToolbarButton(
                    tooltip: l10n.back,
                    icon: Icons.arrow_back,
                    onPressed: canGoBack ? onBack : null,
                    onLongPress: onBackLongPress,
                  ),
                  _ToolbarButton(
                    tooltip: l10n.forward,
                    icon: Icons.arrow_forward,
                    onPressed: canGoForward ? onForward : null,
                    onLongPress: onForwardLongPress,
                  ),
                  _ToolbarButton(
                    tooltip: l10n.newTab,
                    icon: Icons.add,
                    onPressed: onNewTab,
                  ),
                  Tooltip(
                    message: l10n.tabs,
                    child: InkWell(
                      onTap: onOpenTabs,
                      borderRadius: BorderRadius.circular(12),
                      child: SizedBox(
                        width: 52,
                        height: 52,
                        child: Center(
                          child: Container(
                            constraints: const BoxConstraints(
                              minWidth: 26,
                              minHeight: 26,
                            ),
                            padding: const EdgeInsets.symmetric(horizontal: 5),
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              border: Border.all(
                                color: colorScheme.onSurface,
                                width: 1.8,
                              ),
                              borderRadius: BorderRadius.circular(7),
                            ),
                            child: Text(
                              '$tabCount',
                              style: theme.textTheme.labelLarge?.copyWith(
                                color: colorScheme.onSurface,
                                fontWeight: FontWeight.w700,
                                height: 1,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                  if (onSelectElement != null)
                    _ToolbarButton(
                      tooltip: l10n.browserSelectElementToFix,
                      icon: Icons.bug_report_outlined,
                      onPressed: onSelectElement,
                    ),
                  _ToolbarButton(
                    key: menuButtonKey,
                    tooltip: l10n.menu,
                    icon: Icons.more_vert,
                    onPressed: onOpenMenu,
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ToolbarButton extends StatelessWidget {
  const _ToolbarButton({
    super.key,
    required this.tooltip,
    required this.icon,
    required this.onPressed,
    this.onLongPress,
  });

  final String tooltip;
  final IconData icon;
  final VoidCallback? onPressed;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onPressed,
        onLongPress: onLongPress,
        borderRadius: BorderRadius.circular(12),
        child: SizedBox(
          width: 52,
          height: 52,
          child: Icon(
            icon,
            size: 24,
            color: onPressed == null
                ? colorScheme.onSurfaceVariant.withValues(alpha: 0.38)
                : colorScheme.onSurface,
          ),
        ),
      ),
    );
  }
}
