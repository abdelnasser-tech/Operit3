import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/host/browser/RuntimeBrowserCaptureLog.dart';
import 'package:webview_all/webview_all.dart';

JavaScriptConsoleMessage _console(
  JavaScriptLogLevel level,
  String message, {
  String? sourceId,
  int? lineNumber,
}) {
  return JavaScriptConsoleMessage(
    level: level,
    message: message,
    sourceId: sourceId,
    lineNumber: lineNumber,
  );
}

WebViewNetworkCaptureEvent _native({
  required WebViewNetworkCaptureKind kind,
  required String url,
  int? requestId,
  String method = 'GET',
  bool isMainFrame = false,
  bool? isStatic,
  int? statusCode,
  String? reasonPhrase,
  int? errorCode,
  String? description,
  int? timestampMillis,
}) {
  return WebViewNetworkCaptureEvent(
    kind: kind,
    url: url,
    requestId: requestId,
    method: method,
    isMainFrame: isMainFrame,
    isStatic: isStatic,
    statusCode: statusCode,
    reasonPhrase: reasonPhrase,
    errorCode: errorCode,
    description: description,
    timestampMillis: timestampMillis,
  );
}

List<dynamic> _decode(String raw) => jsonDecode(raw) as List<dynamic>;

void main() {
  test('console level is a severity threshold including above', () {
    final log = RuntimeBrowserCaptureLog();
    log.addConsoleMessage(_console(JavaScriptLogLevel.debug, 'd'));
    log.addConsoleMessage(_console(JavaScriptLogLevel.log, 'l'));
    log.addConsoleMessage(_console(JavaScriptLogLevel.info, 'i'));
    log.addConsoleMessage(_console(JavaScriptLogLevel.warning, 'w'));
    log.addConsoleMessage(_console(JavaScriptLogLevel.error, 'e'));

    final warnings = _decode(log.consoleMessages(level: 'warning'));
    expect(warnings.map((m) => m['message']), <String>['e', 'w']);

    final infos = _decode(log.consoleMessages(level: 'info'));
    expect(infos.map((m) => m['message']), <String>['e', 'w', 'i', 'l']);

    expect(_decode(log.consoleMessages()).length, 5);
    expect(
      () => log.consoleMessages(level: 'verbose'),
      throwsArgumentError,
    );
  });

  test('console entries carry native source and line', () {
    final log = RuntimeBrowserCaptureLog();
    log.addConsoleMessage(
      _console(
        JavaScriptLogLevel.error,
        'early boom',
        sourceId: 'https://example.com/app.js',
        lineNumber: 42,
      ),
    );
    final entry = _decode(log.consoleMessages()).single;
    expect(entry['source'], 'https://example.com/app.js');
    expect(entry['line'], 42);
    expect(entry['level'], 'error');
  });

  test('page start clears console and leaves a visible marker', () {
    final log = RuntimeBrowserCaptureLog();
    log.addConsoleMessage(_console(JavaScriptLogLevel.error, 'old'));
    log.pageStarted('https://example.com/next?token=secret');
    log.addConsoleMessage(_console(JavaScriptLogLevel.log, 'new'));

    final entries = _decode(log.consoleMessages());
    expect(entries.length, 2);
    expect(entries.first['message'], 'new');
    final marker = entries.last;
    expect(marker['cleared'], isTrue);
    expect(marker['message'], contains('Console cleared on page start'));
    expect(marker['message'], contains('1 previous message discarded'));
    // The marker message is log safe, the pageUrl field keeps the
    // full URL for the agent.
    expect(marker['message'], isNot(contains('token=secret')));
    expect(marker['pageUrl'], 'https://example.com/next?token=secret');
  });

  test('console and network caps hold at 500 per tab', () {
    final log = RuntimeBrowserCaptureLog();
    for (var i = 0; i < 520; i++) {
      log.addConsoleMessage(_console(JavaScriptLogLevel.log, 'm$i'));
      log.addNativeNetworkEvent(
        _native(
          kind: WebViewNetworkCaptureKind.request,
          url: 'https://example.com/api/$i',
          requestId: i,
        ),
      );
    }
    final console = _decode(log.consoleMessages());
    expect(console.length, 500);
    expect(console.first['message'], 'm519');
    final network = _decode(log.networkRequests());
    expect(network.length, 500);
    expect(network.first['url'], 'https://example.com/api/519');
  });

  test('native document and image honor includeStatic', () {
    final log = RuntimeBrowserCaptureLog();
    log.addNativeNetworkEvent(
      _native(
        kind: WebViewNetworkCaptureKind.request,
        url: 'https://example.com/page?ref=home',
        requestId: 1,
        isMainFrame: true,
        isStatic: false,
      ),
    );
    log.addNativeNetworkEvent(
      _native(
        kind: WebViewNetworkCaptureKind.request,
        url: 'https://example.com/logo.png?v=2',
        requestId: 2,
        isStatic: true,
      ),
    );

    final filtered = _decode(log.networkRequests());
    expect(filtered.length, 1);
    expect(filtered.single['type'], 'document');
    expect(filtered.single['isMainFrame'], isTrue);
    // Query strings stay in tool results.
    expect(filtered.single['url'], 'https://example.com/page?ref=home');

    final all = _decode(log.networkRequests(includeStatic: true));
    expect(all.length, 2);
    expect(all.first['url'], 'https://example.com/logo.png?v=2');
    expect(all.first['isStatic'], isTrue);
  });

  test('fetch merges native and page reports into one entry', () {
    final log = RuntimeBrowserCaptureLog();
    log.pageStarted('https://example.com/app');
    log.addNativeNetworkEvent(
      _native(
        kind: WebViewNetworkCaptureKind.request,
        url: 'https://example.com/api/items?limit=5',
        requestId: 7,
        method: 'POST',
        isStatic: false,
        timestampMillis: 1000,
      ),
    );
    log.addPageNetworkRequest(
      jsonEncode(<String, Object?>{
        'type': 'fetch',
        'method': 'POST',
        'url': '/api/items?limit=5',
        'status': 201,
        'statusText': 'Created',
        'durationMs': 120,
        'headers': <String, String>{
          'Authorization': 'Bearer secret',
          'Cookie': 'session=secret',
          'Content-Type': 'application/json',
        },
      }),
    );

    final entries = _decode(log.networkRequests());
    expect(entries.length, 1);
    final entry = entries.single;
    expect(entry['source'], 'native+page');
    expect(entry['type'], 'fetch');
    expect(entry['status'], 201);
    expect(entry['durationMs'], 120);
    expect(entry['url'], 'https://example.com/api/items?limit=5');
    final headers = entry['headers'] as Map;
    expect(headers.containsKey('Authorization'), isFalse);
    expect(headers.containsKey('Cookie'), isFalse);
    expect(headers['Content-Type'], 'application/json');
    expect(jsonEncode(entry), isNot(contains('secret')));
  });

  test('http error and load failure carry status, reason, duration', () {
    final log = RuntimeBrowserCaptureLog();
    log.addNativeNetworkEvent(
      _native(
        kind: WebViewNetworkCaptureKind.request,
        url: 'https://example.com/api/missing',
        requestId: 1,
        timestampMillis: 1000,
      ),
    );
    log.addNativeNetworkEvent(
      _native(
        kind: WebViewNetworkCaptureKind.httpError,
        url: 'https://example.com/api/missing',
        requestId: 1,
        statusCode: 404,
        reasonPhrase: 'Not Found',
        timestampMillis: 1250,
      ),
    );
    log.addNativeNetworkEvent(
      _native(
        kind: WebViewNetworkCaptureKind.request,
        url: 'https://example.com/api/down',
        requestId: 2,
        timestampMillis: 2000,
      ),
    );
    log.addNativeNetworkEvent(
      _native(
        kind: WebViewNetworkCaptureKind.error,
        url: 'https://example.com/api/down',
        requestId: 2,
        errorCode: -2,
        description: 'net::ERR_FAILED',
        timestampMillis: 2300,
      ),
    );

    final entries = _decode(log.networkRequests());
    expect(entries.length, 2);
    final failed = entries.first;
    expect(failed['error'], 'net::ERR_FAILED');
    expect(failed['errorCode'], -2);
    expect(failed['durationMs'], 300);
    final missing = entries.last;
    expect(missing['status'], 404);
    expect(missing['statusText'], 'Not Found');
    expect(missing['durationMs'], 250);
  });

  test('loadResource completion derives duration', () {
    final log = RuntimeBrowserCaptureLog();
    log.addNativeNetworkEvent(
      _native(
        kind: WebViewNetworkCaptureKind.request,
        url: 'https://example.com/page',
        requestId: 3,
        isMainFrame: true,
        timestampMillis: 5000,
      ),
    );
    log.addNativeNetworkEvent(
      _native(
        kind: WebViewNetworkCaptureKind.loadResource,
        url: 'https://example.com/page',
        requestId: 3,
        timestampMillis: 5600,
      ),
    );
    final entry = _decode(log.networkRequests()).single;
    expect(entry['durationMs'], 600);
    // Internal correlation keys never reach tool results.
    expect(entry.containsKey('_nativeId'), isFalse);
    expect(entry.containsKey('_startedAtMillis'), isFalse);
  });

  test('redactUrlForLog drops query, fragment, and user info', () {
    expect(
      RuntimeBrowserCaptureLog.redactUrlForLog(
        'https://user:pass@example.com:8443/path?token=secret#frag',
      ),
      'https://example.com:8443/path',
    );
    expect(
      RuntimeBrowserCaptureLog.redactUrlForLog('about:blank'),
      'about:blank',
    );
  });
}
