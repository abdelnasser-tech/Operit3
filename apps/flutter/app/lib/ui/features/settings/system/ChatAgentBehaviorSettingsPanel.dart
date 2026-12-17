// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../data/preferences/SystemSettings.dart';
import '../../../../data/preferences/SystemSettingsStore.dart';
import 'CodeConversationSettingsPanel.dart';

/// Labels and help text for the image frequency levels.
abstract final class ImageFrequencyLabels {
  static String label(ImageFrequency level) => switch (level) {
    ImageFrequency.none => 'No image',
    ImageFrequency.lessOften => 'Less often',
    ImageFrequency.defaultLevel => 'Default',
    ImageFrequency.moreOften => 'More often',
    ImageFrequency.always => 'Always',
  };

  static String description(ImageFrequency level) => switch (level) {
    ImageFrequency.none => 'Never add pictures. Answers use text and links.',
    ImageFrequency.lessOften =>
      'Only when you ask, or when words are not enough.',
    ImageFrequency.defaultLevel =>
      'Let the assistant decide when pictures help. This is the default.',
    ImageFrequency.moreOften => 'Lean toward pictures for visual subjects.',
    ImageFrequency.always =>
      'Add a relevant picture whenever one is available.',
  };
}

/// Labels for the start screen choice.
abstract final class StartScreenLabels {
  static String label(StartScreen screen) => switch (screen) {
    StartScreen.lastUsed => 'Last used',
    StartScreen.chat => 'Chat',
    StartScreen.browser => 'Browser',
    StartScreen.extensions => 'Extensions',
    StartScreen.market => 'Market',
    StartScreen.settings => 'Settings',
  };

  static String description(StartScreen screen) => switch (screen) {
    StartScreen.lastUsed =>
      'Reopen where you left off. This is the default.',
    StartScreen.chat => 'Open AI Chat on startup.',
    StartScreen.browser => 'Open the Browser on startup.',
    StartScreen.extensions => 'Open Extensions on startup.',
    StartScreen.market => 'Open the Market on startup.',
    StartScreen.settings => 'Open Settings on startup.',
  };
}

/// Chat and agent behavior settings: thinking display, tips, start
/// screen, image frequency, and per-chat instruction overrides.
/// Global chat instructions themselves live under Prompt and summary.
class ChatAgentBehaviorSettingsPanel extends StatefulWidget {
  const ChatAgentBehaviorSettingsPanel({super.key});

  @override
  State<ChatAgentBehaviorSettingsPanel> createState() =>
      _ChatAgentBehaviorSettingsPanelState();
}

class _ChatAgentBehaviorSettingsPanelState
    extends State<ChatAgentBehaviorSettingsPanel> {
  SystemSettings _settings = SystemSettingsStore.current.value;
  bool _loaded = false;
  final TextEditingController _overrideChatId = TextEditingController();
  final TextEditingController _overrideText = TextEditingController();
  String _overrideMode = 'keep';

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  @override
  void dispose() {
    _overrideChatId.dispose();
    _overrideText.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final settings = await SystemSettingsStore.instance.load();
    if (!mounted) return;
    setState(() {
      _settings = settings;
      _loaded = true;
    });
  }

  Future<void> _save(SystemSettings next) async {
    setState(() => _settings = next);
    try {
      await SystemSettingsStore.instance.save(next);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Chat behavior save failed: $error')),
      );
    }
  }

  void _saveDisplay(DisplaySettings display) {
    unawaited(_save(_settings.copyWith(display: display)));
  }

  void _savePrompt(PromptSettings prompt) {
    unawaited(_save(_settings.copyWith(prompt: prompt)));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final display = _settings.display;
    final prompt = _settings.prompt;
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: <Widget>[
          Text('Chat and agent behavior', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text(
            'How chat looks and behaves while the agent works. Global '
            'chat instructions are edited under Prompt and summary; '
            'per-chat overrides below keep, replace, or turn them off '
            'for one chat.',
          ),
          if (!_loaded) const LinearProgressIndicator(),
          const SizedBox(height: 16),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Keep thinking collapsed'),
            subtitle: const Text(
              'On by default. Open thinking details only when you tap '
              'them. The activity animation stays visible.',
            ),
            value: display.keepThinkingCollapsed,
            onChanged: (v) =>
                _saveDisplay(display.copyWith(keepThinkingCollapsed: v)),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Tips while the agent works'),
            subtitle: const Text(
              'Off by default. Now and then, show a short tip about '
              'features and settings while a task runs.',
            ),
            value: display.tipsWhileAgentWorks,
            onChanged: (v) =>
                _saveDisplay(display.copyWith(tipsWhileAgentWorks: v)),
          ),
          const Divider(height: 32),
          Text('Image frequency', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          const Text('How often replies include pictures.'),
          const SizedBox(height: 8),
          for (final level in ImageFrequency.values)
            RadioListTile<ImageFrequency>(
              contentPadding: EdgeInsets.zero,
              title: Text(ImageFrequencyLabels.label(level)),
              subtitle: Text(ImageFrequencyLabels.description(level)),
              value: level,
              groupValue: prompt.imageFrequency,
              onChanged: (value) {
                if (value != null) {
                  _savePrompt(prompt.copyWith(imageFrequency: value));
                }
              },
            ),
          const Divider(height: 32),
          Text('Start screen', style: theme.textTheme.titleMedium),
          const SizedBox(height: 4),
          const Text('Which screen the app opens on startup.'),
          const SizedBox(height: 8),
          for (final screen in StartScreen.values)
            RadioListTile<StartScreen>(
              contentPadding: EdgeInsets.zero,
              title: Text(StartScreenLabels.label(screen)),
              subtitle: Text(StartScreenLabels.description(screen)),
              value: screen,
              groupValue: display.startScreen,
              onChanged: (value) {
                if (value != null) {
                  _saveDisplay(display.copyWith(startScreen: value));
                }
              },
            ),
          const Divider(height: 32),
          Text(
            'Per-chat instruction overrides',
            style: theme.textTheme.titleMedium,
          ),
          const SizedBox(height: 4),
          const Text(
            'Chats without an override keep the global chat '
            'instructions. Keep appends the text below after them, '
            'Replace uses it instead, Off sends no chat instructions '
            'in that chat.',
          ),
          const SizedBox(height: 8),
          if (prompt.chatInstructionOverrides.isEmpty)
            const Text('No per-chat overrides yet.'),
          for (final entry in prompt.chatInstructionOverrides.entries)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(entry.key),
              subtitle: Text(
                entry.value.mode == 'off'
                    ? 'Off in this chat'
                    : '${entry.value.mode == 'replace' ? 'Replace' : 'Keep plus'}: '
                          '${entry.value.text}',
              ),
              trailing: IconButton(
                icon: const Icon(Icons.delete_outline),
                tooltip: 'Remove override',
                onPressed: () {
                  final next =
                      Map<String, ChatInstructionOverride>.from(
                        prompt.chatInstructionOverrides,
                      )..remove(entry.key);
                  _savePrompt(
                    prompt.copyWith(chatInstructionOverrides: next),
                  );
                },
              ),
            ),
          const SizedBox(height: 8),
          TextField(
            controller: _overrideChatId,
            decoration: const InputDecoration(
              labelText: 'Chat id',
              hintText: 'Paste the chat id to override',
            ),
          ),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            value: _overrideMode,
            decoration: const InputDecoration(labelText: 'Mode'),
            items: const <DropdownMenuItem<String>>[
              DropdownMenuItem<String>(
                value: 'keep',
                child: Text('Keep global, append text'),
              ),
              DropdownMenuItem<String>(
                value: 'replace',
                child: Text('Replace global with text'),
              ),
              DropdownMenuItem<String>(
                value: 'off',
                child: Text('Off in this chat'),
              ),
            ],
            onChanged: (value) =>
                setState(() => _overrideMode = value ?? 'keep'),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _overrideText,
            maxLines: 4,
            decoration: const InputDecoration(
              labelText: 'Override instructions',
              hintText: 'Used by Keep and Replace modes',
            ),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: () {
              final chatId = _overrideChatId.text.trim();
              if (chatId.isEmpty) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Enter a chat id first.')),
                );
                return;
              }
              final next = Map<String, ChatInstructionOverride>.from(
                prompt.chatInstructionOverrides,
              );
              next[chatId] = ChatInstructionOverride(
                mode: _overrideMode,
                text: _overrideText.text,
              );
              _savePrompt(prompt.copyWith(chatInstructionOverrides: next));
              _overrideChatId.clear();
              _overrideText.clear();
            },
            child: const Text('Save override'),
          ),
          const Divider(height: 32),
          const CodeConversationSettingsSection(),
        ],
      ),
    );
  }
}
