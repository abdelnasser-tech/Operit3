// ignore_for_file: file_names

import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../../../../../../core/browser/BrowserDiagnostics.dart';

/// One-tap browser diagnostics: shows which build and which browser
/// provider is actually on screen, copies it, or shares it as a file.
/// This exists because a device-only plugin also titled "Browser"
/// rendered a white address bar that looked like the built-in browser
/// had not updated. The build head in the menu and in this sheet makes
/// a single screenshot prove which build and provider are active.
class WorkspaceBrowserDiagnosticsSheet extends StatefulWidget {
  const WorkspaceBrowserDiagnosticsSheet({
    super.key,
    this.extraLines = const <String>[],
  });

  final List<String> extraLines;

  @override
  State<WorkspaceBrowserDiagnosticsSheet> createState() =>
      _WorkspaceBrowserDiagnosticsSheetState();
}

class _WorkspaceBrowserDiagnosticsSheetState
    extends State<WorkspaceBrowserDiagnosticsSheet> {
  // Provider and build identity are known synchronously; the async
  // pass only fills in package name and version when they resolve.
  late String _report = BrowserDiagnostics.buildReportSync(
    extraLines: widget.extraLines,
  );
  String _status = '';

  @override
  void initState() {
    super.initState();
    BrowserDiagnostics.buildReport(extraLines: widget.extraLines).then((
      report,
    ) {
      if (mounted) {
        setState(() => _report = report);
      }
    });
  }

  Future<void> _copy(String report) async {
    await Clipboard.setData(ClipboardData(text: report));
    if (mounted) {
      setState(() => _status = 'Copied. Paste it in chat.');
    }
  }

  Future<void> _shareFile(String report) async {
    try {
      final dir = await getApplicationDocumentsDirectory();
      final file = File(
        '${dir.path}/operit3-browser-diagnostics-'
        '${BrowserDiagnostics.buildHeadShort}.txt',
      );
      await file.writeAsString(report, encoding: utf8);
      await SharePlus.instance.share(
        ShareParams(
          files: <XFile>[XFile(file.path, mimeType: 'text/plain')],
          subject: 'Operit 3 browser diagnostics',
          text: report,
        ),
      );
      if (mounted) {
        setState(() => _status = 'Saved to ${file.path} and shared.');
      }
    } catch (error) {
      if (mounted) {
        setState(() => _status = 'Share failed: $error. Use Copy instead.');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return Material(
      color: colorScheme.surface,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        child: Builder(
          builder: (context) {
            final report = _report;
            return Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Row(
                  children: <Widget>[
                    Icon(Icons.bug_report_outlined, color: colorScheme.primary),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Browser diagnostics',
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                    ),
                    Text(
                      BrowserDiagnostics.buildHeadShort,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: colorScheme.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  'If the browser looks wrong, share this file. It proves '
                  'the installed build and whether the built-in browser '
                  'or a plugin screen is active.',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: colorScheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 10),
                Container(
                  width: double.infinity,
                  constraints: const BoxConstraints(maxHeight: 320),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: colorScheme.surfaceContainerHigh,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: colorScheme.outlineVariant),
                  ),
                  child: SingleChildScrollView(
                    child: SelectableText(
                      report,
                      style: const TextStyle(
                        fontFamily: 'monospace',
                        fontSize: 12,
                        height: 1.35,
                      ),
                    ),
                  ),
                ),
                if (_status.isNotEmpty) ...<Widget>[
                  const SizedBox(height: 8),
                  Text(
                    _status,
                    style: Theme.of(
                      context,
                    ).textTheme.bodySmall?.copyWith(color: colorScheme.primary),
                  ),
                ],
                const SizedBox(height: 12),
                Row(
                  children: <Widget>[
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: () => _shareFile(report),
                        icon: const Icon(Icons.share_outlined),
                        label: const Text('Share diagnostics file'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton.icon(
                      onPressed: () => _copy(report),
                      icon: const Icon(Icons.copy_outlined),
                      label: const Text('Copy'),
                    ),
                  ],
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}
