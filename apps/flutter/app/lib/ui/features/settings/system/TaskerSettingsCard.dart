// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/host/TaskerService.dart';

/// Tasker integration settings, shown in the Scheduler panel.
/// Inbound instructions are real: the Locale action and the direct
/// intent both queue a prompt that opens in the chat box. Outbound
/// runs a named Tasker task with two parameters from here, so the
/// setup can be tested without leaving settings.
class TaskerSettingsCard extends StatefulWidget {
  const TaskerSettingsCard({super.key});

  @override
  State<TaskerSettingsCard> createState() => _TaskerSettingsCardState();
}

class _TaskerSettingsCardState extends State<TaskerSettingsCard> {
  final _taskName = TextEditingController();
  final _par1 = TextEditingController();
  final _par2 = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _taskName.dispose();
    _par1.dispose();
    _par2.dispose();
    super.dispose();
  }

  Future<void> _trigger() async {
    final name = _taskName.text.trim();
    if (name.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a Tasker task name first.')),
      );
      return;
    }
    setState(() => _busy = true);
    try {
      final sent = await TaskerService.instance.triggerTask(
        taskName: name,
        par1: _par1.text.trim().isEmpty ? null : _par1.text.trim(),
        par2: _par2.text.trim().isEmpty ? null : _par2.text.trim(),
      );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              sent
                  ? 'Tasker task "$name" triggered.'
                  : 'Tasker is not installed, so nothing received it.',
            ),
          ),
        );
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not trigger Tasker: $error')),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        const Text(
          'In Tasker, add a Plugin action and choose Operit prompt, '
          'or use Send Intent with action app.operit3.tasker.PROMPT '
          'and a prompt extra. Operit opens with the text ready in '
          'the chat box.',
        ),
        ValueListenableBuilder<String?>(
          valueListenable: TaskerService.instance.lastPrompt,
          builder: (context, prompt, _) => prompt == null
              ? const SizedBox.shrink()
              : Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text('Last prompt from Tasker: $prompt'),
                ),
        ),
        const SizedBox(height: 12),
        const Text(
          'Run a Tasker task from Operit. Tasker needs Allow '
          'External Access enabled in its preferences. Parameters '
          'arrive in the task as %par1 and %par2.',
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _taskName,
          decoration: const InputDecoration(labelText: 'Tasker task name'),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _par1,
          decoration: const InputDecoration(labelText: 'Parameter 1 (%par1)'),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _par2,
          decoration: const InputDecoration(labelText: 'Parameter 2 (%par2)'),
        ),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerLeft,
          child: FilledButton.icon(
            onPressed: _busy ? null : () => unawaited(_trigger()),
            icon: const Icon(Icons.play_arrow, size: 18),
            label: const Text('Trigger Tasker task'),
          ),
        ),
      ],
    );
  }
}
