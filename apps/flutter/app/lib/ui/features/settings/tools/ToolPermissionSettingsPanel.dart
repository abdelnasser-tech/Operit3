// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../../../common/components/M3LoadingIndicator.dart';

/// Per-tool permission settings.
///
/// Lists every built-in tool (plus any package or MCP tool that already
/// has a stored override) with an Allow / Ask / Forbid control. The
/// override is enforced in the Rust tool execution preflight, ahead of
/// the global AI permission mode: Forbid blocks the tool without asking,
/// Allow runs it without the global approval prompt (the workspace file
/// boundary still applies), and Ask always asks first. A tool with no
/// override follows the global mode and is shown as Ask, the neutral
/// default.
class ToolPermissionSettingsPanel extends StatefulWidget {
  const ToolPermissionSettingsPanel({super.key, GeneratedCoreProxyClients? clients})
    : clients =
          clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  final GeneratedCoreProxyClients clients;

  @override
  State<ToolPermissionSettingsPanel> createState() =>
      _ToolPermissionSettingsPanelState();
}

class _ToolPermissionSettingsPanelState
    extends State<ToolPermissionSettingsPanel> {
  Future<_ToolPermissionData>? _future;
  final _searchController = TextEditingController();
  String _query = '';
  bool _resetting = false;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<_ToolPermissionData> _load() async {
    final permissions = widget.clients.permissionsToolPermissionSystem;
    final tools = await permissions.listBuiltinToolNames();
    final overrides = await permissions.getToolPermissionOverrides();
    final mode = await permissions.getAiPermissionMode();
    final names = <String>{...tools, ...overrides.keys}.toList()..sort();
    return _ToolPermissionData(
      mode: mode,
      toolNames: names,
      overrides: overrides,
    );
  }

  void _reload() {
    setState(() {
      _future = _load();
    });
  }

  Future<void> _setPermission(String toolName, core_proxy.ToolPermission permission) async {
    try {
      await widget.clients.permissionsToolPermissionSystem.setToolPermission(
        toolName: toolName,
        permission: permission,
      );
      _reload();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(content: Text('Could not save $toolName: $error')),
          );
      }
    }
  }

  Future<void> _resetAll() async {
    if (_resetting) return;
    setState(() => _resetting = true);
    try {
      await widget.clients.permissionsToolPermissionSystem
          .resetToolPermissionOverrides();
      _reload();
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(
            SnackBar(content: Text('Could not reset permissions: $error')),
          );
      }
    } finally {
      if (mounted) {
        setState(() => _resetting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<_ToolPermissionData>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          // A failed load falls back to an error card with retry instead
          // of crashing the settings screen.
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
            children: <Widget>[
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      const Text(
                        'Could not load tool permissions',
                        style: TextStyle(fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 8),
                      Text('${snapshot.error}'),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: _reload,
                        child: const Text('Retry'),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          );
        }
        final data = snapshot.data;
        if (data == null) {
          return const M3LoadingPane();
        }
        final query = _query.trim().toLowerCase();
        final visible = query.isEmpty
            ? data.toolNames
            : data.toolNames
                .where((name) => name.toLowerCase().contains(query))
                .toList(growable: false);
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
          children: <Widget>[
            Text(
              'Global mode: ${_modeLabel(data.mode)}. '
              'A per-tool setting overrides it. Forbid blocks the tool, '
              'Ask always asks first, Allow skips the approval prompt.',
              style: TextStyle(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: <Widget>[
                Expanded(
                  child: TextField(
                    controller: _searchController,
                    decoration: const InputDecoration(
                      labelText: 'Search tools',
                      prefixIcon: Icon(Icons.search),
                      border: OutlineInputBorder(),
                    ),
                    onChanged: (value) => setState(() => _query = value),
                  ),
                ),
                const SizedBox(width: 8),
                TextButton(
                  onPressed: _resetting ? null : _resetAll,
                  child: const Text('Reset all'),
                ),
              ],
            ),
            const SizedBox(height: 8),
            if (visible.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Text('No tools match this search.'),
              )
            else
              for (final toolName in visible)
                _ToolPermissionRow(
                  key: ValueKey('tool-permission-$toolName'),
                  toolName: toolName,
                  permission: data.overrides[toolName] ??
                      core_proxy.ToolPermission.ask,
                  overridden: data.overrides.containsKey(toolName),
                  onSelected: (permission) =>
                      _setPermission(toolName, permission),
                ),
          ],
        );
      },
    );
  }
}

class _ToolPermissionData {
  const _ToolPermissionData({
    required this.mode,
    required this.toolNames,
    required this.overrides,
  });

  final core_proxy.AiPermissionMode mode;
  final List<String> toolNames;
  final Map<String, core_proxy.ToolPermission> overrides;
}

String _modeLabel(core_proxy.AiPermissionMode mode) {
  return switch (mode) {
    core_proxy.AiPermissionMode.readOnly => 'Read only',
    core_proxy.AiPermissionMode.workspaceWrite => 'Workspace write',
    core_proxy.AiPermissionMode.full => 'Full access',
  };
}

class _ToolPermissionRow extends StatelessWidget {
  const _ToolPermissionRow({
    super.key,
    required this.toolName,
    required this.permission,
    required this.overridden,
    required this.onSelected,
  });

  final String toolName;
  final core_proxy.ToolPermission permission;
  final bool overridden;
  final ValueChanged<core_proxy.ToolPermission> onSelected;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    toolName,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                ),
                if (overridden)
                  Text(
                    'Override',
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.primary,
                      fontWeight: FontWeight.w700,
                    ),
                  )
                else
                  Text(
                    'Global mode',
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            SegmentedButton<core_proxy.ToolPermission>(
              segments: const <ButtonSegment<core_proxy.ToolPermission>>[
                ButtonSegment<core_proxy.ToolPermission>(
                  value: core_proxy.ToolPermission.allow,
                  label: Text('Allow'),
                ),
                ButtonSegment<core_proxy.ToolPermission>(
                  value: core_proxy.ToolPermission.ask,
                  label: Text('Ask'),
                ),
                ButtonSegment<core_proxy.ToolPermission>(
                  value: core_proxy.ToolPermission.forbid,
                  label: Text('Forbid'),
                ),
              ],
              selected: <core_proxy.ToolPermission>{permission},
              showSelectedIcon: false,
              onSelectionChanged: (selected) {
                if (selected.isNotEmpty) {
                  onSelected(selected.single);
                }
              },
            ),
          ],
        ),
      ),
    );
  }
}
