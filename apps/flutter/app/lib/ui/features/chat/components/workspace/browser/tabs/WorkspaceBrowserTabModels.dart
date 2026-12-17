// ignore_for_file: file_names

import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:webview_all/webview_all.dart';

import '../../../../../../../../data/preferences/SystemSettingsStore.dart';
import 'package:operit2/l10n/AppLocalization.dart';
import '../../WorkspaceArtifactOwner.dart';

class WorkspaceBrowserTabState extends ChangeNotifier {
  /// Creates a browser session state owned by the workspace browser host.
  WorkspaceBrowserTabState({
    required this.id,
    required this.initialUrl,
    required this.title,
    required this.capabilities,
    WebViewController? controller,
    this.localFilePath,
    this.preferredUserAgent,
    this.requestHeaders = const <String, String>{},
    this.owner,
    this.isPrivate = false,
  }) : _controller = controller,
       url = initialUrl,
       addressText = initialUrl;

  final String id;
  final WorkspaceArtifactOwner? owner;
  final WebViewController? _controller;
  final WorkspaceBrowserSessionCapabilities capabilities;
  final String? localFilePath;
  String? preferredUserAgent;
  Map<String, String> requestHeaders;

  /// Whether this tab is private: it writes no history, saves no
  /// bookmarks, and its cookies and site data are cleared on close.
  /// Cookies still share the app-wide WebView store while the tab is
  /// open, so full per-tab isolation needs host work.
  final bool isPrivate;
  WorkspaceBrowserSurfaceDescriptor? surfaceDescriptor;
  bool surfaceStreamReady = false;
  final _surfaceViewers =
      <String, ValueNotifier<WorkspaceBrowserSurfaceFrame?>>{};
  final TextEditingControllerHandle addressController =
      TextEditingControllerHandle();

  String initialUrl;
  String url;
  String addressText;
  String title;
  String? errorText;
  bool isLoading = false;
  bool canGoBack = false;
  bool canGoForward = false;
  // Browser settings desktop mode default for new tabs.
  bool desktopMode =
      SystemSettingsStore.current.value.browser.desktopModeDefault;

  /// The UA string last applied to this tab's WebView, the scope
  /// that produced it (tab, global, desktop, system), and whether
  /// matching client hints metadata was applied. Null until the
  /// owner first applies a user agent. Reported by the agent
  /// browser_status, browser_desktop_mode, and
  /// browser_set_user_agent tools.
  String? effectiveUserAgent;
  String? userAgentScope;
  bool clientHintsApplied = false;
  double zoomFactor = 0.4;
  int progress = 0;
  bool _disposed = false;

  /// The latest long-press or right-click link or image request from the
  /// page, waiting for the browser chrome to show its menu. Only the
  /// owner tab carries this, because the page hook runs on the owner
  /// device; remote viewers never see it.
  WorkspaceBrowserContextMenuRequest? contextMenuRequest;
  int _contextMenuSequence = 0;

  /// Records one page context menu request and notifies the chrome.
  void requestContextMenu({
    required String linkUrl,
    required String imageUrl,
    required String text,
  }) {
    if (_disposed) {
      return;
    }
    _contextMenuSequence += 1;
    contextMenuRequest = WorkspaceBrowserContextMenuRequest(
      sequence: _contextMenuSequence,
      linkUrl: linkUrl,
      imageUrl: imageUrl,
      text: text,
    );
    notifyListeners();
  }

  /// Clears the pending context menu request once the chrome handled it.
  void clearContextMenuRequest(int sequence) {
    if (contextMenuRequest?.sequence == sequence) {
      contextMenuRequest = null;
    }
  }

  bool get isDisposed => _disposed;
  int get zoomPercent => (zoomFactor * 100).round();

  /// Returns the owner-side WebView controller for host-owned tabs.
  WebViewController get controller {
    final value = _controller;
    if (value == null) {
      throw StateError('Browser tab is attached to a compositor surface');
    }
    return value;
  }

  String get siteHost {
    final uri = Uri.tryParse(url);
    if (uri == null || uri.host.isEmpty) {
      return '';
    }
    return uri.host;
  }

  String siteHostLabel(AppLocalizations l10n) {
    final host = siteHost;
    if (host.isEmpty) {
      return l10n.local;
    }
    return host;
  }

  String get siteInitial {
    final host = siteHost;
    if (host.isEmpty) {
      return 'L';
    }
    return host.characters.first.toUpperCase();
  }

  /// The conventional favicon location for the current site, or null for
  /// local and blank pages. The chrome falls back to the site initial
  /// when the site serves no favicon there.
  String? get faviconUrl {
    final uri = Uri.tryParse(url);
    if (uri == null ||
        (uri.scheme != 'http' && uri.scheme != 'https') ||
        uri.host.isEmpty) {
      return null;
    }
    return Uri(
      scheme: uri.scheme,
      host: uri.host,
      port: uri.hasPort ? uri.port : null,
      path: '/favicon.ico',
    ).toString();
  }

  /// Whether this tab is showing the blank start page.
  bool get isBlankPage => url.trim().isEmpty || url.trim() == 'about:blank';

  void update({
    String? url,
    String? addressText,
    String? title,
    String? errorText,
    bool? isLoading,
    bool? canGoBack,
    bool? canGoForward,
    bool? desktopMode,
    double? zoomFactor,
    int? progress,
  }) {
    if (_disposed) {
      return;
    }
    if (url != null) {
      this.url = url;
    }
    if (addressText != null) {
      this.addressText = addressText;
      addressController.text = addressText;
    }
    if (title != null) {
      this.title = title;
    }
    this.errorText = errorText;
    if (isLoading != null) {
      this.isLoading = isLoading;
    }
    if (canGoBack != null) {
      this.canGoBack = canGoBack;
    }
    if (canGoForward != null) {
      this.canGoForward = canGoForward;
    }
    if (desktopMode != null) {
      this.desktopMode = desktopMode;
    }
    if (zoomFactor != null) {
      this.zoomFactor = zoomFactor;
    }
    if (progress != null) {
      this.progress = progress;
    }
    notifyListeners();
  }

  /// Replaces the compositor surface descriptor used by attached views.
  void updateSurfaceDescriptor(WorkspaceBrowserSurfaceDescriptor descriptor) {
    if (_disposed) {
      return;
    }
    surfaceDescriptor = descriptor;
    notifyListeners();
  }

  /// Creates a frame-only listener without rebuilding browser chrome on every frame.
  ValueNotifier<WorkspaceBrowserSurfaceFrame?> attachSurfaceViewer(String id) =>
      _surfaceViewers.putIfAbsent(id, () => ValueNotifier(null));

  /// Opens capture only after the remote event mailbox has attached its subscriber.
  void markSurfaceStreamReady() {
    if (_disposed) return;
    surfaceStreamReady = true;
    notifyListeners();
  }

  /// Releases the frame listener owned by one mounted viewer.
  void detachSurfaceViewer(String id) => _surfaceViewers.remove(id)?.dispose();

  /// Delivers only frames admitted to each viewer's independent credit window.
  void updateSurfaceFrame(WorkspaceBrowserSurfaceFrame frame) {
    if (_disposed) {
      return;
    }
    for (final id in frame.viewers) {
      _surfaceViewers[id]?.value = frame;
    }
  }

  /// Replaces request metadata owned by the real browser session.
  void updateRequestMetadata({
    required String? userAgent,
    required Map<String, String> headers,
  }) {
    preferredUserAgent = userAgent;
    requestHeaders = Map<String, String>.unmodifiable(headers);
    notifyListeners();
  }

  /// Marks the session closed before its surface unmounts automatically.
  @override
  void dispose() {
    _disposed = true;
    for (final viewer in _surfaceViewers.values) {
      viewer.dispose();
    }
    _surfaceViewers.clear();
    addressController.dispose();
    super.dispose();
  }
}

/// One long-press or right-click on a page link or image.
class WorkspaceBrowserContextMenuRequest {
  const WorkspaceBrowserContextMenuRequest({
    required this.sequence,
    required this.linkUrl,
    required this.imageUrl,
    required this.text,
  });

  final int sequence;
  final String linkUrl;
  final String imageUrl;
  final String text;

  bool get hasLink => linkUrl.trim().isNotEmpty;
  bool get hasImage => imageUrl.trim().isNotEmpty;
}

class WorkspaceBrowserSurfaceDescriptor {
  /// Creates the browser compositor surface descriptor.
  const WorkspaceBrowserSurfaceDescriptor({
    required this.transport,
    required this.platform,
    this.streamId,
    this.codec,
    this.width,
    this.height,
  });

  /// Decodes one browser compositor descriptor from Core JSON.
  factory WorkspaceBrowserSurfaceDescriptor.fromJson(
    Map<String, Object?> json,
  ) {
    return WorkspaceBrowserSurfaceDescriptor(
      transport: json['transport'] as String,
      platform: json['platform'] as String,
      streamId: json['streamId'] as String?,
      codec: json['codec'] as String?,
      width: (json['width'] as num?)?.toDouble(),
      height: (json['height'] as num?)?.toDouble(),
    );
  }

  final String transport;
  final String platform;
  final String? streamId;
  final String? codec;
  final double? width;
  final double? height;
}

class WorkspaceBrowserSurfaceFrame {
  /// Creates one browser compositor frame received through Core Link.
  const WorkspaceBrowserSurfaceFrame({
    required this.data,
    required this.codec,
    required this.width,
    required this.height,
    required this.sequence,
    required this.viewers,
  });

  final Uint8List data;
  final String codec;
  final int width;
  final int height;
  final int sequence;
  final List<String> viewers;
}

class TextEditingControllerHandle {
  /// Creates a retained address text editing controller.
  TextEditingControllerHandle();

  final controller = TextEditingController();

  String get text => controller.text;

  set text(String value) {
    if (controller.text == value) {
      return;
    }
    controller.text = value;
  }

  void dispose() {
    controller.dispose();
  }
}

class WorkspaceBrowserSessionCapabilities {
  /// Creates the capability set exposed by one browser host session.
  const WorkspaceBrowserSessionCapabilities({
    required this.pageJavaScript,
    required this.pageHooks,
    required this.permissionRequests,
    required this.javaScriptDialogs,
  });

  final bool pageJavaScript;
  final bool pageHooks;
  final bool permissionRequests;
  final bool javaScriptDialogs;
}
