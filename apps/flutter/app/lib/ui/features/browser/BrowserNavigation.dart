// ignore_for_file: file_names

import 'package:flutter/foundation.dart';

import '../../main/navigation/AppNavigationModels.dart';

/// The route id of the standalone browser screen. This must stay in sync
/// with ScreenRouteRegistry, which derives 'native.browser' from the
/// BrowserScreenRoute route type name 'Browser'.
const String browserRouteId = 'native.browser';

/// Holds one URL a chat link asked the browser to open. The browser screen
/// consumes it when it mounts or when it is already open, so a link opened
/// while the browser is alive lands in a new tab instead of being dropped
/// by the keep-alive route cache.
class PendingBrowserUrlHandler {
  const PendingBrowserUrlHandler._();

  static final ValueNotifier<int> revision = ValueNotifier<int>(0);
  static String? _pendingUrl;

  static bool get hasPendingUrl => _pendingUrl != null;

  static void requestUrl(String url) {
    _pendingUrl = url;
    revision.value += 1;
  }

  static String? takePendingUrl() {
    final url = _pendingUrl;
    _pendingUrl = null;
    return url;
  }
}

/// Opens the standalone browser, optionally with [url] to open in a new
/// tab. Opening externally stays available from the browser menu.
void openBrowser({String? url}) {
  final trimmed = url?.trim();
  if (trimmed != null && trimmed.isNotEmpty) {
    PendingBrowserUrlHandler.requestUrl(trimmed);
  }
  AppRouterGateway.navigate(
    routeId: browserRouteId,
    args: const <String, Object?>{},
    source: RouteEntrySource.script,
  );
}
