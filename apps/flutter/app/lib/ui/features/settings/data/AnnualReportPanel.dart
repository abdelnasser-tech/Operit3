// ignore_for_file: file_names

import 'dart:convert';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/host/FileSaveService.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import 'AnnualReportModel.dart';

/// Annual Report, ported from Operit 1 AnnualReportActivity: a year
/// in review from the real usage ledger and chat history, with a
/// year picker, ranking sort, cost and chat sections that can be
/// hidden, monthly activity, and Markdown copy or save. Every
/// control changes the report on screen and in the export.
class AnnualReportPanel extends StatefulWidget {
  const AnnualReportPanel({super.key, this.clients});

  final GeneratedCoreProxyClients? clients;

  @override
  State<AnnualReportPanel> createState() => _AnnualReportPanelState();
}

class _AnnualReportData {
  const _AnnualReportData({required this.records, required this.chats});

  final List<core_proxy.UsageRequestRecord> records;
  final List<core_proxy.ChatHistoryListItem> chats;
}

class _AnnualReportPanelState extends State<AnnualReportPanel> {
  late final GeneratedCoreProxyClients _clients =
      widget.clients ??
      const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
  late Future<_AnnualReportData> _future;
  int? _year;
  AnnualReportSort _sort = AnnualReportSort.tokens;
  bool _includeCost = true;
  bool _includeChats = true;
  int _topCount = 10;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<_AnnualReportData> _load() async {
    final records = await _clients.repositoryUsageStatisticsStore
        .getAllRequestRecords();
    List<core_proxy.ChatHistoryListItem> chats;
    try {
      chats = await _clients.chatRuntimeHolderMain
          .chatHistoryListItemsFlow()
          .first;
    } catch (_) {
      // The usage half of the report still stands without chats.
      chats = const <core_proxy.ChatHistoryListItem>[];
    }
    return _AnnualReportData(records: records, chats: chats);
  }

  void _refresh() {
    setState(() {
      _future = _load();
    });
  }

  Future<void> _copyMarkdown(AnnualReport report) async {
    await Clipboard.setData(
      ClipboardData(
        text: report.toMarkdown(
          includeCost: _includeCost,
          includeChats: _includeChats,
        ),
      ),
    );
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Annual report copied as Markdown')),
      );
    }
  }

  Future<void> _saveMarkdown(AnnualReport report) async {
    final markdown = report.toMarkdown(
      includeCost: _includeCost,
      includeChats: _includeChats,
    );
    final saved = await FileSaveService.saveBytes(
      bytes: Uint8List.fromList(utf8.encode(markdown)),
      name: 'operit-annual-report-${report.year}.md',
      mimeType: 'text/markdown',
      acceptedTypeGroups: const <XTypeGroup>[
        XTypeGroup(label: 'Markdown', extensions: <String>['md']),
      ],
    );
    if (mounted && saved != null) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Saved to $saved')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<_AnnualReportData>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return ListView(
            padding: const EdgeInsets.all(16),
            children: <Widget>[
              Text('Could not load the annual report: ${snapshot.error}'),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: _refresh,
                icon: const Icon(Icons.refresh),
                label: const Text('Retry'),
              ),
            ],
          );
        }
        final data = snapshot.data!;
        final years = AnnualReport.availableYears(
          records: data.records,
          chats: data.chats,
          now: DateTime.now(),
        );
        final year = _year != null && years.contains(_year)
            ? _year!
            : years.first;
        final report = AnnualReport.compute(
          year: year,
          records: data.records,
          chats: data.chats,
          sort: _sort,
          topCount: _topCount,
        );
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
          children: <Widget>[
            Row(
              children: <Widget>[
                Expanded(
                  child: DropdownButtonFormField<int>(
                    isExpanded: true,
                    initialValue: year,
                    decoration: const InputDecoration(labelText: 'Year'),
                    items: <DropdownMenuItem<int>>[
                      for (final value in years)
                        DropdownMenuItem<int>(
                          value: value,
                          child: Text('$value'),
                        ),
                    ],
                    onChanged: (value) => setState(() => _year = value),
                  ),
                ),
                IconButton(
                  tooltip: 'Refresh',
                  icon: const Icon(Icons.refresh),
                  onPressed: _refresh,
                ),
              ],
            ),
            const SizedBox(height: 12),
            SegmentedButton<AnnualReportSort>(
              segments: const <ButtonSegment<AnnualReportSort>>[
                ButtonSegment<AnnualReportSort>(
                  value: AnnualReportSort.tokens,
                  label: Text('By tokens'),
                ),
                ButtonSegment<AnnualReportSort>(
                  value: AnnualReportSort.requests,
                  label: Text('By requests'),
                ),
                ButtonSegment<AnnualReportSort>(
                  value: AnnualReportSort.cost,
                  label: Text('By cost'),
                ),
              ],
              selected: <AnnualReportSort>{_sort},
              onSelectionChanged: (selection) =>
                  setState(() => _sort = selection.single),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Include estimated cost'),
              value: _includeCost,
              onChanged: (value) => setState(() => _includeCost = value),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Include chat activity'),
              value: _includeChats,
              onChanged: (value) => setState(() => _includeChats = value),
            ),
            DropdownButtonFormField<int>(
              isExpanded: true,
              initialValue: _topCount,
              decoration: const InputDecoration(
                labelText: 'Ranked entries to show',
              ),
              items: const <DropdownMenuItem<int>>[
                DropdownMenuItem<int>(value: 5, child: Text('Top 5')),
                DropdownMenuItem<int>(value: 10, child: Text('Top 10')),
                DropdownMenuItem<int>(value: 25, child: Text('Top 25')),
                DropdownMenuItem<int>(value: 100, child: Text('Top 100')),
              ],
              onChanged: (value) {
                if (value != null) setState(() => _topCount = value);
              },
            ),
            const SizedBox(height: 16),
            if (report.isEmpty)
              Text(
                'No usage or chat activity recorded in $year yet. '
                'The report fills in from real records as you use Operit.',
              )
            else
              ..._reportSections(context, report),
            const SizedBox(height: 16),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: <Widget>[
                FilledButton.icon(
                  onPressed: () => _copyMarkdown(report),
                  icon: const Icon(Icons.copy_outlined, size: 18),
                  label: const Text('Copy Markdown'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _saveMarkdown(report),
                  icon: const Icon(Icons.save_alt_outlined, size: 18),
                  label: const Text('Save Markdown'),
                ),
              ],
            ),
          ],
        );
      },
    );
  }

  List<Widget> _reportSections(BuildContext context, AnnualReport report) {
    final theme = Theme.of(context);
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
    final maxMonthly = report.monthlyRequests.fold<int>(
      0,
      (max, value) => value > max ? value : max,
    );
    Widget stat(String label, String value) {
      return SizedBox(
        width: 150,
        child: Card(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(value, style: theme.textTheme.titleLarge),
                Text(label, style: theme.textTheme.bodySmall),
              ],
            ),
          ),
        ),
      );
    }

    Widget ranked(String title, List<AnnualReportEntry> entries) {
      if (entries.isEmpty) return const SizedBox.shrink();
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          const SizedBox(height: 16),
          Text(title, style: theme.textTheme.titleMedium),
          for (final entry in entries)
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text(entry.name),
              subtitle: Text(
                '${entry.requests} requests, ${entry.tokens} tokens'
                '${_includeCost ? ', cost ${entry.cost.toStringAsFixed(4)}' : ''}',
              ),
            ),
        ],
      );
    }

    return <Widget>[
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: <Widget>[
          stat('Requests', '${report.requests}'),
          stat('Total tokens', '${report.totalTokens}'),
          stat('Input tokens', '${report.inputTokens}'),
          stat('Output tokens', '${report.outputTokens}'),
          stat('Cached input', '${report.cachedInputTokens}'),
          stat('Reasoning tokens', '${report.reasoningTokens}'),
          stat('Active days', '${report.activeDays}'),
          stat('Longest streak', '${report.longestStreakDays} days'),
          if (_includeChats) stat('Chats updated', '${report.chatsUpdated}'),
          if (_includeChats)
            stat('Messages in those chats', '${report.messagesInUpdatedChats}'),
          if (_includeChats)
            stat('Distinct chats used', '${report.distinctChats}'),
        ],
      ),
      const SizedBox(height: 12),
      if (report.busiestDay != null)
        Text(
          'Busiest day: ${report.busiestDay!.year}-'
          '${report.busiestDay!.month.toString().padLeft(2, '0')}-'
          '${report.busiestDay!.day.toString().padLeft(2, '0')} '
          '(${report.busiestDayRequests} requests)',
        ),
      if (report.busiestMonth != null)
        Text('Busiest month: ${months[report.busiestMonth! - 1]}'),
      if (report.peakHour != null)
        Text('Peak hour: ${report.peakHour!.toString().padLeft(2, '0')}:00'),
      Text(
        'Streamed ${report.streamedRequests} of ${report.requests} requests. '
        'Average wait ${report.averageWaitMs}ms, '
        'average total ${report.averageTotalMs}ms.',
      ),
      if (_includeCost && report.costByCurrency.isNotEmpty)
        Text(
          'Estimated cost: ${report.costByCurrency.entries.map((e) => '${e.key} ${e.value.toStringAsFixed(4)}').join(', ')}',
        ),
      const SizedBox(height: 16),
      Text('Monthly requests', style: theme.textTheme.titleMedium),
      const SizedBox(height: 8),
      for (var month = 0; month < 12; month++)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(
            children: <Widget>[
              SizedBox(width: 36, child: Text(months[month])),
              Expanded(
                child: LinearProgressIndicator(
                  value: maxMonthly == 0
                      ? 0
                      : report.monthlyRequests[month] / maxMonthly,
                  minHeight: 10,
                ),
              ),
              SizedBox(
                width: 110,
                child: Text(
                  '${report.monthlyRequests[month]} req, '
                  '${report.monthlyTokens[month]} tok',
                  textAlign: TextAlign.end,
                ),
              ),
            ],
          ),
        ),
      ranked('Top models', report.topModels),
      ranked('Top providers', report.topProviders),
      ranked('Top function types', report.topFunctionTypes),
    ];
  }
}
