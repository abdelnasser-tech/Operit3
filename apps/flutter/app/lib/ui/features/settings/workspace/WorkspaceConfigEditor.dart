// ignore_for_file: file_names

import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:operit_folder_access/operit_folder_access.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// App-private workspace used out of the box. Core maps this VFS address to
/// real writable app storage. It must never be opened as a native path:
/// /operitapp does not exist on the host filesystem, so dart:io reported it
/// read-only with errno 30.
const String appWorkspaceConfigDefaultPath = '/operitapp/workspaces/web';

/// Shared-storage workspace option on Android, through the sdcard mount.
const String downloadOperitWorkspacePath =
    '/virtual/android/sdcard/Download/Operit/web';

/// Reads one workspace config through Core. Null means no config yet.
typedef WorkspaceConfigReader = Future<String?> Function(String workspacePath);

/// Writes one workspace config through Core, returning the file address.
typedef WorkspaceConfigWriter =
    Future<String> Function(String workspacePath, String content);

/// Picks a folder and returns its mounted VFS address, or null on cancel.
typedef WorkspaceFolderPicker = Future<String?> Function();

/// Turns a workspace collection root into a real workspace folder, so the
/// editor never defaults to a bare root. A folder path passes through.
String defaultWorkspaceConfigPath(String workspaceRoot) {
  final root = workspaceRoot.trim().replaceAll(RegExp(r'/+$'), '');
  if (root.isEmpty || root == '/operitapp' || root == '/app') {
    return appWorkspaceConfigDefaultPath;
  }
  if (root.endsWith('/workspaces')) {
    return '$root/web';
  }
  return root;
}

const Set<String> _bareWorkspaceRoots = <String>{
  '',
  '/',
  '/operitapp',
  '/app',
  '/operitapp/workspaces',
  '/app/workspaces',
  '/virtual',
  '/mnt',
  '/virtual/android',
  '/mnt/android',
  '/virtual/android/root',
  '/mnt/android/root',
  '/virtual/android/sdcard',
  '/mnt/android/sdcard',
  '/sdcard',
  '/storage/emulated/0',
  '/virtual/linux',
  '/mnt/linux',
  '/virtual/macos',
  '/virtual/ios',
  '/virtual/ohos',
};

/// Returns a clear problem for a typed workspace path, or null when Core
/// can resolve it. Bare roots and typed SAF URIs are rejected here with a
/// fix, before any save is attempted.
String? workspaceConfigPathProblem(String path) {
  final text = path.trim();
  if (text.isEmpty) {
    return 'Enter a workspace folder, or use Pick folder.';
  }
  if (text.toLowerCase().startsWith('content://')) {
    return 'A content:// URI cannot be typed here. Use Pick folder so '
        'Android grants access to that folder (SAF).';
  }
  final normalized = text.replaceAll(RegExp(r'/+$'), '');
  if (_bareWorkspaceRoots.contains(normalized) ||
      RegExp(r'^/(virtual|mnt)/windows/[a-zA-Z]$').hasMatch(normalized)) {
    return '$text is a storage root, not a workspace folder. Add a folder '
        'name, for example $appWorkspaceConfigDefaultPath, or use Pick folder.';
  }
  final isWindowsDrive = RegExp(r'^[a-zA-Z]:[\\/]').hasMatch(text);
  if (!text.startsWith('/') && !isWindowsDrive) {
    return 'Use an absolute workspace path such as '
        '$appWorkspaceConfigDefaultPath, $downloadOperitWorkspacePath, '
        '/virtual/linux/home/user/project, or use Pick folder.';
  }
  return null;
}

/// Explains a load or save failure with the fix, instead of a raw errno.
String describeWorkspaceConfigError(Object error, String path) {
  final text = '$error';
  final lower = text.toLowerCase();
  if (lower.contains('errno = 30') ||
      lower.contains('read-only') ||
      lower.contains('readonly') ||
      lower.contains('permission denied') ||
      lower.contains('not writable') ||
      lower.contains('operation not permitted')) {
    return 'That folder is not writable: $path. Use the app workspace, '
        'a Download/Operit folder, or Pick folder to grant access (SAF). '
        'Details: $text';
  }
  if (lower.contains('not mounted') || lower.contains('unknown vfs root')) {
    return 'That location is not available on this device: $path. Use the '
        'app workspace or Pick folder. Details: $text';
  }
  return text;
}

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
    this.serverUnknownKeys = const <String, Object?>{},
    this.previewUnknownKeys = const <String, Object?>{},
    this.exportUnknownKeys = const <String, Object?>{},
    this.watchUnknownKeys = const <String, Object?>{},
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
    String textOf(Object? value, String fallback) =>
        value is String ? value : fallback;
    bool boolOf(Object? value, bool fallback) =>
        value is bool ? value : fallback;
    int intOf(Object? value, int fallback, int min, int max) =>
        value is num ? value.round().clamp(min, max) : fallback;
    Map<String, Object?> unknownIn(
      Map<String, Object?> section,
      Set<String> knownKeys,
    ) => <String, Object?>{
      for (final entry in section.entries)
        if (!knownKeys.contains(entry.key)) entry.key: entry.value,
    };
    return WorkspaceConfigData(
      projectType: textOf(json['projectType'], 'web'),
      title: textOf(json['title'], ''),
      description: textOf(json['description'], ''),
      serverEnabled: boolOf(server['enabled'], false),
      serverPort: intOf(server['port'], 8093, 1, 65535),
      serverAutoStart: boolOf(server['autoStart'], false),
      previewType: textOf(preview['type'], 'browser'),
      previewUrl: textOf(preview['url'], ''),
      showPreviewButton: boolOf(preview['showPreviewButton'], false),
      previewButtonLabel: textOf(preview['previewButtonLabel'], ''),
      commandsJson: const JsonEncoder.withIndent(
        '  ',
      ).convert(json['commands'] ?? const <Object?>[]),
      exportEnabled: boolOf(export['enabled'], true),
      watchEnabled: boolOf(watch['enabled'], true),
      watchMaxDepth: intOf(watch['maxDepth'], 3, 0, 32),
      watchMaxChangedFiles: intOf(watch['maxChangedFiles'], 80, 1, 10000),
      watchExclude: <String>[
        for (final entry
            in (watch['exclude'] is List
                ? watch['exclude'] as List
                : const <Object?>['.git', '.operit', '.backup', 'backup']))
          if (entry is String) entry,
      ],
      unknownKeys: unknownIn(json, known),
      serverUnknownKeys: unknownIn(server, const <String>{
        'enabled',
        'port',
        'autoStart',
      }),
      previewUnknownKeys: unknownIn(preview, const <String>{
        'type',
        'url',
        'showPreviewButton',
        'previewButtonLabel',
      }),
      exportUnknownKeys: unknownIn(export, const <String>{'enabled'}),
      watchUnknownKeys: unknownIn(watch, const <String>{
        'enabled',
        'maxDepth',
        'maxChangedFiles',
        'exclude',
      }),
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
  final Map<String, Object?> serverUnknownKeys;
  final Map<String, Object?> previewUnknownKeys;
  final Map<String, Object?> exportUnknownKeys;
  final Map<String, Object?> watchUnknownKeys;

  /// Keeps this config's edited fields and adopts every unknown key from
  /// an existing file, so saving without loading first cannot drop them.
  WorkspaceConfigData withUnknownKeysFrom(WorkspaceConfigData other) {
    return WorkspaceConfigData(
      projectType: projectType,
      title: title,
      description: description,
      serverEnabled: serverEnabled,
      serverPort: serverPort,
      serverAutoStart: serverAutoStart,
      previewType: previewType,
      previewUrl: previewUrl,
      showPreviewButton: showPreviewButton,
      previewButtonLabel: previewButtonLabel,
      commandsJson: commandsJson,
      exportEnabled: exportEnabled,
      watchEnabled: watchEnabled,
      watchMaxDepth: watchMaxDepth,
      watchMaxChangedFiles: watchMaxChangedFiles,
      watchExclude: watchExclude,
      unknownKeys: other.unknownKeys,
      serverUnknownKeys: other.serverUnknownKeys,
      previewUnknownKeys: other.previewUnknownKeys,
      exportUnknownKeys: other.exportUnknownKeys,
      watchUnknownKeys: other.watchUnknownKeys,
    );
  }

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
        ...serverUnknownKeys,
        'enabled': serverEnabled,
        'port': serverPort,
        'autoStart': serverAutoStart,
      },
      'preview': <String, Object?>{
        ...previewUnknownKeys,
        'type': previewType,
        'url': previewUrl,
        'showPreviewButton': showPreviewButton,
        'previewButtonLabel': previewButtonLabel,
      },
      'commands': commands,
      'export': <String, Object?>{
        ...exportUnknownKeys,
        'enabled': exportEnabled,
      },
      'watch': <String, Object?>{
        ...watchUnknownKeys,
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
      serverUnknownKeys: serverUnknownKeys,
      previewUnknownKeys: previewUnknownKeys,
      exportUnknownKeys: exportUnknownKeys,
      watchUnknownKeys: watchUnknownKeys,
    );
  }
}

class WorkspaceConfigEditor extends StatefulWidget {
  const WorkspaceConfigEditor({
    super.key,
    required this.workspaceRoot,
    this.clients,
    this.readConfig,
    this.writeConfig,
    this.pickFolder,
    this.autoLoad = true,
  });

  /// Workspace folder, or the workspace collection root. A collection
  /// root defaults to its web workspace, never to the bare root.
  final String workspaceRoot;
  final GeneratedCoreProxyClients? clients;
  final WorkspaceConfigReader? readConfig;
  final WorkspaceConfigWriter? writeConfig;
  final WorkspaceFolderPicker? pickFolder;
  final bool autoLoad;

  @override
  State<WorkspaceConfigEditor> createState() => _WorkspaceConfigEditorState();
}

class _WorkspaceConfigEditorState extends State<WorkspaceConfigEditor> {
  late final TextEditingController _path = TextEditingController(
    text: defaultWorkspaceConfigPath(widget.workspaceRoot),
  );
  WorkspaceConfigData _config = const WorkspaceConfigData();
  String? _status;
  String? _loadedPath;
  bool _busy = false;
  bool _showFixActions = false;

  GeneratedCoreProxyClients get _clients =>
      widget.clients ??
      const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  @override
  void initState() {
    super.initState();
    if (widget.autoLoad) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _load();
      });
    }
  }

  @override
  void dispose() {
    _path.dispose();
    super.dispose();
  }

  String get _workspacePath => _path.text.trim();

  Future<String?> _read(String path) =>
      widget.readConfig?.call(path) ??
      _clients.application.workspaceService().readWorkspaceConfigFile(
        workspacePath: path,
      );

  Future<String> _write(String path, String content) =>
      widget.writeConfig?.call(path, content) ??
      _clients.application.workspaceService().writeWorkspaceConfigFile(
        workspacePath: path,
        content: content,
      );

  /// System folder picker. On Android this is the SAF document tree
  /// picker; the granted folder is mounted in the VFS, so Core can read
  /// and write its .operit/config.json without a typed content:// URI.
  Future<String?> _pickFolder() async {
    if (widget.pickFolder != null) {
      return widget.pickFolder!();
    }
    final source = await OperitFolderAccess.pickWorkspaceDirectory();
    if (source == null) {
      return null;
    }
    return _clients.servicesFileSelectionService.mountDirectory(
      sourceJson: jsonEncode(<String, String>{
        'namespace': source.namespace,
        'backend': source.backend,
        'root': source.root,
        'name': source.name,
      }),
    );
  }

  void _fail(String message) {
    setState(() {
      _status = message;
      _showFixActions = true;
    });
  }

  Future<void> _load() async {
    final path = _workspacePath;
    final problem = workspaceConfigPathProblem(path);
    if (problem != null) {
      _fail(problem);
      return;
    }
    setState(() => _busy = true);
    try {
      final text = await _read(path);
      if (!mounted) return;
      setState(() {
        _loadedPath = path;
        _showFixActions = false;
        if (text == null) {
          _config = const WorkspaceConfigData();
          _status =
              'No config yet in $path. Saving creates .operit/config.json '
              'there with these defaults.';
        } else {
          _config = WorkspaceConfigData.fromJsonText(text);
          _status = 'Loaded $path/.operit/config.json';
        }
      });
    } catch (error) {
      if (mounted) {
        _fail(
          'Could not load config: '
          '${describeWorkspaceConfigError(error, path)}',
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save() async {
    final path = _workspacePath;
    final problem = workspaceConfigPathProblem(path);
    if (problem != null) {
      _fail(problem);
      return;
    }
    setState(() => _busy = true);
    try {
      var config = _config;
      if (_loadedPath != path) {
        // Never overwrite another workspace's config with this screen's
        // values: an existing config must be loaded first, and a read or
        // parse failure aborts the save instead of being swallowed.
        final existing = await _read(path);
        if (existing != null) {
          final parsed = WorkspaceConfigData.fromJsonText(existing);
          if (_loadedPath != null) {
            // Values on screen came from another workspace; never write
            // them over this one.
            throw StateError(
              'Load the existing config at $path before saving over it.',
            );
          }
          config = config.withUnknownKeysFrom(parsed);
        }
      }
      final saved = await _write(path, '${config.toJsonText()}\n');
      if (!mounted) return;
      setState(() {
        _config = config;
        _loadedPath = path;
        _showFixActions = false;
        _status = 'Saved $saved';
      });
    } catch (error) {
      if (mounted) {
        _fail(
          'Could not save config: '
          '${describeWorkspaceConfigError(error, path)}',
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _chooseFolder() async {
    setState(() => _busy = true);
    try {
      final picked = await _pickFolder();
      if (!mounted || picked == null || picked.trim().isEmpty) {
        return;
      }
      _path.text = picked.trim();
      _loadedPath = null;
    } catch (error) {
      if (mounted) {
        _fail(
          'Could not pick a folder: '
          '${describeWorkspaceConfigError(error, _workspacePath)}',
        );
      }
      return;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    await _load();
  }

  Future<void> _usePath(String path) async {
    _path.text = path;
    _loadedPath = null;
    await _load();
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
              'file workspace commands and preview read. Saving creates '
              'the folder and .operit if needed. Unknown keys are '
              'preserved.',
            ),
            TextField(
              controller: _path,
              decoration: const InputDecoration(
                labelText: 'Workspace path',
                helperText:
                    'App workspace, Download/Operit, a Linux mount such '
                    'as /virtual/linux/home/user/project, or a picked '
                    'folder. Never a bare storage root.',
                helperMaxLines: 3,
              ),
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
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
                OutlinedButton.icon(
                  onPressed: _busy ? null : _chooseFolder,
                  icon: const Icon(Icons.drive_folder_upload_outlined),
                  label: const Text('Pick folder'),
                ),
                TextButton(
                  onPressed: _busy
                      ? null
                      : () => _usePath(appWorkspaceConfigDefaultPath),
                  child: const Text('App workspace'),
                ),
                if (defaultTargetPlatform == TargetPlatform.android)
                  TextButton(
                    onPressed: _busy
                        ? null
                        : () => _usePath(downloadOperitWorkspacePath),
                    child: const Text('Download/Operit'),
                  ),
              ],
            ),
            if (_status != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(_status!),
              ),
            if (_showFixActions)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Wrap(
                  spacing: 8,
                  children: <Widget>[
                    TextButton.icon(
                      onPressed: _busy
                          ? null
                          : () => _usePath(appWorkspaceConfigDefaultPath),
                      icon: const Icon(Icons.home_outlined),
                      label: const Text('Use app workspace'),
                    ),
                    TextButton.icon(
                      onPressed: _busy ? null : _chooseFolder,
                      icon: const Icon(Icons.drive_folder_upload_outlined),
                      label: const Text('Pick a writable folder'),
                    ),
                  ],
                ),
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
