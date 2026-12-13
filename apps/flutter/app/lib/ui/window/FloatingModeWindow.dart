// ignore_for_file: file_names

import 'dart:async';

import 'package:floating_windows/floating_windows.dart';
import 'package:flutter/material.dart';

import '../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../../data/preferences/SystemSettingsStore.dart';

/// Content for the Operit 1 floating modes other than voice: chat
/// ball, window, result display, and screen OCR. The ball is sized by
/// the Floating ball size setting, snaps to the nearest screen edge
/// on release when snap is on, and saves its position when save
/// window state is on. Title and subtitle come from the home screen
/// widget fields, so the widget and ball stay in sync.
class FloatingModeWindow extends StatefulWidget {
  const FloatingModeWindow({
    super.key,
    required this.launch,
    this.clients = const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()),
  });

  final FloatingWindowLaunch launch;
  final GeneratedCoreProxyClients clients;

  @override
  State<FloatingModeWindow> createState() => _FloatingModeWindowState();
}

class _FloatingModeWindowState extends State<FloatingModeWindow> {
  final TextEditingController _prompt = TextEditingController();
  bool _expanded = false;
  bool _busy = false;
  String _status = '';
  String _result = '';

  Map<String, Object?> get _payload => widget.launch.payload;
  String get _mode => _payload['mode'] as String? ?? 'BALL';
  bool get _isBall => _mode == 'BALL' && !_expanded;
  double get _ballSize => ((_payload['ballSizeDp'] as num?)?.toDouble() ?? 56)
      .clamp(40, double.infinity);
  String get _title => _payload['widgetTitle'] as String? ?? 'Operit 3';
  String get _subtitle =>
      _payload['widgetSubtitle'] as String? ?? 'Floating chat and screen OCR';

  @override
  void initState() {
    super.initState();
    _expanded = _mode != 'BALL';
    if (_mode == 'RESULT_DISPLAY') unawaited(_loadResult());
    if (_mode == 'SCREEN_OCR') {
      _prompt.text = 'Read the text on my screen with OCR and show it.';
    }
  }

  @override
  void dispose() {
    _prompt.dispose();
    super.dispose();
  }

  Future<void> _loadResult() async {
    try {
      final chatId = await widget.clients.chatRuntimeHolderMain
          .currentChatIdFlow()
          .first;
      if (chatId == null) {
        setState(() => _result = 'No current chat yet.');
        return;
      }
      final messages = await widget.clients.chatRuntimeHolderMain
          .chatMessagesFlow(chatId: chatId)
          .first;
      String textOf(core_proxy.ChatMessage message) =>
          message.parts.map((part) => part.content).join().trim();
      final last = messages.reversed
          .where((message) => textOf(message).isNotEmpty)
          .firstOrNull;
      setState(
        () => _result = last == null
            ? 'No messages in this chat yet.'
            : textOf(last),
      );
    } catch (error) {
      setState(() => _result = 'Could not load the last result: $error');
    }
  }

  Future<void> _send(String raw) async {
    final text = raw.trim();
    if (text.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _status = 'Sending to chat...';
    });
    try {
      var chatId = await widget.clients.chatRuntimeHolderMain
          .currentChatIdFlow()
          .first;
      chatId ??= await widget.clients.chatRuntimeHolderMain.createNewChat(
        setAsCurrentChat: true,
        sourceChatId: null,
        parentChatId: null,
        workspaceId: null,
        input: null,
      );
      await widget.clients.chatRuntimeHolderMain.sendUserMessage(
        promptFunctionType: core_proxy.PromptFunctionType.chat,
        participantId: null,
        chatIdOverride: chatId,
        messageText: text,
        proxySenderNameOverride: null,
        chatProviderIdOverride: null,
        chatModelIdOverride: null,
        attachments: const <core_proxy.AttachmentInfo>[],
        replyToMessage: null,
        turnOptions: const core_proxy.ChatTurnOptions(
          persistTurn: true,
          notifyReply: null,
          hideUserMessage: false,
          disableWarning: false,
          continuation: null,
          chatInputSubmitRequestedHandled: true,
        ),
      );
      setState(() => _status = 'Sent. Open Operit 3 to see the reply.');
      if (_mode == 'RESULT_DISPLAY' || _mode == 'SCREEN_OCR') {
        await Future<void>.delayed(const Duration(seconds: 2));
        await _loadResult();
      }
    } catch (error) {
      setState(() => _status = 'Send failed: $error');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Snap to edge and save window state after a drag ends. The native
  /// host owns dragging, so bounds are read back once released.
  Future<void> _onDragEnd() async {
    await Future<void>.delayed(const Duration(milliseconds: 120));
    try {
      var bounds = await FloatingWindows.currentBounds(widget.launch);
      final screenWidth = (_payload['screenWidth'] as num?)?.toDouble();
      if (_payload['snapToEdge'] == true &&
          screenWidth != null &&
          bounds.x != null &&
          bounds.width != null) {
        final center = bounds.x! + bounds.width! / 2;
        final snappedX = center < screenWidth / 2
            ? 0.0
            : screenWidth - bounds.width!;
        await FloatingWindows.updateCurrent(
          widget.launch,
          FloatingWindowOptions(x: snappedX, y: bounds.y),
        );
        bounds = await FloatingWindows.currentBounds(widget.launch);
      }
      if (_payload['saveWindowState'] == true) {
        final settings = await SystemSettingsStore.instance.load();
        await SystemSettingsStore.instance.save(
          settings.copyWith(
            floating: settings.floating.copyWith(
              savedX: bounds.x,
              savedY: bounds.y,
              savedWidth: bounds.width ?? 0,
              savedHeight: bounds.height ?? 0,
            ),
          ),
        );
      }
    } catch (_) {
      // Bounds are best effort, the ball stays usable without them.
    }
  }

  Future<void> _setExpanded(bool expanded) async {
    setState(() => _expanded = expanded);
    try {
      await FloatingWindows.updateCurrent(
        widget.launch,
        expanded
            ? const FloatingWindowOptions(
                width: 320,
                height: 420,
                focusable: true,
              )
            : FloatingWindowOptions(
                width: _ballSize,
                height: _ballSize,
                focusable: false,
              ),
      );
    } catch (_) {
      // Content still toggles inside the current surface.
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (_isBall) {
      return Listener(
        onPointerUp: (_) => unawaited(_onDragEnd()),
        child: GestureDetector(
          onTap: () => unawaited(_setExpanded(true)),
          child: Center(
            child: Container(
              width: _ballSize,
              height: _ballSize,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: theme.colorScheme.primary,
                boxShadow: const <BoxShadow>[
                  BoxShadow(blurRadius: 8, color: Colors.black38),
                ],
              ),
              child: Icon(
                Icons.chat_bubble_outline,
                color: theme.colorScheme.onPrimary,
                size: _ballSize * 0.45,
              ),
            ),
          ),
        ),
      );
    }
    return Listener(
      onPointerUp: (_) => unawaited(_onDragEnd()),
      child: Material(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(16),
        elevation: 6,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(_title, style: theme.textTheme.titleMedium),
                        Text(_subtitle, style: theme.textTheme.bodySmall),
                      ],
                    ),
                  ),
                  if (_mode == 'BALL')
                    IconButton(
                      tooltip: 'Collapse to ball',
                      icon: const Icon(Icons.remove_circle_outline),
                      onPressed: () => unawaited(_setExpanded(false)),
                    ),
                  IconButton(
                    tooltip: 'Close floating window',
                    icon: const Icon(Icons.close),
                    onPressed: () => unawaited(
                      FloatingWindows.channel.invokeMethod<void>('close'),
                    ),
                  ),
                ],
              ),
              if (_mode == 'RESULT_DISPLAY' || _result.isNotEmpty)
                Expanded(
                  child: SingleChildScrollView(
                    child: SelectableText(
                      _result.isEmpty ? 'Loading last result...' : _result,
                    ),
                  ),
                )
              else
                const Spacer(),
              TextField(
                controller: _prompt,
                maxLines: 3,
                decoration: InputDecoration(
                  labelText: _mode == 'SCREEN_OCR'
                      ? 'Screen OCR request'
                      : 'Message',
                  border: const OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 8),
              FilledButton.icon(
                onPressed: _busy ? null : () => unawaited(_send(_prompt.text)),
                icon: Icon(
                  _mode == 'SCREEN_OCR'
                      ? Icons.document_scanner_outlined
                      : Icons.send,
                ),
                label: Text(
                  _mode == 'SCREEN_OCR' ? 'Run screen OCR' : 'Send to chat',
                ),
              ),
              if (_status.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(_status, style: theme.textTheme.bodySmall),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
