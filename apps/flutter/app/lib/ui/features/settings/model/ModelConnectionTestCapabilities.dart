// ignore_for_file: file_names

import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../../../common/ApiErrorText.dart';

/// Account and upstream restrictions do not establish a model capability result.
enum ModelConnectionTestRestriction { credits, rateLimit }

/// Reads the HTTP status preserved in the provider's request error.
ModelConnectionTestRestriction? connectionTestRestriction(String? error) {
  if (error == null) {
    return null;
  }
  return switch (apiErrorHttpStatus(error)) {
    402 => ModelConnectionTestRestriction.credits,
    429 => ModelConnectionTestRestriction.rateLimit,
    _ => null,
  };
}

/// Reports whether any check was blocked by account credit or upstream limits.
bool connectionTestHasRestrictions(
  core_proxy.ModelConnectionTestReport report,
) {
  return report.items.any(
    (item) => !item.success && connectionTestRestriction(item.error) != null,
  );
}

/// Reports unsuccessful checks that reached a result outside those restrictions.
/// An UNVERIFIED media check is not a failure: the model answered, but the
/// closed-form probe code did not match.
bool connectionTestHasFailures(core_proxy.ModelConnectionTestReport report) {
  return report.items.any(
    (item) =>
        !item.success &&
        item.outcome != core_proxy.ModelConnectionTestOutcome.unverified &&
        connectionTestRestriction(item.error) == null,
  );
}

/// Reports whether any check answered but could not be confirmed, because
/// the closed-form media probe code did not match.
bool connectionTestHasUnverified(core_proxy.ModelConnectionTestReport report) {
  return report.items.any(
    (item) => item.outcome == core_proxy.ModelConnectionTestOutcome.unverified,
  );
}

/// Returns whether [report] contains a successful result for [type].
bool connectionTestSucceeded(
  core_proxy.ModelConnectionTestReport report,
  core_proxy.ModelConnectionTestType type,
) {
  return report.items.any((item) => item.type == type && item.success);
}

/// Applies completed capability checks. Skipped, restricted, and unverified
/// checks do not change the user's selected capabilities: an unverified
/// media check answered, but the probe could not confirm the capability.
core_proxy.ModelCapabilities capabilitiesFromConnectionTest(
  core_proxy.ModelConnectionTestReport report,
  core_proxy.ModelCapabilities current,
) {
  var directImage = current.directImage;
  var directAudio = current.directAudio;
  var directVideo = current.directVideo;
  var toolCall = current.toolCall;
  for (final item in report.items) {
    if (item.outcome == core_proxy.ModelConnectionTestOutcome.unverified) {
      continue;
    }
    if (!item.success && connectionTestRestriction(item.error) != null) {
      continue;
    }
    switch (item.type) {
      case core_proxy.ModelConnectionTestType.chat:
        break;
      case core_proxy.ModelConnectionTestType.image:
        directImage = item.success;
      case core_proxy.ModelConnectionTestType.audio:
        directAudio = item.success;
      case core_proxy.ModelConnectionTestType.video:
        directVideo = item.success;
      case core_proxy.ModelConnectionTestType.toolCall:
        toolCall = item.success;
    }
  }
  return core_proxy.ModelCapabilities(
    directImage: directImage,
    directAudio: directAudio,
    directVideo: directVideo,
    toolCall: toolCall,
  );
}
