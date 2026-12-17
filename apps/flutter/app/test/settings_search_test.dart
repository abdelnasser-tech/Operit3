import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/ui/features/settings/components/SettingsCategoryList.dart';
import 'package:operit2/ui/features/settings/models/SettingsModels.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

/// Verifies the Settings search field filters entries and opens them.
void main() {
  testWidgets('typing token finds Token Usage Report once', (tester) async {
    SettingsCategory? selected;
    await _pumpList(
      tester,
      onCategorySelected: (category) => selected = category,
    );
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'token',
    );
    await tester.pumpAndSettle();

    // The category tile appears exactly once; control rows under it
    // do not repeat its title. Controls in other categories that
    // genuinely contain the word still match, with their category
    // named once as the subtitle.
    expect(find.text('Token Usage Report'), findsOneWidget);
    expect(find.text('Models & AI'), findsNothing);
    expect(find.text('Show message token speed'), findsOneWidget);
    expect(find.text('Appearance & Interaction'), findsOneWidget);
    expect(find.text('Generate new token'), findsOneWidget);
    expect(
      find.byKey(const ValueKey<String>('settings-search-no-results')),
      findsNothing,
    );

    await tester.tap(find.text('Token Usage Report'));
    expect(selected, SettingsCategory.usage);
  });

  testWidgets('typing Background Triggers finds its own settings', (
    tester,
  ) async {
    SettingsCategory? selected;
    await _pumpList(
      tester,
      onCategorySelected: (category) => selected = category,
    );
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'Background Triggers',
    );
    await tester.pumpAndSettle();
    expect(find.text('Background Triggers'), findsNWidgets(2));
    expect(find.text('No matching settings'), findsNothing);
    await tester.tap(find.text('Background Triggers').last);
    expect(selected, SettingsCategory.backgroundTriggers);
  });

  testWidgets('typing Self-Improvement finds its own settings', (
    tester,
  ) async {
    SettingsCategory? selected;
    await _pumpList(
      tester,
      onCategorySelected: (category) => selected = category,
    );
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'Self-Improvement',
    );
    await tester.pumpAndSettle();
    expect(find.text('Self-Improvement'), findsNWidgets(2));
    expect(find.text('No matching settings'), findsNothing);
    await tester.tap(find.text('Self-Improvement').last);
    expect(selected, SettingsCategory.selfImprovement);
  });

  testWidgets('typing AGENTS.md finds Coding Suite project instructions', (
    tester,
  ) async {
    SettingsCategory? selected;
    await _pumpList(
      tester,
      onCategorySelected: (category) => selected = category,
    );
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'AGENTS.md',
    );
    await tester.pumpAndSettle();
    expect(find.text('Coding Suite'), findsOneWidget);
    expect(find.text('AGENTS.md'), findsOneWidget);
    expect(find.text('No matching settings'), findsNothing);
    await tester.tap(find.text('AGENTS.md'));
    expect(selected, SettingsCategory.codingSuite);
  });

  testWidgets('typing Chat Sync finds chat sync and private workspace', (
    tester,
  ) async {
    SettingsCategory? selected;
    await _pumpList(
      tester,
      onCategorySelected: (category) => selected = category,
    );
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'Delete private workspace with chat',
    );
    await tester.pumpAndSettle();
    expect(find.text('Chat Sync'), findsOneWidget);
    expect(find.text('No matching settings'), findsNothing);
    await tester.tap(find.text('Chat Sync'));
    expect(selected, SettingsCategory.chatSync);
  });

  testWidgets('typing Goal judge finds Goal Mode judging and budgets', (
    tester,
  ) async {
    SettingsCategory? selected;
    await _pumpList(
      tester,
      onCategorySelected: (category) => selected = category,
    );
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'Goal judge',
    );
    await tester.pumpAndSettle();
    expect(find.text('Goal Mode'), findsOneWidget);
    expect(find.text('No matching settings'), findsNothing);
    await tester.tap(find.text('Goal Mode'));
    expect(selected, SettingsCategory.goalMode);
  });

  testWidgets('typing theme finds Appearance and Interaction', (tester) async {
    await _pumpList(tester);
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'THEME',
    );
    await tester.pumpAndSettle();

    expect(find.text('Appearance & Interaction'), findsOneWidget);
    expect(find.text('Token Usage Report'), findsNothing);
  });

  testWidgets('typing a nonsense string shows no matching settings', (
    tester,
  ) async {
    await _pumpList(tester);
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'zzzzqqq',
    );
    await tester.pumpAndSettle();

    expect(find.text('Token Usage Report'), findsNothing);
    expect(find.text('Models & AI'), findsNothing);
    expect(find.text('No matching settings'), findsOneWidget);
    expect(
      find.byKey(const ValueKey<String>('settings-search-no-results')),
      findsOneWidget,
    );
  });

  testWidgets('clearing the search restores the full grouped list', (
    tester,
  ) async {
    await _pumpList(tester);
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'token',
    );
    await tester.pumpAndSettle();
    expect(find.text('Models & AI'), findsNothing);

    await tester.tap(
      find.byKey(const ValueKey<String>('settings-search-clear')),
    );
    await tester.pumpAndSettle();

    expect(find.text('Token Usage Report'), findsOneWidget);
    expect(find.text('Models & AI'), findsOneWidget);
    expect(find.text('Appearance & Interaction'), findsOneWidget);
    expect(find.text('Device Space'), findsOneWidget);
    expect(find.text('AI & Creation'), findsOneWidget);
    expect(find.text('No matching settings'), findsNothing);
  });

  testWidgets('search also matches subtitles', (tester) async {
    await _pumpList(tester);
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'backup, restore',
    );
    await tester.pumpAndSettle();

    expect(find.text('Data & Backup'), findsOneWidget);
    expect(find.text('Models & AI'), findsNothing);
  });
}

Future<void> _pumpList(
  WidgetTester tester, {
  ValueChanged<SettingsCategory>? onCategorySelected,
}) async {
  // Tall enough for the full grouped list, including the Browser,
  // Notifications, Accessibility, Floating, Scheduler, Device,
  // Prompt, and Chat history categories.
  tester.view.physicalSize = const Size(390, 2600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    OperitTheme(
      initialThemePreferenceSnapshot:
          UserPreferencesManager.defaultThemePreferenceSnapshot,
      initialThemeIsReady: false,
      unconfiguredChildEnabled: true,
      hostInteractionHostsEnabled: false,
      child: Scaffold(
        body: SettingsCategoryList(
          selectedCategory: null,
          onCategorySelected: onCategorySelected ?? (_) {},
        ),
      ),
    ),
  );
}
