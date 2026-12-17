// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';
import 'dart:ui';

import 'package:flutter/gestures.dart';
import 'package:webview_all/webview_all.dart';
import 'package:webview_all_windows/webview_all_windows.dart';

import '../../browser/BrowserSnapshotScript.dart';
import 'RuntimeBrowserFileUpload.dart';
import 'RuntimeBrowserDialogs.dart';
import 'RuntimeBrowserSurfaceStream.dart';

class RuntimeBrowserAutomationController {
  RuntimeBrowserAutomationController({
    required this.controller,
    required this.onSurfaceFrame,
    required this.onSurfaceError,
  });

  final WebViewController controller;
  final RuntimeBrowserDialogs dialogs = RuntimeBrowserDialogs();
  late final RuntimeBrowserFileUpload _fileUpload = RuntimeBrowserFileUpload(
    controller,
  );
  int _nextRunCodeId = 0;
  final Future<void> Function(RuntimeBrowserSurfacePacket, int, List<String>)
  onSurfaceFrame;
  final Future<void> Function(Object, List<String>) onSurfaceError;
  late final _surfaceStream = RuntimeBrowserSurfaceStream(
    start: _startSurfaceStream,
    stop: _stopSurfaceStream,
    publish: onSurfaceFrame,
    reportError: onSurfaceError,
  );
  StreamSubscription<String>? _surfaceSubscription;
  int _surfaceGeneration = 0;
  final List<Map<String, Object?>> _consoleMessages = <Map<String, Object?>>[];
  final List<Map<String, Object?>> _networkRequests = <Map<String, Object?>>[];
  Size? _surfaceSize;
  double _surfaceScaleFactor = 1;
  final Map<int, WindowsBrowserSurfacePointerButton> _pressedPointerButtons =
      <int, WindowsBrowserSurfacePointerButton>{};

  /// Dispatches a compositor surface interaction into the real WebView.
  Future<void> dispatchSurfaceInteraction(String payloadJson) async {
    final payload = jsonDecode(payloadJson);
    if (payload is! Map<String, Object?>) {
      throw StateError('Browser surface interaction is not a JSON object');
    }
    switch (payload['type']) {
      case 'surfaceStart':
        await _surfaceStream.attach(_readString(payload, 'viewerId'));
        return;
      case 'surfaceStop':
        await _surfaceStream.detach(_readString(payload, 'viewerId'));
        return;
      case 'surfaceFeedback':
        _surfaceStream.feedback(
          _readString(payload, 'viewerId'),
          _readInt(payload, 'sequence'),
        );
        return;
    }
    final platform = _requireWindowsController();
    await _dispatchSurfaceInteraction(platform, payload);
  }

  /// Resizes the owner WebView viewport for automation requests.
  ///
  /// Windows hosts resize the real surface. Android WebView size is
  /// owned by the visible layout, so there the layout viewport is set
  /// through the page viewport meta instead: innerWidth becomes the
  /// requested width and responsive pages re-layout at that width,
  /// which is what agents use resize for. The result reports the
  /// requested and actual viewport so a partial resize is never
  /// mistaken for an exact one. The meta applies to the current page;
  /// a navigation to a page with its own viewport meta replaces it.
  Future<Map<String, Object?>> resizeViewport(Size size) async {
    try {
      await controller.platform.resizeBrowserSurface(
        size,
        _surfaceScaleFactor,
      );
      _surfaceSize = size;
      return <String, Object?>{
        'mode': 'surface',
        'requestedWidth': size.width.round(),
        'requestedHeight': size.height.round(),
        'width': size.width.round(),
        'height': size.height.round(),
      };
    } on UnsupportedError {
      final width = size.width.round();
      final result = await controller.runJavaScriptReturningResult('''
JSON.stringify((function() {
  var meta = document.querySelector('meta[name="viewport"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'viewport');
    (document.head || document.documentElement).appendChild(meta);
  }
  meta.setAttribute('content', 'width=$width, initial-scale=1');
  return {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio
  };
})())
''');
      _surfaceSize = size;
      Object? decoded = result;
      if (decoded is String) {
        try {
          decoded = jsonDecode(decoded);
        } catch (_) {
          decoded = null;
        }
      }
      final actual = decoded is Map ? decoded : const <String, Object?>{};
      return <String, Object?>{
        'mode': 'viewportMeta',
        'requestedWidth': width,
        'requestedHeight': size.height.round(),
        'width': actual['innerWidth'],
        'height': actual['innerHeight'],
        'devicePixelRatio': actual['devicePixelRatio'],
      };
    }
  }

  /// Gives sessions a usable viewport before any workspace view reports a size.
  Future<void> applyDefaultSurfaceSize() async {
    if (_surfaceSize != null) {
      return;
    }
    final platform = controller.platform;
    if (platform is! WindowsWebViewController) {
      return;
    }
    const size = Size(1280, 720);
    await platform.resizeBrowserSurface(size, _surfaceScaleFactor);
    _surfaceSize = size;
  }

  /// Dispatches one decoded compositor surface interaction.
  Future<void> _dispatchSurfaceInteraction(
    WindowsWebViewController platform,
    Map<String, Object?> payload,
  ) async {
    switch (payload['type'] as String?) {
      case 'batch':
        await _dispatchSurfaceInteractionBatch(platform, payload);
        return;
      case 'pointer':
        await _dispatchSurfacePointer(platform, payload);
        return;
      case 'resize':
        final size = Size(
          _readDouble(payload, 'width'),
          _readDouble(payload, 'height'),
        );
        final scaleFactor = _readDouble(payload, 'scaleFactor');
        await platform.resizeBrowserSurface(size, scaleFactor);
        _surfaceSize = size;
        _surfaceScaleFactor = scaleFactor;
        return;
      case 'cursor':
        await platform.moveBrowserSurfaceCursor(
          Offset(_readDouble(payload, 'x'), _readDouble(payload, 'y')),
        );
        return;
      case 'button':
        await platform.setBrowserSurfacePointerButton(
          _surfaceButton(payload['button']),
          isDown: payload['isDown'] as bool,
        );
        return;
      case 'scroll':
        await platform.scrollBrowserSurface(
          _readDouble(payload, 'dx'),
          _readDouble(payload, 'dy'),
        );
        return;
      case 'key':
        await platform.dispatchBrowserSurfaceKeyEvent(
          type: _readString(payload, 'keyEventType'),
          key: _readString(payload, 'key'),
          code: _readString(payload, 'code'),
          windowsVirtualKeyCode: _readInt(payload, 'windowsVirtualKeyCode'),
          nativeVirtualKeyCode: _readInt(payload, 'nativeVirtualKeyCode'),
          modifiers: _readInt(payload, 'modifiers'),
          text: payload['text'] as String?,
          unmodifiedText: payload['unmodifiedText'] as String?,
        );
        return;
      default:
        throw StateError('Unknown browser surface interaction');
    }
  }

  /// Dispatches one raw Flutter pointer event into the compositor surface.
  Future<void> _dispatchSurfacePointer(
    WindowsWebViewController platform,
    Map<String, Object?> payload,
  ) async {
    await platform.moveBrowserSurfaceCursor(
      Offset(_readDouble(payload, 'x'), _readDouble(payload, 'y')),
    );
    final eventType = _readString(payload, 'eventType');
    final pointer = _readInt(payload, 'pointer');
    switch (eventType) {
      case 'move':
        return;
      case 'down':
        final button = _surfaceButtonForRawButtons(
          _readInt(payload, 'buttons'),
        );
        _pressedPointerButtons[pointer] = button;
        await platform.setBrowserSurfacePointerButton(button, isDown: true);
        return;
      case 'up':
      case 'cancel':
        final button = _pressedPointerButtons.remove(pointer);
        if (button == null) {
          throw StateError(
            'Browser surface pointer ended before a button was pressed: '
            '$pointer',
          );
        }
        await platform.setBrowserSurfacePointerButton(button, isDown: false);
        return;
      default:
        throw StateError('Unknown browser surface pointer event: $eventType');
    }
  }

  /// Dispatches a decoded compositor surface interaction batch.
  Future<void> _dispatchSurfaceInteractionBatch(
    WindowsWebViewController platform,
    Map<String, Object?> payload,
  ) async {
    final interactions = payload['interactions'];
    if (interactions is! List<Object?>) {
      throw StateError('Browser surface interaction batch is not a list');
    }
    for (final item in interactions) {
      if (item is! Map<Object?, Object?>) {
        throw StateError('Browser surface batch item is not a JSON object');
      }
      final interaction = <String, Object?>{};
      for (final entry in item.entries) {
        final key = entry.key;
        if (key is! String) {
          throw StateError('Browser surface batch item key is not a string');
        }
        interaction[key] = entry.value;
      }
      await _dispatchSurfaceInteraction(platform, interaction);
    }
  }

  /// Captures the current owner compositor surface descriptor.
  Future<String> browserSurfaceDescriptor(String intentJson) async {
    final intent = _decodeSurfaceIntent(intentJson);
    final requestedTransport = _readString(intent, 'transport');
    switch (requestedTransport) {
      case 'encodedStream':
        final codecs = intent['acceptedCodecs'] as List<Object?>;
        if (!codecs.contains('image/jpeg')) {
          throw StateError(
            'Browser viewer must support JPEG compositor frames',
          );
        }
        _requireWindowsController();
        final size = _surfaceSize;
        return jsonEncode(<String, Object?>{
          'transport': 'encodedStream',
          'platform': 'windows',
          'streamId': _surfaceStreamId,
          'codec': 'image/jpeg',
          'width': size?.width ?? 0,
          'height': size?.height ?? 0,
        });
      default:
        throw StateError('Invalid browser surface transport');
    }
  }

  Future<String> pageState() async {
    final url = await controller.currentUrl();
    final title = await controller.getTitle();
    return jsonEncode(<String, Object?>{'url': url, 'title': title});
  }

  /// Evaluates page JavaScript while capturing automation-opened file choosers.
  Future<Object?> evaluate(String expression) {
    return _fileUpload.evaluate(expression);
  }

  /// Evaluates a page function while capturing its file chooser requests.
  Future<Object?> evaluateFunction(String function, {String? selector}) {
    final target = selector?.trim();
    if (target == null || target.isEmpty) {
      return evaluate('($function)()');
    }
    return evaluate('($function)(${_resolverScript(target)})');
  }

  /// Executes automation code as an async function body so snippets can use
  /// return and await; the WebView does not await Promises, so the result is
  /// collected from a page slot while the chooser capture stays active.
  Future<Object?> runCode(String code) {
    final id = '${identityHashCode(this)}-${_nextRunCodeId++}';
    return _fileUpload.capture(() async {
      await controller.runJavaScript(_runCodeKickoffScript(id, code));
      final elapsed = Stopwatch()..start();
      while (elapsed.elapsed < const Duration(seconds: 30)) {
        final state = _decodeRunCodeState(
          await controller.runJavaScriptReturningResult(_runCodePollScript(id)),
        );
        if (state == null) {
          throw StateError(
            'browser_run_code lost its result: the page navigated or the '
            'snippet failed to compile',
          );
        }
        if (state['pending'] == false) {
          final error = state['error'];
          if (error != null) throw StateError(error.toString());
          return _decodeRunCodeValue(state['value']);
        }
        await Future<void>.delayed(const Duration(milliseconds: 50));
      }
      try {
        await controller.runJavaScript(
          'delete (window.__operitRunCodeResults || {})["$id"];',
        );
      } catch (_) {
        // A disposed WebView must not hide the timeout error.
      }
      throw StateError('browser_run_code timed out after 30 seconds');
    });
  }

  /// Starts the snippet and records its eventual value or error in a page slot.
  String _runCodeKickoffScript(String id, String code) {
    return '''
(function() {
  const store = window.__operitRunCodeResults || (window.__operitRunCodeResults = {});
  const id = "$id";
  store[id] = { pending: true };
  const encode = (value) => {
    if (value === undefined) return null;
    const text = JSON.stringify(value);
    if (text === undefined) throw new TypeError('Result is not JSON serializable');
    return { json: text };
  };
  Promise.resolve((async function() {
$code
  })()).then((value) => encode(value)).then(
    (value) => { if (store[id]) store[id] = { pending: false, value }; },
    (error) => { if (store[id]) store[id] = { pending: false, error: String(error && error.message || error) }; }
  );
})()
''';
  }

  /// Reads and clears the snippet slot once the snippet has settled.
  String _runCodePollScript(String id) {
    return '''
(function() {
  const store = window.__operitRunCodeResults;
  const state = store && store["$id"];
  if (state && !state.pending) delete store["$id"];
  return JSON.stringify(state || null);
})()
''';
  }

  /// Decodes one polled slot state across WebView result representations.
  Map<String, Object?>? _decodeRunCodeState(Object? raw) {
    var value = raw;
    if (value is String) value = jsonDecode(value);
    if (value == null) return null;
    if (value is! Map<String, Object?>) {
      throw StateError('browser_run_code returned an invalid result state');
    }
    return value;
  }

  /// Restores the snippet value from its JSON or plain-text envelope.
  Object? _decodeRunCodeValue(Object? encoded) {
    if (encoded is Map<String, Object?>) {
      final json = encoded['json'];
      if (json is String) return jsonDecode(json);
      throw StateError('browser_run_code returned an invalid result value');
    }
    return encoded;
  }

  /// Uploads host-provided files or cancels the active page file chooser.
  Future<void> fileUpload(String filesJson) {
    return _fileUpload.upload(filesJson);
  }

  /// Semantic snapshot with stable refs, visibility filtering, element
  /// state, and login or captcha challenge detection. See
  /// BrowserSnapshotScript for why index refs were replaced.
  Future<Object?> snapshot({String? selector, int? depth}) {
    return controller.runJavaScriptReturningResult(
      browserSnapshotScriptFor(selector: selector, depth: depth),
    );
  }

  /// Page text and links for extraction without a full snapshot.
  Future<Object?> extract({int maxChars = 20000}) {
    final cap = maxChars.clamp(1000, 100000);
    return controller.runJavaScriptReturningResult('''
JSON.stringify((function() {
  const text = (document.body ? document.body.innerText : '') || '';
  const links = Array.from(document.querySelectorAll('a[href]')).slice(0, 200).map(function(a) {
    return { text: String(a.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 120), href: a.href };
  });
  return {
    url: location.href,
    title: document.title,
    text: text.slice(0, $cap),
    textChars: text.length,
    truncated: text.length > $cap,
    links: links
  };
})())
''');
  }

  /// Fails loudly when a ref or selector no longer resolves, instead
  /// of silently doing nothing while the agent believes it acted.
  /// A stale snapshot ref means the page changed: re-snapshot first.
  Future<void> _requireElement(String selector) async {
    final found = await controller.runJavaScriptReturningResult(
      '!!(${_resolverScript(selector)})',
    );
    if (found != true && found != 'true') {
      throw StateError(
        'Browser element not found: $selector. The page may have '
        'changed since the snapshot. Take a new browser_snapshot and '
        'use a fresh ref.',
      );
    }
  }

  /// Clicks the exact target and captures any file chooser it opens.
  /// Double, right, middle, and modified clicks dispatch the full
  /// pointer and mouse sequence; plain left click keeps el.click().
  Future<void> click(
    String selector, {
    bool doubleClick = false,
    String button = 'left',
    List<String> modifiers = const <String>[],
  }) async {
    await _requireElement(selector);
    final buttonIndex = switch (button) {
      'middle' => 1,
      'right' => 2,
      _ => 0,
    };
    return _fileUpload.run('''
(function() {
  const el = ${_resolverScript(selector)};
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  if (el.focus) el.focus();
  const rect = el.getBoundingClientRect();
  const mods = ${jsonEncode(modifiers)};
  const init = {
    bubbles: true, cancelable: true, view: window,
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2,
    button: $buttonIndex,
    buttons: ${buttonIndex == 0
        ? 1
        : buttonIndex == 1
        ? 4
        : 2},
    altKey: mods.includes('Alt'),
    ctrlKey: mods.includes('Control') || mods.includes('ControlOrMeta'),
    metaKey: mods.includes('Meta') || mods.includes('ControlOrMeta'),
    shiftKey: mods.includes('Shift')
  };
  const plain = $buttonIndex === 0 && mods.length === 0;
  if (plain && !${doubleClick ? 'true' : 'false'}) { el.click(); return; }
  el.dispatchEvent(new PointerEvent('pointerdown', init));
  el.dispatchEvent(new MouseEvent('mousedown', init));
  el.dispatchEvent(new PointerEvent('pointerup', init));
  el.dispatchEvent(new MouseEvent('mouseup', init));
  if ($buttonIndex === 2) {
    el.dispatchEvent(new MouseEvent('contextmenu', init));
  } else {
    el.dispatchEvent(new MouseEvent('click', init));
    if (${doubleClick ? 'true' : 'false'}) {
      el.dispatchEvent(new MouseEvent('click', init));
      el.dispatchEvent(new MouseEvent('dblclick', init));
    }
  }
})()
''');
  }

  /// React-safe typing: native prototype value setter so controlled
  /// inputs keep the value, contenteditable support, and slowly
  /// types per character with key events.
  Future<void> type(String selector, String text, {bool slowly = false}) async {
    await _requireElement(selector);
    return controller.runJavaScript('''
(function() {
  const el = ${_resolverScript(selector)};
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.focus();
  const text = ${jsonEncode(text)};
  const slowly = ${slowly ? 'true' : 'false'};
  function setValue(value) {
    if (el.isContentEditable) {
      el.textContent = value;
    } else {
      const proto = el.tagName === 'TEXTAREA'
        ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value');
      if (setter && setter.set) setter.set.call(el, value);
      else el.value = value;
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value }));
  }
  if (!slowly) {
    setValue(text);
  } else {
    let current = '';
    for (const ch of text) {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
      current += ch;
      setValue(current);
      el.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
    }
  }
  el.dispatchEvent(new Event('change', { bubbles: true }));
})()
''');
  }

  /// Full key sequence with code and modifiers. Accepts chords such
  /// as Control+A and named keys such as Enter, Escape, ArrowDown.
  Future<void> pressKey(String key) {
    return controller.runJavaScript('''
(function() {
  const target = document.activeElement || document.body;
  const parts = ${jsonEncode(key)}.split('+').map(function(p) { return p.trim(); });
  const name = parts[parts.length - 1];
  const mods = parts.slice(0, -1);
  const init = {
    key: name,
    code: name.length === 1 ? 'Key' + name.toUpperCase() : name,
    bubbles: true, cancelable: true,
    altKey: mods.includes('Alt'),
    ctrlKey: mods.includes('Control') || mods.includes('ControlOrMeta'),
    metaKey: mods.includes('Meta') || mods.includes('ControlOrMeta'),
    shiftKey: mods.includes('Shift')
  };
  target.dispatchEvent(new KeyboardEvent('keydown', init));
  if (name.length === 1) target.dispatchEvent(new KeyboardEvent('keypress', init));
  target.dispatchEvent(new KeyboardEvent('keyup', init));
})()
''');
  }

  Future<void> scrollBy(int x, int y) {
    return controller.scrollBy(x, y);
  }

  void addConsoleMessage(JavaScriptConsoleMessage message) {
    _consoleMessages.insert(0, <String, Object?>{
      'level': message.level.name,
      'message': message.message,
      'createdAt': DateTime.now().toIso8601String(),
    });
    if (_consoleMessages.length > 300) {
      _consoleMessages.removeRange(300, _consoleMessages.length);
    }
  }

  String consoleMessages({String? level}) {
    final messages = level == null
        ? _consoleMessages
        : _consoleMessages
              .where((item) => item['level'] == level)
              .toList(growable: false);
    return jsonEncode(messages);
  }

  void addNetworkRequest(String rawMessage) {
    final message = jsonDecode(rawMessage) as Map<String, Object?>;
    _networkRequests.insert(0, <String, Object?>{
      ...message,
      'createdAt': DateTime.now().toIso8601String(),
    });
    if (_networkRequests.length > 300) {
      _networkRequests.removeRange(300, _networkRequests.length);
    }
  }

  String networkRequests({bool includeStatic = false}) {
    if (includeStatic) return jsonEncode(_networkRequests);
    final staticPattern = RegExp(
      r'\.(?:css|js|mjs|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|map)(?:\?|$)',
      caseSensitive: false,
    );
    return jsonEncode(
      _networkRequests
          .where((item) => !staticPattern.hasMatch('${item['url'] ?? ''}'))
          .toList(growable: false),
    );
  }

  /// Clears captured console and network logs.
  void clearLogs() {
    _consoleMessages.clear();
    _networkRequests.clear();
  }

  String networkRequest(int index) {
    return jsonEncode(_networkRequests[index]);
  }

  Future<void> selectOption(String selector, List<String> values) async {
    await _requireElement(selector);
    return controller.runJavaScript('''
var el = ${_resolverScript(selector)};
if (el) {
  const values = ${jsonEncode(values)};
  Array.from(el.options || []).forEach(function(option) {
    option.selected = values.indexOf(option.value) >= 0 || values.indexOf(option.text) >= 0;
  });
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
''');
  }

  Future<void> hover(String selector) async {
    await _requireElement(selector);
    return controller.runJavaScript('''
var el = ${_resolverScript(selector)};
if (el) {
  const rect = el.getBoundingClientRect();
  el.scrollIntoView({ block: 'center' });
  el.dispatchEvent(new PointerEvent('pointerover', {
    bubbles: true,
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2
  }));
  el.dispatchEvent(new MouseEvent('mouseover', {
    bubbles: true,
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2
  }));
  el.dispatchEvent(new MouseEvent('mousemove', {
    bubbles: true,
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2
  }));
}
''');
  }

  Future<void> drag(String startSelector, String endSelector) async {
    await _requireElement(startSelector);
    await _requireElement(endSelector);
    return controller.runJavaScript('''
var start = ${_resolverScript(startSelector)};
var end = ${_resolverScript(endSelector)};
if (start && end) {
  const startRect = start.getBoundingClientRect();
  const endRect = end.getBoundingClientRect();
  const startX = startRect.left + startRect.width / 2;
  const startY = startRect.top + startRect.height / 2;
  const endX = endRect.left + endRect.width / 2;
  const endY = endRect.top + endRect.height / 2;
  start.dispatchEvent(new MouseEvent('mousedown', {
    bubbles: true,
    clientX: startX,
    clientY: startY
  }));
  document.dispatchEvent(new MouseEvent('mousemove', {
    bubbles: true,
    clientX: endX,
    clientY: endY
  }));
  end.dispatchEvent(new MouseEvent('mouseup', {
    bubbles: true,
    clientX: endX,
    clientY: endY
  }));
  const transfer = new DataTransfer();
  start.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: transfer }));
  end.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: transfer }));
  end.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer }));
  end.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: transfer }));
  start.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: transfer }));
}
''');
  }

  Future<void> fillForm(Map<String, String> fields) async {
    for (final entry in fields.entries) {
      await type(entry.key, entry.value);
    }
  }

  /// Waits until every supplied condition holds at once: text
  /// present, textGone absent, a selector visible, a URL substring,
  /// and network idle (no new resource entries for 500 ms and the
  /// document past loading). Polls from the owner runtime so hidden
  /// page timers cannot stall the wait. Returns false on timeout;
  /// the host turns that into a named error.
  Future<bool> waitForCondition({
    String? text,
    String? textGone,
    String? selector,
    String? urlContains,
    bool networkIdle = false,
    Duration timeout = const Duration(seconds: 10),
  }) async {
    final stopwatch = Stopwatch()..start();
    var lastResourceCount = -1;
    var lastResourceChange = Duration.zero;
    while (stopwatch.elapsed < timeout) {
      var matched = true;
      if (urlContains != null) {
        final url = await controller.currentUrl() ?? '';
        matched = url.contains(urlContains);
      }
      if (matched) {
        final result = await controller.runJavaScriptReturningResult('''
(function() {
  const body = (document.body ? document.body.innerText : '') || '';
  const selector = ${jsonEncode(selector)};
  let selectorOk = true;
  if (selector) {
    const el = document.querySelector(selector);
    if (!el) {
      selectorOk = false;
    } else {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      selectorOk = rect.width > 0 && rect.height > 0 &&
        style.display !== 'none' && style.visibility !== 'hidden';
    }
  }
  return JSON.stringify({
    text: ${jsonEncode(text)} ? body.includes(${jsonEncode(text)}) : true,
    gone: ${jsonEncode(textGone)} ? !body.includes(${jsonEncode(textGone)}) : true,
    selector: selectorOk,
    readyState: document.readyState,
    resources: performance.getEntriesByType('resource').length
  });
})()
''');
        Object? decoded = result;
        if (result is String) {
          try {
            decoded = jsonDecode(result);
          } catch (_) {
            decoded = null;
          }
        }
        if (decoded is Map) {
          final resources = decoded['resources'];
          if (resources is num && resources.toInt() != lastResourceCount) {
            lastResourceCount = resources.toInt();
            lastResourceChange = stopwatch.elapsed;
          }
          final idleOk =
              !networkIdle ||
              (decoded['readyState'] != 'loading' &&
                  stopwatch.elapsed - lastResourceChange >=
                      const Duration(milliseconds: 500));
          matched =
              decoded['text'] == true &&
              decoded['gone'] == true &&
              decoded['selector'] == true &&
              idleOk;
        } else {
          matched = false;
        }
      }
      if (matched) return true;
      await Future<void>.delayed(const Duration(milliseconds: 100));
    }
    return false;
  }

  Future<Object?> waitForText(String text) => _waitForText(text, present: true);

  Future<Object?> waitForTextGone(String text) =>
      _waitForText(text, present: false);

  /// Polls from the owner runtime so hidden page timers and native Promise
  /// return-value differences cannot stall a browser command.
  Future<bool> _waitForText(String text, {required bool present}) async {
    final stopwatch = Stopwatch()..start();
    const timeout = Duration(seconds: 10);
    final script =
        """
(function() {
  const found = !!document.body && document.body.innerText.includes(${jsonEncode(text)});
  return found === $present;
})()
""";
    while (stopwatch.elapsed < timeout) {
      final remaining = timeout - stopwatch.elapsed;
      Object? result;
      try {
        result = await controller
            .runJavaScriptReturningResult(script)
            .timeout(remaining);
      } on TimeoutException {
        return false;
      }
      if (result == true || result == 'true') return true;
      final pause = timeout - stopwatch.elapsed;
      if (pause <= Duration.zero) break;
      await Future<void>.delayed(
        pause < const Duration(milliseconds: 100)
            ? pause
            : const Duration(milliseconds: 100),
      );
    }
    return false;
  }

  String _resolverScript(String selectorOrRef) {
    return browserElementResolverScript(selectorOrRef);
  }

  /// Returns the Windows controller required by compositor surface operations.
  WindowsWebViewController _requireWindowsController() {
    final platform = controller.platform;
    if (platform is! WindowsWebViewController) {
      throw StateError('Browser compositor surface requires Windows WebView');
    }
    return platform;
  }

  /// Decodes a browser surface display intent payload.
  Map<String, Object?> _decodeSurfaceIntent(String intentJson) {
    final payload = jsonDecode(intentJson);
    if (payload is! Map<String, Object?>) {
      throw StateError('Browser surface intent is not a JSON object');
    }
    return payload;
  }

  /// Returns the stable compositor stream identifier for this controller.
  String get _surfaceStreamId => 'browser-surface-${identityHashCode(this)}';

  /// Subscribes before enabling continuous compressed compositor output.
  Future<void> _startSurfaceStream() async {
    final platform = _requireWindowsController();
    final generation = ++_surfaceGeneration;
    _surfaceSubscription = platform.browserSurfaceStreamFrames.listen(
      (json) => unawaited(_acceptSurfaceFrame(platform, json, generation)),
      onError: (Object error) {
        if (generation == _surfaceGeneration) {
          unawaited(_surfaceStream.fail(error));
        }
      },
    );
    await platform.startBrowserSurfaceStream();
  }

  /// Converts CDP's local base64 once; remote Link carries only compressed bytes.
  Future<void> _acceptSurfaceFrame(
    WindowsWebViewController platform,
    String json,
    int generation,
  ) async {
    if (generation != _surfaceGeneration) return;
    try {
      final event = jsonDecode(json) as Map<String, Object?>;
      final metadata = event['metadata'] as Map<String, Object?>;
      final encoded = event['data'] as String;
      if (encoded.length >
          (RuntimeBrowserSurfaceStream.maxFrameBytes + 2) ~/ 3 * 4) {
        throw StateError('Browser compositor frame exceeds the binary budget');
      }
      _surfaceStream.offer(
        RuntimeBrowserSurfacePacket(
          base64Decode(encoded),
          (metadata['deviceWidth'] as num).round(),
          (metadata['deviceHeight'] as num).round(),
        ),
      );
      await platform.acknowledgeBrowserSurfaceStream(event['sessionId'] as int);
    } catch (error) {
      if (generation == _surfaceGeneration) await _surfaceStream.fail(error);
    }
  }

  /// Releases native capture even when the page is static.
  Future<void> _stopSurfaceStream() async {
    ++_surfaceGeneration;
    await _surfaceSubscription?.cancel();
    _surfaceSubscription = null;
    await _requireWindowsController().stopBrowserSurfaceStream();
  }

  /// Releases capture subscriptions together with pending browser dialogs.
  Future<void> dispose() async {
    dialogs.close();
    await _surfaceStream.close();
  }

  /// Reads a required numeric surface interaction field.
  double _readDouble(Map<String, Object?> payload, String key) {
    final value = payload[key];
    if (value is! num) {
      throw StateError(
        'Browser surface interaction field is not numeric: $key',
      );
    }
    return value.toDouble();
  }

  /// Reads a required integer surface interaction field.
  int _readInt(Map<String, Object?> payload, String key) {
    final value = payload[key];
    if (value is! num) {
      throw StateError(
        'Browser surface interaction field is not numeric: $key',
      );
    }
    return value.toInt();
  }

  /// Reads a required string surface interaction field.
  String _readString(Map<String, Object?> payload, String key) {
    final value = payload[key];
    if (value is! String) {
      throw StateError(
        'Browser surface interaction field is not a string: $key',
      );
    }
    return value;
  }

  /// Converts a serialized surface button index into the Windows enum.
  WindowsBrowserSurfacePointerButton _surfaceButton(Object? value) {
    if (value is! int ||
        value < 0 ||
        value >= WindowsBrowserSurfacePointerButton.values.length) {
      throw StateError('Browser surface pointer button is invalid');
    }
    return WindowsBrowserSurfacePointerButton.values[value];
  }

  /// Converts a raw Flutter pointer button mask into the Windows enum.
  WindowsBrowserSurfacePointerButton _surfaceButtonForRawButtons(int buttons) {
    switch (buttons) {
      case kPrimaryButton:
        return WindowsBrowserSurfacePointerButton.primary;
      case kSecondaryButton:
        return WindowsBrowserSurfacePointerButton.secondary;
      case kTertiaryButton:
        return WindowsBrowserSurfacePointerButton.tertiary;
      default:
        throw StateError('Invalid browser surface raw buttons: $buttons');
    }
  }
}
