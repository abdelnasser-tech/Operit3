part of 'TtsSettingsPanel.dart';

/// Voice Wake-up settings, ported from Operit 1 AssistantConfigScreen.
///
/// Every Operit 1 field is here with its wording, default, and range, plus
/// recognition language and personal template sensitivity, which Operit 1
/// hardcoded. Changes save immediately, like Operit 1.
class WakeWordSettingsSection extends StatefulWidget {
  const WakeWordSettingsSection({
    super.key,
    this.channel = const WakeWordChannel(),
    this.initiallyExpanded = true,
  });

  final WakeWordChannel channel;
  final bool initiallyExpanded;

  @override
  State<WakeWordSettingsSection> createState() =>
      _WakeWordSettingsSectionState();
}

class _WakeWordSettingsSectionState extends State<WakeWordSettingsSection> {
  WakeWordSettings? _settings;
  Object? _error;
  final Map<String, TextEditingController> _controllers =
      <String, TextEditingController>{};

  TextEditingController _controller(String key, String value) =>
      _controllers.putIfAbsent(key, () => TextEditingController(text: value));

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final settings = await widget.channel.getSettings();
      if (!mounted) return;
      setState(() {
        _settings = settings;
        _error = null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error);
    }
  }

  Future<void> _save(WakeWordSettings settings) async {
    setState(() => _settings = settings);
    try {
      final saved = await widget.channel.saveSettings(settings);
      if (!mounted) return;
      // Keep local text fields authoritative while typing, like Operit 1.
      setState(() {
        _settings = saved.copyWith(
          wakePhrase: settings.wakePhrase,
          wakeGreetingText: settings.wakeGreetingText,
          autoNewChatGroup: settings.autoNewChatGroup,
          language: settings.language,
          voiceAutoAttachItems: settings.voiceAutoAttachItems,
        );
      });
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.toString())));
      await _load();
    }
  }

  Future<void> _setAlwaysListening(bool enabled) async {
    final settings = _settings!;
    if (enabled && !await widget.channel.hasMicrophonePermission()) {
      await widget.channel.requestMicrophonePermission();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Microphone permission is required for wake listening. '
            'Allow it, then turn Always Listening on again.',
          ),
        ),
      );
      return;
    }
    await _save(settings.copyWith(alwaysListeningEnabled: enabled));
  }

  Future<void> _openVoiceWindow() async {
    if (!await widget.channel.hasOverlayPermission()) {
      await widget.channel.requestOverlayPermission();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Allow display over other apps, then open the voice floating window again.',
          ),
        ),
      );
      return;
    }
    final opened = await widget.channel.openVoiceWindow();
    if (!mounted || opened) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Voice floating window could not open.')),
    );
  }

  Future<void> _recordTemplates() async {
    final templates = await showDialog<List<List<double>>>(
      context: context,
      builder: (context) => _PersonalWakeConfigDialog(channel: widget.channel),
    );
    if (templates == null || !mounted) return;
    try {
      final saved = await widget.channel.saveTemplates(templates);
      if (!mounted) return;
      setState(() => _settings = saved);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.toString())));
    }
  }

  Future<void> _clearTemplates() async {
    final saved = await widget.channel.clearTemplates();
    if (!mounted) return;
    setState(() => _settings = saved);
  }

  Widget _switchRow({
    required String title,
    required String description,
    required bool value,
    required ValueChanged<bool> onChanged,
  }) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(title, style: theme.textTheme.bodyMedium),
                if (description.isNotEmpty)
                  Text(
                    description,
                    style: theme.textTheme.labelMedium?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
              ],
            ),
          ),
          Switch(value: value, onChanged: onChanged),
        ],
      ),
    );
  }

  Widget _textField({
    required String keyName,
    required String label,
    required String hint,
    required String value,
    required ValueChanged<String> onChanged,
    bool enabled = true,
    TextInputType? keyboardType,
  }) {
    final controller = _controller(keyName, value);
    if (controller.text != value && controller.selection.baseOffset < 0) {
      controller.text = value;
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: TextField(
        controller: controller,
        enabled: enabled,
        keyboardType: keyboardType,
        decoration: InputDecoration(
          labelText: label,
          hintText: hint,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
        ),
        onChanged: onChanged,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final settings = _settings;
    return SatinCollapsibleSectionCard(
      title: 'Voice Wake-up',
      icon: Icons.record_voice_over_outlined,
      initiallyExpanded: widget.initiallyExpanded,
      children: <Widget>[
        if (_error != null)
          Text('Wake settings unavailable: $_error')
        else if (settings == null)
          const Center(child: M3LoadingIndicator())
        else
          ..._fields(settings),
      ],
    );
  }

  List<Widget> _fields(WakeWordSettings settings) {
    final theme = Theme.of(context);
    final personal =
        settings.wakeRecognitionMode == WakeRecognitionMode.personalTemplate;
    return <Widget>[
      Text(
        'Wake-up mode',
        style: theme.textTheme.titleSmall?.copyWith(
          color: theme.colorScheme.primary,
        ),
      ),
      const SizedBox(height: 4),
      DropdownButtonFormField<WakeRecognitionMode>(
        initialValue: settings.wakeRecognitionMode,
        decoration: InputDecoration(
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
        ),
        items: <DropdownMenuItem<WakeRecognitionMode>>[
          for (final mode in WakeRecognitionMode.values)
            DropdownMenuItem<WakeRecognitionMode>(
              value: mode,
              child: Text(mode.label),
            ),
        ],
        onChanged: (mode) {
          if (mode != null) {
            _save(settings.copyWith(wakeRecognitionMode: mode));
          }
        },
      ),
      if (personal) ...<Widget>[
        if (settings.personalTemplateCount == 0)
          const Padding(
            padding: EdgeInsets.only(top: 6),
            child: Text(
              'No templates recorded. Personal wake-up is unavailable.',
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(
              '${settings.personalTemplateCount} personal templates recorded.',
            ),
          ),
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(
            children: <Widget>[
              Expanded(
                child: FilledButton.tonal(
                  onPressed: _recordTemplates,
                  child: const Text('Record personal wake-up templates'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton(
                  onPressed: settings.personalTemplateCount == 0
                      ? null
                      : _clearTemplates,
                  child: const Text('Clear personal templates'),
                ),
              ),
            ],
          ),
        ),
        Row(
          children: <Widget>[
            const Expanded(child: Text('Sensitivity')),
            Text(settings.sensitivity.toStringAsFixed(3)),
          ],
        ),
        Slider(
          value: settings.sensitivity,
          min: WakeWordSettings.minSensitivity,
          max: WakeWordSettings.maxSensitivity,
          divisions: 100,
          label: settings.sensitivity.toStringAsFixed(3),
          onChanged: (value) =>
              setState(() => _settings = settings.copyWith(sensitivity: value)),
          onChangeEnd: (value) => _save(settings.copyWith(sensitivity: value)),
        ),
        const Text(
          'Higher sensitivity needs a closer match to your recordings. '
          'Operit 1 fixed this at 0.865.',
        ),
      ],
      _switchRow(
        title: 'Always Listening',
        description:
            'Listen for the wake phrase in the background (microphone permission required)',
        value: settings.alwaysListeningEnabled,
        onChanged: _setAlwaysListening,
      ),
      if (!personal) ...<Widget>[
        _textField(
          keyName: 'wakePhrase',
          label: 'Wake phrase',
          hint: 'Example: Xiao Ou',
          value: settings.wakePhrase,
          onChanged: (value) => _save(
            settings.copyWith(wakePhrase: value.isEmpty ? 'Xiao Ou' : value),
          ),
        ),
        _switchRow(
          title: 'Regex',
          description: 'Match recognition results using a regular expression',
          value: settings.wakePhraseRegexEnabled,
          onChanged: (value) =>
              _save(settings.copyWith(wakePhraseRegexEnabled: value)),
        ),
        _textField(
          keyName: 'language',
          label: 'Recognition language',
          hint: 'Example: en-US',
          value: settings.language,
          onChanged: (value) => _save(
            settings.copyWith(language: value.isEmpty ? 'en-US' : value),
          ),
        ),
      ],
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: FilledButton.tonalIcon(
          onPressed: _openVoiceWindow,
          icon: const Icon(Icons.mic_outlined),
          label: const Text('Voice floating window'),
        ),
      ),
      _textField(
        keyName: 'timeout',
        label: 'Inactivity timeout (seconds)',
        hint: '1 or more, no upper limit',
        value: settings.voiceCallInactivityTimeoutSeconds.toString(),
        keyboardType: TextInputType.number,
        onChanged: (value) {
          final parsed = int.tryParse(value.replaceAll(RegExp(r'\D'), ''));
          if (parsed != null) {
            _save(
              settings.copyWith(
                voiceCallInactivityTimeoutSeconds: parsed.clamp(1, 2147483647),
              ),
            );
          }
        },
      ),
      _switchRow(
        title: 'Speak after wake-up',
        description: 'Speak a short sentence before listening',
        value: settings.wakeGreetingEnabled,
        onChanged: (value) =>
            _save(settings.copyWith(wakeGreetingEnabled: value)),
      ),
      _textField(
        keyName: 'greeting',
        label: 'Greeting',
        hint: "Example: I'm here",
        value: settings.wakeGreetingText,
        enabled: settings.wakeGreetingEnabled,
        onChanged: (value) => _save(
          settings.copyWith(
            wakeGreetingText: value.isEmpty ? "I'm here" : value,
          ),
        ),
      ),
      _switchRow(
        title: 'Create new chat on wake-up',
        description: 'Automatically create a new chat after waking up',
        value: settings.wakeCreateNewChatOnWakeEnabled,
        onChanged: (value) =>
            _save(settings.copyWith(wakeCreateNewChatOnWakeEnabled: value)),
      ),
      _textField(
        keyName: 'group',
        label: 'Default group for new chats',
        hint: 'Default: Global Assistant',
        value: settings.autoNewChatGroup,
        onChanged: (value) => _save(
          settings.copyWith(
            autoNewChatGroup: value.isEmpty ? 'Global Assistant' : value,
          ),
        ),
      ),
      const Divider(),
      Text(
        'Voice Keyword Attachments',
        style: theme.textTheme.titleSmall?.copyWith(
          color: theme.colorScheme.primary,
        ),
      ),
      _switchRow(
        title: 'Auto attach',
        description:
            'Automatically capture attachments when keywords are detected',
        value: settings.voiceAutoAttachEnabled,
        onChanged: (value) =>
            _save(settings.copyWith(voiceAutoAttachEnabled: value)),
      ),
      if (settings.voiceAutoAttachEnabled)
        _VoiceAutoAttachEditor(
          items: settings.voiceAutoAttachItems,
          onChanged: (items) =>
              _save(settings.copyWith(voiceAutoAttachItems: items)),
        ),
    ];
  }
}

/// Keyword attachment tiles with edit, delete, and add, like Operit 1.
class _VoiceAutoAttachEditor extends StatelessWidget {
  const _VoiceAutoAttachEditor({required this.items, required this.onChanged});

  final List<VoiceAutoAttachItem> items;
  final ValueChanged<List<VoiceAutoAttachItem>> onChanged;

  IconData _icon(VoiceAutoAttachType type) => switch (type) {
    VoiceAutoAttachType.screenOcr => Icons.screenshot_monitor_outlined,
    VoiceAutoAttachType.notifications => Icons.notifications_outlined,
    VoiceAutoAttachType.location => Icons.location_on_outlined,
    VoiceAutoAttachType.time => Icons.schedule_outlined,
  };

  Future<void> _edit(BuildContext context, VoiceAutoAttachItem item) async {
    final result = await showDialog<VoiceAutoAttachItem?>(
      context: context,
      builder: (context) => _VoiceAutoAttachItemDialog(item: item),
    );
    if (result == null) return;
    if (result.id.isEmpty) {
      onChanged(items.where((entry) => entry.id != item.id).toList());
    } else {
      onChanged(<VoiceAutoAttachItem>[
        for (final entry in items) entry.id == result.id ? result : entry,
      ]);
    }
  }

  Future<void> _add(
    BuildContext context,
    List<VoiceAutoAttachType> missing,
  ) async {
    final type = await showDialog<VoiceAutoAttachType>(
      context: context,
      builder: (context) => SimpleDialog(
        title: const Text('Add attachment item'),
        children: <Widget>[
          for (final type in missing)
            SimpleDialogOption(
              onPressed: () => Navigator.of(context).pop(type),
              child: Text(type.title),
            ),
        ],
      ),
    );
    if (type == null) return;
    final defaults = WakeWordSettings.defaultVoiceAutoAttachItems
        .where((item) => item.type == type)
        .firstOrNull;
    onChanged(<VoiceAutoAttachItem>[
      ...items,
      defaults ??
          VoiceAutoAttachItem(
            id: type.wireName.toLowerCase(),
            type: type,
            enabled: true,
            keywords: '',
          ),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final used = items.map((item) => item.type).toSet();
    final missing = VoiceAutoAttachType.values
        .where((type) => !used.contains(type))
        .toList();
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: <Widget>[
        for (final item in items)
          SizedBox(
            width: 150,
            child: Card(
              child: InkWell(
                onTap: () => _edit(context, item),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 10,
                  ),
                  child: Column(
                    children: <Widget>[
                      Icon(
                        _icon(item.type),
                        color: item.enabled
                            ? Theme.of(context).colorScheme.primary
                            : Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                      Text(item.type.title, maxLines: 1),
                      Text(
                        item.keywords.isEmpty
                            ? item.type.description
                            : item.keywords,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.labelSmall,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        if (missing.isNotEmpty)
          SizedBox(
            width: 150,
            child: Card(
              child: InkWell(
                onTap: () => _add(context, missing),
                child: const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 8, vertical: 10),
                  child: Column(
                    children: <Widget>[
                      Icon(Icons.add),
                      Text('Add', maxLines: 1),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class _VoiceAutoAttachItemDialog extends StatefulWidget {
  const _VoiceAutoAttachItemDialog({required this.item});

  final VoiceAutoAttachItem item;

  @override
  State<_VoiceAutoAttachItemDialog> createState() =>
      _VoiceAutoAttachItemDialogState();
}

class _VoiceAutoAttachItemDialogState
    extends State<_VoiceAutoAttachItemDialog> {
  late bool _enabled = widget.item.enabled;
  late final TextEditingController _keywords = TextEditingController(
    text: widget.item.keywords,
  );

  @override
  void dispose() {
    _keywords.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.item.type.title),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          SwitchListTile(
            title: const Text('Auto attach'),
            value: _enabled,
            onChanged: (value) => setState(() => _enabled = value),
          ),
          TextField(
            controller: _keywords,
            decoration: InputDecoration(
              labelText: widget.item.type.keywordLabel,
              hintText: 'Separate multiple keywords with | or ,',
            ),
          ),
        ],
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(
            const VoiceAutoAttachItem(
              id: '',
              type: VoiceAutoAttachType.time,
              enabled: false,
              keywords: '',
            ),
          ),
          child: const Text('Delete'),
        ),
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(
            widget.item.copyWith(enabled: _enabled, keywords: _keywords.text),
          ),
          child: const Text('Save'),
        ),
      ],
    );
  }
}

/// Three-recording personal wake enrollment, Operit 1 dialog wording.
class _PersonalWakeConfigDialog extends StatefulWidget {
  const _PersonalWakeConfigDialog({required this.channel});

  final WakeWordChannel channel;

  @override
  State<_PersonalWakeConfigDialog> createState() =>
      _PersonalWakeConfigDialogState();
}

class _PersonalWakeConfigDialogState extends State<_PersonalWakeConfigDialog> {
  final List<List<double>?> _steps = <List<double>?>[null, null, null];
  int _recordingStep = 0;

  Future<void> _record(int index) async {
    if (!await widget.channel.hasMicrophonePermission()) {
      await widget.channel.requestMicrophonePermission();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
            'Microphone permission is required to record templates.',
          ),
        ),
      );
      return;
    }
    setState(() => _recordingStep = index + 1);
    try {
      final features = await widget.channel.enrollTemplate();
      if (!mounted) return;
      setState(() => _steps[index] = features);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(error.toString())));
    } finally {
      if (mounted) setState(() => _recordingStep = 0);
    }
  }

  @override
  Widget build(BuildContext context) {
    final canSave = _steps.every((step) => step != null) && _recordingStep == 0;
    return AlertDialog(
      title: const Text('Personal wake-up setup'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          const Text(
            'Say the wake phrase three times. We will record your voice features for wake-up detection.',
          ),
          const SizedBox(height: 12),
          for (var index = 0; index < 3; index++)
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: <Widget>[
                Text('Attempt ${index + 1}'),
                FilledButton.tonal(
                  onPressed: _recordingStep == 0 ? () => _record(index) : null,
                  child: Text(
                    _recordingStep == index + 1
                        ? 'Recording…'
                        : _steps[index] != null
                        ? 'Done'
                        : 'Record',
                  ),
                ),
              ],
            ),
        ],
      ),
      actions: <Widget>[
        TextButton(
          onPressed: _recordingStep == 0
              ? () => Navigator.of(context).pop()
              : null,
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: canSave
              ? () => Navigator.of(
                  context,
                ).pop(<List<double>>[for (final step in _steps) step!])
              : null,
          child: const Text('Save'),
        ),
      ],
    );
  }
}
