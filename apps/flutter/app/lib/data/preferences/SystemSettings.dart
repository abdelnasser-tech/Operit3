// ignore_for_file: file_names

/// System settings categories ported from Operit 1 and AndroidHarness.
///
/// Operit 1 sources: DisplayPreferencesManager.kt (19 keys, defaults read
/// from upstream: FPS off, reply notification on, sound off, vibration
/// off, navigation animation on, start with new chat off, background
/// keep-alive off, experimental virtual display on, hide runtime task
/// view off, screenshot JPG quality 75 scale 75, visit-web wait 0,
/// virtual display bitrate 3000 kbps, tool collapse mode ALL),
/// GlobalDisplaySettingsScreen.kt (visit-web wait slider 0 to 10 step 1,
/// custom su command, status indicator FULLSCREEN_RAINBOW or TOP_BAR,
/// UI accessibility mode), ApiPreferences.kt (custom system prompt
/// template, keep screen on default true), ContextSummarySettingsScreen
/// (summary by message count default on, threshold 16),
/// AndroidPermissionPreferences (access modes, root execution modes).
/// AndroidHarness sources: FEATURES.md scheduled automations
/// (once, daily, hourly, manual, pause, resume, cancel, no double
/// send), chatInstructions, encrypted backup
/// password minimum 6 characters, thinking rules and reasoning
/// mapping, provider fallback chain, per-provider proxy and
/// structured custom headers. The Rust consumer is
/// system_settings.rs in the provider crate; defaults and ranges
/// here mirror it exactly. Proxy credentials and header values are
/// secrets: SystemSettingsStore persists them only in the encrypted
/// provider_network file, never in system_settings_v1.
///
/// Every field here has a live consumer. Fields without a consumer in
/// this build are not stored, so no toggle is dead.
library;

import 'WorkspaceDefaults.dart';

export 'WorkspaceDefaults.dart';

enum BrowserSearchEngine {
  bing,
  google,
  duckduckgo,
  brave,
  yandex,
  baidu,
  custom,
}

enum BrowserCookiePolicy { acceptAll, acceptFirstParty, blockAll }

enum BrowserUserAgentMode { system, desktop, mobile, custom }

enum ToolCollapseMode { readOnly, all, full }

enum StatusIndicatorStyle { fullscreenRainbow, topBar }

enum FloatingModeKind {
  window,
  ball,
  voiceBall,
  fullscreen,
  resultDisplay,
  screenOcr,
}

enum ScheduleKind { once, daily, hourly, interval, cron, manual }

/// What a fired schedule does: notify only, execute the prompt in
/// chat, or remind with snooze and done actions in the Scheduler panel.
enum ScheduleAction { notify, executeInChat, reminder }

enum DeviceAccessMode { auto, normal, shizuku, root, both }

enum RootExecutionMode { auto, libsu, exec }

enum ScreenshotFormat { jpg, png }

/// Screen shown when the app starts. Last used keeps the current
/// behavior of reopening where the user left off.
enum StartScreen { lastUsed, chat, browser, extensions, market, settings }

/// How often replies include pictures, matching AndroidHarness levels.
enum ImageFrequency { none, lessOften, defaultLevel, moreOften, always }

T _enum<T extends Enum>(List<T> values, Object? name, T fallback) {
  for (final value in values) {
    if (value.name == name) return value;
  }
  return fallback;
}

bool _bool(Object? value, bool fallback) => value is bool ? value : fallback;

int _int(Object? value, int fallback, int min, int max) {
  final parsed = value is num ? value.round() : fallback;
  return parsed.clamp(min, max);
}

/// Stored text is never truncated on decode. A silent cut corrupts
/// prompts, passwords, URLs, and ids; explicit validators reject bad
/// values with a message instead.
String _string(Object? value, String fallback) =>
    value is String ? value : fallback;

/// Integer with a floor and no ceiling. Upper caps on counts, rounds,
/// retries, and sizes were invented limits, not Operit 1 or
/// AndroidHarness behavior, so they are not reapplied here.
int _intMin(Object? value, int fallback, int min) {
  final parsed = value is num ? value.round() : fallback;
  return parsed < min ? min : parsed;
}

double _doubleMin(Object? value, double fallback, double min) {
  final parsed = value is num ? value.toDouble() : fallback;
  if (!parsed.isFinite) return fallback;
  return parsed < min ? min : parsed;
}

/// Learned context limits keyed providerId:modelId. Malformed
/// entries are dropped, never guessed.
Map<String, int> _learnedContextLimits(Object? value) {
  if (value is! Map) return const <String, int>{};
  return <String, int>{
    for (final entry in value.entries)
      if (entry.key is String &&
          (entry.key as String).trim().isNotEmpty &&
          entry.value is num &&
          (entry.value as num) >= 1000)
        (entry.key as String).trim(): (entry.value as num).round(),
  };
}

Map<String, Object?> _map(Object? value) =>
    value is Map ? Map<String, Object?>.from(value) : const <String, Object?>{};

/// Validates a homepage or new-tab URL. Blank means the built-in start
/// page. Only http and https are accepted, matching Operit 1 browser
/// navigation which never loads arbitrary schemes from settings.
String? validateBrowserUrl(String raw) {
  final value = raw.trim();
  if (value.isEmpty) return null;
  final uri = Uri.tryParse(value);
  if (uri == null || !uri.hasScheme || uri.host.isEmpty) {
    return 'Enter a full URL such as https://example.com, or leave it blank for the start page.';
  }
  if (uri.scheme != 'http' && uri.scheme != 'https') {
    return 'Only http and https URLs are allowed.';
  }
  return null;
}

/// Validates a custom search template. It must contain {query}.
String? validateSearchTemplate(String raw) {
  final value = raw.trim();
  if (!value.contains('{query}')) {
    return 'The custom search URL must contain {query} where the search text goes.';
  }
  final probe = value.replaceAll('{query}', 'test');
  return validateBrowserUrl(probe);
}

/// Validates the custom su command. Operit 1 stores free text with
/// default "su". Shell metacharacters are rejected because the value
/// is executed as a command name, not a shell line.
String? validateSuCommand(String raw) {
  final value = raw.trim();
  if (value.isEmpty) return 'The su command cannot be empty.';
  if (value.length > 128) {
    return 'The su command is too long (128 characters max).';
  }
  if (RegExp(r'[;&|`$<>\n\r]').hasMatch(value)) {
    return 'The su command cannot contain shell metacharacters.';
  }
  return null;
}

class BrowserSettings {
  const BrowserSettings({
    this.homepageUrl = '',
    this.newTabUrl = '',
    this.searchEngine = BrowserSearchEngine.bing,
    this.customSearchUrl = '',
    this.javaScriptEnabled = true,
    this.cookiePolicy = BrowserCookiePolicy.acceptAll,
    this.userAgentMode = BrowserUserAgentMode.system,
    this.customUserAgent = '',
    this.desktopModeDefault = true,
    this.reloadOnUserAgentChange = true,
    this.zoomEnabled = true,
    this.downloadAskWhereToSave = false,
    this.downloadDirectory = '',
    this.clearCookiesOnExit = false,
    this.clearCacheOnExit = false,
    this.visitWebWaitSeconds = 0,
  });

  factory BrowserSettings.fromJson(Object? value) {
    final json = _map(value);
    return BrowserSettings(
      homepageUrl: _string(json['homepageUrl'], ''),
      newTabUrl: _string(json['newTabUrl'], ''),
      searchEngine: _enum(
        BrowserSearchEngine.values,
        json['searchEngine'],
        BrowserSearchEngine.bing,
      ),
      customSearchUrl: _string(json['customSearchUrl'], ''),
      javaScriptEnabled: _bool(json['javaScriptEnabled'], true),
      cookiePolicy: _enum(
        BrowserCookiePolicy.values,
        json['cookiePolicy'],
        BrowserCookiePolicy.acceptAll,
      ),
      userAgentMode: _enum(
        BrowserUserAgentMode.values,
        json['userAgentMode'],
        BrowserUserAgentMode.system,
      ),
      customUserAgent: _string(json['customUserAgent'], ''),
      desktopModeDefault: _bool(json['desktopModeDefault'], true),
      reloadOnUserAgentChange: _bool(json['reloadOnUserAgentChange'], true),
      zoomEnabled: _bool(json['zoomEnabled'], true),
      downloadAskWhereToSave: _bool(json['downloadAskWhereToSave'], false),
      downloadDirectory: _string(json['downloadDirectory'], ''),
      clearCookiesOnExit: _bool(json['clearCookiesOnExit'], false),
      clearCacheOnExit: _bool(json['clearCacheOnExit'], false),
      visitWebWaitSeconds: _int(json['visitWebWaitSeconds'], 0, 0, 10),
    );
  }

  final String homepageUrl;
  final String newTabUrl;
  final BrowserSearchEngine searchEngine;
  final String customSearchUrl;
  final bool javaScriptEnabled;
  final BrowserCookiePolicy cookiePolicy;
  final BrowserUserAgentMode userAgentMode;
  final String customUserAgent;
  final bool desktopModeDefault;

  /// Reload the tab after desktop mode or user agent changes, so
  /// the page the user is looking at matches the new identity.
  /// Agent tools can override per call with their reload parameter.
  final bool reloadOnUserAgentChange;
  final bool zoomEnabled;
  final bool downloadAskWhereToSave;
  final String downloadDirectory;
  final bool clearCookiesOnExit;
  final bool clearCacheOnExit;

  /// Operit 1 visit_web_wait_seconds: slider 0 to 10, step 1, 0 means
  /// return immediately after the page loads.
  final int visitWebWaitSeconds;

  /// Builds the search URL for [query] from the selected engine.
  String searchUrl(String query) {
    final encoded = Uri.encodeQueryComponent(query);
    return switch (searchEngine) {
      BrowserSearchEngine.bing => 'https://www.bing.com/search?q=$encoded',
      BrowserSearchEngine.google => 'https://www.google.com/search?q=$encoded',
      BrowserSearchEngine.duckduckgo => 'https://duckduckgo.com/?q=$encoded',
      BrowserSearchEngine.brave => 'https://search.brave.com/search?q=$encoded',
      BrowserSearchEngine.yandex => 'https://yandex.com/search/?text=$encoded',
      BrowserSearchEngine.baidu => 'https://www.baidu.com/s?wd=$encoded',
      BrowserSearchEngine.custom =>
        customSearchUrl.trim().isEmpty ||
                validateSearchTemplate(customSearchUrl) != null
            ? 'https://www.bing.com/search?q=$encoded'
            : customSearchUrl.trim().replaceAll('{query}', encoded),
    };
  }

  BrowserSettings copyWith({
    String? homepageUrl,
    String? newTabUrl,
    BrowserSearchEngine? searchEngine,
    String? customSearchUrl,
    bool? javaScriptEnabled,
    BrowserCookiePolicy? cookiePolicy,
    BrowserUserAgentMode? userAgentMode,
    String? customUserAgent,
    bool? desktopModeDefault,
    bool? reloadOnUserAgentChange,
    bool? zoomEnabled,
    bool? downloadAskWhereToSave,
    String? downloadDirectory,
    bool? clearCookiesOnExit,
    bool? clearCacheOnExit,
    int? visitWebWaitSeconds,
  }) {
    return BrowserSettings(
      homepageUrl: homepageUrl ?? this.homepageUrl,
      newTabUrl: newTabUrl ?? this.newTabUrl,
      searchEngine: searchEngine ?? this.searchEngine,
      customSearchUrl: customSearchUrl ?? this.customSearchUrl,
      javaScriptEnabled: javaScriptEnabled ?? this.javaScriptEnabled,
      cookiePolicy: cookiePolicy ?? this.cookiePolicy,
      userAgentMode: userAgentMode ?? this.userAgentMode,
      customUserAgent: customUserAgent ?? this.customUserAgent,
      desktopModeDefault: desktopModeDefault ?? this.desktopModeDefault,
      reloadOnUserAgentChange:
          reloadOnUserAgentChange ?? this.reloadOnUserAgentChange,
      zoomEnabled: zoomEnabled ?? this.zoomEnabled,
      downloadAskWhereToSave:
          downloadAskWhereToSave ?? this.downloadAskWhereToSave,
      downloadDirectory: downloadDirectory ?? this.downloadDirectory,
      clearCookiesOnExit: clearCookiesOnExit ?? this.clearCookiesOnExit,
      clearCacheOnExit: clearCacheOnExit ?? this.clearCacheOnExit,
      visitWebWaitSeconds: (visitWebWaitSeconds ?? this.visitWebWaitSeconds)
          .clamp(0, 10),
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'homepageUrl': homepageUrl,
    'newTabUrl': newTabUrl,
    'searchEngine': searchEngine.name,
    'customSearchUrl': customSearchUrl,
    'javaScriptEnabled': javaScriptEnabled,
    'cookiePolicy': cookiePolicy.name,
    'userAgentMode': userAgentMode.name,
    'customUserAgent': customUserAgent,
    'desktopModeDefault': desktopModeDefault,
    'reloadOnUserAgentChange': reloadOnUserAgentChange,
    'zoomEnabled': zoomEnabled,
    'downloadAskWhereToSave': downloadAskWhereToSave,
    'downloadDirectory': downloadDirectory,
    'clearCookiesOnExit': clearCookiesOnExit,
    'clearCacheOnExit': clearCacheOnExit,
    'visitWebWaitSeconds': visitWebWaitSeconds,
  };
}

/// DisplayPreferencesManager keys plus notification channel choices.
class DisplaySettings {
  const DisplaySettings({
    this.showFpsCounter = false,
    this.enableReplyNotification = true,
    this.enableReplyNotificationSound = false,
    this.enableReplyNotificationVibration = false,
    this.notifyOnlyWhenBackground = true,
    this.runErrorNotifications = true,
    this.runResultNotifications = true,
    this.enableNavigationAnimation = true,
    this.startWithNewChat = false,
    this.keepScreenOnWhileOutputting = true,
    this.enableBackgroundKeepAlive = false,
    this.enableExperimentalVirtualDisplay = true,
    this.hideRuntimeTaskView = false,
    this.screenshotFormat = ScreenshotFormat.jpg,
    this.screenshotQuality = 75,
    this.screenshotScalePercent = 75,
    this.virtualDisplayBitrateKbps = 3000,
    this.toolCollapseMode = ToolCollapseMode.all,
    this.statusIndicatorStyle = StatusIndicatorStyle.topBar,
    this.keepThinkingCollapsed = true,
    this.tipsWhileAgentWorks = false,
    this.startScreen = StartScreen.lastUsed,
  });

  factory DisplaySettings.fromJson(Object? value) {
    final json = _map(value);
    return DisplaySettings(
      showFpsCounter: _bool(json['showFpsCounter'], false),
      enableReplyNotification: _bool(json['enableReplyNotification'], true),
      enableReplyNotificationSound: _bool(
        json['enableReplyNotificationSound'],
        false,
      ),
      enableReplyNotificationVibration: _bool(
        json['enableReplyNotificationVibration'],
        false,
      ),
      notifyOnlyWhenBackground: _bool(json['notifyOnlyWhenBackground'], true),
      runErrorNotifications: _bool(json['runErrorNotifications'], true),
      runResultNotifications: _bool(json['runResultNotifications'], true),
      enableNavigationAnimation: _bool(json['enableNavigationAnimation'], true),
      startWithNewChat: _bool(json['startWithNewChat'], false),
      keepScreenOnWhileOutputting: _bool(
        json['keepScreenOnWhileOutputting'],
        true,
      ),
      enableBackgroundKeepAlive: _bool(
        json['enableBackgroundKeepAlive'],
        false,
      ),
      enableExperimentalVirtualDisplay: _bool(
        json['enableExperimentalVirtualDisplay'],
        true,
      ),
      hideRuntimeTaskView: _bool(json['hideRuntimeTaskView'], false),
      screenshotFormat: _enum(
        ScreenshotFormat.values,
        json['screenshotFormat'],
        ScreenshotFormat.jpg,
      ),
      screenshotQuality: _int(json['screenshotQuality'], 75, 10, 100),
      screenshotScalePercent: _int(json['screenshotScalePercent'], 75, 25, 100),
      virtualDisplayBitrateKbps: _int(
        json['virtualDisplayBitrateKbps'],
        3000,
        500,
        20000,
      ),
      toolCollapseMode: _enum(
        ToolCollapseMode.values,
        json['toolCollapseMode'],
        ToolCollapseMode.all,
      ),
      statusIndicatorStyle: _enum(
        StatusIndicatorStyle.values,
        json['statusIndicatorStyle'],
        StatusIndicatorStyle.topBar,
      ),
      keepThinkingCollapsed: _bool(json['keepThinkingCollapsed'], true),
      tipsWhileAgentWorks: _bool(json['tipsWhileAgentWorks'], false),
      startScreen: _enum(
        StartScreen.values,
        json['startScreen'],
        StartScreen.lastUsed,
      ),
    );
  }

  final bool showFpsCounter;
  final bool enableReplyNotification;
  final bool enableReplyNotificationSound;
  final bool enableReplyNotificationVibration;
  final bool notifyOnlyWhenBackground;
  final bool runErrorNotifications;
  final bool runResultNotifications;
  final bool enableNavigationAnimation;
  final bool startWithNewChat;
  final bool keepScreenOnWhileOutputting;
  final bool enableBackgroundKeepAlive;
  final bool enableExperimentalVirtualDisplay;
  final bool hideRuntimeTaskView;
  final ScreenshotFormat screenshotFormat;
  final int screenshotQuality;
  final int screenshotScalePercent;
  final int virtualDisplayBitrateKbps;
  final ToolCollapseMode toolCollapseMode;
  final StatusIndicatorStyle statusIndicatorStyle;

  /// Thinking details stay collapsed until tapped. Default on,
  /// matching AndroidHarness. The activity animation stays visible.
  final bool keepThinkingCollapsed;

  /// Show a short feature tip while a task runs. Default off.
  final bool tipsWhileAgentWorks;

  /// Screen shown at startup. Default last used.
  final StartScreen startScreen;

  DisplaySettings copyWith({
    bool? showFpsCounter,
    bool? enableReplyNotification,
    bool? enableReplyNotificationSound,
    bool? enableReplyNotificationVibration,
    bool? notifyOnlyWhenBackground,
    bool? runErrorNotifications,
    bool? runResultNotifications,
    bool? enableNavigationAnimation,
    bool? startWithNewChat,
    bool? keepScreenOnWhileOutputting,
    bool? enableBackgroundKeepAlive,
    bool? enableExperimentalVirtualDisplay,
    bool? hideRuntimeTaskView,
    ScreenshotFormat? screenshotFormat,
    int? screenshotQuality,
    int? screenshotScalePercent,
    int? virtualDisplayBitrateKbps,
    ToolCollapseMode? toolCollapseMode,
    StatusIndicatorStyle? statusIndicatorStyle,
    bool? keepThinkingCollapsed,
    bool? tipsWhileAgentWorks,
    StartScreen? startScreen,
  }) {
    return DisplaySettings(
      showFpsCounter: showFpsCounter ?? this.showFpsCounter,
      enableReplyNotification:
          enableReplyNotification ?? this.enableReplyNotification,
      enableReplyNotificationSound:
          enableReplyNotificationSound ?? this.enableReplyNotificationSound,
      enableReplyNotificationVibration:
          enableReplyNotificationVibration ??
          this.enableReplyNotificationVibration,
      notifyOnlyWhenBackground:
          notifyOnlyWhenBackground ?? this.notifyOnlyWhenBackground,
      runErrorNotifications:
          runErrorNotifications ?? this.runErrorNotifications,
      runResultNotifications:
          runResultNotifications ?? this.runResultNotifications,
      enableNavigationAnimation:
          enableNavigationAnimation ?? this.enableNavigationAnimation,
      startWithNewChat: startWithNewChat ?? this.startWithNewChat,
      keepScreenOnWhileOutputting:
          keepScreenOnWhileOutputting ?? this.keepScreenOnWhileOutputting,
      enableBackgroundKeepAlive:
          enableBackgroundKeepAlive ?? this.enableBackgroundKeepAlive,
      enableExperimentalVirtualDisplay:
          enableExperimentalVirtualDisplay ??
          this.enableExperimentalVirtualDisplay,
      hideRuntimeTaskView: hideRuntimeTaskView ?? this.hideRuntimeTaskView,
      screenshotFormat: screenshotFormat ?? this.screenshotFormat,
      screenshotQuality: (screenshotQuality ?? this.screenshotQuality).clamp(
        10,
        100,
      ),
      screenshotScalePercent:
          (screenshotScalePercent ?? this.screenshotScalePercent).clamp(
            25,
            100,
          ),
      virtualDisplayBitrateKbps:
          (virtualDisplayBitrateKbps ?? this.virtualDisplayBitrateKbps).clamp(
            500,
            20000,
          ),
      toolCollapseMode: toolCollapseMode ?? this.toolCollapseMode,
      statusIndicatorStyle: statusIndicatorStyle ?? this.statusIndicatorStyle,
      keepThinkingCollapsed:
          keepThinkingCollapsed ?? this.keepThinkingCollapsed,
      tipsWhileAgentWorks: tipsWhileAgentWorks ?? this.tipsWhileAgentWorks,
      startScreen: startScreen ?? this.startScreen,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'showFpsCounter': showFpsCounter,
    'enableReplyNotification': enableReplyNotification,
    'enableReplyNotificationSound': enableReplyNotificationSound,
    'enableReplyNotificationVibration': enableReplyNotificationVibration,
    'notifyOnlyWhenBackground': notifyOnlyWhenBackground,
    'runErrorNotifications': runErrorNotifications,
    'runResultNotifications': runResultNotifications,
    'enableNavigationAnimation': enableNavigationAnimation,
    'startWithNewChat': startWithNewChat,
    'keepScreenOnWhileOutputting': keepScreenOnWhileOutputting,
    'enableBackgroundKeepAlive': enableBackgroundKeepAlive,
    'enableExperimentalVirtualDisplay': enableExperimentalVirtualDisplay,
    'hideRuntimeTaskView': hideRuntimeTaskView,
    'screenshotFormat': screenshotFormat.name,
    'screenshotQuality': screenshotQuality,
    'screenshotScalePercent': screenshotScalePercent,
    'virtualDisplayBitrateKbps': virtualDisplayBitrateKbps,
    'toolCollapseMode': toolCollapseMode.name,
    'statusIndicatorStyle': statusIndicatorStyle.name,
    'keepThinkingCollapsed': keepThinkingCollapsed,
    'tipsWhileAgentWorks': tipsWhileAgentWorks,
    'startScreen': startScreen.name,
  };
}

class AccessibilitySettings {
  const AccessibilitySettings({
    this.uiAccessibilityMode = false,
    this.readableStepsFirst = true,
    this.cautiousAutoClick = false,
    this.largeTouchTargets = false,
  });

  factory AccessibilitySettings.fromJson(Object? value) {
    final json = _map(value);
    return AccessibilitySettings(
      uiAccessibilityMode: _bool(json['uiAccessibilityMode'], false),
      readableStepsFirst: _bool(json['readableStepsFirst'], true),
      cautiousAutoClick: _bool(json['cautiousAutoClick'], false),
      largeTouchTargets: _bool(json['largeTouchTargets'], false),
    );
  }

  /// Operit 1 ui_accessibility_mode: optimizes UI automation for
  /// TalkBack users, readable operation steps first, cautious
  /// auto-click. The two sub-options below are its documented parts,
  /// exposed separately so each can be set on its own.
  final bool uiAccessibilityMode;
  final bool readableStepsFirst;
  final bool cautiousAutoClick;
  final bool largeTouchTargets;

  AccessibilitySettings copyWith({
    bool? uiAccessibilityMode,
    bool? readableStepsFirst,
    bool? cautiousAutoClick,
    bool? largeTouchTargets,
  }) {
    return AccessibilitySettings(
      uiAccessibilityMode: uiAccessibilityMode ?? this.uiAccessibilityMode,
      readableStepsFirst: readableStepsFirst ?? this.readableStepsFirst,
      cautiousAutoClick: cautiousAutoClick ?? this.cautiousAutoClick,
      largeTouchTargets: largeTouchTargets ?? this.largeTouchTargets,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'uiAccessibilityMode': uiAccessibilityMode,
    'readableStepsFirst': readableStepsFirst,
    'cautiousAutoClick': cautiousAutoClick,
    'largeTouchTargets': largeTouchTargets,
  };
}

class FloatingSettings {
  const FloatingSettings({
    this.defaultMode = FloatingModeKind.ball,
    this.ballSizeDp = 56,
    this.snapToEdge = true,
    this.saveWindowState = true,
    this.timeoutMs = 30000,
    this.keepIfExists = true,
    this.widgetTitle = 'Operit 3',
    this.widgetSubtitle = 'Floating chat and screen OCR',
    this.widgetMode = FloatingModeKind.ball,
    this.savedX,
    this.savedY,
    this.savedWidth = 0,
    this.savedHeight = 0,
  });

  factory FloatingSettings.fromJson(Object? value) {
    final json = _map(value);
    return FloatingSettings(
      defaultMode: _enum(
        FloatingModeKind.values,
        json['defaultMode'],
        FloatingModeKind.ball,
      ),
      ballSizeDp: _intMin(json['ballSizeDp'], 56, 40),
      snapToEdge: _bool(json['snapToEdge'], true),
      saveWindowState: _bool(json['saveWindowState'], true),
      timeoutMs: _intMin(json['timeoutMs'], 30000, 1000),
      keepIfExists: _bool(json['keepIfExists'], true),
      widgetTitle: _string(json['widgetTitle'], 'Operit 3'),
      widgetSubtitle: _string(
        json['widgetSubtitle'],
        'Floating chat and screen OCR',
      ),
      widgetMode: _enum(
        FloatingModeKind.values,
        json['widgetMode'],
        FloatingModeKind.ball,
      ),
      savedX: json['savedX'] is num ? (json['savedX'] as num).toDouble() : null,
      savedY: json['savedY'] is num ? (json['savedY'] as num).toDouble() : null,
      savedWidth: _intMin(json['savedWidth'], 0, 0).toDouble(),
      savedHeight: _intMin(json['savedHeight'], 0, 0).toDouble(),
    );
  }

  final FloatingModeKind defaultMode;
  final int ballSizeDp;
  final bool snapToEdge;
  final bool saveWindowState;
  final int timeoutMs;
  final bool keepIfExists;
  final String widgetTitle;
  final String widgetSubtitle;
  final FloatingModeKind widgetMode;

  /// Last floating window position and size, restored on start when
  /// save window state is on.
  final double? savedX;
  final double? savedY;
  final double savedWidth;
  final double savedHeight;

  /// Operit 1 initial mode name for the floating service.
  static String initialModeName(FloatingModeKind mode) => switch (mode) {
    FloatingModeKind.window => 'WINDOW',
    FloatingModeKind.ball => 'BALL',
    FloatingModeKind.voiceBall => 'VOICE_BALL',
    FloatingModeKind.fullscreen => 'FULLSCREEN',
    FloatingModeKind.resultDisplay => 'RESULT_DISPLAY',
    FloatingModeKind.screenOcr => 'SCREEN_OCR',
  };

  FloatingSettings copyWith({
    FloatingModeKind? defaultMode,
    int? ballSizeDp,
    bool? snapToEdge,
    bool? saveWindowState,
    int? timeoutMs,
    bool? keepIfExists,
    String? widgetTitle,
    String? widgetSubtitle,
    FloatingModeKind? widgetMode,
    double? savedX,
    double? savedY,
    double? savedWidth,
    double? savedHeight,
  }) {
    return FloatingSettings(
      defaultMode: defaultMode ?? this.defaultMode,
      ballSizeDp: (ballSizeDp ?? this.ballSizeDp) < 40
          ? 40
          : (ballSizeDp ?? this.ballSizeDp),
      snapToEdge: snapToEdge ?? this.snapToEdge,
      saveWindowState: saveWindowState ?? this.saveWindowState,
      timeoutMs: (timeoutMs ?? this.timeoutMs) < 1000
          ? 1000
          : (timeoutMs ?? this.timeoutMs),
      keepIfExists: keepIfExists ?? this.keepIfExists,
      widgetTitle: widgetTitle ?? this.widgetTitle,
      widgetSubtitle: widgetSubtitle ?? this.widgetSubtitle,
      widgetMode: widgetMode ?? this.widgetMode,
      savedX: savedX ?? this.savedX,
      savedY: savedY ?? this.savedY,
      savedWidth: savedWidth ?? this.savedWidth,
      savedHeight: savedHeight ?? this.savedHeight,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'defaultMode': defaultMode.name,
    'ballSizeDp': ballSizeDp,
    'snapToEdge': snapToEdge,
    'saveWindowState': saveWindowState,
    'timeoutMs': timeoutMs,
    'keepIfExists': keepIfExists,
    'widgetTitle': widgetTitle,
    'widgetSubtitle': widgetSubtitle,
    'widgetMode': widgetMode.name,
    'savedX': savedX,
    'savedY': savedY,
    'savedWidth': savedWidth,
    'savedHeight': savedHeight,
  };
}

class ScheduledAutomation {
  const ScheduledAutomation({
    required this.id,
    required this.title,
    required this.prompt,
    this.kind = ScheduleKind.daily,
    this.hour = 9,
    this.minute = 0,
    this.enabled = true,
    this.lastFiredAtMs = 0,
    this.createdAtMs = 0,
    this.action = ScheduleAction.notify,
    this.snoozedUntilMs = 0,
    this.doneAtMs = 0,
    this.intervalSeconds = 3600,
    this.cron = '',
    this.exact = true,
    this.missedPolicy = 'catch_up_once',
    this.maxCatchUp = 10,
    this.retryCount = 0,
    this.retryDelaySeconds = 60,
    this.openApp = false,
    this.floating = false,
    this.notifyReply = true,
  });

  factory ScheduledAutomation.fromJson(Object? value) {
    final json = _map(value);
    return ScheduledAutomation(
      id: _string(json['id'], ''),
      title: _string(json['title'], ''),
      prompt: _string(json['prompt'], ''),
      kind: _enum(ScheduleKind.values, json['kind'], ScheduleKind.daily),
      hour: _int(json['hour'], 9, 0, 23),
      minute: _int(json['minute'], 0, 0, 59),
      enabled: _bool(json['enabled'], true),
      lastFiredAtMs: _int(json['lastFiredAtMs'], 0, 0, 1 << 62),
      createdAtMs: _int(json['createdAtMs'], 0, 0, 1 << 62),
      action: _enum(
        ScheduleAction.values,
        json['action'],
        ScheduleAction.notify,
      ),
      snoozedUntilMs: _int(json['snoozedUntilMs'], 0, 0, 1 << 62),
      doneAtMs: _int(json['doneAtMs'], 0, 0, 1 << 62),
      intervalSeconds: _int(json['intervalSeconds'], 3600, 5, 1 << 40),
      cron: _string(json['cron'], ''),
      exact: _bool(json['exact'], true),
      missedPolicy: _string(json['missedPolicy'], 'catch_up_once'),
      maxCatchUp: _intMin(json['maxCatchUp'], 10, 1),
      retryCount: _intMin(json['retryCount'], 0, 0),
      retryDelaySeconds: _int(json['retryDelaySeconds'], 60, 5, 1 << 40),
      openApp: _bool(json['openApp'], false),
      floating: _bool(json['floating'], false),
      notifyReply: _bool(json['notifyReply'], true),
    );
  }

  final String id;
  final String title;
  final String prompt;
  final ScheduleKind kind;
  final int hour;
  final int minute;
  final bool enabled;
  final int lastFiredAtMs;
  final int createdAtMs;
  final ScheduleAction action;

  /// Reminder snooze: not due again until this time, then due once.
  final int snoozedUntilMs;

  /// Last time the user marked this schedule done in the panel.
  final int doneAtMs;

  /// Interval kind period in seconds, 5 or more, no upper cap.
  final int intervalSeconds;

  /// Cron kind expression, minute hour day month weekday.
  final String cron;

  /// Exact alarm when Android allows it, inexact allow-while-idle otherwise.
  final bool exact;

  /// catch_up_once, catch_up_all or skip for slots missed while off.
  final String missedPolicy;
  final int maxCatchUp;

  /// Delivery retries, 0 means retry until acknowledged.
  final int retryCount;
  final int retryDelaySeconds;
  final bool openApp;
  final bool floating;
  final bool notifyReply;

  /// Next fire time after [now], or null for manual and disabled and
  /// already fired once schedules. Daily and hourly never double-send:
  /// a slot at or before lastFiredAtMs is skipped.
  DateTime? nextFireAfter(DateTime now) {
    if (!enabled || kind == ScheduleKind.manual) return null;
    final lastFired = DateTime.fromMillisecondsSinceEpoch(lastFiredAtMs);
    switch (kind) {
      case ScheduleKind.once:
        final at = DateTime(now.year, now.month, now.day, hour, minute);
        final candidate = at.isAfter(now)
            ? at
            : at.add(const Duration(days: 1));
        if (lastFiredAtMs > 0) return null;
        return candidate;
      case ScheduleKind.daily:
        var candidate = DateTime(now.year, now.month, now.day, hour, minute);
        if (!candidate.isAfter(now) || !candidate.isAfter(lastFired)) {
          candidate = candidate.add(const Duration(days: 1));
        }
        return candidate;
      case ScheduleKind.hourly:
        var candidate = DateTime(
          now.year,
          now.month,
          now.day,
          now.hour,
          minute,
        );
        if (!candidate.isAfter(now) || !candidate.isAfter(lastFired)) {
          candidate = candidate.add(const Duration(hours: 1));
        }
        return candidate;
      case ScheduleKind.interval:
        final base = lastFiredAtMs > 0
            ? lastFired
            : DateTime.fromMillisecondsSinceEpoch(createdAtMs);
        var candidate = base.add(Duration(seconds: intervalSeconds));
        while (!candidate.isAfter(now)) {
          candidate = candidate.add(Duration(seconds: intervalSeconds));
        }
        return candidate;
      case ScheduleKind.cron:
        // Native exact alarms own cron firing. Dart only displays it.
        return null;
      case ScheduleKind.manual:
        return null;
    }
  }

  /// True when this schedule is due at [now] and has not fired for
  /// the current slot yet.
  bool isDue(DateTime now) {
    if (!enabled || kind == ScheduleKind.manual) return false;
    if (snoozedUntilMs > 0) {
      // Snoozed reminder: due when the snooze ends, once, until fired
      // or marked done after that.
      return now.millisecondsSinceEpoch >= snoozedUntilMs &&
          lastFiredAtMs < snoozedUntilMs &&
          doneAtMs < snoozedUntilMs;
    }
    final slot = switch (kind) {
      ScheduleKind.once => DateTime(now.year, now.month, now.day, hour, minute),
      ScheduleKind.daily => DateTime(
        now.year,
        now.month,
        now.day,
        hour,
        minute,
      ),
      ScheduleKind.hourly => DateTime(
        now.year,
        now.month,
        now.day,
        now.hour,
        minute,
      ),
      ScheduleKind.interval => DateTime.fromMillisecondsSinceEpoch(
        (lastFiredAtMs > 0 ? lastFiredAtMs : createdAtMs) +
            intervalSeconds * 1000,
      ),
      ScheduleKind.cron => now.add(const Duration(days: 36500)),
      ScheduleKind.manual => now,
    };
    if (now.isBefore(slot)) return false;
    return lastFiredAtMs < slot.millisecondsSinceEpoch;
  }

  ScheduledAutomation copyWith({
    String? title,
    String? prompt,
    ScheduleKind? kind,
    int? hour,
    int? minute,
    bool? enabled,
    int? lastFiredAtMs,
    ScheduleAction? action,
    int? snoozedUntilMs,
    int? doneAtMs,
    int? intervalSeconds,
    String? cron,
    bool? exact,
    String? missedPolicy,
    int? maxCatchUp,
    int? retryCount,
    int? retryDelaySeconds,
    bool? openApp,
    bool? floating,
    bool? notifyReply,
  }) {
    return ScheduledAutomation(
      id: id,
      title: title ?? this.title,
      prompt: prompt ?? this.prompt,
      kind: kind ?? this.kind,
      hour: (hour ?? this.hour).clamp(0, 23),
      minute: (minute ?? this.minute).clamp(0, 59),
      enabled: enabled ?? this.enabled,
      lastFiredAtMs: lastFiredAtMs ?? this.lastFiredAtMs,
      createdAtMs: createdAtMs,
      action: action ?? this.action,
      snoozedUntilMs: snoozedUntilMs ?? this.snoozedUntilMs,
      doneAtMs: doneAtMs ?? this.doneAtMs,
      intervalSeconds: intervalSeconds ?? this.intervalSeconds,
      cron: cron ?? this.cron,
      exact: exact ?? this.exact,
      missedPolicy: missedPolicy ?? this.missedPolicy,
      maxCatchUp: maxCatchUp ?? this.maxCatchUp,
      retryCount: retryCount ?? this.retryCount,
      retryDelaySeconds: retryDelaySeconds ?? this.retryDelaySeconds,
      openApp: openApp ?? this.openApp,
      floating: floating ?? this.floating,
      notifyReply: notifyReply ?? this.notifyReply,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'id': id,
    'title': title,
    'prompt': prompt,
    'kind': kind.name,
    'hour': hour,
    'minute': minute,
    'enabled': enabled,
    'lastFiredAtMs': lastFiredAtMs,
    'createdAtMs': createdAtMs,
    'action': action.name,
    'snoozedUntilMs': snoozedUntilMs,
    'doneAtMs': doneAtMs,
    'intervalSeconds': intervalSeconds,
    'cron': cron,
    'exact': exact,
    'missedPolicy': missedPolicy,
    'maxCatchUp': maxCatchUp,
    'retryCount': retryCount,
    'retryDelaySeconds': retryDelaySeconds,
    'openApp': openApp,
    'floating': floating,
    'notifyReply': notifyReply,
  };
}

class DeviceSettings {
  const DeviceSettings({
    this.accessMode = DeviceAccessMode.auto,
    this.autoFallback = true,
    this.rootExecutionMode = RootExecutionMode.auto,
    this.customSuCommand = 'su',
    this.rootScope = 'unlimited',
  });

  factory DeviceSettings.fromJson(Object? value) {
    final json = _map(value);
    final scope = _string(json['rootScope'], 'unlimited');
    final scopeVersion = json['rootScopeVersion'];
    return DeviceSettings(
      accessMode: _enum(
        DeviceAccessMode.values,
        json['accessMode'],
        DeviceAccessMode.auto,
      ),
      autoFallback: _bool(json['autoFallback'], true),
      rootExecutionMode: _enum(
        RootExecutionMode.values,
        json['rootExecutionMode'],
        RootExecutionMode.auto,
      ),
      customSuCommand: _string(json['customSuCommand'], 'su'),
      // Unlimited is the default. A stored pre-v3 'session' was the old
      // forced default, not a user choice, so it migrates to unlimited.
      // Narrower scopes apply only when the user explicitly picks them.
      rootScope:
          const <String>{
            'unlimited',
            'session',
            'chat',
            'action',
            'projects',
          }.contains(scope)
          ? (scope == 'session' && scopeVersion != 3 ? 'unlimited' : scope)
          : 'unlimited',
    );
  }

  final DeviceAccessMode accessMode;
  final bool autoFallback;
  final RootExecutionMode rootExecutionMode;
  final String customSuCommand;

  /// Root scope: unlimited by default. Narrower scopes (one app session,
  /// one chat, one action, allowed projects) are optional user choices.
  final String rootScope;

  DeviceSettings copyWith({
    DeviceAccessMode? accessMode,
    bool? autoFallback,
    RootExecutionMode? rootExecutionMode,
    String? customSuCommand,
    String? rootScope,
  }) {
    return DeviceSettings(
      accessMode: accessMode ?? this.accessMode,
      autoFallback: autoFallback ?? this.autoFallback,
      rootExecutionMode: rootExecutionMode ?? this.rootExecutionMode,
      customSuCommand: customSuCommand ?? this.customSuCommand,
      rootScope: rootScope ?? this.rootScope,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'accessMode': accessMode.name,
    'autoFallback': autoFallback,
    'rootExecutionMode': rootExecutionMode.name,
    'customSuCommand': customSuCommand,
    'rootScope': rootScope,
    'rootScopeVersion': 3,
  };
}

/// Custom system prompt, chat instructions, and context summary rules.

/// Per-chat override of the global chat instructions.
/// Mode keep appends [text] after the global instructions, replace
/// uses [text] instead of them, off sends no chat instructions in
/// that chat. Chats without an entry keep the global instructions.
class ChatInstructionOverride {
  const ChatInstructionOverride({this.mode = 'keep', this.text = ''});

  static const List<String> modes = <String>['keep', 'replace', 'off'];

  factory ChatInstructionOverride.fromJson(Object? value) {
    final json = _map(value);
    final mode = _string(json['mode'], 'keep');
    return ChatInstructionOverride(
      mode: modes.contains(mode) ? mode : 'keep',
      text: _string(json['text'], ''),
    );
  }

  final String mode;
  final String text;

  ChatInstructionOverride copyWith({String? mode, String? text}) =>
      ChatInstructionOverride(
        mode: modes.contains(mode) ? mode! : this.mode,
        text: text ?? this.text,
      );

  Map<String, Object?> toJson() => <String, Object?>{
    'mode': mode,
    'text': text,
  };
}

Map<String, ChatInstructionOverride> _chatInstructionOverrides(Object? value) {
  final json = _map(value);
  return <String, ChatInstructionOverride>{
    for (final entry in json.entries)
      if (entry.key.trim().isNotEmpty)
        entry.key: ChatInstructionOverride.fromJson(entry.value),
  };
}

class PromptSettings {
  const PromptSettings({
    this.customSystemPromptTemplate = '',
    this.chatInstructions = '',
    this.personalizationEnabled = true,
    this.activePromptName = '',
    this.enableSummaryByMessageCount = true,
    this.summaryMessageCountThreshold = 16,
    this.customSummaryRules = '',
    this.dialogueReviewEnabled = true,
    this.dialogueReviewTitle = '',
    this.maxImageHistoryUserTurns = 2,
    this.maxMediaHistoryUserTurns = 1,
    this.autoCompactPercent = 85,
    this.autoCompactAbsoluteTokens = 0,
    this.overflowLearningEnabled = true,
    this.reviewSummaryBeforeApply = false,
    this.pinnedInstructions = '',
    this.taskBudgetTokens = 0,
    this.taskBudgetCostUsd = 0,
    this.taskBudgetMinutes = 0,
    this.learnedContextLimits = const <String, int>{},
    this.imageFrequency = ImageFrequency.defaultLevel,
    this.chatInstructionOverrides =
        const <String, ChatInstructionOverride>{},
  });

  factory PromptSettings.fromJson(Object? value) {
    final json = _map(value);
    return PromptSettings(
      customSystemPromptTemplate: _string(
        json['customSystemPromptTemplate'],
        '',
      ),
      chatInstructions: _string(json['chatInstructions'], ''),
      personalizationEnabled: _bool(json['personalizationEnabled'], true),
      activePromptName: _string(json['activePromptName'], ''),
      enableSummaryByMessageCount: _bool(
        json['enableSummaryByMessageCount'],
        true,
      ),
      summaryMessageCountThreshold: _intMin(
        json['summaryMessageCountThreshold'],
        16,
        1,
      ),
      customSummaryRules: _string(json['customSummaryRules'], ''),
      dialogueReviewEnabled: _bool(json['dialogueReviewEnabled'], true),
      dialogueReviewTitle: _string(json['dialogueReviewTitle'], ''),
      maxImageHistoryUserTurns: _intMin(json['maxImageHistoryUserTurns'], 2, 0),
      maxMediaHistoryUserTurns: _intMin(json['maxMediaHistoryUserTurns'], 1, 0),
      autoCompactPercent: _int(json['autoCompactPercent'], 85, 1, 100),
      autoCompactAbsoluteTokens: _intMin(
        json['autoCompactAbsoluteTokens'],
        0,
        0,
      ),
      overflowLearningEnabled: _bool(json['overflowLearningEnabled'], true),
      reviewSummaryBeforeApply: _bool(json['reviewSummaryBeforeApply'], false),
      pinnedInstructions: _string(json['pinnedInstructions'], ''),
      taskBudgetTokens: _intMin(json['taskBudgetTokens'], 0, 0),
      taskBudgetCostUsd: _doubleMin(json['taskBudgetCostUsd'], 0, 0),
      taskBudgetMinutes: _intMin(json['taskBudgetMinutes'], 0, 0),
      learnedContextLimits: _learnedContextLimits(
        json['learnedContextLimits'],
      ),
      imageFrequency: _enum(
        ImageFrequency.values,
        json['imageFrequency'],
        ImageFrequency.defaultLevel,
      ),
      chatInstructionOverrides: _chatInstructionOverrides(
        json['chatInstructionOverrides'],
      ),
    );
  }

  /// Operit 1 CUSTOM_SYSTEM_PROMPT_TEMPLATE. Blank keeps the built-in
  /// template. Placeholders the built-in template uses keep working
  /// because Rust replaces the introduction section the same way.
  final String customSystemPromptTemplate;

  /// AndroidHarness chatInstructions, no length cap.
  final String chatInstructions;
  final bool personalizationEnabled;
  final String activePromptName;
  final bool enableSummaryByMessageCount;
  final int summaryMessageCountThreshold;
  final String customSummaryRules;
  final bool dialogueReviewEnabled;
  final String dialogueReviewTitle;
  final int maxImageHistoryUserTurns;
  final int maxMediaHistoryUserTurns;

  /// Auto-compact percent threshold. The earlier of this and the
  /// model summary ratio wins. Default 85.
  final int autoCompactPercent;

  /// Auto-compact absolute token threshold, 0 is off. Presets match
  /// AndroidHarness: 250000, 350000, 1000000.
  final int autoCompactAbsoluteTokens;

  /// Learn a lower context window from provider rejections.
  final bool overflowLearningEnabled;

  /// Hold generated summaries for edit and approval before applying.
  final bool reviewSummaryBeforeApply;

  /// Instructions in every system prompt, immune to compaction.
  final String pinnedInstructions;

  /// Per-task budgets, 0 is off for each.
  final int taskBudgetTokens;
  final double taskBudgetCostUsd;
  final int taskBudgetMinutes;

  /// Learned context limits by providerId:modelId, written by
  /// overflow learning. Reset clears every entry.
  final Map<String, int> learnedContextLimits;

  /// How often replies include pictures. Default lets the
  /// assistant decide, matching AndroidHarness.
  final ImageFrequency imageFrequency;

  /// Per-chat keep, replace, or off overrides of [chatInstructions],
  /// keyed by chat id.
  final Map<String, ChatInstructionOverride> chatInstructionOverrides;

  PromptSettings copyWith({
    String? customSystemPromptTemplate,
    String? chatInstructions,
    bool? personalizationEnabled,
    String? activePromptName,
    bool? enableSummaryByMessageCount,
    int? summaryMessageCountThreshold,
    String? customSummaryRules,
    bool? dialogueReviewEnabled,
    String? dialogueReviewTitle,
    int? maxImageHistoryUserTurns,
    int? maxMediaHistoryUserTurns,
    int? autoCompactPercent,
    int? autoCompactAbsoluteTokens,
    bool? overflowLearningEnabled,
    bool? reviewSummaryBeforeApply,
    String? pinnedInstructions,
    int? taskBudgetTokens,
    double? taskBudgetCostUsd,
    int? taskBudgetMinutes,
    Map<String, int>? learnedContextLimits,
    ImageFrequency? imageFrequency,
    Map<String, ChatInstructionOverride>? chatInstructionOverrides,
  }) {
    return PromptSettings(
      customSystemPromptTemplate:
          customSystemPromptTemplate ?? this.customSystemPromptTemplate,
      chatInstructions: chatInstructions ?? this.chatInstructions,
      personalizationEnabled:
          personalizationEnabled ?? this.personalizationEnabled,
      activePromptName: activePromptName ?? this.activePromptName,
      enableSummaryByMessageCount:
          enableSummaryByMessageCount ?? this.enableSummaryByMessageCount,
      summaryMessageCountThreshold:
          (summaryMessageCountThreshold ?? this.summaryMessageCountThreshold) <
              1
          ? 1
          : (summaryMessageCountThreshold ?? this.summaryMessageCountThreshold),
      customSummaryRules: customSummaryRules ?? this.customSummaryRules,
      dialogueReviewEnabled:
          dialogueReviewEnabled ?? this.dialogueReviewEnabled,
      dialogueReviewTitle: dialogueReviewTitle ?? this.dialogueReviewTitle,
      maxImageHistoryUserTurns:
          (maxImageHistoryUserTurns ?? this.maxImageHistoryUserTurns) < 0
          ? 0
          : (maxImageHistoryUserTurns ?? this.maxImageHistoryUserTurns),
      maxMediaHistoryUserTurns:
          (maxMediaHistoryUserTurns ?? this.maxMediaHistoryUserTurns) < 0
          ? 0
          : (maxMediaHistoryUserTurns ?? this.maxMediaHistoryUserTurns),
      autoCompactPercent: (autoCompactPercent ?? this.autoCompactPercent)
          .clamp(1, 100),
      autoCompactAbsoluteTokens:
          (autoCompactAbsoluteTokens ?? this.autoCompactAbsoluteTokens) < 0
          ? 0
          : (autoCompactAbsoluteTokens ?? this.autoCompactAbsoluteTokens),
      overflowLearningEnabled:
          overflowLearningEnabled ?? this.overflowLearningEnabled,
      reviewSummaryBeforeApply:
          reviewSummaryBeforeApply ?? this.reviewSummaryBeforeApply,
      pinnedInstructions: pinnedInstructions ?? this.pinnedInstructions,
      taskBudgetTokens: (taskBudgetTokens ?? this.taskBudgetTokens) < 0
          ? 0
          : (taskBudgetTokens ?? this.taskBudgetTokens),
      taskBudgetCostUsd: (taskBudgetCostUsd ?? this.taskBudgetCostUsd) < 0
          ? 0
          : (taskBudgetCostUsd ?? this.taskBudgetCostUsd),
      taskBudgetMinutes: (taskBudgetMinutes ?? this.taskBudgetMinutes) < 0
          ? 0
          : (taskBudgetMinutes ?? this.taskBudgetMinutes),
      learnedContextLimits:
          learnedContextLimits ?? this.learnedContextLimits,
      imageFrequency: imageFrequency ?? this.imageFrequency,
      chatInstructionOverrides:
          chatInstructionOverrides ?? this.chatInstructionOverrides,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'customSystemPromptTemplate': customSystemPromptTemplate,
    'chatInstructions': chatInstructions,
    'personalizationEnabled': personalizationEnabled,
    'activePromptName': activePromptName,
    'enableSummaryByMessageCount': enableSummaryByMessageCount,
    'summaryMessageCountThreshold': summaryMessageCountThreshold,
    'customSummaryRules': customSummaryRules,
    'dialogueReviewEnabled': dialogueReviewEnabled,
    'dialogueReviewTitle': dialogueReviewTitle,
    'maxImageHistoryUserTurns': maxImageHistoryUserTurns,
    'maxMediaHistoryUserTurns': maxMediaHistoryUserTurns,
    'autoCompactPercent': autoCompactPercent,
    'autoCompactAbsoluteTokens': autoCompactAbsoluteTokens,
    'overflowLearningEnabled': overflowLearningEnabled,
    'reviewSummaryBeforeApply': reviewSummaryBeforeApply,
    'pinnedInstructions': pinnedInstructions,
    'taskBudgetTokens': taskBudgetTokens,
    'taskBudgetCostUsd': taskBudgetCostUsd,
    'taskBudgetMinutes': taskBudgetMinutes,
    'learnedContextLimits': learnedContextLimits,
    'imageFrequency': imageFrequency.name,
    'chatInstructionOverrides': <String, Object?>{
      for (final entry in chatInstructionOverrides.entries)
        entry.key: entry.value.toJson(),
    },
  };
}

/// Thinking levels a rule or mapping can name, matching the Rust
/// ThinkingLevel names.
const List<String> thinkingLevelNames = <String>[
  'off',
  'enabled',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];

/// One user-authored thinking rule. The first enabled rule whose
/// provider and model pattern match wins. Blank provider matches
/// every provider, blank model pattern matches every model. The
/// pattern is a case-insensitive glob: * matches any run, ? one
/// character, so gpt-5*, *sonnet* and an exact model id all work.
class ThinkingRule {
  const ThinkingRule({
    this.id = '',
    this.name = '',
    this.enabled = true,
    this.providerId = '',
    this.modelPattern = '',
    this.level = 'high',
    this.budgetTokens = 0,
  });

  factory ThinkingRule.fromJson(Object? value) {
    final json = _map(value);
    final level = _string(json['level'], 'high');
    return ThinkingRule(
      id: _string(json['id'], ''),
      name: _string(json['name'], ''),
      enabled: _bool(json['enabled'], true),
      providerId: _string(json['providerId'], ''),
      modelPattern: _string(json['modelPattern'], ''),
      level: thinkingLevelNames.contains(level) ? level : 'high',
      budgetTokens: _intMin(json['budgetTokens'], 0, 0),
    );
  }

  final String id;
  final String name;
  final bool enabled;
  final String providerId;
  final String modelPattern;
  final String level;

  /// Reasoning token budget override, 0 means no override. Only APIs
  /// that spell a budget read it.
  final int budgetTokens;

  ThinkingRule copyWith({
    String? id,
    String? name,
    bool? enabled,
    String? providerId,
    String? modelPattern,
    String? level,
    int? budgetTokens,
  }) {
    return ThinkingRule(
      id: id ?? this.id,
      name: name ?? this.name,
      enabled: enabled ?? this.enabled,
      providerId: providerId ?? this.providerId,
      modelPattern: modelPattern ?? this.modelPattern,
      level: level ?? this.level,
      budgetTokens: (budgetTokens ?? this.budgetTokens) < 0
          ? 0
          : (budgetTokens ?? this.budgetTokens),
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'id': id,
    'name': name,
    'enabled': enabled,
    'providerId': providerId,
    'modelPattern': modelPattern,
    'level': level,
    'budgetTokens': budgetTokens,
  };
}

/// Global thinking switch, user rules, and the reasoning level
/// mapping. The mapping remaps the level a request would ask for,
/// after rules. The global switch defaults on, matching this
/// build's behavior before the switch existed.
class ThinkingSettings {
  const ThinkingSettings({
    this.globalEnabled = true,
    this.rules = const <ThinkingRule>[],
    this.reasoningMapping = const <String, String>{},
  });

  factory ThinkingSettings.fromJson(Object? value) {
    final json = _map(value);
    final mapping = <String, String>{};
    for (final entry in _map(json['reasoningMapping']).entries) {
      final to = entry.value;
      if (thinkingLevelNames.contains(entry.key) &&
          to is String &&
          thinkingLevelNames.contains(to) &&
          to != entry.key) {
        mapping[entry.key] = to;
      }
    }
    return ThinkingSettings(
      globalEnabled: _bool(json['globalEnabled'], true),
      rules: <ThinkingRule>[
        for (final entry in (json['rules'] as List? ?? const <Object?>[]))
          if (entry is Map) ThinkingRule.fromJson(entry),
      ].toList(),
      reasoningMapping: mapping,
    );
  }

  final bool globalEnabled;
  final List<ThinkingRule> rules;
  final Map<String, String> reasoningMapping;

  ThinkingSettings copyWith({
    bool? globalEnabled,
    List<ThinkingRule>? rules,
    Map<String, String>? reasoningMapping,
  }) {
    return ThinkingSettings(
      globalEnabled: globalEnabled ?? this.globalEnabled,
      rules: rules ?? this.rules,
      reasoningMapping: reasoningMapping ?? this.reasoningMapping,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'globalEnabled': globalEnabled,
    'rules': rules.map((rule) => rule.toJson()).toList(),
    'reasoningMapping': reasoningMapping,
  };
}

enum FallbackMode { off, defaultChain, custom }

/// Stored name for a fallback mode. The default-chain mode stores
/// as "default", which is a Dart keyword and cannot be the enum
/// value name.
String fallbackModeStoredName(FallbackMode mode) => switch (mode) {
  FallbackMode.off => 'off',
  FallbackMode.defaultChain => 'default',
  FallbackMode.custom => 'custom',
};

FallbackMode fallbackModeFromStoredName(Object? name) => switch (name) {
  'default' => FallbackMode.defaultChain,
  'custom' => FallbackMode.custom,
  _ => FallbackMode.off,
};

class FallbackTarget {
  const FallbackTarget({this.providerId = '', this.modelId = ''});

  factory FallbackTarget.fromJson(Object? value) {
    final json = _map(value);
    return FallbackTarget(
      providerId: _string(json['providerId'], ''),
      modelId: _string(json['modelId'], ''),
    );
  }

  final String providerId;
  final String modelId;

  FallbackTarget copyWith({String? providerId, String? modelId}) {
    return FallbackTarget(
      providerId: providerId ?? this.providerId,
      modelId: modelId ?? this.modelId,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'providerId': providerId,
    'modelId': modelId,
  };
}

/// How one chat overrides the global fallback settings.
enum FallbackChatMode { defaultMode, custom, off }

String fallbackChatModeStoredName(FallbackChatMode mode) => switch (mode) {
  FallbackChatMode.defaultMode => 'default',
  FallbackChatMode.custom => 'custom',
  FallbackChatMode.off => 'off',
};

FallbackChatMode fallbackChatModeFromStoredName(Object? name) => switch (name) {
  'custom' => FallbackChatMode.custom,
  'off' => FallbackChatMode.off,
  _ => FallbackChatMode.defaultMode,
};

List<FallbackTarget> _fallbackChainFromJson(Object? value) => <FallbackTarget>[
  for (final entry in (value as List? ?? const <Object?>[]))
    if (entry is Map) FallbackTarget.fromJson(entry),
];

int _fallbackRetries(Object? value) => _int(value, 3, 0, 5);

/// One chat's fallback override. Default uses the global settings,
/// Custom uses this chain, Off disables fallback in that chat.
class FallbackChatOverride {
  const FallbackChatOverride({
    this.mode = FallbackChatMode.defaultMode,
    this.retries = 3,
    this.sameProviderOnly = false,
    this.chain = const <FallbackTarget>[],
  });

  factory FallbackChatOverride.fromJson(Object? value) {
    final json = _map(value);
    return FallbackChatOverride(
      mode: fallbackChatModeFromStoredName(json['mode']),
      retries: _fallbackRetries(json['retries']),
      sameProviderOnly: _bool(json['sameProviderOnly'], false),
      chain: _fallbackChainFromJson(json['chain']),
    );
  }

  final FallbackChatMode mode;
  final int retries;
  final bool sameProviderOnly;
  final List<FallbackTarget> chain;

  FallbackChatOverride copyWith({
    FallbackChatMode? mode,
    int? retries,
    bool? sameProviderOnly,
    List<FallbackTarget>? chain,
  }) {
    return FallbackChatOverride(
      mode: mode ?? this.mode,
      retries: (retries ?? this.retries).clamp(0, 5),
      sameProviderOnly: sameProviderOnly ?? this.sameProviderOnly,
      chain: chain ?? this.chain,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'mode': fallbackChatModeStoredName(mode),
    'retries': retries,
    'sameProviderOnly': sameProviderOnly,
    'chain': chain.map((target) => target.toJson()).toList(),
  };
}

/// Provider fallback chain. A failed send retries the same target
/// [retries] times (0 to 5, default 3), then moves to the next
/// target, but only while no output has reached the chat. Quota
/// and authentication errors switch immediately. Custom chain
/// length is unlimited, at least the 4 backup models
/// AndroidHarness allows. Default mode uses other configured
/// models, same provider first. Mode defaults to off.
class FallbackSettings {
  const FallbackSettings({
    this.mode = FallbackMode.off,
    this.retries = 3,
    this.sameProviderOnly = false,
    this.chain = const <FallbackTarget>[],
    this.chatOverrides = const <String, FallbackChatOverride>{},
  });

  factory FallbackSettings.fromJson(Object? value) {
    final json = _map(value);
    final overrides = <String, FallbackChatOverride>{};
    final stored = json['chatOverrides'];
    if (stored is Map) {
      for (final entry in stored.entries) {
        final chatId = entry.key.toString().trim();
        if (chatId.isNotEmpty && entry.value is Map) {
          overrides[chatId] = FallbackChatOverride.fromJson(entry.value);
        }
      }
    }
    return FallbackSettings(
      mode: fallbackModeFromStoredName(json['mode']),
      retries: _fallbackRetries(json['retries']),
      sameProviderOnly: _bool(json['sameProviderOnly'], false),
      chain: _fallbackChainFromJson(json['chain']),
      chatOverrides: overrides,
    );
  }

  final FallbackMode mode;
  final int retries;
  final bool sameProviderOnly;
  final List<FallbackTarget> chain;
  final Map<String, FallbackChatOverride> chatOverrides;

  FallbackSettings copyWith({
    FallbackMode? mode,
    int? retries,
    bool? sameProviderOnly,
    List<FallbackTarget>? chain,
    Map<String, FallbackChatOverride>? chatOverrides,
  }) {
    return FallbackSettings(
      mode: mode ?? this.mode,
      retries: (retries ?? this.retries).clamp(0, 5),
      sameProviderOnly: sameProviderOnly ?? this.sameProviderOnly,
      chain: chain ?? this.chain,
      chatOverrides: chatOverrides ?? this.chatOverrides,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'mode': fallbackModeStoredName(mode),
    'retries': retries,
    'sameProviderOnly': sameProviderOnly,
    'chain': chain.map((target) => target.toJson()).toList(),
    'chatOverrides': chatOverrides.map(
      (chatId, override) => MapEntry(chatId, override.toJson()),
    ),
  };
}

enum ProxyMode { inherit, direct, custom }

const List<String> proxySchemes = <String>[
  'http',
  'https',
  'socks5',
  'socks5h',
];

/// One proxy endpoint. Credentials are secrets and persist only in
/// the encrypted provider network file.
class ProxySettings {
  const ProxySettings({
    this.mode = ProxyMode.inherit,
    this.scheme = 'http',
    this.host = '',
    this.port = 0,
    this.username = '',
    this.password = '',
  });

  factory ProxySettings.fromJson(Object? value) {
    final json = _map(value);
    final scheme = _string(json['scheme'], 'http');
    return ProxySettings(
      mode: _enum(ProxyMode.values, json['mode'], ProxyMode.inherit),
      scheme: proxySchemes.contains(scheme) ? scheme : 'http',
      host: _string(json['host'], ''),
      port: _int(json['port'], 0, 0, 65535),
      username: _string(json['username'], ''),
      password: _string(json['password'], ''),
    );
  }

  final ProxyMode mode;
  final String scheme;
  final String host;
  final int port;
  final String username;
  final String password;

  /// Validation mirroring the Rust consumer: a custom proxy needs a
  /// host of 1 to 253 characters with no whitespace or URL
  /// delimiters, and a port of 1 to 65535. Returns an error message
  /// or null. Inherit and direct need no endpoint.
  String? validate() {
    if (mode != ProxyMode.custom) return null;
    if (!proxySchemes.contains(scheme)) {
      return 'Proxy scheme must be http, https, socks5 or socks5h.';
    }
    final trimmed = host.trim();
    if (trimmed.isEmpty || trimmed.length > 253) {
      return 'Proxy host must be 1 to 253 characters.';
    }
    if (RegExp(r'[\s/@:?#\[\]]').hasMatch(trimmed)) {
      return 'Proxy host contains characters a host name cannot have.';
    }
    if (port < 1 || port > 65535) {
      return 'Proxy port must be 1 to 65535.';
    }
    return null;
  }

  ProxySettings copyWith({
    ProxyMode? mode,
    String? scheme,
    String? host,
    int? port,
    String? username,
    String? password,
  }) {
    return ProxySettings(
      mode: mode ?? this.mode,
      scheme: scheme ?? this.scheme,
      host: host ?? this.host,
      port: (port ?? this.port).clamp(0, 65535),
      username: username ?? this.username,
      password: password ?? this.password,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'mode': mode.name,
    'scheme': scheme,
    'host': host,
    'port': port,
    'username': username,
    'password': password,
  };
}

/// Validates a structured header name and value the way the Rust
/// consumer does: the name must be an HTTP token and the value must
/// not contain line breaks. Blank names are allowed while editing
/// and are skipped when sending.
String? validateStructuredHeader(String name, String value) {
  final trimmed = name.trim();
  if (trimmed.isNotEmpty &&
      !RegExp(r"^[A-Za-z0-9!#$%&'*+.^_`|~-]+$").hasMatch(trimmed)) {
    return 'Header name must be a valid HTTP token.';
  }
  if (value.contains('\r') || value.contains('\n')) {
    return 'Header value must not contain line breaks.';
  }
  return null;
}

class StructuredHeader {
  const StructuredHeader({
    this.name = '',
    this.value = '',
    this.enabled = true,
  });

  factory StructuredHeader.fromJson(Object? value) {
    final json = _map(value);
    return StructuredHeader(
      name: _string(json['name'], ''),
      value: _string(json['value'], ''),
      enabled: _bool(json['enabled'], true),
    );
  }

  final String name;
  final String value;
  final bool enabled;

  StructuredHeader copyWith({String? name, String? value, bool? enabled}) {
    return StructuredHeader(
      name: name ?? this.name,
      value: value ?? this.value,
      enabled: enabled ?? this.enabled,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'name': name,
    'value': value,
    'enabled': enabled,
  };
}

class ProviderNetworkOverride {
  const ProviderNetworkOverride({
    this.providerId = '',
    this.proxy = const ProxySettings(),
    this.headers = const <StructuredHeader>[],
  });

  factory ProviderNetworkOverride.fromJson(Object? value) {
    final json = _map(value);
    return ProviderNetworkOverride(
      providerId: _string(json['providerId'], ''),
      proxy: ProxySettings.fromJson(json['proxy']),
      headers: <StructuredHeader>[
        for (final entry in (json['headers'] as List? ?? const <Object?>[]))
          if (entry is Map) StructuredHeader.fromJson(entry),
      ].toList(),
    );
  }

  final String providerId;
  final ProxySettings proxy;
  final List<StructuredHeader> headers;

  ProviderNetworkOverride copyWith({
    String? providerId,
    ProxySettings? proxy,
    List<StructuredHeader>? headers,
  }) {
    return ProviderNetworkOverride(
      providerId: providerId ?? this.providerId,
      proxy: proxy ?? this.proxy,
      headers: headers ?? this.headers,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'providerId': providerId,
    'proxy': proxy.toJson(),
    'headers': headers.map((header) => header.toJson()).toList(),
  };
}

/// Global proxy plus per-provider overrides. Persisted only in the
/// encrypted provider_network file. The global proxy defaults to
/// direct, so a provider set to inherit goes direct until a global
/// proxy is configured.
class ProviderNetworkSettings {
  const ProviderNetworkSettings({
    this.globalProxy = const ProxySettings(mode: ProxyMode.direct),
    this.providers = const <ProviderNetworkOverride>[],
  });

  factory ProviderNetworkSettings.fromJson(Object? value) {
    final json = _map(value);
    final global = ProxySettings.fromJson(json['globalProxy']);
    return ProviderNetworkSettings(
      // Nothing sits above the global proxy, so inherit reads as direct.
      globalProxy: global.mode == ProxyMode.inherit
          ? global.copyWith(mode: ProxyMode.direct)
          : global,
      providers: <ProviderNetworkOverride>[
        for (final entry in (json['providers'] as List? ?? const <Object?>[]))
          if (entry is Map) ProviderNetworkOverride.fromJson(entry),
      ].toList(),
    );
  }

  final ProxySettings globalProxy;
  final List<ProviderNetworkOverride> providers;

  ProviderNetworkSettings copyWith({
    ProxySettings? globalProxy,
    List<ProviderNetworkOverride>? providers,
  }) {
    return ProviderNetworkSettings(
      globalProxy: globalProxy ?? this.globalProxy,
      providers: providers ?? this.providers,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'globalProxy': globalProxy.toJson(),
    'providers': providers.map((entry) => entry.toJson()).toList(),
  };
}

/// One user SAF bookmark: a display name plus the Storage Access
/// Framework tree URI the user picked. Operit 1 stored these as
/// SAF_BOOKMARKS_JSON (uri + name, add and remove). Enabled bookmarks
/// are listed in the system prompt next to the attached repository
/// mounts, so the model can address the folder by name and URI.
class SafBookmarkSetting {
  const SafBookmarkSetting({
    this.name = '',
    this.uri = '',
    this.enabled = true,
  });

  factory SafBookmarkSetting.fromJson(Object? value) {
    final json = _map(value);
    return SafBookmarkSetting(
      name: _string(json['name'], ''),
      uri: _string(json['uri'], ''),
      enabled: _bool(json['enabled'], true),
    );
  }

  final String name;
  final String uri;
  final bool enabled;

  /// A bookmark only reaches the prompt with both parts present.
  bool get isUsable =>
      enabled && name.trim().isNotEmpty && uri.trim().isNotEmpty;

  SafBookmarkSetting copyWith({String? name, String? uri, bool? enabled}) {
    return SafBookmarkSetting(
      name: name ?? this.name,
      uri: uri ?? this.uri,
      enabled: enabled ?? this.enabled,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'name': name,
    'uri': uri,
    'enabled': enabled,
  };
}

/// Validates a SAF bookmark name and URI. The URI must be a content
/// URI from the system picker or an absolute path, matching what the
/// file tools can resolve.
String? validateSafBookmark(String name, String uri) {
  if (name.trim().isEmpty) return 'Bookmark name cannot be empty.';
  if (name.trim().length > 120) {
    return 'Bookmark name is too long (120 characters max).';
  }
  final value = uri.trim();
  if (value.isEmpty) return 'Bookmark URI cannot be empty.';
  if (!value.startsWith('content://') && !value.startsWith('/')) {
    return 'Bookmark URI must be a content:// URI from the folder picker or an absolute path.';
  }
  return null;
}

/// Persisted prompt ordering for tools, plugins and skills. Operit 1
/// stored TOOL_PROMPT_ORDER_JSON, PLUGIN_ORDER_JSON and
/// SKILL_ORDER_JSON. Names listed here come first in the system
/// prompt, in this order; everything else keeps its existing order
/// after them. Blank and duplicate names are dropped on read.
class PromptOrderSettings {
  const PromptOrderSettings({
    this.toolOrder = const <String>[],
    this.pluginOrder = const <String>[],
    this.skillOrder = const <String>[],
  });

  factory PromptOrderSettings.fromJson(Object? value) {
    final json = _map(value);
    return PromptOrderSettings(
      toolOrder: _nameList(json['toolOrder']),
      pluginOrder: _nameList(json['pluginOrder']),
      skillOrder: _nameList(json['skillOrder']),
    );
  }

  final List<String> toolOrder;
  final List<String> pluginOrder;
  final List<String> skillOrder;

  PromptOrderSettings copyWith({
    List<String>? toolOrder,
    List<String>? pluginOrder,
    List<String>? skillOrder,
  }) {
    return PromptOrderSettings(
      toolOrder: _nameList(toolOrder ?? this.toolOrder),
      pluginOrder: _nameList(pluginOrder ?? this.pluginOrder),
      skillOrder: _nameList(skillOrder ?? this.skillOrder),
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'toolOrder': toolOrder,
    'pluginOrder': pluginOrder,
    'skillOrder': skillOrder,
  };
}

List<String> _nameList(Object? value) {
  final seen = <String>{};
  final names = <String>[];
  for (final entry in (value as List? ?? const <Object?>[])) {
    if (entry is! String) continue;
    final name = entry.trim();
    if (name.isEmpty || name.length > 200 || !seen.add(name)) continue;
    names.add(name);
    if (names.length >= 512) break;
  }
  return names;
}

/// Sorts [names] so entries in [order] come first in that order and
/// the rest keep their relative order. Used by the prompt ordering
/// editor preview; the Rust prompt composer applies the same rule.
List<String> applyPromptOrder(List<String> names, List<String> order) {
  final rank = <String, int>{
    for (var i = 0; i < order.length; i++) order[i]: i,
  };
  final indexed = <(int, String)>[
    for (var i = 0; i < names.length; i++) (i, names[i]),
  ];
  indexed.sort((a, b) {
    final rankA = rank[a.$2];
    final rankB = rank[b.$2];
    if (rankA != null && rankB != null) return rankA.compareTo(rankB);
    if (rankA != null) return -1;
    if (rankB != null) return 1;
    return a.$1.compareTo(b.$1);
  });
  return <String>[for (final entry in indexed) entry.$2];
}

/// Planning and execution model split, from AndroidHarness
/// planningModelsEnabled with a planning and an execution
/// provider and model. When enabled, the first [planningRounds]
/// model rounds of a chat send run on the planning model and later
/// tool-result rounds run on the execution model. A blank target
/// keeps the chat model for that phase. An explicit per-chat model
/// override always wins over both phases.
class PlanningSettings {
  const PlanningSettings({
    this.enabled = false,
    this.planningProviderId = '',
    this.planningModelId = '',
    this.executionProviderId = '',
    this.executionModelId = '',
    this.planningRounds = 1,
    this.applyToSubtasks = false,
  });

  factory PlanningSettings.fromJson(Object? value) {
    final json = _map(value);
    return PlanningSettings(
      enabled: _bool(json['enabled'], false),
      planningProviderId: _string(json['planningProviderId'], ''),
      planningModelId: _string(json['planningModelId'], ''),
      executionProviderId: _string(json['executionProviderId'], ''),
      executionModelId: _string(json['executionModelId'], ''),
      planningRounds: _intMin(json['planningRounds'], 1, 1),
      applyToSubtasks: _bool(json['applyToSubtasks'], false),
    );
  }

  final bool enabled;
  final String planningProviderId;
  final String planningModelId;
  final String executionProviderId;
  final String executionModelId;

  /// Model rounds on the planning model before execution takes
  /// over, 1 or more, no upper limit. Default 1.
  final int planningRounds;
  final bool applyToSubtasks;

  bool get hasPlanningTarget =>
      planningProviderId.trim().isNotEmpty && planningModelId.trim().isNotEmpty;
  bool get hasExecutionTarget =>
      executionProviderId.trim().isNotEmpty &&
      executionModelId.trim().isNotEmpty;

  /// Half-filled targets are a configuration error, not a silent
  /// fallback, so the editor can say what is missing.
  String? validate() {
    if (!enabled) return null;
    if (planningProviderId.trim().isEmpty != planningModelId.trim().isEmpty) {
      return 'Planning provider and planning model must be set together.';
    }
    if (executionProviderId.trim().isEmpty != executionModelId.trim().isEmpty) {
      return 'Execution provider and execution model must be set together.';
    }
    if (!hasPlanningTarget && !hasExecutionTarget) {
      return 'Set a planning model, an execution model, or both.';
    }
    return null;
  }

  PlanningSettings copyWith({
    bool? enabled,
    String? planningProviderId,
    String? planningModelId,
    String? executionProviderId,
    String? executionModelId,
    int? planningRounds,
    bool? applyToSubtasks,
  }) {
    return PlanningSettings(
      enabled: enabled ?? this.enabled,
      planningProviderId: planningProviderId ?? this.planningProviderId,
      planningModelId: planningModelId ?? this.planningModelId,
      executionProviderId: executionProviderId ?? this.executionProviderId,
      executionModelId: executionModelId ?? this.executionModelId,
      planningRounds: (planningRounds ?? this.planningRounds) < 1
          ? 1
          : (planningRounds ?? this.planningRounds),
      applyToSubtasks: applyToSubtasks ?? this.applyToSubtasks,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'enabled': enabled,
    'planningProviderId': planningProviderId,
    'planningModelId': planningModelId,
    'executionProviderId': executionProviderId,
    'executionModelId': executionModelId,
    'planningRounds': planningRounds,
    'applyToSubtasks': applyToSubtasks,
  };
}

/// Current market agreement version. Bumping this string re-prompts
/// every user, matching Operit 1 MarketAgreementPreferences where
/// acceptance is stored per version and isAgreementAccepted gates
/// market installs.
const String currentMarketAgreementVersion = '2026-08-08.1';

/// One denied plugin import: a SHA-256 of the package file, plus an
/// optional package name and the reason shown when an import is
/// blocked. Operit 1 PluginDenylistRepository matched imports by
/// hash against a remote list.
class PluginDenylistEntry {
  const PluginDenylistEntry({
    this.sha256 = '',
    this.packageName = '',
    this.reason = '',
  });

  factory PluginDenylistEntry.fromJson(Object? value) {
    final json = _map(value);
    return PluginDenylistEntry(
      sha256: _string(json['sha256'], '').toLowerCase(),
      packageName: _string(json['packageName'], ''),
      reason: _string(json['reason'], ''),
    );
  }

  final String sha256;
  final String packageName;
  final String reason;

  bool get isUsable =>
      RegExp(r'^[0-9a-f]{64}$').hasMatch(sha256) ||
      packageName.trim().isNotEmpty;

  Map<String, Object?> toJson() => <String, Object?>{
    'sha256': sha256,
    'packageName': packageName,
    'reason': reason,
  };
}

/// Market agreement acceptance plus the remote plugin denylist.
/// The denylist pointer URL returns JSON naming the payload URL,
/// the payload returns the denied entries; both fetches time out
/// after 8 seconds, matching Operit 1 refreshFromRemote. Cached
/// entries keep blocking imports while offline.
class MarketSettings {
  const MarketSettings({
    this.acceptedAgreementVersion = '',
    this.agreementAcceptedAtMs = 0,
    this.denylistEnabled = true,
    this.denylistPointerUrl = '',
    this.denylistEntries = const <PluginDenylistEntry>[],
    this.denylistLastRefreshMs = 0,
    this.denylistRefreshIntervalHours = 24,
    this.denylistFailOpen = true,
  });

  factory MarketSettings.fromJson(Object? value) {
    final json = _map(value);
    return MarketSettings(
      acceptedAgreementVersion: _string(json['acceptedAgreementVersion'], ''),
      agreementAcceptedAtMs: _int(json['agreementAcceptedAtMs'], 0, 0, 1 << 62),
      denylistEnabled: _bool(json['denylistEnabled'], true),
      denylistPointerUrl: _string(json['denylistPointerUrl'], ''),
      denylistEntries: <PluginDenylistEntry>[
        for (final entry
            in (json['denylistEntries'] as List? ?? const <Object?>[]))
          if (entry is Map) PluginDenylistEntry.fromJson(entry),
      ].where((entry) => entry.isUsable).toList(),
      denylistLastRefreshMs: _int(json['denylistLastRefreshMs'], 0, 0, 1 << 62),
      denylistRefreshIntervalHours: _intMin(
        json['denylistRefreshIntervalHours'],
        24,
        1,
      ),
      denylistFailOpen: _bool(json['denylistFailOpen'], true),
    );
  }

  final String acceptedAgreementVersion;
  final int agreementAcceptedAtMs;
  final bool denylistEnabled;
  final String denylistPointerUrl;
  final List<PluginDenylistEntry> denylistEntries;
  final int denylistLastRefreshMs;

  /// Hours between automatic denylist refreshes, 1 or more, no upper limit.
  final int denylistRefreshIntervalHours;

  /// When a refresh fails, imports continue with the cached list
  /// (fail open, the Operit 1 behavior) or are blocked until a
  /// refresh succeeds (fail closed).
  final bool denylistFailOpen;

  bool get isAgreementAccepted =>
      acceptedAgreementVersion == currentMarketAgreementVersion;

  bool denylistRefreshDue(int nowMs) {
    if (!denylistEnabled || denylistPointerUrl.trim().isEmpty) return false;
    if (denylistLastRefreshMs <= 0) return true;
    final intervalMs = denylistRefreshIntervalHours * 60 * 60 * 1000;
    return nowMs - denylistLastRefreshMs >= intervalMs;
  }

  /// The denied entry matching an import by hash first, then by
  /// package name, or null when the import is allowed.
  PluginDenylistEntry? findDeniedImport({
    String sha256 = '',
    String packageName = '',
  }) {
    if (!denylistEnabled) return null;
    final hash = sha256.trim().toLowerCase();
    for (final entry in denylistEntries) {
      if (hash.isNotEmpty && entry.sha256 == hash) return entry;
    }
    final name = packageName.trim();
    if (name.isNotEmpty) {
      for (final entry in denylistEntries) {
        if (entry.packageName.trim() == name) return entry;
      }
    }
    return null;
  }

  MarketSettings copyWith({
    String? acceptedAgreementVersion,
    int? agreementAcceptedAtMs,
    bool? denylistEnabled,
    String? denylistPointerUrl,
    List<PluginDenylistEntry>? denylistEntries,
    int? denylistLastRefreshMs,
    int? denylistRefreshIntervalHours,
    bool? denylistFailOpen,
  }) {
    return MarketSettings(
      acceptedAgreementVersion:
          acceptedAgreementVersion ?? this.acceptedAgreementVersion,
      agreementAcceptedAtMs:
          agreementAcceptedAtMs ?? this.agreementAcceptedAtMs,
      denylistEnabled: denylistEnabled ?? this.denylistEnabled,
      denylistPointerUrl: denylistPointerUrl ?? this.denylistPointerUrl,
      denylistEntries: (denylistEntries ?? this.denylistEntries)
          .where((entry) => entry.isUsable)
          .toList(),
      denylistLastRefreshMs:
          denylistLastRefreshMs ?? this.denylistLastRefreshMs,
      denylistRefreshIntervalHours:
          (denylistRefreshIntervalHours ?? this.denylistRefreshIntervalHours) <
              1
          ? 1
          : (denylistRefreshIntervalHours ?? this.denylistRefreshIntervalHours),
      denylistFailOpen: denylistFailOpen ?? this.denylistFailOpen,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'acceptedAgreementVersion': acceptedAgreementVersion,
    'agreementAcceptedAtMs': agreementAcceptedAtMs,
    'denylistEnabled': denylistEnabled,
    'denylistPointerUrl': denylistPointerUrl,
    'denylistEntries': denylistEntries.map((entry) => entry.toJson()).toList(),
    'denylistLastRefreshMs': denylistLastRefreshMs,
    'denylistRefreshIntervalHours': denylistRefreshIntervalHours,
    'denylistFailOpen': denylistFailOpen,
  };
}

/// Parses a denylist pointer document. Accepts a JSON object with a
/// payloadUrl, url or payload field, or a bare URL string. Returns
/// null when no usable http or https payload URL is present.
String? parseDenylistPointer(Object? value) {
  String? candidate;
  if (value is String) {
    candidate = value.trim();
  } else if (value is Map) {
    for (final key in const <String>['payloadUrl', 'url', 'payload']) {
      final field = value[key];
      if (field is String && field.trim().isNotEmpty) {
        candidate = field.trim();
        break;
      }
    }
  }
  if (candidate == null || candidate.isEmpty) return null;
  final uri = Uri.tryParse(candidate);
  if (uri == null || uri.host.isEmpty) return null;
  if (uri.scheme != 'http' && uri.scheme != 'https') return null;
  return candidate;
}

/// Parses a denylist payload: a JSON list of entries, or an object
/// with an entries, denied or denylist list. Entry fields accept
/// sha256 or hash, packageName or name or id, and reason.
List<PluginDenylistEntry> parseDenylistPayload(Object? value) {
  Object? list = value;
  if (value is Map) {
    for (final key in const <String>['entries', 'denied', 'denylist']) {
      if (value[key] is List) {
        list = value[key];
        break;
      }
    }
  }
  if (list is! List) return const <PluginDenylistEntry>[];
  final entries = <PluginDenylistEntry>[];
  for (final raw in list) {
    if (raw is String) {
      entries.add(PluginDenylistEntry(sha256: raw.trim().toLowerCase()));
    } else if (raw is Map) {
      entries.add(
        PluginDenylistEntry(
          sha256: '${raw['sha256'] ?? raw['hash'] ?? ''}'.trim().toLowerCase(),
          packageName: '${raw['packageName'] ?? raw['name'] ?? raw['id'] ?? ''}'
              .trim(),
          reason: '${raw['reason'] ?? ''}'.trim(),
        ),
      );
    }
    if (entries.length >= 4096) break;
  }
  return entries.where((entry) => entry.isUsable).toList();
}

/// Theme overrides scoped to one character card or group. Operit 1
/// stored character_card_theme_{id}_* and
/// character_group_theme_{id}_* preference keys and resolved the
/// snapshot for the active card or group. A null field inherits the
/// global appearance; the override only carries fields the user set
/// for that target.
class ScopedThemeOverride {
  const ScopedThemeOverride({
    this.themeMode,
    this.useCustomColors,
    this.customPrimaryColor,
    this.customSecondaryColor,
    this.chrome = const <String, Object?>{},
  });

  factory ScopedThemeOverride.fromJson(Object? value) {
    final json = _map(value);
    final mode = json['themeMode'];
    return ScopedThemeOverride(
      themeMode:
          mode is String &&
              const <String>{'light', 'dark', 'system'}.contains(mode)
          ? mode
          : null,
      useCustomColors: json['useCustomColors'] is bool
          ? json['useCustomColors'] as bool
          : null,
      customPrimaryColor: json['customPrimaryColor'] is num
          ? (json['customPrimaryColor'] as num).toInt()
          : null,
      customSecondaryColor: json['customSecondaryColor'] is num
          ? (json['customSecondaryColor'] as num).toInt()
          : null,
      chrome: _map(json['chrome']),
    );
  }

  /// light, dark or system, or null to inherit.
  final String? themeMode;
  final bool? useCustomColors;
  final int? customPrimaryColor;
  final int? customSecondaryColor;

  /// Chrome color fields by snapshot field name, for example
  /// customAppBarColor. Only set fields are present.
  final Map<String, Object?> chrome;

  bool get isEmpty =>
      themeMode == null &&
      useCustomColors == null &&
      customPrimaryColor == null &&
      customSecondaryColor == null &&
      chrome.isEmpty;

  ScopedThemeOverride copyWith({
    String? themeMode,
    bool clearThemeMode = false,
    bool? useCustomColors,
    int? customPrimaryColor,
    bool clearPrimaryColor = false,
    int? customSecondaryColor,
    bool clearSecondaryColor = false,
    Map<String, Object?>? chrome,
  }) {
    return ScopedThemeOverride(
      themeMode: clearThemeMode ? null : themeMode ?? this.themeMode,
      useCustomColors: useCustomColors ?? this.useCustomColors,
      customPrimaryColor: clearPrimaryColor
          ? null
          : customPrimaryColor ?? this.customPrimaryColor,
      customSecondaryColor: clearSecondaryColor
          ? null
          : customSecondaryColor ?? this.customSecondaryColor,
      chrome: chrome ?? this.chrome,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'themeMode': themeMode,
    'useCustomColors': useCustomColors,
    'customPrimaryColor': customPrimaryColor,
    'customSecondaryColor': customSecondaryColor,
    'chrome': chrome,
  };
}

/// Per-card and per-group theme overrides, keyed by card id and
/// group id. The theme controller resolves the override for the
/// active character card or group over the global appearance.
class ScopedThemeSettings {
  const ScopedThemeSettings({
    this.cardOverrides = const <String, ScopedThemeOverride>{},
    this.groupOverrides = const <String, ScopedThemeOverride>{},
  });

  factory ScopedThemeSettings.fromJson(Object? value) {
    final json = _map(value);
    Map<String, ScopedThemeOverride> read(Object? raw) {
      final result = <String, ScopedThemeOverride>{};
      for (final entry in _map(raw).entries) {
        if (entry.key.trim().isEmpty || entry.key.length > 200) continue;
        final override = ScopedThemeOverride.fromJson(entry.value);
        if (!override.isEmpty) result[entry.key] = override;
        if (result.length >= 256) break;
      }
      return result;
    }

    return ScopedThemeSettings(
      cardOverrides: read(json['cardOverrides']),
      groupOverrides: read(json['groupOverrides']),
    );
  }

  final Map<String, ScopedThemeOverride> cardOverrides;
  final Map<String, ScopedThemeOverride> groupOverrides;

  ScopedThemeOverride? overrideFor({String? cardId, String? groupId}) {
    if (groupId != null && groupId.isNotEmpty) {
      return groupOverrides[groupId];
    }
    if (cardId != null && cardId.isNotEmpty) return cardOverrides[cardId];
    return null;
  }

  ScopedThemeSettings withCardOverride(
    String cardId,
    ScopedThemeOverride? override,
  ) {
    final next = Map<String, ScopedThemeOverride>.from(cardOverrides);
    if (override == null || override.isEmpty) {
      next.remove(cardId);
    } else {
      next[cardId] = override;
    }
    return ScopedThemeSettings(
      cardOverrides: next,
      groupOverrides: groupOverrides,
    );
  }

  ScopedThemeSettings withGroupOverride(
    String groupId,
    ScopedThemeOverride? override,
  ) {
    final next = Map<String, ScopedThemeOverride>.from(groupOverrides);
    if (override == null || override.isEmpty) {
      next.remove(groupId);
    } else {
      next[groupId] = override;
    }
    return ScopedThemeSettings(
      cardOverrides: cardOverrides,
      groupOverrides: next,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'cardOverrides': <String, Object?>{
      for (final entry in cardOverrides.entries)
        entry.key: entry.value.toJson(),
    },
    'groupOverrides': <String, Object?>{
      for (final entry in groupOverrides.entries)
        entry.key: entry.value.toJson(),
    },
  };
}

class SystemSettings {
  const SystemSettings({
    this.browser = const BrowserSettings(),
    this.display = const DisplaySettings(),
    this.accessibility = const AccessibilitySettings(),
    this.floating = const FloatingSettings(),
    this.device = const DeviceSettings(),
    this.prompt = const PromptSettings(),
    this.thinking = const ThinkingSettings(),
    this.fallback = const FallbackSettings(),
    this.providerNetwork = const ProviderNetworkSettings(),
    this.schedules = const <ScheduledAutomation>[],
    this.safBookmarks = const <SafBookmarkSetting>[],
    this.promptOrder = const PromptOrderSettings(),
    this.planning = const PlanningSettings(),
    this.market = const MarketSettings(),
    this.scopedTheme = const ScopedThemeSettings(),
    this.workspaceDefaults = const WorkspaceDefaultsSettings(),
  });

  factory SystemSettings.fromJson(Object? value) {
    final json = _map(value);
    return SystemSettings(
      browser: BrowserSettings.fromJson(json['browser']),
      display: DisplaySettings.fromJson(json['display']),
      accessibility: AccessibilitySettings.fromJson(json['accessibility']),
      floating: FloatingSettings.fromJson(json['floating']),
      device: DeviceSettings.fromJson(json['device']),
      prompt: PromptSettings.fromJson(json['prompt']),
      thinking: ThinkingSettings.fromJson(json['thinking']),
      fallback: FallbackSettings.fromJson(json['fallback']),
      providerNetwork: ProviderNetworkSettings.fromJson(
        json['providerNetwork'],
      ),
      schedules: <ScheduledAutomation>[
        for (final entry in (json['schedules'] as List? ?? const <Object?>[]))
          if (entry is Map) ScheduledAutomation.fromJson(entry),
      ],
      safBookmarks: <SafBookmarkSetting>[
        for (final entry
            in (json['safBookmarks'] as List? ?? const <Object?>[]))
          if (entry is Map) SafBookmarkSetting.fromJson(entry),
      ].toList(),
      promptOrder: PromptOrderSettings.fromJson(json['promptOrder']),
      planning: PlanningSettings.fromJson(json['planning']),
      market: MarketSettings.fromJson(json['market']),
      scopedTheme: ScopedThemeSettings.fromJson(json['scopedTheme']),
      workspaceDefaults: WorkspaceDefaultsSettings.fromJson(
        json['workspaceDefaults'],
      ),
    );
  }

  final BrowserSettings browser;
  final DisplaySettings display;
  final AccessibilitySettings accessibility;
  final FloatingSettings floating;
  final DeviceSettings device;
  final PromptSettings prompt;
  final ThinkingSettings thinking;
  final FallbackSettings fallback;

  /// Secrets. In memory and in encrypted backup only;
  /// SystemSettingsStore never writes this into system_settings_v1.
  final ProviderNetworkSettings providerNetwork;
  final List<ScheduledAutomation> schedules;
  final List<SafBookmarkSetting> safBookmarks;
  final PromptOrderSettings promptOrder;
  final PlanningSettings planning;
  final MarketSettings market;
  final ScopedThemeSettings scopedTheme;

  /// Default workspace for new chats and project tools trust mode.
  /// Consumed by new chat creation and the Rust tool preflight.
  final WorkspaceDefaultsSettings workspaceDefaults;

  SystemSettings copyWith({
    BrowserSettings? browser,
    DisplaySettings? display,
    AccessibilitySettings? accessibility,
    FloatingSettings? floating,
    DeviceSettings? device,
    PromptSettings? prompt,
    ThinkingSettings? thinking,
    FallbackSettings? fallback,
    ProviderNetworkSettings? providerNetwork,
    List<ScheduledAutomation>? schedules,
    List<SafBookmarkSetting>? safBookmarks,
    PromptOrderSettings? promptOrder,
    PlanningSettings? planning,
    MarketSettings? market,
    ScopedThemeSettings? scopedTheme,
    WorkspaceDefaultsSettings? workspaceDefaults,
  }) {
    return SystemSettings(
      browser: browser ?? this.browser,
      display: display ?? this.display,
      accessibility: accessibility ?? this.accessibility,
      floating: floating ?? this.floating,
      device: device ?? this.device,
      prompt: prompt ?? this.prompt,
      thinking: thinking ?? this.thinking,
      fallback: fallback ?? this.fallback,
      providerNetwork: providerNetwork ?? this.providerNetwork,
      schedules: schedules ?? this.schedules,
      safBookmarks: safBookmarks ?? this.safBookmarks,
      promptOrder: promptOrder ?? this.promptOrder,
      planning: planning ?? this.planning,
      market: market ?? this.market,
      scopedTheme: scopedTheme ?? this.scopedTheme,
      workspaceDefaults: workspaceDefaults ?? this.workspaceDefaults,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'browser': browser.toJson(),
    'display': display.toJson(),
    'accessibility': accessibility.toJson(),
    'floating': floating.toJson(),
    'device': device.toJson(),
    'prompt': prompt.toJson(),
    'thinking': thinking.toJson(),
    'fallback': fallback.toJson(),
    'providerNetwork': providerNetwork.toJson(),
    'schedules': schedules.map((item) => item.toJson()).toList(),
    'safBookmarks': safBookmarks.map((item) => item.toJson()).toList(),
    'promptOrder': promptOrder.toJson(),
    'planning': planning.toJson(),
    'market': market.toJson(),
    'scopedTheme': scopedTheme.toJson(),
    'workspaceDefaults': workspaceDefaults.toJson(),
  };

  /// The object written to system_settings_v1: everything except the
  /// provider network secrets, which live in the encrypted
  /// provider_network file.
  Map<String, Object?> toStoredJson() {
    final json = toJson()..remove('providerNetwork');
    return json;
  }
}
