// ignore_for_file: file_names

import 'dart:async';
import 'dart:ui' as ui;

import 'package:floating_windows/floating_windows.dart';

import '../../data/preferences/SystemSettings.dart';
import '../../data/preferences/SystemSettingsStore.dart';

/// Starts and stops the Operit 1 floating modes from Floating settings:
/// window, chat ball, voice ball, fullscreen, result display, and
/// screen OCR. Ball size, snap to edge, save window state, startup
/// timeout, keep existing service, and the home screen widget title,
/// subtitle, and mode all take effect here.
class FloatingModeLauncher {
  FloatingModeLauncher._();

  static FloatingWindow? _current;
  static FloatingModeKind? _currentMode;

  static bool get isRunning => _current != null;
  static FloatingModeKind? get currentMode => _currentMode;

  /// Starts [mode], or the default mode when null. With keep existing
  /// service on, a running floating window is reused instead of
  /// replaced. Returns a status line for the settings panel.
  static Future<String> start([FloatingModeKind? mode]) async {
    final settings = SystemSettingsStore.current.value.floating;
    final target = mode ?? settings.defaultMode;
    if (_current != null && settings.keepIfExists) {
      final live = await FloatingWindows.liveIds();
      if (live.contains(_current!.id)) {
        return 'Floating ${target.name} already running, kept existing service.';
      }
      _current = null;
      _currentMode = null;
    }
    if (_current != null) {
      await stop();
    }
    final granted = await FloatingWindows.requestPermission();
    if (!granted) {
      throw StateError(
        'Overlay permission is needed for floating modes. Grant display over other apps, then start again.',
      );
    }
    final screen =
        ui.PlatformDispatcher.instance.views.first.physicalSize /
        ui.PlatformDispatcher.instance.views.first.devicePixelRatio;
    final ball = settings.ballSizeDp.toDouble();
    final saved = settings.saveWindowState;
    final options = switch (target) {
      FloatingModeKind.ball ||
      FloatingModeKind.voiceBall => FloatingWindowOptions(
        x: saved ? settings.savedX : null,
        y: saved ? settings.savedY : null,
        width: ball,
        height: ball,
        draggable: true,
        focusable: false,
        screenBounds: FloatingScreenBounds(0, 0, screen.width, screen.height),
      ),
      FloatingModeKind.window => FloatingWindowOptions(
        x: saved ? settings.savedX : null,
        y: saved ? settings.savedY : null,
        width: saved && settings.savedWidth > 0 ? settings.savedWidth : 340,
        height: saved && settings.savedHeight > 0 ? settings.savedHeight : 460,
        draggable: true,
        focusable: true,
        screenBounds: FloatingScreenBounds(0, 0, screen.width, screen.height),
      ),
      FloatingModeKind.resultDisplay ||
      FloatingModeKind.screenOcr => FloatingWindowOptions(
        x: saved ? settings.savedX : null,
        y: saved ? settings.savedY : null,
        width: 340,
        height: 300,
        draggable: true,
        focusable: true,
        screenBounds: FloatingScreenBounds(0, 0, screen.width, screen.height),
      ),
      FloatingModeKind.fullscreen => const FloatingWindowOptions(),
    };
    _current = await FloatingWindows.open(
      payload: <String, Object?>{
        'kind': switch (target) {
          FloatingModeKind.voiceBall || FloatingModeKind.fullscreen => 'voice',
          _ => 'floatingMode',
        },
        'mode': FloatingSettings.initialModeName(target),
        'wakeLaunched': false,
        'ballSizeDp': settings.ballSizeDp,
        'snapToEdge': settings.snapToEdge,
        'saveWindowState': settings.saveWindowState,
        'widgetTitle': settings.widgetTitle,
        'widgetSubtitle': settings.widgetSubtitle,
        'screenWidth': screen.width,
        'screenHeight': screen.height,
      },
      options: options,
      fill: target == FloatingModeKind.fullscreen,
      startupTimeout: Duration(milliseconds: settings.timeoutMs),
    );
    _currentMode = target;
    return 'Floating ${target.name} started.';
  }

  /// Stops the running floating window, if any.
  static Future<String> stop() async {
    final current = _current;
    _current = null;
    _currentMode = null;
    if (current == null) return 'No floating window is running.';
    await current.close();
    return 'Floating window stopped.';
  }
}
