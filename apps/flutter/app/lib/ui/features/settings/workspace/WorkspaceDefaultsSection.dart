// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import '../../../../data/preferences/SystemSettingsStore.dart';
import '../../../../data/preferences/WorkspaceDefaults.dart';
import '../../chat/components/workspace/WorkspaceGrantsSheet.dart'
    show workspaceKindLabel;
import 'WorkspaceSettingsSection.dart';

/// Default workspace for new chats, plus the global project tools
/// trust mode with per-workspace overrides.
///
/// This is the fix for the AndroidHarness behavior where every new chat
/// asks to trust the workspace MCP and project tools again: pick a
/// default workspace once, and set trust once, globally. Trust
/// everything is an explicit choice with a warning, never a default.
/// The Rust tool preflight enforces the trust mode for MCP server tools
/// and package tools; per-tool Ask and Forbid settings still apply.
class WorkspaceDefaultsSection extends StatefulWidget {
  const WorkspaceDefaultsSection({super.key, this.clients});

  final GeneratedCoreProxyClients? clients;

  @override
  State<WorkspaceDefaultsSection> createState() =>
      _WorkspaceDefaultsSectionState();
}

class _WorkspaceDefaultsSectionState extends State<WorkspaceDefaultsSection> {
  late final GeneratedCoreProxyClients _clients =
      widget.clients ??
      const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
  List<core_proxy.Workspace> _workspaces = const <core_proxy.Workspace>[];
  bool _loaded = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      await SystemSettingsStore.instance.load();
      final workspaces = await _clients.application
          .workspaceService()
          .listWorkspaces();
      if (!mounted) return;
      setState(() {
        _workspaces = workspaces;
        _loaded = true;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loaded = true;
      });
    }
  }

  Future<void> _save(WorkspaceDefaultsSettings next) async {
    final settings = SystemSettingsStore.current.value;
    try {
      await SystemSettingsStore.instance.save(
        settings.copyWith(workspaceDefaults: next),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Save failed: $error')));
    }
    if (mounted) setState(() {});
  }

  Future<void> _chooseTrustMode(
    WorkspaceDefaultsSettings defaults,
    ProjectToolsTrustMode mode,
  ) async {
    if (mode == ProjectToolsTrustMode.trustEverything &&
        defaults.trustMode != mode) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Trust everything?'),
          content: const Text(
            'Project tools will run without asking, including tools '
            'added later, for example after a git pull. Per-tool Ask '
            'and Forbid settings still apply. You can change this '
            'back at any time.',
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop(true),
              child: const Text('Trust everything'),
            ),
          ],
        ),
      );
      if (confirmed != true) return;
    }
    await _save(defaults.copyWith(trustMode: mode));
  }

  @override
  Widget build(BuildContext context) {
    final defaults = SystemSettingsStore.current.value.workspaceDefaults;
    final theme = Theme.of(context);
    final specificId = defaults.specificWorkspaceId;
    final specificMissing =
        defaults.defaultWorkspaceMode == DefaultWorkspaceMode.specific &&
        specificId != null &&
        _loaded &&
        !_workspaces.any((workspace) => workspace.id == specificId);
    final lastUsedId = defaults.lastUsedWorkspaceId;
    final lastUsedName = _workspaceName(lastUsedId);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        WorkspaceSettingsSection(
          icon: Icons.chat_bubble_outline,
          title: 'Default workspace for new chats',
          description:
              'Where a new chat starts when you did not pick a workspace '
              'in the sidebar. The chosen workspace becomes the Primary '
              'workspace for new files. Default: Private chat workspace.',
          children: <Widget>[
            for (final mode in DefaultWorkspaceMode.values)
              RadioListTile<DefaultWorkspaceMode>(
                value: mode,
                groupValue: defaults.defaultWorkspaceMode,
                onChanged: (value) {
                  if (value == null) return;
                  unawaited(
                    _save(defaults.copyWith(defaultWorkspaceMode: value)),
                  );
                },
                title: Text(defaultWorkspaceModeLabel(mode), maxLines: 2),
                subtitle: Text(
                  mode == DefaultWorkspaceMode.lastUsed &&
                          lastUsedName != null
                      ? '${defaultWorkspaceModeDescription(mode)}\n'
                            'Last used: $lastUsedName'
                      : defaultWorkspaceModeDescription(mode),
                  maxLines: 4,
                ),
                contentPadding: EdgeInsets.zero,
                dense: true,
              ),
            if (defaults.defaultWorkspaceMode ==
                DefaultWorkspaceMode.specific) ...<Widget>[
              const SizedBox(height: 4),
              if (!_loaded)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Text('Loading workspaces'),
                )
              else if (_workspaces.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Text(
                    'No workspaces yet. Add one from the switch workspace '
                    'sheet in a chat, then choose it here. Until then new '
                    'chats start in a private chat workspace.',
                  ),
                )
              else
                for (final workspace in _workspaces)
                  RadioListTile<String>(
                    value: workspace.id,
                    groupValue: specificId,
                    onChanged: (value) {
                      if (value == null) return;
                      unawaited(
                        _save(defaults.copyWith(specificWorkspaceId: value)),
                      );
                    },
                    title: Text(workspace.name, maxLines: 2),
                    subtitle: Text(
                      workspaceKindLabel(workspace.kind),
                      maxLines: 2,
                    ),
                    contentPadding: const EdgeInsets.only(left: 24),
                    dense: true,
                  ),
              if (specificMissing)
                Padding(
                  padding: const EdgeInsets.only(top: 4, bottom: 8),
                  child: Text(
                    'The chosen workspace was deleted. New chats start '
                    'in a private chat workspace until you choose '
                    'another one.',
                    style: TextStyle(color: theme.colorScheme.error),
                  ),
                ),
            ],
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: 4, bottom: 8),
                child: Text(
                  'Workspaces could not be loaded: $_error',
                  style: TextStyle(color: theme.colorScheme.error),
                ),
              ),
          ],
        ),
        WorkspaceSettingsSection(
          icon: Icons.verified_user_outlined,
          title: 'Project tools trust',
          description:
              'Project tools are MCP server tools and package tools. '
              'This setting is global, so you are not asked again for '
              'every new chat. Default: Ask about new and changed '
              'tools. Per-tool Allow, Ask, and Forbid under Tool '
              'permissions still apply, and Ask or Forbid always wins '
              'over trust. Full access mode and a per-tool Allow skip '
              'the trust prompt; Never run them still blocks.',
          children: <Widget>[
            for (final mode in ProjectToolsTrustMode.values)
              RadioListTile<ProjectToolsTrustMode>(
                value: mode,
                groupValue: defaults.trustMode,
                onChanged: (value) {
                  if (value == null) return;
                  unawaited(_chooseTrustMode(defaults, value));
                },
                title: Text(projectToolsTrustModeLabel(mode), maxLines: 2),
                subtitle: Text(
                  projectToolsTrustModeDescription(mode),
                  maxLines: 4,
                ),
                contentPadding: EdgeInsets.zero,
                dense: true,
              ),
            if (_loaded && _workspaces.isNotEmpty) ...<Widget>[
              const SizedBox(height: 8),
              Text(
                'Per-workspace override',
                style: theme.textTheme.titleSmall,
              ),
              const Padding(
                padding: EdgeInsets.only(top: 2, bottom: 4),
                child: Text(
                  'Optional. An override wins over the global mode for '
                  'chats whose Primary workspace matches. Use global is '
                  'the default for every workspace.',
                ),
              ),
              for (final workspace in _workspaces)
                _overrideTile(defaults, workspace),
            ],
          ],
        ),
      ],
    );
  }

  String? _workspaceName(String? workspaceId) {
    if (workspaceId == null) return null;
    for (final workspace in _workspaces) {
      if (workspace.id == workspaceId) return workspace.name;
    }
    return null;
  }

  Widget _overrideTile(
    WorkspaceDefaultsSettings defaults,
    core_proxy.Workspace workspace,
  ) {
    final override = defaults.perWorkspaceTrust[workspace.id];
    return ListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      title: Text(workspace.name, maxLines: 2),
      subtitle: Text(
        override == null
            ? 'Use global: ${projectToolsTrustModeLabel(defaults.trustMode)}'
            : projectToolsTrustModeLabel(override),
        maxLines: 2,
      ),
      trailing: PopupMenuButton<String>(
        tooltip: 'Trust override for ${workspace.name}',
        initialValue: override?.name ?? 'global',
        onSelected: (value) {
          final next = Map<String, ProjectToolsTrustMode>.from(
            defaults.perWorkspaceTrust,
          );
          if (value == 'global') {
            next.remove(workspace.id);
          } else {
            next[workspace.id] = ProjectToolsTrustMode.values.firstWhere(
              (mode) => mode.name == value,
            );
          }
          unawaited(_save(defaults.copyWith(perWorkspaceTrust: next)));
        },
        itemBuilder: (context) => <PopupMenuEntry<String>>[
          const PopupMenuItem<String>(
            value: 'global',
            child: Text('Use global (default)'),
          ),
          for (final mode in ProjectToolsTrustMode.values)
            PopupMenuItem<String>(
              value: mode.name,
              child: Text(projectToolsTrustModeLabel(mode), maxLines: 2),
            ),
        ],
      ),
    );
  }
}
