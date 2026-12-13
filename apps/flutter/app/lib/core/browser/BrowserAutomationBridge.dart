// ignore_for_file: file_names

import 'dart:async';

import 'BrowserAgentActivity.dart';
import 'BrowserAutomationModels.dart';

typedef BrowserAutomationRequestHandler =
    Future<BrowserAutomationResponse> Function(
      BrowserAutomationRequest request,
    );

class BrowserAutomationBridge {
  const BrowserAutomationBridge();

  static BrowserAutomationRequestHandler? _handler;

  /// Runs one agent browser tool call, publishing it to the browser
  /// status bar first so the user sees the current action and can stop
  /// it. Stop returns a stopped error to the agent immediately. The
  /// page operation itself may still finish in the background, and its
  /// late result or error is discarded.
  static Future<BrowserAutomationResponse> handle(
    BrowserAutomationRequest request,
  ) async {
    final handler = _handler;
    if (handler == null) {
      throw StateError('browser automation handler is not registered');
    }
    final activity = BrowserAgentActivity.instance;
    final stopFuture = activity.begin(
      requestId: request.requestId,
      toolName: request.toolName,
      detail: _detailFor(request),
    );
    final handlerFuture = handler(request);
    // A stop wins the race below. This keeps a late handler error from
    // becoming an unhandled async error after the agent was unblocked.
    handlerFuture.ignore();
    try {
      final response = await Future.any<BrowserAutomationResponse?>(
        <Future<BrowserAutomationResponse?>>[
          handlerFuture,
          stopFuture.then<BrowserAutomationResponse?>((_) => null),
        ],
      );
      if (response == null) {
        return BrowserAutomationResponse(
          requestId: request.requestId,
          success: false,
          result: '',
          error:
              'Stopped by the user from the browser status bar. '
              'The page operation may still finish in the background.',
        );
      }
      if (response.success) {
        activity.complete(request.requestId);
      } else {
        activity.fail(request.requestId);
      }
      return response;
    } catch (error) {
      activity.fail(request.requestId);
      rethrow;
    }
  }

  /// Short human detail for the status bar, never a full script or form
  /// payload. URLs and wait text are what the user recognizes.
  static String _detailFor(BrowserAutomationRequest request) {
    final params = request.parameters;
    for (final key in const <String>[
      'url',
      'text',
      'textGone',
      'element',
      'selector',
      'ref',
      'key',
    ]) {
      final value = params[key]?.trim() ?? '';
      if (value.isNotEmpty) {
        return value.length > 120 ? '${value.substring(0, 120)}...' : value;
      }
    }
    return '';
  }

  void Function() registerHandler(BrowserAutomationRequestHandler handler) {
    _handler = handler;
    return () {
      if (identical(_handler, handler)) {
        _handler = null;
      }
    };
  }
}
