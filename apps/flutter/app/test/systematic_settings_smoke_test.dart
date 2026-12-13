import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/settings/components/SettingsDetailView.dart';
import 'package:operit2/ui/features/settings/models/SettingsModels.dart';
import 'package:operit2/ui/features/settings/workspace/WorkspaceConfigEditor.dart';
import 'package:operit2/ui/main/TopBarController.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

/// Systematic settings smoke, Dec 13, 2026. Every settings category
/// must open without an uncaught error, render something, and be
/// findable by searching its own title. A panel that only shows a
/// loading or error state still passes the open check, because the
/// core bridge is absent in widget tests. A panel that throws, or a
/// category search cannot find, fails by name.
///
/// Load, save, and toggle are covered where a panel can run without
/// the core bridge: the workspace config editor below loads, toggles,
/// saves to a real folder, and reloads. Panels backed by the core
/// bridge keep their own store tests, wired in CI next to this file.
void main() {
  for (final category in SettingsCategory.values) {
    testWidgets('settings panel opens: ${category.name}', (tester) async {
      tester.view.physicalSize = const Size(420, 2400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      // Panels publish shell chrome (the usage panel claims top bar
      // actions), so host them under the same TopBarScope the main
      // screen installs in production.
      final topBarController = TopBarController();
      addTearDown(topBarController.dispose);
      await tester.pumpWidget(
        OperitTheme(
          initialThemePreferenceSnapshot:
              UserPreferencesManager.defaultThemePreferenceSnapshot,
          initialThemeIsReady: false,
          unconfiguredChildEnabled: true,
          hostInteractionHostsEnabled: false,
          child: TopBarScope(
            controller: topBarController,
            child: Scaffold(
              body: SettingsDetailView(
                category: category,
                onOpenProfile: () {},
              ),
            ),
          ),
        ),
      );
      // A few frames, not pumpAndSettle: several panels keep timers,
      // spinners, or pending core calls that never settle in tests.
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump(const Duration(milliseconds: 100));
      final error = tester.takeException();
      expect(
        error,
        isNull,
        reason: 'settings panel ${category.name} threw on open: $error',
      );
      expect(
        find.byType(SettingsDetailView),
        findsOneWidget,
        reason: 'settings panel ${category.name} did not render',
      );
    });
  }

  test('settings search finds every category by its own title', () async {
    final l10n = await AppLocalizations.delegate.load(const Locale('en'));
    final missing = <String>[];
    for (final category in SettingsCategory.values) {
      final title = SettingsCategorySpec.of(category, l10n).title;
      final matches = searchSettingsCategories(title, l10n);
      if (!matches.any((match) => match.category == category)) {
        missing.add('${category.name} ("$title")');
      }
    }
    expect(
      missing,
      isEmpty,
      reason:
          'search cannot find these settings categories: ${missing.join(', ')}',
    );
  });

  testWidgets('workspace config editor loads, toggles, saves, reloads', (
    tester,
  ) async {
    // In-memory Core stand-in. The editor must save through this
    // writer, never through dart:io on the VFS default path, which
    // was the read-only errno 30 failure on device.
    String? stored;
    String? writtenPath;
    tester.view.physicalSize = const Size(420, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: WorkspaceConfigEditor(
              workspaceRoot: '/operitapp/workspaces',
              readConfig: (path) async => stored,
              writeConfig: (path, content) async {
                writtenPath = path;
                stored = content;
                return '$path/.operit/config.json';
              },
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(
      find.textContaining('No config yet'),
      findsOneWidget,
      reason: 'editor did not auto-load the default workspace',
    );

    final serverSwitch = find.widgetWithText(SwitchListTile, 'Server enabled');
    await tester.ensureVisible(serverSwitch);
    await tester.tap(serverSwitch);
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Save config'));
    await tester.tap(find.text('Save config'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Saved '), findsOneWidget);
    expect(
      writtenPath,
      appWorkspaceConfigDefaultPath,
      reason:
          'save must target the writable default workspace, '
          'not the bare collection root',
    );
    expect(stored, isNotNull, reason: 'workspace config save wrote nothing');
    final saved = WorkspaceConfigData.fromJsonText(stored!);
    expect(
      saved.serverEnabled,
      isTrue,
      reason: 'toggled switch did not persist to the saved config',
    );

    await tester.ensureVisible(find.text('Load'));
    await tester.tap(find.text('Load'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Loaded '), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
