import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/main/components/StaleImeInsetGuard.dart';

const _bodyKey = Key('stale-inset-body');

/// Regression tests for Flutter issue #191156 (stale IME inset
/// re-dispatched after resume): switching apps with the keyboard open can
/// leave MediaQuery.viewInsets.bottom stuck at the keyboard height after
/// resume, with no keyboard on screen. The guard must lay the body out
/// full height anyway, and stop clamping once a text field gains focus
/// for a real IME show.
void main() {
  Future<void> pumpGuard(WidgetTester tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: StaleImeInsetGuard(
          child: Scaffold(
            body: Column(
              children: [
                Expanded(
                  child: Container(key: _bodyKey),
                ),
                const TextField(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  testWidgets('resume with a stale IME inset paints the body full height',
      (tester) async {
    // Keyboard up: the platform reports a 300px bottom inset.
    tester.view.physicalSize = const Size(800, 600);
    tester.view.devicePixelRatio = 1.0;
    tester.view.viewInsets = const FakeViewPadding(bottom: 300);
    addTearDown(tester.view.reset);

    await pumpGuard(tester);
    final inputHeight = tester.getSize(find.byType(TextField)).height;
    final withKeyboard = tester.getSize(find.byKey(_bodyKey)).height;
    // With a real keyboard the body is short by the inset.
    expect(withKeyboard, 600 - 300 - inputHeight);

    // Background the app with the keyboard open, then return. The
    // platform leaves the stale inset in place, no keyboard on screen.
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    await tester.pump();

    // The guard clamps the stale inset, so the body paints full height.
    expect(
      tester.getSize(find.byKey(_bodyKey)).height,
      600 - inputHeight,
    );
  });

  testWidgets('tapping the input after a stale resume unclamps the inset',
      (tester) async {
    tester.view.physicalSize = const Size(800, 600);
    tester.view.devicePixelRatio = 1.0;
    tester.view.viewInsets = const FakeViewPadding(bottom: 300);
    addTearDown(tester.view.reset);

    await pumpGuard(tester);
    final inputHeight = tester.getSize(find.byType(TextField)).height;
    final withKeyboard = tester.getSize(find.byKey(_bodyKey)).height;

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    await tester.pump();
    expect(
      tester.getSize(find.byKey(_bodyKey)).height,
      600 - inputHeight,
    );

    // The user taps the input: a real IME show is coming, so the guard
    // must stop clamping and let the keyboard resize the layout again.
    await tester.tap(find.byType(TextField));
    await tester.pump();
    expect(
      tester.getSize(find.byKey(_bodyKey)).height,
      withKeyboard,
    );
  });

  testWidgets('a resume with no leftover inset does not clamp',
      (tester) async {
    tester.view.physicalSize = const Size(800, 600);
    tester.view.devicePixelRatio = 1.0;
    tester.view.viewInsets = const FakeViewPadding(bottom: 0);
    addTearDown(tester.view.reset);

    await pumpGuard(tester);
    final inputHeight = tester.getSize(find.byType(TextField)).height;

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pump();
    await tester.pump();

    expect(
      tester.getSize(find.byKey(_bodyKey)).height,
      600 - inputHeight,
    );
  });
}
