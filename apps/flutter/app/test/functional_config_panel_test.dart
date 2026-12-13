import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/settings/components/SettingsCategoryList.dart';
import 'package:operit2/ui/features/settings/models/SettingsModels.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

/// Redundancy gate for Settings: function model assignment and speech
/// providers live only inside Models and AI, so the Settings list has no
/// standalone entry for them and search finds each exactly once, pointing
/// at the canonical Models and AI screen. Stored bindings, Follow chat,
/// Follow all, Test, and Reset stay on that canonical screen.
void main() {
  testWidgets('settings list has one Models and AI entry, no duplicates', (
    tester,
  ) async {
    await _pumpList(tester);
    await tester.pumpAndSettle();

    expect(find.text('Models & AI'), findsOneWidget);
    expect(find.text('Function model assignment'), findsNothing);
    expect(find.text('Speech & recognition'), findsNothing);
    // Distinct names for distinct screens, not two permission entries or
    // two browser entries.
    expect(find.text('Tools and authorization'), findsOneWidget);
    expect(find.text('Tool permissions'), findsOneWidget);
    expect(find.text('Workspace and terminal'), findsOneWidget);
    expect(find.text('Browser'), findsOneWidget);
  });

  testWidgets('search finds function model assignment once, in Models', (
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
      'Function model assignment',
    );
    await tester.pumpAndSettle();

    // The search field itself holds the query as EditableText, so
    // scope to the result row: exactly one result, in Models.
    final result = find.descendant(
      of: find.byType(ListTile),
      matching: find.text('Function model assignment'),
    );
    expect(result, findsOneWidget);
    expect(find.text('Models & AI'), findsOneWidget);
    await tester.tap(result);
    expect(selected, SettingsCategory.model);
  });

  test('category list and search index contain no duplicates', () async {
    final l10n = await AppLocalizations.delegate.load(const Locale('en'));
    final listed = <SettingsCategory>[
      for (final (_, categories) in settingsListGroups(l10n)) ...categories,
    ];
    expect(listed.toSet().length, listed.length);
    final titles = <String>[
      for (final category in listed)
        SettingsCategorySpec.of(category, l10n).title.toLowerCase(),
    ];
    expect(titles.toSet().length, titles.length);
    final controls = <String>[
      for (final entry in settingsControlIndex.entries)
        for (final control in entry.value) control.toLowerCase(),
    ];
    expect(controls.toSet().length, controls.length);
    for (final query in <String>[
      'Function model assignment',
      'Speech and recognition',
      'Annual report',
    ]) {
      final matches = searchSettingsCategories(query, l10n);
      expect(matches.length, 1, reason: '$query must match exactly once');
    }
    expect(
      searchSettingsCategories(
        'Function model assignment',
        l10n,
      ).single.category,
      SettingsCategory.model,
    );
  });
}

Future<void> _pumpList(
  WidgetTester tester, {
  ValueChanged<SettingsCategory>? onCategorySelected,
}) async {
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
