import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/packages/market/ArtifactMarketSupport.dart';
import 'package:operit2/ui/features/packages/market/MarketEntryTranslator.dart';

void main() {
  group('marketTextHasHan', () {
    test('detects the main Han block', () {
      expect(marketTextHasHan('网络搜索工具'), isTrue);
      expect(marketTextHasHan('Web Search 网络'), isTrue);
    });

    test('detects Extension A, compatibility, kana, and Hangul', () {
      // U+3400 is Extension A, outside the old U+4E00..U+9FFF check.
      expect(marketTextHasHan('㐀'), isTrue);
      expect(marketTextHasHan('殺'), isTrue);
      expect(marketTextHasHan('カタカナ'), isTrue);
      expect(marketTextHasHan('한국어'), isTrue);
    });

    test('leaves English and symbols alone', () {
      expect(marketTextHasHan('Web Search Tools'), isFalse);
      expect(marketTextHasHan('v2.0.0 · 100%'), isFalse);
      expect(marketTextHasHan(''), isFalse);
    });
  });

  group('MarketEntryTranslator cache', () {
    setUp(MarketEntryTranslator.debugReset);
    tearDown(MarketEntryTranslator.debugReset);

    test('seeded translation is readable for search matching', () {
      MarketEntryTranslator.debugSeedTranslation('网络搜索', 'Web Search');
      expect(
        MarketEntryTranslator.cachedTranslation('网络搜索'),
        'Web Search',
      );
      expect(MarketEntryTranslator.recentlyFailed('网络搜索'), isFalse);
    });

    test('unknown text has no cache and no failure', () {
      expect(MarketEntryTranslator.cachedTranslation('x'), isNull);
      expect(MarketEntryTranslator.recentlyFailed('x'), isFalse);
    });
  });

  group('market category names', () {
    final l10n = lookupAppLocalizations(const Locale('en'));

    test('known id resolves to the English taxonomy name', () {
      expect(
        marketCategoryNameForId('search_research', l10n),
        l10n.marketCategorySearch,
      );
      expect(marketCategoryNameForId('', l10n), '');
    });

    test('unknown Chinese category falls back to a readable English id', () {
      final text = marketCategoryText(
        const MarketCategoryInfo(
          id: 'ai_tools',
          name: '人工智能工具',
          description: '人工智能相关扩展',
        ),
        l10n,
      );
      expect(text.name, 'AI Tools');
      expect(text.description, '');
    });

    test('unknown English category keeps its server name', () {
      final text = marketCategoryText(
        const MarketCategoryInfo(
          id: 'games',
          name: 'Games',
          description: 'Playable extensions',
        ),
        l10n,
      );
      expect(text.name, 'Games');
      expect(text.description, 'Playable extensions');
    });
  });
}
