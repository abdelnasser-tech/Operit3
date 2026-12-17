// ignore_for_file: file_names

import 'dart:math' as math;

import 'package:flutter/widgets.dart';
import 'package:operit_ui/operit_ui.dart';

const double navigationTabletBreakpoint = themeTabletBreakpoint;

// Keep the conversation list usable without crowding the primary content.
const double navigationSidebarDefaultWidth = 280;
const double navigationSidebarMinWidth = 200;
const double navigationSidebarMaxWidth = 480;
const double navigationMinContentWidth = 320;
const double navigationSidebarResizeHitWidth = 12;
const double navigationRailWidth = 56;

// Phone landscape is wide but short: a tablet-sized sidebar plus rail
// starves the chat pane, so compact landscape gets a narrower panel.
const double navigationCompactLandscapeMaxHeight = 500;
const double navigationCompactSidebarWidth = 240;
const double navigationCompactSidebarMaxWidth = 300;
const double navigationCompactRailWidth = 52;

/// True for phone landscape and short foldable windows: wide enough for
/// the tablet shell, too short for tablet-sized chrome.
bool isCompactLandscapeSize(Size size) {
  return size.width >= navigationTabletBreakpoint &&
      size.height < navigationCompactLandscapeMaxHeight;
}

bool isCompactLandscapeContext(BuildContext context) {
  return isCompactLandscapeSize(MediaQuery.sizeOf(context));
}

/// Resolves the conversation panel width for the available content width.
///
/// A width the user dragged to wins, clamped to the space available.
/// Otherwise compact landscape defaults narrower than tablet and desktop.
double resolveNavigationSidebarWidth({
  required double availableWidth,
  required double height,
  required double storedWidth,
  required bool userResized,
}) {
  final compact = height < navigationCompactLandscapeMaxHeight;
  final cap = compact
      ? navigationCompactSidebarMaxWidth
      : navigationSidebarMaxWidth;
  final maximumWidth = math.min(
    cap,
    math.max(0.0, availableWidth - navigationMinContentWidth),
  );
  final desired = userResized
      ? storedWidth
      : compact
      ? navigationCompactSidebarWidth
      : navigationSidebarDefaultWidth;
  return desired
      .clamp(
        navigationSidebarMinWidth,
        math.max(navigationSidebarMinWidth, maximumWidth),
      )
      .toDouble();
}

/// Phone drawer width: three quarters of the window, capped so a wide
/// phone or unfolded foldable does not get an oversized drawer. Portrait
/// phones are below the cap and unchanged.
double resolvePhoneDrawerWidth(double width) {
  return math.min(width * 0.75, 340.0);
}

bool useTabletLayoutForWidth(double width) {
  return width >= navigationTabletBreakpoint;
}

bool useTabletLayoutForContext(BuildContext context) {
  return useTabletLayoutForWidth(MediaQuery.sizeOf(context).width);
}
