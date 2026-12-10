import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/packages/screens/ToolPkgComposeDslWebView.dart';
import 'package:operit2/ui/features/packages/screens/ToolPkgUiLauncherScreen.dart';

/// The World Book Manager entry toggle rendered as a solid red pill with no
/// visible thumb (user report Dec 9, 2026): the entry Switch used
/// checkedThumbColor primary and checkedTrackColor primaryContainer, which
/// both collapse to pure red (#FF0000) in the AMOLED Red theme. The fix
/// uses onPrimary (white) for the thumb and primary (red) for the track.
/// These tests pump the Compose DSL Switch node with the fixed colors and
/// assert the rendered Switch actually shows a white thumb on a red track
/// when on, and the unchecked thumb/track when off.
void main() {
  const fixedProps = <String, Object?>{
    'checkedThumbColor': '#FFFFFFFF',
    'checkedTrackColor': '#FFFF0000',
    'uncheckedThumbColor': '#FFA80000',
    'uncheckedTrackColor': '#FF000000',
    'onCheckedChange': 'toggle',
  };

  Future<void> pumpSwitch(WidgetTester tester, {required bool checked}) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: buildComposeDslLayoutForTest(
            node: {
              'type': 'Switch',
              'props': {...fixedProps, 'checked': checked},
            },
            hostContext: ComposeDslWebViewHostContext(
              packageName: 'test.package',
              routeInstanceId: 'wb-toggle-test',
              executionContextKey: 'wb-toggle-test',
              dispatchAction: (id, [Object? payload]) async => null,
              runtimeOptionsProvider: () => {},
            ),
            onTextInput: (id, text) async => null,
            splitMarkdownContent: (_) async => [],
          ),
        ),
      ),
    );
    await tester.pump();
  }

  testWidgets('world book entry toggle on: white thumb on a red track',
      (tester) async {
    await pumpSwitch(tester, checked: true);
    final toggle = tester.widget<Switch>(find.byType(Switch));
    expect(toggle.value, isTrue);
    final thumb = toggle.thumbColor?.resolve({WidgetState.selected});
    final track = toggle.trackColor?.resolve({WidgetState.selected});
    expect(thumb, const Color(0xFFFFFFFF));
    expect(track, const Color(0xFFFF0000));
    expect(thumb, isNot(track),
        reason: 'the thumb must stay visible against the track');
  });

  testWidgets('world book entry toggle off: unchecked thumb on the left',
      (tester) async {
    await pumpSwitch(tester, checked: false);
    final toggle = tester.widget<Switch>(find.byType(Switch));
    expect(toggle.value, isFalse);
    final thumb = toggle.thumbColor?.resolve(<WidgetState>{});
    final track = toggle.trackColor?.resolve(<WidgetState>{});
    expect(thumb, const Color(0xFFA80000));
    expect(track, const Color(0xFF000000));
    expect(thumb, isNot(track),
        reason: 'the thumb must stay visible against the track');
  });
}
