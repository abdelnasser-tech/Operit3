// ignore_for_file: file_names

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../../../../l10n/generated/app_localizations.dart';
import '../../../../../../common/layout/SystemBottomInset.dart';

/// DevTools for the current page, ported from the Operit 1 and
/// AndroidHarness overflow menu: page info, console capture, network
/// resources, storage, and a JavaScript console with run and copy.
/// Everything reads the live page through the same evaluate channel the
/// agent browser tools use, so there are no dead panels.
class WorkspaceBrowserDevToolsSheet extends StatefulWidget {
  const WorkspaceBrowserDevToolsSheet({
    super.key,
    required this.evaluateValue,
    required this.pageUrl,
    required this.pageTitle,
  });

  final Future<Object?> Function(String script) evaluateValue;
  final String pageUrl;
  final String pageTitle;

  @override
  State<WorkspaceBrowserDevToolsSheet> createState() =>
      _WorkspaceBrowserDevToolsSheetState();
}

class _WorkspaceBrowserDevToolsSheetState
    extends State<WorkspaceBrowserDevToolsSheet> {
  final TextEditingController _consoleController = TextEditingController();
  String _output = '';
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _run(_infoScript, replace: true);
  }

  @override
  void dispose() {
    _consoleController.dispose();
    super.dispose();
  }

  static const String _infoScript = r'''
(function(){
  function keys(storage){try{return Object.keys(storage);}catch(e){return ['<blocked>'];}}
  return JSON.stringify({
    title: document.title,
    url: location.href,
    readyState: document.readyState,
    viewport: window.innerWidth + 'x' + window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
    userAgent: navigator.userAgent,
    elements: document.getElementsByTagName('*').length,
    scripts: document.scripts.length,
    images: document.images.length,
    links: document.links.length,
    cookies: document.cookie ? document.cookie.split(';').map(function(c){return c.trim().split('=')[0];}) : [],
    localStorageKeys: keys(window.localStorage),
    sessionStorageKeys: keys(window.sessionStorage)
  }, null, 2);
})()
''';

  static const String _consoleScript = r'''
(function(){
  if (!window.__operitConsoleCapture) {
    window.__operitConsoleCapture = [];
    ['log','info','warn','error','debug'].forEach(function(level){
      var original = console[level];
      console[level] = function(){
        try {
          window.__operitConsoleCapture.push(level + ': ' + Array.prototype.map.call(arguments, function(a){
            try { return typeof a === 'string' ? a : JSON.stringify(a); } catch(e) { return String(a); }
          }).join(' '));
          if (window.__operitConsoleCapture.length > 300) window.__operitConsoleCapture.shift();
        } catch(e) {}
        return original.apply(console, arguments);
      };
    });
    window.addEventListener('error', function(event){
      window.__operitConsoleCapture.push('error: ' + (event.message || event.type));
    });
  }
  return JSON.stringify(window.__operitConsoleCapture.slice(-100), null, 2);
})()
''';

  static const String _networkScript = r'''
(function(){
  var entries = performance.getEntriesByType('resource').slice(-100).map(function(entry){
    return {
      name: entry.name,
      type: entry.initiatorType,
      durationMs: Math.round(entry.duration),
      transferSize: entry.transferSize || 0
    };
  });
  var nav = performance.getEntriesByType('navigation')[0];
  return JSON.stringify({
    navigation: nav ? {
      durationMs: Math.round(nav.duration),
      domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd),
      loadMs: Math.round(nav.loadEventEnd),
      transferSize: nav.transferSize || 0
    } : null,
    resources: entries
  }, null, 2);
})()
''';

  static const String _domScript = r'''
(function(){
  var html = document.documentElement ? document.documentElement.outerHTML : '';
  return JSON.stringify(html.slice(0, 20000));
})()
''';

  Future<void> _run(String script, {bool replace = false}) async {
    if (_busy) {
      return;
    }
    setState(() => _busy = true);
    try {
      final value = await widget.evaluateValue(script);
      final text = switch (value) {
        final String s => _pretty(s),
        null => 'null',
        _ => const JsonEncoder.withIndent('  ').convert(value),
      };
      if (mounted) {
        setState(() => _output = replace ? text : '$_output\n$text');
      }
    } catch (error) {
      if (mounted) {
        setState(() => _output = 'Error: $error');
      }
    } finally {
      if (mounted) {
        setState(() => _busy = false);
      }
    }
  }

  String _pretty(String text) {
    try {
      final decoded = jsonDecode(text);
      if (decoded is String) {
        return decoded;
      }
      return const JsonEncoder.withIndent('  ').convert(decoded);
    } catch (_) {
      return text;
    }
  }

  Future<void> _runConsole() async {
    final code = _consoleController.text.trim();
    if (code.isEmpty) {
      return;
    }
    final script =
        '(function(){try{var value=eval(${jsonEncode(code)});'
        'return JSON.stringify(value===undefined?"undefined":value,null,2);}'
        'catch(e){return JSON.stringify("Error: "+e);}})()';
    await _run(script, replace: true);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final l10n = AppLocalizations.of(context)!;
    // The sheet route clears the navigation bar; this clears the
    // keyboard, so the console row stays visible while typing.
    return NavBarSafePadding(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              children: <Widget>[
                Icon(
                  Icons.developer_mode_outlined,
                  size: 20,
                  color: colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    l10n.browserDevTools,
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: l10n.browserCopyLink,
                  onPressed: _output.isEmpty
                      ? null
                      : () => Clipboard.setData(ClipboardData(text: _output)),
                  icon: const Icon(Icons.copy_outlined, size: 19),
                ),
              ],
            ),
            Text(
              widget.pageTitle.trim().isEmpty
                  ? widget.pageUrl
                  : '${widget.pageTitle}\n${widget.pageUrl}',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall?.copyWith(
                color: colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: <Widget>[
                _DevToolsChip(
                  label: 'Page info',
                  icon: Icons.info_outline,
                  onPressed: () => _run(_infoScript, replace: true),
                ),
                _DevToolsChip(
                  label: 'Console',
                  icon: Icons.terminal_outlined,
                  onPressed: () => _run(_consoleScript, replace: true),
                ),
                _DevToolsChip(
                  label: 'Network',
                  icon: Icons.network_check_outlined,
                  onPressed: () => _run(_networkScript, replace: true),
                ),
                _DevToolsChip(
                  label: 'DOM',
                  icon: Icons.code_outlined,
                  onPressed: () => _run(_domScript, replace: true),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(
              l10n.browserDevToolsCaptureNote,
              style: theme.textTheme.bodySmall?.copyWith(
                color: colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 8),
            Container(
              constraints: const BoxConstraints(maxHeight: 280),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: colorScheme.surfaceContainerHigh,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: colorScheme.outlineVariant),
              ),
              child: _busy && _output.isEmpty
                  ? const Center(child: CircularProgressIndicator())
                  : SingleChildScrollView(
                      child: SelectableText(
                        _output,
                        style: theme.textTheme.bodySmall?.copyWith(
                          fontFamily: 'monospace',
                          color: colorScheme.onSurface,
                        ),
                      ),
                    ),
            ),
            const SizedBox(height: 10),
            Row(
              children: <Widget>[
                Expanded(
                  child: TextField(
                    controller: _consoleController,
                    autocorrect: false,
                    enableSuggestions: false,
                    textInputAction: TextInputAction.go,
                    onSubmitted: (_) => _runConsole(),
                    decoration: InputDecoration(
                      isDense: true,
                      hintText: l10n.browserDevToolsConsoleHint,
                      prefixIcon: const Icon(Icons.chevron_right, size: 18),
                      filled: true,
                      fillColor: colorScheme.surfaceContainerHigh,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(24),
                        borderSide: BorderSide(
                          color: colorScheme.outlineVariant,
                        ),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(24),
                        borderSide: BorderSide(
                          color: colorScheme.outlineVariant,
                        ),
                      ),
                      focusedBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(24),
                        borderSide: BorderSide(
                          color: colorScheme.primary,
                          width: 1.6,
                        ),
                      ),
                    ),
                    style: theme.textTheme.bodyMedium?.copyWith(
                      fontFamily: 'monospace',
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: _busy ? null : _runConsole,
                  child: Text(l10n.browserDevToolsRun),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _DevToolsChip extends StatelessWidget {
  const _DevToolsChip({
    required this.label,
    required this.icon,
    required this.onPressed,
  });

  final String label;
  final IconData icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return ActionChip(
      avatar: Icon(icon, size: 16),
      label: Text(label),
      onPressed: onPressed,
      visualDensity: VisualDensity.compact,
    );
  }
}
