// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import 'ExtraSettingsStore.dart';
import 'ExtraSettingsWidgets.dart';
import 'TagMarketPresets.dart';

/// Tag Market settings screen.
///
/// Operit 1: `ui/features/settings/screens/TagMarketScreen.kt` with
/// `TagMarketBilingualData.kt`. Operit 1's screen was NOT a list of the
/// user's tags: it was a preset market, 13 presets grouped by category
/// (Tone Style, Character Setting, Special Function, Creative Writing),
/// each card showing an icon, a name, a type badge, a description, and a
/// preview of the prompt text, with an Add button that copies the preset
/// into the tag library (name editable, description and prompt content
/// copied as-is) and a "Saved" toast for 1.5 seconds. The library itself
/// lived in `PromptTagManager` and started empty, which is why the
/// Operit 3 screen, which showed only the library, looked pointless when
/// empty. This screen keeps both parts, in Operit 1's shape: "My tags"
/// (the library) on top, and the "Tag Market" preset catalogue below,
/// so the screen is never empty on first open.
///
/// A tag is a prompt snippet: Operit 1's prompt tag model has a name, a
/// description, prompt content, a tag type, and created/updated times,
/// and a character card carries `attachedTagIds`; when the card is used
/// the attached tags' prompt content is appended to the system prompt.
/// Here a tag also records which prompts and character cards it applies
/// to, by name, shown as a count on each library row, and
/// [PromptTagItem.promptContentForTags] builds the prompt text for the
/// enabled tags. Tags are stored by [ExtraSettingsStore] in Core's
/// preference store, so a tag survives a restart.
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

  /// Presets whose prompt content is expanded to the full text, by name.
  final Set<String> _expandedPresets = <String>{};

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

  /// Operit 1's save toast: "Saved", shown for 1.5 seconds, and the
  /// screen stays put so the user can keep adding.
  void _showSaved() {
    if (!mounted) {
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Saved'),
        duration: Duration(milliseconds: 1500),
      ),
    );
  }

  bool _matches(String needle, List<String> fields) {
    if (needle.isEmpty) {
      return true;
    }
    return fields.any((field) => field.toLowerCase().contains(needle));
  }

  List<PromptTagItem> get _visibleTags {
    final needle = _query.trim().toLowerCase();
    return _tags
        .where(
          (tag) => _matches(needle, <String>[
            tag.name,
            tag.kind.name,
            tag.category,
            tag.description,
          ]),
        )
        .toList(growable: false);
  }

  List<PresetTag> get _visiblePresets {
    final needle = _query.trim().toLowerCase();
    return tagMarketPresets
        .where(
          (preset) => _matches(needle, <String>[
            preset.name,
            preset.kind.name,
            preset.category,
            preset.description,
          ]),
        )
        .toList(growable: false);
  }

  /// The market categories in Operit 1 order, first appearance in the
  /// preset list, not alphabetical: Tone Style, Character Setting,
  /// Special Function, Creative Writing.
  List<String> get _presetCategories {
    final categories = <String>[];
    for (final preset in _visiblePresets) {
      if (!categories.contains(preset.category)) {
        categories.add(preset.category);
      }
    }
    return categories;
  }

  bool _isInstalled(PresetTag preset) {
    return _tags.any(
      (tag) => tag.name.toLowerCase() == preset.name.toLowerCase(),
    );
  }

  Future<void> _addTag() async {
    final result = await _TagEditDialog.show(
      context,
      title: 'Add tag',
      initial: null,
    );
    if (result == null || !mounted) {
      return;
    }
    try {
      final updated = await _store.addTag(result);
      setState(() {
        _tags = updated;
      });
      _showSaved();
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
      initial: tag,
    );
    if (result == null || !mounted) {
      return;
    }
    try {
      final updated = await _store.updateTag(result);
      setState(() {
        _tags = updated;
      });
      _showSaved();
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  /// Operit 1's Add flow for a preset: a dialog that says "Add to tag
  /// library <name>", with the name editable and defaulting to the preset
  /// name, and the preset's description and prompt content copied as-is.
  Future<void> _addPreset(PresetTag preset) async {
    final name = await _PresetAddDialog.show(context, preset: preset);
    if (name == null || !mounted) {
      return;
    }
    try {
      final updated = await _store.installPreset(
        name: name,
        description: preset.description,
        promptContent: preset.promptContent,
        category: preset.category,
        kind: preset.kind,
      );
      setState(() {
        _tags = updated;
      });
      _showSaved();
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
    final visibleTags = _visibleTags;
    final visiblePresets = _visiblePresets;
    final categories = _presetCategories;
    final searching = _query.trim().isNotEmpty;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
      children: <Widget>[
        ExtraSettingsSectionCard(
          title: 'Tag Market',
          subtitle:
              'Tags group prompts and character cards. Install a preset from the Tag Market below, or create your own. A disabled tag is kept here but does not apply.',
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
            title: 'My tags',
            children: <Widget>[
              Center(child: CircularProgressIndicator()),
            ],
          )
        else if (visibleTags.isEmpty)
          ExtraSettingsSectionCard(
            title: 'My tags',
            children: <Widget>[
              Text(
                _tags.isEmpty
                    ? 'No tags in your library yet. Add one from the Tag Market below, or create your own.'
                    : 'No matching tags',
                key: const ValueKey('tag-market-empty'),
              ),
            ],
          )
        else
          ExtraSettingsSectionCard(
            title: 'My tags',
            children: <Widget>[
              for (final tag in visibleTags)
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
                      subtitle: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          Text(
                            <String>[
                              tag.kind.name,
                              if (tag.category.isNotEmpty) tag.category,
                            ].join(' · '),
                          ),
                          Text(tag.usageLabel),
                          if (tag.description.isNotEmpty)
                            Text(tag.description),
                        ],
                      ),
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
        // The market itself, Operit 1's screen: presets grouped by
        // category, each card with an icon, a name, a type badge, a
        // description, a preview of the prompt text, and an Add button.
        // It is always here, so this screen is never empty.
        if (!_loading) ...<Widget>[
          if (visiblePresets.isEmpty && searching)
            const ExtraSettingsSectionCard(
              title: 'Tag Market',
              children: <Widget>[
                Text('No matching presets'),
              ],
            )
          else
            for (final category in categories)
              ExtraSettingsSectionCard(
                title: category,
                children: <Widget>[
                  for (final preset in visiblePresets.where(
                    (item) => item.category == category,
                  ))
                    _PresetCard(
                      preset: preset,
                      installed: _isInstalled(preset),
                      expanded: _expandedPresets.contains(preset.name),
                      onToggleExpanded: () {
                        setState(() {
                          if (_expandedPresets.contains(preset.name)) {
                            _expandedPresets.remove(preset.name);
                          } else {
                            _expandedPresets.add(preset.name);
                          }
                        });
                      },
                      onAdd: () => _addPreset(preset),
                    ),
                ],
              ),
        ],
      ],
    );
  }
}

/// One preset card in the market, Operit 1's `PresetTagCard`: an icon, a
/// name, a type badge, a description about two lines high, the prompt
/// content previewed at up to 6 lines, and an Add button on the right.
class _PresetCard extends StatelessWidget {
  const _PresetCard({
    required this.preset,
    required this.installed,
    required this.expanded,
    required this.onToggleExpanded,
    required this.onAdd,
  });

  final PresetTag preset;
  final bool installed;
  final bool expanded;
  final VoidCallback onToggleExpanded;
  final VoidCallback onAdd;

  static IconData _iconFor(String name) {
    switch (name) {
      case 'favorite':
        return Icons.favorite;
      case 'psychology':
        return Icons.psychology;
      case 'shield':
        return Icons.shield;
      case 'book':
        return Icons.book;
      default:
        return Icons.label;
    }
  }

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final slug = preset.name.toLowerCase().replaceAll(' ', '-');
    return Card(
      key: ValueKey('tag-market-preset-$slug'),
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Row(
              children: <Widget>[
                Icon(
                  _iconFor(preset.icon),
                  size: 20,
                  color: colorScheme.primary,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    preset.name,
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                  ),
                ),
                Chip(
                  label: Text(
                    preset.kind.name,
                    style: const TextStyle(fontSize: 10),
                  ),
                  visualDensity: VisualDensity.compact,
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              preset.description,
              style: TextStyle(color: colorScheme.onSurfaceVariant),
            ),
            const SizedBox(height: 8),
            Text(
              'Prompt',
              style: Theme.of(context).textTheme.labelMedium,
            ),
            Text(
              preset.promptContent,
              key: ValueKey('tag-market-preset-content-$slug'),
              style: TextStyle(
                color: colorScheme.onSurfaceVariant,
                fontSize: 13,
              ),
              maxLines: expanded ? null : 6,
              overflow: expanded ? null : TextOverflow.ellipsis,
            ),
            TextButton(
              onPressed: onToggleExpanded,
              child: Text(expanded ? 'Show less' : 'Show more'),
            ),
            Align(
              alignment: Alignment.centerRight,
              child: installed
                  ? FilledButton.tonalIcon(
                      key: ValueKey('tag-market-preset-add-$slug'),
                      onPressed: null,
                      icon: const Icon(Icons.check_rounded, size: 18),
                      label: const Text('Added'),
                    )
                  : FilledButton.icon(
                      key: ValueKey('tag-market-preset-add-$slug'),
                      onPressed: onAdd,
                      icon: const Icon(Icons.add_rounded, size: 18),
                      label: const Text('Add'),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Operit 1's preset Add dialog: "Add to tag library <name>", with the
/// name editable and defaulting to the preset name. The description and
/// prompt content are copied as-is, so they are shown read-only here.
class _PresetAddDialog extends StatefulWidget {
  const _PresetAddDialog({required this.preset});

  final PresetTag preset;

  static Future<String?> show(
    BuildContext context, {
    required PresetTag preset,
  }) {
    return showDialog<String>(
      context: context,
      builder: (context) => _PresetAddDialog(preset: preset),
    );
  }

  @override
  State<_PresetAddDialog> createState() => _PresetAddDialogState();
}

class _PresetAddDialogState extends State<_PresetAddDialog> {
  late final TextEditingController _nameController =
      TextEditingController(text: widget.preset.name);

  @override
  void dispose() {
    _nameController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Add tag'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text('Add to tag library "${widget.preset.name}"'),
          ExtraSettingsTextField(
            controller: _nameController,
            label: 'Tag name',
            hint: widget.preset.name,
            autofocus: true,
          ),
          const SizedBox(height: 8),
          Text(widget.preset.description),
        ],
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          key: const ValueKey('tag-market-preset-confirm'),
          onPressed: () =>
              Navigator.of(context).pop(_nameController.text),
          child: const Text('Add'),
        ),
      ],
    );
  }
}

/// The add/edit dialog for one library tag: a name and a kind (as before),
/// plus everything Operit 1's prompt tag model carries, description, prompt
/// content, and category, and what the tag groups: prompt names and
/// character card names to attach, as chips.
class _TagEditDialog extends StatefulWidget {
  const _TagEditDialog({
    required this.title,
    required this.initial,
  });

  final String title;

  /// The tag being edited, or null for a new tag.
  final PromptTagItem? initial;

  static Future<PromptTagItem?> show(
    BuildContext context, {
    required String title,
    required PromptTagItem? initial,
  }) {
    return showDialog<PromptTagItem>(
      context: context,
      builder: (context) => _TagEditDialog(
        title: title,
        initial: initial,
      ),
    );
  }

  @override
  State<_TagEditDialog> createState() => _TagEditDialogState();
}

class _TagEditDialogState extends State<_TagEditDialog> {
  late final TextEditingController _nameController =
      TextEditingController(text: widget.initial?.name ?? '');
  late final TextEditingController _categoryController =
      TextEditingController(text: widget.initial?.category ?? '');
  late final TextEditingController _descriptionController =
      TextEditingController(text: widget.initial?.description ?? '');
  late final TextEditingController _promptContentController =
      TextEditingController(text: widget.initial?.promptContent ?? '');
  late final TextEditingController _promptController =
      TextEditingController();
  late final TextEditingController _cardController =
      TextEditingController();
  late PromptTagKind _kind = widget.initial?.kind ?? PromptTagKind.custom;
  late List<String> _promptIds =
      List<String>.from(widget.initial?.promptIds ?? const <String>[]);
  late final List<String> _cardIds = List<String>.from(
    widget.initial?.characterCardIds ?? const <String>[],
  );

  @override
  void dispose() {
    _nameController.dispose();
    _categoryController.dispose();
    _descriptionController.dispose();
    _promptContentController.dispose();
    _promptController.dispose();
    _cardController.dispose();
    super.dispose();
  }

  PromptTagItem _buildResult() {
    final initial = widget.initial;
    if (initial != null) {
      return initial.copyWith(
        name: _nameController.text,
        kind: _kind,
        category: _categoryController.text.trim(),
        description: _descriptionController.text,
        promptContent: _promptContentController.text,
        promptIds: _promptIds,
        characterCardIds: _cardIds,
      );
    }
    return PromptTagItem.create(
      name: _nameController.text,
      kind: _kind,
      category: _categoryController.text.trim(),
      description: _descriptionController.text,
      promptContent: _promptContentController.text,
      promptIds: _promptIds,
      characterCardIds: _cardIds,
    );
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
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
            ExtraSettingsTextField(
              controller: _categoryController,
              label: 'Category',
              hint: 'e.g. Tone Style',
            ),
            ExtraSettingsTextField(
              controller: _descriptionController,
              label: 'Description',
              hint: 'What this tag does',
              maxLines: 2,
            ),
            ExtraSettingsTextField(
              controller: _promptContentController,
              label: 'Prompt content',
              hint: 'Prompt text this tag adds when it applies',
              maxLines: 4,
            ),
            const SizedBox(height: 12),
            Text(
              'Prompts',
              style: Theme.of(context).textTheme.labelMedium,
            ),
            Row(
              children: <Widget>[
                Expanded(
                  child: ExtraSettingsTextField(
                    controller: _promptController,
                    label: 'Prompt name',
                    hint: 'e.g. code review',
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  key: const ValueKey('tag-market-add-prompt'),
                  icon: const Icon(Icons.add_rounded),
                  tooltip: 'Add prompt',
                  onPressed: () {
                    final name = _promptController.text.trim();
                    if (name.isEmpty || _promptIds.contains(name)) {
                      return;
                    }
                    setState(() {
                      _promptIds = <String>[..._promptIds, name];
                      _promptController.clear();
                    });
                  },
                ),
              ],
            ),
            if (_promptIds.isNotEmpty)
              Wrap(
                spacing: 6,
                children: <Widget>[
                  for (final prompt in _promptIds)
                    Chip(
                      label: Text(prompt),
                      onDeleted: () {
                        setState(() {
                          _promptIds = _promptIds
                              .where((item) => item != prompt)
                              .toList();
                        });
                      },
                    ),
                ],
              ),
            const SizedBox(height: 12),
            Text(
              'Character cards',
              style: Theme.of(context).textTheme.labelMedium,
            ),
            Row(
              children: <Widget>[
                Expanded(
                  child: ExtraSettingsTextField(
                    controller: _cardController,
                    label: 'Character card name',
                    hint: 'e.g. Guardian Knight',
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  key: const ValueKey('tag-market-add-card'),
                  icon: const Icon(Icons.add_rounded),
                  tooltip: 'Add character card',
                  onPressed: () {
                    final name = _cardController.text.trim();
                    if (name.isEmpty || _cardIds.contains(name)) {
                      return;
                    }
                    setState(() {
                      _cardIds.add(name);
                      _cardController.clear();
                    });
                  },
                ),
              ],
            ),
            if (_cardIds.isNotEmpty)
              Wrap(
                spacing: 6,
                children: <Widget>[
                  for (final card in _cardIds)
                    Chip(
                      label: Text(card),
                      onDeleted: () {
                        setState(() {
                          _cardIds.remove(card);
                        });
                      },
                    ),
                ],
              ),
          ],
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(_buildResult()),
          child: const Text('Save'),
        ),
      ],
    );
  }
}
