// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../l10n/generated/app_localizations.dart';

/// A fullscreen editor for long composer text, like Operit 1's
/// FullscreenInputDialog.
///
/// It edits the composer's own [TextEditingController] in place, so
/// text typed here is already in the composer when the dialog closes:
/// Done just closes and refocuses the composer, it does not need to
/// copy anything back. Cancel leaves the text untouched too, so
/// nothing typed in the dialog is ever lost by closing it.
class FullscreenInputDialog extends StatefulWidget {
  const FullscreenInputDialog({super.key, required this.controller});

  final TextEditingController controller;

  @override
  State<FullscreenInputDialog> createState() => _FullscreenInputDialogState();
}

class _FullscreenInputDialogState extends State<FullscreenInputDialog> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = widget.controller;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.fullscreenInput),
        actions: <Widget>[
          TextButton(
            key: const ValueKey('fullscreen-input-done'),
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l10n.ok),
          ),
        ],
      ),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: <Widget>[
            Expanded(
              child: TextField(
                key: const ValueKey('fullscreen-input-field'),
                controller: _controller,
                autofocus: true,
                maxLines: null,
                expands: true,
                textAlignVertical: TextAlignVertical.top,
                decoration: InputDecoration(
                  hintText: l10n.askOperitHint,
                  border: InputBorder.none,
                ),
              ),
            ),
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerRight,
              child: Text(
                '${_controller.text.length}',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Opens the fullscreen input dialog for the composer's controller.
Future<bool?> showFullscreenInputDialog(
  BuildContext context,
  TextEditingController controller,
) {
  return showDialog<bool>(
    context: context,
    barrierDismissible: true,
    builder: (context) => Dialog.fullscreen(
      child: FullscreenInputDialog(controller: controller),
    ),
  );
}
