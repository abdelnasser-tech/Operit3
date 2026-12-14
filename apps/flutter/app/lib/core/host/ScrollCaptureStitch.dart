// ignore_for_file: file_names

import 'dart:math' as math;

/// Pure stitch math for the in-app long screenshot fallback.
///
/// Kept free of Flutter imports so the overlap arithmetic is unit tested
/// directly. All crop and destination values are physical pixels in the
/// captured image. Scroll targets are logical pixels for jumpTo.
///
/// Reading order is always top to bottom. A forward list travels from
/// minScrollExtent to maxScrollExtent. A reverse list (AxisDirection.up,
/// the usual chat list) shows its newest content at minScrollExtent and
/// its oldest at the top, so it travels from maxScrollExtent down to
/// minScrollExtent and strips are still appended top to bottom.

/// One strip of a planned capture.
class ScrollCaptureStrip {
  const ScrollCaptureStrip({
    required this.offsetPx,
    required this.targetPixels,
    required this.cropTopPx,
    required this.cropHeightPx,
    required this.destTopPx,
  });

  /// Distance travelled from the reading-order start, physical px.
  final int offsetPx;

  /// Logical scroll position to jumpTo for this strip.
  final double targetPixels;

  /// First row of the viewport image that holds new content.
  final int cropTopPx;

  /// Rows of new content this strip contributes.
  final int cropHeightPx;

  /// Row in the stitched image where the cropped rows land.
  final int destTopPx;

  int get destBottomPx => destTopPx + cropHeightPx;
}

/// A full capture plan with caps already applied.
class ScrollCapturePlan {
  const ScrollCapturePlan({
    required this.strips,
    required this.viewportPx,
    required this.stepPx,
    required this.rangePx,
    required this.totalHeightPx,
    required this.truncated,
  });

  final List<ScrollCaptureStrip> strips;
  final int viewportPx;

  /// Planned travel per step, about 90 percent of the viewport so each
  /// strip overlaps the previous one and no row can fall in a gap.
  final int stepPx;

  /// Total scrollable range, physical px.
  final int rangePx;

  /// Height of the stitched image, physical px.
  final int totalHeightPx;

  /// True when a cap stopped the capture before the end of the content.
  final bool truncated;
}

/// Crop rows for a strip whose actual travelled offset is [offsetPx],
/// given that content up to [coveredEndPx] is already stitched.
///
/// The runtime uses this with the position the list actually landed on,
/// not the planned target, so rounding or a clamped jumpTo can never
/// duplicate or skip rows. Returns null when the strip adds nothing.
({int cropTopPx, int cropHeightPx})? scrollCaptureCrop({
  required int viewportPx,
  required int coveredEndPx,
  required int offsetPx,
}) {
  if (viewportPx <= 0) return null;
  final stripEndPx = offsetPx + viewportPx;
  final newRows = stripEndPx - coveredEndPx;
  if (newRows <= 0) return null;
  final cropHeightPx = math.min(newRows, viewportPx);
  return (cropTopPx: viewportPx - cropHeightPx, cropHeightPx: cropHeightPx);
}

/// Plans a top to bottom capture of one vertical scrollable.
///
/// [maxStrips] and [maxHeightPx] bound memory: the stitched RGBA buffer
/// is width times height times 4 bytes, so the caller derives
/// [maxHeightPx] from the capture width. When either cap binds, the
/// final strip is shortened to fit and [ScrollCapturePlan.truncated]
/// is set instead of failing.
ScrollCapturePlan planScrollCapture({
  required double minExtent,
  required double maxExtent,
  required double viewportDimension,
  required bool reverse,
  required double pixelRatio,
  required int maxStrips,
  required int maxHeightPx,
}) {
  final viewportPx = math.max(1, (viewportDimension * pixelRatio).round());
  final rangePx = math.max(0, ((maxExtent - minExtent) * pixelRatio).round());
  final stepPx = math.max(1, (viewportPx * 0.9).floor());
  final heightCap = math.max(1, maxHeightPx);
  final stripCap = math.max(1, maxStrips);

  double targetFor(int offsetPx) {
    final travelled = offsetPx / pixelRatio;
    final wanted = reverse ? maxExtent - travelled : minExtent + travelled;
    return wanted.clamp(minExtent, maxExtent).toDouble();
  }

  final strips = <ScrollCaptureStrip>[];
  var coveredEndPx = 0;
  var offsetPx = 0;
  var truncated = false;
  while (true) {
    final crop = scrollCaptureCrop(
      viewportPx: viewportPx,
      coveredEndPx: coveredEndPx,
      offsetPx: offsetPx,
    );
    if (crop == null) break;
    var cropHeightPx = crop.cropHeightPx;
    if (coveredEndPx + cropHeightPx > heightCap) {
      cropHeightPx = heightCap - coveredEndPx;
      truncated = true;
    }
    if (cropHeightPx <= 0) {
      truncated = true;
      break;
    }
    strips.add(
      ScrollCaptureStrip(
        offsetPx: offsetPx,
        targetPixels: targetFor(offsetPx),
        cropTopPx: crop.cropTopPx,
        cropHeightPx: cropHeightPx,
        destTopPx: coveredEndPx,
      ),
    );
    coveredEndPx += cropHeightPx;
    if (truncated) break;
    if (offsetPx >= rangePx) break;
    if (strips.length >= stripCap) {
      truncated = true;
      break;
    }
    // Clamp the last step to the end of the content. That final strip
    // travels less than a full step and contributes a partial strip.
    offsetPx = math.min(offsetPx + stepPx, rangePx);
  }

  return ScrollCapturePlan(
    strips: strips,
    viewportPx: viewportPx,
    stepPx: stepPx,
    rangePx: rangePx,
    totalHeightPx: coveredEndPx,
    truncated: truncated,
  );
}
