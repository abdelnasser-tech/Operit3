// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../../../../l10n/generated/app_localizations.dart';
import '../chrome/WorkspaceBrowserPopupWidgets.dart';
import '../chrome/WorkspaceBrowserUrlBar.dart';
import 'WorkspaceBrowserTabModels.dart';

/// The tab list opened from the bottom toolbar tab count: every open tab
/// with its favicon, title, and URL, plus new tab and new private tab.
/// This is the phone tab switcher; wide layouts also get the tab strip.
class WorkspaceBrowserTabSheet extends StatelessWidget {
  const WorkspaceBrowserTabSheet({
    super.key,
    required this.tabs,
    required this.selectedIndex,
    required this.onSelect,
    required this.onClose,
    required this.onNewTab,
    required this.onNewPrivateTab,
  });

  final List<WorkspaceBrowserTabState> tabs;
  final int selectedIndex;
  final ValueChanged<WorkspaceBrowserTabState> onSelect;
  final ValueChanged<WorkspaceBrowserTabState> onClose;
  final VoidCallback onNewTab;
  final VoidCallback onNewPrivateTab;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final colorScheme = Theme.of(context).colorScheme;
    return WorkspaceBrowserPopupBody(
      children: <Widget>[
        WorkspaceBrowserPopupHeader(
          title: '${l10n.tabs} · ${tabs.length}',
          trailing: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              IconButton(
                tooltip: l10n.browserNewPrivateTab,
                onPressed: onNewPrivateTab,
                icon: const Icon(Icons.visibility_off_outlined, size: 19),
                visualDensity: VisualDensity.compact,
                constraints: const BoxConstraints.tightFor(
                  width: 34,
                  height: 34,
                ),
                padding: EdgeInsets.zero,
              ),
              IconButton(
                tooltip: l10n.newTab,
                onPressed: onNewTab,
                icon: const Icon(Icons.add, size: 20),
                visualDensity: VisualDensity.compact,
                constraints: const BoxConstraints.tightFor(
                  width: 34,
                  height: 34,
                ),
                padding: EdgeInsets.zero,
              ),
            ],
          ),
        ),
        for (var index = 0; index < tabs.length; index++)
          AnimatedBuilder(
            animation: tabs[index],
            builder: (context, child) {
              final tab = tabs[index];
              final selected = index == selectedIndex;
              final title = tab.title.trim();
              return InkWell(
                onTap: () => onSelect(tab),
                child: ColoredBox(
                  color: selected
                      ? colorScheme.primaryContainer.withValues(alpha: 0.22)
                      : Colors.transparent,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(12, 7, 4, 7),
                    child: Row(
                      children: <Widget>[
                        WorkspaceBrowserFavicon(tab: tab, size: 22),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: <Widget>[
                              Text(
                                tab.isBlankPage
                                    ? l10n.newTab
                                    : title.isEmpty
                                    ? tab.url
                                    : title,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.bodyMedium
                                    ?.copyWith(
                                      fontWeight: selected
                                          ? FontWeight.w700
                                          : FontWeight.w500,
                                      color: selected
                                          ? colorScheme.primary
                                          : colorScheme.onSurface,
                                    ),
                              ),
                              Text(
                                tab.isPrivate
                                    ? '${l10n.browserPrivateTab} · ${tab.url}'
                                    : tab.url,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.bodySmall
                                    ?.copyWith(
                                      color: colorScheme.onSurfaceVariant,
                                    ),
                              ),
                            ],
                          ),
                        ),
                        if (tab.isLoading)
                          const Padding(
                            padding: EdgeInsets.only(right: 6),
                            child: SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            ),
                          ),
                        IconButton(
                          tooltip: l10n.browserCloseTab,
                          onPressed: () => onClose(tab),
                          icon: const Icon(Icons.close, size: 18),
                          visualDensity: VisualDensity.compact,
                          constraints: const BoxConstraints.tightFor(
                            width: 34,
                            height: 34,
                          ),
                          padding: EdgeInsets.zero,
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
      ],
    );
  }
}
