import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/browser/BrowserClickVerification.dart';

BrowserClickRect rect(double left, [double top = 10]) => BrowserClickRect(
  left: left,
  top: top,
  width: 100,
  height: 40,
);

BrowserClickEvidence evidence({
  bool observed = true,
  String? before = 'https://example.com/',
  String? after = 'https://example.com/',
  bool dialog = false,
  bool download = false,
  bool dom = false,
  bool navExpected = false,
  bool downloadExpected = false,
  bool prevented = false,
}) => BrowserClickEvidence(
  clickObserved: observed,
  urlBefore: before,
  urlAfter: after,
  dialogOpened: dialog,
  downloadStarted: download,
  domChanged: dom,
  navigationExpected: navExpected,
  downloadExpected: downloadExpected,
  defaultPrevented: prevented,
);

void main() {
  group('geometry stability', () {
    test('three equal samples are stable', () {
      expect(
        browserClickGeometryStable([rect(10), rect(10.2), rect(9.8)]),
        isTrue,
      );
    });

    test('moving geometry is not stable', () {
      expect(
        browserClickGeometryStable([rect(10), rect(40), rect(80)]),
        isFalse,
      );
    });

    test('fewer than three samples is not stable', () {
      expect(browserClickGeometryStable([rect(10), rect(10)]), isFalse);
    });
  });

  group('hit verdict', () {
    test('self, descendant, and shadow host land on target', () {
      expect(browserClickHitVerdict('self'), BrowserClickHit.onTarget);
      expect(browserClickHitVerdict('descendant'), BrowserClickHit.onTarget);
      expect(browserClickHitVerdict('shadowHost'), BrowserClickHit.onTarget);
    });

    test('ancestor and other cover the point', () {
      expect(browserClickHitVerdict('ancestor'), BrowserClickHit.obscured);
      expect(browserClickHitVerdict('other'), BrowserClickHit.obscured);
    });

    test('none and unknown miss', () {
      expect(browserClickHitVerdict('none'), BrowserClickHit.missed);
      expect(browserClickHitVerdict(null), BrowserClickHit.missed);
    });
  });

  group('outcome classification', () {
    test('unobserved click is not_observed even if the page changed', () {
      final verdict = classifyBrowserClick(
        evidence(observed: false, after: 'https://example.com/next', dom: true),
      );
      expect(verdict.outcome, BrowserClickOutcome.nothingObserved);
      expect(verdict.taxonomy, BrowserClickTaxonomy.notObserved);
      expect(verdict.verified, isFalse);
    });

    test('dialog beats navigation beats download beats DOM', () {
      expect(
        classifyBrowserClick(
          evidence(dialog: true, after: 'https://example.com/x'),
        ).outcome,
        BrowserClickOutcome.dialogOpened,
      );
      expect(
        classifyBrowserClick(
          evidence(after: 'https://example.com/x', download: true),
        ).outcome,
        BrowserClickOutcome.navigated,
      );
      expect(
        classifyBrowserClick(evidence(download: true, dom: true)).outcome,
        BrowserClickOutcome.downloadStarted,
      );
      final dom = classifyBrowserClick(evidence(dom: true));
      expect(dom.outcome, BrowserClickOutcome.domChanged);
      expect(dom.verified, isTrue);
    });

    test('link with no effect is navigation_failed', () {
      final verdict = classifyBrowserClick(evidence(navExpected: true));
      expect(verdict.taxonomy, BrowserClickTaxonomy.navigationFailed);
    });

    test('prevented link with no effect is nothing_observed', () {
      final verdict = classifyBrowserClick(
        evidence(navExpected: true, prevented: true),
      );
      expect(verdict.taxonomy, BrowserClickTaxonomy.nothingObserved);
    });

    test('download link with no effect is download_failed', () {
      final verdict = classifyBrowserClick(
        evidence(downloadExpected: true, prevented: true),
      );
      expect(verdict.taxonomy, BrowserClickTaxonomy.downloadFailed);
    });

    test('plain button with no effect is explicit nothing_observed', () {
      final verdict = classifyBrowserClick(evidence());
      expect(verdict.outcome, BrowserClickOutcome.nothingObserved);
      expect(verdict.taxonomy, BrowserClickTaxonomy.nothingObserved);
      expect(verdict.verified, isFalse);
    });
  });
}
