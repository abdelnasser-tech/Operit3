// ignore_for_file: file_names

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import 'package:operit2/l10n/AppLocalization.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart';
import 'MarketStatsSupport.dart';

export 'MarketStatsSupport.dart';

enum MarketTimeRange { week, month, all }

/// Returns the localized publication period.
String marketTimeRangeLabel(MarketTimeRange range, AppLocalizations l10n) =>
    switch (range) {
      MarketTimeRange.week => l10n.marketRangeWeek,
      MarketTimeRange.month => l10n.marketRangeMonth,
      MarketTimeRange.all => l10n.marketRangeAll,
    };

/// Returns the localized ranking label.
String marketSortLabel(MarketSortOption sort, AppLocalizations l10n) =>
    switch (sort) {
      MarketSortOption.updated => l10n.marketSortUpdated,
      MarketSortOption.downloads => l10n.marketSortDownloads,
      MarketSortOption.likes => l10n.marketSortLikes,
    };

String marketSortId(MarketSortOption sort) => switch (sort) {
  MarketSortOption.updated => 'updated',
  MarketSortOption.downloads => 'downloads',
  MarketSortOption.likes => 'likes',
};

/// Immutable query shared by the filter panel, search and paginated lists.
class MarketFilters {
  const MarketFilters({
    this.sort = MarketSortOption.updated,
    this.timeRange = MarketTimeRange.all,
    this.categoryId,
  });

  factory MarketFilters.forSort(MarketSortOption sort, {String? categoryId}) =>
      MarketFilters(
        sort: sort,
        timeRange: sort == MarketSortOption.updated
            ? MarketTimeRange.all
            : MarketTimeRange.month,
        categoryId: categoryId,
      );

  final MarketSortOption sort;
  final MarketTimeRange timeRange;
  final String? categoryId;

  /// Selecting a different ranking starts with its useful default period.
  MarketFilters withSort(MarketSortOption value) => value == sort
      ? this
      : MarketFilters.forSort(value, categoryId: categoryId);

  bool matches(MarketEntrySummary entry, DateTime now) {
    if (categoryId != null && entry.categoryId != categoryId) return false;
    if (timeRange == MarketTimeRange.all) return true;
    // Rankings use the first publication, so updates cannot re-enter old
    // cumulative leaders into a recent-content ranking. Never fall back to an
    // update or latest-version timestamp for entries missing publication data.
    final date = sort == MarketSortOption.updated
        ? DateTime.tryParse(entry.updatedAt)
        : DateTime.tryParse(entry.publishedAt ?? '') ??
              DateTime.tryParse(entry.createdAt);
    if (date == null || date.isAfter(now)) return false;
    final cutoff = now.subtract(
      Duration(days: timeRange == MarketTimeRange.week ? 7 : 30),
    );
    return !date.isBefore(cutoff);
  }

  @override
  bool operator ==(Object other) =>
      other is MarketFilters &&
      sort == other.sort &&
      timeRange == other.timeRange &&
      categoryId == other.categoryId;

  @override
  int get hashCode => Object.hash(sort, timeRange, categoryId);
}

int marketPageCount(MarketListPage page) => page.pageSize <= 0
    ? page.page
    : ((page.total + page.pageSize - 1) ~/ page.pageSize).clamp(1, 1 << 31);

/// Market types the server publishes no type list for, so their tab must
/// never request one. The live manifest lists only script, package, skill
/// and mcp; `lists/type/a2a/...` answers HTTP 404 with a Cloudflare page.
const Set<String> marketTypesWithoutList = <String>{'a2a'};

/// True when the server publishes a paginated list for [type].
bool marketTypeHasList(String type) => !marketTypesWithoutList.contains(type);

/// True when [error] is a missing static market list (HTTP 404).
bool marketListIsNotFound(Object error) =>
    error.toString().contains('HTTP 404');

/// Plain message for a failed static market list. A missing list answers
/// HTTP 404 with a Cloudflare HTML page, which must never reach the UI.
String marketListErrorMessage(Object error) {
  final text = error.toString();
  if (marketListIsNotFound(error) ||
      text.contains('<html') ||
      text.contains('<!DOCTYPE')) {
    return 'This market section is not available yet.';
  }
  return text;
}

/// Empty page for a type the server publishes no list for, so no caller
/// ever requests its 404 endpoint.
MarketListPage marketEmptyPage({required String sort, required int page}) =>
    MarketListPage(
      generatedAt: null,
      sort: sort,
      page: page,
      pageSize: 0,
      total: 0,
      items: const <MarketEntrySummary>[],
    );

/// Keeps the server's ranking order and checks every page, including pages
/// containing no matches. Static feeds currently have no period-count endpoint.
Future<List<MarketEntrySummary>> loadMarketPeriodEntries(
  GeneratedApplicationMarketStatsApiServiceCoreProxy market, {
  required MarketFilters filters,
  String? type,
  DateTime? now,
  bool Function()? isCancelled,
}) async {
  final snapshot = now ?? DateTime.now();
  final entries = <String, MarketEntrySummary>{};
  var pageCount = 1;
  for (var page = 1; page <= pageCount; page++) {
    if (isCancelled?.call() ?? false) return const [];
    final result = await loadMarketPage(
      market,
      filters: filters,
      type: type,
      page: page,
    );
    pageCount = marketPageCount(result);
    for (final entry in result.items) {
      if (filters.matches(entry, snapshot)) entries[entry.id] = entry;
    }
  }
  return entries.values.toList(growable: false);
}

Future<MarketListPage> loadMarketPage(
  GeneratedApplicationMarketStatsApiServiceCoreProxy market, {
  required MarketFilters filters,
  String? type,
  required int page,
}) {
  final categoryId = filters.categoryId;
  final sort = marketSortId(filters.sort);
  // A type with no published list must never reach the server: its endpoint
  // answers HTTP 404. Callers show their own empty state for it.
  if (type != null && !marketTypeHasList(type)) {
    return Future.value(marketEmptyPage(sort: sort, page: page));
  }
  if (type != null && categoryId != null) {
    return market.getTypeCategoryPage(
      type: type,
      categoryId: categoryId,
      sort: sort,
      page: page,
    );
  }
  if (type != null) {
    return market.getTypePage(type: type, sort: sort, page: page);
  }
  if (categoryId != null) {
    return market.getCategoryPage(
      categoryId: categoryId,
      sort: sort,
      page: page,
    );
  }
  return market.getListPage(sort: sort, page: page);
}
