import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/browser/BrowserUserAgentPolicy.dart';
import 'package:operit2/data/preferences/SystemSettings.dart';

/// One UA policy: derivation from the WebView default, client
/// hints that agree with the UA string, and named validation.
void main() {
  const webViewDefault =
      'Mozilla/5.0 (Linux; Android 15; SM-S938U Build/AP3A; wv) '
      'AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 '
      'Chrome/140.0.7339.51 Mobile Safari/537.36';

  test('mobile UA derives from the WebView default, cleaned', () {
    final mobile = BrowserUserAgentPolicy.mobileUserAgent(webViewDefault);
    expect(mobile, contains('Android 15; SM-S938U'));
    expect(mobile, contains('Chrome/140.0.7339.51'));
    expect(mobile, contains(' Mobile Safari/'));
    expect(mobile, isNot(contains('; wv')));
    expect(mobile, isNot(contains('Version/4.0')));
  });

  test('desktop UA keeps the Chrome version, drops Mobile', () {
    final desktop = BrowserUserAgentPolicy.desktopUserAgent(webViewDefault);
    expect(desktop, contains('(X11; Linux x86_64)'));
    expect(desktop, contains('Chrome/140.0.7339.51'));
    expect(desktop, isNot(contains(' Mobile')));
    expect(desktop, isNot(contains('Android')));
  });

  test('fallback strings agree on one Chrome version', () {
    expect(
      BrowserUserAgentPolicy.mobileUserAgent(null),
      BrowserUserAgentPolicy.fallbackMobileUserAgent,
    );
    expect(
      BrowserUserAgentPolicy.desktopUserAgent(''),
      BrowserUserAgentPolicy.fallbackDesktopUserAgent,
    );
    final mobileChrome = RegExp(
      r'Chrome/(\d+)',
    ).firstMatch(BrowserUserAgentPolicy.fallbackMobileUserAgent)!.group(1);
    final desktopChrome = RegExp(
      r'Chrome/(\d+)',
    ).firstMatch(BrowserUserAgentPolicy.fallbackDesktopUserAgent)!.group(1);
    expect(desktopChrome, mobileChrome);
    expect(BrowserUserAgentPolicy.desktopLayoutWidth, 1280);
  });

  test('client hints agree with the desktop UA', () {
    final desktop = BrowserUserAgentPolicy.desktopUserAgent(webViewDefault);
    final hints = BrowserUserAgentPolicy.clientHintsMetadata(desktop);
    expect(hints['platform'], 'Linux');
    expect(hints['mobile'], false);
    expect(hints['architecture'], 'x86');
    expect(hints['bitness'], '64');
    expect(hints['model'], '');
    final brands = hints['brands']! as List<Object?>;
    expect(brands, hasLength(2));
    final chrome = brands[1]! as Map<String, Object?>;
    expect(chrome['brand'], 'Google Chrome');
    expect(chrome['version'], '140');
    expect(chrome['fullVersion'], '140.0.7339.51');
  });

  test('client hints agree with the mobile UA', () {
    final mobile = BrowserUserAgentPolicy.mobileUserAgent(webViewDefault);
    final hints = BrowserUserAgentPolicy.clientHintsMetadata(mobile);
    expect(hints['platform'], 'Android');
    expect(hints['platformVersion'], '15.0.0');
    expect(hints['mobile'], true);
    expect(hints['model'], 'SM-S938U Build/AP3A');
    expect(hints['architecture'], '');
    expect(hints['bitness'], '');
    expect(hints['wow64'], false);
  });

  test('non-Chrome UA gets no invented brands', () {
    final hints = BrowserUserAgentPolicy.clientHintsMetadata(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) '
      'Gecko/20100101 Firefox/128.0',
    );
    expect(hints['platform'], 'Windows');
    expect(hints['platformVersion'], '10.0.0');
    expect(hints['mobile'], false);
    expect(hints['brands'], isEmpty);
  });

  test('validation rejects absurd UA strings by name', () {
    expect(BrowserUserAgentPolicy.validateUserAgent(''), isNotNull);
    expect(BrowserUserAgentPolicy.validateUserAgent('   '), isNotNull);
    expect(
      BrowserUserAgentPolicy.validateUserAgent('  Mozilla/5.0  '),
      contains('whitespace'),
    );
    expect(
      BrowserUserAgentPolicy.validateUserAgent('abc'),
      contains('too short'),
    );
    expect(
      BrowserUserAgentPolicy.validateUserAgent('M' * 513),
      contains('too long'),
    );
    expect(
      BrowserUserAgentPolicy.validateUserAgent('Mozilla/5.0\nInjected: x'),
      contains('control'),
    );
    expect(
      BrowserUserAgentPolicy.validateUserAgent(
        BrowserUserAgentPolicy.fallbackDesktopUserAgent,
      ),
      isNull,
    );
    expect(BrowserUserAgentPolicy.validateUserAgent('curl/8.5.0'), isNull);
  });

  test('reload on user agent change defaults on and round trips', () {
    expect(const BrowserSettings().reloadOnUserAgentChange, isTrue);
    const settings = BrowserSettings(reloadOnUserAgentChange: false);
    final restored = BrowserSettings.fromJson(settings.toJson());
    expect(restored.reloadOnUserAgentChange, isFalse);
    final legacy = BrowserSettings.fromJson(const <String, Object?>{});
    expect(legacy.reloadOnUserAgentChange, isTrue);
  });
}
