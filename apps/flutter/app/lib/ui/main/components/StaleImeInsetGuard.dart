// ignore_for_file: file_names

import 'package:flutter/material.dart';

/// Guards the main screen against the stale IME inset re-dispatched after
/// resume (Flutter issue #191156 / PR #191228).
///
/// On Android, when the app is backgrounded while the IME show animation is
/// still running (switching apps with the keyboard open), the platform can
/// leave MediaQuery.viewInsets.bottom stuck at the keyboard height after
/// resume, with no keyboard on screen and no EditableText focused. Any
/// Scaffold with the default resizeToAvoidBottomInset: true then lays out
/// its body short by that amount, so the chat message list is pushed off
/// screen and the chat looks blank. The wrong value survives a hot restart
/// and is cleared only by relaunching the app, because Android sees no
/// further inset change.
///
/// Unfocusing or sending a hide request on resume does NOT fix this: the
/// hide request finds the IME already hidden and is cancelled, and the
/// engine then re-dispatches the stale IME-visible snapshot. So this guard
/// does not trust the first viewInsets value after resume at all. Instead,
/// while the stale inset is suspected it overrides MediaQuery so the body
/// lays out with viewInsets.bottom = 0, and it stops overriding only when
/// a real IME show can be happening: a text field gains focus (the user
/// tapped the input), or the platform itself reports viewInsets.bottom
/// back at 0.
///
/// The guard only activates on a return from the background. While the app
/// is in the foreground it passes MediaQuery through untouched, so a real
/// keyboard still resizes the layout normally.
class StaleImeInsetGuard extends StatefulWidget {
  const StaleImeInsetGuard({super.key, required this.child});

  final Widget child;

  @override
  State<StaleImeInsetGuard> createState() => _StaleImeInsetGuardState();
}

class _StaleImeInsetGuardState extends State<StaleImeInsetGuard>
    with WidgetsBindingObserver {
  bool _wasBackgrounded = false;
  bool _clamping = false;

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

  /// A real IME show is always preceded by a text field gaining focus.
  /// When that happens, stop clamping so the keyboard gets its space.
  /// hasFocus alone cannot tell a text field apart from an unfocused
  /// screen: FocusScopeNodes report hasFocus whenever they contain the
  /// focus chain, so after an unfocus the primary focus is a scope node
  /// with hasFocus true. Only a focus node attached to an EditableText
  /// (directly, or via an EditableText ancestor) counts as a text field
  /// gaining focus.
  void _onFocusChanged() {
    if (!_clamping) {
      return;
    }
    if (_isTextInputFocused()) {
      setState(() {
        _clamping = false;
      });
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

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    switch (state) {
      case AppLifecycleState.paused:
      case AppLifecycleState.hidden:
      case AppLifecycleState.detached:
        _wasBackgrounded = true;
      case AppLifecycleState.resumed:
        if (!_wasBackgrounded) {
          return;
        }
        _wasBackgrounded = false;
        // Check after the frame, once the resumed MediaQuery is available.
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted) {
            return;
          }
          final bottom = MediaQuery.viewInsetsOf(context).bottom;
          if (bottom <= 0) {
            return;
          }
          // The IME is gone on resume (Android hides it when the app loses
          // window focus and never auto-shows it on return), so a leftover
          // bottom inset here is the stale snapshot, not a real keyboard.
          // Clear the stale focus too, so the input is not left focused
          // with no keyboard, and lay out with a zero inset until the user
          // taps a text field and a real IME show arrives.
          FocusScope.of(context).unfocus();
          setState(() {
            _clamping = true;
          });
        });
      case AppLifecycleState.inactive:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_clamping) {
      return widget.child;
    }
    final media = MediaQuery.of(context);
    if (media.viewInsets.bottom <= 0) {
      // The platform corrected itself; stop overriding.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _clamping) {
          setState(() {
            _clamping = false;
          });
        }
      });
      return widget.child;
    }
    return MediaQuery(
      data: media.copyWith(
        viewInsets: media.viewInsets.copyWith(bottom: 0),
      ),
      child: widget.child,
    );
  }
}
