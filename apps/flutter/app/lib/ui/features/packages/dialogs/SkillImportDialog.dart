// ignore_for_file: file_names

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import '../components/ExtensionScopeControls.dart';
import '../market/MarketGate.dart';
import '../utils/SkillMarkdownImport.dart';

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../l10n/generated/app_localizations.dart';

class SkillImportResult {
  const SkillImportResult({required this.message});

  final String message;
}

/// Denylist check run before an import. Exactly one of [zipPath]
/// and [skillId] is set. Throws to block the import.
typedef SkillImportDenylistCheck =
    Future<void> Function({String zipPath, String skillId});

class SkillImportDialog extends StatefulWidget {
  const SkillImportDialog({
    super.key,
    required this.clients,
    this.denylistCheck,
  });

  final GeneratedCoreProxyClients clients;

  /// Overrides the MarketGate denylist check. Production leaves this
  /// null; tests inject a recording check because the real one reads
  /// the picked file and the settings store, real IO that never
  /// completes inside a widget test fake-async zone.
  final SkillImportDenylistCheck? denylistCheck;

  @override
  State<SkillImportDialog> createState() => _SkillImportDialogState();
}

enum _SkillImportMode { github, zip, markdown, direct }

class _SkillImportDialogState extends State<SkillImportDialog> {
  final _formKey = GlobalKey<FormState>();
  final _repoUrlController = TextEditingController();
  final _skillIdController = TextEditingController();
  final _descriptionController = TextEditingController();
  final _contentController = TextEditingController();

  _SkillImportMode _mode = _SkillImportMode.github;
  XFile? _zipFile;
  XFile? _markdownFile;
  SkillMarkdownDraft? _markdownDraft;
  List<XFile> _attachments = <XFile>[];
  bool _busy = false;

  @override
  void dispose() {
    _repoUrlController.dispose();
    _skillIdController.dispose();
    _descriptionController.dispose();
    _contentController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final colorScheme = Theme.of(context).colorScheme;
    return AlertDialog(
      icon: const Icon(Icons.build_outlined),
      title: Text(l10n.skillImportTitle),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 560),
        child: SingleChildScrollView(
          child: Form(
            key: _formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                SegmentedButton<_SkillImportMode>(
                  segments: <ButtonSegment<_SkillImportMode>>[
                    ButtonSegment<_SkillImportMode>(
                      value: _SkillImportMode.github,
                      icon: Icon(Icons.code),
                      label: Text('GitHub'),
                    ),
                    ButtonSegment<_SkillImportMode>(
                      value: _SkillImportMode.zip,
                      icon: Icon(Icons.archive_outlined),
                      label: Text('ZIP'),
                    ),
                    ButtonSegment<_SkillImportMode>(
                      value: _SkillImportMode.markdown,
                      icon: Icon(Icons.article_outlined),
                      label: Text('.md'),
                    ),
                    ButtonSegment<_SkillImportMode>(
                      value: _SkillImportMode.direct,
                      icon: Icon(Icons.edit_note),
                      label: Text(l10n.skillImportDirect),
                    ),
                  ],
                  selected: <_SkillImportMode>{_mode},
                  onSelectionChanged: _busy
                      ? null
                      : (value) {
                          setState(() {
                            _mode = value.single;
                          });
                        },
                ),
                const SizedBox(height: 16),
                AnimatedSwitcher(
                  duration: const Duration(milliseconds: 160),
                  child: switch (_mode) {
                    _SkillImportMode.github => TextFormField(
                      key: const ValueKey<_SkillImportMode>(
                        _SkillImportMode.github,
                      ),
                      controller: _repoUrlController,
                      enabled: !_busy,
                      decoration: InputDecoration(
                        labelText: l10n.skillImportRepository,
                        hintText: 'https://github.com/username/repo',
                        prefixIcon: Icon(Icons.link),
                      ),
                      validator: _required,
                    ),
                    _SkillImportMode.zip => _FilePickerRow(
                      key: const ValueKey<_SkillImportMode>(
                        _SkillImportMode.zip,
                      ),
                      file: _zipFile,
                      enabled: !_busy,
                      onPick: _pickZip,
                      emptyLabel: l10n.skillImportZipButton,
                      icon: Icons.folder_zip_outlined,
                    ),
                    _SkillImportMode.markdown => Column(
                      key: const ValueKey<_SkillImportMode>(
                        _SkillImportMode.markdown,
                      ),
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        _FilePickerRow(
                          file: _markdownFile,
                          enabled: !_busy,
                          onPick: _pickMarkdown,
                          // Hardcoded English, like the Settings search
                          // strings: no new l10n key is needed for it.
                          emptyLabel: 'Select .md file',
                          icon: Icons.article_outlined,
                        ),
                        if (_markdownDraft != null) ...<Widget>[
                          const SizedBox(height: 12),
                          Text(
                            'Skill ID and description were filled in from the file. Edit them if needed.',
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(color: colorScheme.onSurfaceVariant),
                          ),
                          const SizedBox(height: 12),
                          ..._directInputFields(),
                        ],
                      ],
                    ),
                    _SkillImportMode.direct => Column(
                      key: const ValueKey<_SkillImportMode>(
                        _SkillImportMode.direct,
                      ),
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        ..._directInputFields(),
                        const SizedBox(height: 12),
                        Row(
                          children: <Widget>[
                            Expanded(
                              child: Text(
                                l10n.skillImportAttachmentCount(
                                  _attachments.length,
                                ),
                                style: Theme.of(context).textTheme.bodySmall
                                    ?.copyWith(
                                      color: colorScheme.onSurfaceVariant,
                                    ),
                              ),
                            ),
                            TextButton.icon(
                              onPressed: _busy ? null : _pickAttachments,
                              icon: const Icon(Icons.attach_file, size: 18),
                              label: Text(l10n.addAttachment),
                            ),
                          ],
                        ),
                        if (_attachments.isNotEmpty)
                          ConstrainedBox(
                            constraints: const BoxConstraints(maxHeight: 140),
                            child: ListView.builder(
                              shrinkWrap: true,
                              itemCount: _attachments.length,
                              itemBuilder: (context, index) {
                                final file = _attachments[index];
                                return ListTile(
                                  dense: true,
                                  contentPadding: EdgeInsets.zero,
                                  title: Text(
                                    file.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  trailing: IconButton(
                                    onPressed: _busy
                                        ? null
                                        : () {
                                            setState(() {
                                              _attachments = <XFile>[
                                                ..._attachments.take(index),
                                                ..._attachments.skip(index + 1),
                                              ];
                                            });
                                          },
                                    icon: const Icon(Icons.close, size: 18),
                                  ),
                                );
                              },
                            ),
                          ),
                      ],
                    ),
                  },
                ),
                if (_busy) ...<Widget>[
                  const SizedBox(height: 16),
                  LinearProgressIndicator(
                    minHeight: 2,
                    color: colorScheme.primary,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(),
          child: Text(l10n.cancel),
        ),
        FilledButton(
          onPressed: _busy ? null : _import,
          child: Text(l10n.localModelsHubImport),
        ),
      ],
    );
  }

  Future<void> _pickZip() async {
    final file = await openFile(
      acceptedTypeGroups: const <XTypeGroup>[
        XTypeGroup(label: 'Zip', extensions: <String>['zip']),
      ],
    );
    if (file == null) {
      return;
    }
    setState(() {
      _zipFile = file;
    });
  }

  /// Picks a single `.md` file and fills the Skill ID, description, and
  /// content fields from it, so the user never has to paste the file
  /// contents by hand. The file's frontmatter is stripped by the parser:
  /// a full SKILL.md keeps its body only, and a plain .md file uses its
  /// file name as the skill name fallback.
  Future<void> _pickMarkdown() async {
    final file = await openFile(
      acceptedTypeGroups: const <XTypeGroup>[
        XTypeGroup(label: 'Markdown', extensions: <String>['md']),
      ],
    );
    if (file == null) {
      return;
    }
    try {
      final text = await file.readAsString();
      final draft = parseSkillMarkdownFile(fileName: file.name, content: text);
      setState(() {
        _markdownFile = file;
        _markdownDraft = draft;
        _skillIdController.text = draft.skillId;
        _descriptionController.text = draft.description;
        _contentController.text = draft.content;
      });
    } on SkillMarkdownImportError catch (error) {
      if (!mounted) return;
      setState(() {
        _markdownFile = null;
        _markdownDraft = null;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(error.message),
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
  }

  /// The Skill ID, description, and content fields shared by the
  /// Write manually mode and the .md file mode.
  List<Widget> _directInputFields() {
    final l10n = AppLocalizations.of(context)!;
    return <Widget>[
      TextFormField(
        controller: _skillIdController,
        enabled: !_busy,
        decoration: InputDecoration(
          labelText: l10n.skillImportId,
          hintText: 'my-skill',
          prefixIcon: Icon(Icons.tag),
        ),
        validator: _required,
      ),
      const SizedBox(height: 12),
      TextFormField(
        controller: _descriptionController,
        enabled: !_busy,
        decoration: InputDecoration(
          labelText: l10n.skillImportDescription,
          prefixIcon: Icon(Icons.notes),
        ),
      ),
      const SizedBox(height: 12),
      TextFormField(
        controller: _contentController,
        enabled: !_busy,
        minLines: 7,
        maxLines: 12,
        decoration: InputDecoration(
          labelText: l10n.skillImportContent,
          hintText: l10n.skillImportContentHint,
          alignLabelWithHint: true,
        ),
        validator: _required,
      ),
    ];
  }

  Future<void> _pickAttachments() async {
    final files = await openFiles();
    setState(() {
      _attachments = <XFile>[..._attachments, ...files];
    });
  }

  Future<void> _import() async {
    final l10n = AppLocalizations.of(context)!;
    if (!_formKey.currentState!.validate()) {
      return;
    }
    if (_mode == _SkillImportMode.zip && _zipFile == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(l10n.skillImportChooseZip),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }
    if (_mode == _SkillImportMode.markdown &&
        (_markdownFile == null || _markdownDraft == null)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Select a .md file'),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }
    final scope = await chooseExtensionScope(context);
    if (scope == null) return;
    setState(() {
      _busy = true;
    });
    try {
      final denylistCheck = widget.denylistCheck;
      if (denylistCheck != null) {
        await denylistCheck(
          zipPath: _mode == _SkillImportMode.zip ? (_zipFile?.path ?? '') : '',
          skillId: _mode == _SkillImportMode.zip
              ? ''
              : _skillIdController.text.trim(),
        );
      } else if (_mode == _SkillImportMode.zip && _zipFile != null) {
        await MarketGate.checkImportFile(_zipFile!.path);
      } else if (_skillIdController.text.trim().isNotEmpty) {
        await MarketGate.checkImport(
          packageName: _skillIdController.text.trim(),
        );
      }
      final repository = widget.clients.application.skillRepository();
      final before = await repository.getAvailableSkillPackages();
      final result = await switch (_mode) {
        _SkillImportMode.github =>
          widget.clients.application
              .skillRepository()
              .importSkillFromGitHubRepo(
                repoUrl: _repoUrlController.text.trim(),
              ),
        _SkillImportMode.zip =>
          widget.clients.application.skillRepository().importSkillFromZip(
            zipFile: _zipFile!.path,
          ),
        // A .md file is imported through the same direct-input path as
        // Write manually: its frontmatter was already stripped by the
        // parser, and the Skill ID / description / content fields were
        // filled in from the file (and remain editable).
        _SkillImportMode.markdown =>
          widget.clients.application
              .skillRepository()
              .importSkillFromDirectInput(
                skillId: _skillIdController.text.trim(),
                description: _descriptionController.text.trim(),
                content: _contentController.text.trim(),
                attachmentPaths: const <String>[],
              ),
        _SkillImportMode.direct =>
          widget.clients.application
              .skillRepository()
              .importSkillFromDirectInput(
                skillId: _skillIdController.text.trim(),
                description: _descriptionController.text.trim(),
                content: _contentController.text.trim(),
                attachmentPaths: _attachments
                    .map((file) => file.path)
                    .toList(growable: false),
              ),
      };
      final after = await repository.getAvailableSkillPackages();
      final added = after.keys.toSet().difference(before.keys.toSet());
      if (added.isEmpty) {
        if (result.startsWith('Imported skill: ') ||
            RegExp(r'^Imported [1-9]\d* skills;').hasMatch(result)) {
          final errors = await repository.getSkillLoadErrors();
          if (errors.isNotEmpty) {
            throw StateError(
              l10n.skillImportLoadFailed(
                errors.entries
                    .map((entry) => '${entry.key}: ${entry.value}')
                    .join('\n'),
              ),
            );
          }
          throw StateError(l10n.skillImportImportedNotLoaded);
        }
        throw StateError(l10n.skillImportNoneAdded(result));
      }
      for (final skillId in added) {
        await widget.clients.application.setExtensionScope(
          kind: 'skill',
          id: skillId,
          scope: scope,
        );
      }
      if (!mounted) {
        return;
      }
      Navigator.of(context).pop(SkillImportResult(message: result));
    } catch (error, stackTrace) {
      debugPrint('Failed to import skill: $error\n$stackTrace');
      if (!mounted) {
        return;
      }
      setState(() {
        _busy = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(error is StateError ? error.message : error.toString()),
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
  }

  String? _required(String? value) {
    return value == null || value.trim().isEmpty
        ? AppLocalizations.of(context)!.required
        : null;
  }
}

class _FilePickerRow extends StatelessWidget {
  const _FilePickerRow({
    super.key,
    required this.file,
    required this.enabled,
    required this.onPick,
    required this.emptyLabel,
    required this.icon,
  });

  final XFile? file;
  final bool enabled;
  final VoidCallback onPick;
  final String emptyLabel;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return OutlinedButton.icon(
      onPressed: enabled ? onPick : null,
      icon: Icon(icon),
      label: Align(
        alignment: Alignment.centerLeft,
        child: Text(
          file?.name ?? emptyLabel,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            color: file == null ? colorScheme.onSurfaceVariant : null,
          ),
        ),
      ),
    );
  }
}
