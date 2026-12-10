import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/ui/features/settings/components/SettingsCategoryList.dart';
import 'package:operit2/ui/features/settings/extra/CustomEmojiSettingsPanel.dart';
import 'package:operit2/ui/features/settings/extra/ExtraSettingsStore.dart';
import 'package:operit2/ui/features/settings/extra/GitHubAccountSettingsPanel.dart';
import 'package:operit2/ui/features/settings/extra/PersonaCardSettingsPanel.dart';
import 'package:operit2/ui/features/settings/extra/TagMarketSettingsPanel.dart';
import 'package:operit2/ui/features/settings/models/SettingsModels.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

/// Verifies the new Operit 1 settings screens render, add, search, and
/// persist, using an in-memory store so no Core bridge is needed.
void main() {
  testWidgets('tag market adds a tag and searches it', (tester) async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await _pumpPanel(tester, TagMarketSettingsPanel(store: store));
    await tester.pumpAndSettle();

    expect(find.text('No tags yet. Add one to start grouping prompts and character cards.'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('tag-market-add')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.byType(TextField),
      ),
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
      ),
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

  testWidgets('persona card adds cards and switches the active one',
      (tester) async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await _pumpPanel(tester, PersonaCardSettingsPanel(store: store));
    await tester.pumpAndSettle();

    expect(find.text('No persona cards yet. Add one to describe how the assistant should talk.'), findsOneWidget);

    await _addPersonaCard(tester, name: 'Helper', greeting: 'Hello');
    expect(find.text('Active: Helper'), findsOneWidget);
    expect(find.text('Greeting: Hello'), findsOneWidget);

    await _addPersonaCard(tester, name: 'Coder');
    await tester.tap(find.text('Set active'));
    await tester.pumpAndSettle();
    expect(find.text('Active: Coder'), findsOneWidget);
    expect((await store.loadPersonaCards()).active?.name, 'Coder');
  });

  testWidgets('custom emoji adds an emoji by name and path', (tester) async {
    final store = ExtraSettingsStore(_InMemoryExtraSettingsStorage());
    await _pumpPanel(tester, CustomEmojiSettingsPanel(store: store));
    await tester.pumpAndSettle();

    expect(find.text('No custom emoji yet. Add one by name and image path.'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('custom-emoji-add')));
    await tester.pumpAndSettle();
    final fields = find.descendant(
      of: find.byType(AlertDialog),
      matching: find.byType(TextField),
    );
    await tester.enterText(fields.at(0), 'wave');
    await tester.enterText(fields.at(1), '/sdcard/emoji/wave.png');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();

    expect(find.text(':wave:'), findsOneWidget);
    expect(find.text('/sdcard/emoji/wave.png'), findsOneWidget);
    expect((await store.loadEmoji()).first.name, 'wave');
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
    expect(find.text('Persona Card'), findsOneWidget);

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
    expect(find.text('Custom Emoji'), findsOneWidget);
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

Future<void> _addPersonaCard(
  WidgetTester tester, {
  required String name,
  String greeting = '',
}) async {
  await tester.tap(find.byKey(const ValueKey('persona-card-add')));
  await tester.pumpAndSettle();
  final fields = find.descendant(
    of: find.byType(AlertDialog),
    matching: find.byType(TextField),
  );
  await tester.enterText(fields.at(0), name);
  if (greeting.isNotEmpty) {
    await tester.enterText(fields.at(2), greeting);
  }
  await tester.tap(find.text('Save'));
  await tester.pumpAndSettle();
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
