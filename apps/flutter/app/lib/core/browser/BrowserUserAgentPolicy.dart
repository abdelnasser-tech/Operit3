// ignore_for_file: file_names

/// The one user agent policy for every Operit 3 browser surface:
/// the built-in browser tabs, the visible browser plugin page, and
/// the visit-web host. Operit 1 shipped three different hardcoded
/// Chrome versions with client hints that disagreed with the UA
/// string. This policy exists so that cannot happen here.
///
/// Choice, documented: derive from the WebView default UA wherever
/// one is available, changing only the platform tokens. The Chrome
/// version, Android version, and device model then stay current
/// with the installed WebView instead of going stale in source.
/// The constants below are fallback only, used before a default UA
/// has been captured or on hosts that never report one. Keep the
/// fallback Chrome version in step with the visible browser page
/// and the visit-web Rust constants, which cannot import Dart.
class BrowserUserAgentPolicy {
  const BrowserUserAgentPolicy._();

  /// Fallback mobile UA. Generic model on purpose: the real device
  /// model comes from the derived default UA, not from source.
  static const String fallbackMobileUserAgent =
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

  /// Fallback desktop UA. X11 Linux, matching the derived desktop
  /// transform below. No WebView marker, no Mobile token.
  static const String fallbackDesktopUserAgent =
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

  /// Desktop layout width in CSS pixels, applied through the
  /// viewport meta tag. Height is not settable through the meta
  /// tag, so desktop mode is 1280 wide and device-height tall
  /// until true viewport resize work lands.
  static const int desktopLayoutWidth = 1280;

  /// Longest accepted custom UA. Real browser UAs run 100 to 250
  /// characters; anything past this is a paste error, not a UA.
  static const int maxUserAgentLength = 512;

  /// Shortest accepted custom UA. Short tool UAs such as
  /// "curl/8.5.0" are legitimate for testing, so the floor is low.
  static const int minUserAgentLength = 5;

  /// Strips the WebView markers that make Google sign-in reject
  /// the browser: the "; wv" token and the "Version/4.0 " prefix
  /// token. Everything else is preserved exactly.
  static String cleanUserAgent(String userAgent) {
    return userAgent
        .replaceAll('; wv)', ')')
        .replaceAll('; wv;', ';')
        .replaceAll('Version/4.0 ', '');
  }

  /// Mobile UA derived from the WebView default: the cleaned
  /// default itself, so model, Android version, and Chrome
  /// version are the real ones. Falls back when no default has
  /// been captured yet.
  static String mobileUserAgent(String? defaultUserAgent) {
    final fallback = defaultUserAgent?.trim();
    if (fallback == null || fallback.isEmpty) {
      return fallbackMobileUserAgent;
    }
    return cleanUserAgent(fallback);
  }

  /// Desktop UA derived from the WebView default: same Chrome
  /// version, platform segment replaced with X11 Linux x86_64,
  /// Mobile token removed. Falls back when no default has been
  /// captured yet or the default has no platform segment.
  static String desktopUserAgent(String? defaultUserAgent) {
    final fallback = defaultUserAgent?.trim();
    if (fallback == null || fallback.isEmpty) {
      return fallbackDesktopUserAgent;
    }
    final cleaned = cleanUserAgent(fallback);
    final platform = RegExp(r'\([^)]*\)').firstMatch(cleaned);
    if (platform == null) {
      return fallbackDesktopUserAgent;
    }
    return cleaned
        .replaceRange(
          platform.start,
          platform.end,
          '(X11; Linux x86_64)',
        )
        .replaceAll(' Mobile Safari/', ' Safari/');
  }

  /// Validates a custom UA string. Returns a named error, or null
  /// when the string is acceptable. No silent coercion: the exact
  /// string the caller passed is the string that gets sent.
  static String? validateUserAgent(String raw) {
    if (raw.trim().isEmpty) {
      return 'userAgent must not be empty. Pass a full User-Agent '
          'string, a preset, or clear to restore the default.';
    }
    if (raw != raw.trim()) {
      return 'userAgent must not have leading or trailing '
          'whitespace. Pass the exact header value.';
    }
    if (raw.length < minUserAgentLength) {
      return 'userAgent is too short (${raw.length} characters, '
          'minimum $minUserAgentLength). Pass a full User-Agent '
          'string.';
    }
    if (raw.length > maxUserAgentLength) {
      return 'userAgent is too long (${raw.length} characters, '
          'maximum $maxUserAgentLength). Pass one User-Agent '
          'string, not a header block.';
    }
    for (final unit in raw.codeUnits) {
      if (unit < 0x20 || unit == 0x7f) {
        return 'userAgent contains control characters. Pass one '
            'printable User-Agent line.';
      }
    }
    return null;
  }

  /// Client hints metadata derived from a UA string, in the shape
  /// the Android host passes to
  /// WebSettingsCompat.setUserAgentMetadata. Every field is read
  /// out of the UA itself so navigator.userAgentData can never
  /// disagree with the User-Agent header: platform, mobile flag,
  /// model, platform version, architecture, bitness, wow64, and
  /// Chromium plus Google Chrome brands from the Chrome token.
  /// A UA with no Chrome token gets an empty brand list rather
  /// than invented Chromium brands.
  static Map<String, Object?> clientHintsMetadata(String userAgent) {
    final chrome = RegExp(r'Chrome/(\d+)(?:\.(\d+)\.(\d+)\.(\d+))?')
        .firstMatch(userAgent);
    final brands = <Map<String, Object?>>[];
    if (chrome != null) {
      final major = chrome.group(1)!;
      final full = chrome.group(2) == null
          ? '$major.0.0.0'
          : '$major.${chrome.group(2)}.${chrome.group(3)}.'
              '${chrome.group(4)}';
      brands.add(<String, Object?>{
        'brand': 'Chromium',
        'version': major,
        'fullVersion': full,
      });
      brands.add(<String, Object?>{
        'brand': 'Google Chrome',
        'version': major,
        'fullVersion': full,
      });
    }
    final android = RegExp(r'Android (\d+(?:\.\d+)?)(?:; ([^;)]+))?')
        .firstMatch(userAgent);
    final windows = RegExp(r'Windows NT (\d+\.\d+)').firstMatch(userAgent);
    final mac = RegExp(r'Mac OS X (\d+)[_.](\d+)(?:[_.](\d+))?')
        .firstMatch(userAgent);
    final ios = RegExp(r'(?:iPhone|iPad|iPod).*?OS (\d+)[_.](\d+)')
        .firstMatch(userAgent);
    final String platform;
    final String platformVersion;
    var model = '';
    if (android != null) {
      platform = 'Android';
      final version = android.group(1)!;
      platformVersion = version.contains('.') ? '$version.0' : '$version.0.0';
      model = (android.group(2) ?? '').trim();
      if (model == 'wv') model = '';
    } else if (windows != null) {
      platform = 'Windows';
      platformVersion = '${windows.group(1)}.0';
    } else if (userAgent.contains('CrOS')) {
      platform = 'Chrome OS';
      platformVersion = '';
    } else if (mac != null) {
      platform = 'macOS';
      platformVersion =
          '${mac.group(1)}.${mac.group(2)}.${mac.group(3) ?? '0'}';
    } else if (ios != null) {
      platform = 'iOS';
      platformVersion = '${ios.group(1)}.${ios.group(2)}.0';
    } else if (userAgent.contains('Linux')) {
      platform = 'Linux';
      platformVersion = '';
    } else {
      platform = 'Unknown';
      platformVersion = '';
    }
    var architecture = '';
    var bitness = '';
    if (userAgent.contains('x86_64') ||
        userAgent.contains('Win64') ||
        userAgent.contains('WOW64')) {
      architecture = 'x86';
      bitness = '64';
    } else if (userAgent.contains('aarch64') ||
        userAgent.contains('arm64')) {
      architecture = 'arm';
      bitness = '64';
    } else if (userAgent.contains('i686') || userAgent.contains('i386')) {
      architecture = 'x86';
      bitness = '32';
    }
    if (platform == 'Android' || platform == 'iOS') {
      // Real mobile Chrome reports empty architecture and bitness
      // in high entropy hints. Match it instead of inventing arm.
      architecture = '';
      bitness = '';
    }
    final mobile = userAgent.contains(' Mobile') ||
        userAgent.contains('iPhone') ||
        userAgent.contains('iPod');
    return <String, Object?>{
      'platform': platform,
      'platformVersion': platformVersion,
      'architecture': architecture,
      'model': model,
      'mobile': mobile,
      'bitness': bitness,
      'wow64': userAgent.contains('WOW64'),
      'brands': brands,
    };
  }
}
