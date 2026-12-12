// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/bookmarks/WorkspaceBrowserBookmarkStore.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserBottomToolbar.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserMenuSheet.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserStartPage.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserUrlBar.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/history/WorkspaceBrowserHistoryStore.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/tabs/WorkspaceBrowserTabModels.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/tabs/WorkspaceBrowserTabSheet.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/userscripts/WorkspaceUserscriptModels.dart';

/// AMOLED Red as the app theme builds it: pure black surfaces, pure
/// white text, pure red accents.
ThemeData _amoledRedTheme() {
  const pureRed = Color(0xFFFF0000);
  const pureBlack = Color(0xFF000000);
  const pureWhite = Color(0xFFFFFFFF);
  final scheme =
      ColorScheme.fromSeed(
        seedColor: pureRed,
        brightness: Brightness.dark,
      ).copyWith(
        primary: pureRed,
        onPrimary: pureWhite,
        primaryContainer: pureRed,
        onPrimaryContainer: pureWhite,
        surface: pureBlack,
        surfaceContainerLow: pureBlack,
        surfaceContainer: pureBlack,
        surfaceContainerHigh: pureBlack,
        surfaceContainerHighest: pureBlack,
        onSurface: pureWhite,
        onSurfaceVariant: pureWhite,
        outline: const Color(0xFFA80000),
        outlineVariant: const Color(0xFF4D0000),
        error: pureRed,
      );
  return ThemeData(colorScheme: scheme, useMaterial3: true);
}

WorkspaceBrowserTabState _tab({
  String url = 'https://gemini.google.com/app',
  String title = 'Gemini',
  bool isPrivate = false,
}) {
  final tab = WorkspaceBrowserTabState(
    id: 'tab-$url-$isPrivate',
    initialUrl: url,
    title: title,
    capabilities: const WorkspaceBrowserSessionCapabilities(
      pageJavaScript: true,
      pageHooks: true,
      permissionRequests: true,
      javaScriptDialogs: true,
    ),
    isPrivate: isPrivate,
  );
  tab.addressController.text = url;
  return tab;
}

Widget _host(Widget child, {Size size = const Size(412, 915)}) {
  return MaterialApp(
    theme: _amoledRedTheme(),
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: MediaQuery(
      data: MediaQueryData(size: size),
      child: Scaffold(body: child),
    ),
  );
}

void main() {
  testWidgets('address bar is opaque black in AMOLED Red with title, '
      'full URL, favicon fallback, home, star, and reload', (tester) async {
    final tab = _tab();
    addTearDown(tab.dispose);
    var refreshed = false;
    var wentHome = false;
    await tester.pumpWidget(
      _host(
        Column(
          children: <Widget>[
            WorkspaceBrowserUrlBar(
              tab: tab,
              isBookmarked: false,
              onSubmitted: (_) {},
              onToggleBookmark: () {},
              onRefreshOrStop: () => refreshed = true,
              onHome: () => wentHome = true,
            ),
          ],
        ),
      ),
    );
    await tester.pump();

    final material = tester.widget<Material>(
      find
          .ancestor(of: find.text('Gemini'), matching: find.byType(Material))
          .first,
    );
    expect(material.color, const Color(0xFF000000));
    expect(find.text('Gemini'), findsOneWidget);
    expect(find.text('https://gemini.google.com/app'), findsOneWidget);
    expect(find.byIcon(Icons.lock), findsOneWidget);
    expect(find.byIcon(Icons.star_border), findsOneWidget);
    expect(find.byTooltip('Home'), findsOneWidget);
    expect(find.byTooltip('Refresh'), findsOneWidget);
    // The URL gets the width the old back, forward, and menu buttons
    // used to take, so it is not truncated to a stub on a phone.
    final urlWidth = tester.getSize(find.text('https://gemini.google.com/app'));
    expect(urlWidth.width, greaterThan(180));

    await tester.tap(find.byTooltip('Refresh'));
    await tester.tap(find.byTooltip('Home'));
    expect(refreshed, isTrue);
    expect(wentHome, isTrue);
    expect(tester.takeException(), isNull);
  });

  testWidgets('editing the address shows clear, go, and suggestions, '
      'and submitting navigates', (tester) async {
    final tab = _tab();
    addTearDown(tab.dispose);
    String? submitted;
    await tester.pumpWidget(
      _host(
        Column(
          children: <Widget>[
            WorkspaceBrowserUrlBar(
              tab: tab,
              isBookmarked: true,
              onSubmitted: (url) => submitted = url,
              onToggleBookmark: () {},
              onRefreshOrStop: () {},
              suggestions: const <WorkspaceBrowserAddressSuggestion>[
                WorkspaceBrowserAddressSuggestion(
                  title: 'Example',
                  url: 'https://example.com/',
                  isBookmark: true,
                ),
              ],
            ),
          ],
        ),
      ),
    );
    await tester.pump();
    await tester.tap(find.text('Gemini'));
    await tester.pump();
    expect(find.byType(TextField), findsOneWidget);
    expect(find.byTooltip('Clear address'), findsOneWidget);
    expect(find.byTooltip('Go'), findsOneWidget);
    expect(find.text('Example'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'example.org');
    await tester.tap(find.byTooltip('Go'));
    await tester.pump();
    expect(submitted, 'example.org');
  });

  testWidgets('loading shows determinate progress and a stop button', (
    tester,
  ) async {
    final tab = _tab();
    addTearDown(tab.dispose);
    tab.update(isLoading: true, progress: 40);
    await tester.pumpWidget(
      _host(
        Column(
          children: <Widget>[
            WorkspaceBrowserUrlBar(
              tab: tab,
              isBookmarked: false,
              onSubmitted: (_) {},
              onToggleBookmark: () {},
              onRefreshOrStop: () {},
            ),
          ],
        ),
      ),
    );
    await tester.pump();
    expect(find.byTooltip('Stop'), findsOneWidget);
    final progress = tester.widget<LinearProgressIndicator>(
      find.byType(LinearProgressIndicator),
    );
    expect(progress.value, 0.4);
    expect(
      (progress.valueColor as AlwaysStoppedAnimation<Color>).value,
      const Color(0xFFFF0000),
    );
  });

  testWidgets('bottom toolbar has back, forward, new tab, tab count, '
      'and menu with disabled states', (tester) async {
    var backs = 0;
    var newTabs = 0;
    var tabLists = 0;
    var menus = 0;
    await tester.pumpWidget(
      _host(
        Align(
          alignment: Alignment.bottomCenter,
          child: WorkspaceBrowserBottomToolbar(
            canGoBack: true,
            canGoForward: false,
            tabCount: 3,
            onBack: () => backs += 1,
            onForward: () {},
            onNewTab: () => newTabs += 1,
            onOpenTabs: () => tabLists += 1,
            onOpenMenu: () => menus += 1,
          ),
        ),
      ),
    );
    await tester.pump();
    expect(find.text('3'), findsOneWidget);
    await tester.tap(find.byTooltip('Back'));
    await tester.tap(find.byTooltip('New tab'));
    await tester.tap(find.byTooltip('Tabs'));
    await tester.tap(find.byTooltip('Menu'));
    expect(backs, 1);
    expect(newTabs, 1);
    expect(tabLists, 1);
    expect(menus, 1);
    final forwardIcon = tester.widget<Icon>(find.byIcon(Icons.arrow_forward));
    expect(forwardIcon.color!.a, lessThan(0.5));
  });

  testWidgets('tab sheet lists tabs with titles and URLs and closes one', (
    tester,
  ) async {
    final first = _tab();
    final second = _tab(
      url: 'https://example.com/',
      title: 'Example Domain',
      isPrivate: true,
    );
    addTearDown(first.dispose);
    addTearDown(second.dispose);
    WorkspaceBrowserTabState? closed;
    WorkspaceBrowserTabState? selected;
    await tester.pumpWidget(
      _host(
        WorkspaceBrowserTabSheet(
          tabs: <WorkspaceBrowserTabState>[first, second],
          selectedIndex: 0,
          onSelect: (tab) => selected = tab,
          onClose: (tab) => closed = tab,
          onNewTab: () {},
          onNewPrivateTab: () {},
        ),
      ),
    );
    await tester.pump();
    expect(find.text('Tabs · 2'), findsOneWidget);
    expect(find.text('Gemini'), findsOneWidget);
    expect(find.text('Example Domain'), findsOneWidget);
    expect(find.text('Private tab · https://example.com/'), findsOneWidget);
    await tester.tap(find.text('Example Domain'));
    expect(selected, same(second));
    await tester.tap(find.byTooltip('Close tab').first);
    expect(closed, same(first));
  });

  testWidgets('start page shows search, bookmarks, and recent pages, '
      'private start page hides them', (tester) async {
    final tab = _tab(url: 'about:blank', title: 'New tab');
    addTearDown(tab.dispose);
    String? opened;
    await tester.pumpWidget(
      _host(
        WorkspaceBrowserStartPage(
          tab: tab,
          bookmarks: <WorkspaceBrowserBookmarkItem>[
            WorkspaceBrowserBookmarkItem(
              url: 'https://example.com/',
              title: 'Example',
              createdAt: DateTime(2026, 12, 12),
            ),
          ],
          history: <WorkspaceBrowserHistoryItem>[
            WorkspaceBrowserHistoryItem(
              url: 'https://news.example/',
              title: 'News',
              visitedAt: DateTime(2026, 12, 12),
            ),
          ],
          onOpen: (url) => opened = url,
        ),
      ),
    );
    await tester.pump();
    expect(find.text('Bookmarks'), findsOneWidget);
    expect(find.text('Recent pages'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'flutter.dev');
    await tester.tap(find.byTooltip('Go'));
    expect(opened, 'flutter.dev');

    final privateTab = _tab(
      url: 'about:blank',
      title: 'New tab',
      isPrivate: true,
    );
    addTearDown(privateTab.dispose);
    await tester.pumpWidget(
      _host(
        WorkspaceBrowserStartPage(
          tab: privateTab,
          bookmarks: const <WorkspaceBrowserBookmarkItem>[],
          history: const <WorkspaceBrowserHistoryItem>[],
          onOpen: (_) {},
        ),
      ),
    );
    await tester.pump();
    expect(find.text('Private tab'), findsOneWidget);
    expect(find.text('Bookmarks'), findsNothing);
    expect(find.text('Recent pages'), findsNothing);
  });

  testWidgets('error page shows the failure with retry and escapes', (
    tester,
  ) async {
    final tab = _tab(url: 'https://broken.example/', title: 'Broken');
    addTearDown(tab.dispose);
    tab.update(errorText: 'net::ERR_NAME_NOT_RESOLVED', isLoading: false);
    var retries = 0;
    await tester.pumpWidget(
      _host(
        WorkspaceBrowserErrorPage(
          tab: tab,
          onRetry: () => retries += 1,
          onOpenExternal: () {},
          onCopyLink: () {},
          onHome: () {},
        ),
      ),
    );
    await tester.pump();
    expect(find.text('Page load failed'), findsOneWidget);
    expect(find.text('net::ERR_NAME_NOT_RESOLVED'), findsOneWidget);
    expect(find.text('https://broken.example/'), findsOneWidget);
    await tester.tap(find.text('Retry'));
    expect(retries, 1);
    expect(find.text('Copy link'), findsOneWidget);
    expect(find.text('Home'), findsOneWidget);
  });

  testWidgets('menu keeps every existing entry and adds share, copy, '
      'home, new tab, and close actions', (tester) async {
    await tester.pumpWidget(
      _host(
        SingleChildScrollView(
          child: WorkspaceBrowserMenuSheet(
            onHistory: () {},
            onBookmarks: () {},
            onDownloads: () {},
            onUserscripts: () {},
            onPermissions: () {},
            onClearStorage: () {},
            zoomLabel: '40%',
            onZoomOut: () {},
            zoomButtonKey: GlobalKey(),
            onZoomMenuRequested: () {},
            onZoomIn: () {},
            desktopMode: true,
            onDesktopModeChanged: (_) {},
            onLoadMenuCommands: () async =>
                const <WorkspaceUserscriptMenuCommand>[],
            onRunMenuCommand: (_) {},
            activeDownloadCount: 0,
            onOpenExternal: () {},
            onFindInPage: () {},
            onSendPageToChat: () {},
            onNewTab: () {},
            onNewPrivateTab: () {},
            onShare: () {},
            onCopyLink: () {},
            onHome: () {},
            onCloseCurrentTab: () {},
            onCloseAllTabs: () {},
            onMinimize: () {},
            contentBlockingEnabled: false,
            onContentBlockingChanged: (_) {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    for (final label in <String>[
      'Open external application',
      'Find in page',
      'Send page to chat',
      'New tab',
      'New private tab',
      'Home',
      'Share page',
      'Copy link',
      'Content blocking',
      'History',
      'Bookmarks',
      'Downloads',
      'Scripts',
      'Permissions',
      'Zoom',
      '40%',
      'Desktop mode',
      'Clear browsing data',
      'Minimize browser',
      'Close tab',
      'Close all tabs',
    ]) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
  });

  test('tab model favicon and blank page helpers', () {
    final tab = _tab(url: 'https://sub.example.com:8443/path?q=1');
    addTearDown(tab.dispose);
    expect(tab.faviconUrl, 'https://sub.example.com:8443/favicon.ico');
    expect(tab.isBlankPage, isFalse);
    final blank = _tab(url: 'about:blank');
    addTearDown(blank.dispose);
    expect(blank.faviconUrl, isNull);
    expect(blank.isBlankPage, isTrue);
  });

  test('context menu request round trip on the tab', () {
    final tab = _tab();
    addTearDown(tab.dispose);
    tab.requestContextMenu(
      linkUrl: 'https://example.com/',
      imageUrl: '',
      text: 'Example',
    );
    expect(tab.contextMenuRequest?.hasLink, isTrue);
    expect(tab.contextMenuRequest?.hasImage, isFalse);
    tab.clearContextMenuRequest(tab.contextMenuRequest!.sequence);
    expect(tab.contextMenuRequest, isNull);
  });
}
