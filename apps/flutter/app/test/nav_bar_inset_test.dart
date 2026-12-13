import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/common/layout/SystemBottomInset.dart';
import 'package:operit2/ui/features/settings/model/ModelParameters.dart';
import 'package:operit2/ui/main/components/StaleImeInsetGuard.dart';

/// Regression tests for bottom navigation bar clipping.
///
/// Edge-to-edge mode means every bottom-anchored surface must reserve
/// the system inset itself: gesture navigation reports a small bottom
/// padding, three-button navigation a taller one, and the keyboard
/// replaces both with its own inset. The Model parameters sheet shipped
/// without that reservation, so its bottom row sat under the
/// navigation bar. These tests pin the shared padding math, the sheet
/// pattern, the app-switch stale keyboard recovery at navigator level,
/// and a source audit so a new bottom sheet cannot reintroduce it.
void main() {
  void setView(
    WidgetTester tester, {
    double navBar = 48,
    double keyboard = 0,
  }) {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(400, 800);
    // The platform folds the navigation bar into the keyboard window:
    // padding bottom is what remains of the nav bar above the keyboard.
    final remainingNav = navBar > keyboard ? navBar - keyboard : 0.0;
    tester.view.padding = FakeViewPadding(top: 24, bottom: remainingNav);
    tester.view.viewPadding = FakeViewPadding(top: 24, bottom: navBar);
    tester.view.viewInsets = FakeViewPadding(bottom: keyboard);
    addTearDown(tester.view.reset);
  }

  group('NavBarSafePadding', () {
    for (final (name, navBar, keyboard, expected) in <(String, double, double, double)>[
      ('gesture navigation, keyboard closed', 24, 0, 24),
      ('three-button navigation, keyboard closed', 48, 0, 48),
      ('keyboard open replaces the nav bar', 48, 300, 300),
      ('keyboard animating past the nav bar', 48, 100, 100),
      ('no system bars, fullscreen', 0, 0, 0),
    ]) {
      testWidgets(name, (tester) async {
        setView(tester, navBar: navBar, keyboard: keyboard);
        await tester.pumpWidget(
          const MaterialApp(
            home: Scaffold(
              body: Align(
                alignment: Alignment.bottomCenter,
                child: NavBarSafePadding(
                  child: SizedBox(
                    key: ValueKey<String>('probe'),
                    width: 100,
                    height: 40,
                  ),
                ),
              ),
            ),
          ),
        );
        // Exactly the larger inset, never the sum of both.
        expect(
          tester.getRect(find.byKey(const ValueKey<String>('probe'))).bottom,
          closeTo(800 - expected, 0.1),
        );
      });
    }
  });

  group('modal bottom sheet pattern', () {
    Future<void> pumpSheet(WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: const <Locale>[Locale('en')],
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => showModalBottomSheet<void>(
                  useSafeArea: true,
                  context: context,
                  isScrollControlled: true,
                  builder: (sheetContext) => DraggableScrollableSheet(
                    expand: false,
                    initialChildSize: 0.85,
                    maxChildSize: 0.95,
                    builder: (context, scrollController) =>
                        NavBarSafePadding(
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: <Widget>[
                                Expanded(
                                  child: SingleChildScrollView(
                                    controller: scrollController,
                                    child: ModelParametersEditor(
                                      parameters:
                                          ModelParameterData.mergeWithDefaults(
                                            const [],
                                          ),
                                      onChanged: (_) {},
                                      onReset: () {},
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 12),
                                Row(
                                  children: <Widget>[
                                    TextButton(
                                      onPressed: () {},
                                      child: const Text('Use defaults'),
                                    ),
                                    const Spacer(),
                                    FilledButton(
                                      key: const ValueKey<String>(
                                        'sheet-save',
                                      ),
                                      onPressed: () {},
                                      child: const Text('Save'),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                  ),
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
    }

    testWidgets('bottom row clears three-button navigation', (tester) async {
      setView(tester, navBar: 48);
      await pumpSheet(tester);
      final save = tester.getRect(
        find.byKey(const ValueKey<String>('sheet-save')),
      );
      expect(save.bottom, lessThanOrEqualTo(800 - 48 + 0.1));
      // And it is not floating a second nav bar above the edge either.
      expect(save.bottom, greaterThan(800 - 48 - 32));
      expect(tester.takeException(), isNull);
    });

    testWidgets('bottom row clears gesture navigation', (tester) async {
      setView(tester, navBar: 24);
      await pumpSheet(tester);
      final save = tester.getRect(
        find.byKey(const ValueKey<String>('sheet-save')),
      );
      expect(save.bottom, lessThanOrEqualTo(800 - 24 + 0.1));
      expect(save.bottom, greaterThan(800 - 24 - 32));
    });

    testWidgets('bottom row clears the keyboard when it opens', (
      tester,
    ) async {
      setView(tester, navBar: 48);
      await pumpSheet(tester);
      tester.view.padding = const FakeViewPadding(top: 24);
      tester.view.viewInsets = const FakeViewPadding(bottom: 300);
      await tester.pumpAndSettle();
      final save = tester.getRect(
        find.byKey(const ValueKey<String>('sheet-save')),
      );
      expect(save.bottom, lessThanOrEqualTo(800 - 300 + 0.1));
      expect(save.bottom, greaterThan(800 - 300 - 32));
    });

    testWidgets('reset button is reachable above the nav bar', (tester) async {
      setView(tester, navBar: 48);
      await pumpSheet(tester);
      final context = tester.element(find.byType(ModelParametersEditor));
      final resetLabel = AppLocalizations.of(
        context,
      )!.settingsModelParametersReset;
      await tester.scrollUntilVisible(
        find.text(resetLabel),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
      final reset = tester.getRect(find.text(resetLabel));
      expect(reset.bottom, lessThanOrEqualTo(800 - 48 + 0.1));
    });
  });

  testWidgets(
    'stale keyboard inset after app switch does not bury a sheet',
    (tester) async {
      // Keyboard up, then the app is backgrounded and resumed with the
      // stale inset still reported and no keyboard on screen.
      setView(tester, navBar: 48, keyboard: 300);
      await tester.pumpWidget(
        MaterialApp(
          builder: (context, child) =>
              StaleImeInsetGuard(child: child ?? const SizedBox.shrink()),
          home: Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => showModalBottomSheet<void>(
                  useSafeArea: true,
                  context: context,
                  builder: (sheetContext) => const SafeArea(
                    child: Padding(
                      padding: EdgeInsets.all(16),
                      child: TextField(
                        key: ValueKey<String>('sheet-field'),
                        autofocus: true,
                      ),
                    ),
                  ),
                ),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.hidden);
      tester.binding.handleAppLifecycleStateChanged(
        AppLifecycleState.inactive,
      );
      tester.binding.handleAppLifecycleStateChanged(
        AppLifecycleState.resumed,
      );
      await tester.pump();
      await tester.pump();
      // The guard clamped the stale 300 keyboard inset and restored the
      // 48 navigation bar padding, so the sheet sits at the nav bar,
      // not 300 above the bottom and not under the nav bar.
      final field = tester.getRect(
        find.byKey(const ValueKey<String>('sheet-field')),
      );
      expect(field.bottom, lessThanOrEqualTo(800 - 48 + 0.1));
      expect(field.bottom, greaterThan(800 - 48 - 64));
    },
  );

  group('source audit', () {
    List<File> dartFiles() {
      final lib = Directory('lib');
      return lib
          .listSync(recursive: true)
          .whereType<File>()
          .where((file) => file.path.endsWith('.dart'))
          .where((file) => !file.path.contains('l10n'))
          .toList();
    }

    test('every modal bottom sheet opts into the safe area', () {
      final offenders = <String>[];
      for (final file in dartFiles()) {
        final source = file.readAsStringSync();
        for (final match in 'showModalBottomSheet'.allMatches(source)) {
          final header = source.substring(
            match.start,
            (match.start + 400).clamp(0, source.length),
          );
          final beforeBuilder = header.split('builder:').first;
          if (!beforeBuilder.contains('useSafeArea: true')) {
            offenders.add(file.path);
          }
        }
      }
      expect(
        offenders,
        isEmpty,
        reason:
            'showModalBottomSheet defaults to useSafeArea: false, which '
            'runs the sheet under the navigation bar. Add '
            'useSafeArea: true: $offenders',
      );
    });

    test('dialogs that opt out of the safe area carry their own', () {
      final offenders = <String>[];
      for (final file in dartFiles()) {
        final source = file.readAsStringSync();
        if (!source.contains('useSafeArea: false')) continue;
        if (source.contains('SafeArea(')) continue;
        // A fullscreen preview that carries its own SafeArea controls
        // satisfies the rule transitively: the image stays edge to
        // edge while its bars avoid the system insets. Verify the
        // preview really has them instead of trusting the name.
        if (source.contains('MarkdownImagePreview(') &&
            File(
              'lib/ui/common/markdown/MarkdownImagePreview.dart',
            ).readAsStringSync().contains('SafeArea(')) {
          continue;
        }
        offenders.add(file.path);
      }
      expect(offenders, isEmpty, reason: '$offenders');
    });

    test('stale keyboard guard wraps the navigator and floating window', () {
      final theme = File('lib/ui/theme/OperitTheme.dart').readAsStringSync();
      expect(theme, contains('StaleImeInsetGuard('));
      final floating = File(
        'lib/ui/window/FloatingWindowApp.dart',
      ).readAsStringSync();
      expect(floating, contains('StaleImeInsetGuard('));
      expect(floating, contains('bottom: fullscreen'));
    });
  });
}
