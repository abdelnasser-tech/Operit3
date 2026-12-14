import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/host/ScrollCaptureStitch.dart';

/// Verifies the pure overlap math behind the in-app long screenshot.
void main() {
  group('planScrollCapture forward', () {
    test('steps 90 percent of the viewport with exact overlap', () {
      // Viewport 1000px, range 2000px at ratio 1: offsets 0, 900,
      // 1800, then clamped to 2000 for the partial final strip.
      final plan = planScrollCapture(
        minExtent: 0,
        maxExtent: 2000,
        viewportDimension: 1000,
        reverse: false,
        pixelRatio: 1,
        maxStrips: 40,
        maxHeightPx: 24000,
      );
      expect(plan.stepPx, 900);
      expect(plan.rangePx, 2000);
      expect(plan.truncated, isFalse);
      expect(plan.totalHeightPx, 3000);
      expect(plan.strips.map((s) => s.offsetPx), <int>[0, 900, 1800, 2000]);
      expect(plan.strips.map((s) => s.targetPixels), <double>[
        0,
        900,
        1800,
        2000,
      ]);
      // First strip is the full viewport; later strips contribute only
      // their new bottom rows, so dest rows tile with no gap or repeat.
      expect(plan.strips.first.cropTopPx, 0);
      expect(plan.strips.first.cropHeightPx, 1000);
      for (var i = 1; i < plan.strips.length; i++) {
        expect(plan.strips[i].destTopPx, plan.strips[i - 1].destBottomPx);
      }
      expect(plan.strips.last.destBottomPx, plan.totalHeightPx);
    });

    test('end clamp contributes a partial strip', () {
      // Range 950: second step would land at 900, final clamp at 950
      // adds only 50 new rows cropped from near the viewport bottom.
      final plan = planScrollCapture(
        minExtent: 0,
        maxExtent: 950,
        viewportDimension: 1000,
        reverse: false,
        pixelRatio: 1,
        maxStrips: 40,
        maxHeightPx: 24000,
      );
      expect(plan.strips.map((s) => s.offsetPx), <int>[0, 900, 950]);
      final last = plan.strips.last;
      expect(last.cropHeightPx, 50);
      expect(last.cropTopPx, 950);
      expect(last.destTopPx, 1900);
      expect(plan.totalHeightPx, 1950);
    });

    test('zero scroll range is a single full strip', () {
      final plan = planScrollCapture(
        minExtent: 0,
        maxExtent: 0,
        viewportDimension: 800,
        reverse: false,
        pixelRatio: 2,
        maxStrips: 40,
        maxHeightPx: 24000,
      );
      expect(plan.strips, hasLength(1));
      expect(plan.strips.single.cropTopPx, 0);
      expect(plan.strips.single.cropHeightPx, 1600);
      expect(plan.totalHeightPx, 1600);
      expect(plan.truncated, isFalse);
    });

    test('non-zero min extent offsets targets', () {
      final plan = planScrollCapture(
        minExtent: 250,
        maxExtent: 1250,
        viewportDimension: 1000,
        reverse: false,
        pixelRatio: 1,
        maxStrips: 40,
        maxHeightPx: 24000,
      );
      expect(plan.rangePx, 1000);
      expect(plan.strips.first.targetPixels, 250);
      expect(plan.strips.last.targetPixels, 1250);
      expect(plan.totalHeightPx, 2000);
    });
  });

  group('planScrollCapture reverse', () {
    test('travels max to min while strips stay top to bottom', () {
      final plan = planScrollCapture(
        minExtent: 0,
        maxExtent: 2000,
        viewportDimension: 1000,
        reverse: true,
        pixelRatio: 1,
        maxStrips: 40,
        maxHeightPx: 24000,
      );
      expect(plan.strips.map((s) => s.targetPixels), <double>[
        2000,
        1100,
        200,
        0,
      ]);
      expect(plan.strips.map((s) => s.offsetPx), <int>[0, 900, 1800, 2000]);
      expect(plan.totalHeightPx, 3000);
      expect(plan.truncated, isFalse);
      for (var i = 1; i < plan.strips.length; i++) {
        expect(plan.strips[i].destTopPx, plan.strips[i - 1].destBottomPx);
      }
    });

    test('reverse zero scroll stays at the only position', () {
      final plan = planScrollCapture(
        minExtent: 0,
        maxExtent: 0,
        viewportDimension: 600,
        reverse: true,
        pixelRatio: 1,
        maxStrips: 40,
        maxHeightPx: 24000,
      );
      expect(plan.strips, hasLength(1));
      expect(plan.strips.single.targetPixels, 0);
      expect(plan.totalHeightPx, 600);
    });
  });

  group('planScrollCapture caps', () {
    test('height cap shortens the final strip and marks truncated', () {
      final plan = planScrollCapture(
        minExtent: 0,
        maxExtent: 100000,
        viewportDimension: 1000,
        reverse: false,
        pixelRatio: 1,
        maxStrips: 40,
        maxHeightPx: 2500,
      );
      expect(plan.truncated, isTrue);
      expect(plan.totalHeightPx, 2500);
      expect(plan.strips.last.destBottomPx, 2500);
      // 1000 + 900 + 600: the third strip is cut to fit the cap.
      expect(plan.strips.map((s) => s.cropHeightPx), <int>[1000, 900, 600]);
    });

    test('strip cap stops early and marks truncated', () {
      final plan = planScrollCapture(
        minExtent: 0,
        maxExtent: 100000,
        viewportDimension: 1000,
        reverse: false,
        pixelRatio: 1,
        maxStrips: 3,
        maxHeightPx: 24000,
      );
      expect(plan.truncated, isTrue);
      expect(plan.strips, hasLength(3));
      expect(plan.totalHeightPx, 1000 + 900 + 900);
    });

    test('cap above content size does not truncate', () {
      final plan = planScrollCapture(
        minExtent: 0,
        maxExtent: 500,
        viewportDimension: 1000,
        reverse: false,
        pixelRatio: 1,
        maxStrips: 40,
        maxHeightPx: 1500,
      );
      expect(plan.truncated, isFalse);
      expect(plan.totalHeightPx, 1500);
    });
  });

  group('scrollCaptureCrop actual offsets', () {
    test('uses actual landed offset, not the planned step', () {
      // Planned step 900 but the list landed at 870: new rows are
      // 870 + 1000 - 1000 = 870, cropped from row 130.
      final crop = scrollCaptureCrop(
        viewportPx: 1000,
        coveredEndPx: 1000,
        offsetPx: 870,
      );
      expect(crop, isNotNull);
      expect(crop!.cropHeightPx, 870);
      expect(crop.cropTopPx, 130);
    });

    test('no new rows returns null', () {
      expect(
        scrollCaptureCrop(viewportPx: 1000, coveredEndPx: 2000, offsetPx: 900),
        isNull,
      );
      expect(
        scrollCaptureCrop(viewportPx: 0, coveredEndPx: 0, offsetPx: 0),
        isNull,
      );
    });

    test('jump past a full viewport contributes at most one viewport', () {
      final crop = scrollCaptureCrop(
        viewportPx: 1000,
        coveredEndPx: 1000,
        offsetPx: 5000,
      );
      expect(crop!.cropHeightPx, 1000);
      expect(crop.cropTopPx, 0);
    });
  });
}
