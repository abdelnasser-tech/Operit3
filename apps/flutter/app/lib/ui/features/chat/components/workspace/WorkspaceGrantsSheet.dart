// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:operit_folder_access/operit_folder_access.dart';

import '../../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../../data/preferences/NewChatWorkspace.dart';
import '../../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../../core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;

/// One selectable grant row in the switch workspace sheet.
class WorkspaceGrantSelection {
  const WorkspaceGrantSelection({
    required this.workspaceId,
    this.readOnly = false,
    this.primary = false,
  });

  final String workspaceId;
  final bool readOnly;
  final bool primary;

  WorkspaceGrantSelection copyWith({bool? readOnly, bool? primary}) {
    return WorkspaceGrantSelection(
      workspaceId: workspaceId,
      readOnly: readOnly ?? this.readOnly,
      primary: primary ?? this.primary,
    );
  }
}

/// Normalizes sheet selections the same way Rust does: exactly one
/// primary when anything is selected, and the primary is always edit
/// access because new files go to the primary workspace.
List<WorkspaceGrantSelection> normalizeWorkspaceGrantSelections(
  List<WorkspaceGrantSelection> selections,
) {
  if (selections.isEmpty) return selections;
  var primaryIndex = selections.indexWhere((entry) => entry.primary);
  if (primaryIndex < 0) primaryIndex = 0;
  return <WorkspaceGrantSelection>[
    for (var i = 0; i < selections.length; i++)
      selections[i].copyWith(
        primary: i == primaryIndex,
        readOnly: i == primaryIndex ? false : selections[i].readOnly,
      ),
  ];
}

/// Human label for a workspace kind, with honest shell capability.
String workspaceKindLabel(core_proxy.WorkspaceKind kind) {
  return switch (kind) {
    core_proxy.WorkspaceKind.app => 'App workspace, full shell',
    core_proxy.WorkspaceKind.deviceFolder =>
      'Device folder, full shell with storage access or Shizuku',
    core_proxy.WorkspaceKind.sharedFolder =>
      'Shared folder, survives uninstall, full shell',
    core_proxy.WorkspaceKind.systemPicker =>
      'System picker folder, no broad storage access',
    core_proxy.WorkspaceKind.gitHubImport => 'GitHub import, full shell',
    core_proxy.WorkspaceKind.sshRemote =>
      'SSH workspace, transport not connected yet, no shell claimed',
  };
}

/// Switch workspace sheet: select one or more workspaces for this chat,
/// choose the primary workspace for new files, set read-only or edit
/// per workspace, and add workspaces from every source.
class SwitchWorkspaceSheet extends StatefulWidget {
  const SwitchWorkspaceSheet({
    super.key,
    required this.chatId,
    this.clients,
    this.onSaved,
  });

  final String chatId;
  final GeneratedCoreProxyClients? clients;
  final VoidCallback? onSaved;

  @override
  State<SwitchWorkspaceSheet> createState() => _SwitchWorkspaceSheetState();
}

class _SwitchWorkspaceSheetState extends State<SwitchWorkspaceSheet> {
  late final GeneratedCoreProxyClients _clients =
      widget.clients ??
      const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
  List<core_proxy.Workspace> _workspaces = const <core_proxy.Workspace>[];
  Map<String, WorkspaceGrantSelection> _selected =
      <String, WorkspaceGrantSelection>{};
  bool _loading = true;
  bool _saving = false;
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
      final grants = await service.chatWorkspaceGrants(chatId: widget.chatId);
      if (!mounted) return;
      setState(() {
        _workspaces = workspaces;
        _selected = <String, WorkspaceGrantSelection>{
          for (final grant in grants)
            grant.workspaceId: WorkspaceGrantSelection(
              workspaceId: grant.workspaceId,
              readOnly: grant.access == core_proxy.WorkspaceAccess.readOnly,
              primary: grant.primary,
            ),
        };
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  void _toggle(core_proxy.Workspace workspace, bool selected) {
    setState(() {
      if (selected) {
        _selected[workspace.id] = WorkspaceGrantSelection(
          workspaceId: workspace.id,
          primary: _selected.isEmpty,
        );
      } else {
        _selected.remove(workspace.id);
      }
      final normalized = normalizeWorkspaceGrantSelections(
        _selected.values.toList(),
      );
      _selected = <String, WorkspaceGrantSelection>{
        for (final entry in normalized) entry.workspaceId: entry,
      };
    });
  }

  void _setPrimary(String workspaceId) {
    setState(() {
      _selected = <String, WorkspaceGrantSelection>{
        for (final entry in _selected.values)
          entry.workspaceId: entry.copyWith(
            primary: entry.workspaceId == workspaceId,
            readOnly: entry.workspaceId == workspaceId
                ? false
                : entry.readOnly,
          ),
      };
    });
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      final selections = normalizeWorkspaceGrantSelections(
        _selected.values.toList(),
      );
      await _clients.application.workspaceService().setChatWorkspaceGrants(
        chatId: widget.chatId,
        grants: <core_proxy.ChatWorkspaceGrant>[
          for (final entry in selections)
            core_proxy.ChatWorkspaceGrant(
              workspaceId: entry.workspaceId,
              access: entry.readOnly
                  ? core_proxy.WorkspaceAccess.readOnly
                  : core_proxy.WorkspaceAccess.edit,
              primary: entry.primary,
            ),
        ],
      );
      final primary = selections.where((entry) => entry.primary);
      if (primary.isNotEmpty) {
        await recordLastUsedWorkspace(primary.first.workspaceId);
      }
      widget.onSaved?.call();
      if (mounted) Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = error.toString();
      });
    }
  }

  Future<String?> _prompt(String title, String label, {String? hint}) async {
    final controller = TextEditingController();
    final value = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: InputDecoration(labelText: label, hintText: hint),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(controller.text.trim()),
            child: const Text('Add'),
          ),
        ],
      ),
    );
    controller.dispose();
    return (value == null || value.isEmpty) ? null : value;
  }

  Future<void> _addFromSource(String kind) async {
    try {
      final service = _clients.application.workspaceService();
      core_proxy.Workspace? created;
      switch (kind) {
        case 'SystemPicker':
        case 'DeviceFolder':
          final source = await OperitFolderAccess.pickWorkspaceDirectory();
          if (source == null) return;
          final encoded = source.encode();
          final name = await _prompt('Add a workspace', 'Workspace name');
          if (name == null) return;
          created = await service.createWorkspaceFromSource(
            name: name,
            kind: kind,
            path: encoded,
            source: null,
          );
        case 'SharedFolder':
          final name = await _prompt(
            'Shared folder',
            'Workspace name',
            hint: 'Survives uninstall. Stable and nightly builds both see it',
          );
          if (name == null) return;
          created = await service.createWorkspaceFromSource(
            name: name,
            kind: kind,
            path: '/virtual/android/sdcard/Download/Operit/workspaces/$name',
            source: null,
          );
        case 'App':
          final name = await _prompt('App workspace', 'Workspace name');
          if (name == null) return;
          created = await service.createWorkspaceFromSource(
            name: name,
            kind: kind,
            path: '/operitapp/workspaces/$name',
            source: null,
          );
        case 'GitHubImport':
          final url = await _prompt(
            'Import from GitHub',
            'Repository URL',
            hint: 'https://github.com/owner/repo',
          );
          if (url == null) return;
          created = await service.importGitHubWorkspace(
            repositoryUrl: url,
            name: null,
            depth: 0,
          );
        case 'SshRemote':
          final target = await _prompt(
            'Connect through SSH',
            'user@host:/remote/path',
            hint: 'Grant is recorded now, transport connects in a later build',
          );
          if (target == null) return;
          final name = await _prompt('SSH workspace', 'Workspace name');
          if (name == null) return;
          created = await service.createWorkspaceFromSource(
            name: name,
            kind: kind,
            path: '',
            source: target,
          );
      }
      if (created == null || !mounted) return;
      setState(() {
        _workspaces = <core_proxy.Workspace>[..._workspaces, created!];
        _selected[created.id] = WorkspaceGrantSelection(
          workspaceId: created.id,
          primary: _selected.isEmpty,
        );
      });
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Add workspace failed: $error')));
    }
  }

  Widget _addOption(
    IconData icon,
    String title,
    String subtitle,
    String kind,
  ) {
    return ListTile(
      leading: Icon(icon),
      title: Text(title),
      subtitle: Text(subtitle),
      onTap: () => unawaited(_addFromSource(kind)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: MediaQuery.sizeOf(context).height * 0.88,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 16, 8, 0),
                child: Row(
                  children: <Widget>[
                    Expanded(
                      child: Text(
                        'Switch workspace',
                        style: theme.textTheme.headlineSmall,
                      ),
                    ),
                    IconButton(
                      onPressed: () => Navigator.of(context).pop(false),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
              ),
              const Padding(
                padding: EdgeInsets.fromLTRB(20, 4, 20, 8),
                child: Text(
                  'Select one or more workspaces for this chat. Choose the '
                  'primary workspace for new files. Read-only workspaces '
                  'can be read, writes need approval.',
                ),
              ),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
                  child: Text(
                    _error!,
                    style: TextStyle(color: theme.colorScheme.error),
                  ),
                ),
              Flexible(
                child: _loading
                    ? const Center(child: CircularProgressIndicator())
                    : ListView(
                        shrinkWrap: true,
                        padding: const EdgeInsets.only(bottom: 8),
                        children: <Widget>[
                          for (final workspace in _workspaces)
                            _workspaceTile(workspace),
                          const Padding(
                            padding: EdgeInsets.fromLTRB(20, 16, 20, 4),
                            child: Text('More'),
                          ),
                          _addOption(
                            Icons.folder_open_outlined,
                            'Device folder',
                            'Browse folders on this device. Full shell, '
                                'needs storage access or Shizuku',
                            'DeviceFolder',
                          ),
                          _addOption(
                            Icons.folder_shared_outlined,
                            'Shared folder',
                            'Survives uninstall. Stable and nightly '
                                'builds both see it',
                            'SharedFolder',
                          ),
                          _addOption(
                            Icons.folder_outlined,
                            'System picker',
                            'Pick one folder without granting broad '
                                'storage access',
                            'SystemPicker',
                          ),
                          _addOption(
                            Icons.home_outlined,
                            'App workspace',
                            'Private folder that always has a working shell',
                            'App',
                          ),
                          _addOption(
                            Icons.cloud_download_outlined,
                            'Import from GitHub',
                            'Clone a repository into a new workspace',
                            'GitHubImport',
                          ),
                          _addOption(
                            Icons.dns_outlined,
                            'Connect through SSH',
                            'Work in a folder on another machine. Grant '
                                'is recorded now, transport is a separate '
                                'item and no shell is claimed yet',
                            'SshRemote',
                          ),
                        ],
                      ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
                child: SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: _saving ? null : () => unawaited(_save()),
                    child: Text(_saving ? 'Saving' : 'Save'),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _workspaceTile(core_proxy.Workspace workspace) {
    final selection = _selected[workspace.id];
    final selected = selection != null;
    return Card(
      margin: const EdgeInsets.fromLTRB(16, 4, 16, 4),
      child: Column(
        children: <Widget>[
          CheckboxListTile(
            value: selected,
            onChanged: (value) => _toggle(workspace, value ?? false),
            title: Text(workspace.name, maxLines: 2),
            subtitle: Text(
              '${workspaceKindLabel(workspace.kind)}\n'
              '${workspace.folders.map((folder) => folder.path).join(', ')}',
              maxLines: 3,
            ),
            secondary: selected && selection.primary
                ? const Chip(label: Text('Primary'))
                : null,
          ),
          if (selected)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
              child: Row(
                children: <Widget>[
                  ChoiceChip(
                    label: const Text('Edit'),
                    selected: !selection.readOnly,
                    onSelected: (_) => setState(() {
                      _selected[workspace.id] = selection.copyWith(
                        readOnly: false,
                      );
                    }),
                  ),
                  const SizedBox(width: 8),
                  ChoiceChip(
                    label: const Text('Read-only'),
                    selected: selection.readOnly,
                    onSelected: selection.primary
                        ? null
                        : (_) => setState(() {
                            _selected[workspace.id] = selection.copyWith(
                              readOnly: true,
                            );
                          }),
                  ),
                  const Spacer(),
                  TextButton.icon(
                    onPressed: selection.primary
                        ? null
                        : () => _setPrimary(workspace.id),
                    icon: Icon(
                      selection.primary ? Icons.star : Icons.star_border,
                    ),
                    label: const Text('Primary'),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// Shows the switch workspace sheet and reports whether grants saved.
Future<bool> showSwitchWorkspaceSheet(
  BuildContext context, {
  required String chatId,
  GeneratedCoreProxyClients? clients,
  VoidCallback? onSaved,
}) async {
  final saved = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => SwitchWorkspaceSheet(
      chatId: chatId,
      clients: clients,
      onSaved: onSaved,
    ),
  );
  return saved ?? false;
}

/// Workspace page: Files, Terminal, Repository, Build and Test, and
/// Preview entries, plus Chats and Automations tabs. Entries route to
/// the surfaces the host supplies; missing surfaces say so plainly
/// instead of pretending to work.
class WorkspacePage extends StatelessWidget {
  const WorkspacePage({
    super.key,
    required this.workspace,
    this.onOpenFiles,
    this.onOpenTerminal,
    this.onOpenRepository,
    this.onOpenBuildAndTest,
    this.onOpenPreview,
    this.chats = const <String>[],
    this.automations = const <String>[],
    this.onOpenChat,
  });

  final core_proxy.Workspace workspace;
  final VoidCallback? onOpenFiles;
  final VoidCallback? onOpenTerminal;
  final VoidCallback? onOpenRepository;
  final VoidCallback? onOpenBuildAndTest;
  final VoidCallback? onOpenPreview;
  final List<String> chats;
  final List<String> automations;
  final ValueChanged<String>? onOpenChat;

  Widget _entry(
    BuildContext context,
    IconData icon,
    String title,
    String subtitle,
    VoidCallback? onTap,
  ) {
    return ListTile(
      leading: Icon(icon),
      title: Text(title),
      subtitle: Text(subtitle),
      trailing: const Icon(Icons.chevron_right),
      onTap:
          onTap ??
          () => ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text('$title is not connected for this workspace yet')),
          ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final source = workspace.source;
    return SafeArea(
      child: DefaultTabController(
        length: 2,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
          children: <Widget>[
            Text(workspace.name, style: theme.textTheme.headlineSmall),
            Text(
              source == null || source.isEmpty
                  ? workspaceKindLabel(workspace.kind)
                  : '${workspaceKindLabel(workspace.kind)}\n$source',
            ),
            const SizedBox(height: 12),
            Row(
              children: <Widget>[
                Expanded(
                  child: FilledButton.tonalIcon(
                    onPressed: onOpenFiles,
                    icon: const Icon(Icons.folder_outlined),
                    label: const Text('Files'),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton.tonalIcon(
                    onPressed: workspace.kind == core_proxy.WorkspaceKind.sshRemote
                        ? null
                        : onOpenTerminal,
                    icon: const Icon(Icons.terminal_outlined),
                    label: const Text('Terminal'),
                  ),
                ),
              ],
            ),
            if (workspace.kind == core_proxy.WorkspaceKind.sshRemote)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text(
                  'SSH transport is a separate item. This workspace '
                  'records the grant and target only, no shell is claimed.',
                ),
              ),
            const SizedBox(height: 12),
            _entry(
              context,
              Icons.account_tree_outlined,
              'Repository',
              source == null || source.isEmpty
                  ? 'No Git repository connected'
                  : 'Connect or manage repository: $source',
              onOpenRepository,
            ),
            _entry(
              context,
              Icons.build_outlined,
              'Build and Test',
              'No checks run yet',
              onOpenBuildAndTest,
            ),
            _entry(
              context,
              Icons.language_outlined,
              'Preview',
              'Run your project from Build and Test',
              onOpenPreview,
            ),
            const SizedBox(height: 16),
            const TabBar(
              tabs: <Tab>[Tab(text: 'Chats'), Tab(text: 'Automations')],
            ),
            SizedBox(
              height: 320,
              child: TabBarView(
                children: <Widget>[
                  chats.isEmpty
                      ? const Center(child: Text('No chats in this workspace yet'))
                      : ListView(
                          children: <Widget>[
                            for (final chat in chats)
                              ListTile(
                                leading: const Icon(Icons.chat_bubble_outline),
                                title: Text(chat, maxLines: 2),
                                trailing: const Icon(Icons.chevron_right),
                                onTap: onOpenChat == null
                                    ? null
                                    : () => onOpenChat!(chat),
                              ),
                          ],
                        ),
                  automations.isEmpty
                      ? const Center(
                          child: Text('No automations in this workspace yet'),
                        )
                      : ListView(
                          children: <Widget>[
                            for (final automation in automations)
                              ListTile(
                                leading: const Icon(Icons.schedule_outlined),
                                title: Text(automation, maxLines: 2),
                              ),
                          ],
                        ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
