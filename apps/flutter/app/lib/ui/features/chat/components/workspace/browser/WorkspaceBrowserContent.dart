// ignore_for_file: file_names

import 'dart:async';
import 'dart:math' as math;

import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';

import '../../../../../../core/host/AppToastController.dart';
import 'package:operit2/l10n/AppLocalization.dart';
import '../../../../../common/layout/ApplicationZoom.dart';
import '../../../../../common/layout/OverlayGeometry.dart';
import '../../../../../../core/host/browser/RuntimeBrowserOwner.dart';
import 'WorkspaceBrowserViewStore.dart';
import 'bookmarks/WorkspaceBrowserBookmarkSheet.dart';
import 'chrome/WorkspaceBrowserAgentBar.dart';
import 'chrome/WorkspaceBrowserBottomToolbar.dart';
import 'chrome/WorkspaceBrowserDevToolsSheet.dart';
import 'chrome/WorkspaceBrowserDiagnosticsSheet.dart';
import 'chrome/WorkspaceBrowserElementPicker.dart';
import 'chrome/WorkspaceBrowserMenuSheet.dart';
import 'chrome/WorkspaceBrowserStartPage.dart';
import 'chrome/WorkspaceBrowserSiteDataSheet.dart';
import 'chrome/WorkspaceBrowserUrlBar.dart';
import 'downloads/WorkspaceBrowserDownloadSheet.dart';
import 'downloads/WorkspaceBrowserDownloadStore.dart';
import 'history/WorkspaceBrowserHistorySheet.dart';
import 'permissions/WorkspaceBrowserPermissionSheet.dart';
import 'surface/WorkspaceBrowserSurface.dart';
import 'tabs/WorkspaceBrowserTabSheet.dart';
import 'userscripts/WorkspaceBrowserContentBlocker.dart';
import 'userscripts/WorkspaceUserscriptSheet.dart';
import '../WorkspaceArtifactOwner.dart';
import '../../../PendingChatDraftHandler.dart';

class WorkspaceBrowserContent extends StatefulWidget {
  const WorkspaceBrowserContent({
    super.key,
    this.sessionId,
    this.owner,
    this.initialUrl,
    this.initialUserAgent,
    this.initialHeaders,
    this.initialFilePath,
    this.initialWorkspaceHtmlPath,
    this.workspacePath,
    this.skipInitialTab = false,
    this.onFindInPage,
    this.onSendPageToChat,
    this.onSendTextToChat,
    this.onMinimize,
    required this.onReadWorkspaceTextFile,
    required this.onReadWorkspaceFileBytes,
    required this.onWriteWorkspaceFileBytes,
    required this.onOpenWorkspaceFile,
    required this.onOpenBrowserTab,
    required this.onCloseRequested,
  });

  final String? sessionId;
  final WorkspaceArtifactOwner? owner;
  final String? initialUrl;
  final String? initialUserAgent;
  final Map<String, String>? initialHeaders;
  final String? initialFilePath;
  final String? initialWorkspaceHtmlPath;
  final String? workspacePath;
  final bool skipInitialTab;
  final VoidCallback? onFindInPage;
  final VoidCallback? onSendPageToChat;

  /// Sends arbitrary text, for example a picked element, to chat. The
  /// standalone browser prefills the composer and jumps to chat. The
  /// workspace host leaves this null and the text lands in the draft.
  final ValueChanged<String>? onSendTextToChat;
  final VoidCallback? onMinimize;
  final Future<String> Function(String path) onReadWorkspaceTextFile;
  final Future<Uint8List> Function(String path) onReadWorkspaceFileBytes;
  final Future<void> Function(String path, Uint8List bytes)
  onWriteWorkspaceFileBytes;
  final Future<void> Function(String path) onOpenWorkspaceFile;
  final void Function({
    String? url,
    String? localFilePath,
    String? workspaceHtmlPath,
  })
  onOpenBrowserTab;
  final VoidCallback onCloseRequested;

  @override
  State<WorkspaceBrowserContent> createState() =>
      _WorkspaceBrowserContentState();
}

class _WorkspaceBrowserContentState extends State<WorkspaceBrowserContent> {
  /// Resolves the browser client and surface using the artifact's fixed owner.
  WorkspaceBrowserViewStore get _sessionStore =>
      WorkspaceBrowserViewStore.forOwner(widget.owner);
  final FocusNode _browserFocusNode = FocusNode();
  final GlobalKey _menuButtonKey = GlobalKey();
  final GlobalKey _zoomButtonKey = GlobalKey();
  OverlayEntry? _menuPopupEntry;
  OverlayEntry? _zoomPopupEntry;
  OverlayEntry? _panelPopupEntry;
  bool _initialized = false;
  int _handledContextMenuSequence = 0;
  bool _isFullscreen = false;
  bool _isPickingElement = false;
  Timer? _elementPickerTimer;

  WorkspaceBrowserTabState? get _activeTab {
    final explicitId = widget.sessionId;
    if (explicitId != null && explicitId.isNotEmpty) {
      return _sessionStore.tabById(explicitId);
    }
    return _sessionStore.currentTab;
  }

  void _syncActiveSession() {
    final explicitId = widget.sessionId;
    if (explicitId != null && explicitId.isNotEmpty) {
      if (_sessionStore.currentTab?.id != explicitId) {
        try {
          _sessionStore.selectSession(explicitId);
        } catch (_) {}
      }
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _attachBrowserUi();
    _syncActiveSession();
    if (_initialized) {
      return;
    }
    _initialized = true;
    // A standalone host owns tab creation itself, so it can open a chat
    // link in a new tab instead of racing the content's initial tab.
    if (!widget.skipInitialTab &&
        (widget.sessionId == null || widget.sessionId!.isEmpty)) {
      unawaited(_initialize());
    }
  }

  @override
  void didUpdateWidget(covariant WorkspaceBrowserContent oldWidget) {
    super.didUpdateWidget(oldWidget);
    _attachBrowserUi();
    if (oldWidget.sessionId != widget.sessionId) {
      _syncActiveSession();
    }
  }

  @override
  void dispose() {
    _elementPickerTimer?.cancel();
    if (_isFullscreen) {
      unawaited(SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge));
    }
    _dismissMenuPopup();
    _dismissZoomPopup();
    _dismissPanelPopup();
    _browserFocusNode.dispose();
    _sessionStore.detachUi();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _sessionStore,
      builder: (context, child) {
        final tab = _activeTab;
        if (tab == null) {
          return const Center(child: CircularProgressIndicator());
        }
        return AnimatedBuilder(
          animation: Listenable.merge(<Listenable>[
            tab,
            _sessionStore.stores.downloads,
          ]),
          builder: (context, child) {
            final isBookmarked = _sessionStore.stores.bookmarks.contains(
              tab.url,
            );
            return ApplicationZoomExclusion(
              child: Focus(
                focusNode: _browserFocusNode,
                autofocus: true,
                child: CallbackShortcuts(
                  bindings: <ShortcutActivator, VoidCallback>{
                    const SingleActivator(
                      LogicalKeyboardKey.minus,
                      control: true,
                    ): _sessionStore.zoomOut,
                    const SingleActivator(
                      LogicalKeyboardKey.numpadSubtract,
                      control: true,
                    ): _sessionStore.zoomOut,
                    const SingleActivator(
                      LogicalKeyboardKey.equal,
                      control: true,
                    ): _sessionStore.zoomIn,
                    const SingleActivator(
                      LogicalKeyboardKey.equal,
                      control: true,
                      shift: true,
                    ): _sessionStore.zoomIn,
                    const SingleActivator(
                      LogicalKeyboardKey.numpadAdd,
                      control: true,
                    ): _sessionStore.zoomIn,
                    const SingleActivator(
                      LogicalKeyboardKey.digit0,
                      control: true,
                    ): _sessionStore.resetZoom,
                    const SingleActivator(
                      LogicalKeyboardKey.numpad0,
                      control: true,
                    ): _sessionStore.resetZoom,
                  },
                  child: Column(
                    children: <Widget>[
                      if (!_isFullscreen)
                        WorkspaceBrowserUrlBar(
                          tab: tab,
                          isBookmarked: isBookmarked,
                          onSubmitted: (url) {
                            _syncActiveSession();
                            _sessionStore.navigateCurrent(url);
                          },
                          onToggleBookmark: () {
                            _syncActiveSession();
                            _sessionStore.toggleBookmark();
                          },
                          onRefreshOrStop: () {
                            _syncActiveSession();
                            _sessionStore.refreshOrStop();
                          },
                          onHome: () {
                            _syncActiveSession();
                            _sessionStore.goHome();
                          },
                          onCopyUrl: () => _copyLink(tab.url),
                          suggestions: _addressSuggestions(),
                          onSuggestionSelected: (url) {
                            _syncActiveSession();
                            _sessionStore.navigateCurrent(url);
                          },
                        ),
                      if (!_isFullscreen) const WorkspaceBrowserAgentBar(),
                      if (_isPickingElement) _buildElementPickerBanner(),
                      if (_sessionStore.stores.downloads.items.isNotEmpty)
                        _buildDownloadStatus(),
                      Expanded(
                        child: Stack(
                          fit: StackFit.expand,
                          children: <Widget>[
                            _buildPageArea(tab),
                            if (_isFullscreen)
                              Positioned(
                                right: 12,
                                // Immersive mode reports no bottom
                                // padding; when the system bars are
                                // revealed the button lifts clear of
                                // the navigation bar instead of
                                // sitting under it.
                                bottom:
                                    12 + MediaQuery.paddingOf(context).bottom,
                                child: Material(
                                  color: Theme.of(context).colorScheme.surface,
                                  shape: const CircleBorder(),
                                  elevation: 6,
                                  child: IconButton(
                                    tooltip: AppLocalizations.of(
                                      context,
                                    )!.browserExitFullscreen,
                                    onPressed: _toggleFullscreen,
                                    icon: const Icon(Icons.fullscreen_exit),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                      if (!_isFullscreen)
                        WorkspaceBrowserBottomToolbar(
                          canGoBack: tab.canGoBack,
                          canGoForward: tab.canGoForward,
                          tabCount: _sessionStore.tabs.length,
                          onBack: () {
                            _syncActiveSession();
                            _sessionStore.goBack();
                          },
                          onForward: () {
                            _syncActiveSession();
                            _sessionStore.goForward();
                          },
                          onBackLongPress: _openHistorySheet,
                          onForwardLongPress: _openHistorySheet,
                          onNewTab: () => widget.onOpenBrowserTab(),
                          onOpenTabs: _openTabSheet,
                          onOpenMenu: _toggleMenuPopup,
                          menuButtonKey: _menuButtonKey,
                          onSelectElement: _startElementPicker,
                        ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }

  /// Keeps download progress and completion reachable without opening the menu.
  Widget _buildDownloadStatus() {
    final l10n = context.l10n;
    final items = _sessionStore.stores.downloads.items;
    final active = items.where(
      (item) =>
          item.state == WorkspaceBrowserDownloadState.running ||
          item.state == WorkspaceBrowserDownloadState.pending,
    );
    final item = active.isEmpty ? items.first : active.first;
    return Material(
      color: Theme.of(context).colorScheme.surfaceContainerLow,
      child: InkWell(
        onTap: _openDownloadSheet,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: <Widget>[
              const Icon(Icons.download_outlined, size: 20),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  '${item.fileName} · ${workspaceDownloadStatus(l10n, item)}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
              const SizedBox(width: 8),
              Text(
                l10n.downloads,
                style: Theme.of(context).textTheme.labelMedium,
              ),
              const Icon(Icons.chevron_right, size: 20),
            ],
          ),
        ),
      ),
    );
  }

  /// Builds the browser viewport for the active session.
  Widget _buildBrowserSurface(WorkspaceBrowserTabState tab) {
    return WorkspaceBrowserSurface(
      key: ValueKey<String>('workspace-browser-surface-${tab.id}'),
      tab: tab,
      store: _sessionStore,
    );
  }

  /// Builds the page area: the WebView, with the themed start page over
  /// a blank tab and the error page over a failed main frame load. The
  /// owner tab is also observed here so a page long-press link menu can
  /// open from the local chrome.
  Widget _buildPageArea(WorkspaceBrowserTabState tab) {
    final ownerTab = _localOwnerTab(tab);
    final page = Stack(
      fit: StackFit.expand,
      children: <Widget>[
        _buildBrowserSurface(tab),
        if (tab.isBlankPage && !tab.isLoading)
          WorkspaceBrowserStartPage(
            tab: tab,
            bookmarks: _sessionStore.stores.bookmarks.items,
            history: _sessionStore.stores.history.items,
            onOpen: (url) {
              _syncActiveSession();
              _sessionStore.navigateCurrent(url);
            },
          )
        else if (tab.errorText != null &&
            tab.errorText!.trim().isNotEmpty &&
            !tab.isLoading)
          WorkspaceBrowserErrorPage(
            tab: tab,
            onRetry: () {
              _syncActiveSession();
              _sessionStore.refreshOrStop();
            },
            onOpenExternal: _openCurrentExternally,
            onCopyLink: () => _copyLink(tab.url),
            onHome: () {
              _syncActiveSession();
              _sessionStore.goHome();
            },
          ),
      ],
    );
    if (ownerTab == null) {
      return page;
    }
    return AnimatedBuilder(
      animation: ownerTab,
      builder: (context, child) {
        _maybeShowContextMenu(ownerTab);
        return page;
      },
    );
  }

  /// The owner tab for this view when the browser runs on this device.
  /// Remote owner tabs are not reachable from the viewer chrome, so the
  /// long-press link menu is a local-owner feature.
  WorkspaceBrowserTabState? _localOwnerTab(WorkspaceBrowserTabState tab) {
    if (widget.owner != null && !widget.owner!.isLocal) {
      return null;
    }
    if (kIsWeb) {
      return null;
    }
    return RuntimeBrowserOwner.instance.tabForSession(tab.id);
  }

  void _maybeShowContextMenu(WorkspaceBrowserTabState ownerTab) {
    final request = ownerTab.contextMenuRequest;
    if (request == null || request.sequence == _handledContextMenuSequence) {
      return;
    }
    _handledContextMenuSequence = request.sequence;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      ownerTab.clearContextMenuRequest(request.sequence);
      _showLinkMenu(request);
    });
  }

  /// Address suggestions from bookmarks first, then history, deduplicated
  /// by URL. Private tabs get none, so private browsing cannot leak what
  /// was visited in normal tabs into the address bar or the reverse.
  List<WorkspaceBrowserAddressSuggestion> _addressSuggestions() {
    final tab = _activeTab;
    if (tab == null || tab.isPrivate) {
      return const <WorkspaceBrowserAddressSuggestion>[];
    }
    final seen = <String>{};
    final suggestions = <WorkspaceBrowserAddressSuggestion>[];
    for (final bookmark in _sessionStore.stores.bookmarks.items) {
      if (seen.add(bookmark.url)) {
        suggestions.add(
          WorkspaceBrowserAddressSuggestion(
            title: bookmark.title,
            url: bookmark.url,
            isBookmark: true,
          ),
        );
      }
    }
    for (final item in _sessionStore.stores.history.items) {
      if (item.url.trim() == 'about:blank') {
        continue;
      }
      if (seen.add(item.url)) {
        suggestions.add(
          WorkspaceBrowserAddressSuggestion(
            title: item.title,
            url: item.url,
            isBookmark: false,
          ),
        );
      }
    }
    return suggestions;
  }

  void _copyLink(String url) {
    if (url.trim().isEmpty) {
      return;
    }
    unawaited(Clipboard.setData(ClipboardData(text: url)));
    if (mounted) {
      AppToastController.instance.show(
        AppLocalizations.of(context)!.browserLinkCopied,
      );
    }
  }

  Future<void> _shareCurrentPage() async {
    final tab = _sessionStore.currentTab;
    if (tab == null || tab.isBlankPage) {
      return;
    }
    try {
      await SharePlus.instance.share(
        ShareParams(text: tab.url, subject: tab.title),
      );
    } catch (_) {
      if (mounted) {
        AppToastController.instance.show(
          AppLocalizations.of(context)!.browserExternalNavigationFailed,
        );
      }
    }
  }

  Future<void> _shareLink(String url, String subject) async {
    try {
      await SharePlus.instance.share(ShareParams(text: url, subject: subject));
    } catch (_) {
      if (mounted) {
        AppToastController.instance.show(
          AppLocalizations.of(context)!.browserExternalNavigationFailed,
        );
      }
    }
  }

  void _openTabSheet() {
    _dismissMenuPopup();
    _showPanelPopup(
      AnimatedBuilder(
        animation: _sessionStore,
        builder: (context, child) => WorkspaceBrowserTabSheet(
          tabs: _sessionStore.tabs,
          selectedIndex: _sessionStore.selectedIndex,
          onSelect: (tab) {
            _dismissPanelPopup();
            _sessionStore.selectSession(tab.id);
          },
          onClose: (tab) {
            _sessionStore.closeSession(tab.id);
            if (_sessionStore.tabs.isEmpty) {
              _dismissPanelPopup();
            }
          },
          onNewTab: () {
            _dismissPanelPopup();
            widget.onOpenBrowserTab();
          },
          onNewPrivateTab: () {
            _dismissPanelPopup();
            unawaited(_sessionStore.openPrivateTab());
          },
        ),
      ),
      preferredWidth: 380,
      preferredMaxHeight: 520,
    );
  }

  Future<void> _confirmCloseAllTabs() async {
    final l10n = AppLocalizations.of(context)!;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        content: Text(l10n.browserCloseAllTabsConfirm),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l10n.browserCloseAllTabs),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      _sessionStore.closeAllTabs();
    }
  }

  /// Downloads a link or image through the page itself, so the normal
  /// download listener, cookies, and download sheet handle it.
  void _downloadUrl(String url) {
    final script =
        '(function(){var a=document.createElement("a");'
        'a.href=${jsonEncode(url)};a.download="";'
        'document.body.appendChild(a);a.click();a.remove();})();';
    unawaited(_sessionStore.evaluateValue(script).catchError((_) => null));
  }

  void _showLinkMenu(WorkspaceBrowserContextMenuRequest request) {
    final l10n = AppLocalizations.of(context)!;
    final linkUrl = request.linkUrl;
    final imageUrl = request.imageUrl;
    showModalBottomSheet<void>(
      // Cap sheet width in landscape and on tablets.
      constraints: const BoxConstraints(maxWidth: 640),
      useSafeArea: true,
      context: context,
      showDragHandle: true,
      builder: (sheetContext) {
        final theme = Theme.of(sheetContext);
        Widget tile(IconData icon, String title, VoidCallback action) {
          return ListTile(
            leading: Icon(icon),
            title: Text(title),
            onTap: () {
              Navigator.of(sheetContext).pop();
              action();
            },
          );
        }

        return SafeArea(
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Padding(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      if (request.text.isNotEmpty)
                        Text(
                          request.text,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      Text(
                        linkUrl.isNotEmpty ? linkUrl : imageUrl,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
                if (request.hasLink) ...<Widget>[
                  tile(Icons.open_in_browser, l10n.browserOpenLink, () {
                    _syncActiveSession();
                    _sessionStore.navigateCurrent(linkUrl);
                  }),
                  tile(Icons.add, l10n.browserOpenInNewTab, () {
                    widget.onOpenBrowserTab(url: linkUrl);
                  }),
                  tile(
                    Icons.visibility_off_outlined,
                    l10n.browserOpenInPrivateTab,
                    () {
                      unawaited(_sessionStore.openPrivateTab(url: linkUrl));
                    },
                  ),
                  tile(Icons.link, l10n.browserCopyLink, () {
                    _copyLink(linkUrl);
                  }),
                  tile(Icons.share_outlined, l10n.browserShareLink, () {
                    unawaited(_shareLink(linkUrl, request.text));
                  }),
                  tile(Icons.download_outlined, l10n.browserDownloadLink, () {
                    _downloadUrl(linkUrl);
                  }),
                  tile(Icons.open_in_new, l10n.openExternalApplication, () {
                    unawaited(_openUrlExternally(linkUrl));
                  }),
                ],
                if (request.hasImage) ...<Widget>[
                  tile(Icons.image_outlined, l10n.browserOpenImage, () {
                    widget.onOpenBrowserTab(url: imageUrl);
                  }),
                  tile(Icons.download_outlined, l10n.browserDownloadImage, () {
                    _downloadUrl(imageUrl);
                  }),
                  tile(Icons.link, l10n.browserCopyImageAddress, () {
                    _copyLink(imageUrl);
                  }),
                ],
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _openUrlExternally(String url) async {
    try {
      await _sessionStore.openUrlInExternalApplication(url);
    } catch (_) {
      if (mounted) {
        AppToastController.instance.show(
          AppLocalizations.of(context)!.browserExternalNavigationFailed,
        );
      }
    }
  }

  /// Fullscreen hides the browser chrome and system bars, like Operit 1
  /// and Harness. The floating exit button and the menu entry restore
  /// both, and dispose restores system bars if the screen goes away.
  void _toggleFullscreen() {
    setState(() => _isFullscreen = !_isFullscreen);
    unawaited(
      SystemChrome.setEnabledSystemUIMode(
        _isFullscreen ? SystemUiMode.immersiveSticky : SystemUiMode.edgeToEdge,
      ),
    );
  }

  Widget _buildElementPickerBanner() {
    final l10n = AppLocalizations.of(context)!;
    final colorScheme = Theme.of(context).colorScheme;
    return Material(
      color: colorScheme.surfaceContainerLow,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 4, 4, 4),
        child: Row(
          children: <Widget>[
            Icon(
              Icons.bug_report_outlined,
              size: 19,
              color: colorScheme.primary,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                l10n.browserTapElementToSelect,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: colorScheme.onSurface,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
            TextButton(
              onPressed: _cancelElementPicker,
              child: Text(l10n.cancel),
            ),
          ],
        ),
      ),
    );
  }

  /// Select element to fix. Installs the in-page picker, then polls for
  /// the tapped element and offers copy and send to chat.
  Future<void> _startElementPicker() async {
    if (_isPickingElement) {
      return;
    }
    _syncActiveSession();
    try {
      await _sessionStore.evaluateValue(
        WorkspaceBrowserElementPicker.installScript,
      );
    } catch (_) {
      if (mounted) {
        AppToastController.instance.show(
          AppLocalizations.of(context)!.browserExternalNavigationFailed,
        );
      }
      return;
    }
    if (!mounted) {
      return;
    }
    setState(() => _isPickingElement = true);
    _elementPickerTimer?.cancel();
    _elementPickerTimer = Timer.periodic(
      const Duration(milliseconds: 500),
      (_) => unawaited(_pollElementPicker()),
    );
  }

  Future<void> _pollElementPicker() async {
    if (!_isPickingElement) {
      return;
    }
    Object? value;
    try {
      value = await _sessionStore.evaluateValue(
        WorkspaceBrowserElementPicker.pollScript,
      );
    } catch (_) {
      return;
    }
    final picked = WorkspaceBrowserElementPicker.decodePicked(value);
    if (picked == null || !mounted) {
      return;
    }
    _elementPickerTimer?.cancel();
    setState(() => _isPickingElement = false);
    _showPickedElement(picked);
  }

  void _cancelElementPicker() {
    _elementPickerTimer?.cancel();
    if (mounted) {
      setState(() => _isPickingElement = false);
    }
    unawaited(
      _sessionStore
          .evaluateValue(WorkspaceBrowserElementPicker.cancelScript)
          .catchError((_) => null),
    );
  }

  void _showPickedElement(Map<String, Object?> element) {
    final l10n = AppLocalizations.of(context)!;
    final text = WorkspaceBrowserElementPicker.describeForChat(element);
    showModalBottomSheet<void>(
      // Cap sheet width in landscape and on tablets.
      constraints: const BoxConstraints(maxWidth: 640),
      useSafeArea: true,
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (sheetContext) {
        final theme = Theme.of(sheetContext);
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Text(
                  l10n.browserSelectElementToFix,
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 8),
                Container(
                  constraints: const BoxConstraints(maxHeight: 260),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: theme.colorScheme.surfaceContainerHigh,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: theme.colorScheme.outlineVariant),
                  ),
                  child: SingleChildScrollView(
                    child: SelectableText(
                      text,
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontFamily: 'monospace',
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: <Widget>[
                    FilledButton.icon(
                      onPressed: () {
                        Navigator.of(sheetContext).pop();
                        if (widget.onSendTextToChat != null) {
                          widget.onSendTextToChat!(text);
                        } else {
                          PendingChatDraftHandler.setPendingDraft(text);
                          AppToastController.instance.show(
                            l10n.browserElementSentToChat,
                          );
                        }
                      },
                      icon: const Icon(Icons.chat_bubble_outline, size: 18),
                      label: Text(l10n.browserSendElementToChat),
                    ),
                    OutlinedButton.icon(
                      onPressed: () {
                        unawaited(Clipboard.setData(ClipboardData(text: text)));
                        Navigator.of(sheetContext).pop();
                        AppToastController.instance.show(
                          l10n.browserElementCopied,
                        );
                      },
                      icon: const Icon(Icons.copy_outlined, size: 18),
                      label: Text(l10n.browserCopyElement),
                    ),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  /// One tap from the overflow menu: build head, provider, active tab,
  /// and theme colors, shareable as a file. This is how a screenshot
  /// or export proves the built-in browser is the active screen and
  /// which build is installed, instead of guessing from the chrome.
  void _openDiagnostics(WorkspaceBrowserTabState tab) {
    final scheme = Theme.of(context).colorScheme;
    String hex(Color color) =>
        '#${color.toARGB32().toRadixString(16).padLeft(8, '0')}';
    showModalBottomSheet<void>(
      // Cap sheet width in landscape and on tablets.
      constraints: const BoxConstraints(maxWidth: 640),
      useSafeArea: true,
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (sheetContext) => SafeArea(
        child: WorkspaceBrowserDiagnosticsSheet(
          extraLines: <String>[
            'active tab title: ${tab.title}',
            'active tab url: ${tab.url}',
            'active tab private: ${tab.isPrivate}',
            'tab count: ${_sessionStore.tabs.length}',
            'theme surface: ${hex(scheme.surface)}',
            'theme primary: ${hex(scheme.primary)}',
            'theme onSurface: ${hex(scheme.onSurface)}',
            'fullscreen: $_isFullscreen',
          ],
        ),
      ),
    );
  }

  void _openDevTools(WorkspaceBrowserTabState tab) {
    _syncActiveSession();
    showModalBottomSheet<void>(
      // Cap sheet width in landscape and on tablets.
      constraints: const BoxConstraints(maxWidth: 640),
      useSafeArea: true,
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (sheetContext) => WorkspaceBrowserDevToolsSheet(
        evaluateValue: _sessionStore.evaluateValue,
        pageUrl: tab.url,
        pageTitle: tab.title,
      ),
    );
  }

  void _attachBrowserUi() {
    _sessionStore.attachUi(
      delegate: WorkspaceBrowserViewDelegate(
        onCloseRequested: widget.onCloseRequested,
      ),
      onWriteWorkspaceFileBytes: widget.onWriteWorkspaceFileBytes,
    );
  }

  Future<void> _initialize() {
    return _sessionStore.openInitialTab(
      initialUrl: widget.initialUrl,
      initialUserAgent: widget.initialUserAgent,
      initialHeaders: widget.initialHeaders,
      initialFilePath: widget.initialFilePath,
      initialWorkspaceHtmlPath: widget.initialWorkspaceHtmlPath,
    );
  }

  void _toggleMenuPopup() {
    if (_menuPopupEntry != null) {
      _dismissMenuPopup();
      return;
    }
    _dismissZoomPopup();
    final renderBox =
        _menuButtonKey.currentContext?.findRenderObject() as RenderBox?;
    if (renderBox == null || !renderBox.attached) {
      return;
    }
    final overlay = Overlay.of(context);
    final mediaQuery = MediaQuery.of(context);
    final screenSize = mediaQuery.size;
    final targetRect = overlayTargetRectOf(context, renderBox);
    final horizontalPadding = 12.0 + mediaQuery.padding.left;
    final rightPadding = 12.0 + mediaQuery.padding.right;
    final availableWidth = screenSize.width - horizontalPadding - rightPadding;
    final popupWidth = availableWidth < 264.0 ? availableWidth : 264.0;
    final maxLeft = screenSize.width - rightPadding - popupWidth;
    final left = (targetRect.right - popupWidth)
        .clamp(horizontalPadding, maxLeft)
        .toDouble();
    // The menu button sits in the bottom toolbar, so the menu opens
    // upward from it and can use most of the screen height.
    final bottom = screenSize.height - targetRect.top + 8;
    final maxHeight = (targetRect.top - mediaQuery.padding.top - 20)
        .clamp(160.0, 560.0)
        .toDouble();

    _menuPopupEntry = OverlayEntry(
      builder: (context) {
        return Stack(
          children: <Widget>[
            Positioned.fill(
              child: GestureDetector(
                behavior: HitTestBehavior.translucent,
                onTap: _dismissMenuPopup,
                child: const SizedBox.expand(),
              ),
            ),
            Positioned(
              left: left,
              bottom: bottom,
              width: popupWidth,
              child: AnimatedBuilder(
                animation: Listenable.merge(<Listenable>[
                  _sessionStore,
                  _sessionStore.stores.downloads,
                ]),
                builder: (context, child) {
                  final tab = _sessionStore.currentTab;
                  if (tab == null) {
                    return const SizedBox.shrink();
                  }
                  return AnimatedBuilder(
                    animation: tab,
                    builder: (context, child) => Material(
                      color: Theme.of(context).colorScheme.surfaceContainer,
                      elevation: 12,
                      borderRadius: BorderRadius.circular(16),
                      clipBehavior: Clip.antiAlias,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                        side: BorderSide(
                          color: Theme.of(context).colorScheme.outlineVariant,
                        ),
                      ),
                      child: ConstrainedBox(
                        constraints: BoxConstraints(maxHeight: maxHeight),
                        child: WorkspaceBrowserMenuSheet(
                          onOpenExternal: _openCurrentExternally,
                          onFindInPage: widget.onFindInPage == null
                              ? null
                              : () {
                                  _dismissMenuPopup();
                                  widget.onFindInPage!();
                                },
                          onSendPageToChat: widget.onSendPageToChat == null
                              ? null
                              : () {
                                  _dismissMenuPopup();
                                  widget.onSendPageToChat!();
                                },
                          onNewTab: () {
                            _dismissMenuPopup();
                            widget.onOpenBrowserTab();
                          },
                          onNewPrivateTab: () {
                            _dismissMenuPopup();
                            unawaited(_sessionStore.openPrivateTab());
                          },
                          onHome: () {
                            _dismissMenuPopup();
                            _syncActiveSession();
                            _sessionStore.goHome();
                          },
                          onShare: tab.isBlankPage
                              ? null
                              : () {
                                  _dismissMenuPopup();
                                  unawaited(_shareCurrentPage());
                                },
                          onCopyLink: tab.isBlankPage
                              ? null
                              : () {
                                  _dismissMenuPopup();
                                  _copyLink(tab.url);
                                },
                          onMinimize: widget.onMinimize == null
                              ? null
                              : () {
                                  _dismissMenuPopup();
                                  widget.onMinimize!();
                                },
                          onCloseCurrentTab: () {
                            _dismissMenuPopup();
                            _sessionStore.closeSession(tab.id);
                          },
                          onCloseAllTabs: () {
                            _dismissMenuPopup();
                            unawaited(_confirmCloseAllTabs());
                          },
                          contentBlockingEnabled: isContentBlockerEnabled(
                            _sessionStore.stores.userscripts,
                          ),
                          onContentBlockingChanged: (enabled) {
                            _dismissMenuPopup();
                            setContentBlockerEnabled(
                              _sessionStore.stores.userscripts,
                              enabled,
                            );
                            if (mounted) setState(() {});
                          },
                          onHistory: () {
                            _dismissMenuPopup();
                            _openHistorySheet();
                          },
                          onBookmarks: () {
                            _dismissMenuPopup();
                            _openBookmarkSheet();
                          },
                          onDownloads: () {
                            _dismissMenuPopup();
                            _openDownloadSheet();
                          },
                          onUserscripts: () {
                            _dismissMenuPopup();
                            _openUserscriptSheet();
                          },
                          onPermissions: () {
                            _dismissMenuPopup();
                            _openPermissionSheet();
                          },
                          onClearStorage: () {
                            _dismissMenuPopup();
                            _openSiteDataSheet();
                          },
                          zoomLabel: '${tab.zoomPercent}%',
                          onZoomOut: _sessionStore.zoomOut,
                          zoomButtonKey: _zoomButtonKey,
                          onZoomMenuRequested: _toggleZoomPopup,
                          onZoomIn: _sessionStore.zoomIn,
                          desktopMode: tab.desktopMode,
                          onDesktopModeChanged: (enabled) {
                            _dismissMenuPopup();
                            unawaited(_sessionStore.setDesktopMode(enabled));
                          },
                          onLoadMenuCommands: () {
                            return _sessionStore.loadMenuCommands();
                          },
                          onRunMenuCommand: (index) {
                            _dismissMenuPopup();
                            unawaited(_sessionStore.runMenuCommand(index));
                          },
                          activeDownloadCount:
                              _sessionStore.activeDownloadCount,
                          onSelectElement: () {
                            _dismissMenuPopup();
                            _startElementPicker();
                          },
                          onDevTools: () {
                            _dismissMenuPopup();
                            _openDevTools(tab);
                          },
                          onFullscreen: () {
                            _dismissMenuPopup();
                            _toggleFullscreen();
                          },
                          isFullscreen: _isFullscreen,
                          onCloseBrowser: () {
                            _dismissMenuPopup();
                            _sessionStore.closeAllTabs();
                            widget.onCloseRequested();
                          },
                          onDiagnostics: () {
                            _dismissMenuPopup();
                            _openDiagnostics(tab);
                          },
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        );
      },
    );
    overlay.insert(_menuPopupEntry!);
  }

  void _dismissMenuPopup() {
    _dismissZoomPopup();
    _menuPopupEntry?.remove();
    _menuPopupEntry = null;
  }

  /// Reports a failed owner-side application handoff on the viewing workspace.
  Future<void> _openCurrentExternally() async {
    _dismissMenuPopup();
    try {
      await _sessionStore.openCurrentInExternalApplication();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.browserExternalNavigationFailed)),
      );
    }
  }

  static const List<double> _zoomFactors = <double>[
    0.25,
    0.4,
    0.5,
    0.67,
    0.8,
    1.0,
    1.25,
    1.5,
    1.75,
    2.0,
  ];

  /// Shows the zoom choices above the browser menu entry.
  void _toggleZoomPopup() {
    if (_zoomPopupEntry != null) {
      _dismissZoomPopup();
      return;
    }
    final anchor = _zoomButtonKey.currentContext?.findRenderObject();
    final overlay = Overlay.of(context);
    final overlayRenderObject = overlay.context.findRenderObject();
    if (anchor is! RenderBox ||
        !anchor.attached ||
        overlayRenderObject is! RenderBox) {
      return;
    }
    final anchorOffset = anchor.localToGlobal(
      Offset.zero,
      ancestor: overlayRenderObject,
    );
    final overlaySize = overlayRenderObject.size;
    const popupWidth = 112.0;
    const itemHeight = 36.0;
    final popupHeight = itemHeight * _zoomFactors.length;
    final left = (anchorOffset.dx + (anchor.size.width - popupWidth) / 2)
        .clamp(8.0, overlaySize.width - popupWidth - 8.0)
        .toDouble();
    final below = anchorOffset.dy + anchor.size.height + 4;
    final above = anchorOffset.dy - popupHeight - 4;
    final bottomLimit =
        overlaySize.height - 8 - MediaQuery.paddingOf(context).bottom;
    final top = below + popupHeight <= bottomLimit
        ? below
        : above.clamp(8.0, bottomLimit - popupHeight).toDouble();
    final tab = _sessionStore.currentTab;
    if (tab == null) {
      return;
    }
    _zoomPopupEntry = OverlayEntry(
      builder: (context) {
        return Stack(
          children: <Widget>[
            Positioned.fill(
              child: GestureDetector(
                behavior: HitTestBehavior.translucent,
                onTap: _dismissZoomPopup,
                child: const SizedBox.expand(),
              ),
            ),
            Positioned(
              left: left,
              top: top,
              width: popupWidth,
              height: popupHeight,
              child: Material(
                color: Theme.of(context).colorScheme.surfaceContainer,
                elevation: 8,
                borderRadius: BorderRadius.circular(8),
                clipBehavior: Clip.antiAlias,
                child: AnimatedBuilder(
                  animation: tab,
                  builder: (context, child) {
                    return ListView.builder(
                      padding: EdgeInsets.zero,
                      itemExtent: itemHeight,
                      itemCount: _zoomFactors.length,
                      itemBuilder: (context, index) {
                        final factor = _zoomFactors[index];
                        final selected =
                            (tab.zoomFactor - factor).abs() < 0.005;
                        return InkWell(
                          onTap: () {
                            _dismissZoomPopup();
                            _sessionStore.setZoomFactor(factor);
                          },
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 14),
                            color: selected
                                ? Theme.of(context).colorScheme.primaryContainer
                                      .withValues(alpha: 0.32)
                                : null,
                            alignment: Alignment.centerLeft,
                            child: Text(
                              '${(factor * 100).round()}%',
                              style: Theme.of(context).textTheme.bodyMedium,
                            ),
                          ),
                        );
                      },
                    );
                  },
                ),
              ),
            ),
          ],
        );
      },
    );
    overlay.insert(_zoomPopupEntry!);
  }

  void _dismissZoomPopup() {
    _zoomPopupEntry?.remove();
    _zoomPopupEntry = null;
  }

  /// Positions a browser panel relative to its menu anchor inside the Overlay.
  void _showPanelPopup(
    Widget child, {
    double preferredWidth = 320,
    double preferredMaxHeight = 360,
  }) {
    _dismissPanelPopup();
    final overlay = Overlay.of(context);
    final mediaQuery = MediaQuery.of(context);
    final screenSize = mediaQuery.size;
    final horizontalPadding = 12.0 + mediaQuery.padding.left;
    final rightPadding = 12.0 + mediaQuery.padding.right;
    final renderBox =
        _menuButtonKey.currentContext?.findRenderObject() as RenderBox?;
    if (renderBox == null || !renderBox.attached || !renderBox.hasSize) {
      throw StateError('Browser panel anchor is not laid out.');
    }
    final targetRect = overlayTargetRectOf(context, renderBox);
    // Panels open upward from the bottom toolbar, like the menu.
    final bottom = screenSize.height - targetRect.top + 8;
    final availableWidth = screenSize.width - horizontalPadding - rightPadding;
    final popupWidth = availableWidth < preferredWidth
        ? availableWidth
        : preferredWidth;
    final left = screenSize.width - rightPadding - popupWidth;
    final maxHeight = math.min(
      preferredMaxHeight,
      math.max(160.0, targetRect.top - mediaQuery.padding.top - 20),
    );
    _panelPopupEntry = OverlayEntry(
      builder: (context) {
        return Stack(
          children: <Widget>[
            Positioned.fill(
              child: GestureDetector(
                behavior: HitTestBehavior.translucent,
                onTap: _dismissPanelPopup,
                child: const SizedBox.expand(),
              ),
            ),
            Positioned(
              left: left,
              bottom: bottom,
              width: popupWidth,
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () {},
                child: Material(
                  color: Theme.of(context).colorScheme.surfaceContainer,
                  elevation: 12,
                  borderRadius: BorderRadius.circular(16),
                  clipBehavior: Clip.antiAlias,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(16),
                    side: BorderSide(
                      color: Theme.of(context).colorScheme.outlineVariant,
                    ),
                  ),
                  child: ConstrainedBox(
                    constraints: BoxConstraints(maxHeight: maxHeight),
                    child: child,
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
    overlay.insert(_panelPopupEntry!);
  }

  void _dismissPanelPopup() {
    _panelPopupEntry?.remove();
    _panelPopupEntry = null;
  }

  void _openSiteDataSheet() {
    _showPanelPopup(
      WorkspaceBrowserSiteDataSheet(
        evaluate: _sessionStore.evaluateValue,
        clearCookies: _sessionStore.clearCookies,
        clearCache: () async {
          await _sessionStore.clearCache();
          if (mounted) {
            AppToastController.instance.show(
              AppLocalizations.of(context)!.browserCacheCleared,
            );
          }
        },
      ),
    );
  }

  void _openPermissionSheet() {
    _showPanelPopup(
      WorkspaceBrowserPermissionSheet(store: _sessionStore.permissions),
    );
  }

  void _openHistorySheet() {
    _showPanelPopup(
      WorkspaceBrowserHistorySheet(
        store: _sessionStore.stores.history,
        onChanged: () {
          if (mounted) {
            setState(() {});
          }
        },
        onOpen: (url) {
          _dismissPanelPopup();
          _sessionStore.navigateCurrent(url);
        },
      ),
    );
  }

  void _openBookmarkSheet() {
    _showPanelPopup(
      WorkspaceBrowserBookmarkSheet(
        store: _sessionStore.stores.bookmarks,
        onChanged: () {
          if (mounted) {
            setState(() {});
          }
        },
        onOpen: (url) {
          _dismissPanelPopup();
          _sessionStore.navigateCurrent(url);
        },
      ),
    );
  }

  void _openDownloadSheet() {
    _dismissMenuPopup();
    _showPanelPopup(
      WorkspaceBrowserDownloadSheet(
        store: _sessionStore.stores.downloads,
        onOpenWorkspaceFile: (path) async {
          await _saveDownloadToWorkspace(path);
          await widget.onOpenWorkspaceFile(path);
        },
        onSaveToWorkspace: (path) async {
          await _saveDownloadToWorkspace(path);
          if (mounted) {
            AppToastController.instance.show(context.l10n.savedTo(path));
          }
        },
      ),
      preferredWidth: 440,
      preferredMaxHeight: 600,
    );
  }

  /// Exports the owner file into the workspace explicitly chosen by this view.
  Future<void> _saveDownloadToWorkspace(String path) {
    return _sessionStore.stores.downloads.saveToWorkspace(
      path,
      widget.onWriteWorkspaceFileBytes,
    );
  }

  void _openUserscriptSheet() {
    _showPanelPopup(
      WorkspaceUserscriptSheet(
        store: _sessionStore.stores.userscripts,
        onChanged: () {
          if (mounted) {
            setState(() {});
          }
        },
        onReadWorkspaceTextFile: widget.onReadWorkspaceTextFile,
        onLoadMenuCommands: () {
          return _sessionStore.loadMenuCommands();
        },
        onRunMenuCommand: (index) {
          return _sessionStore.runMenuCommand(index);
        },
      ),
      preferredWidth: 420,
    );
  }
}
