import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/host/browser/RuntimeBrowserAutomationController.dart';
import 'package:webview_all/webview_all.dart';
import 'package:webview_flutter_platform_interface/webview_flutter_platform_interface.dart';

void main() {
  testWidgets(
    'text waits poll the shared controller while no view is mounted',
    (tester) async {
      final platform = _Controller()..results.addAll([false, 'true']);
      final browser = RuntimeBrowserAutomationController(
        controller: WebViewController.fromPlatform(platform),
        onSurfaceFrame: (_, _, _) async {},
        onSurfaceError: (_, _) async {},
      );
      final wait = browser.waitForText('Text');
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(await wait, isTrue);
      expect(platform.calls, 2);
    },
  );

  testWidgets('text-gone accepts the native boolean return contract', (
    tester,
  ) async {
    final platform = _Controller()..results.add(true);
    final browser = RuntimeBrowserAutomationController(
      controller: WebViewController.fromPlatform(platform),
      onSurfaceFrame: (_, _, _) async {},
      onSurfaceError: (_, _) async {},
    );
    expect(await browser.waitForTextGone('Loading'), isTrue);
    expect(platform.calls, 1);
  });

  testWidgets(
    'combined selector, url, and text conditions wait together',
    (tester) async {
      final platform = _Controller()
        ..results.addAll([
          '{"text":true,"gone":true,"selector":false,'
              '"readyState":"complete","resources":3}',
          '{"text":true,"gone":true,"selector":true,'
              '"readyState":"complete","resources":3}',
        ]);
      final browser = RuntimeBrowserAutomationController(
        controller: WebViewController.fromPlatform(platform),
        onSurfaceFrame: (_, _, _) async {},
        onSurfaceError: (_, _) async {},
      );
      final wait = browser.waitForCondition(
        text: 'Ready',
        selector: '#done',
        urlContains: '/home',
        timeout: const Duration(seconds: 5),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(await wait, isTrue);
      expect(platform.calls, 2);
    },
  );

  testWidgets('an unmet condition returns false at the timeout', (
    tester,
  ) async {
    final platform = _Controller()
      ..results.addAll(
        List<String>.filled(
          30,
          '{"text":false,"gone":true,"selector":true,'
          '"readyState":"complete","resources":1}',
        ),
      );
    final browser = RuntimeBrowserAutomationController(
      controller: WebViewController.fromPlatform(platform),
      onSurfaceFrame: (_, _, _) async {},
      onSurfaceError: (_, _) async {},
    );
    final wait = browser.waitForCondition(
      text: 'Never',
      timeout: const Duration(milliseconds: 250),
    );
    // The wait polls on a real stopwatch, so let real time pass.
    final matched = await tester.runAsync(() async {
      await Future<void>.delayed(const Duration(milliseconds: 400));
      return wait;
    });
    expect(matched, isFalse);
  });

  testWidgets(
    'a native evaluation that never responds cannot stall a text wait',
    (tester) async {
      final platform = _Controller()..stalled = Completer<Object>();
      final browser = RuntimeBrowserAutomationController(
        controller: WebViewController.fromPlatform(platform),
        onSurfaceFrame: (_, _, _) async {},
        onSurfaceError: (_, _) async {},
      );
      final wait = browser.waitForText('Text');
      await tester.pump(const Duration(seconds: 11));
      expect(await wait, isFalse);
    },
  );
}

class _Controller extends PlatformWebViewController {
  _Controller()
    : super.implementation(const PlatformWebViewControllerCreationParams());
  final results = <Object>[];
  Completer<Object>? stalled;
  int calls = 0;

  @override
  Future<String?> currentUrl() async => 'https://example.com/home';

  @override
  Future<Object> runJavaScriptReturningResult(String javaScript) async {
    calls++;
    if (stalled != null) return stalled!.future;
    return results.removeAt(0);
  }
}
