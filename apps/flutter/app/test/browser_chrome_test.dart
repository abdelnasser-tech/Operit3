// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/browser/BrowserAgentActivity.dart';
import 'package:operit2/core/browser/BrowserAutomationBridge.dart';
import 'package:operit2/core/browser/BrowserAutomationModels.dart';
import 'package:operit2/core/browser/BrowserDiagnostics.dart';
import 'package:operit2/core/browser/BrowserResultBudget.dart';
import 'package:operit2/core/browser/BrowserSnapshotScript.dart';
import 'package:operit2/core/host/browser/RuntimeBrowserDialogs.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/bookmarks/WorkspaceBrowserBookmarkStore.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserAgentBar.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserBottomToolbar.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserDevToolsSheet.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserDiagnosticsSheet.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserElementPicker.dart';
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
            onSelectElement: () {},
            onDevTools: () {},
            onFullscreen: () {},
            onCloseBrowser: () {},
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
      'Select element to fix',
      'DevTools',
      'Fullscreen',
      'Close browser',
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

  testWidgets('agent bar shows running action with Stop agent, then '
      'completed status with dismiss', (tester) async {
    final activity = BrowserAgentActivity.instance;
    addTearDown(activity.resetForTesting);
    activity.resetForTesting();
    await tester.pumpWidget(
      _host(const Column(children: <Widget>[WorkspaceBrowserAgentBar()])),
    );
    await tester.pump();
    expect(find.text('Stop agent'), findsNothing);

    unawaited(
      activity.begin(
        requestId: 'req-1',
        toolName: 'browser_wait_for',
        detail: 'Gemini',
      ),
    );
    await tester.pump();
    expect(find.text('Running, Wait for page'), findsOneWidget);
    expect(find.text('Gemini'), findsOneWidget);
    expect(find.text('Stop agent'), findsOneWidget);
    final material = tester.widget<Material>(
      find
          .ancestor(
            of: find.text('Running, Wait for page'),
            matching: find.byType(Material),
          )
          .first,
    );
    expect(material.color, const Color(0xFF000000));

    activity.complete('req-1');
    await tester.pump();
    expect(find.text('Completed, Wait for page'), findsOneWidget);
    expect(find.text('Stop agent'), findsNothing);
    await tester.tap(find.byTooltip('Dismiss agent status'));
    await tester.pump();
    expect(find.text('Completed, Wait for page'), findsNothing);
  });

  testWidgets('bottom toolbar bug icon selects an element', (tester) async {
    var picks = 0;
    await tester.pumpWidget(
      _host(
        Align(
          alignment: Alignment.bottomCenter,
          child: WorkspaceBrowserBottomToolbar(
            canGoBack: true,
            canGoForward: true,
            tabCount: 1,
            onBack: () {},
            onForward: () {},
            onNewTab: () {},
            onOpenTabs: () {},
            onOpenMenu: () {},
            onSelectElement: () => picks += 1,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.tap(find.byTooltip('Select element to fix'));
    expect(picks, 1);
    expect(find.byIcon(Icons.bug_report_outlined), findsOneWidget);
  });

  test('agent action labels cover chat and runtime tool names', () {
    expect(browserAgentActionLabel('browser:wait_for'), 'Wait for page');
    expect(browserAgentActionLabel('browser_wait_for'), 'Wait for page');
    expect(browserAgentActionLabel('browser:evaluate'), 'Evaluate page script');
    expect(browserAgentActionLabel('browser_snapshot'), 'Read page snapshot');
    expect(browserAgentActionLabel('browser_click'), 'Click element');
    expect(browserAgentActionLabel('browser_navigate'), 'Open page');
  });

  test('bridge stop unblocks the agent with a stopped error', () async {
    final activity = BrowserAgentActivity.instance;
    addTearDown(activity.resetForTesting);
    activity.resetForTesting();
    final gate = Completer<BrowserAutomationResponse>();
    final dispose = const BrowserAutomationBridge().registerHandler(
      (request) => gate.future,
    );
    addTearDown(dispose);
    final pending = BrowserAutomationBridge.handle(
      const BrowserAutomationRequest(
        requestId: 'req-stop',
        toolName: 'browser_wait_for',
        parameters: <String, String>{'text': 'Gemini'},
      ),
    );
    await Future<void>.delayed(Duration.zero);
    expect(activity.isRunning, isTrue);
    expect(activity.statusText, 'Running, Wait for page');
    activity.requestStop();
    final response = await pending;
    expect(response.success, isFalse);
    expect(response.error, contains('Stopped by the user'));
    expect(activity.state, BrowserAgentActionState.stopped);
    // Late handler completion is discarded, not an unhandled error.
    gate.complete(
      const BrowserAutomationResponse(
        requestId: 'req-stop',
        success: true,
        result: 'OK',
      ),
    );
    await Future<void>.delayed(Duration.zero);
    expect(activity.state, BrowserAgentActionState.stopped);
  });

  test('bridge completion publishes completed status', () async {
    final activity = BrowserAgentActivity.instance;
    addTearDown(activity.resetForTesting);
    activity.resetForTesting();
    final dispose = const BrowserAutomationBridge().registerHandler(
      (request) async => BrowserAutomationResponse(
        requestId: request.requestId,
        success: true,
        result: 'OK',
      ),
    );
    addTearDown(dispose);
    final response = await BrowserAutomationBridge.handle(
      const BrowserAutomationRequest(
        requestId: 'req-ok',
        toolName: 'browser_snapshot',
        parameters: <String, String>{},
      ),
    );
    expect(response.success, isTrue);
    expect(activity.statusText, 'Completed, Read page snapshot');
  });

  test('element picker decode and chat description', () {
    expect(WorkspaceBrowserElementPicker.decodePicked(null), isNull);
    expect(WorkspaceBrowserElementPicker.decodePicked('null'), isNull);
    final picked = WorkspaceBrowserElementPicker.decodePicked(
      jsonEncode(<String, Object?>{
        'selector': '#send',
        'tag': 'button',
        'text': 'Send',
        'url': 'https://gemini.google.com/app',
        'title': 'Gemini',
        'bounds': <String, Object?>{'x': 1, 'y': 2, 'width': 3, 'height': 4},
        'attributes': <String, Object?>{'id': 'send'},
        'outerHTML': '<button id="send">Send</button>',
      }),
    );
    expect(picked?['selector'], '#send');
    final text = WorkspaceBrowserElementPicker.describeForChat(picked!);
    expect(text, contains('Selector: #send'));
    expect(text, contains('<button id="send">Send</button>'));
    expect(
      WorkspaceBrowserElementPicker.installScript,
      contains('__operitPickedElement'),
    );
  });

  testWidgets('devtools sheet reads page info and runs console code', (
    tester,
  ) async {
    final scripts = <String>[];
    await tester.pumpWidget(
      _host(
        SingleChildScrollView(
          child: WorkspaceBrowserDevToolsSheet(
            pageUrl: 'https://gemini.google.com/app',
            pageTitle: 'Gemini',
            evaluateValue: (script) async {
              scripts.add(script);
              return jsonEncode(<String, Object?>{'title': 'Gemini'});
            },
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('DevTools'), findsOneWidget);
    expect(find.textContaining('"title": "Gemini"'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'document.title');
    await tester.tap(find.text('Run'));
    await tester.pumpAndSettle();
    expect(scripts.last, contains('document.title'));
    expect(find.text('Console'), findsOneWidget);
    expect(find.text('Network'), findsOneWidget);
    expect(find.text('DOM'), findsOneWidget);
  });

  test('diagnostics names the built-in provider and chrome', () async {
    final report = await BrowserDiagnostics.buildReport(
      extraLines: const <String>['active tab url: https://example.com/'],
    );
    expect(report, contains('active browser provider: app.operit3'));
    expect(report, contains(BrowserDiagnostics.chromeId));
    expect(report, contains('build head:'));
    expect(report, contains('versionCode:'));
    expect(report, contains('signer SHA-256:'));
    expect(report, contains('not detectable from the built-in browser'));
  });

  testWidgets('menu footer shows build head and diagnostics entry', (
    tester,
  ) async {
    var opened = false;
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
            zoomLabel: '100%',
            onZoomOut: () {},
            zoomButtonKey: GlobalKey(),
            onZoomMenuRequested: () {},
            onZoomIn: () {},
            desktopMode: false,
            onDesktopModeChanged: (_) {},
            onLoadMenuCommands: () async =>
                const <WorkspaceUserscriptMenuCommand>[],
            onRunMenuCommand: (_) {},
            activeDownloadCount: 0,
            onDiagnostics: () => opened = true,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Browser diagnostics'), findsOneWidget);
    expect(find.textContaining('Built-in browser'), findsOneWidget);
    await tester.tap(find.text('Browser diagnostics'));
    expect(opened, isTrue);
  });

  testWidgets('diagnostics sheet shows report with share and copy', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(
        const SingleChildScrollView(
          child: WorkspaceBrowserDiagnosticsSheet(
            extraLines: <String>['active tab url: https://example.com/'],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Browser diagnostics'), findsOneWidget);
    // The report is SelectableText so it can be copied by hand;
    // read its data instead of searching for a Text widget.
    final report = tester
        .widget<SelectableText>(find.byType(SelectableText))
        .data;
    expect(report, contains('active browser provider:'));
    expect(report, contains('active tab url: https://example.com/'));
    expect(find.text('Share diagnostics file'), findsOneWidget);
    expect(find.text('Copy'), findsOneWidget);
  });

  test('snapshot script uses stable refs and hides passwords', () {
    expect(browserSnapshotScript, contains('__operitSnapshotRefs'));
    expect(browserSnapshotScript, contains('WeakMap'));
    // Password and other sensitive values are withheld in both the
    // main document and shadow DOM collectors.
    expect(browserSnapshotScript, contains("type === 'password'"));
    expect(
      "if (!sensitive(el, type) && 'value' in el && el.value)"
          .allMatches(browserSnapshotScript)
          .length,
      2,
    );
    expect(browserSnapshotScript, contains('captcha_or_bot_check'));
    expect(browserSnapshotScript, contains('login_required'));
    expect(browserSnapshotScript, contains('truncated'));
    final resolver = browserElementResolverScript('e12');
    expect(resolver, contains('byRef'));
    expect(resolver, contains('isConnected'));
    // Legacy index refs still resolve during the transition.
    expect(browserElementResolverScript('el:f0:3'), contains('refParts'));
  });

  test('large browser results are summarized with a file reference', () {
    final large = 'a' * 30000;
    expect(browserResultIsLarge(large), isTrue);
    final summary = summarizeLargeBrowserResult(
      large,
      savedPath: '/docs/BrowserToolResults/browser_snapshot-1.txt',
    );
    expect(summary.length, lessThan(large.length));
    expect(summary, contains('30000 chars'));
    expect(summary, contains('BrowserToolResults'));
    expect(summarizeLargeBrowserResult('small'), 'small');
  });

  test('no legacy white Go bar can ship in browser chrome sources', () {
    // CI gate for the Dec 12 screenshot: a white bar, grey truncated
    // URL, and a red text Go button. That chrome is not in the
    // built-in browser, and this scan keeps it from coming back.
    final roots = <String>[
      'lib/ui/features/browser',
      'lib/ui/features/chat/components/workspace/browser',
      'lib/core/browser',
      'lib/core/host/browser',
    ];
    // Plugin UI host: hardcoded near-white plugin backgrounds must
    // resolve to the theme surface in a dark theme.
    final host = File(
      'lib/ui/features/packages/screens/compose_dsl/value_parsers.dart',
    ).readAsStringSync();
    expect(host, contains('_backgroundColor'));
    expect(host, contains('Brightness.dark'));
    for (final root in roots) {
      for (final entity in Directory(root).listSync(recursive: true)) {
        if (entity is! File || !entity.path.endsWith('.dart')) {
          continue;
        }
        final source = entity.readAsStringSync();
        expect(
          source.contains("Text('Go')"),
          isFalse,
          reason: '${entity.path} has a text Go button',
        );
        expect(
          source.contains('Colors.white'),
          isFalse,
          reason: '${entity.path} hardcodes a white chrome color',
        );
        expect(
          source.contains('OperitGlassSurface'),
          isFalse,
          reason: '${entity.path} uses translucent glass chrome',
        );
      }
    }
  });

  test(
    'page dialogs resolve by agent accept, dismiss, and prompt text',
    () async {
      final dialogs = RuntimeBrowserDialogs();
      final confirm = dialogs.open(
        type: 'confirm',
        message: 'Delete this?',
        url: 'https://example.com/',
        present: (dismissed) => Completer<Object?>().future,
      );
      // An evaluate blocked on the dialog reports it instead of hanging.
      final observed = await dialogs.observeResult(
        () => Completer<Object?>().future,
      );
      expect((observed as Map)['dialog']['type'], 'confirm');
      expect((observed)['dialog']['message'], 'Delete this?');
      dialogs.dialog(action: 'dismiss');
      expect(await confirm, isFalse);

      final prompt = dialogs.open(
        type: 'prompt',
        message: 'Name?',
        url: 'https://example.com/',
        defaultText: 'default',
        present: (dismissed) => Completer<Object?>().future,
      );
      dialogs.dialog(action: 'accept', promptText: 'agent answer');
      expect(await prompt, 'agent answer');
      expect(dialogs.hasPendingDialog, isFalse);
    },
  );

  test('dialog agent status names the waiting dialog', () {
    final activity = BrowserAgentActivity.instance;
    activity.resetForTesting();
    expect(browserAgentActionLabel('browser_dialog_accept'), 'Handle dialog');
    expect(browserAgentActionLabel('dialog_dismiss'), 'Handle dialog');
    activity.noteDialogOpened(type: 'confirm', message: 'Delete this?');
    expect(activity.isRunning, isTrue);
    expect(activity.statusText, 'Running, Handle dialog');
    expect(activity.detail, 'confirm: Delete this?');
    activity.noteDialogResolved(accepted: false);
    expect(activity.state, BrowserAgentActionState.completed);
    expect(activity.detail, 'Dialog dismissed');
    activity.resetForTesting();
  });

  test('plugin WebView host routes JsDialogs and exposes ctx.theme', () {
    final host = File(
      'lib/ui/features/packages/screens/ToolPkgComposeDslWebView.dart',
    ).readAsStringSync();
    // No swallowed alert, no auto-accepted confirm, no default prompt.
    expect(
      host.contains('setOnJavaScriptAlertDialog((request) async {})'),
      isFalse,
    );
    expect(
      host.contains('setOnJavaScriptConfirmDialog((request) async => true)'),
      isFalse,
    );
    expect(host, contains('showWorkspaceBrowserAlertDialog'));
    expect(host, contains('showWorkspaceBrowserConfirmDialog'));
    expect(host, contains('showWorkspaceBrowserPromptDialog'));
    expect(host, contains("'dialogAccept'"));
    expect(host, contains("'dialogDismiss'"));
    expect(host, contains("'getDialog'"));
    expect(host, contains("'captureScreenshot'"));
    expect(host, contains('data:image/png;base64,'));
    expect(host, contains('observeResult'));
    expect(host, contains('BrowserJsDialog'));

    final context = File(
      '../../../core/crates/plugin/sdk/src/toolpkg/compose/Context.js',
    ).readAsStringSync();
    expect(context, contains('theme: theme.api'));
    final theme = File(
      '../../../core/crates/plugin/sdk/src/toolpkg/compose/Theme.js',
    ).readAsStringSync();
    expect(theme, contains('themeBackground'));
    expect(theme, contains('colorSchemeBackground'));
    final webview = File(
      '../../../core/crates/plugin/sdk/src/toolpkg/compose/WebView.js',
    ).readAsStringSync();
    expect(webview, contains('invokeDirect'));
    expect(webview, contains('dialogAccept'));
    expect(webview, contains('captureScreenshot'));
  });

  test('host default TextField and Button follow the theme', () {
    final field = File(
      'lib/ui/features/packages/screens/compose_dsl/text_field.dart',
    ).readAsStringSync();
    expect(field, contains('scheme.surfaceContainerHighest'));
    expect(field, contains('scheme.onSurface'));
    expect(field, contains('cursorColor: scheme.primary'));
    final controls = File(
      'lib/ui/features/packages/screens/compose_dsl/material_controls.dart',
    ).readAsStringSync();
    expect(controls, contains('scheme.primary, scheme.onPrimary'));
    expect(controls, contains('_buttonStyle(context, type)'));
  });

  test('notification Exit and keyboard glitch have exact log tags', () {
    final exit = File(
      'android/app/src/main/kotlin/app/operit/OperitCoreService.kt',
    ).readAsStringSync();
    expect(exit, contains('"NotificationExit"'));
    expect(exit, contains('event=exit_requested'));
    expect(exit, contains('event=exit_ignored_already_exiting'));
    expect(exit, contains('event=process_exit'));
    final presenter = File(
      '../thirdparty/operit_keep_alive/android/src/main/java/app/operit/keep_alive/WorkNotificationPresenter.java',
    ).readAsStringSync();
    expect(presenter, contains('"NotificationExit"'));
    expect(presenter, contains('event=exit_action_built'));
    final guard = File(
      'lib/ui/main/components/StaleImeInsetGuard.dart',
    ).readAsStringSync();
    expect(guard, contains("'KeyboardGlitch'"));
    expect(guard, contains('event=stale_inset_clamped'));
    expect(guard, contains('event=resume_watch_armed'));
  });

  test('UA policy strips WebView marker and Android screenshot exists', () {
    final owner = File(
      'lib/core/host/browser/RuntimeBrowserOwner.dart',
    ).readAsStringSync();
    expect(owner, contains('cleanUserAgent'));
    expect(owner, contains("replaceAll('; wv', '')"));
    expect(owner, contains('Chrome/131'));
    expect(owner.contains('Chrome/124'), isFalse);
    final android = File(
      '../thirdparty/webview_flutter_android/lib/src/android_webview_controller.dart',
    ).readAsStringSync();
    expect(android, contains('captureScreenshot'));
    final native = File(
      '../thirdparty/webview_flutter_android/android/src/main/java/io/flutter/plugins/webviewflutter/WebViewUserScripts.java',
    ).readAsStringSync();
    expect(native, contains('captureScreenshot'));
    expect(native, contains('Bitmap.CompressFormat.PNG'));
  });

  test('advertised browser parameters are implemented in the host', () {
    final host = File(
      'lib/core/host/browser/RuntimeBrowserOwnerHost.dart',
    ).readAsStringSync();
    for (final token in [
      'doubleClick',
      'modifiers',
      'slowly',
      'includeStatic',
      "'selector'",
      "'depth'",
      'browser_navigate_forward',
      'browser_reload',
      'browser_stop',
      'browser_scroll',
      'browser_status',
      'browser_extract',
      'browser_downloads',
      'browser_clear_logs',
      'networkIdle',
      'timed out',
      'waiting for $wanted',
    ]) {
      expect(host, contains(token), reason: token);
    }
    // No bare OK for click and type: page state comes back.
    expect(host, contains('_pageState(controller)'));
  });
}
