// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';
import 'dart:ui';

import 'package:flutter/gestures.dart';
import 'package:webview_all/webview_all.dart';
import 'package:webview_all_windows/webview_all_windows.dart';

import '../../browser/BrowserSnapshotScript.dart';
import '../../browser/BrowserClickVerification.dart';
import 'RuntimeBrowserCaptureLog.dart';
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
  final RuntimeBrowserCaptureLog _captureLog = RuntimeBrowserCaptureLog();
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

  /// Clicks the exact target with verification discipline and
  /// captures any file chooser it opens.
  ///
  /// Before dispatch: the element must resolve, be enabled and
  /// non-empty, its geometry must sample stable (every 32 ms, up
  /// to 3,000 ms, the Operit 1 cadence), and a hit test at the tap
  /// point in the element document, which covers same-origin
  /// iframes, must land on the target. A covering element fails
  /// as obscured and names the cover; nothing is dispatched.
  ///
  /// Dispatch is synthetic: plain left click keeps el.click(),
  /// double, right, middle, and modified clicks dispatch the full
  /// pointer and mouse sequence. There is no native trusted tap
  /// path in the current presentation: the WebView platform layer
  /// exposes no touch dispatch to the Android WebView, and the
  /// owner surface applies its own zoom, so a MotionEvent tap
  /// cannot be aimed honestly from here. Results therefore carry
  /// trusted: false, and the capture phase observer records the
  /// isTrusted value the page actually saw.
  ///
  /// After dispatch, a capture phase observer armed before the
  /// click, dialog state, URL change, download signals, and DOM
  /// mutations classify the outcome. A click nothing observed
  /// throws not_observed; a click observed with no effect returns
  /// an explicit nothing_observed outcome with its taxonomy code.
  /// Silent success is not a possible result.
  Future<Map<String, Object?>> click(
    String selector, {
    bool doubleClick = false,
    String button = 'left',
    List<String> modifiers = const <String>[],
  }) async {
    final clickId = 'click-${identityHashCode(this)}-${_nextClickId++}';
    final buttonIndex = switch (button) {
      'middle' => 1,
      'right' => 2,
      _ => 0,
    };
    final urlBefore = await controller.currentUrl();
    final titleBefore = await controller.getTitle();
    final dialogBefore = dialogs.hasPendingDialog;

    // Geometry stability sampling and hit testing. The first
    // probe scrolls the target into view; later probes only read.
    final samples = <BrowserClickRect>[];
    Map<String, Object?>? probe;
    var stable = false;
    final sampling = Stopwatch()..start();
    while (true) {
      probe = await _clickProbe(selector, scroll: samples.isEmpty);
      if (probe == null || probe['found'] != true) {
        throw StateError(
          'Browser click ${BrowserClickTaxonomy.targetMissed} '
          '($clickId): element not found: $selector. The page may '
          'have changed since the snapshot. Take a new '
          'browser_snapshot and use a fresh ref.',
        );
      }
      final rect = BrowserClickRect(
        left: (probe['left'] as num).toDouble(),
        top: (probe['top'] as num).toDouble(),
        width: (probe['width'] as num).toDouble(),
        height: (probe['height'] as num).toDouble(),
      );
      if (rect.isEmpty || probe['visible'] != true) {
        throw StateError(
          'Browser click ${BrowserClickTaxonomy.targetMissed} '
          '($clickId): target ${probe['target']} has no visible '
          'geometry (${rect.width}x${rect.height}).',
        );
      }
      if (probe['disabled'] == true) {
        throw StateError(
          'Browser click ${BrowserClickTaxonomy.targetMissed} '
          '($clickId): target ${probe['target']} is disabled, a '
          'click on it would not be observed.',
        );
      }
      samples.add(rect);
      if (browserClickGeometryStable(samples)) {
        stable = true;
        break;
      }
      if (sampling.elapsed >= const Duration(milliseconds: 3000)) {
        break;
      }
      await Future<void>.delayed(const Duration(milliseconds: 32));
    }
    final rect = samples.last;
    final probeResult = probe!;
    final hit = browserClickHitVerdict(
      probeResult['hitRelation'] as String?,
    );
    if (hit == BrowserClickHit.obscured) {
      throw StateError(
        'Browser click ${BrowserClickTaxonomy.obscured} ($clickId): '
        '${probeResult['cover']} covers the tap point '
        '(${rect.centerX.round()}, ${rect.centerY.round()}) over '
        '${probeResult['target']}. Dismiss the covering element or '
        'snapshot again. Nothing was clicked.',
      );
    }
    if (hit == BrowserClickHit.missed) {
      throw StateError(
        'Browser click ${BrowserClickTaxonomy.targetMissed} '
        '($clickId): no element at the tap point '
        '(${rect.centerX.round()}, ${rect.centerY.round()}) for '
        '${probeResult['target']}.',
      );
    }

    await _armClickObserver(clickId, selector);
    await _fileUpload.run('''
(function() {
  const el = ${_resolverScript(selector)};
  if (!el) return;
  if (el.focus) el.focus();
  const rect = el.getBoundingClientRect();
  const mods = ${jsonEncode(modifiers)};
  const init = {
    bubbles: true, cancelable: true,
    view: el.ownerDocument.defaultView,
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

    // Observation window: poll the capture observer, dialog state,
    // and URL until an outcome signal lands or the window closes.
    Map<String, Object?> observed = const <String, Object?>{};
    String? urlAfter;
    var dialogOpened = false;
    final watching = Stopwatch()..start();
    while (true) {
      await Future<void>.delayed(const Duration(milliseconds: 100));
      dialogOpened = !dialogBefore && dialogs.hasPendingDialog;
      urlAfter = await controller.currentUrl();
      observed = await _collectClickObserver(clickId) ?? observed;
      final signalled =
          dialogOpened ||
          (urlBefore != null && urlAfter != null && urlBefore != urlAfter) ||
          observed['downloadStarted'] == true ||
          (watching.elapsed >= const Duration(milliseconds: 300) &&
              observed['domChanged'] == true);
      if (signalled || watching.elapsed >= const Duration(milliseconds: 800)) {
        break;
      }
    }
    final titleAfter = await controller.getTitle();
    final evidence = BrowserClickEvidence(
      // A navigation destroys the probe store before collection;
      // the URL change itself proves the click landed.
      clickObserved:
          observed['clickObserved'] == true ||
          (urlBefore != null && urlAfter != null && urlBefore != urlAfter),
      urlBefore: urlBefore,
      urlAfter: urlAfter,
      dialogOpened: dialogOpened,
      downloadStarted: observed['downloadStarted'] == true,
      domChanged:
          observed['domChanged'] == true || titleBefore != titleAfter,
      navigationExpected: probeResult['navigationExpected'] == true,
      downloadExpected: probeResult['downloadExpected'] == true,
      defaultPrevented: observed['defaultPrevented'] == true,
    );
    final verdict = classifyBrowserClick(evidence);
    final result = <String, Object?>{
      'clickId': clickId,
      'trusted': observed['isTrusted'] == true,
      'verified': verdict.verified,
      'outcome': verdict.outcome,
      'taxonomy': verdict.taxonomy,
      'clickObserved': evidence.clickObserved,
      'stable': stable,
      'geometrySamples': samples.length,
      'rect': rect.toJson(),
      'point': <String, Object?>{
        'x': rect.centerX.round(),
        'y': rect.centerY.round(),
      },
      'target': probeResult['target'],
      'inFrame': probeResult['inFrame'],
      'urlBefore': urlBefore,
      'urlAfter': urlAfter,
      'titleBefore': titleBefore,
      'titleAfter': titleAfter,
      'dialogOpened': dialogOpened,
      'downloadStarted': evidence.downloadStarted,
      'domChanged': evidence.domChanged,
    };
    if (verdict.taxonomy == BrowserClickTaxonomy.notObserved) {
      throw StateError(
        'Browser click ${BrowserClickTaxonomy.notObserved} '
        '($clickId): no click event reached ${probeResult['target']}. '
        'Result: ${jsonEncode(result)}',
      );
    }
    return result;
  }

  int _nextClickId = 0;

  /// Probes target geometry, visibility, disabled state, link
  /// expectations, and the hit test at the tap point. The hit
  /// test runs in the element document, so same-origin iframe
  /// targets are tested in their own frame coordinates, and the
  /// covering element is named when the point is obscured.
  Future<Map<String, Object?>?> _clickProbe(
    String selector, {
    required bool scroll,
  }) async {
    final raw = await controller.runJavaScriptReturningResult('''
JSON.stringify((function() {
  const el = ${_resolverScript(selector)};
  if (!el) return { found: false };
  if (${scroll ? 'true' : 'false'}) {
    el.scrollIntoView({ block: 'center' });
  }
  const doc = el.ownerDocument;
  const rect = el.getBoundingClientRect();
  const style = doc.defaultView.getComputedStyle(el);
  const visible = rect.width > 0 && rect.height > 0 &&
    style.display !== 'none' && style.visibility !== 'hidden' &&
    Number(style.opacity || 1) > 0;
  function describe(node) {
    if (!node || !node.tagName) return 'unknown element';
    let text = node.tagName.toLowerCase();
    if (node.id) text += '#' + node.id;
    const cls = String(node.className || '').trim().split(/\\s+/)
      .filter(Boolean).slice(0, 3).join('.');
    if (cls) text += '.' + cls;
    const label = node.getAttribute && (node.getAttribute('aria-label') ||
      node.getAttribute('title') || '');
    if (label) text += ' "' + String(label).slice(0, 60) + '"';
    return text;
  }
  const pointX = rect.left + rect.width / 2;
  const pointY = rect.top + rect.height / 2;
  let hitRelation = 'none';
  let cover = null;
  const hit = doc.elementFromPoint(pointX, pointY);
  if (hit) {
    if (hit === el) hitRelation = 'self';
    else if (el.contains(hit)) hitRelation = 'descendant';
    else if (hit.contains(el)) {
      hitRelation = el.getRootNode && el.getRootNode().host === hit
        ? 'shadowHost' : 'ancestor';
      cover = describe(hit);
    } else {
      hitRelation = 'other';
      cover = describe(hit);
    }
  }
  const anchor = el.closest ? el.closest('a[href]') : null;
  const href = anchor ? String(anchor.href || '') : '';
  const downloadExpected = !!anchor &&
    (anchor.hasAttribute('download') ||
      href.startsWith('blob:') || href.startsWith('data:'));
  const navigationExpected = !!anchor && !downloadExpected &&
    (href.startsWith('http://') || href.startsWith('https://')) &&
    !href.endsWith('#') &&
    anchor.getAttribute('target') !== '_blank';
  return {
    found: true,
    left: rect.left, top: rect.top,
    width: rect.width, height: rect.height,
    visible: visible,
    disabled: !!el.disabled ||
      el.getAttribute('aria-disabled') === 'true',
    target: describe(el),
    inFrame: doc !== document,
    hitRelation: hitRelation,
    cover: cover,
    navigationExpected: navigationExpected,
    downloadExpected: downloadExpected
  };
})())
''');
    return _decodeClickJson(raw);
  }

  /// Arms the capture phase click observer in the top document and
  /// the target document before dispatch. Records whether the
  /// click reached the target, the isTrusted value the page saw,
  /// defaultPrevented after handlers run, download signals, and
  /// DOM mutations.
  Future<void> _armClickObserver(String clickId, String selector) async {
    await controller.runJavaScript('''
(function() {
  const el = ${_resolverScript(selector)};
  const store = window.__operitClickProbes ||
    (window.__operitClickProbes = {});
  const state = {
    clickObserved: false, isTrusted: false,
    defaultPrevented: false, downloadStarted: false,
    domChanged: false, events: []
  };
  store[${jsonEncode(clickId)}] = state;
  if (!el) return;
  const docs = [document];
  if (el.ownerDocument !== document) docs.push(el.ownerDocument);
  for (const doc of docs) {
    for (const type of ['click', 'contextmenu', 'dblclick']) {
      doc.addEventListener(type, function(event) {
        const path = event.composedPath ? event.composedPath() : [];
        if (event.target !== el && !path.includes(el)) return;
        state.clickObserved = true;
        state.isTrusted = !!event.isTrusted;
        state.events.push(type);
        const anchor = el.closest ? el.closest('a[href]') : null;
        if (anchor && (anchor.hasAttribute('download') ||
            String(anchor.href).startsWith('blob:') ||
            String(anchor.href).startsWith('data:'))) {
          state.downloadStarted = true;
        }
        setTimeout(function() {
          state.defaultPrevented = !!event.defaultPrevented;
          if (state.defaultPrevented) state.downloadStarted = false;
        }, 0);
      }, true);
    }
    try {
      const observer = new MutationObserver(function() {
        state.domChanged = true;
      });
      observer.observe(doc.documentElement, {
        childList: true, subtree: true, attributes: true,
        characterData: true
      });
      setTimeout(function() { observer.disconnect(); }, 5000);
    } catch (error) {}
  }
})()
''');
  }

  /// Reads the capture observer state. Returns null when the page
  /// navigated and the probe store is gone, which the caller
  /// treats as navigation evidence through the URL change.
  Future<Map<String, Object?>?> _collectClickObserver(
    String clickId,
  ) async {
    try {
      final raw = await controller.runJavaScriptReturningResult('''
JSON.stringify((function() {
  const store = window.__operitClickProbes;
  const state = store && store[${jsonEncode(clickId)}];
  return state || null;
})())
''');
      return _decodeClickJson(raw);
    } catch (_) {
      return null;
    }
  }

  /// Decodes a JSON object result across WebView representations.
  Map<String, Object?>? _decodeClickJson(Object? raw) {
    var value = raw;
    if (value is String) {
      try {
        value = jsonDecode(value);
      } catch (_) {
        return null;
      }
    }
    if (value is Map) {
      return value.map(
        (key, item) => MapEntry(key.toString(), item as Object?),
      );
    }
    return null;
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

  /// Records one native console message with source and line.
  void addConsoleMessage(JavaScriptConsoleMessage message) {
    _captureLog.addConsoleMessage(message);
  }

  /// Console messages newest first; [level] is a severity
  /// threshold including everything above it.
  String consoleMessages({String? level}) {
    return _captureLog.consoleMessages(level: level);
  }

  /// Records one page-side fetch/XHR report, merged with native
  /// capture when both saw the request.
  void addNetworkRequest(String rawMessage) {
    _captureLog.addPageNetworkRequest(rawMessage);
  }

  /// Records one native network capture event (document,
  /// subresource, fetch, and XHR loads).
  void addNativeNetworkEvent(WebViewNetworkCaptureEvent event) {
    _captureLog.addNativeNetworkEvent(event);
  }

  /// Clears console capture for the new document, leaving a
  /// visible marker entry in the results.
  void pageStarted(String url) {
    _captureLog.pageStarted(url);
  }

  /// Network requests newest first; static assets only when
  /// [includeStatic] is true.
  String networkRequests({bool includeStatic = false}) {
    return _captureLog.networkRequests(includeStatic: includeStatic);
  }

  /// Clears captured console and network logs.
  void clearLogs() {
    _captureLog.clearLogs();
  }

  String networkRequest(int index) {
    return _captureLog.networkRequest(index);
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
    try {
      await controller.platform.setOnNetworkCapture(null);
    } catch (_) {
      // A disposed platform must not hide the rest of teardown.
    }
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
