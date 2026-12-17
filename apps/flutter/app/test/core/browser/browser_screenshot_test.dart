// ignore_for_file: file_names

import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:operit2/core/host/browser/BrowserScreenshot.dart';

Uint8List _viewportPng(int width, int height, int red) {
  final image = img.Image(width: width, height: height, numChannels: 4);
  img.fill(image, color: img.ColorRgba8(red, 20, 30, 255));
  return img.encodePng(image);
}

void main() {
  group('screenshot limits', () {
    test('oversized side fails loudly naming the limit', () {
      expect(
        () => validateBrowserScreenshotSize(400, 40000, 'Full-page'),
        throwsA(
          predicate(
            (Object e) =>
                e.toString().contains('32768') &&
                e.toString().contains('maximum side'),
          ),
        ),
      );
    });

    test('oversized area fails loudly naming the limit', () {
      expect(
        () => validateBrowserScreenshotSize(5000, 5000, 'Element'),
        throwsA(
          predicate(
            (Object e) =>
                e.toString().contains('16777216') &&
                e.toString().contains('maximum area'),
          ),
        ),
      );
    });

    test('zero size fails loudly', () {
      expect(
        () => validateBrowserScreenshotSize(0, 100, 'Element'),
        throwsStateError,
      );
    });
  });

  group('encode honesty', () {
    test('jpeg encode returns JPEG magic bytes, png returns PNG', () {
      final image = img.Image(width: 24, height: 16, numChannels: 4);
      img.fill(image, color: img.ColorRgba8(200, 40, 60, 255));
      final jpeg = encodeBrowserScreenshot(image, type: 'jpeg', quality: 92);
      expect(isJpegBytes(jpeg), isTrue);
      expect(isPngBytes(jpeg), isFalse);
      final png = encodeBrowserScreenshot(image, type: 'png');
      expect(isPngBytes(png), isTrue);
      expect(isJpegBytes(png), isFalse);
    });

    test('unknown type is rejected by name', () {
      final image = img.Image(width: 4, height: 4);
      expect(
        () => encodeBrowserScreenshot(image, type: 'webp'),
        throwsUnsupportedError,
      );
    });
  });

  group('strip planning', () {
    test('tall region plans clamped strips covering every row once', () {
      final strips = planBrowserScreenshotStrips(
        regionLeft: 0,
        regionTop: 0,
        regionWidth: 400,
        regionHeight: 2500,
        viewportWidthCss: 400,
        viewportHeightCss: 800,
        maxScrollX: 0,
        maxScrollY: 1700,
        devicePixelRatio: 2,
        viewportWidthPx: 800,
        viewportHeightPx: 1600,
      );
      expect(strips.length, 4);
      var covered = 0;
      for (final strip in strips) {
        expect(strip.destTopPx, covered);
        expect(strip.cropTopPx + strip.cropHeightPx, lessThanOrEqualTo(1600));
        covered += strip.cropHeightPx;
      }
      expect(covered, 5000);
      expect(strips.last.scrollY, 1700);
    });

    test('wide region plans horizontal strips', () {
      final strips = planBrowserScreenshotStrips(
        regionLeft: 0,
        regionTop: 0,
        regionWidth: 1000,
        regionHeight: 600,
        viewportWidthCss: 400,
        viewportHeightCss: 800,
        maxScrollX: 600,
        maxScrollY: 0,
        devicePixelRatio: 1,
        viewportWidthPx: 400,
        viewportHeightPx: 800,
      );
      expect(strips.length, 3);
      var covered = 0;
      for (final strip in strips) {
        expect(strip.destLeftPx, covered);
        covered += strip.cropWidthPx;
      }
      expect(covered, 1000);
    });
  });

  group('orchestration', () {
    test('full page stitches strips, restores scroll, encodes jpeg',
        () async {
      final scripts = <String>[];
      var scrollY = 300.0;
      var captures = 0;
      Future<Object?> evaluate(String script) async {
        scripts.add(script);
        if (script.contains('__operitScreenshotHiddenSticky') &&
            script.contains('hidden:')) {
          return jsonEncode({'hidden': 1});
        }
        if (script.contains('restored')) {
          return jsonEncode({'restored': 1});
        }
        if (script.contains('window.scrollTo')) {
          final match = RegExp(
            r'scrollTo\(([0-9.]+), ([0-9.]+)\)',
          ).firstMatch(script)!;
          scrollY = double.parse(match.group(2)!);
          return jsonEncode({'scrollX': 0, 'scrollY': scrollY});
        }
        return jsonEncode({
          'url': 'https://example.com/',
          'innerWidth': 400,
          'innerHeight': 800,
          'devicePixelRatio': 1,
          'scrollX': 0,
          'scrollY': 300,
          'contentWidth': 400,
          'contentHeight': 2000,
        });
      }

      final result = await captureBrowserScreenshot(
        evaluate: evaluate,
        captureViewport: () async {
          captures++;
          return _viewportPng(400, 800, captures * 40);
        },
        type: 'jpeg',
        quality: 90,
        fullPage: true,
      );
      expect(result.type, 'jpeg');
      expect(isJpegBytes(result.bytes), isTrue);
      expect(result.width, 400);
      expect(result.height, 2000);
      expect(result.fullPage, isTrue);
      expect(result.scrolled, isTrue);
      expect(result.strips, 3);
      expect(result.stickyHidden, 1);
      // Original scroll restored by the finally block.
      expect(scrollY, 300);
    });

    test('element already in view crops without scrolling', () async {
      var scrolls = 0;
      Future<Object?> evaluate(String script) async {
        if (script.contains('window.scrollTo')) scrolls++;
        return jsonEncode({
          'url': 'https://example.com/',
          'innerWidth': 400,
          'innerHeight': 800,
          'devicePixelRatio': 2,
          'scrollX': 0,
          'scrollY': 100,
          'contentWidth': 400,
          'contentHeight': 3000,
          'element': {
            'x': 20,
            'y': 150,
            'width': 100,
            'height': 50,
            'frameDepth': 1,
          },
        });
      }

      final result = await captureBrowserScreenshot(
        evaluate: evaluate,
        captureViewport: () async => _viewportPng(800, 1600, 90),
        ref: 'e7',
      );
      expect(result.element, isTrue);
      expect(result.scrolled, isFalse);
      expect(result.width, 200);
      expect(result.height, 100);
      expect(scrolls, 0);
    });

    test('stale ref fails before any capture', () async {
      var captures = 0;
      Future<Object?> evaluate(String script) async {
        return jsonEncode({
          'innerWidth': 400,
          'innerHeight': 800,
          'devicePixelRatio': 1,
          'scrollX': 0,
          'scrollY': 0,
          'contentWidth': 400,
          'contentHeight': 800,
          'error': 'stale ref e9: the element is gone',
        });
      }

      await expectLater(
        captureBrowserScreenshot(
          evaluate: evaluate,
          captureViewport: () async {
            captures++;
            return _viewportPng(400, 800, 10);
          },
          ref: 'e9',
        ),
        throwsA(
          predicate((Object e) => e.toString().contains('stale ref e9')),
        ),
      );
      expect(captures, 0);
    });

    test('oversized full page fails naming the limit', () async {
      Future<Object?> evaluate(String script) async {
        return jsonEncode({
          'innerWidth': 400,
          'innerHeight': 800,
          'devicePixelRatio': 2,
          'scrollX': 0,
          'scrollY': 0,
          'contentWidth': 400,
          'contentHeight': 20000,
        });
      }

      await expectLater(
        captureBrowserScreenshot(
          evaluate: evaluate,
          captureViewport: () async => _viewportPng(800, 1600, 10),
          fullPage: true,
        ),
        throwsA(
          predicate((Object e) => e.toString().contains('32768')),
        ),
      );
    });
  });
}
