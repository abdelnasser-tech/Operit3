// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../../../common/components/M3LoadingIndicator.dart';

/// Per-tool permission settings.
///
/// Lists every built-in tool, every registered public package or MCP
/// tool, and any tool that already has a stored override, each with an
/// Allow / Ask / Forbid control. The
/// override is enforced in the Rust tool execution preflight, ahead of
/// the global AI permission mode: Forbid blocks the tool without asking,
/// Allow runs it without the global approval prompt (the workspace file
/// boundary still applies), and Ask always asks first. A tool with no
/// override follows the global mode and is shown as Ask, the neutral
/// default.
///
/// Bulk actions set one option for every tool in a chosen scope: all
/// tools, the current search results, one category, or one package.
/// They write explicit per-tool overrides in one save, preserve overrides
/// outside the scope, and can be undone for the scope with the clear
/// action, which returns those tools to the global mode. A per-tool
/// change made after a bulk action wins for that tool, because both
/// write the same override map and the later write is the stored one.
class ToolPermissionSettingsPanel extends StatefulWidget {
  const ToolPermissionSettingsPanel({
    super.key,
    GeneratedCoreProxyClients? clients,
  }) : clients =
           clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  final GeneratedCoreProxyClients clients;

  @override
  State<ToolPermissionSettingsPanel> createState() =>
      _ToolPermissionSettingsPanelState();
}

enum _BulkScope { all, search, category, package }

class _ToolPermissionSettingsPanelState
    extends State<ToolPermissionSettingsPanel> {
  Future<_ToolPermissionData>? _future;
  final _searchController = TextEditingController();
  String _query = '';
  bool _applying = false;
  _BulkScope _scope = _BulkScope.all;
  String? _selectedCategory;
  String? _selectedPackage;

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
    // Registered public tools include activated package and MCP tools
    // that have no override yet, so a package scope can cover the whole
    // package. If that registry read fails, the built-in and override
    // lists still give a usable panel.
    var registered = const <String>[];
    try {
      registered = await widget.clients.application
          .aiToolHandler()
          .getPublicToolNames();
    } catch (_) {
      registered = const <String>[];
    }
    final names = <String>{...tools, ...registered, ...overrides.keys}.toList()
      ..sort();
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

  void _showMessage(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _setPermission(
    String toolName,
    core_proxy.ToolPermission permission,
  ) async {
    try {
      await widget.clients.permissionsToolPermissionSystem.setToolPermission(
        toolName: toolName,
        permission: permission,
      );
      _reload();
    } catch (error) {
      _showMessage('Could not save $toolName: $error');
    }
  }

  /// Applies one permission to every tool in [scopeTools] in a single
  /// save of the whole override map, so the scope changes together and
  /// overrides outside the scope are preserved exactly.
  Future<void> _applyBulk({
    required _ToolPermissionData data,
    required List<String> scopeTools,
    required String scopeLabel,
    required core_proxy.ToolPermission? permission,
  }) async {
    if (_applying || scopeTools.isEmpty) return;
    if (permission == core_proxy.ToolPermission.forbid) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Forbid all tools in scope?'),
          content: Text(
            'This forbids ${_toolCount(scopeTools.length)} in $scopeLabel. '
            'Forbidden tools are blocked without asking, even when the '
            'global mode is Full access. You can change any single tool '
            'afterward, and that per-tool setting will win.',
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('Forbid all'),
            ),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
    }
    setState(() => _applying = true);
    try {
      final next = Map<String, core_proxy.ToolPermission>.of(data.overrides);
      var changed = 0;
      for (final toolName in scopeTools) {
        if (permission == null) {
          if (next.remove(toolName) != null) changed++;
        } else {
          if (next[toolName] != permission) changed++;
          next[toolName] = permission;
        }
      }
      await widget.clients.permissionsToolPermissionSystem
          .saveToolPermissionOverrides(overrides: next);
      _reload();
      _showMessage(
        permission == null
            ? 'Cleared overrides for ${_toolCount(scopeTools.length)} in '
                  '$scopeLabel. $changed changed. '
                  'The global mode now applies to them.'
            : '${_permissionLabel(permission)} set for '
                  '${_toolCount(scopeTools.length)} in $scopeLabel. '
                  '$changed changed.',
      );
    } catch (error) {
      _showMessage('Could not apply to $scopeLabel: $error');
    } finally {
      if (mounted) {
        setState(() => _applying = false);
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
        final categories = _groupNames(data.toolNames, _toolCategory);
        final packages = _groupNames(data.toolNames, _toolPackage);
        final category = _effectiveSelection(categories, _selectedCategory);
        final package = _effectiveSelection(packages, _selectedPackage);
        final (scopeTools, scopeLabel) = switch (_scope) {
          _BulkScope.all => (data.toolNames, 'all tools'),
          _BulkScope.search => (visible, 'the search results'),
          _BulkScope.category => (
            categories[category] ?? const <String>[],
            'category $category',
          ),
          _BulkScope.package => (
            packages[package] ?? const <String>[],
            'package $package',
          ),
        };
        final overriddenInScope = scopeTools
            .where(data.overrides.containsKey)
            .length;
        final bulkEnabled = !_applying && scopeTools.isNotEmpty;
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
          children: <Widget>[
            Text(
              'Global mode: ${_modeLabel(data.mode)}. '
              'A per-tool setting overrides it. Forbid blocks the tool, '
              'Ask always asks first, Allow skips the approval prompt. '
              'Tools not listed here (inactive packages, future MCP tools) '
              'follow the global mode until they appear.',
              style: TextStyle(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _searchController,
              decoration: const InputDecoration(
                labelText: 'Search tools',
                prefixIcon: Icon(Icons.search),
                border: OutlineInputBorder(),
              ),
              onChanged: (value) => setState(() => _query = value),
            ),
            const SizedBox(height: 12),
            Card(
              margin: EdgeInsets.zero,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    const Text(
                      'Choose one option for all',
                      style: TextStyle(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Apply to a scope, then pick one option. Changing a '
                      'single tool afterward overrides the bulk choice '
                      'for that tool.',
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: <Widget>[
                        ChoiceChip(
                          key: const ValueKey('tool-permission-scope-all'),
                          label: Text('All listed tools (${data.toolNames.length})'),
                          selected: _scope == _BulkScope.all,
                          onSelected: _applying
                              ? null
                              : (_) => setState(() => _scope = _BulkScope.all),
                        ),
                        ChoiceChip(
                          key: const ValueKey('tool-permission-scope-search'),
                          label: Text('Search results (${visible.length})'),
                          selected: _scope == _BulkScope.search,
                          onSelected: _applying
                              ? null
                              : (_) =>
                                    setState(() => _scope = _BulkScope.search),
                        ),
                        ChoiceChip(
                          key: const ValueKey('tool-permission-scope-category'),
                          label: const Text('Category'),
                          selected: _scope == _BulkScope.category,
                          onSelected: _applying
                              ? null
                              : (_) => setState(
                                  () => _scope = _BulkScope.category,
                                ),
                        ),
                        ChoiceChip(
                          key: const ValueKey('tool-permission-scope-package'),
                          label: const Text('Package'),
                          selected: _scope == _BulkScope.package,
                          onSelected: _applying
                              ? null
                              : (_) =>
                                    setState(() => _scope = _BulkScope.package),
                        ),
                      ],
                    ),
                    if (_scope == _BulkScope.category) ...<Widget>[
                      const SizedBox(height: 10),
                      DropdownButtonFormField<String>(
                        key: ValueKey('tool-permission-category-$category'),
                        isExpanded: true,
                        initialValue: category,
                        decoration: const InputDecoration(
                          labelText: 'Category',
                          border: OutlineInputBorder(),
                        ),
                        items: <DropdownMenuItem<String>>[
                          for (final entry in categories.entries)
                            DropdownMenuItem<String>(
                              value: entry.key,
                              child: Text(
                                '${entry.key} (${entry.value.length})',
                              ),
                            ),
                        ],
                        onChanged: _applying
                            ? null
                            : (value) =>
                                  setState(() => _selectedCategory = value),
                      ),
                    ],
                    if (_scope == _BulkScope.package) ...<Widget>[
                      const SizedBox(height: 10),
                      DropdownButtonFormField<String>(
                        key: ValueKey('tool-permission-package-$package'),
                        isExpanded: true,
                        initialValue: package,
                        decoration: const InputDecoration(
                          labelText: 'Package',
                          border: OutlineInputBorder(),
                        ),
                        items: <DropdownMenuItem<String>>[
                          for (final entry in packages.entries)
                            DropdownMenuItem<String>(
                              value: entry.key,
                              child: Text(
                                '${entry.key} (${entry.value.length})',
                              ),
                            ),
                        ],
                        onChanged: _applying
                            ? null
                            : (value) =>
                                  setState(() => _selectedPackage = value),
                      ),
                    ],
                    const SizedBox(height: 10),
                    Text(
                      'Scope: $scopeLabel, ${_toolCount(scopeTools.length)}, '
                      '$overriddenInScope with an override now.',
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: <Widget>[
                        FilledButton.tonal(
                          key: const ValueKey('tool-permission-allow-all'),
                          onPressed: bulkEnabled
                              ? () => _applyBulk(
                                  data: data,
                                  scopeTools: scopeTools,
                                  scopeLabel: scopeLabel,
                                  permission: core_proxy.ToolPermission.allow,
                                )
                              : null,
                          child: const Text('Allow all'),
                        ),
                        FilledButton.tonal(
                          key: const ValueKey('tool-permission-ask-all'),
                          onPressed: bulkEnabled
                              ? () => _applyBulk(
                                  data: data,
                                  scopeTools: scopeTools,
                                  scopeLabel: scopeLabel,
                                  permission: core_proxy.ToolPermission.ask,
                                )
                              : null,
                          child: const Text('Ask all'),
                        ),
                        FilledButton.tonal(
                          key: const ValueKey('tool-permission-forbid-all'),
                          onPressed: bulkEnabled
                              ? () => _applyBulk(
                                  data: data,
                                  scopeTools: scopeTools,
                                  scopeLabel: scopeLabel,
                                  permission: core_proxy.ToolPermission.forbid,
                                )
                              : null,
                          child: const Text('Forbid all'),
                        ),
                        OutlinedButton(
                          key: const ValueKey('tool-permission-clear-scope'),
                          onPressed: bulkEnabled
                              ? () => _applyBulk(
                                  data: data,
                                  scopeTools: scopeTools,
                                  scopeLabel: scopeLabel,
                                  permission: null,
                                )
                              : null,
                          child: const Text(
                            'Clear overrides (use global mode)',
                          ),
                        ),
                      ],
                    ),
                    if (_applying) ...<Widget>[
                      const SizedBox(height: 10),
                      const LinearProgressIndicator(),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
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
                  category: _toolCategory(toolName),
                  package: _toolPackage(toolName),
                  permission:
                      data.overrides[toolName] ?? core_proxy.ToolPermission.ask,
                  overridden: data.overrides.containsKey(toolName),
                  enabled: !_applying,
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
    core_proxy.AiPermissionMode.disabled => 'Disabled',
    core_proxy.AiPermissionMode.readOnly => 'Read only',
    core_proxy.AiPermissionMode.workspaceWrite => 'Workspace write',
    core_proxy.AiPermissionMode.full => 'Full access',
  };
}

String _permissionLabel(core_proxy.ToolPermission permission) {
  return switch (permission) {
    core_proxy.ToolPermission.allow => 'Allow',
    core_proxy.ToolPermission.ask => 'Ask',
    core_proxy.ToolPermission.forbid => 'Forbid',
  };
}

String _toolCount(int count) => count == 1 ? '1 tool' : '$count tools';

/// Groups tool names by a derived label, keeping label order stable and
/// the tools inside each group in their existing sorted order.
Map<String, List<String>> _groupNames(
  List<String> toolNames,
  String Function(String toolName) labelOf,
) {
  final groups = <String, List<String>>{};
  for (final toolName in toolNames) {
    groups.putIfAbsent(labelOf(toolName), () => <String>[]).add(toolName);
  }
  final labels = groups.keys.toList()..sort();
  return <String, List<String>>{
    for (final label in labels) label: groups[label]!,
  };
}

String? _effectiveSelection(
  Map<String, List<String>> groups,
  String? selected,
) {
  if (selected != null && groups.containsKey(selected)) return selected;
  return groups.isEmpty ? null : groups.keys.first;
}

/// Package a tool belongs to: the prefix before the colon for package
/// and MCP tools, otherwise the built-in tool set.
String _toolPackage(String toolName) {
  final separator = toolName.indexOf(':');
  if (separator > 0) return toolName.substring(0, separator);
  return 'Built-in';
}

/// Category derived from the tool name. Package and MCP tools form one
/// category and are split by package instead; built-in tools are grouped
/// by what they act on.
String _toolCategory(String toolName) {
  if (toolName.contains(':')) return 'Package tools';
  final name = toolName.toLowerCase();
  bool hasAny(List<String> parts) => parts.any(name.contains);
  if (name.startsWith('browser_') ||
      hasAny(const <String>[
        'http',
        'visit_web',
        'web_socket',
        'multipart',
        'manage_cookies',
      ])) {
    return 'Browser and web';
  }
  if (hasAny(const <String>['terminal', 'cli_command']) ||
      name == 'edge_execute' ||
      name == 'io_execute') {
    return 'Terminal';
  }
  if (hasAny(const <String>[
    'file',
    'zip_files',
    'unzip_files',
    'grep_code',
    'find_files',
    'list_mounts',
    'storage_request',
  ])) {
    return 'Files';
  }
  if (hasAny(const <String>['chat', 'message_to_ai'])) return 'Chat';
  if (hasAny(const <String>['package', 'catalog_read', 'core_nodes']) ||
      name == 'switch_core') {
    return 'Packages';
  }
  if (hasAny(const <String>['tts', 'stt', 'models_'])) {
    return 'Voice and models';
  }
  if (hasAny(const <String>['music', 'media_', 'theme_'])) return 'Media';
  if (hasAny(const <String>[
    'window',
    'tap',
    'long_press',
    'click_element',
    'set_input_text',
    'press_key',
    'swipe',
    'get_page_info',
    'focus_window',
  ])) {
    return 'UI automation';
  }
  if (hasAny(const <String>[
    'bluetooth',
    'installed_apps',
    'start_app',
    'stop_app',
    'install_app',
    'uninstall_app',
    'device',
    'notification',
    'clipboard',
    'screenshot',
    'system_setting',
    'environment_variable',
    'toast',
  ])) {
    return 'Device and system';
  }
  return 'Other';
}

class _ToolPermissionRow extends StatelessWidget {
  const _ToolPermissionRow({
    super.key,
    required this.toolName,
    required this.category,
    required this.package,
    required this.permission,
    required this.overridden,
    required this.enabled,
    required this.onSelected,
  });

  final String toolName;
  final String category;
  final String package;
  final core_proxy.ToolPermission permission;
  final bool overridden;
  final bool enabled;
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
            const SizedBox(height: 2),
            Text(
              '$category, $package',
              style: TextStyle(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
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
              onSelectionChanged: enabled
                  ? (selected) {
                      if (selected.isNotEmpty) {
                        onSelected(selected.single);
                      }
                    }
                  : null,
            ),
          ],
        ),
      ),
    );
  }
}
