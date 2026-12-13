// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../../ui/features/chat/PendingChatDraftHandler.dart';
import '../logging/ClientLogger.dart';

/// Tasker integration, ported from Operit 1 integrations/tasker.
/// Inbound: a Tasker Locale action or a direct
/// app.operit3.tasker.PROMPT intent queues a prompt natively and
/// opens Operit; this service takes it and puts it in the chat box
/// as a draft, ready to review and send. Outbound: trigger a named
/// Tasker task with up to two parameters, the Operit 1
/// Tools.Tasker.triggerEvent shape.
class TaskerService {
  TaskerService({MethodChannel? channel})
    : _channel = channel ?? const MethodChannel('operit/tasker');

  static final TaskerService instance = TaskerService();

  final MethodChannel _channel;
  bool _initialized = false;

  /// Last prompt received from Tasker, for the settings card.
  final ValueNotifier<String?> lastPrompt = ValueNotifier<String?>(null);

  /// Starts listening and drains any prompt queued before startup.
  void initialize() {
    if (_initialized) return;
    _initialized = true;
    _channel.setMethodCallHandler((call) async {
      if (call.method == 'prompt' && call.arguments is String) {
        _deliver(call.arguments as String);
      }
      return null;
    });
    unawaited(_drainPending());
  }

  Future<void> _drainPending() async {
    try {
      final prompt = await _channel.invokeMethod<String>('takePendingPrompt');
      if (prompt != null && prompt.trim().isNotEmpty) {
        _deliver(prompt);
      }
    } catch (error, stackTrace) {
      // No native Tasker bridge on this platform, for example in
      // widget tests or on desktop. Inbound Tasker is Android only.
      ClientLogger.e(
        'Tasker pending prompt unavailable',
        tag: 'Tasker',
        error: error,
        stackTrace: stackTrace,
      );
    }
  }

  void _deliver(String prompt) {
    final trimmed = prompt.trim();
    if (trimmed.isEmpty) return;
    lastPrompt.value = trimmed;
    PendingChatDraftHandler.setPendingDraft(trimmed);
  }

  /// Runs a named Tasker task. Returns false when Tasker is not
  /// installed to receive it. Tasker needs Allow External Access
  /// enabled in its preferences.
  Future<bool> triggerTask({
    required String taskName,
    String? par1,
    String? par2,
  }) async {
    final result = await _channel.invokeMethod<bool>('triggerTask', {
      'taskName': taskName.trim(),
      'par1': par1,
      'par2': par2,
    });
    return result ?? false;
  }
}
