// ignore_for_file: file_names
import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' show FlutterView, ImageByteFormat;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderRepaintBoundary;
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:image/image.dart' as img;
import 'package:path_provider/path_provider.dart';

import '../logging/ClientLogger.dart';
import 'AppToastController.dart';
import 'FileShareService.dart';
import 'ScrollCaptureStitch.dart';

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
///
/// Samsung One UI still answered "unsupported" on device even with that
/// callback shipped, so [captureLongScreenshot] is the in-app fallback:
/// it jumpTo-steps the same scrollable, renders each strip through the
/// root [boundaryKey] RepaintBoundary, stitches the new rows of each
/// strip with exact overlap math (see ScrollCaptureStitch.dart), and
/// shares the PNG. Platform views such as WebView are not painted into
/// a RepaintBoundary and will be missing or blank in the result.
class ScrollCaptureService {
  ScrollCaptureService._();

  static const MethodChannel _channel = MethodChannel(
    'app.operit3/scroll_capture',
  );

  /// Root RepaintBoundary the in-app capture renders through. Owned
  /// here so main.dart only wraps the app and holds no capture state.
  static final GlobalKey boundaryKey = GlobalKey(
    debugLabel: 'operit-long-screenshot',
  );

  /// Memory caps for one in-app capture. The stitched RGBA buffer is
  /// width times height times 4 bytes, so height is also bounded by
  /// [maxOutputPixels] divided by the capture width. Hitting a cap
  /// yields a partial image with a notice, never an out-of-memory kill.
  static const int maxStrips = 40;
  static const int maxOutputHeightPx = 24000;
  static const int maxOutputPixels = 20000000;
  static const double maxCapturePixelRatio = 2.0;

  static ScrollableState? _target;
  static double _startPixels = 0;
  static bool _initialized = false;
  static bool _capturing = false;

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

  /// Largest vertically scrollable, user-visible list on screen, with
  /// its visible rect in logical pixels. The native path requires real
  /// scroll range; the in-app path also accepts a list that fits, so a
  /// short chat still produces a one-strip screenshot.
  static (ScrollableState, Rect)? _findTarget({
    required bool requireScrollRange,
  }) {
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
            (requireScrollRange
                ? position.maxScrollExtent > position.minScrollExtent
                : position.maxScrollExtent >= position.minScrollExtent) &&
            render is RenderBox &&
            render.hasSize &&
            // Retained inactive pages park their render subtree detached;
            // without this, capture targets the invisible Settings list.
            render.attached) {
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
    // A tiny inner list would make the capture only that card.
    if (rect.height < screen.height * 0.35) {
      _log('search null: list height ${rect.height} under 35% of screen');
      return null;
    }
    return (target, rect);
  }

  /// Returns physical-pixel bounds, or null to use the native fallback.
  static Map<String, int>? _search() {
    final view = _view;
    final found = _findTarget(requireScrollRange: true);
    if (view == null || found == null) return null;
    final dpr = view.devicePixelRatio;
    final (target, rect) = found;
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
    await _waitForFrame();
    final moved = up
        ? _startPixels - position.pixels
        : position.pixels - _startPixels;
    return moved * dpr;
  }

  /// Waits for a rendered frame at the current scroll position. jumpTo
  /// only marks dirty; ensureVisualUpdate schedules the frame and
  /// endOfFrame completes after it. Two rounds: the first may complete
  /// a frame that was already in progress before the jump.
  static Future<void> _waitForFrame() async {
    for (var round = 0; round < 2; round++) {
      SchedulerBinding.instance.ensureVisualUpdate();
      await SchedulerBinding.instance.endOfFrame.timeout(
        const Duration(milliseconds: 300),
        onTimeout: () {},
      );
    }
  }

  static void _toast(String message) {
    try {
      AppToastController.instance.show(message);
    } catch (e) {
      _log('toast failed: $e');
    }
  }

  /// In-app long screenshot fallback, triggered from the chat UI.
  ///
  /// Captures the main vertical scrollable top to bottom in reading
  /// order (reverse chat lists start at their oldest end), stepping
  /// about 90 percent of the viewport per strip, then restores the
  /// original scroll position, saves a PNG to the temp directory, and
  /// opens the share sheet. Caps: [maxStrips] strips, height at most
  /// [maxOutputHeightPx] and at most [maxOutputPixels] total pixels;
  /// past a cap the result is partial and the toast says so. Never
  /// throws: every failure is logged and shown as a toast.
  static Future<void> captureLongScreenshot({
    required Rect sharePositionOrigin,
  }) async {
    if (_capturing) {
      _toast('Long screenshot already in progress');
      return;
    }
    _capturing = true;
    ScrollableState? target;
    double? originalPixels;
    try {
      // Let the menu that triggered this finish closing so it is not
      // painted into the first strip.
      await _waitForFrame();
      final view = _view;
      final found = _findTarget(requireScrollRange: false);
      if (view == null || found == null) {
        throw StateError('no scrollable content on screen');
      }
      final (scrollable, rect) = found;
      target = scrollable;
      final boundaryContext = boundaryKey.currentContext;
      final boundary = boundaryContext?.findRenderObject();
      if (boundary is! RenderRepaintBoundary || !boundary.hasSize) {
        throw StateError('capture surface is not ready');
      }
      final position = scrollable.position;
      originalPixels = position.pixels;
      final reverse = scrollable.axisDirection == AxisDirection.up;
      final ratio = math.min(view.devicePixelRatio, maxCapturePixelRatio);
      final int widthPx = math.max(1, (rect.width * ratio).round());
      final int viewportPx = math.max(1, (rect.height * ratio).round());
      final int heightCapPx = math.min(
        maxOutputHeightPx,
        math.max(viewportPx, maxOutputPixels ~/ widthPx),
      );
      final plan = planScrollCapture(
        minExtent: position.minScrollExtent,
        maxExtent: position.maxScrollExtent,
        viewportDimension: rect.height,
        reverse: reverse,
        pixelRatio: ratio,
        maxStrips: maxStrips,
        maxHeightPx: heightCapPx,
      );
      _log(
        'in-app capture start reverse=$reverse widthPx=$widthPx '
        'viewportPx=$viewportPx rangePx=${plan.rangePx} '
        'plannedStrips=${plan.strips.length} '
        'plannedHeightPx=${plan.totalHeightPx} '
        'caps strips=$maxStrips heightPx=$heightCapPx '
        'pixels=$maxOutputPixels ratio=$ratio',
      );

      var buffer = Uint8List(widthPx * plan.totalHeightPx * 4);
      var coveredPx = 0;
      var stripsDone = 0;
      var reachedEnd = false;
      var nextOffsetPx = 0;
      final startExtent = reverse
          ? position.maxScrollExtent
          : position.minScrollExtent;
      while (stripsDone < maxStrips && coveredPx < heightCapPx) {
        if (!scrollable.mounted) {
          throw StateError('scrollable left the screen during capture');
        }
        final travelled = nextOffsetPx / ratio;
        final wanted =
            (reverse ? startExtent - travelled : startExtent + travelled)
                .clamp(position.minScrollExtent, position.maxScrollExtent)
                .toDouble();
        position.jumpTo(wanted);
        await _waitForFrame();
        // Overlap math uses where the list actually landed, not the
        // planned target, so a clamped final jump contributes exactly
        // its partial strip and rounding cannot duplicate rows. Lazy
        // lists whose extent estimate grows mid-capture are handled by
        // looping on actual offsets instead of the planned strip list.
        final actualOffsetPx =
            ((reverse
                        ? startExtent - position.pixels
                        : position.pixels - startExtent) *
                    ratio)
                .round();
        final crop = scrollCaptureCrop(
          viewportPx: viewportPx,
          coveredEndPx: coveredPx,
          offsetPx: actualOffsetPx,
        );
        if (crop == null) break;
        var cropHeightPx = crop.cropHeightPx;
        if (coveredPx + cropHeightPx > heightCapPx) {
          cropHeightPx = heightCapPx - coveredPx;
        }
        if (coveredPx + cropHeightPx > buffer.length ~/ (widthPx * 4)) {
          final grown = Uint8List(
            widthPx * math.min<int>(heightCapPx, (coveredPx + cropHeightPx) * 2) * 4,
          );
          grown.setRange(0, buffer.length, buffer);
          buffer = grown;
        }
        final copiedPx = await _copyStrip(
          boundary: boundary,
          rect: rect,
          ratio: ratio,
          cropTopPx: crop.cropTopPx,
          cropHeightPx: cropHeightPx,
          widthPx: widthPx,
          buffer: buffer,
          destTopPx: coveredPx,
        );
        if (copiedPx <= 0) {
          throw StateError('a capture strip rendered empty');
        }
        coveredPx += copiedPx;
        stripsDone++;
        final atEnd = reverse
            ? position.pixels <= position.minScrollExtent + 0.5
            : position.pixels >= position.maxScrollExtent - 0.5;
        _log(
          'strip $stripsDone offsetPx=$actualOffsetPx '
          'cropTopPx=${crop.cropTopPx} rows=$copiedPx '
          'coveredPx=$coveredPx atEnd=$atEnd',
        );
        if (atEnd) {
          reachedEnd = true;
          break;
        }
        nextOffsetPx = actualOffsetPx + plan.stepPx;
      }
      final truncated = !reachedEnd;
      if (coveredPx <= 0 || stripsDone == 0) {
        throw StateError('nothing was captured');
      }
      _restoreScroll(target, originalPixels);
      originalPixels = null;

      final image = img.Image.fromBytes(
        width: widthPx,
        height: coveredPx,
        bytes: buffer.buffer,
        numChannels: 4,
        rowStride: widthPx * 4,
      );
      final png = img.encodePng(image);
      final stamp = DateTime.now().toIso8601String().replaceAll(
        RegExp(r'[^0-9]'),
        '',
      );
      final name = 'operit-long-screenshot-$stamp.png';
      final tempDir = await getTemporaryDirectory();
      final file = File('${tempDir.path}/$name');
      await file.writeAsBytes(png, flush: true);
      _log(
        'in-app capture done strips=$stripsDone size=${widthPx}x$coveredPx '
        'truncated=$truncated pngBytes=${png.length} path=${file.path}',
      );
      _toast(
        truncated
            ? 'Long screenshot captured (partial, size limit reached)'
            : 'Long screenshot captured',
      );
      await FileShareService.shareBytes(
        bytes: png,
        name: name,
        mimeType: 'image/png',
        sharePositionOrigin: sharePositionOrigin,
      );
    } catch (e, stackTrace) {
      if (ClientLogger.isInitialized) {
        ClientLogger.e(
          'in-app long screenshot failed',
          tag: 'ScrollCapture',
          error: e,
          stackTrace: stackTrace,
        );
      }
      _toast(
        e is StateError
            ? 'Long screenshot failed: ${e.message}'
            : 'Long screenshot failed',
      );
    } finally {
      if (target != null && originalPixels != null) {
        _restoreScroll(target, originalPixels);
      }
      _capturing = false;
    }
  }

  static void _restoreScroll(ScrollableState target, double pixels) {
    try {
      if (target.mounted) {
        target.position.jumpTo(
          pixels.clamp(
            target.position.minScrollExtent,
            target.position.maxScrollExtent,
          ),
        );
      }
    } catch (e) {
      _log('restore scroll failed: $e');
    }
  }

  /// Renders the root boundary and copies one strip's new rows into
  /// [buffer] at [destTopPx]. Returns rows copied, which can be less
  /// than requested only if the rendered image is smaller than the
  /// scrollable rect claims.
  static Future<int> _copyStrip({
    required RenderRepaintBoundary boundary,
    required Rect rect,
    required double ratio,
    required int cropTopPx,
    required int cropHeightPx,
    required int widthPx,
    required Uint8List buffer,
    required int destTopPx,
  }) async {
    final image = await boundary.toImage(pixelRatio: ratio);
    try {
      final data = await image.toByteData(format: ImageByteFormat.rawRgba);
      if (data == null) return 0;
      final bytes = data.buffer.asUint8List();
      final origin = boundary.localToGlobal(Offset.zero);
      final srcX = math.max(0, ((rect.left - origin.dx) * ratio).round());
      final srcY =
          math.max(0, ((rect.top - origin.dy) * ratio).round()) + cropTopPx;
      final copyWidthPx = math.min(widthPx, image.width - srcX);
      final copyHeightPx = math.min(cropHeightPx, image.height - srcY);
      if (copyWidthPx <= 0 || copyHeightPx <= 0) return 0;
      for (var row = 0; row < copyHeightPx; row++) {
        final srcStart = ((srcY + row) * image.width + srcX) * 4;
        final destStart = ((destTopPx + row) * widthPx) * 4;
        buffer.setRange(
          destStart,
          destStart + copyWidthPx * 4,
          bytes,
          srcStart,
        );
      }
      return copyHeightPx;
    } finally {
      image.dispose();
    }
  }
}
