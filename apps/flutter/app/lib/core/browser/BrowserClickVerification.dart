// ignore_for_file: file_names

/// Click verification discipline for browser automation.
///
/// A dispatched click is not a successful click. This module holds
/// the pure classification logic so it can be unit tested without a
/// WebView: geometry stability, hit test verdicts, post-click
/// outcome classification, and the named error taxonomy. The host
/// controller gathers the evidence in page and feeds it here.
///
/// Taxonomy, mirroring the Operit 1 browser error classes:
/// - not_observed: no click event reached the target.
/// - target_missed: element gone, hidden, zero size, disabled, or
///   the tap point does not land on it.
/// - obscured: another element covers the tap point, named.
/// - navigation_failed: a navigable link was clicked and observed,
///   but no navigation, download, dialog, or DOM change followed.
/// - download_failed: a download link was clicked and observed, but
///   no download, navigation, dialog, or DOM change followed.
/// - nothing_observed: click observed, nothing else happened. This
///   is an explicit outcome, never a silent success.
abstract final class BrowserClickTaxonomy {
  static const String notObserved = 'not_observed';
  static const String targetMissed = 'target_missed';
  static const String obscured = 'obscured';
  static const String navigationFailed = 'navigation_failed';
  static const String downloadFailed = 'download_failed';
  static const String nothingObserved = 'nothing_observed';
}

/// Post-click outcomes, in classification precedence order.
abstract final class BrowserClickOutcome {
  static const String dialogOpened = 'dialog_opened';
  static const String navigated = 'navigated';
  static const String downloadStarted = 'download_started';
  static const String domChanged = 'dom_changed';
  static const String nothingObserved = 'nothing_observed';
}

/// One geometry sample of the click target, CSS pixels in the
/// element document viewport.
class BrowserClickRect {
  const BrowserClickRect({
    required this.left,
    required this.top,
    required this.width,
    required this.height,
  });

  final double left;
  final double top;
  final double width;
  final double height;

  double get centerX => left + width / 2;
  double get centerY => top + height / 2;
  bool get isEmpty => width <= 0 || height <= 0;

  /// Two samples count as the same geometry within half a CSS
  /// pixel, absorbing sub-pixel layout rounding.
  bool sameGeometry(BrowserClickRect other, {double tolerance = 0.5}) {
    return (left - other.left).abs() <= tolerance &&
        (top - other.top).abs() <= tolerance &&
        (width - other.width).abs() <= tolerance &&
        (height - other.height).abs() <= tolerance;
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'left': left,
    'top': top,
    'width': width,
    'height': height,
  };
}

/// Whether the last [requiredSamples] geometry samples are stable.
/// Operit 1 samples every 32 ms for up to 3,000 ms before tapping;
/// the host uses the same cadence and budget.
bool browserClickGeometryStable(
  List<BrowserClickRect> samples, {
  int requiredSamples = 3,
}) {
  if (samples.length < requiredSamples) return false;
  final tail = samples.sublist(samples.length - requiredSamples);
  final first = tail.first;
  return tail.every((sample) => first.sameGeometry(sample));
}

/// Evidence gathered around one dispatched click.
class BrowserClickEvidence {
  const BrowserClickEvidence({
    required this.clickObserved,
    required this.urlBefore,
    required this.urlAfter,
    this.dialogOpened = false,
    this.downloadStarted = false,
    this.domChanged = false,
    this.navigationExpected = false,
    this.downloadExpected = false,
    this.defaultPrevented = false,
  });

  /// A capture phase listener saw the click reach the target.
  final bool clickObserved;
  final String? urlBefore;
  final String? urlAfter;
  final bool dialogOpened;
  final bool downloadStarted;
  final bool domChanged;

  /// Target is a navigable link (http or https, not a fragment,
  /// not javascript:, no download attribute).
  final bool navigationExpected;

  /// Target is a download link (download attribute, blob: or
  /// data: href).
  final bool downloadExpected;
  final bool defaultPrevented;

  bool get navigated =>
      urlBefore != null && urlAfter != null && urlBefore != urlAfter;
}

/// Classified result of one click.
class BrowserClickVerdict {
  const BrowserClickVerdict({required this.outcome, this.taxonomy});

  final String outcome;

  /// Named taxonomy code when the click did not plainly succeed,
  /// null on a clean observed outcome.
  final String? taxonomy;

  bool get verified => taxonomy == null;
}

/// Classifies post-click evidence into an outcome and, where the
/// click did not plainly succeed, a taxonomy code. Precedence:
/// dialog, navigation, download, DOM change, nothing. A click no
/// capture listener observed is not_observed regardless of any
/// incidental page change, because the change cannot be credited
/// to this click.
BrowserClickVerdict classifyBrowserClick(BrowserClickEvidence evidence) {
  if (!evidence.clickObserved) {
    return const BrowserClickVerdict(
      outcome: BrowserClickOutcome.nothingObserved,
      taxonomy: BrowserClickTaxonomy.notObserved,
    );
  }
  if (evidence.dialogOpened) {
    return const BrowserClickVerdict(
      outcome: BrowserClickOutcome.dialogOpened,
    );
  }
  if (evidence.navigated) {
    return const BrowserClickVerdict(outcome: BrowserClickOutcome.navigated);
  }
  if (evidence.downloadStarted) {
    return const BrowserClickVerdict(
      outcome: BrowserClickOutcome.downloadStarted,
    );
  }
  if (evidence.domChanged) {
    return const BrowserClickVerdict(outcome: BrowserClickOutcome.domChanged);
  }
  if (evidence.downloadExpected) {
    return const BrowserClickVerdict(
      outcome: BrowserClickOutcome.nothingObserved,
      taxonomy: BrowserClickTaxonomy.downloadFailed,
    );
  }
  if (evidence.navigationExpected && !evidence.defaultPrevented) {
    return const BrowserClickVerdict(
      outcome: BrowserClickOutcome.nothingObserved,
      taxonomy: BrowserClickTaxonomy.navigationFailed,
    );
  }
  return const BrowserClickVerdict(
    outcome: BrowserClickOutcome.nothingObserved,
    taxonomy: BrowserClickTaxonomy.nothingObserved,
  );
}

/// Hit test verdict at the tap point.
enum BrowserClickHit {
  /// Top element at the point is the target or inside it.
  onTarget,

  /// Another element covers the point.
  obscured,

  /// Nothing is at the point, or the target cannot receive events.
  missed,
}

/// Decides the hit verdict from page evidence. [hitRelation] is
/// computed in page: 'self', 'descendant', 'ancestor', 'other', or
/// 'none'. An ancestor hit means the target itself did not receive
/// the point, usually pointer-events: none or a covering parent
/// background, so it is obscured, not a hit. A shadow host ancestor
/// is reported as 'shadowHost' by the page probe and counts as a
/// hit, because elementFromPoint retargets to the host.
BrowserClickHit browserClickHitVerdict(String? hitRelation) {
  return switch (hitRelation) {
    'self' || 'descendant' || 'shadowHost' => BrowserClickHit.onTarget,
    'ancestor' || 'other' => BrowserClickHit.obscured,
    _ => BrowserClickHit.missed,
  };
}
