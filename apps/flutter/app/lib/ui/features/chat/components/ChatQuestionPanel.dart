// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:operit_ui/operit_ui.dart' show OperitFontWeight;

import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// Inline question card for one structured question from the model.
///
/// Options are tappable, the recommended option is marked, free text is
/// available when the model allowed it. When auto-continue is enabled in
/// settings the card says when the recommended option will be picked.
class ChatQuestionPanel extends StatefulWidget {
  const ChatQuestionPanel({
    super.key,
    required this.request,
    required this.onAnswer,
  });

  final core_proxy.RuntimeHostInteractionQuestionRequest request;

  /// Sends the answer for this request: chat id, request id, answer text.
  final Future<void> Function(String chatId, String requestId, String answer)
  onAnswer;

  @override
  State<ChatQuestionPanel> createState() => _ChatQuestionPanelState();
}

class _ChatQuestionPanelState extends State<ChatQuestionPanel> {
  final TextEditingController _freeTextController = TextEditingController();
  bool _submitting = false;
  String? _error;

  @override
  void didUpdateWidget(covariant ChatQuestionPanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.request.requestId != widget.request.requestId) {
      _submitting = false;
      _error = null;
      _freeTextController.clear();
    }
  }

  @override
  void dispose() {
    _freeTextController.dispose();
    super.dispose();
  }

  Future<void> _answer(String answer) async {
    final trimmed = answer.trim();
    if (_submitting || trimmed.isEmpty) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    final request = widget.request;
    try {
      await widget.onAnswer(request.chatId, request.requestId, trimmed);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _submitting = false;
        _error = 'Answer failed: $error';
      });
    }
  }

  String _autoContinueText(int autoContinueAtMillis) {
    final remaining = DateTime.fromMillisecondsSinceEpoch(
      autoContinueAtMillis,
    ).difference(DateTime.now());
    if (remaining.isNegative) {
      return 'Auto-continue is picking the recommended option now.';
    }
    final minutes = remaining.inMinutes;
    final when = minutes >= 1
        ? 'in about $minutes min'
        : 'in under a minute';
    return 'Auto-continue picks the recommended option $when '
        '(Steering and Queue settings).';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final request = widget.request;
    final recommendedIndex = request.recommendedIndex;
    return SafeArea(
      top: false,
      child: Material(
        key: const ValueKey<String>('chat.question.surface'),
        color: colorScheme.surfaceContainerHigh.withValues(alpha: 0.97),
        shape: RoundedRectangleBorder(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(14)),
          side: BorderSide(
            color: colorScheme.primary.withValues(alpha: 0.4),
            width: 0.8,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 420),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Row(
                  children: <Widget>[
                    Icon(
                      Icons.help_outline_rounded,
                      size: 16,
                      color: colorScheme.primary,
                    ),
                    const SizedBox(width: 6),
                    Text(
                      'Question',
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: colorScheme.primary,
                        fontWeight: OperitFontWeight.bold,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  request.question,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: colorScheme.onSurface,
                    height: 1.35,
                  ),
                ),
                if (request.autoContinueAtMillis != null) ...<Widget>[
                  const SizedBox(height: 6),
                  Text(
                    _autoContinueText(request.autoContinueAtMillis!),
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
                const SizedBox(height: 10),
                for (var i = 0; i < request.options.length; i++) ...<Widget>[
                  OutlinedButton(
                    key: ValueKey<String>('chat.question.option.$i'),
                    onPressed: _submitting
                        ? null
                        : () => _answer(request.options[i]),
                    style: OutlinedButton.styleFrom(
                      alignment: Alignment.centerLeft,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12,
                        vertical: 10,
                      ),
                      side: BorderSide(
                        color: i == recommendedIndex
                            ? colorScheme.primary
                            : colorScheme.outlineVariant,
                        width: i == recommendedIndex ? 1.4 : 0.8,
                      ),
                    ),
                    child: Row(
                      children: <Widget>[
                        Expanded(child: Text(request.options[i])),
                        if (i == recommendedIndex)
                          Text(
                            'Recommended',
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: colorScheme.primary,
                              fontWeight: OperitFontWeight.bold,
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 6),
                ],
                if (request.allowFreeText) ...<Widget>[
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: <Widget>[
                      Expanded(
                        child: TextField(
                          key: const ValueKey<String>(
                            'chat.question.free-text',
                          ),
                          controller: _freeTextController,
                          enabled: !_submitting,
                          minLines: 1,
                          maxLines: 3,
                          textInputAction: TextInputAction.send,
                          onSubmitted: _answer,
                          decoration: const InputDecoration(
                            hintText: 'Type your own answer',
                            isDense: true,
                            border: OutlineInputBorder(),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton(
                        key: const ValueKey<String>(
                          'chat.question.send-answer',
                        ),
                        onPressed: _submitting
                            ? null
                            : () => _answer(_freeTextController.text),
                        child: const Text('Answer'),
                      ),
                    ],
                  ),
                ],
                if (_error != null) ...<Widget>[
                  const SizedBox(height: 8),
                  Text(
                    _error!,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: colorScheme.error,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
