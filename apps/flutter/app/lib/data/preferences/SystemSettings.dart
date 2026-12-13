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
/// send), chatInstructions 4000 character cap, encrypted backup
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

enum ScheduleKind { once, daily, hourly, manual }

/// What a fired schedule does: notify only, execute the prompt in
/// chat, or remind with snooze and done actions in the Scheduler panel.
enum ScheduleAction { notify, executeInChat, reminder }

enum DeviceAccessMode { auto, normal, shizuku, root, both }

enum RootExecutionMode { auto, libsu, exec }

enum ScreenshotFormat { jpg, png }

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

String _string(Object? value, String fallback, {int maxLength = 8192}) {
  if (value is! String) return fallback;
  return value.length <= maxLength ? value : value.substring(0, maxLength);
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
      homepageUrl: _string(json['homepageUrl'], '', maxLength: 2048),
      newTabUrl: _string(json['newTabUrl'], '', maxLength: 2048),
      searchEngine: _enum(
        BrowserSearchEngine.values,
        json['searchEngine'],
        BrowserSearchEngine.bing,
      ),
      customSearchUrl: _string(json['customSearchUrl'], '', maxLength: 2048),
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
      customUserAgent: _string(json['customUserAgent'], '', maxLength: 512),
      desktopModeDefault: _bool(json['desktopModeDefault'], true),
      zoomEnabled: _bool(json['zoomEnabled'], true),
      downloadAskWhereToSave: _bool(json['downloadAskWhereToSave'], false),
      downloadDirectory: _string(
        json['downloadDirectory'],
        '',
        maxLength: 1024,
      ),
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
      ballSizeDp: _int(json['ballSizeDp'], 56, 40, 96),
      snapToEdge: _bool(json['snapToEdge'], true),
      saveWindowState: _bool(json['saveWindowState'], true),
      timeoutMs: _int(json['timeoutMs'], 30000, 1000, 120000),
      keepIfExists: _bool(json['keepIfExists'], true),
      widgetTitle: _string(json['widgetTitle'], 'Operit 3', maxLength: 80),
      widgetSubtitle: _string(
        json['widgetSubtitle'],
        'Floating chat and screen OCR',
        maxLength: 120,
      ),
      widgetMode: _enum(
        FloatingModeKind.values,
        json['widgetMode'],
        FloatingModeKind.ball,
      ),
      savedX: json['savedX'] is num ? (json['savedX'] as num).toDouble() : null,
      savedY: json['savedY'] is num ? (json['savedY'] as num).toDouble() : null,
      savedWidth: _int(json['savedWidth'], 0, 0, 4096).toDouble(),
      savedHeight: _int(json['savedHeight'], 0, 0, 4096).toDouble(),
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
      ballSizeDp: (ballSizeDp ?? this.ballSizeDp).clamp(40, 96),
      snapToEdge: snapToEdge ?? this.snapToEdge,
      saveWindowState: saveWindowState ?? this.saveWindowState,
      timeoutMs: (timeoutMs ?? this.timeoutMs).clamp(1000, 120000),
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
  });

  factory ScheduledAutomation.fromJson(Object? value) {
    final json = _map(value);
    return ScheduledAutomation(
      id: _string(json['id'], '', maxLength: 128),
      title: _string(json['title'], '', maxLength: 120),
      prompt: _string(json['prompt'], '', maxLength: 8000),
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
  };
}

class DeviceSettings {
  const DeviceSettings({
    this.accessMode = DeviceAccessMode.auto,
    this.autoFallback = true,
    this.rootExecutionMode = RootExecutionMode.auto,
    this.customSuCommand = 'su',
    this.rootScope = 'session',
  });

  factory DeviceSettings.fromJson(Object? value) {
    final json = _map(value);
    final scope = _string(json['rootScope'], 'session', maxLength: 32);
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
      customSuCommand: _string(json['customSuCommand'], 'su', maxLength: 128),
      rootScope:
          const <String>{
            'session',
            'chat',
            'action',
            'projects',
          }.contains(scope)
          ? scope
          : 'session',
    );
  }

  final DeviceAccessMode accessMode;
  final bool autoFallback;
  final RootExecutionMode rootExecutionMode;
  final String customSuCommand;

  /// AndroidHarness root scope limit: one app session, one chat, one
  /// action, or allowed projects only.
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
  };
}

/// Custom system prompt, chat instructions, and context summary rules.
class PromptSettings {
  const PromptSettings({
    this.customSystemPromptTemplate = '',
    this.chatInstructions = '',
    this.personalizationEnabled = true,
    this.activePromptName = '',
    this.enableSummaryByMessageCount = true,
    this.summaryMessageCountThreshold = 16,
    this.customSummaryRules = '',
    this.dialogueReviewEnabled = false,
    this.dialogueReviewTitle = '',
    this.maxImageHistoryUserTurns = 2,
    this.maxMediaHistoryUserTurns = 1,
  });

  factory PromptSettings.fromJson(Object? value) {
    final json = _map(value);
    return PromptSettings(
      customSystemPromptTemplate: _string(
        json['customSystemPromptTemplate'],
        '',
        maxLength: 32000,
      ),
      chatInstructions: _string(json['chatInstructions'], '', maxLength: 4000),
      personalizationEnabled: _bool(json['personalizationEnabled'], true),
      activePromptName: _string(json['activePromptName'], '', maxLength: 120),
      enableSummaryByMessageCount: _bool(
        json['enableSummaryByMessageCount'],
        true,
      ),
      summaryMessageCountThreshold: _int(
        json['summaryMessageCountThreshold'],
        16,
        2,
        200,
      ),
      customSummaryRules: _string(
        json['customSummaryRules'],
        '',
        maxLength: 8000,
      ),
      dialogueReviewEnabled: _bool(json['dialogueReviewEnabled'], false),
      dialogueReviewTitle: _string(
        json['dialogueReviewTitle'],
        '',
        maxLength: 120,
      ),
      maxImageHistoryUserTurns: _int(
        json['maxImageHistoryUserTurns'],
        2,
        0,
        20,
      ),
      maxMediaHistoryUserTurns: _int(
        json['maxMediaHistoryUserTurns'],
        1,
        0,
        20,
      ),
    );
  }

  /// Operit 1 CUSTOM_SYSTEM_PROMPT_TEMPLATE. Blank keeps the built-in
  /// template. Placeholders the built-in template uses keep working
  /// because Rust replaces the introduction section the same way.
  final String customSystemPromptTemplate;

  /// AndroidHarness chatInstructions, capped at 4000 characters.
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
          (summaryMessageCountThreshold ?? this.summaryMessageCountThreshold)
              .clamp(2, 200),
      customSummaryRules: customSummaryRules ?? this.customSummaryRules,
      dialogueReviewEnabled:
          dialogueReviewEnabled ?? this.dialogueReviewEnabled,
      dialogueReviewTitle: dialogueReviewTitle ?? this.dialogueReviewTitle,
      maxImageHistoryUserTurns:
          (maxImageHistoryUserTurns ?? this.maxImageHistoryUserTurns).clamp(
            0,
            20,
          ),
      maxMediaHistoryUserTurns:
          (maxMediaHistoryUserTurns ?? this.maxMediaHistoryUserTurns).clamp(
            0,
            20,
          ),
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
    final level = _string(json['level'], 'high', maxLength: 16);
    return ThinkingRule(
      id: _string(json['id'], '', maxLength: 120),
      name: _string(json['name'], '', maxLength: 120),
      enabled: _bool(json['enabled'], true),
      providerId: _string(json['providerId'], '', maxLength: 200),
      modelPattern: _string(json['modelPattern'], '', maxLength: 200),
      level: thinkingLevelNames.contains(level) ? level : 'high',
      budgetTokens: _int(json['budgetTokens'], 0, 0, 1000000),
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
      budgetTokens: (budgetTokens ?? this.budgetTokens).clamp(0, 1000000),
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
      ].take(64).toList(),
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
      rules: (rules ?? this.rules).take(64).toList(),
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
      providerId: _string(json['providerId'], '', maxLength: 200),
      modelId: _string(json['modelId'], '', maxLength: 200),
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

/// Provider fallback chain. A failed send retries the same target
/// [retries] times, 0 to 5, then moves to the next target, but only
/// while no output has reached the chat. Custom chain holds at
/// most four targets. Default mode uses other configured models,
/// same provider first.
class FallbackSettings {
  const FallbackSettings({
    this.mode = FallbackMode.off,
    this.retries = 0,
    this.sameProviderOnly = false,
    this.chain = const <FallbackTarget>[],
  });

  factory FallbackSettings.fromJson(Object? value) {
    final json = _map(value);
    return FallbackSettings(
      mode: fallbackModeFromStoredName(json['mode']),
      retries: _int(json['retries'], 0, 0, 5),
      sameProviderOnly: _bool(json['sameProviderOnly'], false),
      chain: <FallbackTarget>[
        for (final entry in (json['chain'] as List? ?? const <Object?>[]))
          if (entry is Map) FallbackTarget.fromJson(entry),
      ].take(4).toList(),
    );
  }

  final FallbackMode mode;
  final int retries;
  final bool sameProviderOnly;
  final List<FallbackTarget> chain;

  FallbackSettings copyWith({
    FallbackMode? mode,
    int? retries,
    bool? sameProviderOnly,
    List<FallbackTarget>? chain,
  }) {
    return FallbackSettings(
      mode: mode ?? this.mode,
      retries: (retries ?? this.retries).clamp(0, 5),
      sameProviderOnly: sameProviderOnly ?? this.sameProviderOnly,
      chain: (chain ?? this.chain).take(4).toList(),
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'mode': fallbackModeStoredName(mode),
    'retries': retries,
    'sameProviderOnly': sameProviderOnly,
    'chain': chain.map((target) => target.toJson()).toList(),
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
    final scheme = _string(json['scheme'], 'http', maxLength: 16);
    return ProxySettings(
      mode: _enum(ProxyMode.values, json['mode'], ProxyMode.inherit),
      scheme: proxySchemes.contains(scheme) ? scheme : 'http',
      host: _string(json['host'], '', maxLength: 253),
      port: _int(json['port'], 0, 0, 65535),
      username: _string(json['username'], '', maxLength: 512),
      password: _string(json['password'], '', maxLength: 512),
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
      name: _string(json['name'], '', maxLength: 200),
      value: _string(json['value'], '', maxLength: 4096),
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
      providerId: _string(json['providerId'], '', maxLength: 200),
      proxy: ProxySettings.fromJson(json['proxy']),
      headers: <StructuredHeader>[
        for (final entry in (json['headers'] as List? ?? const <Object?>[]))
          if (entry is Map) StructuredHeader.fromJson(entry),
      ].take(64).toList(),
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
      headers: (headers ?? this.headers).take(64).toList(),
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
      ].take(256).toList(),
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
      providers: (providers ?? this.providers).take(256).toList(),
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'globalProxy': globalProxy.toJson(),
    'providers': providers.map((entry) => entry.toJson()).toList(),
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
  };

  /// The object written to system_settings_v1: everything except the
  /// provider network secrets, which live in the encrypted
  /// provider_network file.
  Map<String, Object?> toStoredJson() {
    final json = toJson()..remove('providerNetwork');
    return json;
  }
}
