// ignore_for_file: file_names

import 'dart:convert';

import 'package:webview_all/webview_all.dart';

/// Per-tab console and network capture for the agent browser tools.
///
/// Console entries come from the native engine callback
/// (onConsoleMessage on Android), so early messages before any page
/// script runs and worker messages are captured with source and
/// line. Network entries merge two sources into one record per
/// request: native engine capture (document, subresource, fetch,
/// and XHR loads, with HTTP error status and failure reason) and
/// the page fetch/XHR wrapper (exact status and duration for API
/// calls). Neither source ever records request headers, so Cookie
/// and Authorization values cannot leak into tool results.
class RuntimeBrowserCaptureLog {
  RuntimeBrowserCaptureLog({DateTime Function()? clock})
    : _clock = clock ?? DateTime.now;

  final DateTime Function() _clock;

  /// Capture cap per tab, matching Operit 1.
  static const int maxEntries = 500;

  final List<Map<String, Object?>> _consoleMessages =
      <Map<String, Object?>>[];
  final List<Map<String, Object?>> _networkRequests =
      <Map<String, Object?>>[];
  String? _pageUrl;

  static final RegExp _staticPattern = RegExp(
    r'\.(?:css|js|mjs|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|eot|map|mp4|webm|mp3|wav|wasm)(?:\?|#|$)',
    caseSensitive: false,
  );

  /// Header names that must never be stored, even if a page-side
  /// reporter includes them.
  static const Set<String> _redactedHeaders = <String>{
    'cookie',
    'set-cookie',
    'authorization',
    'proxy-authorization',
    'x-api-key',
    'api-key',
  };

  /// Severity rank for threshold filtering. `log` and `info` share
  /// a rank because Android reports console.info as log.
  static int? _levelRank(String level) => switch (level.toLowerCase()) {
    'debug' || 'tip' => 0,
    'log' || 'info' => 1,
    'warning' || 'warn' => 2,
    'error' => 3,
    _ => null,
  };

  /// Records one native console message.
  void addConsoleMessage(JavaScriptConsoleMessage message) {
    _insertCapped(_consoleMessages, <String, Object?>{
      'level': message.level.name,
      'message': message.message,
      if (message.sourceId != null && message.sourceId!.isNotEmpty)
        'source': message.sourceId,
      if (message.lineNumber != null && message.lineNumber! > 0)
        'line': message.lineNumber,
      'createdAt': _clock().toIso8601String(),
    });
  }

  /// Clears console capture for a new document and leaves a visible
  /// marker entry, so a reader can tell the log was cleared rather
  /// than the page simply having no console output. Network capture
  /// is kept across navigations, capped at [maxEntries].
  void pageStarted(String url) {
    _pageUrl = url;
    final cleared = _consoleMessages.length;
    _consoleMessages.clear();
    _insertCapped(_consoleMessages, <String, Object?>{
      'level': 'info',
      'message':
          'Console cleared on page start ($cleared previous '
          '${cleared == 1 ? 'message' : 'messages'} discarded): '
          '${redactUrlForLog(url)}',
      'cleared': true,
      'pageUrl': url,
      'createdAt': _clock().toIso8601String(),
    });
  }

  /// Console messages newest first. [level] is a severity
  /// threshold: the named level and everything above it. For
  /// example `warning` returns warnings and errors, `info`
  /// returns log, info, warning, and error. Null returns all.
  String consoleMessages({String? level}) {
    if (level == null || level.trim().isEmpty) {
      return jsonEncode(_consoleMessages);
    }
    final threshold = _levelRank(level.trim());
    if (threshold == null) {
      throw ArgumentError(
        'Unknown console level: $level. Use debug, info, warning, '
        'or error; the level is a threshold and includes everything '
        'above it.',
      );
    }
    return jsonEncode(
      _consoleMessages
          .where(
            (item) =>
                (_levelRank('${item['level'] ?? ''}') ?? 1) >= threshold,
          )
          .toList(growable: false),
    );
  }

  /// Records one native network capture event, merging lifecycle
  /// phases into the entry created at request start.
  void addNativeNetworkEvent(WebViewNetworkCaptureEvent event) {
    final now = _clock();
    switch (event.kind) {
      case WebViewNetworkCaptureKind.request:
        final pageEntry = _oldestUnmergedPageEntry(event);
        if (pageEntry != null) {
          pageEntry['_nativeId'] = event.requestId;
          pageEntry['source'] = 'native+page';
          pageEntry['isMainFrame'] = event.isMainFrame ?? false;
          pageEntry['isStatic'] =
              event.isStatic ?? _isStaticUrl(event.url);
          if (event.isRedirect != null) {
            pageEntry['isRedirect'] = event.isRedirect;
          }
          return;
        }
        _insertCapped(_networkRequests, <String, Object?>{
          '_nativeId': event.requestId,
          '_startedAtMillis':
              event.timestampMillis ?? now.millisecondsSinceEpoch,
          'type': (event.isMainFrame ?? false)
              ? 'document'
              : 'subresource',
          'method': (event.method ?? 'GET').toUpperCase(),
          'url': event.url,
          'isMainFrame': event.isMainFrame ?? false,
          'isStatic': event.isStatic ?? _isStaticUrl(event.url),
          if (event.isRedirect != null) 'isRedirect': event.isRedirect,
          'source': 'native',
          'createdAt': now.toIso8601String(),
        });
      case WebViewNetworkCaptureKind.httpError:
        final entry = _entryForTerminalEvent(event, now);
        entry['status'] = event.statusCode;
        if (event.reasonPhrase != null &&
            event.reasonPhrase!.isNotEmpty) {
          entry['statusText'] = event.reasonPhrase;
        }
        _applyDuration(entry, event, now);
      case WebViewNetworkCaptureKind.error:
        final entry = _entryForTerminalEvent(event, now);
        entry['error'] =
            event.description ?? 'Network load failed';
        if (event.errorCode != null) {
          entry['errorCode'] = event.errorCode;
        }
        _applyDuration(entry, event, now);
      case WebViewNetworkCaptureKind.loadResource:
        final entry = _findByNativeId(event.requestId);
        if (entry != null) {
          _applyDuration(entry, event, now);
        }
    }
  }

  /// Records one page-side fetch/XHR report, merging it into the
  /// matching native entry when one exists so each request appears
  /// once with the best data from both sources.
  void addPageNetworkRequest(String rawMessage) {
    final decoded = jsonDecode(rawMessage);
    if (decoded is! Map) return;
    final message = decoded.map(
      (key, value) => MapEntry(key.toString(), value),
    );
    final method = '${message['method'] ?? 'GET'}'.toUpperCase();
    final url = _resolveUrl('${message['url'] ?? ''}');
    final nativeEntry = _oldestUnmergedNativeEntry(method, url);
    if (nativeEntry != null) {
      nativeEntry['_pageMerged'] = true;
      nativeEntry['source'] = 'native+page';
      nativeEntry['type'] = '${message['type'] ?? 'fetch'}';
      _copyPageOutcome(nativeEntry, message);
      return;
    }
    final entry = <String, Object?>{
      '_pageMerged': true,
      'type': '${message['type'] ?? 'fetch'}',
      'method': method,
      'url': url,
      'isMainFrame': false,
      'isStatic': _isStaticUrl(url),
      'source': 'page',
      'createdAt': _clock().toIso8601String(),
    };
    _copyPageOutcome(entry, message);
    _insertCapped(_networkRequests, entry);
  }

  /// Network requests newest first. Static assets are excluded
  /// unless [includeStatic] is true. Internal correlation keys are
  /// stripped; URLs keep their query strings for the agent.
  String networkRequests({bool includeStatic = false}) {
    final entries = includeStatic
        ? _networkRequests
        : _networkRequests
              .where((item) => item['isStatic'] != true)
              .toList(growable: false);
    return jsonEncode(entries.map(_publicEntry).toList(growable: false));
  }

  /// One captured request by newest-first index.
  String networkRequest(int index) {
    return jsonEncode(_publicEntry(_networkRequests[index]));
  }

  /// Clears both capture logs.
  void clearLogs() {
    _consoleMessages.clear();
    _networkRequests.clear();
  }

  void _copyPageOutcome(
    Map<String, Object?> entry,
    Map<String, Object?> message,
  ) {
    for (final key in const <String>[
      'status',
      'statusText',
      'durationMs',
      'error',
    ]) {
      if (message[key] != null) entry[key] = message[key];
    }
    final headers = message['headers'];
    if (headers is Map) {
      entry['headers'] = <String, Object?>{
        for (final header in headers.entries)
          if (!_redactedHeaders.contains(
            header.key.toString().toLowerCase(),
          ))
            header.key.toString(): header.value,
      };
    }
  }

  Map<String, Object?> _entryForTerminalEvent(
    WebViewNetworkCaptureEvent event,
    DateTime now,
  ) {
    final existing = _findByNativeId(event.requestId);
    if (existing != null) return existing;
    // Capture was enabled mid-load or the start event was dropped
    // by the cap. The failure is still recorded on its own.
    final entry = <String, Object?>{
      '_nativeId': event.requestId,
      '_startedAtMillis':
          event.timestampMillis ?? now.millisecondsSinceEpoch,
      'type': (event.isMainFrame ?? false) ? 'document' : 'subresource',
      'method': (event.method ?? 'GET').toUpperCase(),
      'url': event.url,
      'isMainFrame': event.isMainFrame ?? false,
      'isStatic': event.isStatic ?? _isStaticUrl(event.url),
      'source': 'native',
      'createdAt': now.toIso8601String(),
    };
    _insertCapped(_networkRequests, entry);
    return entry;
  }

  void _applyDuration(
    Map<String, Object?> entry,
    WebViewNetworkCaptureEvent event,
    DateTime now,
  ) {
    if (entry['durationMs'] != null) return;
    final started = entry['_startedAtMillis'];
    final ended = event.timestampMillis ?? now.millisecondsSinceEpoch;
    if (started is int && ended >= started) {
      entry['durationMs'] = ended - started;
    }
  }

  Map<String, Object?>? _findByNativeId(int? requestId) {
    if (requestId == null) return null;
    for (final entry in _networkRequests) {
      if (entry['_nativeId'] == requestId) return entry;
    }
    return null;
  }

  /// Oldest page entry still waiting for its native counterpart.
  /// Repeated calls to one URL merge first in, first out.
  Map<String, Object?>? _oldestUnmergedPageEntry(
    WebViewNetworkCaptureEvent event,
  ) {
    final method = (event.method ?? 'GET').toUpperCase();
    for (final entry in _networkRequests.reversed) {
      if (entry['source'] == 'page' &&
          entry['_nativeId'] == null &&
          entry['method'] == method &&
          entry['url'] == event.url) {
        return entry;
      }
    }
    return null;
  }

  /// Oldest native entry still waiting for its page counterpart.
  Map<String, Object?>? _oldestUnmergedNativeEntry(
    String method,
    String url,
  ) {
    for (final entry in _networkRequests.reversed) {
      if (entry['source'] == 'native' &&
          entry['_pageMerged'] != true &&
          entry['method'] == method &&
          entry['url'] == url) {
        return entry;
      }
    }
    return null;
  }

  String _resolveUrl(String url) {
    final pageUrl = _pageUrl;
    if (pageUrl == null || url.isEmpty) return url;
    try {
      return Uri.parse(pageUrl).resolve(url).toString();
    } catch (_) {
      return url;
    }
  }

  bool _isStaticUrl(String url) => _staticPattern.hasMatch(url);

  void _insertCapped(
    List<Map<String, Object?>> entries,
    Map<String, Object?> entry,
  ) {
    entries.insert(0, entry);
    if (entries.length > maxEntries) {
      entries.removeRange(maxEntries, entries.length);
    }
  }

  Map<String, Object?> _publicEntry(Map<String, Object?> entry) {
    return <String, Object?>{
      for (final item in entry.entries)
        if (!item.key.startsWith('_')) item.key: item.value,
    };
  }

  /// URL with query string and fragment removed, safe for logs.
  /// Tool results keep the full URL; log lines must not.
  static String redactUrlForLog(String url) {
    final uri = Uri.tryParse(url);
    if (uri == null || !uri.hasScheme) {
      return url.split('?').first.split('#').first;
    }
    if (uri.host.isEmpty) {
      return '${uri.scheme}:${uri.path}';
    }
    // Rebuilt without query, fragment, or user info, so tokens in
    // any of them cannot reach a log line.
    return Uri(
      scheme: uri.scheme,
      host: uri.host,
      port: uri.hasPort ? uri.port : null,
      path: uri.path,
    ).toString();
  }
}
