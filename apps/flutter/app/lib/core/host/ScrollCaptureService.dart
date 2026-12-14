import 'dart:async';
import 'dart:ui' show FlutterView;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';

import '../logging/ClientLogger.dart';

/// Dart half of Android/Samsung long screenshot (scroll capture).
///
/// Flutter draws into one surface, so the system cannot find or scroll a
/// list on its own, and synthetic native drags are slow (dozens of timed
/// MotionEvents plus hold and settle per strip) and imprecise (touch slop
/// and fling make the real delta differ from the finger distance, so
/// Samsung stitches small overlapping strips). This service follows the
/// proven Flutter pattern: report the main scrollable's real bounds, then
/// jumpTo each requested strip instantly and report how far it actually
/// moved, so native PixelCopy renders exactly that strip with precise
/// overlap and end-of-content detection. All sizes on the channel are
/// physical pixels in Flutter view coordinates. Every failure returns
/// null/false so native falls back to the drag path; never crash main.
class ScrollCaptureService {
  ScrollCaptureService._();

  static const MethodChannel _channel = MethodChannel(
    'app.operit3/scroll_capture',
  );

  static ScrollableState? _target;
  static double _startPixels = 0;
  static bool _initialized = false;

  static void _log(String message) {
    // Client logs are the only logs the agent can read. Logcat alone made
    // the Dec 14, 2026 unsupported-toast diagnosis impossible: a working
    // capture and a never-invoked callback looked identical.
    if (ClientLogger.isInitialized) {
      ClientLogger.i(message, tag: 'ScrollCapture');
    }
  }

  static void initialize() {
    if (_initialized) return;
    _initialized = true;
    _channel.setMethodCallHandler(_handle);
  }

  static Future<Object?> _handle(MethodCall call) async {
    try {
      switch (call.method) {
        case 'log':
          _log('${call.arguments}');
          return true;
        case 'search':
          final rect = _search();
          _log('search -> ${rect ?? 'null, native fallback'}');
          return rect;
        case 'start':
          _startPixels = _target?.position.pixels ?? 0;
          return _target != null;
        case 'scroll':
          final args = call.arguments as Map<Object?, Object?>;
          final top = (args['top'] as num?)?.toDouble() ?? 0;
          final moved = await _scrollTo(top);
          _log('scroll top=$top moved=$moved');
          return moved;
        case 'end':
          final target = _target;
          if (target != null && target.mounted) {
            target.position.jumpTo(
              _startPixels.clamp(
                target.position.minScrollExtent,
                target.position.maxScrollExtent,
              ),
            );
          }
          _target = null;
          return true;
        default:
          return null;
      }
    } catch (e) {
      _log('error ${call.method}: $e');
      return null;
    }
  }

  static FlutterView? get _view {
    final views = WidgetsBinding.instance.platformDispatcher.views;
    return views.isEmpty ? null : views.first;
  }

  /// Largest vertically scrollable, user-visible list on screen.
  /// Returns physical-pixel bounds, or null to use the native fallback.
  static Map<String, int>? _search() {
    final view = _view;
    final root = WidgetsBinding.instance.rootElement;
    if (view == null || root == null) return null;
    final dpr = view.devicePixelRatio;
    final screen = Offset.zero & (view.physicalSize / dpr);

    ScrollableState? best;
    Rect? bestRect;
    var bestArea = 0.0;

    void visit(Element element) {
      if (element is StatefulElement && element.state is ScrollableState) {
        final state = element.state as ScrollableState;
        final position = state.position;
        final render = element.renderObject;
        if (position.axis == Axis.vertical &&
            position.hasContentDimensions &&
            position.viewportDimension > 0 &&
            position.maxScrollExtent > position.minScrollExtent &&
            render is RenderBox &&
            render.hasSize) {
          final rect = render.localToGlobal(Offset.zero) & render.size;
          final visible = rect.intersect(screen);
          final area = visible.width * visible.height;
          if (!visible.isEmpty && area > bestArea) {
            best = state;
            bestRect = visible;
            bestArea = area;
          }
        }
      }
      element.visitChildElements(visit);
    }

    visit(root);
    final target = best;
    final rect = bestRect;
    if (target == null || rect == null) {
      _log('search null: no vertical scrollable with content');
      return null;
    }
    // A tiny inner list would make Samsung capture only that card.
    if (rect.height < screen.height * 0.35) {
      _log('search null: list height ${rect.height} under 35% of screen');
      return null;
    }
    _target = target;
    _startPixels = target.position.pixels;
    return <String, int>{
      'maxScroll':
          ((target.position.maxScrollExtent - target.position.minScrollExtent) *
                  dpr)
              .round(),
      'left': (rect.left * dpr).round(),
      'top': (rect.top * dpr).round(),
      'right': (rect.right * dpr).round(),
      'bottom': (rect.bottom * dpr).round(),
    };
  }

  /// Scrolls so the strip starting [top] physical px below the start
  /// position's top edge is at the top of the list, as far as content
  /// allows. Returns how far it actually moved, in physical px, so
  /// native overlap and end detection use the real delta.
  static Future<double?> _scrollTo(double top) async {
    final view = _view;
    final target = _target;
    if (view == null || target == null || !target.mounted) return null;
    final dpr = view.devicePixelRatio;
    final position = target.position;
    final up = target.axisDirection == AxisDirection.up;
    final delta = top / dpr;
    final wanted = (up ? _startPixels - delta : _startPixels + delta).clamp(
      position.minScrollExtent,
      position.maxScrollExtent,
    );
    position.jumpTo(wanted);
    // Rendered frame at the new position before PixelCopy. jumpTo only
    // marks dirty; ensureVisualUpdate schedules the frame and endOfFrame
    // completes after it. Two rounds: the first may complete a frame
    // that was already in progress before the jump.
    for (var round = 0; round < 2; round++) {
      SchedulerBinding.instance.ensureVisualUpdate();
      await SchedulerBinding.instance.endOfFrame.timeout(
        const Duration(milliseconds: 300),
        onTimeout: () {},
      );
    }
    final moved = up
        ? _startPixels - position.pixels
        : position.pixels - _startPixels;
    return moved * dpr;
  }
}
