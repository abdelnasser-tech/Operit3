// ignore_for_file: file_names

import 'package:package_info_plus/package_info_plus.dart';

import '../application/OperitBuildIdentity.dart';

/// Identity of the built-in browser chrome. A screenshot of the browser
/// menu shows the build head, and the diagnostics export names this
/// provider, so a device-only plugin screen with the same "Browser"
/// title can never be mistaken for the built-in one again.
class BrowserDiagnostics {
  const BrowserDiagnostics._();

  /// Stable id of the current chrome implementation.
  static const String chromeId = 'operit3-builtin-browser-chrome-v2';

  /// Package that provides the active browser screen when this chrome
  /// is on screen. Plugin screens do not render this chrome.
  static const String providerPackage = 'app.operit3 (built-in)';

  static const String screenName = 'BrowserScreen + WorkspaceBrowserContent';

  /// Git head baked in at build time by tools/build_scripts/
  /// build_flutter_android.py via --dart-define. Empty in a build that
  /// did not bake it, which the diagnostics report says out loud
  /// instead of guessing.
  static const String buildHead = String.fromEnvironment('OPERIT3_BUILD_HEAD');

  /// Signer SHA-256 baked in at build time when the build knows it.
  static const String signerSha256 = String.fromEnvironment(
    'OPERIT3_SIGNER_SHA256',
  );

  static String get buildHeadLabel =>
      buildHead.trim().isEmpty ? 'not baked in this build' : buildHead.trim();

  static String get buildHeadShort {
    final head = buildHead.trim();
    if (head.isEmpty) {
      return 'unknown build';
    }
    return head.length > 9 ? head.substring(0, 9) : head;
  }

  /// One-tap diagnostics text. [extraLines] carries live browser state
  /// from the chrome, for example the active tab and theme colors.
  /// Plugin presence lines are included by the caller when detectable;
  /// when they are not, the report says so instead of inventing them.
  static Future<String> buildReport({
    List<String> extraLines = const <String>[],
    List<String> pluginLines = const <String>[],
  }) async {
    PackageInfo? info;
    try {
      info = await PackageInfo.fromPlatform();
    } catch (_) {
      info = null;
    }
    return buildReportSync(
      extraLines: extraLines,
      pluginLines: pluginLines,
      packageName: info?.packageName,
      version: info?.version,
      versionCode: info?.buildNumber,
    );
  }

  /// The same report without the platform package lookup, so the
  /// sheet can show provider and build identity immediately instead
  /// of a loading placeholder while PackageInfo resolves.
  static String buildReportSync({
    List<String> extraLines = const <String>[],
    List<String> pluginLines = const <String>[],
    String? packageName,
    String? version,
    String? versionCode,
  }) {
    final lines = <String>[
      'Operit 3 browser diagnostics',
      'generated: ${DateTime.now().toIso8601String()}',
      'app package: ${packageName ?? 'unknown'}',
      'version: ${version ?? 'unknown'}',
      'build identity: $operitBuildIdentityLabel',
      'versionCode: ${versionCode ?? 'unknown'}',
      'build head: $buildHeadLabel',
      'signer SHA-256: ${signerSha256.trim().isEmpty ? 'not baked in this build' : signerSha256.trim()}',
      'active browser provider: $providerPackage',
      'active browser screen: $screenName',
      'active browser chrome: $chromeId',
      if (pluginLines.isEmpty)
        'browser plugins: not detectable from the built-in browser '
            'surface, check Extensions search "Browser"'
      else
        ...pluginLines,
      ...extraLines,
    ];
    return lines.join('\n');
  }
}
