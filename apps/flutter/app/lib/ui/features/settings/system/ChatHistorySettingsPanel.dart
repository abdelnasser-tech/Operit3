// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// Chat History settings, ported from Operit 1
/// ChatHistorySettingsScreen: per-group stats, search, batch select
/// and delete, and residual cleanup of empty unlocked chats. Locked
/// chats are never deleted, matching the drawer's delete rule.
/// Batch group moves selected chats with updateChatGroups. Memory
/// rebuild with window size and time scope stays in the Memory
/// package, which owns the memory store and has no Dart proxy.
class ChatHistorySettingsPanel extends StatefulWidget {
  const ChatHistorySettingsPanel({super.key, this.clients});

  final GeneratedCoreProxyClients? clients;

  @override
  State<ChatHistorySettingsPanel> createState() =>
      _ChatHistorySettingsPanelState();
}

class _ChatHistorySettingsPanelState extends State<ChatHistorySettingsPanel> {
  late final GeneratedCoreProxyClients _clients =
      widget.clients ??
      const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
  final TextEditingController _search = TextEditingController();
  final Set<String> _selected = <String>{};
  List<core_proxy.ChatHistoryListItem>? _chats;
  Object? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final chats = await _clients.chatRuntimeHolderMain
          .chatHistoryListItemsFlow()
          .first;
      if (mounted) {
        setState(() {
          _chats = chats;
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  List<core_proxy.ChatHistoryListItem> get _visible {
    final chats = _chats ?? const <core_proxy.ChatHistoryListItem>[];
    final needle = _search.text.trim().toLowerCase();
    if (needle.isEmpty) return chats;
    return chats
        .where(
          (chat) =>
              chat.title.toLowerCase().contains(needle) ||
              (chat.group ?? '').toLowerCase().contains(needle) ||
              (chat.workspaceName ?? '').toLowerCase().contains(needle),
        )
        .toList(growable: false);
  }

  Future<void> _deleteSelected() async {
    final targets = _visible
        .where((chat) => _selected.contains(chat.id) && !chat.locked)
        .toList(growable: false);
    if (targets.isEmpty) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete selected chats'),
        content: Text(
          'Delete ${targets.length} chat${targets.length == 1 ? '' : 's'}? '
          'Locked chats are kept. This cannot be undone.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => _busy = true);
    var deleted = 0;
    for (final chat in targets) {
      try {
        if (await _clients.chatRuntimeHolderMain.deleteChatHistory(
          chatId: chat.id,
        )) {
          deleted++;
        }
      } catch (_) {
        // Counted below as not deleted, the list reload shows truth.
      }
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _selected.clear();
    });
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Deleted $deleted of ${targets.length} chats.')),
    );
    await _load();
  }

  /// Moves every selected chat to one group, a new group name, or
  /// Ungrouped. Locked chats can move, grouping never deletes.
  Future<void> _moveSelectedToGroup() async {
    final targets = _visible
        .where((chat) => _selected.contains(chat.id))
        .toList(growable: false);
    if (targets.isEmpty) return;
    final existing = <String>{
      for (final chat in _chats ?? const <core_proxy.ChatHistoryListItem>[])
        if (chat.group != null && chat.group!.isNotEmpty) chat.group!,
    }.toList()..sort();
    final controller = TextEditingController();
    final groupName = await showDialog<String?>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Move ${targets.length} chats to group'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              for (final group in existing)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  title: Text(group),
                  onTap: () => Navigator.of(context).pop(group),
                ),
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                title: const Text('Ungrouped'),
                onTap: () => Navigator.of(context).pop(''),
              ),
              TextField(
                controller: controller,
                decoration: const InputDecoration(labelText: 'New group name'),
              ),
            ],
          ),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(null),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(controller.text.trim()),
            child: const Text('Move'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (groupName == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await _clients.chatRuntimeHolderMain.updateChatGroups(
        chatIds: targets.map((chat) => chat.id).toList(growable: false),
        groupName: groupName.isEmpty ? null : groupName,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Moved ${targets.length} chats to '
            '${groupName.isEmpty ? 'Ungrouped' : groupName}.',
          ),
        ),
      );
      _selected.clear();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Group move failed: $error')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    await _load();
  }

  Future<void> _cleanupResidual() async {
    final residual = (_chats ?? const <core_proxy.ChatHistoryListItem>[])
        .where((chat) => chat.messageCount == 0 && !chat.locked && !chat.pinned)
        .toList(growable: false);
    if (residual.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No empty unlocked chats to clean up.')),
      );
      return;
    }
    setState(() {
      _selected
        ..clear()
        ..addAll(residual.map((chat) => chat.id));
    });
    await _deleteSelected();
  }

  @override
  Widget build(BuildContext context) {
    final chats = _chats;
    final groups = <String, List<core_proxy.ChatHistoryListItem>>{};
    for (final chat in chats ?? const <core_proxy.ChatHistoryListItem>[]) {
      groups.putIfAbsent(chat.group ?? 'Ungrouped', () => []).add(chat);
    }
    final totalMessages = (chats ?? const <core_proxy.ChatHistoryListItem>[])
        .fold<int>(0, (sum, chat) => sum + chat.messageCount);
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
      children: <Widget>[
        Text('Chat history', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 4),
        Text(
          chats == null
              ? 'Loading chats.'
              : '${chats.length} chats, $totalMessages messages, '
                    '${groups.length} groups. '
                    '${chats.where((c) => c.locked).length} locked, '
                    '${chats.where((c) => c.pinned).length} pinned, '
                    '${chats.where((c) => c.workspaceId != null).length} '
                    'bound to a workspace.',
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              'Could not load chats: $_error',
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
        const SizedBox(height: 8),
        for (final entry in groups.entries)
          ListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            title: Text(entry.key),
            subtitle: Text(
              '${entry.value.length} chats, '
              '${entry.value.fold<int>(0, (s, c) => s + c.messageCount)} messages',
            ),
          ),
        const SizedBox(height: 8),
        TextField(
          controller: _search,
          decoration: const InputDecoration(
            labelText: 'Search chats',
            helperText: 'Matches title, group, and workspace name.',
            prefixIcon: Icon(Icons.search),
          ),
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: <Widget>[
            FilledButton.icon(
              onPressed: _busy || _selected.isEmpty ? null : _deleteSelected,
              icon: const Icon(Icons.delete_outline),
              label: Text('Delete selected (${_selected.length})'),
            ),
            OutlinedButton.icon(
              onPressed: _busy || _selected.isEmpty
                  ? null
                  : _moveSelectedToGroup,
              icon: const Icon(Icons.drive_file_move_outline),
              label: Text('Move selected to group (${_selected.length})'),
            ),
            OutlinedButton.icon(
              onPressed: _busy
                  ? null
                  : () => setState(() {
                      _selected
                        ..clear()
                        ..addAll(
                          _visible
                              .where((chat) => !chat.locked)
                              .map((chat) => chat.id),
                        );
                    }),
              icon: const Icon(Icons.select_all),
              label: const Text('Select all unlocked'),
            ),
            OutlinedButton.icon(
              onPressed: _busy ? null : _cleanupResidual,
              icon: const Icon(Icons.cleaning_services_outlined),
              label: const Text('Clean up empty chats'),
            ),
            OutlinedButton.icon(
              onPressed: _busy ? null : _load,
              icon: const Icon(Icons.refresh),
              label: const Text('Refresh'),
            ),
          ],
        ),
        const SizedBox(height: 8),
        for (final chat in _visible)
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            dense: true,
            value: _selected.contains(chat.id),
            onChanged: chat.locked
                ? null
                : (value) => setState(() {
                    if (value == true) {
                      _selected.add(chat.id);
                    } else {
                      _selected.remove(chat.id);
                    }
                  }),
            title: Text(chat.title.isEmpty ? '(untitled)' : chat.title),
            subtitle: Text(
              '${chat.messageCount} messages'
              '${chat.group == null ? '' : ', ${chat.group}'}'
              '${chat.workspaceName == null ? '' : ', workspace ${chat.workspaceName}'}'
              '${chat.locked ? ', locked' : ''}'
              '${chat.pinned ? ', pinned' : ''}'
              '\nUpdated ${chat.updatedAt}',
            ),
            isThreeLine: true,
          ),
      ],
    );
  }
}
