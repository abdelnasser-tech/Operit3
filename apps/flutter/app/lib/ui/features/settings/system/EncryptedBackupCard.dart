// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/host/FileSaveService.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../data/backup/EncryptedSettingsBackup.dart';
import '../../../../data/preferences/SystemSettings.dart';
import '../../../../data/preferences/SystemSettingsStore.dart';
import '../extra/ExtraSettingsStore.dart';

/// Encrypted settings backup card for the Data settings page.
/// Exports system settings and prompt tags under a password of at
/// least 6 characters. Import decrypts, shows a preview, and asks
/// skip or keep both when tag names conflict, before applying.
class EncryptedBackupCard extends StatefulWidget {
  const EncryptedBackupCard({super.key, this.clients});

  final GeneratedCoreProxyClients? clients;

  @override
  State<EncryptedBackupCard> createState() => _EncryptedBackupCardState();
}

class _EncryptedBackupCardState extends State<EncryptedBackupCard> {
  late final GeneratedCoreProxyClients _clients =
      widget.clients ??
      const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
  bool _busy = false;

  Future<String?> _askPassword(String title, {bool confirm = false}) async {
    final controller = TextEditingController();
    final confirmController = TextEditingController();
    String? error;
    final result = await showDialog<String>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setState) => AlertDialog(
          title: Text(title),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              TextField(
                controller: controller,
                obscureText: true,
                decoration: const InputDecoration(
                  labelText: 'Password',
                  helperText: 'At least 6 characters.',
                ),
              ),
              if (confirm)
                TextField(
                  controller: confirmController,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: 'Confirm password',
                  ),
                ),
              if (error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
            ],
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                if (controller.text.length <
                    EncryptedSettingsBackup.minPasswordLength) {
                  setState(
                    () => error = 'The password must be at least 6 characters.',
                  );
                  return;
                }
                if (confirm && controller.text != confirmController.text) {
                  setState(() => error = 'The passwords do not match.');
                  return;
                }
                Navigator.of(context).pop(controller.text);
              },
              child: const Text('Continue'),
            ),
          ],
        ),
      ),
    );
    controller.dispose();
    confirmController.dispose();
    return result;
  }

  Future<void> _export() async {
    final password = await _askPassword(
      'Export encrypted backup',
      confirm: true,
    );
    if (password == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final settings = await SystemSettingsStore.instance.load();
      final tags = await ExtraSettingsStore.withClients(_clients).loadTags();
      final payload = jsonEncode(<String, Object?>{
        'format': 'operit3-settings-backup-v1',
        'exportedAtMs': DateTime.now().millisecondsSinceEpoch,
        'systemSettings': settings.toJson(),
        'promptTags': tags.map((tag) => tag.toJson()).toList(),
      });
      final encrypted = EncryptedSettingsBackup.encrypt(payload, password);
      final saved = await FileSaveService.saveBytes(
        bytes: Uint8List.fromList(utf8.encode(encrypted)),
        name:
            'operit3-settings-${DateTime.now().millisecondsSinceEpoch}.operitbackup',
        mimeType: 'application/json',
        acceptedTypeGroups: const <XTypeGroup>[
          XTypeGroup(
            label: 'Operit backup',
            extensions: <String>['operitbackup'],
          ),
        ],
      );
      if (mounted && saved != null) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Saved to $saved')));
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Export failed: $error')));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _import() async {
    const typeGroup = XTypeGroup(
      label: 'Operit backup',
      extensions: <String>['operitbackup', 'json'],
    );
    final file = await openFile(
      acceptedTypeGroups: const <XTypeGroup>[typeGroup],
    );
    if (file == null || !mounted) return;
    final password = await _askPassword('Import encrypted backup');
    if (password == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final text = await file.readAsString();
      final plain = EncryptedSettingsBackup.decrypt(text, password);
      final decoded = jsonDecode(plain);
      if (decoded is! Map ||
          decoded['format'] != 'operit3-settings-backup-v1') {
        throw const FormatException('This backup has an unknown format.');
      }
      final payload = Map<String, Object?>.from(decoded);
      final incomingTags = <PromptTagItem>[
        for (final entry
            in (payload['promptTags'] as List? ?? const <Object?>[]))
          if (entry is Map) PromptTagItem.fromJson(entry),
      ];
      final store = ExtraSettingsStore.withClients(_clients);
      final existingTags = await store.loadTags();
      final existingNames = existingTags
          .map((tag) => tag.name.toLowerCase())
          .toSet();
      final conflicts = incomingTags
          .where((tag) => existingNames.contains(tag.name.toLowerCase()))
          .length;
      if (!mounted) return;
      final choice = await showDialog<String>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Restore preview'),
          content: Text(
            'System settings will replace the current ones.\n'
            '${incomingTags.length} prompt tags, $conflicts with a name '
            'that already exists.\n\n'
            'Skip keeps your existing tags. Keep both imports the '
            'conflicting tags under a new name.',
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () => Navigator.of(context).pop('skip'),
              child: const Text('Skip conflicts'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(context).pop('keepBoth'),
              child: const Text('Keep both'),
            ),
          ],
        ),
      );
      if (choice == null || !mounted) return;
      await SystemSettingsStore.instance.save(
        SystemSettings.fromJson(payload['systemSettings']),
      );
      var imported = 0;
      for (final tag in incomingTags) {
        final conflict = existingNames.contains(tag.name.toLowerCase());
        if (conflict && choice == 'skip') continue;
        final toAdd = conflict
            ? PromptTagItem.create(
                name: '${tag.name} (imported)',
                kind: tag.kind,
                enabled: tag.enabled,
                description: tag.description,
                promptContent: tag.promptContent,
                category: tag.category,
                isPreset: tag.isPreset,
                promptIds: tag.promptIds,
                characterCardIds: tag.characterCardIds,
              )
            : tag;
        try {
          await store.addTag(toAdd);
          imported++;
          existingNames.add(toAdd.name.toLowerCase());
        } on ArgumentError {
          // A duplicate created during this import, skipped.
        }
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Settings restored. $imported prompt tags imported.'),
          ),
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('Import failed: $error')));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              'Encrypted settings backup',
              style: Theme.of(context).textTheme.titleSmall,
            ),
            const SizedBox(height: 4),
            const Text(
              'Export system settings and prompt tags encrypted with a '
              'password of at least 6 characters. Import shows a '
              'preview and asks skip or keep both on name conflicts '
              'before anything is applied.',
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              children: <Widget>[
                FilledButton.icon(
                  onPressed: _busy ? null : _export,
                  icon: const Icon(Icons.lock_outline),
                  label: const Text('Export encrypted'),
                ),
                OutlinedButton.icon(
                  onPressed: _busy ? null : _import,
                  icon: const Icon(Icons.lock_open_outlined),
                  label: const Text('Import encrypted'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
