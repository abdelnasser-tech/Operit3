import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/SystemSettings.dart';
import 'package:operit_ui/operit_ui.dart';

void main() {
  group('prompt ordering, planning and SAF bookmarks', () {
    test('prompt order dedupes and applies listed names first', () {
      final order = PromptOrderSettings.fromJson(<String, Object?>{
        'toolOrder': <String>[' beta ', 'alpha', 'beta', ''],
        'pluginOrder': <String>['plug-b'],
        'skillOrder': <String>['skill-b', 'skill-a'],
      });
      expect(order.toolOrder, <String>['beta', 'alpha']);
      expect(
        applyPromptOrder(<String>['alpha', 'gamma', 'beta'], order.toolOrder),
        <String>['beta', 'alpha', 'gamma'],
      );
      expect(
        applyPromptOrder(<String>['alpha', 'beta'], const <String>[]),
        <String>['alpha', 'beta'],
      );
    });

    test('planning validation, no upper limit', () {
      expect(const PlanningSettings().validate(), isNull);
      expect(
        const PlanningSettings(enabled: true).validate(),
        'Set a planning model, an execution model, or both.',
      );
      expect(
        const PlanningSettings(
          enabled: true,
          planningProviderId: 'p',
        ).validate(),
        'Planning provider and planning model must be set together.',
      );
      expect(
        const PlanningSettings(enabled: true, executionModelId: 'm').validate(),
        'Execution provider and execution model must be set together.',
      );
      expect(
        const PlanningSettings(
          enabled: true,
          planningProviderId: 'p',
          planningModelId: 'm',
          planningRounds: 99,
        ).copyWith().planningRounds,
        99,
      );
      expect(
        PlanningSettings.fromJson(<String, Object?>{
          'planningRounds': 0,
        }).planningRounds,
        1,
      );
    });

    test('SAF bookmark validation', () {
      expect(validateSafBookmark('Docs', 'content://tree/docs'), isNull);
      expect(validateSafBookmark('Docs', '/sdcard/Docs'), isNull);
      expect(validateSafBookmark('', '/sdcard'), isNotNull);
      expect(validateSafBookmark('Docs', 'relative/path'), isNotNull);
      const bookmark = SafBookmarkSetting(
        name: 'Docs',
        uri: 'content://tree/docs',
      );
      expect(bookmark.isUsable, isTrue);
      expect(bookmark.copyWith(enabled: false).isUsable, isFalse);
    });
  });

  group('market agreement and denylist', () {
    test('agreement acceptance is per version', () {
      expect(const MarketSettings().isAgreementAccepted, isFalse);
      expect(
        const MarketSettings(
          acceptedAgreementVersion: currentMarketAgreementVersion,
        ).isAgreementAccepted,
        isTrue,
      );
      expect(
        const MarketSettings(
          acceptedAgreementVersion: 'old',
        ).isAgreementAccepted,
        isFalse,
      );
    });

    test('denylist matches hash first, then package name', () {
      final hash = 'a' * 64;
      final market = MarketSettings(
        denylistEntries: <PluginDenylistEntry>[
          PluginDenylistEntry(
            sha256: hash,
            packageName: 'bad.plugin',
            reason: 'known bad',
          ),
          const PluginDenylistEntry(packageName: 'other.plugin'),
        ],
      );
      expect(market.findDeniedImport(sha256: hash)?.reason, 'known bad');
      expect(
        market.findDeniedImport(packageName: 'other.plugin')?.packageName,
        'other.plugin',
      );
      expect(market.findDeniedImport(packageName: 'good.plugin'), isNull);
      expect(
        market.copyWith(denylistEnabled: false).findDeniedImport(sha256: hash),
        isNull,
      );
    });

    test('denylist refresh due and parsing', () {
      const market = MarketSettings(
        denylistPointerUrl: 'https://example.com/pointer.json',
        denylistRefreshIntervalHours: 24,
      );
      expect(market.denylistRefreshDue(1000), isTrue);
      final refreshed = market.copyWith(denylistLastRefreshMs: 1000);
      expect(refreshed.denylistRefreshDue(1000 + 60 * 60 * 1000), isFalse);
      expect(refreshed.denylistRefreshDue(1000 + 24 * 60 * 60 * 1000), isTrue);
      expect(
        const MarketSettings().denylistRefreshDue(1000),
        isFalse,
        reason: 'blank pointer never fetches',
      );
      expect(
        parseDenylistPointer(<String, Object?>{
          'payloadUrl': 'https://example.com/list.json',
        }),
        'https://example.com/list.json',
      );
      expect(
        parseDenylistPointer('https://example.com/list.json'),
        'https://example.com/list.json',
      );
      expect(parseDenylistPointer('file:///etc/passwd'), isNull);
      final entries = parseDenylistPayload(<String, Object?>{
        'entries': <Object?>[
          'b' * 64,
          <String, Object?>{'name': 'bad.plugin', 'reason': 'no'},
          <String, Object?>{'sha256': 'not-a-hash'},
        ],
      });
      expect(entries, hasLength(2));
      expect(entries.first.sha256, 'b' * 64);
      expect(entries.last.packageName, 'bad.plugin');
    });
  });

  group('scoped theme overrides', () {
    test('group override wins over card, empty overrides drop', () {
      final scoped = ScopedThemeSettings.fromJson(<String, Object?>{
        'cardOverrides': <String, Object?>{
          'card-1': <String, Object?>{'themeMode': 'dark'},
          'card-empty': <String, Object?>{},
        },
        'groupOverrides': <String, Object?>{
          'group-1': <String, Object?>{
            'themeMode': 'light',
            'chrome': <String, Object?>{'appBarTransparent': true},
          },
        },
      });
      expect(scoped.cardOverrides.keys, <String>['card-1']);
      expect(
        scoped.overrideFor(cardId: 'card-1', groupId: 'group-1')?.themeMode,
        'light',
      );
      expect(scoped.overrideFor(cardId: 'card-1')?.themeMode, 'dark');
      expect(scoped.overrideFor(cardId: 'missing'), isNull);
      final cleared = scoped.withCardOverride('card-1', null);
      expect(cleared.cardOverrides, isEmpty);
    });

    test('system settings round trip keeps new sections', () {
      const original = SystemSettings(
        safBookmarks: <SafBookmarkSetting>[
          SafBookmarkSetting(name: 'Docs', uri: '/sdcard/Docs'),
        ],
        promptOrder: PromptOrderSettings(toolOrder: <String>['beta']),
        planning: PlanningSettings(
          enabled: true,
          planningProviderId: 'p',
          planningModelId: 'm',
          planningRounds: 2,
        ),
        market: MarketSettings(
          acceptedAgreementVersion: currentMarketAgreementVersion,
          denylistPointerUrl: 'https://example.com/pointer.json',
        ),
        scopedTheme: ScopedThemeSettings(
          cardOverrides: <String, ScopedThemeOverride>{
            'card-1': ScopedThemeOverride(themeMode: 'dark'),
          },
        ),
      );
      final restored = SystemSettings.fromJson(original.toStoredJson());
      expect(restored.safBookmarks.single.name, 'Docs');
      expect(restored.promptOrder.toolOrder, <String>['beta']);
      expect(restored.planning.planningRounds, 2);
      expect(restored.market.isAgreementAccepted, isTrue);
      expect(restored.scopedTheme.cardOverrides['card-1']?.themeMode, 'dark');
    });
  });

  group('chrome theme fields', () {
    test('defaults preserve transparent system bars and token speed', () {
      final snapshot = ThemePreferenceDefaults.snapshot;
      expect(snapshot.statusBarTransparent, isTrue);
      expect(snapshot.navigationBarTransparent, isTrue);
      expect(snapshot.appBarTransparent, isFalse);
      expect(snapshot.chatHeaderOverlayMode, 'normal');
      expect(snapshot.appBarContentColorMode, 'auto');
      expect(snapshot.showMessageTokenSpeed, isTrue);
    });

    test('chrome fields round trip and copyWithFields applies them', () {
      final snapshot = ThemePreferenceDefaults.snapshot
          .copyWithFields(<String, Object?>{
            'customAppBarColorEnabled': true,
            'customAppBarColor': 0xFF112233,
            'chatHeaderOverlayMode': 'overlay',
            'statusBarTransparent': false,
            'customStatusBarColorEnabled': true,
            'customStatusBarColor': 0xFF445566,
            'navigationBarTransparent': false,
            'customNavigationBarColorEnabled': true,
            'customNavigationBarColor': 0xFF778899,
            'showMessageTokenSpeed': false,
          });
      final restored = ThemePreferenceSnapshot.fromJson(snapshot.toJson());
      expect(restored.customAppBarColor, 0xFF112233);
      expect(restored.chatHeaderOverlayMode, 'overlay');
      expect(restored.showMessageTokenSpeed, isFalse);

      final scheme = ColorScheme.fromSeed(seedColor: Colors.blue);
      final style = operitSystemUiOverlayStyle(scheme, snapshot: restored);
      expect(style.statusBarColor, const Color(0xFF445566));
      expect(style.systemNavigationBarColor, const Color(0xFF778899));

      final theme = buildOperitThemeData(
        scheme,
        restored,
        fontFamily: 'Roboto',
        fontFamilyFallback: const <String>[],
      );
      expect(theme.appBarTheme.backgroundColor, Colors.transparent);
    });

    test('forced app bar content color and custom app bar color', () {
      final snapshot = ThemePreferenceDefaults.snapshot
          .copyWithFields(<String, Object?>{
            'customAppBarColorEnabled': true,
            'customAppBarColor': 0xFF101010,
            'forceAppBarContentColorEnabled': true,
            'appBarContentColorMode': 'light',
          });
      final scheme = ColorScheme.fromSeed(seedColor: Colors.blue);
      final theme = buildOperitThemeData(
        scheme,
        snapshot,
        fontFamily: 'Roboto',
        fontFamilyFallback: const <String>[],
      );
      expect(theme.appBarTheme.backgroundColor, const Color(0xFF101010));
      expect(theme.appBarTheme.foregroundColor, Colors.white);
    });

    test('drawer palette honors custom background and accent', () {
      final scheme = ColorScheme.fromSeed(seedColor: Colors.blue);
      final palette = ThemeDrawerPalette.fromScheme(
        scheme,
        transparentSurface: false,
        customBackgroundColor: const Color(0xFF202020),
        customAccentColor: const Color(0xFFFF0000),
      );
      expect(palette.containerColor, const Color(0xFF202020));
      expect(palette.selectedContentColor, const Color(0xFFFF0000));
    });
  });
}
