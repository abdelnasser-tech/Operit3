import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/ui/features/settings/components/SettingsCategoryList.dart';
import 'package:operit2/ui/features/settings/extra/ExtraSettingsStore.dart';
import 'package:operit2/ui/features/settings/extra/GitHubAccountSettingsPanel.dart';
import 'package:operit2/ui/features/settings/extra/TagMarketSettingsPanel.dart';
import 'package:operit2/ui/features/settings/models/SettingsModels.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

/// Verifies the new Operit 1 settings screens render, add, search, and
/// persist, using an in-memory store so no Core bridge is needed.
/// Custom Emoji was removed at the user's request, so searching for it
/// must find nothing. Persona Card was removed the same way, so
/// searching for it must find nothing too.
void main() {
  testWidgets('tag market adds a tag and searches it', (tester) async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await _pumpPanel(tester, TagMarketSettingsPanel(store: store));
    await tester.pumpAndSettle();

    expect(find.text('No tags in your library yet. Add one from the Tag Market below, or create your own.'), findsOneWidget);
    // The market itself is never empty: Operit 1's 13 presets are here.
    expect(find.text('Gentle Tone'), findsOneWidget);
    expect(find.text('Tone Style'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('tag-market-add')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.byType(TextField),
      ).first,
      'coding',
    );
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(find.text('coding'), findsOneWidget);
    expect((await store.loadTags()).first.name, 'coding');

    await tester.enterText(
      find.byKey(const ValueKey('tag-market-search-field')),
      'zzz',
    );
    await tester.pumpAndSettle();
    expect(find.text('No matching tags'), findsOneWidget);
    expect(find.text('coding'), findsNothing);
  });

  testWidgets('tag market installs a preset and marks it Added',
      (tester) async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await _pumpPanel(tester, TagMarketSettingsPanel(store: store));
    await tester.pumpAndSettle();

    await tester.ensureVisible(
      find.byKey(const ValueKey('tag-market-preset-add-gentle-tone')),
    );
    await tester.pumpAndSettle();
    await tester.tap(
      find.byKey(const ValueKey('tag-market-preset-add-gentle-tone')),
    );
    await tester.pumpAndSettle();
    // Operit 1's Add dialog defaults the name to the preset name.
    await tester.tap(find.byKey(const ValueKey('tag-market-preset-confirm')));
    await tester.pumpAndSettle();

    final tags = await store.loadTags();
    expect(tags, hasLength(1));
    expect(tags.first.name, 'Gentle Tone');
    expect(tags.first.isPreset, isTrue);
    expect(tags.first.promptContent, contains('gentle'));
    expect(tags.first.category, 'Tone Style');
    expect(find.text('Added'), findsOneWidget);
  });

  testWidgets('tag market search filters the presets too', (tester) async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await _pumpPanel(tester, TagMarketSettingsPanel(store: store));
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey('tag-market-search-field')),
      'guardian',
    );
    await tester.pumpAndSettle();
    expect(find.text('Guardian'), findsWidgets);
    expect(find.text('Gentle Tone'), findsNothing);
  });

  testWidgets('tag edit attaches a prompt and a card and shows the count',
      (tester) async {
    // Character cards are attached by name, as chips, so this does not
    // depend on the Persona Card screen, which was removed Dec 10, 2026.
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await _pumpPanel(tester, TagMarketSettingsPanel(store: store));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const ValueKey('tag-market-add')));
    await tester.pumpAndSettle();
    final fields = find.descendant(
      of: find.byType(AlertDialog),
      matching: find.byType(TextField),
    );
    await tester.enterText(fields.first, 'coding');
    // The prompt and card fields are the last two text fields in the
    // dialog, in that order.
    await tester.enterText(fields.at(fields.evaluate().length - 2), 'code review');
    await tester.ensureVisible(
      find.byKey(const ValueKey('tag-market-add-prompt')),
    );
    await tester.pumpAndSettle();
    await tester.tap(
      find.byKey(const ValueKey('tag-market-add-prompt')),
    );
    await tester.pumpAndSettle();
    await tester.enterText(fields.last, 'Guardian Knight');
    await tester.ensureVisible(
      find.byKey(const ValueKey('tag-market-add-card')),
    );
    await tester.pumpAndSettle();
    await tester.tap(
      find.byKey(const ValueKey('tag-market-add-card')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    final tags = await store.loadTags();
    expect(tags.first.promptIds, <String>['code review']);
    expect(tags.first.characterCardIds, <String>['Guardian Knight']);
    expect(find.text('1 prompt · 1 character card'), findsOneWidget);
  });

  testWidgets('tag market rejects a duplicate name', (tester) async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await store.addTag(PromptTagItem.create(name: 'coding'));
    await _pumpPanel(tester, TagMarketSettingsPanel(store: store));
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const ValueKey('tag-market-add')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.byType(TextField),
      ).first,
      'CODING',
    );
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(find.textContaining('already exists'), findsOneWidget);
    expect(await store.loadTags(), hasLength(1));
  });

  testWidgets('tag market toggle disables a tag', (tester) async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await store.addTag(PromptTagItem.create(name: 'coding'));
    await _pumpPanel(tester, TagMarketSettingsPanel(store: store));
    await tester.pumpAndSettle();

    await tester.tap(find.byType(Switch).first);
    await tester.pumpAndSettle();
    expect((await store.loadTags()).first.enabled, isFalse);
  });

  testWidgets('github panel shows a signed-in account and signs out',
      (tester) async {
    final account = _FakeGitHubAccountView(
      loggedIn: true,
      login: 'octocat',
      displayName: 'The Octocat',
    );
    await _pumpPanel(
      tester,
      GitHubAccountSettingsPanel(account: account),
    );
    await tester.pumpAndSettle();

    expect(find.text('The Octocat · @octocat'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('github-account-sign-out')));
    await tester.pumpAndSettle();
    expect(account.loggedOut, isTrue);
  });

  testWidgets('github panel shows not signed in and calls sign in',
      (tester) async {
    var signInCalled = false;
    await _pumpPanel(
      tester,
      GitHubAccountSettingsPanel(
        account: _FakeGitHubAccountView(loggedIn: false),
        onSignIn: () async {
          signInCalled = true;
        },
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Not signed in'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('github-account-sign-in')));
    await tester.pumpAndSettle();
    expect(signInCalled, isTrue);
  });

  test('github account label falls back to the login alone', () {
    expect(formatGitHubAccountLabel('octocat', 'The Octocat'),
        'The Octocat · @octocat');
    expect(formatGitHubAccountLabel('octocat', null), '@octocat');
    expect(formatGitHubAccountLabel('octocat', '  '), '@octocat');
  });

  testWidgets('settings search finds the new screens', (tester) async {
    tester.view.physicalSize = const Size(390, 900);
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
        child: const Scaffold(
          body: SettingsCategoryList(
            selectedCategory: null,
            onCategorySelected: _noopCategory,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'tag',
    );
    await tester.pumpAndSettle();
    expect(find.text('Tag Market'), findsOneWidget);
    expect(find.text('Models & AI'), findsNothing);

    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'persona',
    );
    await tester.pumpAndSettle();
    expect(find.text('Persona Card'), findsNothing);

    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'github',
    );
    await tester.pumpAndSettle();
    expect(find.text('GitHub Account'), findsOneWidget);

    await tester.enterText(
      find.byKey(const ValueKey<String>('settings-search-field')),
      'emoji',
    );
    await tester.pumpAndSettle();
    expect(find.text('Custom Emoji'), findsNothing);
  });
}

void _noopCategory(SettingsCategory category) {}

Future<void> _pumpPanel(WidgetTester tester, Widget panel) async {
  await tester.pumpWidget(
    OperitTheme(
      initialThemePreferenceSnapshot:
          UserPreferencesManager.defaultThemePreferenceSnapshot,
      initialThemeIsReady: false,
      unconfiguredChildEnabled: true,
      hostInteractionHostsEnabled: false,
      child: MaterialApp(home: Scaffold(body: panel)),
    ),
  );
}

class _InMemoryExtraSettingsStorage implements ExtraSettingsStorage {
  final Map<String, Map<String, Object?>> _files =
      <String, Map<String, Object?>>{};

  @override
  Future<Object?> read(String fileName, String key) async {
    return _files[fileName]?[key];
  }

  @override
  Future<void> write(String fileName, String key, Object? value) async {
    _files.putIfAbsent(fileName, () => <String, Object?>{})[key] = value;
  }
}

class _FakeGitHubAccountView implements GitHubAccountView {
  _FakeGitHubAccountView({
    required this.loggedIn,
    this.login,
    this.displayName,
  });

  @override
  bool loggedIn;

  @override
  final String? login;

  @override
  final String? displayName;

  @override
  String? get avatarUrl => null;

  @override
  bool get loaded => true;

  @override
  Object? get error => null;

  bool loggedOut = false;

  @override
  Future<void> refresh() async {}

  @override
  Future<void> logout() async {
    loggedOut = true;
    loggedIn = false;
  }
}
