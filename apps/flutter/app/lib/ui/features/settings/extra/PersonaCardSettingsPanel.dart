// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import 'ExtraSettingsStore.dart';
import 'ExtraSettingsWidgets.dart';

/// Persona Card settings screen.
///
/// Operit 1: `ui/features/settings/screens/PersonaCardGenerationScreen.kt`.
/// Operit 2 has no persona-card generation screen; the profile panel
/// (`UserProfileSettingsPanel`) edits the user identity, not a persona
/// card, and the only persona-card trace in Rust is the chat-history
/// preferences path. Cards are stored by [ExtraSettingsStore] in Core's
/// preference store, so a card survives a restart. Only one card is
/// active at a time.
class PersonaCardSettingsPanel extends StatefulWidget {
  const PersonaCardSettingsPanel({
    super.key,
    this.store,
    this.clients = const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()),
  });

  /// The store to read and write. Tests pass an in-memory store; the panel
  /// builds one from [clients] when none is given.
  final ExtraSettingsStore? store;
  final GeneratedCoreProxyClients clients;

  @override
  State<PersonaCardSettingsPanel> createState() =>
      _PersonaCardSettingsPanelState();
}

class _PersonaCardSettingsPanelState extends State<PersonaCardSettingsPanel> {
  late final ExtraSettingsStore _store =
      widget.store ?? ExtraSettingsStore.withClients(widget.clients);

  PersonaCardSet _set = const PersonaCardSet();
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      final set = await _store.loadPersonaCards();
      if (mounted) {
        setState(() {
          _set = set;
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

  Future<void> _addCard() async {
    final result = await _PersonaCardEditDialog.show(
      context,
      title: 'Add persona card',
      initial: null,
    );
    if (result == null || !mounted) {
      return;
    }
    try {
      final updated = await _store.addCard(result);
      setState(() {
        _set = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _editCard(PersonaCardItem card) async {
    final result = await _PersonaCardEditDialog.show(
      context,
      title: 'Edit persona card',
      initial: card,
    );
    if (result == null || !mounted) {
      return;
    }
    try {
      final updated = await _store.updateCard(result);
      setState(() {
        _set = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _setActive(PersonaCardItem card) async {
    try {
      final updated = await _store.setActiveCard(card.id);
      setState(() {
        _set = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  Future<void> _deleteCard(PersonaCardItem card) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Delete "${card.name}"?'),
        content: const Text('This persona card is removed.'),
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
      final updated = await _store.deleteCard(card.id);
      setState(() {
        _set = updated;
      });
    } catch (error) {
      if (mounted) {
        showExtraSettingsError(context, error);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = _set.active;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
      children: <Widget>[
        ExtraSettingsSectionCard(
          title: 'Persona Card',
          subtitle:
              'A persona card describes how the assistant should talk: a name, a description, a greeting, and instructions. Only one card is active at a time.',
          children: <Widget>[
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.tonalIcon(
                key: const ValueKey('persona-card-add'),
                onPressed: _addCard,
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('Add persona card'),
              ),
            ),
          ],
        ),
        if (_loading)
          const ExtraSettingsSectionCard(
            title: 'Cards',
            children: <Widget>[
              Center(child: CircularProgressIndicator()),
            ],
          )
        else if (_set.cards.isEmpty)
          const ExtraSettingsSectionCard(
            title: 'Cards',
            children: <Widget>[
              Text(
                'No persona cards yet. Add one to describe how the assistant should talk.',
                key: ValueKey('persona-card-empty'),
              ),
            ],
          )
        else
          ExtraSettingsSectionCard(
            title: 'Cards',
            children: <Widget>[
              if (active != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 6),
                  child: Text(
                    'Active: ${active.name}',
                    key: const ValueKey('persona-card-active'),
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.primary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              for (final card in _set.cards)
                Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    ListTile(
                      key: ValueKey('persona-card-${card.id}'),
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      title: Text(card.name),
                      subtitle: card.description.isEmpty
                          ? null
                          : Text(card.description),
                      trailing: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          if (card.id != _set.activeId)
                            TextButton(
                              key: ValueKey(
                                'persona-card-activate-${card.id}',
                              ),
                              onPressed: () => _setActive(card),
                              child: const Text('Set active'),
                            ),
                          IconButton(
                            icon: const Icon(Icons.edit_outlined, size: 20),
                            tooltip: 'Edit persona card',
                            onPressed: () => _editCard(card),
                          ),
                        ],
                      ),
                    ),
                    if (card.greeting.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Text(
                          'Greeting: ${card.greeting}',
                          style: TextStyle(
                            color: Theme.of(
                              context,
                            ).colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ),
                    Align(
                      alignment: Alignment.centerRight,
                      child: TextButton.icon(
                        key: ValueKey('persona-card-delete-${card.id}'),
                        onPressed: () => _deleteCard(card),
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

/// The add/edit dialog for one persona card.
class _PersonaCardEditDialog extends StatefulWidget {
  const _PersonaCardEditDialog({required this.title, required this.initial});

  final String title;
  final PersonaCardItem? initial;

  static Future<PersonaCardItem?> show(
    BuildContext context, {
    required String title,
    required PersonaCardItem? initial,
  }) {
    return showDialog<PersonaCardItem>(
      context: context,
      builder: (context) =>
          _PersonaCardEditDialog(title: title, initial: initial),
    );
  }

  @override
  State<_PersonaCardEditDialog> createState() => _PersonaCardEditDialogState();
}

class _PersonaCardEditDialogState extends State<_PersonaCardEditDialog> {
  late final TextEditingController _nameController =
      TextEditingController(text: widget.initial?.name ?? '');
  late final TextEditingController _descriptionController =
      TextEditingController(text: widget.initial?.description ?? '');
  late final TextEditingController _greetingController =
      TextEditingController(text: widget.initial?.greeting ?? '');
  late final TextEditingController _instructionsController =
      TextEditingController(text: widget.initial?.instructions ?? '');

  @override
  void dispose() {
    _nameController.dispose();
    _descriptionController.dispose();
    _greetingController.dispose();
    _instructionsController.dispose();
    super.dispose();
  }

  PersonaCardItem _result() {
    final initial = widget.initial;
    if (initial == null) {
      return PersonaCardItem.create(
        name: _nameController.text,
        description: _descriptionController.text,
        greeting: _greetingController.text,
        instructions: _instructionsController.text,
      );
    }
    return initial.copyWith(
      name: _nameController.text,
      description: _descriptionController.text,
      greeting: _greetingController.text,
      instructions: _instructionsController.text,
    );
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            ExtraSettingsTextField(
              controller: _nameController,
              label: 'Name',
              hint: 'e.g. Helpful assistant',
              autofocus: true,
            ),
            ExtraSettingsTextField(
              controller: _descriptionController,
              label: 'Description',
              hint: 'What this persona is',
              maxLines: 3,
            ),
            ExtraSettingsTextField(
              controller: _greetingController,
              label: 'Greeting',
              hint: 'What it says first',
              maxLines: 2,
            ),
            ExtraSettingsTextField(
              controller: _instructionsController,
              label: 'Instructions',
              hint: 'How it should talk',
              maxLines: 4,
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
          onPressed: () => Navigator.of(context).pop(_result()),
          child: const Text('Save'),
        ),
      ],
    );
  }
}
