// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import 'ExtraSettingsStore.dart';
import 'ExtraSettingsWidgets.dart';

/// Custom Emoji management screen.
///
/// Operit 1: `ui/features/settings/screens/CustomEmojiManagementScreen.kt`.
/// Operit 2 has no management screen; the Rust side is only the
/// `CustomEmoji` model (`id`, `name`, `path`) plus one-line stub
/// `CustomEmojiPreferences` and `CustomEmojiRepository` structs, with no
/// live repository. Emoji are stored by [ExtraSettingsStore] in Core's
/// preference store, in the same `id` / `name` / `path` shape, so a list
/// survives a restart.
class CustomEmojiSettingsPanel extends StatefulWidget {
  const CustomEmojiSettingsPanel({
    super.key,
    this.store,
    this.clients = const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()),
  });

  /// The store to read and write. Tests pass an in-memory store; the panel
  /// builds one from [clients] when none is given.
  final ExtraSettingsStore? store;
  final GeneratedCoreProxyClients clients;

  @override
  State<CustomEmojiSettingsPanel> createState() =>
      _CustomEmojiSettingsPanelState();
}

class _CustomEmojiSettingsPanelState extends State<CustomEmojiSettingsPanel> {
  late final ExtraSettingsStore _store =
      widget.store ?? ExtraSettingsStore.withClients(widget.clients);

  List<CustomEmojiItem> _emoji = const <CustomEmojiItem>[];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      final emoji = await _store.loadEmoji();
      if (mounted) {
        setState(() {
          _emoji = emoji;
          _loading = false;
        });
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _loading = false;
        });
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _addEmoji() async {
    final result = await _EmojiEditDialog.show(
      context,
      title: 'Add custom emoji',
      initial: null,
    );
    if (result == null || !mounted) {
      return;
    }
    try {
      final updated = await _store.addEmoji(result);
      setState(() {
        _emoji = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _editEmoji(CustomEmojiItem emoji) async {
    final result = await _EmojiEditDialog.show(
      context,
      title: 'Edit custom emoji',
      initial: emoji,
    );
    if (result == null || !mounted) {
      return;
    }
    try {
      final updated = await _store.updateEmoji(result);
      setState(() {
        _emoji = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _setEnabled(CustomEmojiItem emoji, bool enabled) async {
    try {
      final updated = await _store.setEmojiEnabled(emoji.id, enabled);
      setState(() {
        _emoji = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _deleteEmoji(CustomEmojiItem emoji) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Delete ":${emoji.name}:"?'),
        content: const Text('This custom emoji is removed.'),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) {
      return;
    }
    try {
      final updated = await _store.deleteEmoji(emoji.id);
      setState(() {
        _emoji = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
      children: <Widget>[
        ExtraSettingsSectionCard(
          title: 'Custom Emoji',
          subtitle:
              'Add your own emoji by name and image path. A disabled emoji is kept here but does not apply.',
          children: <Widget>[
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.tonalIcon(
                key: const ValueKey('custom-emoji-add'),
                onPressed: _addEmoji,
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('Add custom emoji'),
              ),
            ),
          ],
        ),
        if (_loading)
          const ExtraSettingsSectionCard(
            title: 'Emoji',
            children: <Widget>[
              Center(child: CircularProgressIndicator()),
            ],
          )
        else if (_emoji.isEmpty)
          const ExtraSettingsSectionCard(
            title: 'Emoji',
            children: <Widget>[
              Text(
                'No custom emoji yet. Add one by name and image path.',
                key: ValueKey('custom-emoji-empty'),
              ),
            ],
          )
        else
          ExtraSettingsSectionCard(
            title: 'Emoji',
            children: <Widget>[
              for (final emoji in _emoji)
                Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    SwitchListTile(
                      key: ValueKey('custom-emoji-${emoji.id}'),
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      visualDensity: VisualDensity.compact,
                      title: Text(':${emoji.name}:'),
                      subtitle: emoji.path.isEmpty
                          ? null
                          : Text(emoji.path),
                      secondary: IconButton(
                        icon: const Icon(Icons.edit_outlined, size: 20),
                        tooltip: 'Edit custom emoji',
                        onPressed: () => _editEmoji(emoji),
                      ),
                      value: emoji.enabled,
                      onChanged: (enabled) => _setEnabled(emoji, enabled),
                    ),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton.icon(
                        key: ValueKey('custom-emoji-delete-${emoji.id}'),
                        onPressed: () => _deleteEmoji(emoji),
                        icon: const Icon(
                          Icons.delete_outline_rounded,
                          size: 18,
                        ),
                        label: const Text('Delete'),
                      ),
                    ),
                  ],
                ),
            ],
          ),
      ],
    );
  }
}

/// The add/edit dialog for one custom emoji: a name and an image path.
class _EmojiEditDialog extends StatefulWidget {
  const _EmojiEditDialog({required this.title, required this.initial});

  final String title;
  final CustomEmojiItem? initial;

  static Future<CustomEmojiItem?> show(
    BuildContext context, {
    required String title,
    required CustomEmojiItem? initial,
  }) {
    return showDialog<CustomEmojiItem>(
      context: context,
      builder: (context) => _EmojiEditDialog(title: title, initial: initial),
    );
  }

  @override
  State<_EmojiEditDialog> createState() => _EmojiEditDialogState();
}

class _EmojiEditDialogState extends State<_EmojiEditDialog> {
  late final TextEditingController _nameController =
      TextEditingController(text: widget.initial?.name ?? '');
  late final TextEditingController _pathController =
      TextEditingController(text: widget.initial?.path ?? '');

  @override
  void dispose() {
    _nameController.dispose();
    _pathController.dispose();
    super.dispose();
  }

  CustomEmojiItem _result() {
    final initial = widget.initial;
    if (initial == null) {
      return CustomEmojiItem.create(
        name: _nameController.text,
        path: _pathController.text,
      );
    }
    return initial.copyWith(
      name: _nameController.text,
      path: _pathController.text,
    );
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          ExtraSettingsTextField(
            controller: _nameController,
            label: 'Name',
            hint: 'e.g. wave',
            autofocus: true,
          ),
          ExtraSettingsTextField(
            controller: _pathController,
            label: 'Image path',
            hint: 'e.g. /sdcard/emoji/wave.png',
          ),
        ],
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(_result()),
          child: const Text('Save'),
        ),
      ],
    );
  }
}
