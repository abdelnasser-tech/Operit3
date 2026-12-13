// ignore_for_file: file_names

import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;

/// Workspace config editor for .operit/config.json, the file the
/// Rust workspace commands read (WorkspaceConfigReader). Fields and
/// defaults match that reader exactly: projectType web, server
/// disabled port 8093 autoStart off, preview type browser, export
/// enabled, watch enabled maxDepth 3 maxChangedFiles 80, excludes
/// .git, .operit, .backup, backup. Unknown keys in the file are
/// preserved on save.
class WorkspaceConfigData {
  const WorkspaceConfigData({
    this.projectType = 'web',
    this.title = '',
    this.description = '',
    this.serverEnabled = false,
    this.serverPort = 8093,
    this.serverAutoStart = false,
    this.previewType = 'browser',
    this.previewUrl = '',
    this.showPreviewButton = false,
    this.previewButtonLabel = '',
    this.commandsJson = '[]',
    this.exportEnabled = true,
    this.watchEnabled = true,
    this.watchMaxDepth = 3,
    this.watchMaxChangedFiles = 80,
    this.watchExclude = const <String>['.git', '.operit', '.backup', 'backup'],
    this.unknownKeys = const <String, Object?>{},
  });

  factory WorkspaceConfigData.fromJsonText(String text) {
    final decoded = jsonDecode(text);
    if (decoded is! Map) {
      throw const FormatException('Workspace config must be a JSON object.');
    }
    final json = Map<String, Object?>.from(decoded);
    Map<String, Object?> section(String name) {
      final value = json[name];
      return value is Map
          ? Map<String, Object?>.from(value)
          : const <String, Object?>{};
    }

    final server = section('server');
    final preview = section('preview');
    final export = section('export');
    final watch = section('watch');
    const known = <String>{
      'projectType',
      'title',
      'description',
      'server',
      'preview',
      'commands',
      'export',
      'watch',
    };
    return WorkspaceConfigData(
      projectType: json['projectType'] as String? ?? 'web',
      title: json['title'] as String? ?? '',
      description: json['description'] as String? ?? '',
      serverEnabled: server['enabled'] as bool? ?? false,
      serverPort: (server['port'] as num?)?.round().clamp(1, 65535) ?? 8093,
      serverAutoStart: server['autoStart'] as bool? ?? false,
      previewType: preview['type'] as String? ?? 'browser',
      previewUrl: preview['url'] as String? ?? '',
      showPreviewButton: preview['showPreviewButton'] as bool? ?? false,
      previewButtonLabel: preview['previewButtonLabel'] as String? ?? '',
      commandsJson: const JsonEncoder.withIndent(
        '  ',
      ).convert(json['commands'] ?? const <Object?>[]),
      exportEnabled: export['enabled'] as bool? ?? true,
      watchEnabled: watch['enabled'] as bool? ?? true,
      watchMaxDepth: (watch['maxDepth'] as num?)?.round().clamp(0, 32) ?? 3,
      watchMaxChangedFiles:
          (watch['maxChangedFiles'] as num?)?.round().clamp(1, 10000) ?? 80,
      watchExclude: <String>[
        for (final entry
            in (watch['exclude'] as List? ??
                const <Object?>['.git', '.operit', '.backup', 'backup']))
          if (entry is String) entry,
      ],
      unknownKeys: <String, Object?>{
        for (final entry in json.entries)
          if (!known.contains(entry.key)) entry.key: entry.value,
      },
    );
  }

  final String projectType;
  final String title;
  final String description;
  final bool serverEnabled;
  final int serverPort;
  final bool serverAutoStart;
  final String previewType;
  final String previewUrl;
  final bool showPreviewButton;
  final String previewButtonLabel;
  final String commandsJson;
  final bool exportEnabled;
  final bool watchEnabled;
  final int watchMaxDepth;
  final int watchMaxChangedFiles;
  final List<String> watchExclude;
  final Map<String, Object?> unknownKeys;

  /// Validates and encodes. Throws FormatException with a readable
  /// message on an invalid port or commands JSON that is not a list
  /// of objects with id and label, matching the Rust CommandConfig.
  String toJsonText() {
    if (serverPort < 1 || serverPort > 65535) {
      throw const FormatException('Server port must be 1 to 65535.');
    }
    final Object? commands;
    try {
      commands = jsonDecode(commandsJson);
    } on FormatException {
      throw const FormatException('Commands must be valid JSON.');
    }
    if (commands is! List) {
      throw const FormatException('Commands must be a JSON list.');
    }
    for (final command in commands) {
      if (command is! Map ||
          command['id'] is! String ||
          (command['id'] as String).isEmpty ||
          command['label'] is! String ||
          (command['label'] as String).isEmpty) {
        throw const FormatException(
          'Each command needs a non-empty id and label.',
        );
      }
    }
    return const JsonEncoder.withIndent('  ').convert(<String, Object?>{
      ...unknownKeys,
      'projectType': projectType,
      if (title.isNotEmpty) 'title': title,
      if (description.isNotEmpty) 'description': description,
      'server': <String, Object?>{
        'enabled': serverEnabled,
        'port': serverPort,
        'autoStart': serverAutoStart,
      },
      'preview': <String, Object?>{
        'type': previewType,
        'url': previewUrl,
        'showPreviewButton': showPreviewButton,
        'previewButtonLabel': previewButtonLabel,
      },
      'commands': commands,
      'export': <String, Object?>{'enabled': exportEnabled},
      'watch': <String, Object?>{
        'enabled': watchEnabled,
        'maxDepth': watchMaxDepth,
        'maxChangedFiles': watchMaxChangedFiles,
        'exclude': watchExclude,
      },
    });
  }

  WorkspaceConfigData copyWith({
    String? projectType,
    String? title,
    String? description,
    bool? serverEnabled,
    int? serverPort,
    bool? serverAutoStart,
    String? previewType,
    String? previewUrl,
    bool? showPreviewButton,
    String? previewButtonLabel,
    String? commandsJson,
    bool? exportEnabled,
    bool? watchEnabled,
    int? watchMaxDepth,
    int? watchMaxChangedFiles,
    List<String>? watchExclude,
  }) {
    return WorkspaceConfigData(
      projectType: projectType ?? this.projectType,
      title: title ?? this.title,
      description: description ?? this.description,
      serverEnabled: serverEnabled ?? this.serverEnabled,
      serverPort: serverPort ?? this.serverPort,
      serverAutoStart: serverAutoStart ?? this.serverAutoStart,
      previewType: previewType ?? this.previewType,
      previewUrl: previewUrl ?? this.previewUrl,
      showPreviewButton: showPreviewButton ?? this.showPreviewButton,
      previewButtonLabel: previewButtonLabel ?? this.previewButtonLabel,
      commandsJson: commandsJson ?? this.commandsJson,
      exportEnabled: exportEnabled ?? this.exportEnabled,
      watchEnabled: watchEnabled ?? this.watchEnabled,
      watchMaxDepth: watchMaxDepth ?? this.watchMaxDepth,
      watchMaxChangedFiles: watchMaxChangedFiles ?? this.watchMaxChangedFiles,
      watchExclude: watchExclude ?? this.watchExclude,
      unknownKeys: unknownKeys,
    );
  }
}

class WorkspaceConfigEditor extends StatefulWidget {
  const WorkspaceConfigEditor({super.key, required this.workspaceRoot});

  final String workspaceRoot;

  @override
  State<WorkspaceConfigEditor> createState() => _WorkspaceConfigEditorState();
}

class _WorkspaceConfigEditorState extends State<WorkspaceConfigEditor> {
  late final TextEditingController _path = TextEditingController(
    text: widget.workspaceRoot,
  );
  WorkspaceConfigData _config = const WorkspaceConfigData();
  String? _status;
  bool _busy = false;

  @override
  void dispose() {
    _path.dispose();
    super.dispose();
  }

  File get _file => File(p.join(_path.text.trim(), '.operit', 'config.json'));

  Future<void> _load() async {
    setState(() => _busy = true);
    try {
      if (await _file.exists()) {
        final text = await _file.readAsString();
        setState(() {
          _config = WorkspaceConfigData.fromJsonText(text);
          _status = 'Loaded ${_file.path}';
        });
      } else {
        setState(() {
          _config = const WorkspaceConfigData();
          _status =
              'No config yet at ${_file.path}. Saving creates it with these defaults.';
        });
      }
    } catch (error) {
      setState(() => _status = 'Could not load config: $error');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    try {
      final text = _config.toJsonText();
      await _file.parent.create(recursive: true);
      await _file.writeAsString('$text\n');
      setState(() => _status = 'Saved ${_file.path}');
    } catch (error) {
      setState(() => _status = 'Could not save config: $error');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _switch(
    String title,
    String help,
    bool value,
    ValueChanged<bool> onChanged,
  ) {
    return SwitchListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      title: Text(title),
      subtitle: Text(help),
      value: value,
      onChanged: onChanged,
    );
  }

  Widget _text(
    String title,
    String help,
    String value,
    ValueChanged<String> onChanged, {
    int maxLines = 1,
  }) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: TextFormField(
        key: ValueKey<String>('$title:$value'),
        initialValue: value,
        maxLines: maxLines,
        decoration: InputDecoration(
          labelText: title,
          helperText: help,
          helperMaxLines: 3,
        ),
        onChanged: onChanged,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              'Workspace config editor',
              style: Theme.of(context).textTheme.titleSmall,
            ),
            const Text(
              'Edits .operit/config.json in the workspace below, the '
              'file workspace commands and preview read. Unknown keys '
              'are preserved.',
            ),
            TextField(
              controller: _path,
              decoration: const InputDecoration(
                labelText: 'Workspace path',
                helperText: 'Folder containing the .operit directory.',
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              children: <Widget>[
                OutlinedButton.icon(
                  onPressed: _busy ? null : _load,
                  icon: const Icon(Icons.folder_open_outlined),
                  label: const Text('Load'),
                ),
                FilledButton.icon(
                  onPressed: _busy ? null : _save,
                  icon: const Icon(Icons.save_outlined),
                  label: const Text('Save config'),
                ),
              ],
            ),
            if (_status != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(_status!),
              ),
            _text(
              'Project type',
              'Default web.',
              _config.projectType,
              (value) => _config = _config.copyWith(projectType: value),
            ),
            _text(
              'Title',
              'Workspace title. Blank omits it.',
              _config.title,
              (value) => _config = _config.copyWith(title: value),
            ),
            _text(
              'Description',
              'Workspace description. Blank omits it.',
              _config.description,
              (value) => _config = _config.copyWith(description: value),
            ),
            _switch(
              'Server enabled',
              'Run the workspace preview server.',
              _config.serverEnabled,
              (value) => setState(
                () => _config = _config.copyWith(serverEnabled: value),
              ),
            ),
            _text(
              'Server port',
              '1 to 65535. Default 8093.',
              '${_config.serverPort}',
              (value) => _config = _config.copyWith(
                serverPort: int.tryParse(value.trim()) ?? 0,
              ),
            ),
            _switch(
              'Server auto-start',
              'Start the server when the workspace opens.',
              _config.serverAutoStart,
              (value) => setState(
                () => _config = _config.copyWith(serverAutoStart: value),
              ),
            ),
            _text(
              'Preview type',
              'Default browser.',
              _config.previewType,
              (value) => _config = _config.copyWith(previewType: value),
            ),
            _text(
              'Preview URL',
              'URL the preview opens. Blank uses the server.',
              _config.previewUrl,
              (value) => _config = _config.copyWith(previewUrl: value),
            ),
            _switch(
              'Show preview button',
              'Show the preview button in the workspace.',
              _config.showPreviewButton,
              (value) => setState(
                () => _config = _config.copyWith(showPreviewButton: value),
              ),
            ),
            _text(
              'Preview button label',
              'Label for the preview button.',
              _config.previewButtonLabel,
              (value) => _config = _config.copyWith(previewButtonLabel: value),
            ),
            _text(
              'Commands JSON',
              'List of commands, each with id and label, plus optional command, tool, toolParameters, workingDir, shell, usesDedicatedSession, and sessionTitle.',
              _config.commandsJson,
              (value) => _config = _config.copyWith(commandsJson: value),
              maxLines: 6,
            ),
            _switch(
              'Export enabled',
              'Allow exporting this workspace. Default on.',
              _config.exportEnabled,
              (value) => setState(
                () => _config = _config.copyWith(exportEnabled: value),
              ),
            ),
            _switch(
              'Watch enabled',
              'Watch the workspace for file changes. Default on.',
              _config.watchEnabled,
              (value) => setState(
                () => _config = _config.copyWith(watchEnabled: value),
              ),
            ),
            _text(
              'Watch max depth',
              '0 to 32. Default 3.',
              '${_config.watchMaxDepth}',
              (value) => _config = _config.copyWith(
                watchMaxDepth: int.tryParse(value.trim()) ?? 3,
              ),
            ),
            _text(
              'Watch max changed files',
              '1 to 10000. Default 80.',
              '${_config.watchMaxChangedFiles}',
              (value) => _config = _config.copyWith(
                watchMaxChangedFiles: int.tryParse(value.trim()) ?? 80,
              ),
            ),
            _text(
              'Watch excludes',
              'One path per line. Defaults .git, .operit, .backup, backup.',
              _config.watchExclude.join('\n'),
              (value) => _config = _config.copyWith(
                watchExclude: value
                    .split('\n')
                    .map((line) => line.trim())
                    .where((line) => line.isNotEmpty)
                    .toList(),
              ),
              maxLines: 4,
            ),
          ],
        ),
      ),
    );
  }
}
