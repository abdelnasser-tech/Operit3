// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../data/preferences/SystemSettings.dart';
import '../../../../data/preferences/SystemSettingsStore.dart';
import '../../../theme/OperitGlassSurface.dart';
import '../components/SettingsControlStyles.dart';

/// Settings panels for the Operit 1 and AndroidHarness system
/// categories: Browser, Notifications, Accessibility, Floating,
/// Scheduler, and Device, plus the custom system prompt and context
/// summary rules. Every control writes through SystemSettingsStore
/// and has a live consumer, see SystemSettings.dart for sources,
/// defaults, and ranges.
class _Panel extends StatefulWidget {
  const _Panel({required this.builder});

  final Widget Function(BuildContext context, SystemSettings settings) builder;

  @override
  State<_Panel> createState() => _PanelState();
}

class _PanelState extends State<_Panel> {
  @override
  void initState() {
    super.initState();
    unawaited(SystemSettingsStore.instance.load());
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<SystemSettings>(
      valueListenable: SystemSettingsStore.current,
      builder: (context, settings, _) => ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
        children: <Widget>[widget.builder(context, settings)],
      ),
    );
  }
}

Future<void> _save(BuildContext context, SystemSettings next) async {
  try {
    await SystemSettingsStore.instance.save(next);
  } catch (error) {
    if (context.mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Could not save: $error')));
    }
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.title, required this.children});

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: OperitGlassSurface(
        color: colorScheme.surfaceContainerHighest.withValues(alpha: 0.36),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: colorScheme.outlineVariant.withValues(alpha: 0.18),
        ),
        material: true,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                title,
                style: SettingsControlStyles.sectionTitleTextStyle(context),
              ),
              const SizedBox(height: 6),
              ...children,
            ],
          ),
        ),
      ),
    );
  }
}

class _Switch extends StatelessWidget {
  const _Switch({
    required this.title,
    required this.help,
    required this.value,
    required this.onChanged,
  });

  final String title;
  final String help;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return SwitchListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      visualDensity: VisualDensity.compact,
      title: Text(title),
      subtitle: Text(help),
      value: value,
      onChanged: onChanged,
    );
  }
}

class _Choice<T> extends StatelessWidget {
  const _Choice({
    required this.title,
    required this.help,
    required this.value,
    required this.options,
    required this.onChanged,
  });

  final String title;
  final String help;
  final T value;
  final List<(T, String)> options;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(title),
          Text(
            help,
            style: TextStyle(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
              fontSize: 12,
            ),
          ),
          const SizedBox(height: 4),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: <Widget>[
              for (final (option, label) in options)
                ChoiceChip(
                  label: Text(label),
                  selected: option == value,
                  onSelected: (_) => onChanged(option),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Slider extends StatelessWidget {
  const _Slider({
    required this.title,
    required this.help,
    required this.value,
    required this.min,
    required this.max,
    required this.valueText,
    required this.onChanged,
  });

  final String title;
  final String help;
  final int value;
  final int min;
  final int max;
  final String valueText;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(child: Text(title)),
              Text(
                valueText,
                style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
          Text(
            help,
            style: TextStyle(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
              fontSize: 12,
            ),
          ),
          Slider(
            value: value.clamp(min, max).toDouble(),
            min: min.toDouble(),
            max: max.toDouble(),
            divisions: max - min,
            label: valueText,
            onChanged: (next) => onChanged(next.round()),
          ),
        ],
      ),
    );
  }
}

class _TextField extends StatefulWidget {
  const _TextField({
    required this.title,
    required this.help,
    required this.value,
    required this.onSaved,
    this.validator,
    this.maxLines = 1,
    this.maxLength,
  });

  final String title;
  final String help;
  final String value;
  final ValueChanged<String> onSaved;
  final String? Function(String value)? validator;
  final int maxLines;
  final int? maxLength;

  @override
  State<_TextField> createState() => _TextFieldState();
}

class _TextFieldState extends State<_TextField> {
  late final TextEditingController _controller = TextEditingController(
    text: widget.value,
  );
  String? _error;

  @override
  void didUpdateWidget(covariant _TextField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.value != widget.value &&
        _controller.text == oldWidget.value) {
      _controller.text = widget.value;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final value = _controller.text.trim();
    final error = widget.validator?.call(value);
    setState(() => _error = error);
    if (error == null) widget.onSaved(value);
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: TextField(
        controller: _controller,
        maxLines: widget.maxLines,
        maxLength: widget.maxLength,
        decoration: InputDecoration(
          labelText: widget.title,
          helperText: widget.help,
          helperMaxLines: 3,
          errorText: _error,
          suffixIcon: IconButton(
            icon: const Icon(Icons.check),
            tooltip: 'Save',
            onPressed: _submit,
          ),
        ),
        onSubmitted: (_) => _submit(),
      ),
    );
  }
}

class BrowserSettingsPanel extends StatelessWidget {
  const BrowserSettingsPanel({super.key});

  @override
  Widget build(BuildContext context) {
    return _Panel(
      builder: (context, settings) {
        final browser = settings.browser;
        void update(BrowserSettings next) =>
            unawaited(_save(context, settings.copyWith(browser: next)));
        return Column(
          children: <Widget>[
            _Card(
              title: 'Browser',
              children: <Widget>[
                _TextField(
                  title: 'Homepage URL',
                  help:
                      'Page the browser home button opens. Blank uses the built-in start page with search, bookmarks, and recent pages.',
                  value: browser.homepageUrl,
                  validator: validateBrowserUrl,
                  onSaved: (value) =>
                      update(browser.copyWith(homepageUrl: value)),
                ),
                _TextField(
                  title: 'New tab URL',
                  help:
                      'Page a new tab opens. Blank uses the built-in start page.',
                  value: browser.newTabUrl,
                  validator: validateBrowserUrl,
                  onSaved: (value) =>
                      update(browser.copyWith(newTabUrl: value)),
                ),
                _Choice<BrowserSearchEngine>(
                  title: 'Search engine',
                  help:
                      'Engine used when the address bar text is not a URL. Bing is the previous built-in default.',
                  value: browser.searchEngine,
                  options: const <(BrowserSearchEngine, String)>[
                    (BrowserSearchEngine.bing, 'Bing'),
                    (BrowserSearchEngine.google, 'Google'),
                    (BrowserSearchEngine.duckduckgo, 'DuckDuckGo'),
                    (BrowserSearchEngine.brave, 'Brave'),
                    (BrowserSearchEngine.yandex, 'Yandex'),
                    (BrowserSearchEngine.baidu, 'Baidu'),
                    (BrowserSearchEngine.custom, 'Custom'),
                  ],
                  onChanged: (value) =>
                      update(browser.copyWith(searchEngine: value)),
                ),
                if (browser.searchEngine == BrowserSearchEngine.custom)
                  _TextField(
                    title: 'Custom search URL',
                    help:
                        'Must contain {query}, for example https://example.com/search?q={query}.',
                    value: browser.customSearchUrl,
                    validator: validateSearchTemplate,
                    onSaved: (value) =>
                        update(browser.copyWith(customSearchUrl: value)),
                  ),
                _Switch(
                  title: 'JavaScript',
                  help:
                      'Allow pages to run JavaScript. Turning this off breaks most sites and browser automation, and applies to new tabs.',
                  value: browser.javaScriptEnabled,
                  onChanged: (value) =>
                      update(browser.copyWith(javaScriptEnabled: value)),
                ),
                _Choice<BrowserCookiePolicy>(
                  title: 'Cookies',
                  help:
                      'Accept all, accept first-party only, or block all by clearing cookies after each page load. Blocking signs you out of sites.',
                  value: browser.cookiePolicy,
                  options: const <(BrowserCookiePolicy, String)>[
                    (BrowserCookiePolicy.acceptAll, 'Accept all'),
                    (BrowserCookiePolicy.acceptFirstParty, 'First-party only'),
                    (BrowserCookiePolicy.blockAll, 'Block all'),
                  ],
                  onChanged: (value) =>
                      update(browser.copyWith(cookiePolicy: value)),
                ),
                _Choice<BrowserUserAgentMode>(
                  title: 'User agent',
                  help:
                      'System uses the WebView default. Desktop and mobile override the per-tab desktop mode default. Custom sends your exact string.',
                  value: browser.userAgentMode,
                  options: const <(BrowserUserAgentMode, String)>[
                    (BrowserUserAgentMode.system, 'System'),
                    (BrowserUserAgentMode.desktop, 'Desktop'),
                    (BrowserUserAgentMode.mobile, 'Mobile'),
                    (BrowserUserAgentMode.custom, 'Custom'),
                  ],
                  onChanged: (value) =>
                      update(browser.copyWith(userAgentMode: value)),
                ),
                if (browser.userAgentMode == BrowserUserAgentMode.custom)
                  _TextField(
                    title: 'Custom user agent',
                    help: 'Exact User-Agent header value, 512 characters max.',
                    value: browser.customUserAgent,
                    maxLength: 512,
                    validator: (value) => value.isEmpty
                        ? 'Enter a user agent, or choose System above.'
                        : null,
                    onSaved: (value) =>
                        update(browser.copyWith(customUserAgent: value)),
                  ),
                _Switch(
                  title: 'Desktop mode for new tabs',
                  help:
                      'New tabs start in desktop mode. Each tab can still switch in the browser menu.',
                  value: browser.desktopModeDefault,
                  onChanged: (value) =>
                      update(browser.copyWith(desktopModeDefault: value)),
                ),
                _Switch(
                  title: 'Pinch zoom',
                  help: 'Allow pinch zoom on pages in new tabs.',
                  value: browser.zoomEnabled,
                  onChanged: (value) =>
                      update(browser.copyWith(zoomEnabled: value)),
                ),
              ],
            ),
            _Card(
              title: 'Downloads and exit',
              children: <Widget>[
                _Switch(
                  title: 'Ask where to save downloads',
                  help:
                      'Show the download sheet for every download instead of saving straight to the download directory.',
                  value: browser.downloadAskWhereToSave,
                  onChanged: (value) =>
                      update(browser.copyWith(downloadAskWhereToSave: value)),
                ),
                _TextField(
                  title: 'Download directory',
                  help:
                      'Folder downloads save to when not asking. Blank uses the built-in browser download store.',
                  value: browser.downloadDirectory,
                  onSaved: (value) =>
                      update(browser.copyWith(downloadDirectory: value)),
                ),
                _Switch(
                  title: 'Clear cookies when a tab closes',
                  help: 'Cookies are cleared when a browser tab is closed.',
                  value: browser.clearCookiesOnExit,
                  onChanged: (value) =>
                      update(browser.copyWith(clearCookiesOnExit: value)),
                ),
                _Switch(
                  title: 'Clear cache when a tab closes',
                  help: 'The WebView cache is cleared when a tab is closed.',
                  value: browser.clearCacheOnExit,
                  onChanged: (value) =>
                      update(browser.copyWith(clearCacheOnExit: value)),
                ),
                _Slider(
                  title: 'Visit web wait',
                  help:
                      'Seconds the visit-web tool waits after a page loads before reading it. 0 returns immediately. Operit 1 range 0 to 10.',
                  value: browser.visitWebWaitSeconds,
                  min: 0,
                  max: 10,
                  valueText: '${browser.visitWebWaitSeconds} s',
                  onChanged: (value) =>
                      update(browser.copyWith(visitWebWaitSeconds: value)),
                ),
              ],
            ),
          ],
        );
      },
    );
  }
}

class NotificationsSettingsPanel extends StatelessWidget {
  const NotificationsSettingsPanel({super.key});

  @override
  Widget build(BuildContext context) {
    return _Panel(
      builder: (context, settings) {
        final display = settings.display;
        void update(DisplaySettings next) =>
            unawaited(_save(context, settings.copyWith(display: next)));
        return Column(
          children: <Widget>[
            _Card(
              title: 'Reply notifications',
              children: <Widget>[
                _Switch(
                  title: 'Reply notification',
                  help:
                      'Notify when the assistant finishes a reply. Operit 1 default on.',
                  value: display.enableReplyNotification,
                  onChanged: (value) =>
                      update(display.copyWith(enableReplyNotification: value)),
                ),
                _Switch(
                  title: 'Notification sound',
                  help:
                      'Play a sound with the reply notification. Default off.',
                  value: display.enableReplyNotificationSound,
                  onChanged: (value) => update(
                    display.copyWith(enableReplyNotificationSound: value),
                  ),
                ),
                _Switch(
                  title: 'Notification vibration',
                  help: 'Vibrate with the reply notification. Default off.',
                  value: display.enableReplyNotificationVibration,
                  onChanged: (value) => update(
                    display.copyWith(enableReplyNotificationVibration: value),
                  ),
                ),
                _Switch(
                  title: 'Only when the app is in the background',
                  help:
                      'Suppress the notification while you are looking at the app. This is the previous built-in behavior.',
                  value: display.notifyOnlyWhenBackground,
                  onChanged: (value) =>
                      update(display.copyWith(notifyOnlyWhenBackground: value)),
                ),
                _Switch(
                  title: 'Run error notifications',
                  help:
                      'Notify when a background run fails, separate from results.',
                  value: display.runErrorNotifications,
                  onChanged: (value) =>
                      update(display.copyWith(runErrorNotifications: value)),
                ),
                _Switch(
                  title: 'Run result notifications',
                  help: 'Notify when a background run finishes with a result.',
                  value: display.runResultNotifications,
                  onChanged: (value) =>
                      update(display.copyWith(runResultNotifications: value)),
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  title: const Text('Android notification settings'),
                  subtitle: const Text(
                    'Open the system page for this app, where channels, sound, and importance are controlled by Android.',
                  ),
                  trailing: const Icon(Icons.open_in_new),
                  onTap: () => unawaited(
                    const MethodChannel('operit/runtime').invokeMethod<void>(
                      'hostOnboardingRequestPermission',
                      <String, Object?>{
                        'hostId': 'android',
                        'requirementId': 'android.notifications',
                      },
                    ),
                  ),
                ),
              ],
            ),
            _Card(
              title: 'Display and behavior',
              children: <Widget>[
                _Switch(
                  title: 'FPS counter',
                  help: 'Show a frames per second overlay. Default off.',
                  value: display.showFpsCounter,
                  onChanged: (value) =>
                      update(display.copyWith(showFpsCounter: value)),
                ),
                _Switch(
                  title: 'Navigation animation',
                  help:
                      'Animate screen changes. Turning this off disables animations app-wide. Default on.',
                  value: display.enableNavigationAnimation,
                  onChanged: (value) => update(
                    display.copyWith(enableNavigationAnimation: value),
                  ),
                ),
                _Switch(
                  title: 'Start with a new chat',
                  help:
                      'Open a fresh chat on launch instead of resuming the last chat. Default off.',
                  value: display.startWithNewChat,
                  onChanged: (value) =>
                      update(display.copyWith(startWithNewChat: value)),
                ),
                _Switch(
                  title: 'Keep screen on while outputting',
                  help:
                      'Keep the screen awake while the assistant is replying. Operit 1 default on.',
                  value: display.keepScreenOnWhileOutputting,
                  onChanged: (value) => update(
                    display.copyWith(keepScreenOnWhileOutputting: value),
                  ),
                ),
                _Switch(
                  title: 'Background keep-alive',
                  help:
                      'Keep the foreground service running when idle so background work is not closed. Default off, uses battery.',
                  value: display.enableBackgroundKeepAlive,
                  onChanged: (value) => update(
                    display.copyWith(enableBackgroundKeepAlive: value),
                  ),
                ),
                _Switch(
                  title: 'Experimental virtual display',
                  help:
                      'Allow automation on a virtual display. Operit 1 default on.',
                  value: display.enableExperimentalVirtualDisplay,
                  onChanged: (value) => update(
                    display.copyWith(enableExperimentalVirtualDisplay: value),
                  ),
                ),
                _Switch(
                  title: 'Hide runtime task view',
                  help: 'Hide the runtime task indicator while tools run.',
                  value: display.hideRuntimeTaskView,
                  onChanged: (value) =>
                      update(display.copyWith(hideRuntimeTaskView: value)),
                ),
                _Choice<ToolCollapseMode>(
                  title: 'Tool collapse mode',
                  help:
                      'Read-only collapses groups of read-only tools, All collapses any tool group, Full never collapses. Operit 1 default All.',
                  value: display.toolCollapseMode,
                  options: const <(ToolCollapseMode, String)>[
                    (ToolCollapseMode.readOnly, 'Read-only'),
                    (ToolCollapseMode.all, 'All'),
                    (ToolCollapseMode.full, 'Full'),
                  ],
                  onChanged: (value) =>
                      update(display.copyWith(toolCollapseMode: value)),
                ),
                _Choice<StatusIndicatorStyle>(
                  title: 'Automation status indicator',
                  help:
                      'How automation activity is shown: a top bar, or the Operit 1 fullscreen rainbow border.',
                  value: display.statusIndicatorStyle,
                  options: const <(StatusIndicatorStyle, String)>[
                    (StatusIndicatorStyle.topBar, 'Top bar'),
                    (
                      StatusIndicatorStyle.fullscreenRainbow,
                      'Fullscreen rainbow',
                    ),
                  ],
                  onChanged: (value) =>
                      update(display.copyWith(statusIndicatorStyle: value)),
                ),
              ],
            ),
            _Card(
              title: 'Screenshots and virtual display',
              children: <Widget>[
                _Choice<ScreenshotFormat>(
                  title: 'Screenshot format',
                  help:
                      'JPG is smaller, PNG is lossless. Operit 1 default JPG.',
                  value: display.screenshotFormat,
                  options: const <(ScreenshotFormat, String)>[
                    (ScreenshotFormat.jpg, 'JPG'),
                    (ScreenshotFormat.png, 'PNG'),
                  ],
                  onChanged: (value) =>
                      update(display.copyWith(screenshotFormat: value)),
                ),
                _Slider(
                  title: 'Screenshot quality',
                  help: 'JPG quality 10 to 100. Operit 1 default 75.',
                  value: display.screenshotQuality,
                  min: 10,
                  max: 100,
                  valueText: '${display.screenshotQuality}',
                  onChanged: (value) =>
                      update(display.copyWith(screenshotQuality: value)),
                ),
                _Slider(
                  title: 'Screenshot scale',
                  help:
                      'Screenshot size as a percent of the screen, 25 to 100. Operit 1 default 75.',
                  value: display.screenshotScalePercent,
                  min: 25,
                  max: 100,
                  valueText: '${display.screenshotScalePercent}%',
                  onChanged: (value) =>
                      update(display.copyWith(screenshotScalePercent: value)),
                ),
                _Slider(
                  title: 'Virtual display bitrate',
                  help:
                      'Virtual display stream bitrate in kbps, 500 to 20000. Operit 1 default 3000.',
                  value: display.virtualDisplayBitrateKbps,
                  min: 500,
                  max: 20000,
                  valueText: '${display.virtualDisplayBitrateKbps} kbps',
                  onChanged: (value) => update(
                    display.copyWith(virtualDisplayBitrateKbps: value),
                  ),
                ),
              ],
            ),
          ],
        );
      },
    );
  }
}

class AccessibilitySettingsPanel extends StatelessWidget {
  const AccessibilitySettingsPanel({super.key});

  @override
  Widget build(BuildContext context) {
    return _Panel(
      builder: (context, settings) {
        final a11y = settings.accessibility;
        void update(AccessibilitySettings next) =>
            unawaited(_save(context, settings.copyWith(accessibility: next)));
        return Column(
          children: <Widget>[
            _Card(
              title: 'Accessibility',
              children: <Widget>[
                _Switch(
                  title: 'UI accessibility mode',
                  help:
                      'Optimize UI automation for TalkBack users: readable operation steps first and cautious auto-click. Operit 1 default off.',
                  value: a11y.uiAccessibilityMode,
                  onChanged: (value) =>
                      update(a11y.copyWith(uiAccessibilityMode: value)),
                ),
                _Switch(
                  title: 'Readable operation steps first',
                  help:
                      'Present automation steps as readable text before coordinates and raw actions.',
                  value: a11y.readableStepsFirst,
                  onChanged: (value) =>
                      update(a11y.copyWith(readableStepsFirst: value)),
                ),
                _Switch(
                  title: 'Cautious auto-click',
                  help:
                      'Automation waits and re-checks the target before clicking, instead of clicking immediately.',
                  value: a11y.cautiousAutoClick,
                  onChanged: (value) =>
                      update(a11y.copyWith(cautiousAutoClick: value)),
                ),
                _Switch(
                  title: 'Large touch targets',
                  help:
                      'Use larger minimum touch targets and text scaling in settings lists.',
                  value: a11y.largeTouchTargets,
                  onChanged: (value) =>
                      update(a11y.copyWith(largeTouchTargets: value)),
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  title: const Text('Accessibility service setup'),
                  subtitle: const Text(
                    'Install the companion package and enable it in system settings. On Android 11 and above, an authorized Shizuku or Root UI server can be used instead.',
                  ),
                  trailing: const Icon(Icons.open_in_new),
                  onTap: () => unawaited(
                    const MethodChannel('operit/runtime').invokeMethod<void>(
                      'hostOnboardingRequestPermission',
                      <String, Object?>{
                        'hostId': 'android',
                        'requirementId': 'android.accessibility',
                      },
                    ),
                  ),
                ),
              ],
            ),
          ],
        );
      },
    );
  }
}

class FloatingSettingsPanel extends StatelessWidget {
  const FloatingSettingsPanel({super.key});

  @override
  Widget build(BuildContext context) {
    return _Panel(
      builder: (context, settings) {
        final floating = settings.floating;
        void update(FloatingSettings next) =>
            unawaited(_save(context, settings.copyWith(floating: next)));
        const modes = <(FloatingModeKind, String)>[
          (FloatingModeKind.window, 'Window'),
          (FloatingModeKind.ball, 'Chat ball'),
          (FloatingModeKind.voiceBall, 'Voice ball'),
          (FloatingModeKind.fullscreen, 'Fullscreen'),
          (FloatingModeKind.resultDisplay, 'Result display'),
          (FloatingModeKind.screenOcr, 'Screen OCR'),
        ];
        return Column(
          children: <Widget>[
            _Card(
              title: 'Floating modes',
              children: <Widget>[
                _Choice<FloatingModeKind>(
                  title: 'Default mode',
                  help:
                      'Mode started when floating chat is launched without naming a mode. Operit 1 modes: window, ball, voice ball, fullscreen, result display, screen OCR.',
                  value: floating.defaultMode,
                  options: modes,
                  onChanged: (value) =>
                      update(floating.copyWith(defaultMode: value)),
                ),
                _Slider(
                  title: 'Ball size',
                  help: 'Floating ball diameter, 40 to 96 dp.',
                  value: floating.ballSizeDp,
                  min: 40,
                  max: 96,
                  valueText: '${floating.ballSizeDp} dp',
                  onChanged: (value) =>
                      update(floating.copyWith(ballSizeDp: value)),
                ),
                _Switch(
                  title: 'Snap ball to edge',
                  help:
                      'The ball snaps to the nearest screen edge when released.',
                  value: floating.snapToEdge,
                  onChanged: (value) =>
                      update(floating.copyWith(snapToEdge: value)),
                ),
                _Switch(
                  title: 'Save window state',
                  help:
                      'Remember floating window position and size between launches.',
                  value: floating.saveWindowState,
                  onChanged: (value) =>
                      update(floating.copyWith(saveWindowState: value)),
                ),
                _Slider(
                  title: 'Startup timeout',
                  help:
                      'How long starting the floating service may take, 1 to 120 seconds.',
                  value: floating.timeoutMs ~/ 1000,
                  min: 1,
                  max: 120,
                  valueText: '${floating.timeoutMs ~/ 1000} s',
                  onChanged: (value) =>
                      update(floating.copyWith(timeoutMs: value * 1000)),
                ),
                _Switch(
                  title: 'Keep existing floating service',
                  help:
                      'Reuse a running floating service instead of replacing it.',
                  value: floating.keepIfExists,
                  onChanged: (value) =>
                      update(floating.copyWith(keepIfExists: value)),
                ),
              ],
            ),
            _Card(
              title: 'Home screen widget',
              children: <Widget>[
                _TextField(
                  title: 'Widget title',
                  help: 'Title shown on the home screen widget.',
                  value: floating.widgetTitle,
                  maxLength: 80,
                  validator: (value) => value.isEmpty
                      ? 'The widget title cannot be empty.'
                      : null,
                  onSaved: (value) =>
                      update(floating.copyWith(widgetTitle: value)),
                ),
                _TextField(
                  title: 'Widget subtitle',
                  help: 'Subtitle shown under the widget title.',
                  value: floating.widgetSubtitle,
                  maxLength: 120,
                  onSaved: (value) =>
                      update(floating.copyWith(widgetSubtitle: value)),
                ),
                _Choice<FloatingModeKind>(
                  title: 'Widget button mode',
                  help: 'Mode the widget button starts.',
                  value: floating.widgetMode,
                  options: modes,
                  onChanged: (value) =>
                      update(floating.copyWith(widgetMode: value)),
                ),
              ],
            ),
          ],
        );
      },
    );
  }
}

class SchedulerSettingsPanel extends StatelessWidget {
  const SchedulerSettingsPanel({super.key});

  @override
  Widget build(BuildContext context) {
    return _Panel(
      builder: (context, settings) {
        void update(List<ScheduledAutomation> next) =>
            unawaited(_save(context, settings.copyWith(schedules: next)));
        return Column(
          children: <Widget>[
            _Card(
              title: 'Scheduled automations',
              children: <Widget>[
                const Text(
                  'Schedules fire while the app process is alive, including with background keep-alive on. A slot never fires twice: the last fired time is recorded before the notification is sent. Manual schedules only run from Run now.',
                ),
                const SizedBox(height: 8),
                for (final schedule in settings.schedules)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    dense: true,
                    title: Text(
                      schedule.title.isEmpty ? schedule.prompt : schedule.title,
                    ),
                    subtitle: Text(
                      '${schedule.kind.name} at '
                      '${schedule.hour.toString().padLeft(2, '0')}:'
                      '${schedule.minute.toString().padLeft(2, '0')}'
                      '${schedule.enabled ? '' : ', paused'}'
                      '\n${schedule.prompt}',
                    ),
                    isThreeLine: true,
                    trailing: Wrap(
                      spacing: 0,
                      children: <Widget>[
                        IconButton(
                          icon: Icon(
                            schedule.enabled
                                ? Icons.pause_circle_outline
                                : Icons.play_circle_outline,
                          ),
                          tooltip: schedule.enabled ? 'Pause' : 'Resume',
                          onPressed: () => update(<ScheduledAutomation>[
                            for (final item in settings.schedules)
                              item.id == schedule.id
                                  ? item.copyWith(enabled: !item.enabled)
                                  : item,
                          ]),
                        ),
                        IconButton(
                          icon: const Icon(Icons.delete_outline),
                          tooltip: 'Cancel schedule',
                          onPressed: () => update(<ScheduledAutomation>[
                            for (final item in settings.schedules)
                              if (item.id != schedule.id) item,
                          ]),
                        ),
                      ],
                    ),
                  ),
                Align(
                  alignment: Alignment.centerLeft,
                  child: FilledButton.icon(
                    icon: const Icon(Icons.add),
                    label: const Text('Add schedule'),
                    onPressed: () async {
                      final created = await showDialog<ScheduledAutomation>(
                        context: context,
                        builder: (_) => const _ScheduleDialog(),
                      );
                      if (created != null) {
                        update(<ScheduledAutomation>[
                          ...settings.schedules,
                          created,
                        ]);
                      }
                    },
                  ),
                ),
              ],
            ),
          ],
        );
      },
    );
  }
}

class _ScheduleDialog extends StatefulWidget {
  const _ScheduleDialog();

  @override
  State<_ScheduleDialog> createState() => _ScheduleDialogState();
}

class _ScheduleDialogState extends State<_ScheduleDialog> {
  final TextEditingController _title = TextEditingController();
  final TextEditingController _prompt = TextEditingController();
  ScheduleKind _kind = ScheduleKind.daily;
  TimeOfDay _time = const TimeOfDay(hour: 9, minute: 0);
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    _prompt.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Add schedule'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            TextField(
              controller: _title,
              maxLength: 120,
              decoration: const InputDecoration(labelText: 'Title'),
            ),
            TextField(
              controller: _prompt,
              maxLines: 3,
              maxLength: 8000,
              decoration: const InputDecoration(
                labelText: 'Prompt',
                helperText: 'Sent as the scheduled reminder text.',
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              children: <Widget>[
                for (final kind in ScheduleKind.values)
                  ChoiceChip(
                    label: Text(kind.name),
                    selected: kind == _kind,
                    onSelected: (_) => setState(() => _kind = kind),
                  ),
              ],
            ),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('Time ${_time.format(context)}'),
              subtitle: const Text(
                'Daily and once use hour and minute. Hourly uses the minute of every hour.',
              ),
              trailing: const Icon(Icons.schedule),
              onTap: () async {
                final picked = await showTimePicker(
                  context: context,
                  initialTime: _time,
                );
                if (picked != null) setState(() => _time = picked);
              },
            ),
            if (_error != null)
              Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
          ],
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () {
            if (_prompt.text.trim().isEmpty) {
              setState(() => _error = 'A prompt is required.');
              return;
            }
            final now = DateTime.now();
            Navigator.of(context).pop(
              ScheduledAutomation(
                id: now.microsecondsSinceEpoch.toString(),
                title: _title.text.trim(),
                prompt: _prompt.text.trim(),
                kind: _kind,
                hour: _time.hour,
                minute: _time.minute,
                createdAtMs: now.millisecondsSinceEpoch,
              ),
            );
          },
          child: const Text('Add'),
        ),
      ],
    );
  }
}

class DeviceSettingsPanel extends StatelessWidget {
  const DeviceSettingsPanel({super.key});

  static const MethodChannel _channel = MethodChannel('operit/runtime');

  @override
  Widget build(BuildContext context) {
    return _Panel(
      builder: (context, settings) {
        final device = settings.device;
        void update(DeviceSettings next) =>
            unawaited(_save(context, settings.copyWith(device: next)));
        return Column(
          children: <Widget>[
            _Card(
              title: 'Device access',
              children: <Widget>[
                _Choice<DeviceAccessMode>(
                  title: 'Access mode',
                  help:
                      'Auto picks an authorized route. Normal never uses Shizuku or Root. Shizuku and Root force that route. Both allows either.',
                  value: device.accessMode,
                  options: const <(DeviceAccessMode, String)>[
                    (DeviceAccessMode.auto, 'Auto'),
                    (DeviceAccessMode.normal, 'Normal'),
                    (DeviceAccessMode.shizuku, 'Shizuku'),
                    (DeviceAccessMode.root, 'Root'),
                    (DeviceAccessMode.both, 'Both'),
                  ],
                  onChanged: (value) {
                    final next = device.copyWith(accessMode: value);
                    update(next);
                    unawaited(_applyAccessMode(next));
                  },
                ),
                _Switch(
                  title: 'Automatic fallback',
                  help:
                      'If the chosen route is unavailable, fall back to another authorized route instead of failing.',
                  value: device.autoFallback,
                  onChanged: (value) {
                    final next = device.copyWith(autoFallback: value);
                    update(next);
                    unawaited(_applyAccessMode(next));
                  },
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  title: const Text('Shizuku setup'),
                  subtitle: const Text(
                    'Open Shizuku management. The built-in service can be activated with Root or wireless debugging, and an external Shizuku or Sui can also be selected.',
                  ),
                  trailing: const Icon(Icons.open_in_new),
                  onTap: () => unawaited(
                    _channel.invokeMethod<void>(
                      'hostOnboardingRequestPermission',
                      <String, Object?>{
                        'hostId': 'android',
                        'requirementId': 'android.shizuku',
                      },
                    ),
                  ),
                ),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  title: const Text('Accessibility setup'),
                  subtitle: const Text(
                    'Install the accessibility companion and enable it in system settings.',
                  ),
                  trailing: const Icon(Icons.open_in_new),
                  onTap: () => unawaited(
                    _channel.invokeMethod<void>(
                      'hostOnboardingRequestPermission',
                      <String, Object?>{
                        'hostId': 'android',
                        'requirementId': 'android.accessibility',
                      },
                    ),
                  ),
                ),
              ],
            ),
            _Card(
              title: 'Root',
              children: <Widget>[
                _Choice<RootExecutionMode>(
                  title: 'Root execution mode',
                  help:
                      'Auto tries the library transport then exec. Force library is the Magisk-style su session. Force exec runs the su command directly, the KernelSU-style path. Saving verifies Root identity on the device.',
                  value: device.rootExecutionMode,
                  options: const <(RootExecutionMode, String)>[
                    (RootExecutionMode.auto, 'Auto'),
                    (RootExecutionMode.libsu, 'Force library (Magisk)'),
                    (RootExecutionMode.exec, 'Force exec (KernelSU)'),
                  ],
                  onChanged: (value) async {
                    update(device.copyWith(rootExecutionMode: value));
                    await _applyRootSettings(
                      context,
                      device.copyWith(rootExecutionMode: value),
                    );
                  },
                ),
                _TextField(
                  title: 'Custom su command',
                  help:
                      'Command used for Root, default su. Saving verifies Root identity with this command.',
                  value: device.customSuCommand,
                  validator: validateSuCommand,
                  onSaved: (value) async {
                    final next = device.copyWith(customSuCommand: value);
                    update(next);
                    await _applyRootSettings(context, next);
                  },
                ),
                _Choice<String>(
                  title: 'Root scope limit',
                  help:
                      'Root is limited by default to one app session. It can be narrowed to one chat or one action, or limited to allowed projects.',
                  value: device.rootScope,
                  options: const <(String, String)>[
                    ('session', 'One app session'),
                    ('chat', 'One chat'),
                    ('action', 'One action'),
                    ('projects', 'Allowed projects'),
                  ],
                  onChanged: (value) =>
                      update(device.copyWith(rootScope: value)),
                ),
              ],
            ),
          ],
        );
      },
    );
  }

  Future<void> _applyAccessMode(DeviceSettings device) async {
    try {
      await _channel.invokeMethod<void>(
        'setDeviceAccessMode',
        <String, Object?>{
          'accessMode': device.accessMode.name,
          'autoFallback': device.autoFallback,
        },
      );
    } catch (_) {
      // Non-Android hosts have no native privileged route to gate.
      // The stored setting still applies when Android runs it.
    }
  }

  Future<void> _applyRootSettings(
    BuildContext context,
    DeviceSettings device,
  ) async {
    try {
      await _channel.invokeMethod<void>(
        'hostOnboardingRequestPermission',
        <String, Object?>{
          'hostId': 'android',
          'requirementId': 'android.root',
          'rootExecutionMode': device.rootExecutionMode.name,
          'suCommand': device.customSuCommand,
        },
      );
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Root settings verified and saved.')),
        );
      }
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Root verification failed: $error')),
        );
      }
    }
  }
}

class PromptSettingsPanel extends StatelessWidget {
  const PromptSettingsPanel({super.key});

  @override
  Widget build(BuildContext context) {
    return _Panel(
      builder: (context, settings) {
        final prompt = settings.prompt;
        void update(PromptSettings next) =>
            unawaited(_save(context, settings.copyWith(prompt: next)));
        return Column(
          children: <Widget>[
            _Card(
              title: 'Custom system prompt',
              children: <Widget>[
                _TextField(
                  title: 'Active prompt name',
                  help:
                      'Name of the active prompt profile. Blank means no named profile.',
                  value: prompt.activePromptName,
                  maxLength: 120,
                  onSaved: (value) =>
                      update(prompt.copyWith(activePromptName: value)),
                ),
                _Switch(
                  title: 'Personalization',
                  help:
                      'Include your profile and preferences in the system prompt.',
                  value: prompt.personalizationEnabled,
                  onChanged: (value) =>
                      update(prompt.copyWith(personalizationEnabled: value)),
                ),
                _TextField(
                  title: 'Chat instructions',
                  help:
                      'Instructions added to every chat, 4000 characters max.',
                  value: prompt.chatInstructions,
                  maxLines: 5,
                  maxLength: 4000,
                  onSaved: (value) =>
                      update(prompt.copyWith(chatInstructions: value)),
                ),
                _TextField(
                  title: 'Custom system prompt template',
                  help:
                      'Replaces the built-in system prompt template. Blank keeps the built-in template. The introduction section placeholder keeps working the same way.',
                  value: prompt.customSystemPromptTemplate,
                  maxLines: 8,
                  maxLength: 32000,
                  onSaved: (value) => update(
                    prompt.copyWith(customSystemPromptTemplate: value),
                  ),
                ),
              ],
            ),
            _Card(
              title: 'Context summary',
              children: <Widget>[
                _Switch(
                  title: 'Summary by message count',
                  help:
                      'Summarize after a number of messages, in addition to the token threshold in model settings. Operit 1 default on.',
                  value: prompt.enableSummaryByMessageCount,
                  onChanged: (value) => update(
                    prompt.copyWith(enableSummaryByMessageCount: value),
                  ),
                ),
                _Slider(
                  title: 'Message count threshold',
                  help: 'Messages before summarizing, 2 to 200. Default 16.',
                  value: prompt.summaryMessageCountThreshold,
                  min: 2,
                  max: 200,
                  valueText: '${prompt.summaryMessageCountThreshold}',
                  onChanged: (value) => update(
                    prompt.copyWith(summaryMessageCountThreshold: value),
                  ),
                ),
                _TextField(
                  title: 'Custom summary rules',
                  help: 'Extra rules appended to the summary prompt.',
                  value: prompt.customSummaryRules,
                  maxLines: 5,
                  maxLength: 8000,
                  onSaved: (value) =>
                      update(prompt.copyWith(customSummaryRules: value)),
                ),
                _Switch(
                  title: 'Dialogue review',
                  help: 'Review the dialogue section during summarization.',
                  value: prompt.dialogueReviewEnabled,
                  onChanged: (value) =>
                      update(prompt.copyWith(dialogueReviewEnabled: value)),
                ),
                _TextField(
                  title: 'Dialogue review title',
                  help: 'Title used for the dialogue review section.',
                  value: prompt.dialogueReviewTitle,
                  maxLength: 120,
                  onSaved: (value) =>
                      update(prompt.copyWith(dialogueReviewTitle: value)),
                ),
                _Slider(
                  title: 'Image history turns kept',
                  help:
                      'User turns whose images stay in context, 0 to 20. Default 2.',
                  value: prompt.maxImageHistoryUserTurns,
                  min: 0,
                  max: 20,
                  valueText: '${prompt.maxImageHistoryUserTurns}',
                  onChanged: (value) =>
                      update(prompt.copyWith(maxImageHistoryUserTurns: value)),
                ),
                _Slider(
                  title: 'Media history turns kept',
                  help:
                      'User turns whose media stays in context, 0 to 20. Default 1.',
                  value: prompt.maxMediaHistoryUserTurns,
                  min: 0,
                  max: 20,
                  valueText: '${prompt.maxMediaHistoryUserTurns}',
                  onChanged: (value) =>
                      update(prompt.copyWith(maxMediaHistoryUserTurns: value)),
                ),
              ],
            ),
          ],
        );
      },
    );
  }
}
