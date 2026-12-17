// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/host/AppToastController.dart';
import '../../../l10n/generated/app_localizations.dart';
import '../../main/navigation/AppNavigationModels.dart';
import '../../main/screens/OperitScreens.dart';
import '../../main/screens/ScreenRouteRegistry.dart';
import '../chat/PendingChatDraftHandler.dart';
import '../chat/components/workspace/browser/WorkspaceBrowserContent.dart';
import '../chat/components/workspace/browser/WorkspaceBrowserUrlUtils.dart';
import '../chat/components/workspace/browser/WorkspaceBrowserViewStore.dart';
import '../chat/components/workspace/browser/chrome/WorkspaceBrowserUrlBar.dart';
import 'BrowserMinimizeState.dart';
import 'BrowserNavigation.dart';

/// The standalone browser screen. It hosts the same browser the chat
/// workspace uses, with the local device as owner, plus a tab strip, a
/// find bar, and minimize. The browser sessions live in the shared
/// in-memory registry, so the same tabs are visible here and in the
/// workspace, and they survive navigation while this route stays alive.
class BrowserScreen extends StatefulWidget {
  const BrowserScreen({super.key});

  @override
  State<BrowserScreen> createState() => _BrowserScreenState();
}

class _BrowserScreenState extends State<BrowserScreen> {
  static const String _blankTabUrl = 'about:blank';
  static const Duration _findDebounce = Duration(milliseconds: 400);

  WorkspaceBrowserViewStore get _store =>
      WorkspaceBrowserViewStore.forOwner(null);

  final TextEditingController _findController = TextEditingController();
  final FocusNode _findFocusNode = FocusNode();
  Timer? _findDebounceTimer;
  bool _findVisible = false;

  @override
  void initState() {
    super.initState();
    PendingBrowserUrlHandler.revision.addListener(_consumePendingBrowserUrl);
    unawaited(_ensureInitialTab());
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        _consumePendingBrowserUrl();
      }
    });
  }

  @override
  void dispose() {
    PendingBrowserUrlHandler.revision.removeListener(_consumePendingBrowserUrl);
    _findDebounceTimer?.cancel();
    _findController.dispose();
    _findFocusNode.dispose();
    super.dispose();
  }

  /// Opens a blank home tab when the browser has none. A chat link that
  /// arrived before the screen mounted is handled by the pending URL
  /// consumer instead, so no duplicate blank tab is created.
  Future<void> _ensureInitialTab() async {
    final store = _store;
    await store.ensureLoaded();
    if (!mounted) {
      return;
    }
    if (PendingBrowserUrlHandler.hasPendingUrl) {
      return;
    }
    if (store.tabs.isEmpty) {
      await store.openTab();
    }
  }

  void _consumePendingBrowserUrl() {
    final url = PendingBrowserUrlHandler.takePendingUrl();
    if (url == null || url.trim().isEmpty) {
      return;
    }
    unawaited(_openPendingUrl(url));
  }

  /// Opens [url] in a new tab, reusing a blank home tab when one is open
  /// and selecting the tab when the URL is already open.
  Future<void> _openPendingUrl(String url) async {
    final store = _store;
    await store.ensureLoaded();
    if (!mounted) {
      return;
    }
    final target = normalizeWorkspaceBrowserUrl(url);
    final existing = store.tabs
        .where((tab) => tab.url == target)
        .toList(growable: false);
    if (existing.isNotEmpty) {
      store.selectSession(existing.first.id);
      return;
    }
    final blank = store.tabs
        .where((tab) => tab.url == _blankTabUrl)
        .toList(growable: false);
    if (blank.isNotEmpty) {
      store.selectSession(blank.first.id);
      store.navigateCurrent(url);
      return;
    }
    await store.openTab(url: url);
  }

  Future<void> _newTab() async {
    await _store.openTab();
  }

  Future<void> _selectTab(WorkspaceBrowserTabState tab) async {
    if (_store.findMatchCount > 0) {
      await _store.clearFind();
    }
    _store.selectSession(tab.id);
  }

  void _closeTab(WorkspaceBrowserTabState tab) {
    _store.closeSession(tab.id);
  }

  void _minimize() {
    BrowserMinimizeState.minimize();
    _goToChat();
  }

  /// Returns to AI Chat. The browser route is keep-alive, so its tabs
  /// survive and the minimized bar can restore them.
  void _goToChat() {
    final chatEntry = ScreenRouteRegistry.toEntry(
      screen: const AiChatScreenRoute(),
    );
    AppRouterGateway.resetTo(
      routeId: chatEntry.routeId,
      args: chatEntry.args,
      source: chatEntry.source,
    );
  }

  /// The last tab closed, so there is nothing left to minimize to.
  void _onBrowserClosed() {
    BrowserMinimizeState.restore();
    _goToChat();
  }

  void _showFindBar() {
    setState(() {
      _findVisible = true;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        _findFocusNode.requestFocus();
      }
    });
  }

  void _closeFindBar() {
    _findDebounceTimer?.cancel();
    setState(() {
      _findVisible = false;
    });
    unawaited(_store.clearFind());
  }

  void _onFindTextChanged() {
    _findDebounceTimer?.cancel();
    _findDebounceTimer = Timer(_findDebounce, () {
      if (mounted) {
        unawaited(_runFind());
      }
    });
  }

  Future<void> _runFind() async {
    final query = _findController.text;
    if (query.trim().isEmpty) {
      await _store.clearFind();
      return;
    }
    if (query == _store.findQuery) {
      return;
    }
    await _store.findInPage(query);
  }

  Future<void> _findNext() async {
    await _store.findNext();
  }

  Future<void> _findPrevious() async {
    await _store.findPrevious();
  }

  /// Prefills the active chat with the current page and jumps to chat.
  /// Page text is included when the page exposes it, capped at 4000
  /// characters; a page without script support still sends its title
  /// and URL.
  Future<void> _sendCurrentPageToChat() async {
    final tab = _store.currentTab;
    if (tab == null) {
      return;
    }
    final title = tab.title.trim();
    final url = tab.url.trim();
    String excerpt = '';
    try {
      final value = await _store.evaluateValue(
        r'''(function(){var text=(document.body?document.body.innerText:'')||'';return JSON.stringify(text.slice(0,4000));})()''',
      );
      if (value is String) {
        final decoded = jsonDecode(value);
        if (decoded is String) {
          excerpt = decoded.trim();
        }
      }
    } catch (_) {
      excerpt = '';
    }
    final buffer = StringBuffer();
    if (title.isNotEmpty) {
      buffer.writeln(title);
    }
    buffer.writeln(url);
    if (excerpt.isNotEmpty) {
      buffer.writeln();
      buffer.writeln(excerpt);
    }
    PendingChatDraftHandler.setPendingDraft(buffer.toString().trim());
    _goToChat();
  }

  void _openBrowserTab({
    String? url,
    String? localFilePath,
    String? workspaceHtmlPath,
  }) {
    final store = _store;
    if (localFilePath != null && localFilePath.trim().isNotEmpty) {
      unawaited(store.openLocalFileTab(localFilePath));
      return;
    }
    if (workspaceHtmlPath != null && workspaceHtmlPath.trim().isNotEmpty) {
      unawaited(store.openWorkspaceHtmlTab(workspaceHtmlPath, initialUrl: url));
      return;
    }
    unawaited(store.openTab(url: url));
  }

  /// The standalone browser has no chat workspace, so workspace file paths
  /// resolve under the browser's own documents folder.
  Future<Directory> _browserFilesDir() async {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory('${docs.path}/BrowserDownloads');
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }
    return dir;
  }

  Future<String> _resolveStandalonePath(String path) async {
    if (File(path).isAbsolute) {
      return path;
    }
    final base = await _browserFilesDir();
    return '${base.path}/$path';
  }

  Future<String> _readStandaloneTextFile(String path) async {
    final resolved = await _resolveStandalonePath(path);
    return File(resolved).readAsString();
  }

  Future<Uint8List> _readStandaloneFileBytes(String path) async {
    final resolved = await _resolveStandalonePath(path);
    return File(resolved).readAsBytes();
  }

  Future<void> _writeStandaloneFileBytes(String path, Uint8List bytes) async {
    final resolved = await _resolveStandalonePath(path);
    final file = File(resolved);
    await file.parent.create(recursive: true);
    await file.writeAsBytes(bytes);
  }

  Future<void> _openStandaloneFile(String path) async {
    final resolved = await _resolveStandalonePath(path);
    final launched = await launchUrl(
      Uri.file(resolved),
      mode: LaunchMode.externalApplication,
    );
    if (!launched && mounted) {
      AppToastController.instance.show('Could not open $resolved');
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    // Phone widths use the bottom toolbar tab count and tab list, like a
    // real mobile browser, so the address bar is never squeezed by a tab
    // strip. Wide layouts keep the strip.
    final showTabStrip = MediaQuery.sizeOf(context).width >= 720;
    return ColoredBox(
      color: Theme.of(context).colorScheme.surface,
      child: Column(
        children: <Widget>[
          if (showTabStrip) _buildTabStrip(l10n),
          if (_findVisible) _buildFindBar(l10n),
          Expanded(
            child: WorkspaceBrowserContent(
              owner: null,
              skipInitialTab: true,
              onReadWorkspaceTextFile: _readStandaloneTextFile,
              onReadWorkspaceFileBytes: _readStandaloneFileBytes,
              onWriteWorkspaceFileBytes: _writeStandaloneFileBytes,
              onOpenWorkspaceFile: _openStandaloneFile,
              onOpenBrowserTab: _openBrowserTab,
              onCloseRequested: _onBrowserClosed,
              onFindInPage: _showFindBar,
              onSendPageToChat: _sendCurrentPageToChat,
              onSendTextToChat: (text) {
                PendingChatDraftHandler.setPendingDraft(text);
                _goToChat();
              },
              onMinimize: _minimize,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTabStrip(AppLocalizations l10n) {
    return AnimatedBuilder(
      animation: _store,
      builder: (context, child) {
        final tabs = _store.tabs;
        final selectedIndex = _store.selectedIndex;
        final colorScheme = Theme.of(context).colorScheme;
        return Material(
          color: colorScheme.surface,
          child: SizedBox(
            height: MediaQuery.sizeOf(context).height < 500 ? 40 : 46,
            child: Row(
              children: <Widget>[
                Expanded(
                  child: ListView.builder(
                    scrollDirection: Axis.horizontal,
                    itemCount: tabs.length,
                    itemBuilder: (context, index) {
                      final tab = tabs[index];
                      final selected = index == selectedIndex;
                      final label = tab.title.trim().isEmpty
                          ? tab.url
                          : tab.title;
                      return AnimatedBuilder(
                        animation: tab,
                        builder: (context, child) {
                          return Padding(
                            padding: const EdgeInsets.fromLTRB(4, 6, 0, 0),
                            child: InkWell(
                              onTap: () => unawaited(_selectTab(tab)),
                              borderRadius: const BorderRadius.vertical(
                                top: Radius.circular(10),
                              ),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                ),
                                decoration: BoxDecoration(
                                  color: selected
                                      ? colorScheme.surfaceContainerHigh
                                      : Colors.transparent,
                                  borderRadius: const BorderRadius.vertical(
                                    top: Radius.circular(10),
                                  ),
                                  border: Border(
                                    bottom: BorderSide(
                                      color: selected
                                          ? colorScheme.primary
                                          : Colors.transparent,
                                      width: 2,
                                    ),
                                  ),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: <Widget>[
                                    WorkspaceBrowserFavicon(tab: tab, size: 16),
                                    const SizedBox(width: 6),
                                    ConstrainedBox(
                                      constraints: const BoxConstraints(
                                        maxWidth: 160,
                                      ),
                                      child: Text(
                                        label,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: TextStyle(
                                          fontWeight: selected
                                              ? FontWeight.w600
                                              : FontWeight.normal,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 4),
                                    InkWell(
                                      onTap: () => _closeTab(tab),
                                      child: const Icon(Icons.close, size: 16),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      );
                    },
                  ),
                ),
                IconButton(
                  icon: const Icon(Icons.add),
                  tooltip: l10n.newTab,
                  onPressed: () => unawaited(_newTab()),
                ),
                IconButton(
                  icon: const Icon(Icons.visibility_off_outlined),
                  tooltip: l10n.browserNewPrivateTab,
                  onPressed: () => unawaited(_store.openPrivateTab()),
                ),
                IconButton(
                  icon: const Icon(Icons.minimize),
                  tooltip: l10n.browserMinimizeBrowser,
                  onPressed: _minimize,
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildFindBar(AppLocalizations l10n) {
    final colorScheme = Theme.of(context).colorScheme;
    return Material(
      color: colorScheme.surface,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
        child: Row(
          children: <Widget>[
            Expanded(
              child: TextField(
                controller: _findController,
                focusNode: _findFocusNode,
                decoration: InputDecoration(
                  hintText: l10n.browserFindInPage,
                  prefixIcon: const Icon(Icons.search, size: 18),
                  isDense: true,
                  filled: true,
                  fillColor: colorScheme.surfaceContainerHigh,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide(color: colorScheme.outlineVariant),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide(color: colorScheme.outlineVariant),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(24),
                    borderSide: BorderSide(
                      color: colorScheme.primary,
                      width: 1.6,
                    ),
                  ),
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 10,
                  ),
                ),
                onChanged: (_) => _onFindTextChanged(),
                onSubmitted: (_) => unawaited(_runFind()),
              ),
            ),
            AnimatedBuilder(
              animation: _store,
              builder: (context, child) {
                final count = _store.findMatchCount;
                final index = _store.findMatchIndex;
                return Text(
                  count == 0 ? '0/0' : '${index + 1}/$count',
                  style: Theme.of(context).textTheme.bodySmall,
                );
              },
            ),
            IconButton(
              icon: const Icon(Icons.keyboard_arrow_up),
              tooltip: l10n.browserPreviousMatch,
              onPressed: () => unawaited(_findPrevious()),
            ),
            IconButton(
              icon: const Icon(Icons.keyboard_arrow_down),
              tooltip: l10n.browserNextMatch,
              onPressed: () => unawaited(_findNext()),
            ),
            IconButton(
              icon: const Icon(Icons.close),
              tooltip: l10n.browserCloseFind,
              onPressed: _closeFindBar,
            ),
          ],
        ),
      ),
    );
  }
}
