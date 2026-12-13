// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

import '../../data/preferences/SystemSettings.dart';
import '../../data/preferences/SystemSettingsStore.dart';

/// Live consumers for display and accessibility settings that wrap
/// the whole app: FPS counter overlay, navigation animation off
/// (MediaQuery disableAnimations), and large touch targets with
/// text scaling for UI accessibility mode.
class SystemSettingsOverlay extends StatelessWidget {
  const SystemSettingsOverlay({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<SystemSettings>(
      valueListenable: SystemSettingsStore.current,
      builder: (context, settings, _) {
        var content = child;
        final media = MediaQuery.of(context);
        final disableAnimations =
            media.disableAnimations ||
            !settings.display.enableNavigationAnimation;
        final largeTargets =
            settings.accessibility.largeTouchTargets ||
            settings.accessibility.uiAccessibilityMode;
        content = MediaQuery(
          data: media.copyWith(
            disableAnimations: disableAnimations,
            textScaler: largeTargets
                ? const TextScaler.linear(1.15)
                : media.textScaler,
          ),
          child: content,
        );
        if (!settings.display.showFpsCounter) return content;
        return Stack(
          fit: StackFit.expand,
          children: <Widget>[
            content,
            const Positioned(
              top: 8,
              right: 8,
              child: IgnorePointer(child: _FpsCounter()),
            ),
          ],
        );
      },
    );
  }
}

class _FpsCounter extends StatefulWidget {
  const _FpsCounter();

  @override
  State<_FpsCounter> createState() => _FpsCounterState();
}

class _FpsCounterState extends State<_FpsCounter>
    with SingleTickerProviderStateMixin {
  late final Ticker _ticker;
  int _frames = 0;
  Duration _windowStart = Duration.zero;
  int _fps = 0;

  @override
  void initState() {
    super.initState();
    _ticker = createTicker((elapsed) {
      _frames++;
      final window = elapsed - _windowStart;
      if (window >= const Duration(seconds: 1)) {
        final fps = (_frames * 1000 / window.inMilliseconds).round();
        _frames = 0;
        _windowStart = elapsed;
        if (mounted && fps != _fps) setState(() => _fps = fps);
      }
    })..start();
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.65),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        child: Text(
          '$_fps FPS',
          style: const TextStyle(color: Colors.white, fontSize: 12),
        ),
      ),
    );
  }
}
