// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../chat/components/workspace/browser/WorkspaceBrowserViewStore.dart';
import 'BrowserMinimizeState.dart';
import 'BrowserNavigation.dart';

/// The persistent bar shown across the app while the standalone browser
/// is minimized. Tapping it restores the browser screen with its sessions
/// intact; dismissing it only hides the bar, the browser stays reachable
/// from the sidebar.
class BrowserMinimizedBar extends StatelessWidget {
  const BrowserMinimizedBar({super.key});

  @override
  Widget build(BuildContext context) {
    final store = WorkspaceBrowserViewStore.forOwner(null);
    return AnimatedBuilder(
      animation: Listenable.merge(<Listenable>[
        store,
        BrowserMinimizeState.minimized,
      ]),
      builder: (context, child) {
        if (!BrowserMinimizeState.minimized.value) {
          return const SizedBox.shrink();
        }
        final tab = store.currentTab;
        final label = tab == null
            ? 'Browser'
            : (tab.title.trim().isEmpty ? tab.url : tab.title);
        return Material(
          color: Theme.of(context).colorScheme.surfaceContainerHigh,
          elevation: 8,
          child: SafeArea(
            top: false,
            child: InkWell(
              onTap: () {
                BrowserMinimizeState.restore();
                openBrowser();
              },
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 10,
                ),
                child: Row(
                  children: <Widget>[
                    const Icon(Icons.public, size: 20),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close, size: 20),
                      tooltip: 'Hide minimized browser',
                      onPressed: BrowserMinimizeState.restore,
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
