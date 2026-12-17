import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/bridge/OperitRuntimeBridge.dart';
import 'package:operit2/core/proxy/generated/CoreProxyClients.g.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart';
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/ui/features/packages/components/StoreCards.dart';
import 'package:operit2/ui/features/packages/components/StoreDensity.dart';
import 'package:operit2/ui/features/packages/components/StoreVisuals.dart';
import 'package:operit2/ui/features/packages/market/MarketInstallStateStore.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

class _UnusedBridge extends OperitRuntimeBridge {
  @override
  dynamic noSuchMethod(Invocation invocation) => throw UnimplementedError();
}

MarketEntrySummary _entry(int index) => MarketEntrySummary.fromJson({
  'id': 'entry-$index',
  'type': 'package',
  'title': 'Gentle Inspection Assistant For Long Running Tasks $index',
  'description': 'Inspects things gently',
  'downloads': 67000,
  'author': {'login': 'yanjun62'},
  'reactions': [
    {'reaction': '+1', 'total': 177},
  ],
});

Widget _app(Widget child) => OperitTheme(
  initialThemePreferenceSnapshot:
      UserPreferencesManager.defaultThemePreferenceSnapshot,
  initialThemeIsReady: false,
  unconfiguredChildEnabled: true,
  hostInteractionHostsEnabled: false,
  child: MaterialApp(
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(
        seedColor: Colors.red,
        brightness: Brightness.dark,
      ),
    ),
    home: Scaffold(body: child),
  ),
);

void main() {
  tearDown(() => StoreDensity.current.value = StoreListDensity.comfortable);

  test('compact counts stay short enough to never truncate', () {
    expect(storeCompactCount(0), '0');
    expect(storeCompactCount(999), '999');
    expect(storeCompactCount(1000), '1k');
    expect(storeCompactCount(6700), '6.7k');
    expect(storeCompactCount(67000), '67k');
    expect(storeCompactCount(999950), '1M');
    expect(storeCompactCount(1200000), '1.2M');
    expect(storeCompactCount(3400000000), '3.4B');
  });

  test('density scale is ordered and comfortable beats the old 88dp row', () {
    expect(StoreDensity.current.value, StoreListDensity.comfortable);
    expect(
      StoreDensityMetrics.compact.rowExtent,
      lessThan(StoreDensityMetrics.comfortable.rowExtent),
    );
    expect(
      StoreDensityMetrics.comfortable.rowExtent,
      lessThan(StoreDensityMetrics.spacious.rowExtent),
    );
    expect(StoreDensityMetrics.comfortable.rowExtent, lessThan(88));
    expect(StoreListDensity.fromName('compact'), StoreListDensity.compact);
    expect(StoreListDensity.fromName('bogus'), StoreListDensity.comfortable);
    expect(StoreListDensity.fromName(null), StoreListDensity.comfortable);
  });

  testWidgets('market row wraps title to two lines and shows 67k', (
    tester,
  ) async {
    final installState = MarketInstallStateStore.of(
      GeneratedCoreProxyClients(_UnusedBridge()),
    );
    await tester.pumpWidget(
      _app(
        Align(
          alignment: Alignment.topLeft,
          child: SizedBox(
            width: 360,
            child: StoreMarketRow(entry: _entry(1), installState: installState),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('67k'), findsOneWidget);
    expect(find.text('177'), findsOneWidget);
    final title = tester.widget<Text>(
      find.textContaining('Gentle Inspection Assistant'),
    );
    expect(title.maxLines, 2);
    final rowHeight = tester.getSize(find.byType(StoreMarketRow)).height;
    expect(rowHeight, lessThanOrEqualTo(74));
    final button = tester.getSize(find.byType(StoreGetButton));
    expect(button.width, lessThan(90));
    expect(button.height, greaterThanOrEqualTo(44));
  });

  testWidgets('compact rows are shorter than spacious rows', (tester) async {
    final installState = MarketInstallStateStore.of(
      GeneratedCoreProxyClients(_UnusedBridge()),
    );
    Future<double> rowHeight() async {
      await tester.pumpWidget(
        _app(
          Align(
            alignment: Alignment.topLeft,
            child: SizedBox(
              width: 360,
              child: StoreMarketRow(
                entry: _entry(2),
                installState: installState,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      return tester.getSize(find.byType(StoreMarketRow)).height;
    }

    StoreDensity.current.value = StoreListDensity.compact;
    final compact = await rowHeight();
    StoreDensity.current.value = StoreListDensity.spacious;
    final spacious = await rowHeight();
    expect(compact, lessThan(spacious));
    expect(compact, lessThanOrEqualTo(66));
  });

  for (final size in [const Size(412, 915), const Size(915, 412)]) {
    testWidgets('listing fits more rows at $size without stretching Get', (
      tester,
    ) async {
      tester.view.physicalSize = size;
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final installState = MarketInstallStateStore.of(
        GeneratedCoreProxyClients(_UnusedBridge()),
      );
      await tester.pumpWidget(
        _app(
          CustomScrollView(
            cacheExtent: 0,
            slivers: [
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                sliver: SliverGrid(
                  gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
                    maxCrossAxisExtent: 520,
                    mainAxisExtent: StoreDensity.metrics.rowExtent,
                    crossAxisSpacing: StoreDensity.metrics.gridCrossSpacing,
                    mainAxisSpacing: StoreDensity.metrics.gridMainSpacing,
                  ),
                  delegate: SliverChildBuilderDelegate(
                    (context, index) => StoreMarketRow(
                      entry: _entry(index),
                      installState: installState,
                    ),
                    childCount: 40,
                  ),
                ),
              ),
            ],
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      // Old pitch was 88 + 4 = 92dp: 9 rows portrait, 4 landscape.
      final visible = find.byType(StoreMarketRow).evaluate().length;
      expect(visible, greaterThanOrEqualTo(size.height > 600 ? 11 : 10));
      for (final element in find.byType(StoreGetButton).evaluate()) {
        expect(tester.getSize(find.byWidget(element.widget)).width, lessThan(90));
      }
    });
  }
}
