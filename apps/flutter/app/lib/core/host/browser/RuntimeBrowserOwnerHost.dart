// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:operit2/core/browser/BrowserAutomationBridge.dart';
import 'package:operit2/core/browser/BrowserAutomationModels.dart';
import 'package:operit2/core/host/browser/RuntimeBrowserOwnerSurfaceHost.dart';
import 'package:webview_all/webview_all.dart';
import 'package:operit2/l10n/AppLocalization.dart';

import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserExternalNavigationDialog.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/chrome/WorkspaceBrowserJavaScriptDialogs.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/permissions/WorkspaceBrowserPermissionDialog.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/tabs/WorkspaceBrowserTabModels.dart';

import 'BrowserScreenshot.dart';
import 'RuntimeBrowserAutomationController.dart';
import 'RuntimeBrowserOwner.dart';
import 'RuntimeBrowserExternalNavigation.dart';
import 'RuntimeBrowserSessionRegistry.dart';
import '../../web_visit/RuntimeWebVisitRegistry.dart';
import '../../web_visit/WebVisitBridge.dart';
import '../../web_visit/WebVisitModels.dart';

class RuntimeBrowserOwnerHost extends StatefulWidget {
  const RuntimeBrowserOwnerHost({
    super.key,
    required this.child,
    this.bridge = const BrowserAutomationBridge(),
    this.enabled = true,
  });

  final Widget child;
  final BrowserAutomationBridge bridge;
  final bool enabled;

  /// Creates the browser automation host state.
  @override
  State<RuntimeBrowserOwnerHost> createState() =>
      _RuntimeBrowserOwnerHostState();
}

class _RuntimeBrowserOwnerHostState extends State<RuntimeBrowserOwnerHost> {
  final RuntimeBrowserSessionRegistry _registry =
      RuntimeBrowserSessionRegistry.instance;
  final RuntimeBrowserOwner _browserSessionStore = RuntimeBrowserOwner.instance;
  void Function()? _disposeBridgeHandler;
  void Function()? _disposeWebVisitHandler;
  late final _externalNavigation = RuntimeBrowserExternalNavigation(
    confirm: (url) async =>
        mounted &&
        await showWorkspaceBrowserExternalNavigationDialog(context, url),
    failed: (url, error) async {
      if (!mounted) return;
      final l10n = context.l10n;
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(l10n.openExternalApplication),
          content: SingleChildScrollView(
            child: Text(l10n.browserExternalNavigationFailed),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: Text(l10n.close),
            ),
          ],
        ),
      );
    },
  );

  /// Enables browser automation only when runtime services are ready.
  @override
  void initState() {
    super.initState();
    if (widget.enabled) {
      _enable();
    }
  }

  /// Synchronizes browser automation when runtime readiness changes.
  @override
  void didUpdateWidget(covariant RuntimeBrowserOwnerHost oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.enabled == widget.enabled &&
        oldWidget.bridge == widget.bridge) {
      return;
    }
    _disable();
    if (widget.enabled) {
      _enable();
    }
  }

  /// Attaches owner WebView prompts after inherited widgets are available.
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _attachOwnerUi();
  }

  /// Releases the browser automation bridge handler.
  @override
  void dispose() {
    _browserSessionStore.detachOwnerUi(this);
    _disable();
    super.dispose();
  }

  /// Loads browser stores and registers the automation bridge handler.
  void _enable() {
    if (_disposeBridgeHandler != null) {
      return;
    }
    unawaited(_browserSessionStore.ensureLoaded());
    RuntimeWebVisitRegistry.instance.attachHost(
      WebViewPlatform.instance?.webVisitHost,
    );
    _attachOwnerUi();
    _disposeBridgeHandler = widget.bridge.registerHandler(_handleRequest);
    _disposeWebVisitHandler = const WebVisitBridge().registerHandler((
      request,
    ) async {
      try {
        return await RuntimeWebVisitRegistry.instance.visitWeb(request);
      } catch (error) {
        return WebVisitResponse(
          requestId: request.requestId,
          success: false,
          error: error.toString(),
        );
      }
    });
  }

  /// Connects runtime-owner WebView prompts to this application host.
  void _attachOwnerUi() {
    _browserSessionStore.attachOwnerUi(
      owner: this,
      delegate: RuntimeBrowserOwnerUiDelegate(
        showAlertDialog: (request, dismissed) {
          return showWorkspaceBrowserAlertDialog(context, request, dismissed);
        },
        showConfirmDialog: (request, dismissed) {
          return showWorkspaceBrowserConfirmDialog(context, request, dismissed);
        },
        showPromptDialog: (request, dismissed) {
          return showWorkspaceBrowserPromptDialog(context, request, dismissed);
        },
        openExternalNavigation: _openExternalNavigation,
        handlePermissionRequest: _handlePermissionRequest,
      ),
    );
  }

  /// Confirms and opens a non-WebView navigation in the owner application.
  Future<void> _openExternalNavigation(
    WorkspaceBrowserTabState tab,
    String url,
  ) => _externalNavigation.open(url, () async {
    if (!mounted || tab.isDisposed) {
      throw StateError('The originating browser session closed');
    }
    return tab.controller.platform.openExternalApplication(url);
  });

  /// Resolves a real owner WebView permission request in the owner application.
  Future<void> _handlePermissionRequest(
    WorkspaceBrowserTabState tab,
    WebViewPermissionRequest request,
  ) async {
    final uri = Uri.tryParse(tab.url);
    final origin = uri == null || uri.host.isEmpty
        ? tab.url
        : '${uri.scheme}://${uri.host}';
    final allowed = await showDialog<bool>(
      context: context,
      builder: (context) {
        return WorkspaceBrowserPermissionDialog(
          origin: origin,
          types: request.types,
        );
      },
    );
    if (allowed == true) {
      _browserSessionStore.permissions.record(
        origin: origin,
        types: request.types.toList(growable: false),
        allowed: true,
      );
      await request.grant();
      return;
    }
    _browserSessionStore.permissions.record(
      origin: origin,
      types: request.types.toList(growable: false),
      allowed: false,
    );
    await request.deny();
  }

  /// Unregisters the browser automation bridge handler.
  void _disable() {
    _disposeBridgeHandler?.call();
    _disposeBridgeHandler = null;
    _disposeWebVisitHandler?.call();
    _disposeWebVisitHandler = null;
  }

  /// Returns browser action results, reporting unexpected failures to Flutter.
  Future<BrowserAutomationResponse> _handleRequest(
    BrowserAutomationRequest request,
  ) async {
    try {
      final controller = _registry.activeController;
      final result =
          controller != null && _dialogOpeningTools.contains(request.toolName)
          ? await controller.dialogs.observe(() => _execute(request))
          : controller == null && request.toolName == 'browser_navigate'
          ? await _observeNewBrowser(() => _execute(request))
          : await _execute(request);
      return BrowserAutomationResponse(
        requestId: request.requestId,
        success: true,
        result: result,
      );
    } catch (error, stackTrace) {
      if (error is! UnsupportedError) {
        FlutterError.reportError(
          FlutterErrorDetails(
            exception: error,
            stack: stackTrace,
            library: 'workspace browser automation host',
            context: ErrorDescription('executing ${request.toolName}'),
          ),
        );
      }
      return BrowserAutomationResponse(
        requestId: request.requestId,
        success: false,
        result: '',
        error: error.toString(),
      );
    }
  }

  static const Set<String> _dialogOpeningTools = <String>{
    'browser_navigate',
    'browser_navigate_back',
    'browser_click',
    'browser_type',
    'browser_hover',
    'browser_drag',
    'browser_fill_form',
    'browser_press_key',
    'browser_select_option',
    'browser_evaluate',
    'browser_run_code',
  };

  /// Observes the newly registered session while its initial page is loading.
  Future<String> _observeNewBrowser(Future<String> Function() start) async {
    final action = Completer<String>();
    final observed = Completer<String>();
    var attached = false;
    void attach() {
      final controller = _registry.activeController;
      if (controller == null || attached) return;
      attached = true;
      controller.dialogs
          .observe(() => action.future)
          .then(observed.complete, onError: observed.completeError);
    }

    _registry.addListener(attach);
    Future.sync(start).then(action.complete, onError: action.completeError);
    attach();
    try {
      return await Future.any(<Future<String>>[action.future, observed.future]);
    } finally {
      _registry.removeListener(attach);
    }
  }

  Future<String> _execute(BrowserAutomationRequest request) async {
    final params = request.parameters;
    switch (request.toolName) {
      case 'browser_navigate':
        final url = _required(params, 'url');
        if (_registry.activeController == null) {
          await _registry.openBrowserTab(url: url);
          await _registry.waitForSession(timeout: const Duration(seconds: 30));
          return jsonEncode(<String, Object?>{'url': url});
        }
        await _registry.navigate(url);
        return jsonEncode(<String, Object?>{'url': url});
      case 'browser_navigate_back':
        await _registry.navigateBack();
        return 'OK';
      case 'browser_close':
        _registry.closeActiveTab();
        return 'OK';
      case 'browser_close_all':
        _registry.closeAllTabs();
        return 'OK';
      case 'browser_tabs':
        return _handleTabs(request);
      case 'browser_snapshot':
        final controller = _controller(request);
        return _stringify(
          await controller.snapshot(
            selector: _optional(params, 'selector'),
            depth: int.tryParse(_optional(params, 'depth') ?? ''),
          ),
        );
      case 'browser_console_messages':
        final controller = _controller(request);
        return controller.consoleMessages(level: _optional(params, 'level'));
      case 'browser_network_requests':
        final controller = _controller(request);
        return controller.networkRequests(
          includeStatic: _boolParam(params, 'includeStatic'),
        );
      case 'browser_clear_logs':
        _controller(request).clearLogs();
        return 'OK';
      case 'browser_click':
        final controller = _controller(request);
        final clickResult = await controller.click(
          _target(params),
          doubleClick: _boolParam(params, 'doubleClick'),
          button: _optional(params, 'button') ?? 'left',
          modifiers: _stringListOrEmpty(params['modifiers']),
        );
        // Page state stays top level for compatibility; click
        // verification fields ride alongside it so click and act
        // results both carry clickId, outcome, and trusted.
        final state =
            jsonDecode(await _pageState(controller)) as Map<String, Object?>;
        return jsonEncode(<String, Object?>{
          ...state,
          'clickId': clickResult['clickId'],
          'outcome': clickResult['outcome'],
          'taxonomy': clickResult['taxonomy'],
          'trusted': clickResult['trusted'],
          'verified': clickResult['verified'],
          'click': clickResult,
        });
      case 'browser_type':
        final controller = _controller(request);
        await controller.type(
          _target(params),
          _required(params, 'text'),
          slowly: _boolParam(params, 'slowly'),
        );
        if (_boolParam(params, 'submit')) {
          await controller.pressKey('Enter');
        }
        return _pageState(controller);
      case 'browser_hover':
        final controller = _controller(request);
        await controller.hover(_target(params));
        return 'OK';
      case 'browser_drag':
        final controller = _controller(request);
        await controller.drag(
          _required(params, 'startRef'),
          _required(params, 'endRef'),
        );
        return 'OK';
      case 'browser_fill_form':
        final controller = _controller(request);
        await controller.fillForm(_formFields(_required(params, 'fields')));
        return 'OK';
      case 'browser_press_key':
        final controller = _controller(request);
        await controller.pressKey(_required(params, 'key'));
        return 'OK';
      case 'browser_select_option':
        final controller = _controller(request);
        await controller.selectOption(
          _required(params, 'ref'),
          _stringList(_required(params, 'values')),
        );
        return 'OK';
      case 'browser_evaluate':
        final controller = _controller(request);
        return _stringify(
          await controller.evaluateFunction(
            _required(params, 'function'),
            selector: _optional(params, 'ref'),
          ),
        );
      case 'browser_run_code':
        final controller = _controller(request);
        return _stringify(await controller.runCode(_required(params, 'code')));
      case 'browser_wait_for':
        return _handleWaitFor(request);
      case 'browser_file_upload':
        await _controller(request).fileUpload(_required(params, 'files'));
        return 'OK';
      case 'browser_resize':
        final width = double.parse(_required(params, 'width'));
        final height = double.parse(_required(params, 'height'));
        if (width <= 0 || height <= 0) {
          throw StateError('browser_resize width and height must be positive');
        }
        final resizeResult = await _controller(
          request,
        ).resizeViewport(Size(width, height));
        return jsonEncode(resizeResult);
      case 'browser_dialog':
        final controller = _controller(request);
        if (!controller
            .controller
            .platform
            .supportsAsynchronousJavaScriptDialogs) {
          throw UnsupportedError(
            'This browser host cannot control page dialogs asynchronously',
          );
        }
        return controller.dialogs.dialog(
          action: _required(params, 'action'),
          promptText: params['promptText'],
        );
      case 'browser_navigate_forward':
        await _registry.navigateForward();
        return _pageState(_controller(request));
      case 'browser_reload':
        await _registry.reload();
        return _pageState(_controller(request));
      case 'browser_stop':
        await _registry.stop();
        return _pageState(_controller(request));
      case 'browser_scroll':
        final controller = _controller(request);
        await controller.scrollBy(
          int.tryParse(_optional(params, 'x') ?? '') ?? 0,
          int.tryParse(_optional(params, 'y') ?? '') ?? 600,
        );
        return _pageState(controller);
      case 'browser_status':
        final state =
            jsonDecode(await _pageState(_controller(request)))
                as Map<String, Object?>;
        return jsonEncode(<String, Object?>{
          ...state,
          ..._browserSessionStore.userAgentStatus(),
        });
      case 'browser_desktop_mode':
        return _handleDesktopMode(request);
      case 'browser_set_user_agent':
        return _handleSetUserAgent(request);
      case 'browser_extract':
        final controller = _controller(request);
        return _stringify(
          await controller.extract(
            maxChars:
                int.tryParse(_optional(params, 'maxChars') ?? '') ?? 20000,
          ),
        );
      case 'browser_downloads':
        return _registry.downloadSnapshot();
      case 'browser_take_screenshot':
        return _takeScreenshot(request);
    }
    throw StateError('Unknown browser automation tool: ${request.toolName}');
  }

  /// Captures the viewport, an element, or the full page.
  ///
  /// Geometry is resolved in the page before any capture, then
  /// viewport strips are stitched with scroll restored afterwards.
  /// The result JSON carries the data URI plus dimensions, actual
  /// type, and fullPage or element flags. JPEG requests encode real
  /// JPEG bytes at the requested quality, verified by magic bytes
  /// in the screenshot helper, never PNG bytes under a jpeg label.
  Future<String> _takeScreenshot(BrowserAutomationRequest request) async {
    final params = request.parameters;
    final controller = _controller(request);
    final qualityText = _optional(params, 'quality');
    final quality = qualityText == null
        ? browserScreenshotDefaultJpegQuality
        : int.tryParse(qualityText) ??
              (throw ArgumentError(
                'Screenshot quality must be an integer 1 to 100: '
                '$qualityText',
              ));
    final result = await captureBrowserScreenshot(
      evaluate: controller.evaluate,
      captureViewport: () => controller.controller.platform
          .captureScreenshot(),
      type: _optional(params, 'type') ?? 'png',
      quality: quality,
      ref: _optional(params, 'ref'),
      selector: _optional(params, 'selector'),
      fullPage: _boolParam(params, 'fullPage'),
    );
    return jsonEncode(result.toJson());
  }

  Future<String> _handleTabs(BrowserAutomationRequest request) async {
    final params = request.parameters;
    final action = _required(params, 'action');
    switch (action) {
      case 'list':
        return jsonEncode(_registry.listTabs());
      case 'create':
        final url = _optional(params, 'url');
        await _registry.openBrowserTab(url: url);
        await _registry.waitForSession(timeout: const Duration(seconds: 30));
        return jsonEncode(_registry.listTabs());
      case 'select':
        final index = _intParam(params, 'index');
        final tabs = _registry.listTabs();
        final tab = tabs[index];
        _registry.selectTab(tab['sessionId'] as String);
        return jsonEncode(tab);
      case 'close':
        final indexText = _optional(params, 'index');
        if (indexText == null) {
          _registry.closeActiveTab();
          return 'OK';
        }
        final index = int.parse(indexText);
        final tabs = _registry.listTabs();
        final tab = tabs[index];
        _registry.closeTab(tab['sessionId'] as String);
        return 'OK';
    }
    throw StateError('Unsupported browser tab action: $action');
  }

  Future<String> _handleWaitFor(BrowserAutomationRequest request) async {
    final params = request.parameters;
    final text = _optional(params, 'text');
    final textGone = _optional(params, 'textGone');
    final selector = _optional(params, 'selector');
    final urlContains =
        _optional(params, 'urlContains') ?? _optional(params, 'url_contains');
    final networkIdle = _boolParam(params, 'networkIdle');
    final hasCondition =
        text != null ||
        textGone != null ||
        selector != null ||
        urlContains != null ||
        networkIdle;
    final timeText = _optional(params, 'time');
    if (!hasCondition) {
      if (timeText == null) {
        throw StateError(
          'time, text, textGone, selector, urlContains, or '
          'networkIdle is required',
        );
      }
      final seconds = double.parse(timeText).clamp(0, 30);
      await Future<void>.delayed(
        Duration(milliseconds: (seconds * 1000).round()),
      );
      return 'OK';
    }
    final controller = _controller(request);
    final timeoutSeconds =
        (double.tryParse(_optional(params, 'timeout') ?? '') ?? 15).clamp(
          1,
          60,
        );
    final matched = await controller.waitForCondition(
      text: text,
      textGone: textGone,
      selector: selector,
      urlContains: urlContains,
      networkIdle: networkIdle,
      timeout: Duration(milliseconds: (timeoutSeconds * 1000).round()),
    );
    if (!matched) {
      final wanted = <String>[
        if (text != null) 'text: $text',
        if (textGone != null) 'text to disappear: $textGone',
        if (selector != null) 'selector $selector',
        if (urlContains != null) 'url containing $urlContains',
        if (networkIdle) 'network idle',
      ].join(', ');
      throw StateError(
        'browser_wait_for timed out after ${timeoutSeconds.round()}s '
        'waiting for $wanted',
      );
    }
    return _pageState(controller);
  }

  /// Action result with page state instead of a bare OK, so the
  /// agent sees where the action landed without re-snapshotting.
  Future<String> _pageState(RuntimeBrowserAutomationController controller) {
    return controller.pageState();
  }

  List<String> _stringListOrEmpty(String? raw) {
    if (raw == null || raw.trim().isEmpty) return const <String>[];
    try {
      return _stringList(raw);
    } catch (_) {
      return raw
          .split(',')
          .map((item) => item.trim())
          .where((item) => item.isNotEmpty)
          .toList(growable: false);
    }
  }

  RuntimeBrowserAutomationController _controller(
    BrowserAutomationRequest request,
  ) {
    final controller = _registry.activeController;
    if (controller == null) {
      throw StateError('No active browser session');
    }
    return controller;
  }

  String _required(Map<String, String> params, String name) {
    final value = params[name]?.trim();
    if (value == null || value.isEmpty) {
      throw StateError('Missing parameter: $name');
    }
    return value;
  }

  String? _optional(Map<String, String> params, String name) {
    final value = params[name]?.trim();
    if (value == null || value.isEmpty) {
      return null;
    }
    return value;
  }

  String _target(Map<String, String> params) {
    final ref = _optional(params, 'ref');
    if (ref != null) {
      return ref;
    }
    final selector = _optional(params, 'selector');
    if (selector != null) {
      return selector;
    }
    throw StateError('ref or selector is required');
  }

  int _intParam(Map<String, String> params, String name) {
    return int.parse(_required(params, name));
  }

  bool _boolParam(Map<String, String> params, String name) {
    final value = _optional(params, name);
    return value == 'true' || value == '1';
  }

  /// Strict optional boolean for the UA tools: absent means use
  /// the setting, anything but true, false, 1, or 0 is a named
  /// error instead of silent coercion.
  bool? _strictBoolParam(Map<String, String> params, String name) {
    final value = _optional(params, name);
    if (value == null) return null;
    if (value == 'true' || value == '1') return true;
    if (value == 'false' || value == '0') return false;
    throw ArgumentError('$name must be true or false, got: $value');
  }

  bool _globalScopeParam(Map<String, String> params) {
    final scope = _optional(params, 'scope') ?? 'tab';
    if (scope == 'tab') return false;
    if (scope == 'global') return true;
    throw ArgumentError('scope must be tab or global, got: $scope');
  }

  Future<String> _handleDesktopMode(BrowserAutomationRequest request) async {
    final params = request.parameters;
    final action = _required(params, 'action');
    if (action == 'status') {
      _controller(request);
      return jsonEncode(<String, Object?>{
        'success': true,
        'action': 'status',
        ..._browserSessionStore.userAgentStatus(),
      });
    }
    if (action != 'enable' && action != 'disable') {
      throw ArgumentError(
        'action must be enable, disable, or status, got: $action',
      );
    }
    final result = await _browserSessionStore.applyDesktopMode(
      enabled: action == 'enable',
      global: _globalScopeParam(params),
      reload: _strictBoolParam(params, 'reload'),
    );
    return jsonEncode(result);
  }

  Future<String> _handleSetUserAgent(
    BrowserAutomationRequest request,
  ) async {
    final params = request.parameters;
    final action = _required(params, 'action');
    if (action == 'status') {
      _controller(request);
      return jsonEncode(<String, Object?>{
        'success': true,
        'action': 'status',
        ..._browserSessionStore.userAgentStatus(),
      });
    }
    if (action != 'set' && action != 'preset' && action != 'clear') {
      throw ArgumentError(
        'action must be set, preset, clear, or status, got: $action',
      );
    }
    // Raw value, not trimmed: validation must see the exact
    // string so leading or trailing whitespace is rejected by
    // name instead of silently coerced.
    final custom = action == 'set' ? params['userAgent'] : null;
    if (action == 'set' && custom == null) {
      throw ArgumentError('userAgent is required when action is set');
    }
    final preset = action == 'preset' ? _optional(params, 'preset') : null;
    if (action == 'preset' && preset == null) {
      throw ArgumentError(
        'preset is required when action is preset: desktop, '
        'mobile, or system',
      );
    }
    final result = await _browserSessionStore.applyUserAgent(
      custom: custom,
      preset: preset,
      clear: action == 'clear',
      global: _globalScopeParam(params),
      reload: _strictBoolParam(params, 'reload'),
    );
    return jsonEncode(result);
  }

  List<String> _stringList(String raw) {
    final value = jsonDecode(raw) as List<Object?>;
    return value.map((item) => item as String).toList(growable: false);
  }

  Map<String, String> _formFields(String raw) {
    final value = jsonDecode(raw) as List<Object?>;
    return <String, String>{
      for (final item in value.cast<Map<String, Object?>>())
        _fieldTarget(item): _fieldValue(item),
    };
  }

  String _fieldTarget(Map<String, Object?> field) {
    final ref = field['ref'];
    if (ref is String && ref.trim().isNotEmpty) {
      return ref.trim();
    }
    final selector = field['selector'];
    if (selector is String && selector.trim().isNotEmpty) {
      return selector.trim();
    }
    throw StateError('Form field is missing ref or selector');
  }

  String _fieldValue(Map<String, Object?> field) {
    final value = field['value'];
    if (value is String) {
      return value;
    }
    return jsonEncode(value);
  }

  String _stringify(Object? value) {
    if (value is String) {
      return value;
    }
    return jsonEncode(value);
  }

  @override
  Widget build(BuildContext context) {
    return RuntimeBrowserOwnerSurfaceHost(child: widget.child);
  }
}
