// ignore_for_file: file_names

import '../../../../../../data/preferences/SystemSettingsStore.dart';

String normalizeWorkspaceBrowserUrl(String raw) {
  final value = raw.trim();
  if (value.startsWith('/')) {
    return Uri.file(value).toString();
  }
  final uri = Uri.tryParse(value);
  if (uri != null && uri.hasScheme) {
    return value;
  }
  final hostLikePattern = RegExp(r'^[^\s/]+\.[^\s]+(?:/.*)?$');
  if (hostLikePattern.hasMatch(value)) {
    return 'https://$value';
  }
  // Address bar search uses the Browser settings search engine.
  // Bing remains the default, matching the previous built-in behavior.
  return SystemSettingsStore.current.value.browser.searchUrl(value);
}

bool isWorkspaceHtmlPreviewUrl(String url) {
  final uri = Uri.tryParse(url);
  if (uri == null) {
    return false;
  }
  final host = uri.host.toLowerCase();
  final isLoopback = host == '127.0.0.1' || host == 'localhost';
  if (!isLoopback) {
    return false;
  }
  final path = uri.path.toLowerCase();
  return path.endsWith('.html') || path.endsWith('.htm');
}
