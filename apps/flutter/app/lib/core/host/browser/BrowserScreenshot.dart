// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:image/image.dart' as img;

/// Full-page and element screenshot support for the browser tools.
///
/// Geometry is resolved in the page before any capture call, off the
/// capture call stack. Operit 1 resolved the element rect and content
/// size inside its capture callback and stalled on main-thread
/// reentrancy, then silently fell back to a viewport shot. Here the
/// host first asks the page where things are, validates the limits,
/// then captures viewport strips while scrolling, stitches them, and
/// restores the original scroll position in a finally block. An
/// oversized page fails loudly naming the limit, never a silent
/// viewport shot labelled full page.
///
/// Stitch mode note: fixed and sticky elements are hidden after the
/// first strip and restored afterwards, so a sticky header appears
/// once at the top instead of repeating in every strip. Elements
/// that become fixed only while scrolling, or that the hide pass
/// cannot reach (cross-origin frames), can still repeat.

/// Longest allowed side of a screenshot, in device pixels.
const int browserScreenshotMaxSidePx = 32768;

/// Largest allowed screenshot area, in device pixels.
const int browserScreenshotMaxAreaPx = 16777216;

/// Most viewport strips one stitched capture may take.
const int browserScreenshotMaxStrips = 64;

/// Default JPEG quality, matching Operit 1.
const int browserScreenshotDefaultJpegQuality = 92;

/// Evaluates a script in the page and returns its JSON-able result.
typedef BrowserScreenshotEvaluate = Future<Object?> Function(String script);

/// Captures the current viewport as PNG bytes.
typedef BrowserScreenshotCaptureViewport = Future<Uint8List> Function();

/// One finished screenshot plus the metadata tools report.
class BrowserScreenshotResult {
  const BrowserScreenshotResult({
    required this.bytes,
    required this.type,
    required this.width,
    required this.height,
    required this.fullPage,
    required this.element,
    required this.scrolled,
    required this.stickyHidden,
    required this.strips,
  });

  final Uint8List bytes;

  /// Actual encoding of [bytes]: png or jpeg. Verified by magic
  /// bytes before the result is returned.
  final String type;
  final int width;
  final int height;
  final bool fullPage;
  final bool element;

  /// True when the page was scrolled to reach the target. The
  /// original scroll position is restored before returning.
  final bool scrolled;

  /// Fixed or sticky elements hidden after the first strip.
  final int stickyHidden;

  /// Viewport captures stitched into this image.
  final int strips;

  String get dataUri => 'data:image/$type;base64,${base64Encode(bytes)}';

  Map<String, Object?> toJson() => <String, Object?>{
    'screenshot': dataUri,
    'type': type,
    'width': width,
    'height': height,
    'fullPage': fullPage,
    'element': element,
    'scrolled': scrolled,
    'stickyHidden': stickyHidden,
    'strips': strips,
  };
}

/// One planned strip of a region capture. Scroll targets and region
/// coordinates are CSS pixels, crop and destination values are
/// device pixels in the captured viewport image and final image.
class BrowserScreenshotStrip {
  const BrowserScreenshotStrip({
    required this.scrollX,
    required this.scrollY,
    required this.cropLeftPx,
    required this.cropTopPx,
    required this.cropWidthPx,
    required this.cropHeightPx,
    required this.destLeftPx,
    required this.destTopPx,
  });

  final double scrollX;
  final double scrollY;
  final int cropLeftPx;
  final int cropTopPx;
  final int cropWidthPx;
  final int cropHeightPx;
  final int destLeftPx;
  final int destTopPx;
}

/// Throws a [StateError] naming the limit when [widthPx] by
/// [heightPx] exceeds the screenshot caps.
void validateBrowserScreenshotSize(int widthPx, int heightPx, String what) {
  if (widthPx <= 0 || heightPx <= 0) {
    throw StateError(
      '$what screenshot has no size (${widthPx}x$heightPx); '
      'the element or page may be hidden or still loading',
    );
  }
  if (widthPx > browserScreenshotMaxSidePx ||
      heightPx > browserScreenshotMaxSidePx) {
    throw StateError(
      '$what screenshot is ${widthPx}x$heightPx, over the '
      '$browserScreenshotMaxSidePx px maximum side limit; '
      'capture an element or the viewport instead',
    );
  }
  if (widthPx * heightPx > browserScreenshotMaxAreaPx) {
    throw StateError(
      '$what screenshot is ${widthPx}x$heightPx '
      '(${widthPx * heightPx} px), over the '
      '$browserScreenshotMaxAreaPx px maximum area limit; '
      'capture an element or the viewport instead',
    );
  }
}

/// Plans the strips that cover a page region by scrolling.
///
/// The region is in page CSS pixels. The viewport image is
/// [viewportWidthPx] by [viewportHeightPx] device pixels and the
/// page reports [devicePixelRatio]. Scroll targets are clamped to
/// the scrollable range, and crop offsets come from where each
/// strip actually lands, so a clamped final scroll cannot duplicate
/// or skip rows. Pure math, unit tested directly.
List<BrowserScreenshotStrip> planBrowserScreenshotStrips({
  required double regionLeft,
  required double regionTop,
  required double regionWidth,
  required double regionHeight,
  required double viewportWidthCss,
  required double viewportHeightCss,
  required double maxScrollX,
  required double maxScrollY,
  required double devicePixelRatio,
  required int viewportWidthPx,
  required int viewportHeightPx,
}) {
  final dpr = devicePixelRatio <= 0 ? 1.0 : devicePixelRatio;
  final strips = <BrowserScreenshotStrip>[];
  var coveredTopCss = 0.0;
  while (coveredTopCss < regionHeight - 0.5) {
    final wantScrollY = regionTop + coveredTopCss;
    final scrollY = wantScrollY.clamp(0.0, math.max(0.0, maxScrollY));
    // Rows of the region visible at this scroll position, in CSS px
    // relative to the region top.
    final visibleTopCss = scrollY - regionTop;
    final visibleBottomCss = visibleTopCss + viewportHeightCss;
    final takeTopCss = math.max(coveredTopCss, visibleTopCss);
    final takeBottomCss = math.min(regionHeight, visibleBottomCss);
    if (takeBottomCss <= takeTopCss + 0.5) {
      throw StateError(
        'Screenshot region cannot be scrolled into view at '
        'y=${regionTop + coveredTopCss}; the page layout may have '
        'changed during capture',
      );
    }
    var coveredLeftCss = 0.0;
    while (coveredLeftCss < regionWidth - 0.5) {
      final wantScrollX = regionLeft + coveredLeftCss;
      final scrollX = wantScrollX.clamp(0.0, math.max(0.0, maxScrollX));
      final visibleLeftCss = scrollX - regionLeft;
      final visibleRightCss = visibleLeftCss + viewportWidthCss;
      final takeLeftCss = math.max(coveredLeftCss, visibleLeftCss);
      final takeRightCss = math.min(regionWidth, visibleRightCss);
      if (takeRightCss <= takeLeftCss + 0.5) {
        throw StateError(
          'Screenshot region cannot be scrolled into view at '
          'x=${regionLeft + coveredLeftCss}; the page layout may '
          'have changed during capture',
        );
      }
      final cropLeftPx = ((takeLeftCss - visibleLeftCss) * dpr).round();
      final cropTopPx = ((takeTopCss - visibleTopCss) * dpr).round();
      final cropWidthPx = math.min(
        ((takeRightCss - takeLeftCss) * dpr).round(),
        viewportWidthPx - cropLeftPx,
      );
      final cropHeightPx = math.min(
        ((takeBottomCss - takeTopCss) * dpr).round(),
        viewportHeightPx - cropTopPx,
      );
      if (cropWidthPx <= 0 || cropHeightPx <= 0) {
        throw StateError(
          'Screenshot strip has no pixels at '
          '(${regionLeft + coveredLeftCss}, '
          '${regionTop + coveredTopCss}); devicePixelRatio $dpr '
          'does not match the captured viewport size',
        );
      }
      strips.add(
        BrowserScreenshotStrip(
          scrollX: scrollX.toDouble(),
          scrollY: scrollY.toDouble(),
          cropLeftPx: cropLeftPx,
          cropTopPx: cropTopPx,
          cropWidthPx: cropWidthPx,
          cropHeightPx: cropHeightPx,
          destLeftPx: (takeLeftCss * dpr).round(),
          destTopPx: (takeTopCss * dpr).round(),
        ),
      );
      if (strips.length > browserScreenshotMaxStrips) {
        throw StateError(
          'Screenshot needs more than $browserScreenshotMaxStrips '
          'viewport strips; capture an element or the viewport '
          'instead',
        );
      }
      coveredLeftCss = takeRightCss;
    }
    coveredTopCss = takeBottomCss;
  }
  return strips;
}

/// True when [bytes] carry PNG magic.
bool isPngBytes(Uint8List bytes) =>
    bytes.length > 8 &&
    bytes[0] == 0x89 &&
    bytes[1] == 0x50 &&
    bytes[2] == 0x4E &&
    bytes[3] == 0x47;

/// True when [bytes] carry JPEG magic (SOI plus marker, EOI last).
bool isJpegBytes(Uint8List bytes) =>
    bytes.length > 4 &&
    bytes[0] == 0xFF &&
    bytes[1] == 0xD8 &&
    bytes[2] == 0xFF &&
    bytes[bytes.length - 2] == 0xFF &&
    bytes[bytes.length - 1] == 0xD9;

/// Encodes [image] as png or jpeg and verifies the magic bytes, so
/// a jpeg request can never silently return PNG bytes again.
Uint8List encodeBrowserScreenshot(
  img.Image image, {
  required String type,
  int quality = browserScreenshotDefaultJpegQuality,
}) {
  if (type == 'png') {
    final bytes = img.encodePng(image);
    if (!isPngBytes(bytes)) {
      throw StateError('PNG screenshot encoder returned non-PNG bytes');
    }
    return bytes;
  }
  if (type == 'jpeg' || type == 'jpg') {
    final clamped = quality.clamp(1, 100);
    // JPEG has no alpha; flatten onto white instead of black.
    final flat = img.Image(
      width: image.width,
      height: image.height,
      numChannels: 3,
    );
    img.fill(flat, color: img.ColorRgb8(255, 255, 255));
    img.compositeImage(flat, image);
    final bytes = img.encodeJpg(flat, quality: clamped);
    if (!isJpegBytes(bytes)) {
      throw StateError('JPEG screenshot encoder returned non-JPEG bytes');
    }
    return bytes;
  }
  throw UnsupportedError('Screenshot type must be png or jpeg: $type');
}

/// Decodes one viewport capture, which hosts always return as PNG.
img.Image decodeBrowserScreenshotViewport(Uint8List bytes) {
  if (bytes.isEmpty) {
    throw StateError(
      'Browser screenshot was empty; the page may still be loading '
      'or the browser is not visible',
    );
  }
  if (!isPngBytes(bytes)) {
    throw StateError(
      'Browser viewport capture did not return PNG bytes; '
      'refusing to label unknown bytes as a screenshot',
    );
  }
  final image = img.decodePng(bytes);
  if (image == null) {
    throw StateError('Browser viewport capture PNG could not be decoded');
  }
  return image;
}

/// Script that resolves screenshot geometry before any capture.
///
/// Returns JSON with viewport, scroll, content size, and, when a
/// ref or selector is given, the element rect in page CSS pixels
/// including same-origin iframe offsets. A stale ref or unmatched
/// selector returns an error field instead of a rect, so the host
/// fails loudly before scrolling or capturing anything.
String browserScreenshotGeometryScript({String? ref, String? selector}) {
  final cfg = jsonEncode(<String, Object?>{
    'ref': ref,
    'selector': selector,
  });
  return '''
JSON.stringify((function() {
  var cfg = $cfg;
  var doc = document;
  var root = doc.documentElement;
  var out = {
    url: location.href,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio || 1,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    contentWidth: Math.max(root.scrollWidth, doc.body ? doc.body.scrollWidth : 0),
    contentHeight: Math.max(root.scrollHeight, doc.body ? doc.body.scrollHeight : 0)
  };
  if (!cfg.ref && !cfg.selector) return out;
  var el = null;
  if (cfg.ref) {
    var store = window.__operitSnapshotRefs;
    el = store && store.byRef ? store.byRef[cfg.ref] : null;
    if (!el || !el.isConnected) {
      out.error = 'stale ref ' + cfg.ref + ': the element is gone or ' +
        'the page changed since the snapshot. Take a new snapshot ' +
        'and use a fresh ref.';
      return out;
    }
  } else {
    function findIn(d) {
      try {
        var hit = d.querySelector(cfg.selector);
        if (hit) return hit;
      } catch (e) {
        out.error = 'invalid selector ' + cfg.selector + ': ' + e.message;
        return null;
      }
      var frames = d.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i++) {
        try {
          if (frames[i].contentDocument) {
            var nested = findIn(frames[i].contentDocument);
            if (nested) return nested;
            if (out.error) return null;
          }
        } catch (e) {}
      }
      return null;
    }
    el = findIn(doc);
    if (!el) {
      if (!out.error) {
        out.error = 'selector matched nothing: ' + cfg.selector +
          ' (searched the top page and same-origin iframes; ' +
          'cross-origin iframe content cannot be selected)';
      }
      return out;
    }
  }
  var rect = el.getBoundingClientRect();
  var x = rect.x;
  var y = rect.y;
  var win = el.ownerDocument.defaultView;
  var framePath = [];
  while (win && win !== window) {
    var frame = win.frameElement;
    if (!frame) break;
    var fr = frame.getBoundingClientRect();
    x += fr.x + frame.clientLeft;
    y += fr.y + frame.clientTop;
    framePath.push(frame.tagName.toLowerCase());
    win = frame.ownerDocument.defaultView;
  }
  out.element = {
    x: x + window.scrollX,
    y: y + window.scrollY,
    width: rect.width,
    height: rect.height,
    frameDepth: framePath.length
  };
  return out;
})())
''';
}

/// Script that scrolls the top page and reports where it landed.
String browserScreenshotScrollScript(double x, double y) {
  return '''
JSON.stringify((function() {
  window.scrollTo(${x.toStringAsFixed(2)}, ${y.toStringAsFixed(2)});
  return { scrollX: window.scrollX, scrollY: window.scrollY };
})())
''';
}

/// Script that hides fixed and sticky elements for later strips.
/// Returns how many were hidden. Restore with
/// [browserScreenshotRestoreStickyScript].
const String browserScreenshotHideStickyScript = '''
JSON.stringify((function() {
  var hidden = [];
  var all = document.querySelectorAll('*');
  for (var i = 0; i < all.length; i++) {
    var el = all[i];
    var pos = '';
    try { pos = getComputedStyle(el).position; } catch (e) {}
    if (pos === 'fixed' || pos === 'sticky') {
      hidden.push([el, el.style.visibility]);
      el.style.visibility = 'hidden';
    }
  }
  window.__operitScreenshotHiddenSticky = hidden;
  return { hidden: hidden.length };
})())
''';

/// Restores elements hidden by [browserScreenshotHideStickyScript].
const String browserScreenshotRestoreStickyScript = '''
JSON.stringify((function() {
  var hidden = window.__operitScreenshotHiddenSticky || [];
  for (var i = 0; i < hidden.length; i++) {
    try { hidden[i][0].style.visibility = hidden[i][1]; } catch (e) {}
  }
  delete window.__operitScreenshotHiddenSticky;
  return { restored: hidden.length };
})())
''';

Map<String, Object?> _decodeGeometry(Object? raw) {
  var value = raw;
  if (value is String) {
    try {
      value = jsonDecode(value);
    } catch (_) {
      throw StateError('Screenshot geometry probe returned invalid JSON');
    }
  }
  if (value is Map) {
    return value.map((key, v) => MapEntry(key.toString(), v));
  }
  throw StateError('Screenshot geometry probe returned no geometry');
}

double _num(Map<String, Object?> map, String key) {
  final value = map[key];
  if (value is num) return value.toDouble();
  return double.tryParse(value?.toString() ?? '') ?? 0;
}

/// Captures a viewport, element, or full-page screenshot.
///
/// [captureViewport] always returns PNG bytes of the visible
/// viewport. Element and full-page captures resolve geometry first,
/// validate limits, scroll strip by strip, stitch, restore scroll
/// and sticky elements in a finally block, then encode [type]
/// honestly with magic-byte verification.
Future<BrowserScreenshotResult> captureBrowserScreenshot({
  required BrowserScreenshotEvaluate evaluate,
  required BrowserScreenshotCaptureViewport captureViewport,
  String type = 'png',
  int quality = browserScreenshotDefaultJpegQuality,
  String? ref,
  String? selector,
  bool fullPage = false,
}) async {
  final normalizedType = type.toLowerCase() == 'jpg'
      ? 'jpeg'
      : type.toLowerCase();
  if (normalizedType != 'png' && normalizedType != 'jpeg') {
    throw UnsupportedError(
      'Browser screenshot type must be png or jpeg: $type',
    );
  }
  if (quality < 1 || quality > 100) {
    throw ArgumentError('Screenshot quality must be 1 to 100: $quality');
  }
  final wantElement =
      (ref != null && ref.trim().isNotEmpty) ||
      (selector != null && selector.trim().isNotEmpty);
  if (fullPage && wantElement) {
    throw ArgumentError(
      'Screenshot cannot combine fullPage with ref or selector; '
      'pick one target',
    );
  }

  // Resolve geometry before any capture, off the capture stack.
  final geometry = _decodeGeometry(
    await evaluate(
      browserScreenshotGeometryScript(
        ref: wantElement ? ref?.trim() : null,
        selector: wantElement ? selector?.trim() : null,
      ),
    ),
  );
  final geometryError = geometry['error']?.toString();
  if (geometryError != null && geometryError.isNotEmpty) {
    throw StateError('Browser element screenshot failed: $geometryError');
  }
  final innerWidth = _num(geometry, 'innerWidth');
  final innerHeight = _num(geometry, 'innerHeight');
  final dpr = _num(geometry, 'devicePixelRatio');
  final originScrollX = _num(geometry, 'scrollX');
  final originScrollY = _num(geometry, 'scrollY');
  if (innerWidth <= 0 || innerHeight <= 0) {
    throw StateError(
      'Browser viewport has no size yet; open the browser and wait '
      'for the page to load',
    );
  }

  if (!fullPage && !wantElement) {
    final image = decodeBrowserScreenshotViewport(await captureViewport());
    validateBrowserScreenshotSize(image.width, image.height, 'Viewport');
    return BrowserScreenshotResult(
      bytes: encodeBrowserScreenshot(
        image,
        type: normalizedType,
        quality: quality,
      ),
      type: normalizedType,
      width: image.width,
      height: image.height,
      fullPage: false,
      element: false,
      scrolled: false,
      stickyHidden: 0,
      strips: 1,
    );
  }

  final double regionLeft;
  final double regionTop;
  final double regionWidth;
  final double regionHeight;
  final String what;
  if (fullPage) {
    regionLeft = 0;
    regionTop = 0;
    regionWidth = _num(geometry, 'contentWidth');
    regionHeight = _num(geometry, 'contentHeight');
    what = 'Full-page';
  } else {
    final element = geometry['element'];
    if (element is! Map) {
      throw StateError(
        'Browser element screenshot failed: geometry probe returned '
        'no element rect',
      );
    }
    final rect = element.map((key, v) => MapEntry(key.toString(), v));
    regionLeft = _num(rect, 'x');
    regionTop = _num(rect, 'y');
    regionWidth = _num(rect, 'width');
    regionHeight = _num(rect, 'height');
    what = 'Element';
    if (regionWidth <= 0 || regionHeight <= 0) {
      throw StateError(
        'Browser element screenshot failed: element has no size '
        '(${regionWidth}x$regionHeight CSS px); it may be hidden',
      );
    }
  }
  final outWidthPx = (regionWidth * (dpr <= 0 ? 1 : dpr)).round();
  final outHeightPx = (regionHeight * (dpr <= 0 ? 1 : dpr)).round();
  validateBrowserScreenshotSize(outWidthPx, outHeightPx, what);

  final maxScrollX = math.max(
    0.0,
    _num(geometry, 'contentWidth') - innerWidth,
  );
  final maxScrollY = math.max(
    0.0,
    _num(geometry, 'contentHeight') - innerHeight,
  );

  // One viewport capture first to learn the true device pixel size,
  // which can differ from innerWidth times devicePixelRatio when
  // the host surface is scaled.
  final probe = decodeBrowserScreenshotViewport(await captureViewport());
  final scaleX = probe.width / innerWidth;
  final scaleY = probe.height / innerHeight;
  // Horizontal scale can differ on scaled host surfaces; the plan
  // uses the vertical scale for both axes, so fail loudly on
  // mismatch instead of stitching a distorted image.
  if ((scaleX - scaleY).abs() > 0.01) {
    throw StateError(
      'Browser viewport capture scale is not uniform '
      '(x $scaleX, y $scaleY); element and full-page stitching '
      'would distort the image',
    );
  }

  // Fast path: the whole region is already in the viewport, so one
  // crop of the probe capture is exact and nothing scrolls.
  if (regionLeft >= originScrollX &&
      regionTop >= originScrollY &&
      regionLeft + regionWidth <= originScrollX + innerWidth + 0.5 &&
      regionTop + regionHeight <= originScrollY + innerHeight + 0.5) {
    final cropLeftPx = ((regionLeft - originScrollX) * scaleX).round();
    final cropTopPx = ((regionTop - originScrollY) * scaleY).round();
    final cropped = img.copyCrop(
      probe,
      x: cropLeftPx,
      y: cropTopPx,
      width: math.min(outWidthPx, probe.width - cropLeftPx),
      height: math.min(outHeightPx, probe.height - cropTopPx),
    );
    return BrowserScreenshotResult(
      bytes: encodeBrowserScreenshot(
        cropped,
        type: normalizedType,
        quality: quality,
      ),
      type: normalizedType,
      width: cropped.width,
      height: cropped.height,
      fullPage: fullPage,
      element: wantElement,
      scrolled: false,
      stickyHidden: 0,
      strips: 1,
    );
  }

  final strips = planBrowserScreenshotStrips(
    regionLeft: regionLeft,
    regionTop: regionTop,
    regionWidth: regionWidth,
    regionHeight: regionHeight,
    viewportWidthCss: innerWidth,
    viewportHeightCss: innerHeight,
    maxScrollX: maxScrollX,
    maxScrollY: maxScrollY,
    devicePixelRatio: scaleY,
    viewportWidthPx: probe.width,
    viewportHeightPx: probe.height,
  );
  final canvas = img.Image(
    width: outWidthPx,
    height: outHeightPx,
    numChannels: 4,
  );
  var scrolled = false;
  var stickyHidden = 0;
  var stickyRestoreNeeded = false;
  try {
    for (var i = 0; i < strips.length; i++) {
      final strip = strips[i];
      if (strip.scrollX != originScrollX || strip.scrollY != originScrollY) {
        scrolled = true;
      }
      await evaluate(
        browserScreenshotScrollScript(strip.scrollX, strip.scrollY),
      );
      // Let the compositor present the scrolled frame before draw.
      await Future<void>.delayed(const Duration(milliseconds: 150));
      if (i == 1 && strips.length > 1) {
        // Hide fixed and sticky chrome for strips after the first
        // so headers do not repeat at every seam. Best effort: a
        // page that blocks the script still stitches, with possible
        // sticky duplication documented in the tool description.
        try {
          final hidden = _decodeGeometry(
            await evaluate(browserScreenshotHideStickyScript),
          );
          stickyHidden = _num(hidden, 'hidden').round();
          stickyRestoreNeeded = stickyHidden > 0;
          if (stickyRestoreNeeded) {
            await Future<void>.delayed(const Duration(milliseconds: 60));
          }
        } catch (_) {
          stickyHidden = 0;
        }
      }
      final shot = i == 0 &&
              strip.scrollX == originScrollX &&
              strip.scrollY == originScrollY
          ? probe
          : decodeBrowserScreenshotViewport(await captureViewport());
      if (shot.width != probe.width || shot.height != probe.height) {
        throw StateError(
          'Browser viewport size changed during screenshot '
          '(${probe.width}x${probe.height} then '
          '${shot.width}x${shot.height}); retry the capture',
        );
      }
      img.compositeImage(
        canvas,
        shot,
        dstX: strip.destLeftPx,
        dstY: strip.destTopPx,
        srcX: strip.cropLeftPx,
        srcY: strip.cropTopPx,
        srcW: strip.cropWidthPx,
        srcH: strip.cropHeightPx,
      );
    }
  } finally {
    if (stickyRestoreNeeded) {
      try {
        await evaluate(browserScreenshotRestoreStickyScript);
      } catch (_) {
        // A navigated page has no hidden elements left to restore.
      }
    }
    try {
      await evaluate(
        browserScreenshotScrollScript(originScrollX, originScrollY),
      );
    } catch (_) {
      // Restoring scroll must never mask the capture result or error.
    }
  }

  return BrowserScreenshotResult(
    bytes: encodeBrowserScreenshot(
      canvas,
      type: normalizedType,
      quality: quality,
    ),
    type: normalizedType,
    width: outWidthPx,
    height: outHeightPx,
    fullPage: fullPage,
    element: wantElement,
    scrolled: scrolled,
    stickyHidden: stickyHidden,
    strips: strips.length,
  );
}
