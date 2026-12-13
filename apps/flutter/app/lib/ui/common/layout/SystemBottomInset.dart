// ignore_for_file: file_names

import 'dart:math' as math;

import 'package:flutter/material.dart';

/// Bottom padding that keeps sheet and panel controls clear of both the
/// system navigation bar and the keyboard.
///
/// The two insets must never be added together. When the keyboard is
/// closed, [MediaQueryData.padding] bottom is the navigation bar height
/// (small for gesture navigation, taller for three-button navigation).
/// When the keyboard opens, the platform folds the navigation bar into
/// the keyboard window, padding bottom drops to zero, and
/// [MediaQueryData.viewInsets] bottom becomes the keyboard height. The
/// space a bottom-anchored surface needs is therefore the larger of the
/// two, not their sum: summing them leaves a navigation-bar-sized gap
/// above the keyboard, and using only one of them clips controls under
/// whichever bar is currently showing.
///
/// A plain [Padding] is used on purpose. The platform already animates
/// the inset values frame by frame while the keyboard moves, so an
/// animated padding would lag behind and double-animate.
///
/// This only reserves space. The surface behind the padding still
/// extends to the screen edge, so a themed sheet (including the pure
/// black AMOLED surface) paints behind the navigation bar instead of
/// leaving a strip of barrier or background showing through.
class NavBarSafePadding extends StatelessWidget {
  /// Creates bottom inset padding around [child].
  const NavBarSafePadding({super.key, required this.child});

  final Widget child;

  /// The bottom space needed to clear the navigation bar or keyboard,
  /// whichever is currently taller. Exposed for tests and for callers
  /// that position a surface by hand instead of padding it.
  static double bottomInsetOf(BuildContext context) {
    final media = MediaQuery.of(context);
    return math.max(media.padding.bottom, media.viewInsets.bottom);
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: bottomInsetOf(context)),
      child: child,
    );
  }
}
