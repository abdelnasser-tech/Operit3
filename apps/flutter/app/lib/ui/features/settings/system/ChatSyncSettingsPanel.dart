// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// Chat sync and per-chat workspace settings.
///
/// Stored in extra_settings chat_sync_v1. The Rust chat history manager
/// reads the same key when a chat is deleted, so defaults here and in Rust
/// must agree: deleting the private workspace with its chat is off.
class ChatSyncSettings {
  const ChatSyncSettings({this.deletePrivateWorkspaceWithChat = false});

  static const String fileName = 'extra_settings.preferences.json';
  static const String key = 'chat_sync_v1';

  /// Delete a chat's private workspace when the chat is deleted.
  ///
  /// Off by default: chat outputs have historically survived deletion.
  /// When on, files are removed only when no remaining chat, branches
  /// included, shares the directory. A connected user workspace is never
  /// deleted with a chat.
  final bool deletePrivateWorkspaceWithChat;

  factory ChatSyncSettings.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    return ChatSyncSettings(
      deletePrivateWorkspaceWithChat:
          json['deletePrivateWorkspaceWithChat'] == true,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'deletePrivateWorkspaceWithChat': deletePrivateWorkspaceWithChat,
  };

  ChatSyncSettings copyWith({bool? deletePrivateWorkspaceWithChat}) {
    return ChatSyncSettings(
      deletePrivateWorkspaceWithChat:
          deletePrivateWorkspaceWithChat ??
          this.deletePrivateWorkspaceWithChat,
    );
  }

  /// Loads settings, falling back to defaults on any storage failure.
  static Future<ChatSyncSettings> load([
    GeneratedCoreProxyClients? clients,
  ]) async {
    try {
      final stored =
          await (clients ??
                  const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()))
              .preferencesPreferenceStorageManager
              .getPreference(fileName: fileName, key: key);
      return ChatSyncSettings.fromJson(stored);
    } catch (_) {
      return const ChatSyncSettings();
    }
  }
}

class ChatSyncSettingsPanel extends StatefulWidget {
  const ChatSyncSettingsPanel({super.key});

  @override
  State<ChatSyncSettingsPanel> createState() => _ChatSyncSettingsPanelState();
}

class _ChatSyncSettingsPanelState extends State<ChatSyncSettingsPanel> {
  final GeneratedCoreProxyClients _clients = const GeneratedCoreProxyClients(
    ProxyCoreRuntimeBridge(),
  );
  ChatSyncSettings _settings = const ChatSyncSettings();
  bool _loaded = false;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    final settings = await ChatSyncSettings.load(_clients);
    if (!mounted) return;
    setState(() {
      _settings = settings;
      _loaded = true;
    });
  }

  Future<void> _save(ChatSyncSettings next) async {
    setState(() => _settings = next);
    try {
      await _clients.preferencesPreferenceStorageManager.setPreference(
        fileName: ChatSyncSettings.fileName,
        key: ChatSyncSettings.key,
        value: next.toJson(),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Chat Sync save failed: $error')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final s = _settings;
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: <Widget>[
          Text('Chat Sync', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text(
            'Link your devices once and chats sync automatically between '
            'them. Pairing uses a six-digit one-time code with a SPAKE2 '
            'exchange, so the code itself never travels and cannot be '
            'checked offline, and joining a device space needs approval '
            'on a device already in it. Sync traffic is encrypted end to '
            'end between your paired devices, there is no account and no '
            'chat server holding your conversations.',
          ),
          if (!_loaded) const LinearProgressIndicator(),
          const SizedBox(height: 16),
          Text('Linking devices', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          const Text(
            'Pair and approve devices under Settings, Runtime, Device '
            'Space. From there you can also unpair a device, remove a '
            'member, or leave the space, which revokes that device from '
            'future sync. Conflicts resolve by record revision, '
            'deletions travel as tombstones so a returning device cannot '
            'resurrect them, and a consistency pass verifies both '
            'devices materialized the same content after each exchange.',
          ),
          const Divider(height: 32),
          Text('What syncs', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          const Text(
            'Between paired storage devices: chats and messages, '
            'preferences, workspace bindings and files, runtime files, '
            'network control, and plugin storage. Provider '
            'configurations sync as preferences, which today includes '
            'the API keys stored inside them, encrypted in transit and '
            'only ever to devices you paired and approved. Per-category '
            'sync scope, including a separate opt-in for credentials, '
            'is not available yet, unpair a device to stop all of it.',
          ),
          const Divider(height: 32),
          Text('Per-chat workspace', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          const Text(
            'Every chat is one unified conversation with the full agent, '
            'there is no separate chat mode and code mode. Each chat '
            'gets its own private workspace automatically for uploads '
            'and outputs, or you can connect it to a workspace you '
            'created from the workspace picker in the chat. '
            'Disconnecting returns the chat to its private workspace. '
            'A connected workspace is never deleted with a chat.',
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Delete private workspace with chat'),
            subtitle: const Text(
              'Off by default, chat outputs survive deletion. When on, '
              'deleting a chat also deletes its private workspace files, '
              'unless another chat or branch still shares that '
              'directory, in which case only this chat binding is '
              'removed. This setting itself syncs to paired devices.',
            ),
            value: s.deletePrivateWorkspaceWithChat,
            onChanged: (v) =>
                unawaited(_save(s.copyWith(deletePrivateWorkspaceWithChat: v))),
          ),
        ],
      ),
    );
  }
}
