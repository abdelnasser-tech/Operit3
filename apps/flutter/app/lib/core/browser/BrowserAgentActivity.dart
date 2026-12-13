// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/foundation.dart';

/// Lifecycle of one agent browser tool call, as shown in the browser
/// status bar. This mirrors Operit 1 and AndroidHarness, where the
/// browser chrome shows the current agent action, for example
/// "Completed, Wait for page", with a Stop agent control while it runs.
enum BrowserAgentActionState { idle, running, completed, failed, stopped }

/// Human readable label for one browser tool name. Tool names arrive as
/// `browser_wait_for` from the runtime host and as `browser:wait_for`
/// from chat tool calls, so both spellings map to the same label.
String browserAgentActionLabel(String toolName) {
  final normalized = toolName
      .trim()
      .toLowerCase()
      .replaceFirst('browser:', '')
      .replaceFirst('browser_', '');
  return switch (normalized) {
    'navigate' || 'goto' => 'Open page',
    'navigate_back' || 'back' => 'Go back',
    'wait_for' => 'Wait for page',
    'snapshot' => 'Read page snapshot',
    'click' => 'Click element',
    'type' => 'Type text',
    'evaluate' => 'Evaluate page script',
    'run_code' => 'Run browser code',
    'console_messages' => 'Read console messages',
    'network_requests' => 'Read network requests',
    'take_screenshot' => 'Take screenshot',
    'tabs' => 'Manage tabs',
    'close' => 'Close tab',
    'close_all' => 'Close all tabs',
    'hover' => 'Hover element',
    'drag' => 'Drag element',
    'fill_form' => 'Fill form',
    'select_option' => 'Select option',
    'press_key' => 'Press key',
    'dialog' ||
    'dialog_get' ||
    'dialog_accept' ||
    'dialog_dismiss' => 'Handle dialog',
    'upload' || 'file_upload' => 'Upload files',
    'resize' => 'Resize browser',
    _ =>
      normalized.isEmpty
          ? 'Browser action'
          : normalized
                .split('_')
                .where((part) => part.isNotEmpty)
                .map((part) => '${part[0].toUpperCase()}${part.substring(1)}')
                .join(' '),
  };
}

/// Tracks the current agent browser action so every browser surface,
/// standalone, chat workspace, and web visit, can show the same status
/// bar and Stop agent control. Stop completes the pending tool call
/// with a stopped error right away. The underlying page operation may
/// still finish in the background, but the agent is unblocked and its
/// result is discarded.
class BrowserAgentActivity extends ChangeNotifier {
  BrowserAgentActivity._();

  static final BrowserAgentActivity instance = BrowserAgentActivity._();

  BrowserAgentActionState _state = BrowserAgentActionState.idle;
  String _label = '';
  String _detail = '';
  String? _requestId;
  Completer<void>? _stopCompleter;
  DateTime? _startedAt;

  BrowserAgentActionState get state => _state;
  String get label => _label;
  String get detail => _detail;
  DateTime? get startedAt => _startedAt;
  bool get isRunning => _state == BrowserAgentActionState.running;
  bool get isVisible => _state != BrowserAgentActionState.idle;

  /// Status line in the Operit 1 and Harness wording.
  String get statusText {
    return switch (_state) {
      BrowserAgentActionState.idle => '',
      BrowserAgentActionState.running => 'Running, $_label',
      BrowserAgentActionState.completed => 'Completed, $_label',
      BrowserAgentActionState.failed => 'Failed, $_label',
      BrowserAgentActionState.stopped => 'Stopped, $_label',
    };
  }

  /// Starts tracking one tool call and returns a future that completes
  /// when the user presses Stop agent for this call.
  Future<void> begin({
    required String requestId,
    required String toolName,
    String detail = '',
  }) {
    _state = BrowserAgentActionState.running;
    _label = browserAgentActionLabel(toolName);
    _detail = detail.trim();
    _requestId = requestId;
    _startedAt = DateTime.now();
    _stopCompleter = Completer<void>();
    notifyListeners();
    return _stopCompleter!.future;
  }

  /// Publishes a page dialog waiting on the user or the agent, so the
  /// status bar in chat and browser chrome names it exactly. A tool
  /// call already running keeps its request id and Stop control; only
  /// the label and detail change until the dialog resolves.
  void noteDialogOpened({required String type, required String message}) {
    final detail = message.trim().isEmpty ? type : '$type: ${message.trim()}';
    if (_state != BrowserAgentActionState.running) {
      _state = BrowserAgentActionState.running;
      _requestId = 'js-dialog';
      _stopCompleter = null;
      _startedAt = DateTime.now();
    }
    _label = 'Handle dialog';
    _detail = detail.length > 120 ? '${detail.substring(0, 120)}...' : detail;
    notifyListeners();
  }

  /// Marks a dialog published by [noteDialogOpened] resolved. A tool
  /// call that owned the bar keeps running under its own completion.
  void noteDialogResolved({required bool accepted}) {
    if (_label != 'Handle dialog') {
      return;
    }
    _detail = accepted ? 'Dialog accepted' : 'Dialog dismissed';
    if (_requestId == 'js-dialog') {
      _state = BrowserAgentActionState.completed;
      _stopCompleter = null;
    }
    notifyListeners();
  }

  void complete(String requestId) =>
      _finish(requestId, BrowserAgentActionState.completed);

  void fail(String requestId) =>
      _finish(requestId, BrowserAgentActionState.failed);

  void _finish(String requestId, BrowserAgentActionState state) {
    if (_requestId != requestId || _state != BrowserAgentActionState.running) {
      return;
    }
    _state = state;
    _stopCompleter = null;
    notifyListeners();
  }

  /// Stop agent. Unblocks the pending tool call with a stopped error.
  void requestStop() {
    if (!isRunning) {
      return;
    }
    _state = BrowserAgentActionState.stopped;
    final completer = _stopCompleter;
    _stopCompleter = null;
    notifyListeners();
    if (completer != null && !completer.isCompleted) {
      completer.complete();
    }
  }

  /// Hides a finished status bar. A running action cannot be dismissed,
  /// only stopped, so the user never loses the Stop agent control.
  void dismiss() {
    if (isRunning) {
      return;
    }
    _state = BrowserAgentActionState.idle;
    _label = '';
    _detail = '';
    _requestId = null;
    _startedAt = null;
    notifyListeners();
  }

  @visibleForTesting
  void resetForTesting() {
    _state = BrowserAgentActionState.idle;
    _label = '';
    _detail = '';
    _requestId = null;
    _stopCompleter = null;
    _startedAt = null;
    notifyListeners();
  }
}
