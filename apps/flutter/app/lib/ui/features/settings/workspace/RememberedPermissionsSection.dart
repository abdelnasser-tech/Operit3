// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import '../../chat/components/workspace/WorkspaceGrantsSheet.dart';
import 'WorkspaceSettingsSection.dart';

/// Workspaces list and remembered shell permissions.
///
/// Remembered permissions are scoped per workspace and match one exact
/// command. Installs, pushes, pull requests, and open-ended commands
/// are never saved. Confirm-everything, the per-tool Ask override,
/// ignores saved permissions. Full access mode can still bypass
/// prompts. Revoking asks again when approval is required; it cannot
/// stop an action already approved.
class RememberedPermissionsSection extends StatefulWidget {
  const RememberedPermissionsSection({super.key, this.clients});

  final GeneratedCoreProxyClients? clients;

  @override
  State<RememberedPermissionsSection> createState() =>
      _RememberedPermissionsSectionState();
}

class _RememberedPermissionsSectionState
    extends State<RememberedPermissionsSection> {
  late final GeneratedCoreProxyClients _clients =
      widget.clients ??
      const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
  List<core_proxy.Workspace> _workspaces = const <core_proxy.Workspace>[];
  List<core_proxy.RememberedShellPermission> _remembered =
      const <core_proxy.RememberedShellPermission>[];
  bool _loaded = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      final service = _clients.application.workspaceService();
      final workspaces = await service.listWorkspaces();
      final remembered = await service.rememberedShellPermissions(
        workspaceId: null,
      );
      if (!mounted) return;
      setState(() {
        _workspaces = workspaces;
        _remembered = remembered;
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

  String _workspaceName(String workspaceId) {
    for (final workspace in _workspaces) {
      if (workspace.id == workspaceId) return workspace.name;
    }
    return workspaceId;
  }

  Future<void> _revoke(core_proxy.RememberedShellPermission entry) async {
    try {
      await _clients.application
          .workspaceService()
          .revokeRememberedShellPermission(
            workspaceId: entry.workspaceId,
            command: entry.command,
          );
      await _load();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Revoke failed: $error')));
    }
  }

  void _openWorkspacePage(core_proxy.Workspace workspace) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (context) => Scaffold(
          appBar: AppBar(title: Text(workspace.name)),
          body: WorkspacePage(workspace: workspace),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        WorkspaceSettingsSection(
          icon: Icons.folder_outlined,
          title: 'Workspaces',
          description:
              'Choose, add, and manage your project folders. A chat can '
              'hold several workspaces, one primary for new files, each '
              'read-only or edit.',
          children: <Widget>[
            if (!_loaded)
              const Padding(
                padding: EdgeInsets.all(16),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_workspaces.isEmpty)
              const ListTile(
                title: Text('No workspaces yet'),
                subtitle: Text(
                  'Add one from the switch workspace sheet in a chat: '
                  'device folder, shared folder, system picker, app '
                  'workspace, GitHub import, or SSH.',
                ),
              )
            else
              for (final workspace in _workspaces)
                ListTile(
                  leading: const Icon(Icons.folder_outlined),
                  title: Text(workspace.name, maxLines: 2),
                  subtitle: Text(
                    '${workspaceKindLabel(workspace.kind)}\n'
                    '${workspace.folders.map((folder) => folder.path).join(', ')}',
                    maxLines: 3,
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => _openWorkspacePage(workspace),
                ),
          ],
        ),
        WorkspaceSettingsSection(
          icon: Icons.bookmark_added_outlined,
          title: 'Remembered permissions',
          description:
              'Current workspace only. Always is saved here and applies '
              'to every new run until you revoke it. A shell approval '
              'covers one exact command such as git status. Installs, '
              'pushes, pull requests, and open-ended commands are never '
              'saved. Revoking asks again when approval is required; it '
              'cannot stop an action already approved. Confirm '
              'everything, the per-tool Ask override, ignores saved '
              'permissions, and Full access can still bypass prompts.',
          children: <Widget>[
            if (_error != null)
              ListTile(
                leading: const Icon(Icons.error_outline),
                title: const Text('Could not load remembered permissions'),
                subtitle: Text(_error!),
              )
            else if (!_loaded)
              const Padding(
                padding: EdgeInsets.all(16),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_remembered.isEmpty)
              const ListTile(title: Text('No remembered permissions'))
            else
              for (final entry in _remembered)
                ListTile(
                  leading: const Icon(Icons.terminal_outlined),
                  title: Text(entry.command, maxLines: 2),
                  subtitle: Text(_workspaceName(entry.workspaceId)),
                  trailing: TextButton(
                    onPressed: () => unawaited(_revoke(entry)),
                    child: const Text('Revoke'),
                  ),
                ),
          ],
        ),
      ],
    );
  }
}
