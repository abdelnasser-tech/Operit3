// ignore_for_file: file_names

import 'package:flutter/foundation.dart';

/// Matches the development identity selected by the native Debug build.
const operitDebugVariant = kDebugMode;

/// Identifies this application in Flutter surfaces and browser window titles.
const operitAppDisplayName = operitDebugVariant ? 'Operit 3 Debug' : 'Operit 3';

/// Upstream Operit 2 preview this Operit 3 build is based on. Update
/// this in the same commit that merges a new upstream preview, so the
/// About screen never claims a stale base.
const operitUpstreamPreview = 'preview.52';

/// Git head baked in at build time via --dart-define by
/// tools/build_scripts/build_flutter_android.py. Empty when not baked.
const operitBuildHead = String.fromEnvironment('OPERIT3_BUILD_HEAD');

/// Build date (yyyy-MM-dd) baked in at build time via --dart-define.
const operitBuildDate = String.fromEnvironment('OPERIT3_BUILD_DATE');

String get operitBuildHeadShort {
  final head = operitBuildHead.trim();
  if (head.isEmpty) return 'unknown';
  return head.length > 9 ? head.substring(0, 9) : head;
}

/// One-line build identity for About/diagnostics, for example:
/// preview.52 · 2026-12-14 · abc123456
String get operitBuildIdentityLabel {
  final parts = <String>[operitUpstreamPreview];
  if (operitBuildDate.trim().isNotEmpty) parts.add(operitBuildDate.trim());
  parts.add(operitBuildHeadShort);
  return parts.join(' · ');
}
