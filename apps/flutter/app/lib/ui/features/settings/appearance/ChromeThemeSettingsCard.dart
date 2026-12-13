// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../data/preferences/SystemSettings.dart';
import '../../../../data/preferences/SystemSettingsStore.dart';
import '../../../theme/OperitGlassSurface.dart';
import '../../../theme/OperitTheme.dart';
import '../components/SettingsControlStyles.dart';

/// App bar, status bar, toolbar and navigation drawer chrome
/// colors, plus per-card and per-group theme overrides.
///
/// The target selector edits either the global appearance or the
/// override scoped to one character card or group, matching Operit 1
/// ThemeSettingsContentEditor where the theme target menu edits
/// character_card_theme_{id}_* or character_group_theme_{id}_* and
/// switching target also switches the active prompt. Choosing a card
/// or group here activates it, so the preview shows that target.
class ChromeThemeSettingsCard extends StatefulWidget {
  const ChromeThemeSettingsCard({super.key});

  @override
  State<ChromeThemeSettingsCard> createState() =>
      _ChromeThemeSettingsCardState();
}

enum _TargetKind { global, card, group }

class _ChromeThemeSettingsCardState extends State<ChromeThemeSettingsCard> {
  _TargetKind _kind = _TargetKind.global;
  String? _targetId;
  String _targetName = '';
  List<(String, String)> _cards = const <(String, String)>[];
  List<(String, String)> _groups = const <(String, String)>[];
  bool _loadingTargets = false;
  String? _targetError;

  @override
  void initState() {
    super.initState();
    unawaited(SystemSettingsStore.instance.load());
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        unawaited(OperitTheme.of(context).refreshScopedThemeTarget());
      }
    });
  }

  Future<void> _loadTargets() async {
    if (_loadingTargets) return;
    setState(() {
      _loadingTargets = true;
      _targetError = null;
    });
    try {
      final clients = const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
      Future<List<(String, String)>> list(String method) async {
        final raw = await clients.application
            .packageManager()
            .invokeToolPkgPublicApi(
              packageName: 'com.operit.character_cards',
              methodName: method,
              payload: const <String, Object?>{},
            );
        final result = <(String, String)>[];
        if (raw is List) {
          for (final entry in raw) {
            if (entry is Map && entry['id'] is String) {
              final name = entry['name'];
              result.add((
                entry['id'] as String,
                name is String && name.isNotEmpty
                    ? name
                    : entry['id'] as String,
              ));
            }
          }
        }
        return result;
      }

      final cards = await list('character.list');
      final groups = await list('group.list');
      if (!mounted) return;
      setState(() {
        _cards = cards;
        _groups = groups;
      });
    } catch (error) {
      if (mounted) {
        setState(() {
          _targetError =
              'Characters package is not available, so only the global '
              'theme can be edited. $error';
        });
      }
    } finally {
      if (mounted) setState(() => _loadingTargets = false);
    }
  }

  Future<void> _activateTarget(_TargetKind kind, String id, String name) async {
    setState(() {
      _kind = kind;
      _targetId = id;
      _targetName = name;
    });
    if (kind == _TargetKind.global) return;
    try {
      final clients = const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
      await clients.application.packageManager().invokeToolPkgPublicApi(
        packageName: 'com.operit.character_cards',
        methodName: kind == _TargetKind.card
            ? 'activePrompt.setCard'
            : 'activePrompt.setGroup',
        payload: <String, Object?>{'id': id},
      );
      if (mounted) {
        await OperitTheme.of(context).refreshScopedThemeTarget();
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not activate $name: $error')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = OperitTheme.of(context);
    final global = controller.globalThemePreferenceSnapshot;
    return ValueListenableBuilder<SystemSettings>(
      valueListenable: SystemSettingsStore.current,
      builder: (context, settings, _) {
        final override = switch (_kind) {
          _TargetKind.global => null,
          _TargetKind.card =>
            _targetId == null
                ? null
                : settings.scopedTheme.cardOverrides[_targetId],
          _TargetKind.group =>
            _targetId == null
                ? null
                : settings.scopedTheme.groupOverrides[_targetId],
        };
        // Effective values shown for the selected target: override
        // fields win, the rest inherit the global appearance.
        final effective = _kind == _TargetKind.global || override == null
            ? global
            : global.copyWithFields(<String, Object?>{
                if (override.themeMode != null) 'themeMode': override.themeMode,
                if (override.useCustomColors != null)
                  'useCustomColors': override.useCustomColors,
                if (override.customPrimaryColor != null)
                  'customPrimaryColor': override.customPrimaryColor,
                if (override.customSecondaryColor != null)
                  'customSecondaryColor': override.customSecondaryColor,
                ...override.chrome,
              });

        Future<void> saveFields(Map<String, Object?> fields) async {
          if (_kind == _TargetKind.global || _targetId == null) {
            await controller.saveAppearanceFields(fields);
            return;
          }
          var next = override ?? const ScopedThemeOverride();
          for (final entry in fields.entries) {
            final field = entry.key;
            final value = entry.value;
            if (field == 'themeMode') {
              next = value == null
                  ? next.copyWith(clearThemeMode: true)
                  : next.copyWith(themeMode: value as String);
            } else if (field == 'useCustomColors') {
              next = next.copyWith(useCustomColors: value as bool?);
            } else if (field == 'customPrimaryColor') {
              next = value == null
                  ? next.copyWith(clearPrimaryColor: true)
                  : next.copyWith(customPrimaryColor: value as int);
            } else if (field == 'customSecondaryColor') {
              next = value == null
                  ? next.copyWith(clearSecondaryColor: true)
                  : next.copyWith(customSecondaryColor: value as int);
            } else {
              final chrome = Map<String, Object?>.from(next.chrome);
              if (value == null) {
                chrome.remove(field);
              } else {
                chrome[field] = value;
              }
              next = next.copyWith(chrome: chrome);
            }
          }
          final scoped = _kind == _TargetKind.card
              ? settings.scopedTheme.withCardOverride(_targetId!, next)
              : settings.scopedTheme.withGroupOverride(_targetId!, next);
          await SystemSettingsStore.instance.save(
            settings.copyWith(scopedTheme: scoped),
          );
        }

        void save(String field, Object? value) =>
            unawaited(saveFields(<String, Object?>{field: value}));

        void saveColor(String field, int? value) => unawaited(
          saveFields(<String, Object?>{
            field: value,
            if (value != null) 'useCustomColors': true,
          }),
        );

        final colorScheme = Theme.of(context).colorScheme;
        return Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: OperitGlassSurface(
            color: colorScheme.surfaceContainerHighest.withValues(alpha: 0.36),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: colorScheme.onSurface.withValues(alpha: 0.08),
            ),
            material: true,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      Icon(
                        Icons.web_asset_outlined,
                        size: 18,
                        color: colorScheme.primary,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Bars, drawer and per-character theme',
                          style: SettingsControlStyles.sectionTitleTextStyle(
                            context,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Edit the global theme, or scope these colors to one '
                    'character card or group. Choosing a card or group '
                    'also makes it the active prompt, so the preview '
                    'shows its theme. Scoped fields you do not set '
                    'inherit the global theme.',
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: <Widget>[
                      ChoiceChip(
                        label: const Text('Global'),
                        selected: _kind == _TargetKind.global,
                        onSelected: (_) => unawaited(
                          _activateTarget(_TargetKind.global, '', ''),
                        ),
                      ),
                      ChoiceChip(
                        label: Text(
                          _kind == _TargetKind.card && _targetName.isNotEmpty
                              ? 'Card: $_targetName'
                              : 'Character card',
                        ),
                        selected: _kind == _TargetKind.card,
                        onSelected: (_) => unawaited(_loadTargets()),
                      ),
                      ChoiceChip(
                        label: Text(
                          _kind == _TargetKind.group && _targetName.isNotEmpty
                              ? 'Group: $_targetName'
                              : 'Character group',
                        ),
                        selected: _kind == _TargetKind.group,
                        onSelected: (_) => unawaited(_loadTargets()),
                      ),
                    ],
                  ),
                  if (_loadingTargets) const LinearProgressIndicator(),
                  if (_targetError != null)
                    Text(
                      _targetError!,
                      style: TextStyle(color: colorScheme.error),
                    ),
                  if (_cards.isNotEmpty) ...<Widget>[
                    const SizedBox(height: 8),
                    const Text('Cards'),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: <Widget>[
                        for (final (id, name) in _cards)
                          ChoiceChip(
                            label: Text(name),
                            selected:
                                _kind == _TargetKind.card && _targetId == id,
                            onSelected: (_) => unawaited(
                              _activateTarget(_TargetKind.card, id, name),
                            ),
                          ),
                      ],
                    ),
                  ],
                  if (_groups.isNotEmpty) ...<Widget>[
                    const SizedBox(height: 8),
                    const Text('Groups'),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: <Widget>[
                        for (final (id, name) in _groups)
                          ChoiceChip(
                            label: Text(name),
                            selected:
                                _kind == _TargetKind.group && _targetId == id,
                            onSelected: (_) => unawaited(
                              _activateTarget(_TargetKind.group, id, name),
                            ),
                          ),
                      ],
                    ),
                  ],
                  if (_kind != _TargetKind.global) ...<Widget>[
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 6,
                      children: <Widget>[
                        ChoiceChip(
                          label: const Text('Inherit mode'),
                          selected: override?.themeMode == null,
                          onSelected: (_) => save('themeMode', null),
                        ),
                        for (final mode in const <String>[
                          'light',
                          'dark',
                          'system',
                        ])
                          ChoiceChip(
                            label: Text('Mode: $mode'),
                            selected: override?.themeMode == mode,
                            onSelected: (_) => save('themeMode', mode),
                          ),
                        TextButton(
                          onPressed: override == null
                              ? null
                              : () {
                                  final scoped = _kind == _TargetKind.card
                                      ? settings.scopedTheme.withCardOverride(
                                          _targetId!,
                                          null,
                                        )
                                      : settings.scopedTheme.withGroupOverride(
                                          _targetId!,
                                          null,
                                        );
                                  unawaited(
                                    SystemSettingsStore.instance.save(
                                      settings.copyWith(scopedTheme: scoped),
                                    ),
                                  );
                                },
                          child: const Text('Clear override'),
                        ),
                      ],
                    ),
                    _ChromeColorRow(
                      title: 'Primary color',
                      help: 'Scoped primary color. Clear inherits global.',
                      value: override?.customPrimaryColor,
                      onChanged: (value) =>
                          saveColor('customPrimaryColor', value),
                    ),
                    _ChromeColorRow(
                      title: 'Secondary color',
                      help: 'Scoped secondary color. Clear inherits global.',
                      value: override?.customSecondaryColor,
                      onChanged: (value) =>
                          saveColor('customSecondaryColor', value),
                    ),
                  ],
                  _ChromeSwitch(
                    title: 'Custom app bar color',
                    help: 'Paint the app bar with the color below.',
                    value: effective.customAppBarColorEnabled,
                    onChanged: (value) =>
                        save('customAppBarColorEnabled', value),
                  ),
                  _ChromeColorRow(
                    title: 'App bar color',
                    help: 'Used when custom app bar color is on.',
                    value: effective.customAppBarColor,
                    onChanged: (value) => save('customAppBarColor', value),
                  ),
                  _ChromeSwitch(
                    title: 'App bar transparent',
                    help: 'App bar shows the background through it.',
                    value: effective.appBarTransparent,
                    onChanged: (value) => save('appBarTransparent', value),
                  ),
                  _ChromeSwitch(
                    title: 'Toolbar transparent',
                    help: 'Toolbar shows the background through it.',
                    value: effective.toolbarTransparent,
                    onChanged: (value) => save('toolbarTransparent', value),
                  ),
                  _ChromeSwitch(
                    title: 'Chat header transparent',
                    help: 'Chat header shows the background through it.',
                    value: effective.chatHeaderTransparent,
                    onChanged: (value) => save('chatHeaderTransparent', value),
                  ),
                  _ChromeChoice(
                    title: 'Chat header mode',
                    help:
                        'Normal bar, overlay floating over the chat, or '
                        'hidden with only the status inset reserved.',
                    value: effective.chatHeaderOverlayMode,
                    options: const <(String, String)>[
                      ('normal', 'Normal'),
                      ('overlay', 'Overlay'),
                      ('hidden', 'Hidden'),
                    ],
                    onChanged: (value) => save('chatHeaderOverlayMode', value),
                  ),
                  _ChromeSwitch(
                    title: 'Force app bar content color',
                    help:
                        'Force title and icon color instead of following '
                        'the theme.',
                    value: effective.forceAppBarContentColorEnabled,
                    onChanged: (value) =>
                        save('forceAppBarContentColorEnabled', value),
                  ),
                  _ChromeChoice(
                    title: 'App bar content color',
                    help:
                        'Auto follows the theme, light is white, dark is black.',
                    value: effective.appBarContentColorMode,
                    options: const <(String, String)>[
                      ('auto', 'Auto'),
                      ('light', 'Light'),
                      ('dark', 'Dark'),
                    ],
                    onChanged: (value) => save('appBarContentColorMode', value),
                  ),
                  _ChromeColorRow(
                    title: 'Header history icon color',
                    help: 'History action in the header. Clear uses theme.',
                    value: effective.headerHistoryIconColor,
                    onChanged: (value) => save('headerHistoryIconColor', value),
                  ),
                  _ChromeColorRow(
                    title: 'Header picture-in-picture icon color',
                    help: 'Picture-in-picture action. Clear uses theme.',
                    value: effective.headerPipIconColor,
                    onChanged: (value) => save('headerPipIconColor', value),
                  ),
                  _ChromeSwitch(
                    title: 'Status bar transparent',
                    help: 'Default on. Off paints the status bar.',
                    value: effective.statusBarTransparent,
                    onChanged: (value) => save('statusBarTransparent', value),
                  ),
                  _ChromeSwitch(
                    title: 'Custom status bar color',
                    help: 'Paint the status bar with the color below.',
                    value: effective.customStatusBarColorEnabled,
                    onChanged: (value) =>
                        save('customStatusBarColorEnabled', value),
                  ),
                  _ChromeColorRow(
                    title: 'Status bar color',
                    help: 'Used when transparency is off and custom is on.',
                    value: effective.customStatusBarColor,
                    onChanged: (value) => save('customStatusBarColor', value),
                  ),
                  _ChromeSwitch(
                    title: 'Hide status bar',
                    help: 'Immersive sticky: swipe from the edge to reveal.',
                    value: effective.statusBarHidden,
                    onChanged: (value) => save('statusBarHidden', value),
                  ),
                  _ChromeSwitch(
                    title: 'Navigation bar transparent',
                    help: 'Default on. Off paints the system navigation bar.',
                    value: effective.navigationBarTransparent,
                    onChanged: (value) =>
                        save('navigationBarTransparent', value),
                  ),
                  _ChromeSwitch(
                    title: 'Custom navigation bar color',
                    help: 'Paint the navigation bar with the color below.',
                    value: effective.customNavigationBarColorEnabled,
                    onChanged: (value) =>
                        save('customNavigationBarColorEnabled', value),
                  ),
                  _ChromeColorRow(
                    title: 'Navigation bar color',
                    help: 'Used when transparency is off and custom is on.',
                    value: effective.customNavigationBarColor,
                    onChanged: (value) =>
                        save('customNavigationBarColor', value),
                  ),
                  _ChromeSwitch(
                    title: 'Custom drawer background',
                    help: 'Paint the navigation drawer background.',
                    value: effective.navDrawerBackgroundEnabled,
                    onChanged: (value) =>
                        save('navDrawerBackgroundEnabled', value),
                  ),
                  _ChromeColorRow(
                    title: 'Drawer background color',
                    help: 'Used when custom drawer background is on.',
                    value: effective.navDrawerBackgroundColor,
                    onChanged: (value) =>
                        save('navDrawerBackgroundColor', value),
                  ),
                  _ChromeSwitch(
                    title: 'Custom drawer accent',
                    help: 'Selected item and status accent in the drawer.',
                    value: effective.navDrawerAccentEnabled,
                    onChanged: (value) => save('navDrawerAccentEnabled', value),
                  ),
                  _ChromeColorRow(
                    title: 'Drawer accent color',
                    help: 'Used when custom drawer accent is on.',
                    value: effective.navDrawerAccentColor,
                    onChanged: (value) => save('navDrawerAccentColor', value),
                  ),
                  _ChromeSwitch(
                    title: 'Show message token speed',
                    help: 'Tokens per second in message token stats.',
                    value: effective.showMessageTokenSpeed,
                    onChanged: (value) => save('showMessageTokenSpeed', value),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class _ChromeSwitch extends StatelessWidget {
  const _ChromeSwitch({
    required this.title,
    required this.help,
    required this.value,
    required this.onChanged,
  });

  final String title;
  final String help;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return SwitchListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      visualDensity: VisualDensity.compact,
      title: Text(title),
      subtitle: Text(help),
      value: value,
      onChanged: onChanged,
    );
  }
}

class _ChromeChoice extends StatelessWidget {
  const _ChromeChoice({
    required this.title,
    required this.help,
    required this.value,
    required this.options,
    required this.onChanged,
  });

  final String title;
  final String help;
  final String value;
  final List<(String, String)> options;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(title),
          Text(
            help,
            style: TextStyle(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
              fontSize: 12,
            ),
          ),
          const SizedBox(height: 4),
          Wrap(
            spacing: 6,
            children: <Widget>[
              for (final (option, label) in options)
                ChoiceChip(
                  label: Text(label),
                  selected: option == value,
                  onSelected: (_) => onChanged(option),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Color editor: swatches, hex entry and clear. Null means inherit
/// or theme color, depending on the field.
class _ChromeColorRow extends StatefulWidget {
  const _ChromeColorRow({
    required this.title,
    required this.help,
    required this.value,
    required this.onChanged,
  });

  final String title;
  final String help;
  final int? value;
  final ValueChanged<int?> onChanged;

  @override
  State<_ChromeColorRow> createState() => _ChromeColorRowState();
}

class _ChromeColorRowState extends State<_ChromeColorRow> {
  late final TextEditingController _controller = TextEditingController(
    text: _hex(widget.value),
  );
  String? _error;

  static String _hex(int? value) => value == null
      ? ''
      : '#${(value & 0xFFFFFF).toRadixString(16).padLeft(6, '0').toUpperCase()}';

  @override
  void didUpdateWidget(covariant _ChromeColorRow oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.value != widget.value &&
        _controller.text == _hex(oldWidget.value)) {
      _controller.text = _hex(widget.value);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final raw = _controller.text.trim().replaceFirst('#', '');
    if (raw.isEmpty) {
      setState(() => _error = null);
      widget.onChanged(null);
      return;
    }
    final parsed = int.tryParse(raw, radix: 16);
    if (parsed == null || (raw.length != 6 && raw.length != 8)) {
      setState(() => _error = 'Enter RRGGBB or AARRGGBB hex.');
      return;
    }
    setState(() => _error = null);
    widget.onChanged(raw.length == 6 ? 0xFF000000 | parsed : parsed);
  }

  static const List<int> _swatches = <int>[
    0xFF000000,
    0xFFFFFFFF,
    0xFFFF0000,
    0xFF00C853,
    0xFF2962FF,
    0xFFFF6D00,
    0xFFAA00FF,
    0xFF455A64,
  ];

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                width: 28,
                height: 28,
                decoration: BoxDecoration(
                  color: widget.value == null
                      ? Colors.transparent
                      : Color(widget.value!),
                  border: Border.all(
                    color: Theme.of(context).colorScheme.outlineVariant,
                  ),
                  borderRadius: BorderRadius.circular(6),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: TextField(
                  controller: _controller,
                  decoration: InputDecoration(
                    labelText: widget.title,
                    helperText: widget.help,
                    helperMaxLines: 2,
                    errorText: _error,
                    suffixIcon: IconButton(
                      icon: const Icon(Icons.check),
                      tooltip: 'Save color',
                      onPressed: _submit,
                    ),
                  ),
                  onSubmitted: (_) => _submit(),
                ),
              ),
              TextButton(
                onPressed: widget.value == null
                    ? null
                    : () {
                        _controller.text = '';
                        widget.onChanged(null);
                      },
                child: const Text('Clear'),
              ),
            ],
          ),
          const SizedBox(height: 4),
          Wrap(
            spacing: 6,
            children: <Widget>[
              for (final swatch in _swatches)
                InkWell(
                  onTap: () => widget.onChanged(swatch),
                  child: Container(
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: Color(swatch),
                      border: Border.all(
                        color: Theme.of(context).colorScheme.outlineVariant,
                      ),
                      borderRadius: BorderRadius.circular(6),
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
