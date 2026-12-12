// ignore_for_file: file_names

import 'dart:async';

import 'package:floating_windows/floating_windows.dart';
import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../tts/TtsPlaybackController.dart';
import 'ChatVoiceInputSession.dart';
import 'CoreChatVoiceInput.dart';
import 'WakeWordSettings.dart';

/// Fullscreen voice floating window, ported from Operit 1 floating voice.
///
/// Opens listening, speaks the wake greeting first when wake launched,
/// sends the transcript to the current chat (or a new chat on wake when
/// that setting is on), speaks the reply, then listens again. It closes
/// after the inactivity timeout while idle. Keyword attachments append
/// matched context: time directly, screen, notifications, and location as
/// an explicit request for the assistant tools, because Operit 3 captures
/// those through tools rather than Operit 1 direct capture.
class VoiceFloatingWindow extends StatefulWidget {
  const VoiceFloatingWindow({
    super.key,
    required this.wakeLaunched,
    this.clients = const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()),
    this.channel = const WakeWordChannel(),
    this.onClose,
  });

  final bool wakeLaunched;
  final GeneratedCoreProxyClients clients;
  final WakeWordChannel channel;

  /// Test seam. Null closes the native floating surface.
  final VoidCallback? onClose;

  @override
  State<VoiceFloatingWindow> createState() => _VoiceFloatingWindowState();
}

class _VoiceFloatingWindowState extends State<VoiceFloatingWindow> {
  late final ChatVoiceInputSession _session = ChatVoiceInputSession(
    core: CoreChatVoiceInput(widget.clients.servicesSttRecognitionService),
    selectedConfigId: () =>
        widget.clients.preferencesSttConfigManager.getSelectedSttConfigId(),
    commit: _commit,
  );
  final TextEditingController _editController = TextEditingController();

  WakeWordSettings _settings = const WakeWordSettings();
  String _status = 'Hold the microphone to speak';
  String _reply = '';
  bool _muted = false;
  bool _busy = false;
  bool _closed = false;
  Timer? _inactivityTimer;
  StreamSubscription<List<core_proxy.ChatMessage>>? _messagesSubscription;
  int _lastSpokenTimestamp = 0;
  bool _awaitingReply = false;

  @override
  void initState() {
    super.initState();
    _session.addListener(_onSessionChanged);
    unawaited(_start());
  }

  @override
  void dispose() {
    _inactivityTimer?.cancel();
    unawaited(_messagesSubscription?.cancel());
    _session.removeListener(_onSessionChanged);
    _session.dispose();
    _editController.dispose();
    super.dispose();
  }

  Future<void> _start() async {
    try {
      _settings = await widget.channel.getSettings();
    } catch (_) {
      // Defaults keep the window usable if the native bridge is absent.
    }
    if (!mounted) return;
    if (widget.wakeLaunched && _settings.wakeCreateNewChatOnWakeEnabled) {
      try {
        await widget.clients.chatRuntimeHolderMain.createNewChat(
          setAsCurrentChat: true,
          sourceChatId: null,
          parentChatId: null,
          workspaceId: null,
          input: null,
        );
      } catch (error) {
        _setStatus('Could not create a new chat: $error');
      }
    }
    await _watchCurrentChat();
    if (widget.wakeLaunched && _settings.wakeGreetingEnabled) {
      await _speak(_settings.wakeGreetingText);
    }
    if (!mounted || _closed) return;
    await _listen();
  }

  Future<void> _watchCurrentChat() async {
    final chatId = await widget.clients.chatRuntimeHolderMain
        .currentChatIdFlow()
        .first;
    if (chatId == null || !mounted) return;
    await _messagesSubscription?.cancel();
    _messagesSubscription = widget.clients.chatRuntimeHolderMain
        .chatMessagesFlow(chatId: chatId)
        .listen(_onMessages);
  }

  void _onMessages(List<core_proxy.ChatMessage> messages) {
    if (!_awaitingReply || messages.isEmpty) return;
    final last = messages.last;
    if (last.sender == 'user' || last.timestamp <= _lastSpokenTimestamp) {
      return;
    }
    final text = last.parts
        .where((part) => part.kind == core_proxy.MessagePartKind.markdown)
        .map((part) => part.content)
        .join('\n')
        .trim();
    if (text.isEmpty) return;
    _lastSpokenTimestamp = last.timestamp;
    _awaitingReply = false;
    if (!mounted) return;
    setState(() {
      _reply = text;
      _busy = false;
      _status = 'Hold the microphone to speak';
    });
    _armInactivityTimer();
    unawaited(
      _speak(text).then((_) {
        if (mounted && !_closed) unawaited(_listen());
      }),
    );
  }

  void _onSessionChanged() {
    if (!mounted) return;
    final phase = _session.phase;
    setState(() {
      _status = switch (phase) {
        ChatVoiceInputPhase.listening => 'Listening…',
        ChatVoiceInputPhase.thinking => 'Thinking…',
        ChatVoiceInputPhase.typing => 'Listening…',
        ChatVoiceInputPhase.empty =>
          'Nothing heard. Tap the microphone to try again.',
        ChatVoiceInputPhase.error =>
          _session.problem?.isMissingConfiguration == true
              ? 'Select a speech recognition provider in Settings first.'
              : 'Speech recognition failed: ${_session.problem?.error}',
        ChatVoiceInputPhase.idle => _status,
      };
    });
    if (phase == ChatVoiceInputPhase.idle ||
        phase == ChatVoiceInputPhase.empty ||
        phase == ChatVoiceInputPhase.error) {
      _armInactivityTimer();
    } else {
      _inactivityTimer?.cancel();
    }
  }

  void _armInactivityTimer() {
    _inactivityTimer?.cancel();
    if (_busy || _closed) return;
    _inactivityTimer = Timer(
      Duration(seconds: _settings.voiceCallInactivityTimeoutSeconds),
      () {
        if (!_busy && _session.phase == ChatVoiceInputPhase.idle && !_closed) {
          unawaited(_close());
        }
      },
    );
  }

  Future<void> _listen() async {
    if (_closed || _busy) return;
    _inactivityTimer?.cancel();
    await _session.start();
  }

  Future<void> _toggleListening() async {
    _armInactivityTimer();
    if (_session.phase == ChatVoiceInputPhase.listening) {
      await _session.stop();
    } else {
      await _listen();
    }
  }

  String _withKeywordAttachments(String text) {
    if (!_settings.voiceAutoAttachEnabled) return text;
    final notes = <String>[];
    for (final item in _settings.voiceAutoAttachItems) {
      if (!item.matches(text)) continue;
      switch (item.type) {
        case VoiceAutoAttachType.time:
          notes.add('Current time: ${DateTime.now().toLocal()}');
        case VoiceAutoAttachType.screenOcr:
          notes.add(
            'Voice keyword attachment: capture the screen and use OCR before answering.',
          );
        case VoiceAutoAttachType.notifications:
          notes.add(
            'Voice keyword attachment: read current notifications before answering.',
          );
        case VoiceAutoAttachType.location:
          notes.add(
            'Voice keyword attachment: read the current location before answering.',
          );
      }
    }
    if (notes.isEmpty) return text;
    return '$text\n\n[${notes.join(' ')}]';
  }

  void _commit(String transcript) {
    _editController.text = transcript;
    unawaited(_send(transcript));
  }

  Future<void> _send(String rawText) async {
    final text = rawText.trim();
    if (text.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _awaitingReply = true;
      _status = 'Thinking…';
      _reply = '';
    });
    _inactivityTimer?.cancel();
    try {
      await widget.clients.chatRuntimeHolderMain.sendUserMessage(
        promptFunctionType: core_proxy.PromptFunctionType.chat,
        participantId: null,
        chatIdOverride: null,
        messageText: _withKeywordAttachments(text),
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
      await _watchCurrentChat();
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _awaitingReply = false;
        _status = 'Send failed: $error';
      });
      _armInactivityTimer();
    }
  }

  Future<void> _speak(String text) async {
    if (_muted || text.trim().isEmpty) return;
    try {
      final configId = await widget.clients.preferencesTtsConfigManager
          .getCurrentTtsConfigId();
      if (configId.trim().isEmpty) return;
      await TtsPlaybackController.instance.speakWithConfig(
        bridge: widget.clients.bridge,
        ttsConfigId: configId,
        text: text,
        title: 'Voice floating window',
        interrupt: true,
      );
    } catch (_) {
      // Speech output is optional. The reply text stays on screen.
    }
  }

  void _setStatus(String status) {
    if (!mounted) return;
    setState(() => _status = status);
  }

  Future<void> _close() async {
    if (_closed) return;
    _closed = true;
    _inactivityTimer?.cancel();
    await TtsPlaybackController.instance.stop();
    final onClose = widget.onClose;
    if (onClose != null) {
      onClose();
      return;
    }
    try {
      await FloatingWindows.channel.invokeMethod<void>('close');
    } catch (_) {
      // The surface may already be gone.
    }
  }

  String get _transcript => _session.tokens
      .map((token) => '${token.spaced ? ' ' : ''}${token.text}')
      .join()
      .trim();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final listening = _session.phase == ChatVoiceInputPhase.listening;
    return Material(
      color: Colors.black54,
      child: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Card(
              margin: const EdgeInsets.all(16),
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Row(
                      children: <Widget>[
                        const Icon(Icons.record_voice_over_outlined),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Voice Call',
                            style: theme.textTheme.titleLarge,
                          ),
                        ),
                        IconButton(
                          tooltip: _muted ? 'Unmute speech' : 'Mute speech',
                          onPressed: () => setState(() => _muted = !_muted),
                          icon: Icon(
                            _muted ? Icons.volume_off : Icons.volume_up,
                          ),
                        ),
                        IconButton(
                          tooltip: 'Close',
                          onPressed: _close,
                          icon: const Icon(Icons.close),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Text(
                      _reply.isNotEmpty
                          ? _reply
                          : _transcript.isNotEmpty
                          ? _transcript
                          : _status,
                      style: theme.textTheme.bodyLarge,
                      textAlign: TextAlign.center,
                    ),
                    if (_reply.isNotEmpty || _transcript.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(
                          _status,
                          style: theme.textTheme.bodySmall,
                          textAlign: TextAlign.center,
                        ),
                      ),
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: _busy ? null : _toggleListening,
                      style: FilledButton.styleFrom(
                        shape: const CircleBorder(),
                        padding: const EdgeInsets.all(22),
                      ),
                      child: Icon(listening ? Icons.stop : Icons.mic, size: 34),
                    ),
                    const SizedBox(height: 16),
                    Row(
                      children: <Widget>[
                        Expanded(
                          child: TextField(
                            controller: _editController,
                            decoration: const InputDecoration(
                              hintText: 'Type instead',
                              border: OutlineInputBorder(),
                            ),
                            onSubmitted: _send,
                          ),
                        ),
                        const SizedBox(width: 8),
                        FilledButton.tonal(
                          onPressed: _busy
                              ? null
                              : () => _send(_editController.text),
                          child: const Text('Send'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
