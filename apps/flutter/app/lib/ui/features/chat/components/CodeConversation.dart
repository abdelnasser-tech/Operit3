// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/ToolArguments.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import '../viewmodel/ChatViewModel.dart';

/// One user-defined slash command: a name, a description shown in the
/// slash menu, and a prompt template. Templates may use $ARGUMENTS or
/// {{args}} for everything typed after the command, and $1, $2, and so
/// on for individual whitespace-separated arguments.
class CustomSlashCommand {
  const CustomSlashCommand({
    required this.name,
    this.description = '',
    required this.template,
  });

  final String name;
  final String description;
  final String template;

  /// Normalizes a typed command name: lowercase, no leading slash, only
  /// letters, digits, dashes, and underscores. Returns null when the
  /// name cannot be a slash command.
  static String? normalizeName(String raw) {
    final name = raw.trim().toLowerCase().replaceFirst(RegExp(r'^/+'), '');
    if (name.isEmpty || !RegExp(r'^[a-z0-9][a-z0-9_-]*$').hasMatch(name)) {
      return null;
    }
    return name;
  }

  factory CustomSlashCommand.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    return CustomSlashCommand(
      name: normalizeName('${json['name'] ?? ''}') ?? '',
      description: '${json['description'] ?? ''}',
      template: '${json['template'] ?? ''}',
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'name': name,
    'description': description,
    'template': template,
  };

  bool get isValid => name.isNotEmpty && template.trim().isNotEmpty;

  /// Expands the template with the arguments typed after the command.
  /// A template with no placeholder gets the arguments appended, so
  /// nothing the user typed is silently dropped.
  String expand(List<String> args) {
    final joined = args.join(' ');
    var result = template
        .replaceAll(r'$ARGUMENTS', joined)
        .replaceAll('{{args}}', joined);
    var usedPlaceholder = result != template;
    result = result.replaceAllMapped(RegExp(r'\$(\d+)'), (match) {
      usedPlaceholder = true;
      final index = int.parse(match.group(1)!) - 1;
      return index >= 0 && index < args.length ? args[index] : '';
    });
    if (!usedPlaceholder && joined.isNotEmpty) {
      result = '${result.trimRight()}\n\n$joined';
    }
    return result.trim();
  }
}

/// Code conversation settings: live code preview, agent to-do list, and
/// custom slash commands. Stored in extra_settings code_conversation_v1.
/// Both display toggles default on, matching Harness. Hiding either
/// surface never changes agent behavior, it only hides the display.
class CodeConversationSettings {
  const CodeConversationSettings({
    this.showLiveCode = true,
    this.showTodoList = true,
    this.customSlashCommands = const <CustomSlashCommand>[],
  });

  static const String fileName = 'extra_settings.preferences.json';
  static const String key = 'code_conversation_v1';

  /// Preview files, line changes, and estimated tokens while the agent
  /// generates code. Default on.
  final bool showLiveCode;

  /// Show the agent task list above the message box. Default on. When
  /// off, the list stays hidden and the agent keeps working the same.
  final bool showTodoList;

  /// User-defined slash commands, in the order added. No cap.
  final List<CustomSlashCommand> customSlashCommands;

  factory CodeConversationSettings.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    final rawCommands = json['customSlashCommands'];
    final commands = <CustomSlashCommand>[];
    final seen = <String>{};
    if (rawCommands is List) {
      for (final entry in rawCommands) {
        final command = CustomSlashCommand.fromJson(entry);
        if (command.isValid && seen.add(command.name)) {
          commands.add(command);
        }
      }
    }
    return CodeConversationSettings(
      showLiveCode: json['showLiveCode'] as bool? ?? true,
      showTodoList: json['showTodoList'] as bool? ?? true,
      customSlashCommands: commands,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'showLiveCode': showLiveCode,
    'showTodoList': showTodoList,
    'customSlashCommands': customSlashCommands
        .map((command) => command.toJson())
        .toList(growable: false),
  };

  CodeConversationSettings copyWith({
    bool? showLiveCode,
    bool? showTodoList,
    List<CustomSlashCommand>? customSlashCommands,
  }) {
    return CodeConversationSettings(
      showLiveCode: showLiveCode ?? this.showLiveCode,
      showTodoList: showTodoList ?? this.showTodoList,
      customSlashCommands: customSlashCommands ?? this.customSlashCommands,
    );
  }

  static Future<CodeConversationSettings> load([
    GeneratedCoreProxyClients? clients,
  ]) async {
    try {
      final stored =
          await (clients ??
                  const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()))
              .preferencesPreferenceStorageManager
              .getPreference(fileName: fileName, key: key);
      return CodeConversationSettings.fromJson(stored);
    } catch (_) {
      return const CodeConversationSettings();
    }
  }

  Future<void> save([GeneratedCoreProxyClients? clients]) async {
    await (clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()))
        .preferencesPreferenceStorageManager
        .setPreference(fileName: fileName, key: key, value: toJson());
  }
}

/// State of one agent to-do item.
enum AgentTodoState { pending, inProgress, done }

/// One item in the agent to-do list shown above the composer.
class AgentTodoItem {
  const AgentTodoItem({required this.text, required this.state});

  final String text;
  final AgentTodoState state;

  static AgentTodoState parseState(Object? value) =>
      switch ('$value'.trim().toLowerCase().replaceAll('-', '_')) {
        'done' || 'completed' || 'complete' => AgentTodoState.done,
        'in_progress' || 'inprogress' || 'active' || 'doing' =>
          AgentTodoState.inProgress,
        _ => AgentTodoState.pending,
      };

  /// Parses the update_todo_list tool payload: a JSON object with an
  /// items array, a bare JSON array, or one item per line with an
  /// optional [x], [~], or [ ] marker. Returns null when nothing
  /// usable is present, so a malformed payload never clears the list.
  static List<AgentTodoItem>? parsePayload(String raw) {
    final text = raw.trim();
    if (text.isEmpty) return null;
    Object? decoded;
    try {
      decoded = jsonDecode(text);
    } catch (_) {
      decoded = null;
    }
    final List<Object?>? entries = switch (decoded) {
      final List<Object?> list => list,
      final Map<Object?, Object?> map when map['items'] is List =>
        (map['items'] as List).cast<Object?>(),
      _ => null,
    };
    if (entries != null) {
      final items = <AgentTodoItem>[];
      for (final entry in entries) {
        if (entry is Map) {
          final label = '${entry['text'] ?? entry['title'] ?? ''}'.trim();
          if (label.isEmpty) continue;
          items.add(
            AgentTodoItem(
              text: label,
              state: parseState(entry['state'] ?? entry['status']),
            ),
          );
        } else {
          final label = '$entry'.trim();
          if (label.isNotEmpty) {
            items.add(
              AgentTodoItem(text: label, state: AgentTodoState.pending),
            );
          }
        }
      }
      return items;
    }
    final items = <AgentTodoItem>[];
    for (final line in text.split('\n')) {
      var label = line.trim().replaceFirst(RegExp(r'^[-*]\s+'), '');
      var state = AgentTodoState.pending;
      final marker = RegExp(r'^\[(.)\]\s*').firstMatch(label);
      if (marker != null) {
        state = switch (marker.group(1)!.toLowerCase()) {
          'x' => AgentTodoState.done,
          '~' || '>' => AgentTodoState.inProgress,
          _ => AgentTodoState.pending,
        };
        label = label.substring(marker.end).trim();
      }
      if (label.isNotEmpty) {
        items.add(AgentTodoItem(text: label, state: state));
      }
    }
    return items.isEmpty ? null : items;
  }
}

/// The latest agent to-do list in a transcript, from the most recent
/// update_todo_list tool call or result. Empty when the agent has not
/// published a list in this chat.
List<AgentTodoItem> latestAgentTodoList(List<ChatUiMessage> messages) {
  for (final message in messages.reversed) {
    final parts = message.parts.toList(growable: false)
      ..sort((left, right) => right.sequence.compareTo(left.sequence));
    for (final part in parts) {
      if (part.toolName != 'update_todo_list') continue;
      if (part.kind == core_proxy.MessagePartKind.toolResult) {
        final items = AgentTodoItem.parsePayload(part.content);
        if (items != null) return items;
      }
      if (part.kind == core_proxy.MessagePartKind.toolCall) {
        final itemsArg = part.arguments?.values['items'];
        if (itemsArg != null) {
          final items = AgentTodoItem.parsePayload(itemsArg.toDisplayText());
          if (items != null) return items;
        }
      }
    }
  }
  return const <AgentTodoItem>[];
}

/// One file the agent is generating or editing right now.
class LiveCodeFile {
  const LiveCodeFile({
    required this.path,
    required this.addedLines,
    required this.removedLines,
    required this.estimatedTokens,
    required this.previewLines,
    required this.streaming,
  });

  final String path;
  final int addedLines;
  final int removedLines;
  final int estimatedTokens;

  /// Last lines of the new content, for the preview body.
  final List<String> previewLines;

  /// True while the tool call is still streaming in.
  final bool streaming;

  String get fileName {
    final normalized = path.replaceAll('\\', '/');
    final slash = normalized.lastIndexOf('/');
    return slash == -1 ? normalized : normalized.substring(slash + 1);
  }
}

/// Estimates tokens the same way the tool display does: CJK characters
/// at 1.5 tokens, everything else at 0.25. An estimate, labeled as one.
int estimateCodeTokens(String text) {
  var cjk = 0;
  var other = 0;
  for (final codePoint in text.runes) {
    if (codePoint >= 0x4E00 && codePoint <= 0x9FFF) {
      cjk++;
    } else {
      other++;
    }
  }
  return (cjk * 1.5 + other * 0.25).round();
}

const Set<String> _liveCodeToolNames = <String>{
  'write_file',
  'create_file',
  'apply_file',
  'edit_file',
  'delete_file',
  'move_file',
  'copy_file',
};

const List<String> _newContentParams = <String>[
  'new',
  'content',
  'text',
  'replacement',
  'new_content',
  'newContent',
];

const List<String> _oldContentParams = <String>[
  'old',
  'old_content',
  'oldContent',
  'original',
];

int _lineCount(String text) =>
    text.isEmpty ? 0 : '\n'.allMatches(text.trimRight()).length + 1;

/// Files being generated or edited in the latest assistant message.
/// Derived from structured tool call parts, so it updates as streaming
/// arguments arrive. Empty when the agent is not touching files.
List<LiveCodeFile> liveCodeFiles(List<ChatUiMessage> messages) {
  for (final message in messages.reversed) {
    if (message.sender != 'ai') continue;
    final files = <LiveCodeFile>[];
    final parts = message.parts.toList(growable: false)
      ..sort((left, right) => left.sequence.compareTo(right.sequence));
    for (final part in parts) {
      if (part.kind != core_proxy.MessagePartKind.toolCall) continue;
      final toolName = part.toolName ?? '';
      if (!_liveCodeToolNames.contains(toolName)) continue;
      final values = part.arguments?.values;
      String param(List<String> names) {
        for (final name in names) {
          final value = values?[name];
          if (value != null) return value.toDisplayText();
        }
        return '';
      }

      final path = param(const <String>['path', 'file_path', 'target']);
      if (path.trim().isEmpty) continue;
      final newContent = param(_newContentParams);
      final oldContent = param(_oldContentParams);
      final lines = newContent.isEmpty
          ? const <String>[]
          : newContent.trimRight().split('\n');
      files.add(
        LiveCodeFile(
          path: path.trim(),
          addedLines: _lineCount(newContent),
          removedLines: _lineCount(oldContent),
          estimatedTokens: estimateCodeTokens(newContent),
          previewLines: lines.length <= 6
              ? lines
              : lines.sublist(lines.length - 6),
          streaming: part.incomplete,
        ),
      );
    }
    return files;
  }
  return const <LiveCodeFile>[];
}

/// Live code preview and agent to-do list above the composer. Loads its
/// own settings, renders nothing when both surfaces are off or empty,
/// and never affects agent behavior.
class CodeConversationStrip extends StatefulWidget {
  const CodeConversationStrip({
    super.key,
    required this.messages,
    required this.working,
  });

  final List<ChatUiMessage> messages;
  final bool working;

  @override
  State<CodeConversationStrip> createState() => _CodeConversationStripState();
}

class _CodeConversationStripState extends State<CodeConversationStrip> {
  CodeConversationSettings _settings = const CodeConversationSettings();
  bool _todoExpanded = true;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    final settings = await CodeConversationSettings.load();
    if (mounted) setState(() => _settings = settings);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final compactLandscape =
        MediaQuery.sizeOf(context).height < 500 &&
        MediaQuery.sizeOf(context).width >= 600;
    final todos = _settings.showTodoList
        ? latestAgentTodoList(widget.messages)
        : const <AgentTodoItem>[];
    final files = _settings.showLiveCode && widget.working
        ? liveCodeFiles(widget.messages)
        : const <LiveCodeFile>[];
    if (todos.isEmpty && files.isEmpty) {
      return const SizedBox.shrink();
    }
    final doneCount = todos
        .where((item) => item.state == AgentTodoState.done)
        .length;
    return SafeArea(
      top: false,
      bottom: false,
      child: Container(
        margin: const EdgeInsets.fromLTRB(8, 4, 8, 4),
        padding: EdgeInsets.symmetric(
          horizontal: 12,
          vertical: compactLandscape ? 6 : 8,
        ),
        decoration: BoxDecoration(
          color: theme.colorScheme.surfaceContainerLowest.withValues(
            alpha: 0.9,
          ),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: theme.colorScheme.outlineVariant.withValues(alpha: 0.35),
          ),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            if (todos.isNotEmpty) ...<Widget>[
              InkWell(
                onTap: () => setState(() => _todoExpanded = !_todoExpanded),
                child: Row(
                  children: <Widget>[
                    Icon(
                      Icons.checklist_outlined,
                      size: 16,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        'To-do $doneCount of ${todos.length} done',
                        style: theme.textTheme.labelMedium,
                        maxLines: 2,
                      ),
                    ),
                    Icon(
                      _todoExpanded
                          ? Icons.expand_less
                          : Icons.expand_more,
                      size: 18,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ],
                ),
              ),
              if (_todoExpanded)
                ConstrainedBox(
                  constraints: BoxConstraints(
                    maxHeight: compactLandscape ? 72 : 132,
                  ),
                  child: SingleChildScrollView(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        for (final item in todos)
                          Padding(
                            padding: const EdgeInsets.only(top: 3),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: <Widget>[
                                Icon(
                                  switch (item.state) {
                                    AgentTodoState.done =>
                                      Icons.check_circle_outline,
                                    AgentTodoState.inProgress =>
                                      Icons.pending_outlined,
                                    AgentTodoState.pending =>
                                      Icons.radio_button_unchecked,
                                  },
                                  size: 15,
                                  color:
                                      item.state == AgentTodoState.inProgress
                                      ? theme.colorScheme.primary
                                      : theme.colorScheme.onSurfaceVariant,
                                ),
                                const SizedBox(width: 6),
                                Expanded(
                                  child: Text(
                                    item.text,
                                    style: theme.textTheme.bodySmall?.copyWith(
                                      decoration:
                                          item.state == AgentTodoState.done
                                          ? TextDecoration.lineThrough
                                          : null,
                                      color:
                                          item.state == AgentTodoState.done
                                          ? theme.colorScheme.onSurfaceVariant
                                          : null,
                                    ),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
            ],
            if (files.isNotEmpty) ...<Widget>[
              if (todos.isNotEmpty) const Divider(height: 14),
              for (final file in files) ...<Widget>[
                Row(
                  children: <Widget>[
                    Icon(
                      Icons.code_outlined,
                      size: 16,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        file.fileName,
                        style: theme.textTheme.labelMedium,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    Text(
                      '+${file.addedLines} -${file.removedLines} lines, '
                      'about ${file.estimatedTokens} tokens'
                      '${file.streaming ? ', generating' : ''}',
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ],
                ),
                if (!compactLandscape && file.previewLines.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      file.previewLines.join('\n'),
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontFamily: 'monospace',
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                      maxLines: 6,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}
