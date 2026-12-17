// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../chat/components/CodeConversation.dart';

/// Code conversation and commands settings section: live code preview,
/// agent to-do list, and custom slash commands. Repo map lives in
/// Coding Suite settings. Rendered inside Chat and agent behavior.
class CodeConversationSettingsSection extends StatefulWidget {
  const CodeConversationSettingsSection({super.key});

  @override
  State<CodeConversationSettingsSection> createState() =>
      _CodeConversationSettingsSectionState();
}

class _CodeConversationSettingsSectionState
    extends State<CodeConversationSettingsSection> {
  CodeConversationSettings _settings = const CodeConversationSettings();
  bool _loaded = false;
  final TextEditingController _name = TextEditingController();
  final TextEditingController _description = TextEditingController();
  final TextEditingController _template = TextEditingController();
  String? _editingName;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    _name.dispose();
    _description.dispose();
    _template.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final settings = await CodeConversationSettings.load();
    if (!mounted) return;
    setState(() {
      _settings = settings;
      _loaded = true;
    });
  }

  Future<void> _save(CodeConversationSettings next) async {
    setState(() => _settings = next);
    try {
      await next.save();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Code conversation save failed: $error')),
      );
    }
  }

  void _clearForm() {
    _name.clear();
    _description.clear();
    _template.clear();
    _editingName = null;
  }

  void _saveCommand() {
    final name = CustomSlashCommand.normalizeName(_name.text);
    if (name == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Command name must start with a letter or digit and use '
            'only letters, digits, dashes, and underscores.',
          ),
        ),
      );
      return;
    }
    if (_template.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a prompt template first.')),
      );
      return;
    }
    final commands = _settings.customSlashCommands
        .where((command) => command.name != name && command.name != _editingName)
        .toList();
    commands.add(
      CustomSlashCommand(
        name: name,
        description: _description.text.trim(),
        template: _template.text,
      ),
    );
    unawaited(_save(_settings.copyWith(customSlashCommands: commands)));
    setState(_clearForm);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final s = _settings;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          'Code conversation and commands',
          style: theme.textTheme.titleMedium,
        ),
        const SizedBox(height: 4),
        const Text(
          'Live code, project map, and slash commands. The workspace '
          'code index repo map is configured in Coding Suite settings.',
        ),
        if (!_loaded) const LinearProgressIndicator(),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Show live code'),
          subtitle: const Text(
            'On by default. Preview files, line changes, and estimated '
            'tokens while the agent generates code.',
          ),
          value: s.showLiveCode,
          onChanged: (v) => unawaited(_save(s.copyWith(showLiveCode: v))),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Show to-do list'),
          subtitle: const Text(
            'On by default. Show the agent task list above the message '
            'box. When off, the list stays hidden and the agent keeps '
            'working the same way.',
          ),
          value: s.showTodoList,
          onChanged: (v) => unawaited(_save(s.copyWith(showTodoList: v))),
        ),
        const SizedBox(height: 8),
        Text('Slash commands', style: theme.textTheme.titleSmall),
        const SizedBox(height: 4),
        const Text(
          'Custom commands appear in the slash menu and are searchable '
          'by name and description. Use \$ARGUMENTS or {{args}} for '
          'everything typed after the command, or \$1, \$2 for single '
          'arguments. Built-in and plugin commands win name conflicts.',
        ),
        const SizedBox(height: 8),
        for (final command in s.customSlashCommands)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text('/${command.name}'),
            subtitle: Text(
              command.description.isEmpty
                  ? command.template
                  : command.description,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                IconButton(
                  icon: const Icon(Icons.edit_outlined),
                  tooltip: 'Edit /${command.name}',
                  onPressed: () => setState(() {
                    _editingName = command.name;
                    _name.text = command.name;
                    _description.text = command.description;
                    _template.text = command.template;
                  }),
                ),
                IconButton(
                  icon: const Icon(Icons.delete_outline),
                  tooltip: 'Delete /${command.name}',
                  onPressed: () => unawaited(
                    _save(
                      s.copyWith(
                        customSlashCommands: s.customSlashCommands
                            .where((entry) => entry.name != command.name)
                            .toList(),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        TextField(
          controller: _name,
          decoration: const InputDecoration(
            labelText: 'Command name',
            hintText: 'review',
            prefixText: '/',
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _description,
          decoration: const InputDecoration(
            labelText: 'Description',
            hintText: 'Shown in the slash menu',
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _template,
          maxLines: 4,
          decoration: const InputDecoration(
            labelText: 'Prompt template',
            hintText: 'Review this code for bugs: \$ARGUMENTS',
          ),
        ),
        const SizedBox(height: 12),
        Row(
          children: <Widget>[
            FilledButton(
              onPressed: _saveCommand,
              child: Text(
                _editingName == null
                    ? 'Add custom command'
                    : 'Save command',
              ),
            ),
            if (_editingName != null) ...<Widget>[
              const SizedBox(width: 8),
              TextButton(
                onPressed: () => setState(_clearForm),
                child: const Text('Cancel edit'),
              ),
            ],
          ],
        ),
      ],
    );
  }
}
