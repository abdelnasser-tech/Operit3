import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/main/layout/NavigationLayoutMetrics.dart';
import 'package:operit_ui/operit_ui.dart';

/// Landscape and wide-screen layout regression tests.
///
/// Phone landscape (915 by 412) must not reuse tablet chrome sizes, and
/// portrait (412 by 915) must keep its previous geometry exactly.
void main() {
  group('navigation metrics', () {
    test('compact landscape detection', () {
      expect(isCompactLandscapeSize(const Size(915, 412)), isTrue);
      expect(isCompactLandscapeSize(const Size(412, 915)), isFalse);
      expect(isCompactLandscapeSize(const Size(1280, 800)), isFalse);
      expect(isCompactLandscapeSize(const Size(599, 360)), isFalse);
    });

    test('sidebar defaults narrower in compact landscape', () {
      // 915 wide minus the 52 rail leaves 863 for panel plus content.
      expect(
        resolveNavigationSidebarWidth(
          availableWidth: 863,
          height: 412,
          storedWidth: navigationSidebarDefaultWidth,
          userResized: false,
        ),
        navigationCompactSidebarWidth,
      );
      expect(
        resolveNavigationSidebarWidth(
          availableWidth: 1224,
          height: 800,
          storedWidth: navigationSidebarDefaultWidth,
          userResized: false,
        ),
        navigationSidebarDefaultWidth,
      );
    });

    test('user dragged width wins but stays capped', () {
      expect(
        resolveNavigationSidebarWidth(
          availableWidth: 863,
          height: 412,
          storedWidth: 400,
          userResized: true,
        ),
        navigationCompactSidebarMaxWidth,
      );
      expect(
        resolveNavigationSidebarWidth(
          availableWidth: 1224,
          height: 800,
          storedWidth: 400,
          userResized: true,
        ),
        400,
      );
    });

    test('chat pane keeps its minimum content width', () {
      final width = resolveNavigationSidebarWidth(
        availableWidth: 600,
        height: 412,
        storedWidth: 400,
        userResized: true,
      );
      expect(width, lessThanOrEqualTo(600 - navigationMinContentWidth));
    });

    test('phone drawer width capped, portrait unchanged', () {
      expect(resolvePhoneDrawerWidth(412), 412 * 0.75);
      expect(resolvePhoneDrawerWidth(599), 340);
    });

    test('toolbar height compact only in short windows', () {
      expect(
        ThemeTopBarChrome.resolveToolbarHeight(const Size(915, 412)),
        ThemeTopBarChrome.compactToolbarHeight,
      );
      expect(
        ThemeTopBarChrome.resolveToolbarHeight(const Size(412, 915)),
        ThemeTopBarChrome.toolbarHeight,
      );
      expect(
        ThemeTopBarChrome.resolveToolbarHeight(const Size(1280, 800)),
        ThemeTopBarChrome.toolbarHeight,
      );
    });
  });

  group('wide layout text wrapping', () {
    Future<void> pumpAt(WidgetTester tester, Size size, Widget child) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MaterialApp(home: Scaffold(body: child)),
      );
    }

    ThemeConversationRow row() {
      return ThemeConversationRow(
        title: 'Study Guard Accountability Takeover',
        selected: false,
        active: false,
        appearance: const ThemeDrawerPalette(
          containerColor: Colors.black,
          titleColor: Colors.white,
          statusAvailableColor: Colors.red,
          itemColor: Colors.white70,
          buttonContainerColor: Colors.black,
          selectedContainerColor: Colors.red,
          selectedContentColor: Colors.white,
          dividerColor: Colors.white24,
          transparentSurfaceEnabled: false,
        ),
        leading: const SizedBox(width: 16, height: 16),
        onTap: () {},
        onLongPress: () {},
        showActions: false,
        action: const SizedBox(width: 16, height: 16),
        nested: false,
      );
    }

    testWidgets('conversation title wraps to two lines in landscape', (
      tester,
    ) async {
      await pumpAt(
        tester,
        const Size(915, 412),
        Align(
          alignment: Alignment.topLeft,
          child: SizedBox(width: 240, child: row()),
        ),
      );
      final text = tester.widget<Text>(
        find.text('Study Guard Accountability Takeover'),
      );
      expect(text.maxLines, 2);
      expect(tester.getSize(find.byType(ThemeConversationRow)).height, 50);
    });

    testWidgets('conversation title stays one line in portrait', (
      tester,
    ) async {
      await pumpAt(
        tester,
        const Size(412, 915),
        Align(
          alignment: Alignment.topLeft,
          child: SizedBox(width: 300, child: row()),
        ),
      );
      final text = tester.widget<Text>(
        find.text('Study Guard Accountability Takeover'),
      );
      expect(text.maxLines, 1);
      expect(tester.getSize(find.byType(ThemeConversationRow)).height, 34);
    });

    testWidgets('top bar title wraps in landscape, truncates in portrait', (
      tester,
    ) async {
      await pumpAt(
        tester,
        const Size(915, 412),
        const ThemeTopBarTitle(
          primaryText: 'Study Guard Accountability Takeover',
          contentColor: Colors.white,
        ),
      );
      expect(
        tester
            .widget<Text>(find.text('Study Guard Accountability Takeover'))
            .maxLines,
        2,
      );

      await pumpAt(
        tester,
        const Size(412, 915),
        const ThemeTopBarTitle(
          primaryText: 'Study Guard Accountability Takeover',
          contentColor: Colors.white,
        ),
      );
      expect(
        tester
            .widget<Text>(find.text('Study Guard Accountability Takeover'))
            .maxLines,
        1,
      );
    });
  });
}
