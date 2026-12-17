// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:operit2/core/host/browser/RuntimeBrowserExternalNavigation.dart';
import 'package:operit2/core/browser/BrowserSessions.dart';
import 'package:operit2/core/browser/BrowserUserAgentPolicy.dart';
import 'package:operit2/data/preferences/SystemSettingsStore.dart';
import 'package:operit2/core/host/RuntimeHostInteractionSubscriber.dart';
import 'package:operit2/core/logging/ClientLogger.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart';

import 'WorkspaceBrowserStores.dart';
import 'WorkspaceBrowserUrlUtils.dart';
import 'downloads/WorkspaceBrowserDownloadStore.dart';
import 'find/BrowserFindScript.dart';
import 'permissions/WorkspaceBrowserPermissionStore.dart';
import 'tabs/WorkspaceBrowserPrivateSessions.dart';
import 'tabs/WorkspaceBrowserTabModels.dart';
import 'userscripts/WorkspaceUserscriptModels.dart';
import '../WorkspaceArtifactOwner.dart';

export 'tabs/WorkspaceBrowserTabModels.dart';

class WorkspaceBrowserViewDelegate {
  /// Creates workspace-only browser presentation callbacks.
  const WorkspaceBrowserViewDelegate({required this.onCloseRequested});

  final VoidCallback onCloseRequested;
}

class WorkspaceBrowserViewStore extends ChangeNotifier {
  /// Creates the workspace browser surface store.
  WorkspaceBrowserViewStore._({BrowserSessions? sessions, this.owner})
    : _sessions = sessions ?? BrowserSessions() {
    stores.downloads.remoteControl = _controlDownload;
  }

  /// Creates an isolated store with a supplied browser client for tests.
  @visibleForTesting
  WorkspaceBrowserViewStore.forTesting({
    required BrowserSessions sessions,
    WorkspaceArtifactOwner? owner,
  }) : this._(sessions: sessions, owner: owner);

  static final WorkspaceBrowserViewStore instance =
      WorkspaceBrowserViewStore._();

  static final Map<String, WorkspaceBrowserViewStore> _deviceStores = {};
  static final ChangeNotifier sessionChanges = ChangeNotifier();
  WorkspaceArtifactOwner? owner;

  /// Reuses the presentation store belonging to one explicit execution device.
  static WorkspaceBrowserViewStore forOwner(WorkspaceArtifactOwner? owner) {
    if (owner == null || owner.isLocal) return instance;
    return _deviceStores.putIfAbsent(owner.nodeId, () {
      final store = WorkspaceBrowserViewStore._(
        sessions: BrowserSessions(targetNodeId: owner.nodeId),
        owner: owner,
      );
      store.addListener(sessionChanges.notifyListeners);
      return store;
    });
  }

  /// Exposes all attached browser artifacts across execution devices.
  static List<WorkspaceBrowserTabState> get allTabs => [
    ...instance.tabs,
    for (final store in _deviceStores.values) ...store.tabs,
  ];

  static const String _homeUrl = 'about:blank';
  // Keep the workspace UI aligned with the host-owned WebView default.
  static const double _defaultZoomFactor = 0.4;
  static const double _minZoomFactor = 0.05;
  static const double _maxZoomFactor = 5.0;
  static const double _zoomStep = 0.1;
  // No hardcoded UA strings here. BrowserUserAgentPolicy is the
  // one policy; these Chrome 124 copies disagreed with the owner
  // and the visible browser. The owner derives the real UA from
  // the WebView default and applies matching client hints.
  static const String _encodedStreamTransport = 'encodedStream';
  static const String _logTag = 'WorkspaceBrowserSurface';

  final BrowserSessions _sessions;
  String get surfaceConsumerId => _sessions.surfaceConsumerId;
  final WorkspaceBrowserStores stores = WorkspaceBrowserStores(
    observeDownloads: true,
  );
  final WorkspaceBrowserPermissionStore permissions =
      WorkspaceBrowserPermissionStore();
  final List<WorkspaceBrowserTabState> _tabs = <WorkspaceBrowserTabState>[];
  final Map<String, StreamSubscription<BrowserSessionEvent>> _subscriptions =
      <String, StreamSubscription<BrowserSessionEvent>>{};
  final Set<String> _closedSurfaceInteractionDropLogged = <String>{};
  final ValueNotifier<int> sessionCount = ValueNotifier<int>(0);
  Future<void>? _loadFuture;
  bool _loaded = false;
  WorkspaceBrowserViewDelegate? _delegate;
  int _selectedIndex = 0;
  int _openingCount = 0;

  List<WorkspaceBrowserTabState> get tabs =>
      List<WorkspaceBrowserTabState>.unmodifiable(_tabs);

  int get selectedIndex => _selectedIndex;

  WorkspaceBrowserTabState? get currentTab {
    if (_tabs.isEmpty) {
      return null;
    }
    return _tabs[_selectedIndex];
  }

  /// Returns whether workspace can mount the owner WebView directly.
  bool get usesNativeSurface {
    return (owner == null || owner!.isLocal) && !kIsWeb;
  }

  int get activeDownloadCount => stores.downloads.items
      .where(
        (item) =>
            item.state == WorkspaceBrowserDownloadState.pending ||
            item.state == WorkspaceBrowserDownloadState.running,
      )
      .length;

  /// Attaches workspace-only presentation callbacks.
  void attachUi({
    required WorkspaceBrowserViewDelegate delegate,
    required Future<void> Function(String path, Uint8List bytes)
    onWriteWorkspaceFileBytes,
  }) {
    _delegate = delegate;
  }

  /// Detaches workspace presentation callbacks.
  void detachUi() {
    _delegate = null;
  }

  /// Loads local browser chrome stores and existing Core sessions.
  Future<void> ensureLoaded() {
    if (!kIsWeb && !RuntimeHostInteractionSubscriber.isInstalled) {
      RuntimeHostInteractionSubscriber.install();
    }
    if (_loaded) {
      return Future<void>.value();
    }
    final current = _loadFuture;
    if (current != null) {
      return current;
    }
    final next = _load().then((_) {
      _loaded = true;
    });
    _loadFuture = next;
    return next.whenComplete(() {
      if (identical(_loadFuture, next)) {
        _loadFuture = null;
      }
    });
  }

  /// Initializes the first visible browser surface.
  Future<void> openInitialTab({
    String? initialUrl,
    String? initialUserAgent,
    Map<String, String>? initialHeaders,
    String? initialFilePath,
    String? initialWorkspaceHtmlPath,
  }) async {
    await ensureLoaded();
    if (_tabs.isNotEmpty || _openingCount > 0) {
      return;
    }
    final target = initialFilePath ?? initialWorkspaceHtmlPath;
    if (target != null && target.trim().isNotEmpty) {
      await openTab(url: Uri.file(target.trim()).toString());
      return;
    }
    await openTab(
      url: initialUrl,
      userAgent: initialUserAgent,
      headers: initialHeaders,
    );
  }

  /// Creates and attaches a real owner browser session through Core.
  Future<WorkspaceBrowserTabState> openTab({
    String? url,
    String? userAgent,
    Map<String, String>? headers,
    bool isPrivate = false,
  }) async {
    _openingCount += 1;
    try {
      await ensureLoaded();
      final raw = url?.trim();
      final normalized = normalizeWorkspaceBrowserUrl(
        raw == null || raw.isEmpty ? _homeUrl : raw,
      );
      final info = await _sessions.createSession(
        initialUrl: normalized,
        userAgent: userAgent,
        headers: headers ?? const <String, String>{},
      );
      if (isPrivate) {
        WorkspaceBrowserPrivateSessions.markPrivate(info.sessionId);
      }
      return await _attachSession(info, select: true, isPrivate: isPrivate);
    } finally {
      _openingCount -= 1;
    }
  }

  /// Creates a private tab: it writes no history, saves no bookmarks,
  /// and its cookies and site data are cleared when it closes.
  Future<WorkspaceBrowserTabState> openPrivateTab({String? url}) {
    return openTab(url: url, isPrivate: true);
  }

  /// Attaches an existing Core browser session to the workspace view.
  Future<WorkspaceBrowserTabState> attachSession(
    RuntimeBrowserSessionInfo session, {
    bool select = true,
  }) {
    return _attachSession(session, select: select);
  }

  /// Opens a runtime-owner local file session through Core.
  Future<WorkspaceBrowserTabState> openLocalFileTab(String absolutePath) {
    return openTab(url: Uri.file(absolutePath).toString());
  }

  /// Opens a runtime-owner workspace HTML session through Core.
  Future<WorkspaceBrowserTabState> openWorkspaceHtmlTab(
    String path, {
    String? initialUrl,
  }) {
    return openTab(
      url: initialUrl?.trim().isNotEmpty == true
          ? initialUrl!.trim()
          : Uri.file(path).toString(),
    );
  }

  /// Selects one attached browser surface and activates its owner session.
  void selectSession(String sessionId) {
    final index = _tabs.indexWhere((tab) => tab.id == sessionId);
    if (index < 0) {
      throw StateError('Browser session is not attached');
    }
    _selectedIndex = index;
    // Workspace already selected its tab before synchronizing the session.
    // Calling back into tab selection here re-enters selectSession and can
    // activate the previous tab while a new browser content widget is mounting.
    notifyListeners();
    unawaited(_activateSession(sessionId));
  }

  /// Reports asynchronous activation failures on the affected browser tab.
  Future<void> _activateSession(String sessionId) async {
    try {
      await _sessions.activate(sessionId);
    } catch (error) {
      _tabById(
        sessionId,
      )?.update(errorText: error.toString(), isLoading: false);
    }
  }

  /// Closes one browser session through Core.
  void closeSession(String sessionId) {
    final tab = _tabById(sessionId);
    if (tab != null && tab.isPrivate) {
      unawaited(_closePrivateSession(sessionId));
    } else {
      unawaited(_sessions.close(sessionId));
    }
    _removeSession(sessionId);
  }

  /// Clears a private tab's site data before its session closes, then
  /// closes it. Storage is cleared first because the session is gone
  /// afterwards. The cookie store is shared by the whole app, so this
  /// also clears cookies other tabs set; true per-tab isolation needs
  /// host work. Every step is best effort so a private tab always closes.
  Future<void> _closePrivateSession(String sessionId) async {
    try {
      await _sessions.evaluate(
        sessionId,
        'localStorage.clear();sessionStorage.clear();',
      );
    } catch (_) {}
    try {
      await _sessions.clearCookies(sessionId);
    } catch (_) {}
    try {
      await _sessions.close(sessionId);
    } catch (_) {}
  }

  /// Removes the viewer after an independently awaited owner-side close.
  void detachSession(String sessionId) => _removeSession(sessionId);

  /// Closes the current browser session through Core.
  void closeCurrentTab() {
    final tab = _requireCurrentTab();
    closeSession(tab.id);
  }

  /// Navigates the current real owner WebView.
  void navigateCurrent(String rawUrl) {
    final tab = _requireCurrentTab();
    final url = normalizeWorkspaceBrowserUrl(rawUrl);
    if (isRuntimeBrowserExternalUrl(url)) {
      tab.update(addressText: tab.url, errorText: null);
    } else {
      tab.update(url: url, addressText: url, errorText: null);
    }
    unawaited(_navigateOwnerTab(tab, url));
  }

  /// Preserves command failures on their originating tab without an unhandled Future.
  Future<void> _navigateOwnerTab(
    WorkspaceBrowserTabState tab,
    String url,
  ) async {
    try {
      await _sessions.navigate(tab.id, url);
    } catch (error) {
      if (!tab.isDisposed) {
        tab.update(errorText: error.toString(), isLoading: false);
      }
    }
  }

  /// Sends an explicit application handoff to the same owner as this browser session.
  Future<void> openCurrentInExternalApplication() async {
    final tab = _requireCurrentTab();
    await _sessions.openExternal(tab.id, tab.url);
  }

  /// Sends one explicit link to an external application on the owner.
  Future<void> openUrlInExternalApplication(String url) async {
    final tab = _requireCurrentTab();
    await _sessions.openExternal(tab.id, url);
  }

  /// Navigates the current real owner WebView backward.
  void goBack() {
    unawaited(_sessions.goBack(_requireCurrentTab().id));
  }

  /// Navigates the current real owner WebView forward.
  void goForward() {
    unawaited(_sessions.goForward(_requireCurrentTab().id));
  }

  /// Reloads or stops the current real owner WebView.
  void refreshOrStop() {
    final tab = _requireCurrentTab();
    if (tab.isLoading) {
      unawaited(_sessions.stop(tab.id));
      return;
    }
    unawaited(_sessions.reload(tab.id));
  }

  /// Toggles the current URL in the controller app bookmark store.
  /// Private tabs save no bookmarks, so the toggle is a no-op there.
  void toggleBookmark() {
    final tab = _requireCurrentTab();
    if (tab.isPrivate) {
      return;
    }
    stores.bookmarks.toggle(url: tab.url, title: tab.title);
    notifyListeners();
  }

  /// Changes the user agent used by the real owner WebView.
  /// Desktop derives from the tab effective UA when it is a
  /// mobile UA, keeping the same Chrome version; otherwise the
  /// policy fallback applies and the owner still derives client
  /// hints from the exact string. Reload follows the
  /// reloadOnUserAgentChange setting.
  Future<void> setDesktopMode(bool enabled) async {
    final tab = _requireCurrentTab();
    tab.update(desktopMode: enabled);
    final current = tab.effectiveUserAgent;
    await _sessions.updateSession(
      sessionId: tab.id,
      userAgent: enabled
          ? BrowserUserAgentPolicy.desktopUserAgent(current)
          : current != null && current.contains(' Mobile')
          ? BrowserUserAgentPolicy.mobileUserAgent(current)
          : BrowserUserAgentPolicy.fallbackMobileUserAgent,
    );
    if (SystemSettingsStore.current.value.browser.reloadOnUserAgentChange) {
      await _sessions.reload(tab.id);
    }
  }

  /// Increases the owner WebView zoom factor.
  void zoomIn() {
    unawaited(_setZoomFactor(_requireCurrentTab().zoomFactor + _zoomStep));
  }

  /// Decreases the owner WebView zoom factor.
  void zoomOut() {
    unawaited(_setZoomFactor(_requireCurrentTab().zoomFactor - _zoomStep));
  }

  /// Restores the owner WebView zoom factor to the workspace default.
  void resetZoom() {
    unawaited(_setZoomFactor(_defaultZoomFactor));
  }

  /// Sets the current owner WebView to an explicit zoom factor.
  void setZoomFactor(double zoomFactor) {
    unawaited(_setZoomFactor(zoomFactor));
  }

  /// Reads owner-side userscript menu commands through Core.
  Future<List<WorkspaceUserscriptMenuCommand>> loadMenuCommands() async {
    final result = await _sessions.evaluate(
      _requireCurrentTab().id,
      r'''JSON.stringify((window.__operitUserscriptMenuCommands || []).map(function(item, index) { return { index: index, scriptName: String(item.scriptName || ''), caption: String(item.caption || '') }; }))''',
    );
    final encoded = jsonDecode(result.resultJson);
    if (encoded is! String) {
      throw StateError('Userscript menu result is not a string');
    }
    final decoded = jsonDecode(encoded) as List<Object?>;
    return decoded
        .map(
          (item) => WorkspaceUserscriptMenuCommand.fromJson(
            item as Map<String, Object?>,
          ),
        )
        .toList(growable: false);
  }

  /// Runs one owner-side userscript menu command through Core.
  Future<void> runMenuCommand(int index) async {
    await _sessions.evaluate(
      _requireCurrentTab().id,
      '(function(){const commands=window.__operitUserscriptMenuCommands||[];const command=commands[$index];if(command&&typeof command.command==="function")command.command();})();',
    );
  }

  /// Evaluates one browser script in the real owner WebView.
  Future<String> evaluate(String script) async {
    final result = await _sessions.evaluate(_requireCurrentTab().id, script);
    return result.resultJson;
  }

  /// Decodes one JavaScript result returned by the real owner WebView.
  Future<Object?> evaluateValue(String script) async {
    return jsonDecode(await evaluate(script));
  }

  String _findQuery = '';
  int _findCount = 0;
  int _findIndex = -1;

  /// The query the find bar last searched for on the current page.
  String get findQuery => _findQuery;

  /// How many matches the last find run highlighted on the current page.
  int get findMatchCount => _findCount;

  /// The zero-based active match, or -1 when there is no match.
  int get findMatchIndex => _findIndex;

  /// Highlights every match of [query] on the current page and returns
  /// the match count. A failed evaluation clears the state and returns 0,
  /// so find never breaks browsing on a page without script support.
  Future<int> findInPage(String query) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty || _tabs.isEmpty) {
      await clearFind();
      return 0;
    }
    try {
      final decoded = await _evaluateJsonObject(browserFindScript(trimmed));
      _findQuery = trimmed;
      _findCount = decoded['count'] as int? ?? 0;
      _findIndex = decoded['index'] as int? ?? -1;
      notifyListeners();
      return _findCount;
    } catch (_) {
      _findQuery = '';
      _findCount = 0;
      _findIndex = -1;
      notifyListeners();
      return 0;
    }
  }

  /// Moves the active find highlight to the next match and returns its index.
  Future<int> findNext() async {
    if (_findCount <= 0 || _tabs.isEmpty) {
      return _findIndex;
    }
    return _stepFind((_findIndex + 1) % _findCount);
  }

  /// Moves the active find highlight to the previous match and returns
  /// its index.
  Future<int> findPrevious() async {
    if (_findCount <= 0 || _tabs.isEmpty) {
      return _findIndex;
    }
    return _stepFind((_findIndex - 1 + _findCount) % _findCount);
  }

  Future<int> _stepFind(int index) async {
    try {
      final decoded = await _evaluateJsonObject(browserFindStepScript(index));
      _findIndex = decoded['index'] as int? ?? index;
      _findCount = decoded['count'] as int? ?? _findCount;
      notifyListeners();
      return _findIndex;
    } catch (_) {
      return _findIndex;
    }
  }

  /// Removes every find highlight from the current page and resets the
  /// find state. Best effort: a page without script support just clears
  /// the counters.
  Future<void> clearFind() async {
    _findQuery = '';
    _findCount = 0;
    _findIndex = -1;
    notifyListeners();
    if (_tabs.isEmpty) {
      return;
    }
    try {
      await _sessions.evaluate(
        _requireCurrentTab().id,
        browserFindClearScript(),
      );
    } catch (_) {}
  }

  /// Decodes one find script result, which the page returns as a JSON
  /// string holding a JSON object.
  Future<Map<String, Object?>> _evaluateJsonObject(String script) async {
    final value = await evaluateValue(script);
    if (value is! String) {
      throw StateError('Find in page did not return a JSON string');
    }
    final decoded = jsonDecode(value);
    if (decoded is! Map<String, Object?>) {
      throw StateError('Find in page did not return a JSON object');
    }
    return decoded;
  }

  /// Clears cookies in the real owner WebView through Core.
  Future<void> clearCookies() async {
    await _sessions.clearCookies(_requireCurrentTab().id);
  }

  /// Clears the HTTP cache in the real owner WebView through Core.
  Future<void> clearCache() async {
    await _sessions.clearCache(_requireCurrentTab().id);
  }

  /// Navigates the current tab to the blank start page.
  void goHome() {
    navigateCurrent(_homeUrl);
  }

  /// Closes every attached tab. The close delegate fires when the last
  /// tab goes, exactly as closing them one by one would.
  void closeAllTabs() {
    for (final tab in List<WorkspaceBrowserTabState>.of(_tabs)) {
      closeSession(tab.id);
    }
  }

  /// Resizes the owner compositor surface to the workspace viewport.
  Future<void> resizeSurface(String sessionId, Size size, double scaleFactor) {
    _sendSurfaceInteraction(sessionId, <String, Object?>{
      'type': 'resize',
      'width': size.width,
      'height': size.height,
      'scaleFactor': scaleFactor,
    });
    return Future<void>.value();
  }

  /// Sends one raw pointer event to the owner compositor surface.
  void pointerSurface(
    String sessionId, {
    required String eventType,
    required int pointer,
    required Offset position,
    required int buttons,
  }) {
    _sendSurfaceInteraction(sessionId, <String, Object?>{
      'type': 'pointer',
      'eventType': eventType,
      'pointer': pointer,
      'x': position.dx,
      'y': position.dy,
      'buttons': buttons,
    });
  }

  /// Sends a workspace scroll delta to the owner compositor surface.
  void scrollSurface(String sessionId, double dx, double dy) {
    _sendSurfaceInteraction(sessionId, <String, Object?>{
      'type': 'scroll',
      'dx': dx,
      'dy': dy,
    });
  }

  /// Sends a keyboard event to the owner compositor surface.
  void keySurface(String sessionId, Map<String, Object?> event) {
    _sendSurfaceInteraction(sessionId, <String, Object?>{
      'type': 'key',
      ...event,
    });
  }

  /// Opens or cancels one visible viewer without changing browser session ownership.
  void setSurfaceActive(String sessionId, String viewerId, bool active) =>
      _sendSurfaceInteraction(sessionId, {
        'type': active ? 'surfaceStart' : 'surfaceStop',
        'viewerId': viewerId,
      });

  /// Sends cumulative decoder retirement and renews this viewer's capture lease.
  void retireSurfaceFrame(String sessionId, String viewerId, int sequence) =>
      _sendSurfaceInteraction(sessionId, {
        'type': 'surfaceFeedback',
        'viewerId': viewerId,
        'sequence': sequence,
      });

  /// Sends one compositor interaction directly to Core.
  void _sendSurfaceInteraction(
    String sessionId,
    Map<String, Object?> interaction,
  ) {
    if (_tabById(sessionId) == null) {
      if (_closedSurfaceInteractionDropLogged.add(sessionId)) {
        ClientLogger.v(
          'drop closed session=$sessionId type=${interaction['type']}',
          tag: _logTag,
          verboseLevel: VerboseLevel.level5,
        );
      }
      return;
    }
    unawaited(_sessions.interact(sessionId, interaction));
  }

  /// Loads local stores and attaches every existing Core browser session.
  Future<void> _load() async {
    await stores.load();
    final sessions = await _sessions.listSessions();
    for (final session in sessions) {
      await _attachSession(session, select: session.active);
    }
  }

  /// Creates a shared compositor surface attachment for one session.
  Future<WorkspaceBrowserTabState> _attachSession(
    RuntimeBrowserSessionInfo info, {
    required bool select,
    bool isPrivate = false,
  }) async {
    final existing = _tabById(info.sessionId);
    if (existing != null) {
      _applySessionInfo(existing, info);
      if (select) {
        _selectedIndex = _tabs.indexOf(existing);
      }
      return existing;
    }
    final tab = WorkspaceBrowserTabState(
      owner: owner,
      id: info.sessionId,
      initialUrl: info.currentUrl,
      title: info.title,
      capabilities: const WorkspaceBrowserSessionCapabilities(
        pageJavaScript: false,
        pageHooks: false,
        permissionRequests: false,
        javaScriptDialogs: false,
      ),
      preferredUserAgent: info.userAgent,
      isPrivate: isPrivate,
    );
    _applySessionInfo(tab, info);
    _tabs.add(tab);
    _closedSurfaceInteractionDropLogged.remove(tab.id);
    sessionCount.value = _tabs.length;
    _subscriptions[tab.id] = _sessions
        .watchEvents(tab.id)
        .listen(
          (event) => _handleEvent(tab.id, event),
          onError: (Object error, StackTrace stackTrace) {
            tab.update(errorText: error.toString(), isLoading: false);
          },
        );
    await refreshDownloads(tab.id);
    if (!usesNativeSurface) {
      final snapshot = await _sessions.getSnapshot(
        tab.id,
        displayIntent: _surfaceDisplayIntent(),
      );
      if (snapshot.success) {
        _applySurfaceDescriptor(tab, snapshot.resultJson);
      } else {
        tab.update(errorText: snapshot.error!, isLoading: false);
      }
    }
    if (select) {
      _selectedIndex = _tabs.length - 1;
    }
    notifyListeners();
    return tab;
  }

  /// Applies one Core browser event to an attached surface.
  void _handleEvent(String sessionId, BrowserSessionEvent event) {
    final tab = _tabById(sessionId);
    if (tab == null) {
      return;
    }
    if (event.eventType == 'surfaceReady') {
      tab.markSurfaceStreamReady();
      return;
    }
    if (event.eventType == 'surfaceFrame' && event.frameData.isNotEmpty) {
      final metadata = jsonDecode(event.resultJson) as Map<String, Object?>;
      tab.updateSurfaceFrame(
        WorkspaceBrowserSurfaceFrame(
          data: event.frameData,
          codec: event.frameCodec ?? '',
          width: event.frameWidth ?? 0,
          height: event.frameHeight ?? 0,
          sequence: metadata['frameId'] as int,
          viewers: (metadata['viewers'] as List<Object?>).cast<String>(),
        ),
      );
      return;
    }
    final info = event.session;
    if (info != null) {
      _applySessionInfo(tab, info);
    }
    if (event.eventType == 'downloads') {
      stores.downloads.applySnapshot(event.resultJson);
    }
    if (event.eventType == 'surface' && event.resultJson.isNotEmpty) {
      _applySurfaceDescriptor(tab, event.resultJson);
    }
    if (event.eventType == 'popupCreated') {
      final decoded = jsonDecode(event.resultJson);
      if (decoded is! Map<String, Object?>) {
        throw StateError('Browser popup session is not a JSON object');
      }
      unawaited(
        _attachSession(
          RuntimeBrowserSessionInfo.fromJson(decoded),
          select: true,
        ),
      );
    }
    if (event.eventType == 'closed') {
      _removeSession(sessionId);
      return;
    }
    if (event.error != null) {
      tab.update(errorText: event.error, isLoading: false);
    }
    notifyListeners();
  }

  /// Refreshes authoritative download state when a browser session attaches.
  Future<void> refreshDownloads(String sessionId) async {
    final result = await _sessions.downloads(sessionId);
    stores.downloads.applySnapshot(result.resultJson);
  }

  /// Routes download mutations to the runtime owner and applies its response.
  Future<void> _controlDownload(String operation, String url) async {
    final result = await _sessions.downloads(
      _requireCurrentTab().id,
      operation: operation,
      url: url,
    );
    stores.downloads.applySnapshot(result.resultJson);
  }

  /// Copies typed Core session metadata into one view tab.
  void _applySessionInfo(
    WorkspaceBrowserTabState tab,
    RuntimeBrowserSessionInfo info,
  ) {
    tab.update(
      url: info.currentUrl,
      addressText: info.currentUrl,
      title: info.title.isEmpty ? info.currentUrl : info.title,
      isLoading: info.isLoading,
      canGoBack: info.canGoBack,
      canGoForward: info.canGoForward,
      progress: info.progress,
    );
  }

  /// Removes one surface attachment and its Core stream subscription.
  void _removeSession(String sessionId) {
    final index = _tabs.indexWhere((tab) => tab.id == sessionId);
    if (index < 0) {
      return;
    }
    WorkspaceBrowserPrivateSessions.unmark(sessionId);
    final tab = _tabs.removeAt(index);
    sessionCount.value = _tabs.length;
    unawaited(_subscriptions.remove(sessionId)?.cancel());
    _closedSurfaceInteractionDropLogged.remove(sessionId);
    tab.dispose();
    if (_tabs.isEmpty) {
      _selectedIndex = 0;
      _delegate?.onCloseRequested();
    } else if (_selectedIndex >= _tabs.length) {
      _selectedIndex = _tabs.length - 1;
    }
    notifyListeners();
  }

  /// Changes the zoom factor of the owner WebView.
  Future<void> _setZoomFactor(double value) async {
    final tab = _requireCurrentTab();
    final next = value.clamp(_minZoomFactor, _maxZoomFactor).toDouble();
    if ((tab.zoomFactor - next).abs() < 0.0001) {
      return;
    }
    // Do this before the asynchronous Core command so rapid +/- presses use
    // the previous requested factor rather than a stale completed factor.
    tab.update(zoomFactor: next);
    final result = await _sessions.setZoomFactor(tab.id, next);
    if (!result.success) {
      tab.update(errorText: result.error ?? 'Browser zoom command failed');
    }
  }

  /// Applies one serialized compositor descriptor to a workspace tab.
  void _applySurfaceDescriptor(
    WorkspaceBrowserTabState tab,
    String descriptorJson,
  ) {
    final decoded = jsonDecode(descriptorJson);
    if (decoded is! Map<String, Object?>) {
      throw StateError('Browser surface descriptor is not a JSON object');
    }
    final descriptor = WorkspaceBrowserSurfaceDescriptor.fromJson(decoded);
    ClientLogger.v(
      'descriptor session=${tab.id} transport=${descriptor.transport} platform=${descriptor.platform} streamId=${descriptor.streamId}',
      tag: _logTag,
      verboseLevel: VerboseLevel.level5,
    );
    tab.updateSurfaceDescriptor(descriptor);
  }

  /// Builds the compositor transport requested by the current viewer.
  Map<String, Object?> _surfaceDisplayIntent() {
    final platform = defaultTargetPlatform;
    final transport = _encodedStreamTransport;
    ClientLogger.v(
      'displayIntent platform=${platform.name} transport=$transport',
      tag: _logTag,
      verboseLevel: VerboseLevel.level5,
    );
    return <String, Object?>{
      'transport': transport,
      'acceptedCodecs': const <String>['image/jpeg'],
    };
  }

  /// Returns the attached tab with the requested session identifier.
  WorkspaceBrowserTabState? tabById(String sessionId) {
    for (final tab in _tabs) {
      if (tab.id == sessionId) {
        return tab;
      }
    }
    return null;
  }

  WorkspaceBrowserTabState? _tabById(String sessionId) => tabById(sessionId);

  /// Returns the current tab or reports a missing attachment.
  WorkspaceBrowserTabState _requireCurrentTab() {
    final tab = currentTab;
    if (tab == null) {
      throw StateError('No browser session is attached');
    }
    return tab;
  }
}
