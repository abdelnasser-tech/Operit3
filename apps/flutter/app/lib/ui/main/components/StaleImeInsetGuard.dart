// ignore_for_file: file_names

import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../core/logging/ClientLogger.dart';

/// Log tag for the app-switch keyboard glitch. Every guard transition
/// logs under this tag in the client log, so a UI-only failure with
/// no error text is still reportable exactly: grep KeyboardGlitch.
const String keyboardGlitchLogTag = 'KeyboardGlitch';

/// Guards the main screen against the stale IME inset re-dispatched after
/// resume (Flutter issue #191156 / PR #191228).
///
/// On Android, when the app is backgrounded while the IME show animation is
/// still running (switching apps with the keyboard open), the platform can
/// leave MediaQuery.viewInsets.bottom stuck at the keyboard height after
/// resume, with no keyboard on screen. Any Scaffold with the default
/// resizeToAvoidBottomInset: true then lays out its body short by that
/// amount, so the chat input sits above a large black keyboard-sized area
/// at the bottom of the screen and the messages above it look cut off.
/// The wrong value survives a hot restart and is cleared only by
/// relaunching the app, because Android sees no further inset change.
///
/// Two things the first version of this guard got wrong, and this version
/// fixes:
///
/// 1. The stale inset does not always arrive with the resume. Per the
///    upstream trace, on resume the platform first reports ime:null, a
///    transient viewInsets.bottom == 0.0, and only then does onEnd
///    re-dispatch the stale IME-visible snapshot. A guard that checks
///    the inset exactly once, in a post-frame callback on resume, sees
///    the transient 0, decides there is nothing to clamp, and never
///    looks again, so the black keyboard-sized area stays. This version
///    therefore stays armed after resume and re-checks on every metric
///    change (didChangeMetrics, which fires when the re-dispatched inset
///    lands) and on every build that still shows a bottom inset while
///    armed. It only disarms when a text field gains focus for a real
///    IME show, or when the platform itself reports the inset back at 0.
///
/// 2. Clamping viewInsets.bottom to 0 naively also removes the
///    navigation-bar padding. MediaQueryData.copyWith only replaces the
///    fields you pass: padding stays at the value the platform computed
///    with the stale inset, which is max(0, viewPadding - staleInset)
///    = 0. So a clamped layout had bottom padding 0 and content flowed
///    below the navigation bar / gesture bar, but only during the
///    keyboard-drop shenanigans, because only then was the guard active.
///    This version restores padding.bottom to viewPadding.bottom when
///    it clamps, because with a zero keyboard inset the correct bottom
///    padding is exactly the system padding (the nav bar height), not
///    the keyboard height and not zero. viewInsets.bottom (keyboard)
///    and viewPadding.bottom (nav bar) are different insets and must
///    never be collapsed into one number.
///
/// Unfocusing or sending a hide request on resume does NOT fix the
/// stale inset: the hide request finds the IME already hidden and is
/// cancelled, and the engine then re-dispatches the stale snapshot.
/// The unfocus this guard does is different: it only clears the stale
/// focus left on the input from before the app was backgrounded, so a
/// later tap on the input is a genuine new focus gain that unclamps
/// the guard for a real IME show. Android never auto-shows the IME on
/// return, so a bottom inset present while armed, before any new tap,
/// is stale by definition, even if the input is still focused.
class StaleImeInsetGuard extends StatefulWidget {
  /// True while the guard clamps a stale IME inset. Back handling above
  /// the guard reads the raw inset, so without this every back press
  /// tried to close a keyboard that is not on screen, forever.
  static final ValueNotifier<bool> clamping = ValueNotifier<bool>(false);

  const StaleImeInsetGuard({super.key, required this.child});

  final Widget child;

  @override
  State<StaleImeInsetGuard> createState() => _StaleImeInsetGuardState();
}

class _StaleImeInsetGuardState extends State<StaleImeInsetGuard>
    with WidgetsBindingObserver {
  bool _wasBackgrounded = false;

  /// True while the guard is actively overriding the inset.
  bool _clamping = false;

  /// True from resume until a text field gains focus for a real IME
  /// show, or the platform reports the inset back at 0. While armed,
  /// a bottom inset is treated as the stale snapshot, even if it only
  /// arrives after the resume frame.
  bool _resumeWatch = false;

  bool _checkScheduled = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    FocusManager.instance.addListener(_onFocusChanged);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    FocusManager.instance.removeListener(_onFocusChanged);
    super.dispose();
  }

  /// A real IME show is always preceded by a text field gaining focus
  /// after resume. When that happens, stop clamping and disarm, so the
  /// keyboard gets its space. hasFocus alone cannot tell a text field
  /// apart from an unfocused screen: FocusScopeNodes report hasFocus
  /// whenever they contain the focus chain, so after an unfocus the
  /// primary focus is a scope node with hasFocus true. Only a focus
  /// node attached to an EditableText (directly, or via an EditableText
  /// ancestor) counts as a text field gaining focus.
  void _onFocusChanged() {
    if (!_clamping && !_resumeWatch) {
      return;
    }
    if (_isTextInputFocused()) {
      if (_clamping || _resumeWatch) {
        ClientLogger.i(
          'event=unclamp_text_focus clamping=$_clamping',
          tag: keyboardGlitchLogTag,
        );
      }
      _resumeWatch = false;
      if (_clamping) {
        setState(() {
          _clamping = false;
        StaleImeInsetGuard.clamping.value = false;
        });
      }
    }
  }

  /// True only when an EditableText currently holds the focus, meaning a
  /// real IME show is coming. FocusScopeNodes report hasFocus whenever
  /// they contain the focus chain, so hasFocus alone cannot tell a text
  /// field apart from an unfocused screen. A text field's focus node is
  /// attached to the Focus widget EditableText builds (so the
  /// EditableText is an ancestor of the node's context), or directly to
  /// the EditableText itself. A scope node left over from an unfocus has
  /// neither, so it never counts as a text field gaining focus.
  bool _isTextInputFocused() {
    final focus = FocusManager.instance.primaryFocus;
    if (focus == null || focus is FocusScopeNode || !focus.hasFocus) {
      return false;
    }
    final context = focus.context;
    if (context == null) {
      return false;
    }
    return context.widget is EditableText ||
        context.findAncestorWidgetOfExactType<EditableText>() != null;
  }

  /// Schedules one post-frame stale-inset check, coalescing repeats.
  void _scheduleStaleCheck() {
    if (_checkScheduled) {
      return;
    }
    _checkScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _checkScheduled = false;
      _checkStaleInset();
    });
  }

  /// If a bottom inset is present while the resume watch is armed, it
  /// is the stale snapshot: Android never auto-shows the IME on
  /// return, so no real keyboard can be up yet. Clear the stale focus
  /// left on the input and clamp. A later tap on the input is a new
  /// focus gain, and [_onFocusChanged] unclamps for the real show.
  /// If the inset is 0, do nothing and stay armed: the stale snapshot
  /// may still arrive later, via a metric change.
  void _checkStaleInset() {
    if (!mounted || !_resumeWatch) {
      return;
    }
    final inset = MediaQuery.viewInsetsOf(context).bottom;
    if (inset <= 0) {
      return;
    }
    ClientLogger.w(
      'event=stale_inset_clamped insetBottom=$inset '
      'viewPaddingBottom=${MediaQuery.viewPaddingOf(context).bottom}',
      tag: keyboardGlitchLogTag,
    );
    FocusScope.of(context).unfocus();
    if (!_clamping) {
      setState(() {
        _clamping = true;
        StaleImeInsetGuard.clamping.value = true;
      });
    }
  }

  @override
  void didChangeMetrics() {
    // The stale snapshot re-dispatched after resume lands as a metric
    // change, with no lifecycle event. Re-check then.
    if (!_resumeWatch && !_clamping) {
      return;
    }
    _scheduleStaleCheck();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    switch (state) {
      case AppLifecycleState.paused:
      case AppLifecycleState.hidden:
      case AppLifecycleState.detached:
        if (!_wasBackgrounded) {
          ClientLogger.i(
            'event=backgrounded state=${state.name} '
            'insetBottom=${MediaQuery.viewInsetsOf(context).bottom}',
            tag: keyboardGlitchLogTag,
          );
        }
        _wasBackgrounded = true;
        _resumeWatch = false;
      case AppLifecycleState.resumed:
        if (!_wasBackgrounded) {
          return;
        }
        _wasBackgrounded = false;
        ClientLogger.i(
          'event=resume_watch_armed '
          'insetBottom=${MediaQuery.viewInsetsOf(context).bottom}',
          tag: keyboardGlitchLogTag,
        );
        // Arm the watch and check after the frame, once the resumed
        // MediaQuery is available. Do not disarm on a transient 0:
        // the stale snapshot may arrive after this frame.
        _resumeWatch = true;
        _scheduleStaleCheck();
      case AppLifecycleState.inactive:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    if (_clamping) {
      if (media.viewInsets.bottom <= 0) {
        // The platform corrected itself; stop overriding.
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && _clamping) {
            ClientLogger.i(
              'event=platform_corrected_inset',
              tag: keyboardGlitchLogTag,
            );
            setState(() {
              _clamping = false;
        StaleImeInsetGuard.clamping.value = false;
              _resumeWatch = false;
            });
          }
        });
        return widget.child;
      }
      // Clamp only the keyboard inset. Restore the bottom padding to
      // the system padding (nav bar height): copyWith leaves padding
      // untouched, and the platform computed it with the stale inset,
      // so without this it would stay 0 and content would flow below
      // the navigation bar.
      final clampedPadding = media.padding.copyWith(
        bottom: math.max(0.0, media.viewPadding.bottom),
      );
      return MediaQuery(
        data: media.copyWith(
          viewInsets: media.viewInsets.copyWith(bottom: 0),
          padding: clampedPadding,
        ),
        child: widget.child,
      );
    }
    if (_resumeWatch && media.viewInsets.bottom > 0) {
      // The stale snapshot arrived after resume (or with it). Schedule
      // a check; the check unfocuses the stale input and clamps.
      _scheduleStaleCheck();
    }
    return widget.child;
  }
}
