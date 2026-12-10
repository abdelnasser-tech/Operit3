// ignore_for_file: file_names

import 'package:flutter/foundation.dart';

/// Tracks whether the standalone browser is minimized to the in-app bar.
/// The browser sessions themselves live in the in-memory session registry,
/// so minimizing never closes a tab.
class BrowserMinimizeState {
  const BrowserMinimizeState._();

  static final ValueNotifier<bool> minimized = ValueNotifier<bool>(false);

  static void minimize() {
    minimized.value = true;
  }

  static void restore() {
    minimized.value = false;
  }
}
