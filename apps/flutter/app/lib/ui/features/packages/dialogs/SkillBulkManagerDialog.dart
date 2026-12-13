// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../model/ExtensionCatalogController.dart';

enum _SkillStatusFilter { all, enabled, disabled, problem }

/// Bulk skill management: multi-select enable and disable, status
/// filter, counts, in-app SKILL.md editor, and delete with undo.
///
/// Undo restores the exact captured SKILL.md content, description,
/// scope and AI visibility. Extra files in the skill directory are
/// not captured, so the delete confirmation says so plainly.
class SkillBulkManagerDialog extends StatefulWidget {
  const SkillBulkManagerDialog({super.key, required this.controller});

  final ExtensionCatalogController controller;

  static Future<void> show(
    BuildContext context, {
    required ExtensionCatalogController controller,
  }) {
    return showDialog<void>(
      context: context,
      builder: (context) => SkillBulkManagerDialog(controller: controller),
    );
  }

  @override
  State<SkillBulkManagerDialog> createState() => _SkillBulkManagerDialogState();
}

class _SkillBulkManagerDialogState extends State<SkillBulkManagerDialog> {
  _SkillStatusFilter _filter = _SkillStatusFilter.all;
  final Set<String> _selected = <String>{};
  final TextEditingController _searchController = TextEditingController();
  String _query = '';
  bool _busy = false;

  ExtensionCatalogController get _controller => widget.controller;

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onChanged);
  }

  @override
  void dispose() {
    _controller.removeListener(_onChanged);
    _searchController.dispose();
    super.dispose();
  }

  void _onChanged() {
    if (mounted) setState(() {});
  }

  List<core_proxy.ExtensionCatalogEntry> get _skills =>
      (_controller.snapshot?.installed ??
              const <core_proxy.ExtensionCatalogEntry>[])
          .where((entry) => entry.kind == 'skill')
          .toList(growable: false);

  List<core_proxy.ExtensionCatalogEntry> get _filtered {
    final query = _query.trim().toLowerCase();
    return _skills
        .where((entry) {
          final statusOk = switch (_filter) {
            _SkillStatusFilter.all => true,
            _SkillStatusFilter.enabled =>
              ExtensionCatalogController.isEnabled(entry) &&
                  !ExtensionCatalogController.hasProblem(entry),
            _SkillStatusFilter.disabled =>
              !ExtensionCatalogController.isEnabled(entry) &&
                  !ExtensionCatalogController.hasProblem(entry),
            _SkillStatusFilter.problem => ExtensionCatalogController.hasProblem(
              entry,
            ),
          };
          if (!statusOk) return false;
          if (query.isEmpty) return true;
          return <String>[
            entry.displayName,
            entry.id,
            entry.description,
          ].any((value) => value.toLowerCase().contains(query));
        })
        .toList(growable: false);
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await action();
    } catch (error, stackTrace) {
      debugPrint('Skill bulk action failed: $error\n$stackTrace');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('$error'),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _bulkSetEnabled(bool enabled) async {
    final targets = _skills
        .where((entry) => _selected.contains(entry.id))
        .where(
          (entry) => ExtensionCatalogController.isEnabled(entry) != enabled,
        )
        .toList(growable: false);
    if (targets.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            enabled
                ? 'Selected skills are already enabled.'
                : 'Selected skills are already disabled.',
          ),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }
    await _run(() async {
      final failures = <String>[];
      for (final entry in targets) {
        try {
          await _controller.setEnabled(entry, enabled);
        } catch (error) {
          failures.add('${entry.id}: $error');
        }
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            failures.isEmpty
                ? '${enabled ? 'Enabled' : 'Disabled'} ${targets.length} skills.'
                : 'Some skills failed: ${failures.join('; ')}',
          ),
          behavior: SnackBarBehavior.floating,
        ),
      );
    });
  }

  Future<void> _editSkill(core_proxy.ExtensionCatalogEntry entry) async {
    await _run(() async {
      final repository = _controller.clients.application.skillRepository();
      final content = await repository.readSkillContent(skillName: entry.id);
      if (!mounted) return;
      if (content == null) {
        throw StateError('Cannot read SKILL.md for ${entry.id}.');
      }
      final saved = await showDialog<bool>(
        context: context,
        builder: (context) => SkillMarkdownEditorDialog(
          skillId: entry.id,
          initialContent: content,
          onSave: (next) =>
              repository.writeSkillContent(skillName: entry.id, content: next),
        ),
      );
      if (saved == true) {
        await _controller.refresh();
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text('Saved SKILL.md for ${entry.displayName}.'),
              behavior: SnackBarBehavior.floating,
            ),
          );
        }
      }
    });
  }

  Future<void> _deleteSkill(core_proxy.ExtensionCatalogEntry entry) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        icon: Icon(
          Icons.delete_outline_rounded,
          color: Theme.of(context).colorScheme.error,
        ),
        title: Text('Delete ${entry.displayName}?'),
        content: const Text(
          'The skill directory is deleted. Undo restores the exact '
          'SKILL.md, description, scope and visibility, but extra '
          'files in the skill directory are not restored.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.error,
              foregroundColor: Theme.of(context).colorScheme.onError,
            ),
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await _run(() async {
      final repository = _controller.clients.application.skillRepository();
      final content = await repository.readSkillContent(skillName: entry.id);
      final wasEnabled = ExtensionCatalogController.isEnabled(entry);
      await _controller.remove(entry);
      _selected.remove(entry.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Deleted ${entry.displayName}.'),
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 10),
          action: content == null
              ? null
              : SnackBarAction(
                  label: 'Undo',
                  onPressed: () =>
                      unawaited(_restoreSkill(entry, content, wasEnabled)),
                ),
        ),
      );
    });
  }

  Future<void> _restoreSkill(
    core_proxy.ExtensionCatalogEntry entry,
    String content,
    bool wasEnabled,
  ) async {
    try {
      final repository = _controller.clients.application.skillRepository();
      final result = await repository.importSkillFromDirectInput(
        skillId: entry.id,
        description: entry.description,
        content: 'Restoring ${entry.id}.',
        attachmentPaths: const <String>[],
      );
      if (!result.startsWith('Imported skill: ')) {
        throw StateError(result);
      }
      await repository.writeSkillContent(skillName: entry.id, content: content);
      await _controller.clients.application.setExtensionScope(
        kind: 'skill',
        id: entry.id,
        scope: entry.scope,
      );
      await repository.setSkillVisibleToAi(
        skillName: entry.id,
        visible: wasEnabled,
      );
      await _controller.refresh();
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Restored ${entry.displayName}.'),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } catch (error, stackTrace) {
      debugPrint('Skill restore failed: $error\n$stackTrace');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Undo failed: $error'),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final skills = _skills;
    final filtered = _filtered;
    final enabled = skills.where(ExtensionCatalogController.isEnabled).length;
    final problems = skills.where(ExtensionCatalogController.hasProblem).length;
    final disabled = skills.length - enabled;
    // Drop selections for skills that no longer exist.
    _selected.removeWhere((id) => !skills.any((entry) => entry.id == id));
    return AlertDialog(
      icon: const Icon(Icons.psychology_outlined),
      title: const Text('Manage skills'),
      content: SizedBox(
        width: 680,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(
              '${skills.length} skills · $enabled enabled · '
              '$disabled disabled · $problems with problems · '
              '${filtered.length} shown · ${_selected.length} selected',
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _searchController,
              decoration: const InputDecoration(
                labelText: 'Search skills',
                prefixIcon: Icon(Icons.search_rounded),
              ),
              onChanged: (value) => setState(() => _query = value),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: <Widget>[
                for (final (filter, label)
                    in const <(_SkillStatusFilter, String)>[
                      (_SkillStatusFilter.all, 'All'),
                      (_SkillStatusFilter.enabled, 'Enabled'),
                      (_SkillStatusFilter.disabled, 'Disabled'),
                      (_SkillStatusFilter.problem, 'Problems'),
                    ])
                  ChoiceChip(
                    label: Text(label),
                    selected: _filter == filter,
                    onSelected: _busy
                        ? null
                        : (_) => setState(() => _filter = filter),
                  ),
              ],
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: <Widget>[
                TextButton(
                  onPressed: _busy || filtered.isEmpty
                      ? null
                      : () => setState(
                          () => _selected.addAll(
                            filtered.map((entry) => entry.id),
                          ),
                        ),
                  child: const Text('Select shown'),
                ),
                TextButton(
                  onPressed: _busy || _selected.isEmpty
                      ? null
                      : () => setState(_selected.clear),
                  child: const Text('Clear selection'),
                ),
                FilledButton.tonalIcon(
                  onPressed: _busy || _selected.isEmpty
                      ? null
                      : () => unawaited(_bulkSetEnabled(true)),
                  icon: const Icon(Icons.toggle_on_outlined, size: 18),
                  label: const Text('Enable selected'),
                ),
                FilledButton.tonalIcon(
                  onPressed: _busy || _selected.isEmpty
                      ? null
                      : () => unawaited(_bulkSetEnabled(false)),
                  icon: const Icon(Icons.toggle_off_outlined, size: 18),
                  label: const Text('Disable selected'),
                ),
              ],
            ),
            if (_busy) const LinearProgressIndicator(minHeight: 2),
            const SizedBox(height: 8),
            Flexible(
              child: filtered.isEmpty
                  ? const Padding(
                      padding: EdgeInsets.symmetric(vertical: 24),
                      child: Text('No skills match this filter.'),
                    )
                  : ListView.builder(
                      shrinkWrap: true,
                      itemCount: filtered.length,
                      itemBuilder: (context, index) {
                        final entry = filtered[index];
                        final isEnabled = ExtensionCatalogController.isEnabled(
                          entry,
                        );
                        final problem = ExtensionCatalogController.hasProblem(
                          entry,
                        );
                        return CheckboxListTile(
                          value: _selected.contains(entry.id),
                          onChanged: _busy
                              ? null
                              : (value) => setState(() {
                                  if (value == true) {
                                    _selected.add(entry.id);
                                  } else {
                                    _selected.remove(entry.id);
                                  }
                                }),
                          title: Text(entry.displayName),
                          subtitle: Text(
                            '${entry.id} · ${problem
                                ? 'problem'
                                : isEnabled
                                ? 'enabled'
                                : 'disabled'}'
                            '${entry.toolCount > 0 ? ' · ${entry.toolCount} tools' : ''}'
                            '${entry.description.trim().isEmpty ? '' : '\n${entry.description}'}',
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                          ),
                          secondary: Wrap(
                            spacing: 0,
                            children: <Widget>[
                              IconButton(
                                tooltip: 'Edit SKILL.md',
                                icon: const Icon(Icons.edit_note_outlined),
                                onPressed: _busy
                                    ? null
                                    : () => unawaited(_editSkill(entry)),
                              ),
                              IconButton(
                                tooltip: 'Delete skill',
                                icon: const Icon(Icons.delete_outline_rounded),
                                onPressed:
                                    _busy ||
                                        entry.source == 'builtin' &&
                                            !entry.isCustomized
                                    ? null
                                    : () => unawaited(_deleteSkill(entry)),
                              ),
                            ],
                          ),
                          controlAffinity: ListTileControlAffinity.leading,
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(),
          child: const Text('Close'),
        ),
      ],
    );
  }
}

/// In-app SKILL.md editor with the same validation Core applies on
/// save: content required, at most 512 KB, frontmatter name must
/// stay the installed skill id.
class SkillMarkdownEditorDialog extends StatefulWidget {
  const SkillMarkdownEditorDialog({
    super.key,
    required this.skillId,
    required this.initialContent,
    required this.onSave,
  });

  final String skillId;
  final String initialContent;
  final Future<void> Function(String content) onSave;

  @override
  State<SkillMarkdownEditorDialog> createState() =>
      _SkillMarkdownEditorDialogState();
}

class _SkillMarkdownEditorDialogState extends State<SkillMarkdownEditorDialog> {
  late final TextEditingController _controller = TextEditingController(
    text: widget.initialContent,
  );
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  String? _validate(String content) {
    if (content.trim().isEmpty) return 'Skill content is required.';
    if (content.length > 512 * 1024) {
      return 'Skill content is larger than 512 KB.';
    }
    final lines = content.split('\n');
    if (lines.isNotEmpty && lines.first.trim() == '---') {
      for (final line in lines.skip(1)) {
        if (line.trim() == '---') break;
        final colon = line.indexOf(':');
        if (colon <= 0) continue;
        final key = line.substring(0, colon).trim().toLowerCase();
        if (key != 'name') continue;
        var value = line.substring(colon + 1).trim();
        if (value.length >= 2 &&
            ((value.startsWith('"') && value.endsWith('"')) ||
                (value.startsWith("'") && value.endsWith("'")))) {
          value = value.substring(1, value.length - 1);
        }
        if (value.isNotEmpty && value != widget.skillId) {
          return 'Skill name in SKILL.md must stay ${widget.skillId}, got $value.';
        }
        break;
      }
    }
    return null;
  }

  Future<void> _save() async {
    final content = _controller.text;
    final error = _validate(content);
    if (error != null) {
      setState(() => _error = error);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.onSave(content);
      if (mounted) Navigator.of(context).pop(true);
    } catch (error) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = '$error';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final content = _controller.text;
    final lines = content.isEmpty ? 0 : '\n'.allMatches(content).length + 1;
    return AlertDialog(
      icon: const Icon(Icons.article_outlined),
      title: Text('SKILL.md · ${widget.skillId}'),
      content: SizedBox(
        width: 720,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(
              '$lines lines · ${content.length} characters. Attachments '
              'and other files in the skill directory are preserved.',
            ),
            const SizedBox(height: 10),
            Flexible(
              child: TextField(
                controller: _controller,
                enabled: !_busy,
                minLines: 14,
                maxLines: 24,
                style: const TextStyle(fontFamily: 'monospace', fontSize: 13),
                decoration: InputDecoration(
                  labelText: 'SKILL.md content',
                  alignLabelWithHint: true,
                  errorText: _error,
                  errorMaxLines: 3,
                ),
                onChanged: (_) => setState(() {}),
              ),
            ),
          ],
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: _busy ? null : _save,
          child: const Text('Save SKILL.md'),
        ),
      ],
    );
  }
}
