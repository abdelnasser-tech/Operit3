// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';

import '../utils/MCPProjectDeployer.dart';

/// MCP deployer UI, ported from Operit 1 MCPDeployConfirmDialog,
/// MCPDeployProgressDialog, and MCPEnvironmentVariablesDialog:
/// pick or type a project folder, analyze it, review and edit the
/// detected command, arguments, and environment variables, preview
/// the generated configuration, then deploy and optionally start.
/// Every field here lands in the saved server configuration.
class MCPDeployPane extends StatefulWidget {
  const MCPDeployPane({
    super.key,
    required this.enabled,
    required this.onDeploy,
  });

  final bool enabled;

  /// Merges the generated config and applies the start choice.
  final Future<void> Function(String jsonConfig, bool startAfterDeploy)
  onDeploy;

  @override
  State<MCPDeployPane> createState() => MCPDeployPaneState();
}

class MCPDeployPaneState extends State<MCPDeployPane> {
  final _formKey = GlobalKey<FormState>();
  final _folderController = TextEditingController();
  final _serverIdController = TextEditingController();
  final _commandController = TextEditingController();
  final _argsController = TextEditingController();
  final _envController = TextEditingController();
  final _autoApproveController = TextEditingController();

  McpProjectAnalysis? _analysis;
  bool _analyzing = false;
  bool _disabled = false;
  bool _startAfterDeploy = true;
  String? _error;

  @override
  void dispose() {
    _folderController.dispose();
    _serverIdController.dispose();
    _commandController.dispose();
    _argsController.dispose();
    _envController.dispose();
    _autoApproveController.dispose();
    super.dispose();
  }

  Future<void> _pickFolder() async {
    final path = await getDirectoryPath();
    if (path != null && mounted) {
      setState(() => _folderController.text = path);
      await _analyze();
    }
  }

  Future<void> _analyze() async {
    setState(() {
      _analyzing = true;
      _error = null;
    });
    try {
      final analysis = await analyzeMcpProject(_folderController.text);
      if (!mounted) return;
      setState(() {
        _analysis = analysis;
        _serverIdController.text = analysis.suggestedServerId;
        _commandController.text = analysis.command;
        _argsController.text = analysis.args.join('\n');
        final envLines = <String>[
          if (analysis.type == McpProjectType.python)
            'PYTHONPATH=${analysis.directory}',
          for (final key in analysis.envKeys)
            if (key != 'PYTHONPATH') '$key=',
        ];
        _envController.text = envLines.join('\n');
      });
    } catch (error) {
      if (mounted) {
        setState(() {
          _analysis = null;
          _error = '$error';
        });
      }
    } finally {
      if (mounted) setState(() => _analyzing = false);
    }
  }

  /// Fills the form from the README mcpServers example the analyzer
  /// found, so a documented config wins over detection when the
  /// user chooses it.
  void _useReadmeExample() {
    final example = _analysis?.configExample;
    if (example == null) return;
    try {
      final decoded = jsonDecode(example) as Map;
      final servers = decoded['mcpServers'] as Map;
      final entry = servers.entries.first;
      final server = entry.value as Map;
      setState(() {
        _serverIdController.text = '${entry.key}';
        _commandController.text = '${server['command'] ?? ''}';
        final args = server['args'];
        _argsController.text = args is List
            ? args.map((arg) => '$arg').join('\n')
            : '';
        final env = server['env'];
        _envController.text = env is Map
            ? env.entries.map((e) => '${e.key}=${e.value}').join('\n')
            : '';
        final autoApprove = server['autoApprove'];
        _autoApproveController.text = autoApprove is List
            ? autoApprove.map((tool) => '$tool').join('\n')
            : '';
        _disabled = server['disabled'] == true;
        _error = null;
      });
    } catch (error) {
      setState(() => _error = 'Could not read the README example: $error');
    }
  }

  String? _previewJson() {
    try {
      return buildMcpDeployConfig(
        serverId: _serverIdController.text,
        command: _commandController.text,
        args: _argsController.text.split('\n'),
        env: parseMcpEnvLines(_envController.text),
        autoApprove: _autoApproveController.text.split('\n'),
        disabled: _disabled,
      );
    } catch (_) {
      return null;
    }
  }

  /// Validates the form and hands the generated config to the
  /// dialog, which merges it on this device and starts the server
  /// when that option is on.
  Future<void> deploy() async {
    if (_analysis == null) {
      setState(() => _error = 'Analyze a project folder first.');
      return;
    }
    if (!_formKey.currentState!.validate()) return;
    final String jsonConfig;
    try {
      jsonConfig = buildMcpDeployConfig(
        serverId: _serverIdController.text,
        command: _commandController.text,
        args: _argsController.text.split('\n'),
        env: parseMcpEnvLines(_envController.text),
        autoApprove: _autoApproveController.text.split('\n'),
        disabled: _disabled,
      );
    } on FormatException catch (error) {
      setState(() => _error = error.message);
      return;
    }
    await widget.onDeploy(jsonConfig, _startAfterDeploy && !_disabled);
  }

  String? _required(String? value) =>
      value == null || value.trim().isEmpty ? 'Required' : null;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final analysis = _analysis;
    final preview = analysis == null ? null : _previewJson();
    return Form(
      key: _formKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          TextFormField(
            controller: _folderController,
            enabled: widget.enabled && !_analyzing,
            decoration: const InputDecoration(
              labelText: 'Project folder',
              hintText: '/storage/emulated/0/... or a workspace path',
              prefixIcon: Icon(Icons.folder_outlined),
            ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: <Widget>[
              OutlinedButton.icon(
                onPressed: widget.enabled && !_analyzing
                    ? () => unawaited(_pickFolder())
                    : null,
                icon: const Icon(Icons.folder_open_outlined, size: 18),
                label: const Text('Choose folder'),
              ),
              FilledButton.tonalIcon(
                onPressed: widget.enabled && !_analyzing
                    ? () => unawaited(_analyze())
                    : null,
                icon: _analyzing
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.search_outlined, size: 18),
                label: const Text('Analyze project'),
              ),
            ],
          ),
          if (_error != null) ...<Widget>[
            const SizedBox(height: 8),
            Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
          ],
          if (analysis != null) ...<Widget>[
            const SizedBox(height: 12),
            Text(
              'Detected: ${analysis.typeLabel}'
              '${analysis.markers.isEmpty ? '' : ' (${analysis.markers.join(', ')})'}',
              style: theme.textTheme.titleSmall,
            ),
            for (final warning in analysis.warnings)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  warning,
                  style: TextStyle(color: theme.colorScheme.error),
                ),
              ),
            if (analysis.configExample != null)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: widget.enabled ? _useReadmeExample : null,
                  icon: const Icon(Icons.description_outlined, size: 18),
                  label: const Text('Use README config example'),
                ),
              ),
            const SizedBox(height: 8),
            TextFormField(
              controller: _serverIdController,
              enabled: widget.enabled,
              decoration: const InputDecoration(
                labelText: 'Service ID',
                prefixIcon: Icon(Icons.tag),
              ),
              validator: _required,
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _commandController,
              enabled: widget.enabled,
              decoration: const InputDecoration(
                labelText: 'Command',
                prefixIcon: Icon(Icons.terminal_outlined),
              ),
              validator: _required,
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _argsController,
              enabled: widget.enabled,
              minLines: 2,
              maxLines: 4,
              decoration: const InputDecoration(
                labelText: 'Arguments',
                helperText: 'One argument per line',
                alignLabelWithHint: true,
              ),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _envController,
              enabled: widget.enabled,
              minLines: 2,
              maxLines: 6,
              decoration: const InputDecoration(
                labelText: 'Environment variables',
                helperText:
                    'One per line, format: KEY=value. '
                    'Names from .env.example are prefilled empty.',
                alignLabelWithHint: true,
              ),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _autoApproveController,
              enabled: widget.enabled,
              minLines: 1,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Auto-approve tools',
                helperText: 'One tool name per line, empty asks first',
                alignLabelWithHint: true,
              ),
              onChanged: (_) => setState(() {}),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Start after deploy'),
              value: _startAfterDeploy,
              onChanged: widget.enabled
                  ? (value) => setState(() => _startAfterDeploy = value)
                  : null,
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Deploy disabled'),
              subtitle: const Text(
                'Save the configuration without enabling the server.',
              ),
              value: _disabled,
              onChanged: widget.enabled
                  ? (value) => setState(() => _disabled = value)
                  : null,
            ),
            if (preview != null) ...<Widget>[
              const SizedBox(height: 8),
              Text('Configuration preview', style: theme.textTheme.titleSmall),
              const SizedBox(height: 4),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: theme.colorScheme.surfaceContainerHigh,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: SelectableText(
                  preview,
                  style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }
}
