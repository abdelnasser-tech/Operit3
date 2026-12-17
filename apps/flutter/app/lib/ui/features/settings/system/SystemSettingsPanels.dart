// ignore_for_file: file_names

import 'dart:async';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../data/preferences/SystemSettings.dart';
import '../../../../core/browser/BrowserUserAgentPolicy.dart';
import '../../../../core/host/FloatingModeLauncher.dart';
import '../../../../core/notifications/ScheduledAutomationService.dart';
import '../../../../data/preferences/SystemSettingsStore.dart';
import '../../../theme/OperitGlassSurface.dart';
import '../components/SettingsControlStyles.dart';
import 'TaskerSettingsCard.dart';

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

/// Numeric setting with a floor and no ceiling, for counts, rounds,
/// retries, and sizes that must not be capped by a slider range.
/// Invalid text is rejected with a message, never silently clamped.
class _NumberField extends StatelessWidget {
  const _NumberField({
    required this.title,
    required this.help,
    required this.value,
    required this.min,
    required this.onSaved,
  });

  final String title;
  final String help;
  final int value;
  final int min;
  final ValueChanged<int> onSaved;

  @override
  Widget build(BuildContext context) {
    return _TextField(
      title: title,
      help: help,
      value: '$value',
      validator: (raw) {
        final parsed = int.tryParse(raw.trim());
        if (parsed == null) return 'Enter a whole number.';
        if (parsed < min) return 'Enter $min or more. No upper limit.';
        return null;
      },
      onSaved: (raw) => onSaved(int.parse(raw.trim())),
    );
  }
}

class _TextField extends StatefulWidget {
  const _TextField({
    super.key,
    required this.title,
    required this.help,
    required this.value,
    required this.onSaved,
    this.validator,
    this.maxLines = 1,
    this.obscureText = false,
    this.trimValue = true,
  });

  final String title;
  final String help;
  final String value;
  final ValueChanged<String> onSaved;
  final String? Function(String value)? validator;
  final int maxLines;
  final bool obscureText;
  final bool trimValue;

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
    final value = widget.trimValue ? _controller.text.trim() : _controller.text;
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
        obscureText: widget.obscureText,
        maxLines: widget.maxLines,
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
                    help:
                        'Exact User-Agent header value, 5 to 512 characters, one printable line. Client hints are derived from it so navigator.userAgentData agrees.',
                    value: browser.customUserAgent,
                    validator: (value) => value.isEmpty
                        ? 'Enter a user agent, or choose System above.'
                        : BrowserUserAgentPolicy.validateUserAgent(value),
                    onSaved: (value) =>
                        update(browser.copyWith(customUserAgent: value)),
                  ),
                _Switch(
                  title: 'Desktop mode for new tabs',
                  help:
                      'New tabs start in desktop mode: desktop user agent, matching client hints, and a 1280 CSS pixel layout width. Each tab can still switch in the browser menu.',
                  value: browser.desktopModeDefault,
                  onChanged: (value) =>
                      update(browser.copyWith(desktopModeDefault: value)),
                ),
                _Switch(
                  title: 'Reload on user agent change',
                  help:
                      'Reload the tab when desktop mode or the user agent changes, so the visible page matches the new identity. Agent tools can override this per call.',
                  value: browser.reloadOnUserAgentChange,
                  onChanged: (value) => update(
                    browser.copyWith(reloadOnUserAgentChange: value),
                  ),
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

  static const MethodChannel _channel = MethodChannel('operit/runtime');

  static void _applyNative(AccessibilitySettings next) {
    unawaited(
      _channel
          .invokeMethod<void>('setAccessibilityAutomation', <String, Object?>{
            'uiAccessibilityMode': next.uiAccessibilityMode,
            'readableStepsFirst': next.readableStepsFirst,
            'cautiousAutoClick': next.cautiousAutoClick,
          })
          .catchError((_) {}),
    );
  }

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
                  onChanged: (value) {
                    final next = a11y.copyWith(uiAccessibilityMode: value);
                    update(next);
                    _applyNative(next);
                  },
                ),
                _Switch(
                  title: 'Readable operation steps first',
                  help:
                      'Present automation steps as readable text before coordinates and raw actions.',
                  value: a11y.readableStepsFirst,
                  onChanged: (value) {
                    final next = a11y.copyWith(readableStepsFirst: value);
                    update(next);
                    _applyNative(next);
                  },
                ),
                _Switch(
                  title: 'Cautious auto-click',
                  help:
                      'Automation waits and re-checks the target before clicking, instead of clicking immediately.',
                  value: a11y.cautiousAutoClick,
                  onChanged: (value) {
                    final next = a11y.copyWith(cautiousAutoClick: value);
                    update(next);
                    _applyNative(next);
                  },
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

  static const MethodChannel _channel = MethodChannel('operit/runtime');

  static void _applyWidget(FloatingSettings next) {
    unawaited(
      _channel
          .invokeMethod<void>('updateFloatingWidget', <String, Object?>{
            'title': next.widgetTitle,
            'subtitle': next.widgetSubtitle,
            'mode': FloatingSettings.initialModeName(next.widgetMode),
          })
          .catchError((_) {}),
    );
  }

  static Future<void> _start(
    BuildContext context,
    FloatingSettings floating,
  ) async {
    try {
      final status = await FloatingModeLauncher.start(floating.defaultMode);
      if (context.mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(status)));
      }
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not start floating: $error')),
        );
      }
    }
  }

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
              title: 'Floating service',
              children: <Widget>[
                const Text(
                  'Start the default floating mode now. Ball size, snap to edge, save window state, timeout, and keep existing service apply on start. The home screen widget button starts the widget mode below.',
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: <Widget>[
                    FilledButton.icon(
                      icon: const Icon(Icons.play_arrow),
                      label: const Text('Start floating'),
                      onPressed: () => unawaited(_start(context, floating)),
                    ),
                    OutlinedButton.icon(
                      icon: const Icon(Icons.stop),
                      label: const Text('Stop floating'),
                      onPressed: () async {
                        final status = await FloatingModeLauncher.stop();
                        if (context.mounted) {
                          ScaffoldMessenger.of(
                            context,
                          ).showSnackBar(SnackBar(content: Text(status)));
                        }
                      },
                    ),
                  ],
                ),
              ],
            ),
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
                _NumberField(
                  title: 'Ball size',
                  help:
                      'Floating ball diameter in dp, 40 or more, no upper limit.',
                  value: floating.ballSizeDp,
                  min: 40,
                  onSaved: (value) =>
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
                _NumberField(
                  title: 'Startup timeout',
                  help:
                      'How long starting the floating service may take, in seconds, 1 or more, no upper limit.',
                  value: floating.timeoutMs ~/ 1000,
                  min: 1,
                  onSaved: (value) =>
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
                  onSaved: (value) {
                    final next = floating.copyWith(widgetSubtitle: value);
                    update(next);
                    _applyWidget(next);
                  },
                ),
                _Choice<FloatingModeKind>(
                  title: 'Widget button mode',
                  help: 'Mode the widget button starts.',
                  value: floating.widgetMode,
                  options: modes,
                  onChanged: (value) {
                    final next = floating.copyWith(widgetMode: value);
                    update(next);
                    _applyWidget(next);
                  },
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
        void update(List<ScheduledAutomation> next) {
          unawaited(
            _save(
              context,
              settings.copyWith(schedules: next),
            ).then((_) => ScheduledAutomationService.instance.syncToNative()),
          );
        }

        return Column(
          children: <Widget>[
            _Card(
              title: 'Scheduled automations',
              children: <Widget>[
                const Text(
                  'Schedules fire at the exact time with the app process dead and after reboot, as agent execution in a background chat, not as a notification. Exact alarms, WorkManager and a boot receiver keep them armed, with no root and no keeper script. Missed slots catch up once, catch up all, or skip, per schedule, and unacknowledged deliveries retry. Unlimited schedules, any interval from 5 seconds up. Manual schedules run from Run now. A slot never fires twice. Force-stop is the one Android state nothing can wake from until the app is opened once, which re-arms everything.',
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
                      ', ${schedule.action.name}'
                      '${schedule.enabled ? '' : ', paused'}'
                      '${schedule.snoozedUntilMs > DateTime.now().millisecondsSinceEpoch ? ', snoozed' : ''}'
                      '${schedule.doneAtMs > 0 ? ', done' : ''}'
                      '\n${schedule.prompt}',
                    ),
                    isThreeLine: true,
                    trailing: Wrap(
                      spacing: 0,
                      children: <Widget>[
                        IconButton(
                          icon: const Icon(Icons.play_arrow),
                          tooltip: 'Run now',
                          onPressed: () async {
                            final fired = await ScheduledAutomationService
                                .instance
                                .runNow(schedule.id);
                            if (context.mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text(
                                    fired
                                        ? 'Schedule fired.'
                                        : 'Schedule could not fire.',
                                  ),
                                ),
                              );
                            }
                          },
                        ),
                        IconButton(
                          icon: const Icon(Icons.snooze),
                          tooltip: 'Snooze 10 minutes',
                          onPressed: () => unawaited(
                            ScheduledAutomationService.instance.snooze(
                              schedule.id,
                            ),
                          ),
                        ),
                        IconButton(
                          icon: const Icon(Icons.done),
                          tooltip: 'Mark done',
                          onPressed: () => unawaited(
                            ScheduledAutomationService.instance.markDone(
                              schedule.id,
                            ),
                          ),
                        ),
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
            _Card(
              title: 'Tasker',
              children: const <Widget>[TaskerSettingsCard()],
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
  final TextEditingController _interval = TextEditingController(text: '3600');
  final TextEditingController _cron = TextEditingController();
  final TextEditingController _missed = TextEditingController(
    text: 'catch_up_once',
  );
  final TextEditingController _retry = TextEditingController(text: '0');
  bool _exact = true;
  bool _openApp = false;
  bool _floating = false;
  ScheduleKind _kind = ScheduleKind.daily;
  ScheduleAction _action = ScheduleAction.notify;
  TimeOfDay _time = const TimeOfDay(hour: 9, minute: 0);
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    _prompt.dispose();
    _interval.dispose();
    _cron.dispose();
    _missed.dispose();
    _retry.dispose();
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
              decoration: const InputDecoration(labelText: 'Title'),
            ),
            TextField(
              controller: _prompt,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Prompt',
                helperText:
                    'Every action executes the agent in a background chat. Notify and Reminder also post a notification. Reminder adds snooze and done.',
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
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              children: <Widget>[
                for (final action in ScheduleAction.values)
                  ChoiceChip(
                    label: Text(switch (action) {
                      ScheduleAction.notify => 'Notify',
                      ScheduleAction.executeInChat => 'Execute in chat',
                      ScheduleAction.reminder => 'Reminder',
                    }),
                    selected: action == _action,
                    onSelected: (_) => setState(() => _action = action),
                  ),
              ],
            ),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('Time ${_time.format(context)}'),
              subtitle: const Text(
                'Daily and once use hour and minute. Hourly uses the minute of every hour. Interval and cron use the fields below.',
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
            TextField(
              controller: _interval,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Interval seconds, interval kind only',
                helperText: '5 or more, no upper cap.',
              ),
            ),
            TextField(
              controller: _cron,
              decoration: const InputDecoration(
                labelText: 'Cron, cron kind only',
                helperText:
                    'Minute hour day month weekday, for example 0 9 * * 1-5.',
              ),
            ),
            TextField(
              controller: _missed,
              decoration: const InputDecoration(
                labelText: 'Missed policy',
                helperText: 'catch_up_once, catch_up_all or skip.',
              ),
            ),
            TextField(
              controller: _retry,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Delivery retries, 0 means until acknowledged',
              ),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Exact alarm'),
              subtitle: const Text(
                'Fire at the exact time when Android allows exact alarms.',
              ),
              value: _exact,
              onChanged: (value) => setState(() => _exact = value),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Open app when fired'),
              value: _openApp,
              onChanged: (value) => setState(() => _openApp = value),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Floating window when fired'),
              value: _floating,
              onChanged: (value) => setState(() => _floating = value),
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
                action: _action,
                hour: _time.hour,
                minute: _time.minute,
                createdAtMs: now.millisecondsSinceEpoch,
                intervalSeconds:
                    int.tryParse(_interval.text.trim())?.clamp(5, 1 << 40) ??
                    3600,
                cron: _cron.text.trim(),
                exact: _exact,
                missedPolicy: _missed.text.trim().isEmpty
                    ? 'catch_up_once'
                    : _missed.text.trim(),
                retryCount: int.tryParse(_retry.text.trim()) ?? 0,
                openApp: _openApp,
                floating: _floating,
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
                  title: 'Root scope',
                  help:
                      'Unlimited by default: root access is not limited. Narrower scopes are optional and apply only if you choose them.',
                  value: device.rootScope,
                  options: const <(String, String)>[
                    ('unlimited', 'Unlimited (no limit)'),
                    ('session', 'One app session'),
                    ('chat', 'One chat'),
                    ('action', 'One action'),
                    ('projects', 'Allowed projects'),
                  ],
                  onChanged: (value) {
                    final next = device.copyWith(rootScope: value);
                    update(next);
                    unawaited(_applyAccessMode(next));
                  },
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
      await _channel
          .invokeMethod<void>('setDeviceAccessMode', <String, Object?>{
            'accessMode': device.accessMode.name,
            'autoFallback': device.autoFallback,
            'rootScope': device.rootScope,
          });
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

class _Dropdown extends StatelessWidget {
  const _Dropdown({
    required this.title,
    required this.value,
    required this.options,
    required this.onChanged,
  });

  final String title;
  final String value;
  final List<(String, String)> options;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: <Widget>[
          Expanded(child: Text(title)),
          DropdownButton<String>(
            value: options.any((option) => option.$1 == value)
                ? value
                : options.first.$1,
            items: <DropdownMenuItem<String>>[
              for (final (optionValue, label) in options)
                DropdownMenuItem<String>(
                  value: optionValue,
                  child: Text(label),
                ),
            ],
            onChanged: (next) {
              if (next != null) onChanged(next);
            },
          ),
        ],
      ),
    );
  }
}

/// Add, remove, and reorder controls for one editor list.
class _ListControls extends StatelessWidget {
  const _ListControls({
    required this.canAdd,
    required this.addLabel,
    required this.onAdd,
  });

  final bool canAdd;
  final String addLabel;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.centerLeft,
      child: TextButton.icon(
        onPressed: canAdd ? onAdd : null,
        icon: const Icon(Icons.add),
        label: Text(addLabel),
      ),
    );
  }
}

class _RowHeader extends StatelessWidget {
  const _RowHeader({
    required this.title,
    required this.onRemove,
    this.onMoveUp,
    this.onMoveDown,
  });

  final String title;
  final VoidCallback onRemove;
  final VoidCallback? onMoveUp;
  final VoidCallback? onMoveDown;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        Expanded(
          child: Text(
            title,
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
        ),
        IconButton(
          icon: const Icon(Icons.arrow_upward),
          tooltip: 'Move up',
          onPressed: onMoveUp,
        ),
        IconButton(
          icon: const Icon(Icons.arrow_downward),
          tooltip: 'Move down',
          onPressed: onMoveDown,
        ),
        IconButton(
          icon: const Icon(Icons.delete_outline),
          tooltip: 'Remove',
          onPressed: onRemove,
        ),
      ],
    );
  }
}

/// Proxy endpoint editor shared by the global proxy and each
/// provider override. [allowInherit] is false for the global proxy,
/// which has nothing above it to inherit from.
class _ProxyEditor extends StatelessWidget {
  const _ProxyEditor({
    required this.value,
    required this.allowInherit,
    required this.onChanged,
  });

  final ProxySettings value;
  final bool allowInherit;
  final ValueChanged<ProxySettings> onChanged;

  @override
  Widget build(BuildContext context) {
    final error = value.validate();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        _Choice<ProxyMode>(
          title: 'Proxy mode',
          help: allowInherit
              ? 'Inherit uses the global proxy. Direct never uses a proxy. Custom uses the endpoint below.'
              : 'Direct means no proxy. Custom uses the endpoint below for every provider set to inherit.',
          value: value.mode,
          options: <(ProxyMode, String)>[
            if (allowInherit) (ProxyMode.inherit, 'Inherit'),
            (ProxyMode.direct, 'Direct'),
            (ProxyMode.custom, 'Custom'),
          ],
          onChanged: (mode) => onChanged(value.copyWith(mode: mode)),
        ),
        if (value.mode == ProxyMode.custom) ...<Widget>[
          _Dropdown(
            title: 'Scheme',
            value: value.scheme,
            options: <(String, String)>[
              for (final scheme in proxySchemes) (scheme, scheme),
            ],
            onChanged: (scheme) => onChanged(value.copyWith(scheme: scheme)),
          ),
          _TextField(
            title: 'Proxy host',
            help: 'Host name or IP, 1 to 253 characters, no scheme or port.',
            value: value.host,
            validator: (host) =>
                value.copyWith(host: host).validate() != null &&
                    (host.trim().isEmpty ||
                        RegExp(r'[\s/@:?#\[\]]').hasMatch(host.trim()))
                ? 'Enter a valid proxy host.'
                : null,
            onSaved: (host) => onChanged(value.copyWith(host: host)),
          ),
          _TextField(
            title: 'Proxy port',
            help: 'Port, 1 to 65535.',
            value: value.port == 0 ? '' : '${value.port}',
            validator: (port) {
              final parsed = int.tryParse(port);
              return parsed == null || parsed < 1 || parsed > 65535
                  ? 'Enter a port from 1 to 65535.'
                  : null;
            },
            onSaved: (port) =>
                onChanged(value.copyWith(port: int.tryParse(port) ?? 0)),
          ),
          _TextField(
            title: 'Proxy username',
            help: 'Optional. Stored in the encrypted provider network file.',
            value: value.username,
            trimValue: false,
            onSaved: (username) =>
                onChanged(value.copyWith(username: username)),
          ),
          _TextField(
            title: 'Proxy password',
            help: 'Optional. Stored in the encrypted provider network file.',
            value: value.password,
            obscureText: true,
            trimValue: false,
            onSaved: (password) =>
                onChanged(value.copyWith(password: password)),
          ),
          if (error != null)
            Text(
              '$error Sends fail with this error until the proxy is fixed, '
              'they never fall back to a direct connection.',
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
        ],
      ],
    );
  }
}

class PromptSettingsPanel extends StatelessWidget {
  const PromptSettingsPanel({super.key});

  @override
  Widget build(BuildContext context) {
    return _Panel(
      builder: (context, settings) {
        final prompt = settings.prompt;
        final thinking = settings.thinking;
        final network = settings.providerNetwork;
        void update(PromptSettings next) =>
            unawaited(_save(context, settings.copyWith(prompt: next)));
        void updateThinking(ThinkingSettings next) =>
            unawaited(_save(context, settings.copyWith(thinking: next)));
        void updateNetwork(ProviderNetworkSettings next) =>
            unawaited(_save(context, settings.copyWith(providerNetwork: next)));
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
                  help: 'Instructions added to every chat. No length limit.',
                  value: prompt.chatInstructions,
                  maxLines: 5,
                  onSaved: (value) =>
                      update(prompt.copyWith(chatInstructions: value)),
                ),
                _TextField(
                  title: 'Custom system prompt template',
                  help:
                      'Replaces the built-in system prompt template. Blank keeps the built-in template. The introduction section placeholder keeps working the same way.',
                  value: prompt.customSystemPromptTemplate,
                  maxLines: 8,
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
                _NumberField(
                  title: 'Message count threshold',
                  help:
                      'Messages before summarizing, 1 or more, no upper limit. Default 16. Operit 1 showed 1 to 20 but accepted more.',
                  value: prompt.summaryMessageCountThreshold,
                  min: 1,
                  onSaved: (value) => update(
                    prompt.copyWith(summaryMessageCountThreshold: value),
                  ),
                ),
                _TextField(
                  title: 'Custom summary rules',
                  help: 'Extra rules appended to the summary prompt.',
                  value: prompt.customSummaryRules,
                  maxLines: 5,
                  onSaved: (value) =>
                      update(prompt.copyWith(customSummaryRules: value)),
                ),
                _Switch(
                  title: 'Dialogue review',
                  help:
                      'Review the dialogue section during summarization. Operit 1 default on.',
                  value: prompt.dialogueReviewEnabled,
                  onChanged: (value) =>
                      update(prompt.copyWith(dialogueReviewEnabled: value)),
                ),
                _TextField(
                  title: 'Dialogue review title',
                  help: 'Title used for the dialogue review section.',
                  value: prompt.dialogueReviewTitle,
                  onSaved: (value) =>
                      update(prompt.copyWith(dialogueReviewTitle: value)),
                ),
                _NumberField(
                  title: 'Image history turns kept',
                  help:
                      'User turns whose images stay in context, 0 or more, no upper limit. Default 2.',
                  value: prompt.maxImageHistoryUserTurns,
                  min: 0,
                  onSaved: (value) =>
                      update(prompt.copyWith(maxImageHistoryUserTurns: value)),
                ),
                _NumberField(
                  title: 'Media history turns kept',
                  help:
                      'User turns whose media stays in context, 0 or more, no upper limit. Default 1.',
                  value: prompt.maxMediaHistoryUserTurns,
                  min: 0,
                  onSaved: (value) =>
                      update(prompt.copyWith(maxMediaHistoryUserTurns: value)),
                ),
              ],
            ),

            _Card(
              title: 'Context management',
              children: <Widget>[
                _Choice<int>(
                  title: 'Auto-compact threshold',
                  help:
                      'Compact at this percent of the context window. The earlier of this and the model summary ratio wins. Default 85 percent, AndroidHarness uses 80.',
                  value: prompt.autoCompactPercent,
                  options: const <(int, String)>[
                    (75, '75%'),
                    (80, '80%'),
                    (85, '85%'),
                    (90, '90%'),
                  ],
                  onChanged: (value) =>
                      update(prompt.copyWith(autoCompactPercent: value)),
                ),
                _NumberField(
                  title: 'Auto-compact percent, custom',
                  help: 'Any percent from 1 to 100. Default 85.',
                  value: prompt.autoCompactPercent,
                  min: 1,
                  onSaved: (value) => update(
                    prompt.copyWith(
                      autoCompactPercent: value > 100 ? 100 : value,
                    ),
                  ),
                ),
                _Choice<int>(
                  title: 'Auto-compact absolute threshold',
                  help:
                      'Compact at this many tokens regardless of window size, whichever threshold comes first. Default off.',
                  value: prompt.autoCompactAbsoluteTokens,
                  options: const <(int, String)>[
                    (0, 'Off'),
                    (250000, '250K'),
                    (350000, '350K'),
                    (1000000, '1M'),
                  ],
                  onChanged: (value) => update(
                    prompt.copyWith(autoCompactAbsoluteTokens: value),
                  ),
                ),
                _NumberField(
                  title: 'Auto-compact absolute tokens, custom',
                  help: '0 is off. No upper limit. Default 0.',
                  value: prompt.autoCompactAbsoluteTokens,
                  min: 0,
                  onSaved: (value) => update(
                    prompt.copyWith(autoCompactAbsoluteTokens: value),
                  ),
                ),
                _Switch(
                  title: 'Overflow learning',
                  help:
                      'When a provider rejects a request for context length, learn the real limit, compact, and retry once. Default on.',
                  value: prompt.overflowLearningEnabled,
                  onChanged: (value) =>
                      update(prompt.copyWith(overflowLearningEnabled: value)),
                ),
                Text(
                  prompt.learnedContextLimits.isEmpty
                      ? 'No learned context limits yet.'
                      : 'Learned limits: ${prompt.learnedContextLimits.entries.map((entry) => '${entry.key} ${entry.value}').join(', ')}',
                ),
                if (prompt.learnedContextLimits.isNotEmpty)
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton(
                      onPressed: () => update(
                        prompt.copyWith(
                          learnedContextLimits: const <String, int>{},
                        ),
                      ),
                      child: const Text('Reset learned limits'),
                    ),
                  ),
                _Switch(
                  title: 'Review summary before applying',
                  help:
                      'Hold each generated summary in context usage for editing and approval instead of applying it immediately. Default off.',
                  value: prompt.reviewSummaryBeforeApply,
                  onChanged: (value) =>
                      update(prompt.copyWith(reviewSummaryBeforeApply: value)),
                ),
              ],
            ),
            _Card(
              title: 'Pinned instructions',
              children: <Widget>[
                _TextField(
                  title: 'Pinned instructions',
                  help:
                      'Present in every system prompt, so compaction can never summarize them away. No length limit.',
                  value: prompt.pinnedInstructions,
                  maxLines: 5,
                  onSaved: (value) =>
                      update(prompt.copyWith(pinnedInstructions: value)),
                ),
              ],
            ),
            _Card(
              title: 'Task budgets',
              children: <Widget>[
                const Text(
                  'Pause a task at the next round boundary when a budget is reached. 0 is off for each budget, all off by default.',
                ),
                _NumberField(
                  title: 'Token budget per task',
                  help: 'Input plus output tokens. 0 is off.',
                  value: prompt.taskBudgetTokens,
                  min: 0,
                  onSaved: (value) =>
                      update(prompt.copyWith(taskBudgetTokens: value)),
                ),
                _TextField(
                  title: 'Cost budget per task, USD',
                  help:
                      'Estimated from model pricing where known. Models without USD pricing never pause on cost. 0 is off.',
                  value: prompt.taskBudgetCostUsd.toString(),
                  validator: (raw) {
                    final parsed = double.tryParse(raw.trim());
                    if (parsed == null || parsed < 0) {
                      return 'Enter 0 or more.';
                    }
                    return null;
                  },
                  onSaved: (value) => update(
                    prompt.copyWith(
                      taskBudgetCostUsd: double.parse(value.trim()),
                    ),
                  ),
                ),
                _NumberField(
                  title: 'Time budget per task, minutes',
                  help: 'Wall clock minutes. 0 is off.',
                  value: prompt.taskBudgetMinutes,
                  min: 0,
                  onSaved: (value) =>
                      update(prompt.copyWith(taskBudgetMinutes: value)),
                ),
              ],
            ),
            _Card(
              title: 'Thinking',
              children: <Widget>[
                _Switch(
                  title: 'Thinking enabled',
                  help:
                      'Global switch. Off forces every request to not think, whatever the model and rules say. Default on.',
                  value: thinking.globalEnabled,
                  onChanged: (value) =>
                      updateThinking(thinking.copyWith(globalEnabled: value)),
                ),
                const Text(
                  'Rules are checked top to bottom, the first enabled rule '
                  'that matches wins. Blank provider matches every provider. '
                  'Model pattern is a glob: * matches any run, ? one '
                  'character, case-insensitive, for example gpt-5* or '
                  '*sonnet*.',
                ),
                for (var i = 0; i < thinking.rules.length; i++) ...<Widget>[
                  _RowHeader(
                    title: thinking.rules[i].name.trim().isEmpty
                        ? 'Rule ${i + 1}'
                        : thinking.rules[i].name,
                    onRemove: () => updateThinking(
                      thinking.copyWith(
                        rules: <ThinkingRule>[...thinking.rules]..removeAt(i),
                      ),
                    ),
                    onMoveUp: i == 0
                        ? null
                        : () {
                            final rules = <ThinkingRule>[...thinking.rules];
                            final rule = rules.removeAt(i);
                            rules.insert(i - 1, rule);
                            updateThinking(thinking.copyWith(rules: rules));
                          },
                    onMoveDown: i == thinking.rules.length - 1
                        ? null
                        : () {
                            final rules = <ThinkingRule>[...thinking.rules];
                            final rule = rules.removeAt(i);
                            rules.insert(i + 1, rule);
                            updateThinking(thinking.copyWith(rules: rules));
                          },
                  ),
                  _Switch(
                    title: 'Rule enabled',
                    help: 'Disabled rules are kept but never match.',
                    value: thinking.rules[i].enabled,
                    onChanged: (value) {
                      final rules = <ThinkingRule>[...thinking.rules];
                      rules[i] = rules[i].copyWith(enabled: value);
                      updateThinking(thinking.copyWith(rules: rules));
                    },
                  ),
                  _TextField(
                    key: ValueKey<String>('rule-name-${thinking.rules[i].id}'),
                    title: 'Rule name',
                    help: 'Label only, shown in this list.',
                    value: thinking.rules[i].name,
                    onSaved: (value) {
                      final rules = <ThinkingRule>[...thinking.rules];
                      rules[i] = rules[i].copyWith(name: value);
                      updateThinking(thinking.copyWith(rules: rules));
                    },
                  ),
                  _TextField(
                    key: ValueKey<String>(
                      'rule-provider-${thinking.rules[i].id}',
                    ),
                    title: 'Provider id',
                    help:
                        'Exact provider profile id. Blank matches every provider.',
                    value: thinking.rules[i].providerId,
                    onSaved: (value) {
                      final rules = <ThinkingRule>[...thinking.rules];
                      rules[i] = rules[i].copyWith(providerId: value);
                      updateThinking(thinking.copyWith(rules: rules));
                    },
                  ),
                  _TextField(
                    key: ValueKey<String>(
                      'rule-pattern-${thinking.rules[i].id}',
                    ),
                    title: 'Model pattern',
                    help: 'Glob over the model id. Blank matches every model.',
                    value: thinking.rules[i].modelPattern,
                    onSaved: (value) {
                      final rules = <ThinkingRule>[...thinking.rules];
                      rules[i] = rules[i].copyWith(modelPattern: value);
                      updateThinking(thinking.copyWith(rules: rules));
                    },
                  ),
                  _Dropdown(
                    title: 'Thinking level',
                    value: thinking.rules[i].level,
                    options: <(String, String)>[
                      for (final level in thinkingLevelNames) (level, level),
                    ],
                    onChanged: (level) {
                      final rules = <ThinkingRule>[...thinking.rules];
                      rules[i] = rules[i].copyWith(level: level);
                      updateThinking(thinking.copyWith(rules: rules));
                    },
                  ),
                  _TextField(
                    key: ValueKey<String>(
                      'rule-budget-${thinking.rules[i].id}',
                    ),
                    title: 'Budget tokens',
                    help:
                        'Reasoning token budget override, 0 to 1000000. 0 means no override. Only APIs that spell a budget read it.',
                    value: '${thinking.rules[i].budgetTokens}',
                    validator: (value) {
                      final parsed = int.tryParse(value);
                      return parsed == null || parsed < 0 || parsed > 1000000
                          ? 'Enter 0 to 1000000.'
                          : null;
                    },
                    onSaved: (value) {
                      final rules = <ThinkingRule>[...thinking.rules];
                      rules[i] = rules[i].copyWith(
                        budgetTokens: int.tryParse(value) ?? 0,
                      );
                      updateThinking(thinking.copyWith(rules: rules));
                    },
                  ),
                ],
                _ListControls(
                  canAdd: true,
                  addLabel: 'Add thinking rule',
                  onAdd: () => updateThinking(
                    thinking.copyWith(
                      rules: <ThinkingRule>[
                        ...thinking.rules,
                        ThinkingRule(
                          id: '${DateTime.now().microsecondsSinceEpoch}',
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Reasoning mapping remaps the level a request would ask '
                  'for, after rules. Same keeps the level.',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
                for (final level in thinkingLevelNames)
                  _Dropdown(
                    title: '$level becomes',
                    value: thinking.reasoningMapping[level] ?? level,
                    options: <(String, String)>[
                      (level, 'Same ($level)'),
                      for (final target in thinkingLevelNames)
                        if (target != level) (target, target),
                    ],
                    onChanged: (target) {
                      final mapping = <String, String>{
                        ...thinking.reasoningMapping,
                      };
                      if (target == level) {
                        mapping.remove(level);
                      } else {
                        mapping[level] = target;
                      }
                      updateThinking(
                        thinking.copyWith(reasoningMapping: mapping),
                      );
                    },
                  ),
              ],
            ),
            _Card(
              title: 'Provider fallback',
              children: <Widget>[
                const Text(
                  'Fallback mode, retries, backup chain, and per-chat '
                  'overrides live in Models and AI, Provider fallback.',
                ),
              ],
            ),
            _Card(
              title: 'Provider network',
              children: <Widget>[
                const Text(
                  'Proxy credentials and structured header values are '
                  'stored in the encrypted provider network file, never in '
                  'the plain system settings. Structured headers merge '
                  'over the provider profile custom headers, structured '
                  'rows win. ToolPkg plugin providers do their own '
                  'networking, so a proxy cannot be forced on them, but '
                  'structured headers still reach them.',
                ),
                const SizedBox(height: 8),
                const Text(
                  'Global proxy',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
                _ProxyEditor(
                  value: network.globalProxy,
                  allowInherit: false,
                  onChanged: (proxy) =>
                      updateNetwork(network.copyWith(globalProxy: proxy)),
                ),
                for (var i = 0; i < network.providers.length; i++) ...<Widget>[
                  _RowHeader(
                    title: network.providers[i].providerId.trim().isEmpty
                        ? 'Provider override ${i + 1}'
                        : network.providers[i].providerId,
                    onRemove: () => updateNetwork(
                      network.copyWith(
                        providers: <ProviderNetworkOverride>[
                          ...network.providers,
                        ]..removeAt(i),
                      ),
                    ),
                  ),
                  _TextField(
                    key: ValueKey<String>('network-provider-$i'),
                    title: 'Provider id',
                    help: 'Provider profile id this override applies to.',
                    value: network.providers[i].providerId,
                    onSaved: (value) {
                      final providers = <ProviderNetworkOverride>[
                        ...network.providers,
                      ];
                      providers[i] = providers[i].copyWith(providerId: value);
                      updateNetwork(network.copyWith(providers: providers));
                    },
                  ),
                  _ProxyEditor(
                    value: network.providers[i].proxy,
                    allowInherit: true,
                    onChanged: (proxy) {
                      final providers = <ProviderNetworkOverride>[
                        ...network.providers,
                      ];
                      providers[i] = providers[i].copyWith(proxy: proxy);
                      updateNetwork(network.copyWith(providers: providers));
                    },
                  ),
                  const Text(
                    'Structured headers',
                    style: TextStyle(fontWeight: FontWeight.w600),
                  ),
                  for (
                    var h = 0;
                    h < network.providers[i].headers.length;
                    h++
                  ) ...<Widget>[
                    _RowHeader(
                      title: network.providers[i].headers[h].name.trim().isEmpty
                          ? 'Header ${h + 1}'
                          : network.providers[i].headers[h].name,
                      onRemove: () {
                        final providers = <ProviderNetworkOverride>[
                          ...network.providers,
                        ];
                        final headers = <StructuredHeader>[
                          ...providers[i].headers,
                        ]..removeAt(h);
                        providers[i] = providers[i].copyWith(headers: headers);
                        updateNetwork(network.copyWith(providers: providers));
                      },
                    ),
                    _Switch(
                      title: 'Header enabled',
                      help: 'Disabled headers are kept but not sent.',
                      value: network.providers[i].headers[h].enabled,
                      onChanged: (value) {
                        final providers = <ProviderNetworkOverride>[
                          ...network.providers,
                        ];
                        final headers = <StructuredHeader>[
                          ...providers[i].headers,
                        ];
                        headers[h] = headers[h].copyWith(enabled: value);
                        providers[i] = providers[i].copyWith(headers: headers);
                        updateNetwork(network.copyWith(providers: providers));
                      },
                    ),
                    _TextField(
                      key: ValueKey<String>('header-name-$i-$h'),
                      title: 'Header name',
                      help: 'HTTP header name, for example X-Custom-Auth.',
                      value: network.providers[i].headers[h].name,
                      validator: (name) => validateStructuredHeader(
                        name,
                        network.providers[i].headers[h].value,
                      ),
                      onSaved: (value) {
                        final providers = <ProviderNetworkOverride>[
                          ...network.providers,
                        ];
                        final headers = <StructuredHeader>[
                          ...providers[i].headers,
                        ];
                        headers[h] = headers[h].copyWith(name: value);
                        providers[i] = providers[i].copyWith(headers: headers);
                        updateNetwork(network.copyWith(providers: providers));
                      },
                    ),
                    _TextField(
                      key: ValueKey<String>('header-value-$i-$h'),
                      title: 'Header value',
                      help: 'Stored in the encrypted provider network file.',
                      value: network.providers[i].headers[h].value,
                      obscureText: true,
                      trimValue: false,
                      validator: (value) => validateStructuredHeader(
                        network.providers[i].headers[h].name,
                        value,
                      ),
                      onSaved: (value) {
                        final providers = <ProviderNetworkOverride>[
                          ...network.providers,
                        ];
                        final headers = <StructuredHeader>[
                          ...providers[i].headers,
                        ];
                        headers[h] = headers[h].copyWith(value: value);
                        providers[i] = providers[i].copyWith(headers: headers);
                        updateNetwork(network.copyWith(providers: providers));
                      },
                    ),
                  ],
                  _ListControls(
                    canAdd: true,
                    addLabel: 'Add header',
                    onAdd: () {
                      final providers = <ProviderNetworkOverride>[
                        ...network.providers,
                      ];
                      providers[i] = providers[i].copyWith(
                        headers: <StructuredHeader>[
                          ...providers[i].headers,
                          const StructuredHeader(),
                        ],
                      );
                      updateNetwork(network.copyWith(providers: providers));
                    },
                  ),
                ],
                _ListControls(
                  canAdd: true,
                  addLabel: 'Add provider override',
                  onAdd: () => updateNetwork(
                    network.copyWith(
                      providers: <ProviderNetworkOverride>[
                        ...network.providers,
                        const ProviderNetworkOverride(),
                      ],
                    ),
                  ),
                ),
              ],
            ),
            _PromptOrderCard(settings: settings),
            _PlanningCard(settings: settings),
            _SafBookmarksCard(settings: settings),
          ],
        );
      },
    );
  }
}

/// Prompt ordering editor: one name per line for tools, plugins and
/// skills. Listed names come first in the system prompt in this
/// order; everything else keeps its existing order after them.
class _PromptOrderCard extends StatelessWidget {
  const _PromptOrderCard({required this.settings});

  final SystemSettings settings;

  @override
  Widget build(BuildContext context) {
    final order = settings.promptOrder;
    void update(PromptOrderSettings next) =>
        unawaited(_save(context, settings.copyWith(promptOrder: next)));
    List<String> lines(String value) => value
        .split('\n')
        .map((line) => line.trim())
        .where((line) => line.isNotEmpty)
        .toList();
    return _Card(
      title: 'Prompt ordering',
      children: <Widget>[
        const Text(
          'One name per line. Listed tools, plugins and skills come '
          'first in the system prompt, in this order. Everything else '
          'keeps its existing order after them. Blank means the '
          'built-in order.',
        ),
        _TextField(
          title: 'Tool prompt order',
          help: 'Tool names, for example read_file, one per line.',
          value: order.toolOrder.join('\n'),
          maxLines: 5,
          onSaved: (value) => update(order.copyWith(toolOrder: lines(value))),
        ),
        _TextField(
          title: 'Plugin prompt order',
          help: 'Plugin and MCP server names, one per line.',
          value: order.pluginOrder.join('\n'),
          maxLines: 5,
          onSaved: (value) => update(order.copyWith(pluginOrder: lines(value))),
        ),
        _TextField(
          title: 'Skill prompt order',
          help: 'Skill names, one per line.',
          value: order.skillOrder.join('\n'),
          maxLines: 5,
          onSaved: (value) => update(order.copyWith(skillOrder: lines(value))),
        ),
      ],
    );
  }
}

/// Planning and execution model split editor.
class _PlanningCard extends StatelessWidget {
  const _PlanningCard({required this.settings});

  final SystemSettings settings;

  @override
  Widget build(BuildContext context) {
    final planning = settings.planning;
    void update(PlanningSettings next) =>
        unawaited(_save(context, settings.copyWith(planning: next)));
    final error = planning.validate();
    return _Card(
      title: 'Planning and execution models',
      children: <Widget>[
        _Switch(
          title: 'Planning and execution split',
          help:
              'The first model rounds run on the planning model, later '
              'tool-result rounds on the execution model. A blank phase '
              'keeps the chat model. A per-chat model override wins '
              'over both.',
          value: planning.enabled,
          onChanged: (value) => update(planning.copyWith(enabled: value)),
        ),
        if (error != null)
          Text(
            error,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        _TextField(
          title: 'Planning provider id',
          help: 'Provider profile id for the planning phase.',
          value: planning.planningProviderId,
          onSaved: (value) =>
              update(planning.copyWith(planningProviderId: value)),
        ),
        _TextField(
          title: 'Planning model id',
          help: 'Model id for the planning phase.',
          value: planning.planningModelId,
          onSaved: (value) => update(planning.copyWith(planningModelId: value)),
        ),
        _TextField(
          title: 'Execution provider id',
          help: 'Provider profile id for tool-result rounds.',
          value: planning.executionProviderId,
          onSaved: (value) =>
              update(planning.copyWith(executionProviderId: value)),
        ),
        _TextField(
          title: 'Execution model id',
          help: 'Model id for tool-result rounds.',
          value: planning.executionModelId,
          onSaved: (value) =>
              update(planning.copyWith(executionModelId: value)),
        ),
        _NumberField(
          title: 'Planning rounds',
          help:
              'Model rounds on the planning model, 1 or more, no upper limit. Default 1.',
          value: planning.planningRounds,
          min: 1,
          onSaved: (value) => update(planning.copyWith(planningRounds: value)),
        ),
        _Switch(
          title: 'Apply to subtasks',
          help: 'Also split subagent and subtask sends, not only chat.',
          value: planning.applyToSubtasks,
          onChanged: (value) =>
              update(planning.copyWith(applyToSubtasks: value)),
        ),
      ],
    );
  }
}

/// SAF bookmark editor with folder picker.
class _SafBookmarksCard extends StatelessWidget {
  const _SafBookmarksCard({required this.settings});

  final SystemSettings settings;

  @override
  Widget build(BuildContext context) {
    final bookmarks = settings.safBookmarks;
    void update(List<SafBookmarkSetting> next) =>
        unawaited(_save(context, settings.copyWith(safBookmarks: next)));
    return _Card(
      title: 'SAF bookmarks',
      children: <Widget>[
        const Text(
          'Bookmarked Storage Access Framework folders are listed in '
          'the system prompt by name and URI, next to attached '
          'repositories, so the model can address them.',
        ),
        for (var i = 0; i < bookmarks.length; i++) ...<Widget>[
          _RowHeader(
            title: bookmarks[i].name.trim().isEmpty
                ? 'Bookmark ${i + 1}'
                : bookmarks[i].name,
            onRemove: () =>
                update(<SafBookmarkSetting>[...bookmarks]..removeAt(i)),
            onMoveUp: i == 0
                ? null
                : () {
                    final next = <SafBookmarkSetting>[...bookmarks];
                    final item = next.removeAt(i);
                    next.insert(i - 1, item);
                    update(next);
                  },
            onMoveDown: i == bookmarks.length - 1
                ? null
                : () {
                    final next = <SafBookmarkSetting>[...bookmarks];
                    final item = next.removeAt(i);
                    next.insert(i + 1, item);
                    update(next);
                  },
          ),
          _Switch(
            title: 'Bookmark enabled',
            help: 'Disabled bookmarks stay saved but leave the prompt.',
            value: bookmarks[i].enabled,
            onChanged: (value) {
              final next = <SafBookmarkSetting>[...bookmarks];
              next[i] = next[i].copyWith(enabled: value);
              update(next);
            },
          ),
          _TextField(
            key: ValueKey<String>('saf-name-$i-${bookmarks[i].uri}'),
            title: 'Bookmark name',
            help: 'Name the model uses for this folder.',
            value: bookmarks[i].name,
            validator: (value) => validateSafBookmark(value, bookmarks[i].uri),
            onSaved: (value) {
              final next = <SafBookmarkSetting>[...bookmarks];
              next[i] = next[i].copyWith(name: value);
              update(next);
            },
          ),
          _TextField(
            key: ValueKey<String>('saf-uri-$i-${bookmarks[i].name}'),
            title: 'Bookmark URI',
            help:
                'content:// tree URI from the folder picker, or an absolute path.',
            value: bookmarks[i].uri,
            validator: (value) => validateSafBookmark(bookmarks[i].name, value),
            onSaved: (value) {
              final next = <SafBookmarkSetting>[...bookmarks];
              next[i] = next[i].copyWith(uri: value);
              update(next);
            },
          ),
        ],
        Wrap(
          spacing: 8,
          children: <Widget>[
            TextButton.icon(
              onPressed: bookmarks.length >= 128
                  ? null
                  : () => update(<SafBookmarkSetting>[
                      ...bookmarks,
                      const SafBookmarkSetting(
                        name: 'Folder',
                        uri: '/sdcard/Download/Operit',
                      ),
                    ]),
              icon: const Icon(Icons.add),
              label: const Text('Add SAF bookmark'),
            ),
            TextButton.icon(
              onPressed: bookmarks.length >= 128
                  ? null
                  : () async {
                      final path = await getDirectoryPath();
                      if (path == null || path.isEmpty) return;
                      final name = path
                          .split('/')
                          .where((part) => part.isNotEmpty)
                          .lastOrNull;
                      update(<SafBookmarkSetting>[
                        ...bookmarks,
                        SafBookmarkSetting(name: name ?? 'Folder', uri: path),
                      ]);
                    },
              icon: const Icon(Icons.folder_open_outlined),
              label: const Text('Pick folder'),
            ),
          ],
        ),
      ],
    );
  }
}
