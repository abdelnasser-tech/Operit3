// ignore_for_file: file_names

import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// One ranked entry in an annual report, by model, provider, or
/// function type.
class AnnualReportEntry {
  const AnnualReportEntry({
    required this.name,
    required this.requests,
    required this.tokens,
    required this.cost,
  });

  final String name;
  final int requests;
  final int tokens;
  final double cost;
}

enum AnnualReportSort { tokens, requests, cost }

/// A year in review computed from the real usage ledger and chat
/// history, ported from Operit 1 AnnualReportCollector. Nothing is
/// estimated beyond the ledger's own estimated cost field, and a
/// year with no records reports zeroes instead of inventing data.
class AnnualReport {
  const AnnualReport({
    required this.year,
    required this.requests,
    required this.inputTokens,
    required this.outputTokens,
    required this.cachedInputTokens,
    required this.cacheWriteTokens,
    required this.reasoningTokens,
    required this.costByCurrency,
    required this.activeDays,
    required this.longestStreakDays,
    required this.busiestDay,
    required this.busiestDayRequests,
    required this.busiestMonth,
    required this.peakHour,
    required this.monthlyRequests,
    required this.monthlyTokens,
    required this.topModels,
    required this.topProviders,
    required this.topFunctionTypes,
    required this.chatsUpdated,
    required this.messagesInUpdatedChats,
    required this.distinctChats,
    required this.averageWaitMs,
    required this.averageTotalMs,
    required this.streamedRequests,
  });

  final int year;
  final int requests;
  final int inputTokens;
  final int outputTokens;
  final int cachedInputTokens;
  final int cacheWriteTokens;
  final int reasoningTokens;
  final Map<String, double> costByCurrency;
  final int activeDays;
  final int longestStreakDays;
  final DateTime? busiestDay;
  final int busiestDayRequests;

  /// 1 to 12, or null when the year has no requests.
  final int? busiestMonth;

  /// 0 to 23 local time, or null when the year has no requests.
  final int? peakHour;
  final List<int> monthlyRequests;
  final List<int> monthlyTokens;
  final List<AnnualReportEntry> topModels;
  final List<AnnualReportEntry> topProviders;
  final List<AnnualReportEntry> topFunctionTypes;
  final int chatsUpdated;
  final int messagesInUpdatedChats;
  final int distinctChats;
  final int averageWaitMs;
  final int averageTotalMs;
  final int streamedRequests;

  int get totalTokens => inputTokens + outputTokens;

  bool get isEmpty => requests == 0 && chatsUpdated == 0;

  /// Years that have any usage or chat activity, newest first,
  /// always including the current year so a fresh install still
  /// opens on a real, empty report.
  static List<int> availableYears({
    required List<core_proxy.UsageRequestRecord> records,
    required List<core_proxy.ChatHistoryListItem> chats,
    required DateTime now,
  }) {
    final years = <int>{now.year};
    for (final record in records) {
      years.add(
        DateTime.fromMillisecondsSinceEpoch(record.createdAtMs).toLocal().year,
      );
    }
    for (final chat in chats) {
      final updated = DateTime.tryParse(chat.updatedAt)?.toLocal();
      if (updated != null) years.add(updated.year);
    }
    return years.toList()..sort((a, b) => b.compareTo(a));
  }

  factory AnnualReport.compute({
    required int year,
    required List<core_proxy.UsageRequestRecord> records,
    required List<core_proxy.ChatHistoryListItem> chats,
    AnnualReportSort sort = AnnualReportSort.tokens,
    int topCount = 10,
  }) {
    final inYear = <core_proxy.UsageRequestRecord>[];
    for (final record in records) {
      final at = DateTime.fromMillisecondsSinceEpoch(
        record.createdAtMs,
      ).toLocal();
      if (at.year == year) inYear.add(record);
    }

    var input = 0, output = 0, cached = 0, cacheWrite = 0, reasoning = 0;
    var waitTotal = 0, durationTotal = 0, streamed = 0;
    final costByCurrency = <String, double>{};
    final monthlyRequests = List<int>.filled(12, 0);
    final monthlyTokens = List<int>.filled(12, 0);
    final perDay = <DateTime, int>{};
    final perHour = List<int>.filled(24, 0);
    final chatIds = <String>{};
    final models = <String, AnnualReportEntry>{};
    final providers = <String, AnnualReportEntry>{};
    final functions = <String, AnnualReportEntry>{};

    void bump(
      Map<String, AnnualReportEntry> map,
      String name,
      int tokens,
      double cost,
    ) {
      final key = name.trim().isEmpty ? 'Unknown' : name.trim();
      final existing = map[key];
      map[key] = AnnualReportEntry(
        name: key,
        requests: (existing?.requests ?? 0) + 1,
        tokens: (existing?.tokens ?? 0) + tokens,
        cost: (existing?.cost ?? 0) + cost,
      );
    }

    for (final record in inYear) {
      final at = DateTime.fromMillisecondsSinceEpoch(
        record.createdAtMs,
      ).toLocal();
      final tokens = record.inputTokens + record.outputTokens;
      input += record.inputTokens;
      output += record.outputTokens;
      cached += record.cachedInputTokens;
      cacheWrite += record.cacheWriteTokens;
      reasoning += record.reasoningTokens;
      waitTotal += record.waitDurationMs;
      durationTotal += record.totalDurationMs;
      if (record.stream) streamed++;
      if (record.estimatedCost != 0) {
        final currency = record.currency.trim().isEmpty
            ? 'USD'
            : record.currency.trim();
        costByCurrency[currency] =
            (costByCurrency[currency] ?? 0) + record.estimatedCost;
      }
      monthlyRequests[at.month - 1]++;
      monthlyTokens[at.month - 1] += tokens;
      final day = DateTime(at.year, at.month, at.day);
      perDay[day] = (perDay[day] ?? 0) + 1;
      perHour[at.hour]++;
      final chatId = record.chatId;
      if (chatId != null && chatId.isNotEmpty) chatIds.add(chatId);
      bump(
        models,
        record.modelName.isNotEmpty ? record.modelName : record.providerModel,
        tokens,
        record.estimatedCost,
      );
      bump(providers, record.provider, tokens, record.estimatedCost);
      bump(functions, record.functionType.value, tokens, record.estimatedCost);
    }

    final days = perDay.keys.toList()..sort();
    var longestStreak = 0;
    var streak = 0;
    DateTime? previous;
    for (final day in days) {
      streak = previous != null && day.difference(previous).inDays == 1
          ? streak + 1
          : 1;
      if (streak > longestStreak) longestStreak = streak;
      previous = day;
    }

    DateTime? busiestDay;
    var busiestDayRequests = 0;
    for (final entry in perDay.entries) {
      if (entry.value > busiestDayRequests) {
        busiestDay = entry.key;
        busiestDayRequests = entry.value;
      }
    }

    int? busiestMonth;
    var busiestMonthRequests = 0;
    for (var month = 0; month < 12; month++) {
      if (monthlyRequests[month] > busiestMonthRequests) {
        busiestMonth = month + 1;
        busiestMonthRequests = monthlyRequests[month];
      }
    }

    int? peakHour;
    var peakHourRequests = 0;
    for (var hour = 0; hour < 24; hour++) {
      if (perHour[hour] > peakHourRequests) {
        peakHour = hour;
        peakHourRequests = perHour[hour];
      }
    }

    List<AnnualReportEntry> ranked(Map<String, AnnualReportEntry> map) {
      final entries = map.values.toList();
      entries.sort((a, b) {
        final primary = switch (sort) {
          AnnualReportSort.tokens => b.tokens.compareTo(a.tokens),
          AnnualReportSort.requests => b.requests.compareTo(a.requests),
          AnnualReportSort.cost => b.cost.compareTo(a.cost),
        };
        return primary != 0 ? primary : a.name.compareTo(b.name);
      });
      return entries.take(topCount).toList(growable: false);
    }

    var chatsUpdated = 0;
    var messages = 0;
    for (final chat in chats) {
      final updated = DateTime.tryParse(chat.updatedAt)?.toLocal();
      if (updated != null && updated.year == year) {
        chatsUpdated++;
        messages += chat.messageCount;
      }
    }

    return AnnualReport(
      year: year,
      requests: inYear.length,
      inputTokens: input,
      outputTokens: output,
      cachedInputTokens: cached,
      cacheWriteTokens: cacheWrite,
      reasoningTokens: reasoning,
      costByCurrency: costByCurrency,
      activeDays: days.length,
      longestStreakDays: longestStreak,
      busiestDay: busiestDay,
      busiestDayRequests: busiestDayRequests,
      busiestMonth: busiestMonth,
      peakHour: peakHour,
      monthlyRequests: monthlyRequests,
      monthlyTokens: monthlyTokens,
      topModels: ranked(models),
      topProviders: ranked(providers),
      topFunctionTypes: ranked(functions),
      chatsUpdated: chatsUpdated,
      messagesInUpdatedChats: messages,
      distinctChats: chatIds.length,
      averageWaitMs: inYear.isEmpty ? 0 : waitTotal ~/ inYear.length,
      averageTotalMs: inYear.isEmpty ? 0 : durationTotal ~/ inYear.length,
      streamedRequests: streamed,
    );
  }

  /// Markdown export. [includeCost] and [includeChats] remove those
  /// sections from both the export and, in the panel, the screen.
  String toMarkdown({required bool includeCost, required bool includeChats}) {
    const months = <String>[
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    final buffer = StringBuffer()
      ..writeln('# Operit $year Annual Report')
      ..writeln()
      ..writeln('- Requests: $requests')
      ..writeln('- Total tokens: $totalTokens')
      ..writeln('- Input tokens: $inputTokens')
      ..writeln('- Output tokens: $outputTokens')
      ..writeln('- Cached input tokens: $cachedInputTokens')
      ..writeln('- Cache write tokens: $cacheWriteTokens')
      ..writeln('- Reasoning tokens: $reasoningTokens')
      ..writeln('- Active days: $activeDays')
      ..writeln('- Longest streak: $longestStreakDays days')
      ..writeln('- Streamed requests: $streamedRequests')
      ..writeln('- Average wait: ${averageWaitMs}ms')
      ..writeln('- Average total duration: ${averageTotalMs}ms');
    if (busiestDay != null) {
      buffer.writeln(
        '- Busiest day: ${busiestDay!.year}-${busiestDay!.month.toString().padLeft(2, '0')}-${busiestDay!.day.toString().padLeft(2, '0')} ($busiestDayRequests requests)',
      );
    }
    if (busiestMonth != null) {
      buffer.writeln('- Busiest month: ${months[busiestMonth! - 1]}');
    }
    if (peakHour != null) {
      buffer.writeln('- Peak hour: ${peakHour!.toString().padLeft(2, '0')}:00');
    }
    if (includeCost && costByCurrency.isNotEmpty) {
      buffer.writeln('- Estimated cost:');
      for (final entry in costByCurrency.entries) {
        buffer.writeln('  - ${entry.key} ${entry.value.toStringAsFixed(4)}');
      }
    }
    if (includeChats) {
      buffer
        ..writeln('- Chats updated: $chatsUpdated')
        ..writeln('- Messages in those chats: $messagesInUpdatedChats')
        ..writeln('- Distinct chats in usage records: $distinctChats');
    }
    buffer
      ..writeln()
      ..writeln('## Monthly requests')
      ..writeln();
    for (var month = 0; month < 12; month++) {
      buffer.writeln(
        '- ${months[month]}: ${monthlyRequests[month]} requests, '
        '${monthlyTokens[month]} tokens',
      );
    }
    void section(String title, List<AnnualReportEntry> entries) {
      if (entries.isEmpty) return;
      buffer
        ..writeln()
        ..writeln('## $title')
        ..writeln();
      for (final entry in entries) {
        buffer.writeln(
          '- ${entry.name}: ${entry.requests} requests, '
          '${entry.tokens} tokens'
          '${includeCost ? ', cost ${entry.cost.toStringAsFixed(4)}' : ''}',
        );
      }
    }

    section('Top models', topModels);
    section('Top providers', topProviders);
    section('Top function types', topFunctionTypes);
    return buffer.toString();
  }
}
