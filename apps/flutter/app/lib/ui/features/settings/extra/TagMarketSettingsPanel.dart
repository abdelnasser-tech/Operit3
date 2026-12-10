// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import 'ExtraSettingsStore.dart';
import 'ExtraSettingsWidgets.dart';

/// Tag Market settings screen.
///
/// Operit 1: `ui/features/settings/screens/TagMarketScreen.kt` with
/// `TagMarketBilingualData.kt`. Operit 2 has no Tag Market screen at all;
/// `PromptTag` only exists as a legacy Operit 1 migration type. Tags are
/// stored by [ExtraSettingsStore] in Core's preference store, so a tag
/// survives a restart.
class TagMarketSettingsPanel extends StatefulWidget {
  const TagMarketSettingsPanel({
    super.key,
    this.store,
    this.clients = const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()),
  });

  /// The store to read and write. Tests pass an in-memory store; the panel
  /// builds one from [clients] when none is given.
  final ExtraSettingsStore? store;
  final GeneratedCoreProxyClients clients;

  @override
  State<TagMarketSettingsPanel> createState() => _TagMarketSettingsPanelState();
}

class _TagMarketSettingsPanelState extends State<TagMarketSettingsPanel> {
  late final ExtraSettingsStore _store =
      widget.store ?? ExtraSettingsStore.withClients(widget.clients);
  final TextEditingController _searchController = TextEditingController();

  List<PromptTagItem> _tags = const <PromptTagItem>[];
  String _query = '';
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _searchController.addListener(() {
      setState(() {
        _query = _searchController.text;
      });
    });
    unawaited(_load());
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final tags = await _store.loadTags();
      if (mounted) {
        setState(() {
          _tags = tags;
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

  List<PromptTagItem> get _visible {
    final needle = _query.trim().toLowerCase();
    if (needle.isEmpty) {
      return _tags;
    }
    return _tags
        .where(
          (tag) =>
              tag.name.toLowerCase().contains(needle) ||
              tag.kind.name.toLowerCase().contains(needle),
        )
        .toList(growable: false);
  }

  Future<void> _addTag() async {
    final result = await _TagEditDialog.show(
      context,
      title: 'Add tag',
      initialName: '',
      initialKind: PromptTagKind.custom,
    );
    if (result == null || !mounted) {
      return;
    }
    try {
      final updated = await _store.addTag(
        PromptTagItem.create(name: result.$1, kind: result.$2),
      );
      setState(() {
        _tags = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _editTag(PromptTagItem tag) async {
    final result = await _TagEditDialog.show(
      context,
      title: 'Edit tag',
      initialName: tag.name,
      initialKind: tag.kind,
    );
    if (result == null || !mounted) {
      return;
    }
    try {
      final updated = await _store.updateTag(
        tag.copyWith(name: result.$1, kind: result.$2),
      );
      setState(() {
        _tags = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _setEnabled(PromptTagItem tag, bool enabled) async {
    try {
      final updated = await _store.setTagEnabled(tag.id, enabled);
      setState(() {
        _tags = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _deleteTag(PromptTagItem tag) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Delete "${tag.name}"?'),
        content: const Text('This tag is removed from the Tag Market.'),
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
      final updated = await _store.deleteTag(tag.id);
      setState(() {
        _tags = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final visible = _visible;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
      children: <Widget>[
        ExtraSettingsSectionCard(
          title: 'Tag Market',
          subtitle:
              'Tags group prompts and character cards. A disabled tag is kept here but does not apply.',
          children: <Widget>[
            TextField(
              key: const ValueKey('tag-market-search-field'),
              controller: _searchController,
              decoration: InputDecoration(
                hintText: 'Search tags',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _query.isEmpty
                    ? null
                    : IconButton(
                        key: const ValueKey('tag-market-search-clear'),
                        icon: const Icon(Icons.clear_rounded),
                        onPressed: _searchController.clear,
                      ),
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.tonalIcon(
                key: const ValueKey('tag-market-add'),
                onPressed: _addTag,
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('Add tag'),
              ),
            ),
          ],
        ),
        if (_loading)
          const ExtraSettingsSectionCard(
            title: 'Tags',
            children: <Widget>[
              Center(child: CircularProgressIndicator()),
            ],
          )
        else if (visible.isEmpty)
          ExtraSettingsSectionCard(
            title: 'Tags',
            children: <Widget>[
              Text(
                _tags.isEmpty
                    ? 'No tags yet. Add one to start grouping prompts and character cards.'
                    : 'No matching tags',
                key: const ValueKey('tag-market-empty'),
              ),
            ],
          )
        else
          ExtraSettingsSectionCard(
            title: 'Tags',
            children: <Widget>[
              for (final tag in visible)
                Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    SwitchListTile(
                      key: ValueKey('tag-market-tag-${tag.id}'),
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      visualDensity: VisualDensity.compact,
                      title: Text(tag.name),
                      subtitle: Text(tag.kind.name),
                      secondary: IconButton(
                        icon: const Icon(Icons.edit_outlined, size: 20),
                        tooltip: 'Edit tag',
                        onPressed: () => _editTag(tag),
                      ),
                      value: tag.enabled,
                      onChanged: (enabled) => _setEnabled(tag, enabled),
                    ),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton.icon(
                        key: ValueKey('tag-market-delete-${tag.id}'),
                        onPressed: () => _deleteTag(tag),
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

/// The add/edit dialog for one tag: a name and a kind.
class _TagEditDialog extends StatefulWidget {
  const _TagEditDialog({
    required this.title,
    required this.initialName,
    required this.initialKind,
  });

  final String title;
  final String initialName;
  final PromptTagKind initialKind;

  static Future<(String, PromptTagKind)?> show(
    BuildContext context, {
    required String title,
    required String initialName,
    required PromptTagKind initialKind,
  }) {
    return showDialog<(String, PromptTagKind)>(
      context: context,
      builder: (context) => _TagEditDialog(
        title: title,
        initialName: initialName,
        initialKind: initialKind,
      ),
    );
  }

  @override
  State<_TagEditDialog> createState() => _TagEditDialogState();
}

class _TagEditDialogState extends State<_TagEditDialog> {
  late final TextEditingController _nameController =
      TextEditingController(text: widget.initialName);
  late PromptTagKind _kind = widget.initialKind;

  @override
  void dispose() {
    _nameController.dispose();
    super.dispose();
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
            label: 'Tag name',
            hint: 'e.g. coding',
            autofocus: true,
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<PromptTagKind>(
            key: const ValueKey('tag-market-kind'),
            initialValue: _kind,
            decoration: const InputDecoration(
              labelText: 'Kind',
              border: OutlineInputBorder(),
            ),
            items: <DropdownMenuItem<PromptTagKind>>[
              for (final kind in PromptTagKind.values)
                DropdownMenuItem<PromptTagKind>(
                  value: kind,
                  child: Text(kind.name),
                ),
            ],
            onChanged: (kind) {
              if (kind != null) {
                setState(() {
                  _kind = kind;
                });
              }
            },
          ),
        ],
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () =>
              Navigator.of(context).pop((_nameController.text, _kind)),
          child: const Text('Save'),
        ),
      ],
    );
  }
}
