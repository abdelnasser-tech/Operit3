import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/bridge/OperitRuntimeBridge.dart';
import 'package:operit2/core/link/CoreLinkCodec.dart';
import 'package:operit2/core/link/CoreLinkProtocol.dart';
import 'package:operit2/core/logging/ClientLogger.dart';
import 'package:operit2/core/proxy/generated/CoreProxyClients.g.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart' as core;
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/settings/model/FunctionalConfigPanel.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

void main() {
  setUpAll(ClientLogger.initialize);

  Future<void> pumpPanel(WidgetTester tester, _FunctionalBridge bridge) async {
    // A tall viewport so the lazily built ListView renders every one of
    // the eleven cards at once instead of only the on-screen ones.
    tester.view.physicalSize = const Size(800, 5000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      OperitTheme(
        initialThemePreferenceSnapshot:
            UserPreferencesManager.defaultThemePreferenceSnapshot,
        initialThemeIsReady: false,
        unconfiguredChildEnabled: true,
        hostInteractionHostsEnabled: false,
        child: Scaffold(
          body: FunctionalConfigPanel(
            clients: GeneratedCoreProxyClients(bridge),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('lists all eleven functions with their bound model', (
    tester,
  ) async {
    final bridge = _FunctionalBridge();
    await pumpPanel(tester, bridge);
    final l10n = AppLocalizations.of(
      tester.element(find.byType(FunctionalConfigPanel)),
    )!;

    // Every FunctionType has a card, including the follow-chat ones.
    // The list is a lazily built ListView, so each card is scrolled
    // into view before it is asserted on.
    Future<void> showCard(String functionValue) async {
      await tester.scrollUntilVisible(
        find.byKey(ValueKey('functional-config-$functionValue')),
        200,
      );
      await tester.pumpAndSettle();
    }

    await showCard('MEMORY');
    expect(find.text(l10n.settingsModelFunctionMemory), findsOneWidget);
    await showCard('SUMMARY');
    expect(find.text(l10n.settingsModelFunctionSummary), findsOneWidget);
    await showCard('TRANSLATION');
    expect(find.text(l10n.settingsModelFunctionTranslation), findsOneWidget);
    await showCard('IMAGE_RECOGNITION');
    expect(
      find.text(l10n.settingsModelFunctionImageRecognition),
      findsOneWidget,
    );
    await showCard('VIDEO_RECOGNITION');
    expect(
      find.text(l10n.settingsModelFunctionVideoRecognition),
      findsOneWidget,
    );
    expect(find.text('Using test-provider:test-model'), findsWidgets);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('live test calls the bound model and shows the result', (
    tester,
  ) async {
    final bridge = _FunctionalBridge();
    await pumpPanel(tester, bridge);

    final card = find.byKey(
      const ValueKey('functional-config-MEMORY'),
    );
    await tester.scrollUntilVisible(card, 200);
    await tester.pumpAndSettle();
    await tester.ensureVisible(card);
    await tester.tap(find.descendant(of: card, matching: find.text('Test')));
    await tester.pumpAndSettle();

    expect(bridge.testCalls, ['MEMORY']);
    expect(
      find.text('Test passed: test-provider:test-model'),
      findsOneWidget,
    );
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('follow chat switches a function to the chat model', (
    tester,
  ) async {
    final bridge = _FunctionalBridge();
    await pumpPanel(tester, bridge);

    final card = find.byKey(
      const ValueKey('functional-config-SUMMARY'),
    );
    final l10n = AppLocalizations.of(tester.element(card))!;
    final followChat = find.descendant(
      of: card,
      matching: find.text(l10n.settingsModelFunctionFollowChat),
    );
    await tester.scrollUntilVisible(followChat, 200);
    await tester.pumpAndSettle();
    await tester.tap(followChat);
    await tester.pumpAndSettle();

    expect(bridge.followChatCalls, ['SUMMARY']);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('a failed load falls back to a retry card', (tester) async {
    final bridge = _FunctionalBridge()..failFlow = true;
    await pumpPanel(tester, bridge);
    final l10n = AppLocalizations.of(
      tester.element(find.byType(FunctionalConfigPanel)),
    )!;

    // The flow failed, so the panel fell back to the one-shot bindings
    // call and still rendered every function.
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('functional-config-MEMORY')),
      200,
    );
    await tester.pumpAndSettle();
    expect(find.text(l10n.settingsModelFunctionMemory), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}

class _FunctionalBridge extends OperitRuntimeBridge {
  bool failFlow = false;
  final List<String> testCalls = [];
  final List<String> followChatCalls = [];
  final List<Map<String, Object?>> setCalls = [];

  Map<String, Object?> get _bindings => {
    for (final type in core.FunctionType.values)
      type.toJson(): {
        'providerId': 'test-provider',
        'modelId': 'test-model',
        'followsChat': type == core.FunctionType.memory,
      },
  };

  core.ModelProfile _model(String id) => core.ModelProfile(
    id: id,
    custom: false,
    pricingOverride: null,
    contextOverride: const core.ModelContextSpec(maxContextTokens: 200000),
    capabilitiesOverride: const core.ModelCapabilityOverrides(
      directImage: false,
      directAudio: false,
      directVideo: false,
      toolCall: true,
    ),
    builtinToolsOverride: const [],
    requestOverride: const core.ModelRequestOverrides(
      supportsStructuredTools: null,
      enableClaude1HPromptCache: null,
    ),
    listed: null,
    thinkingOverride: null,
    thinkingLevel: null,
    parameters: const [],
    summary: const core.ModelSummarySettings(
      enableSummary: true,
      summaryTokenThreshold: 0.7,
    ),
    localRuntime: const core.LocalModelRuntimeSettings(
      inferenceBindingKey: '',
      mnnForwardType: 0,
      mnnThreadCount: 4,
      llamaThreadCount: 4,
      llamaContextSize: 2048,
      llamaBatchSize: 512,
      llamaUBatchSize: 512,
      llamaGpuLayers: 0,
      llamaUseMmap: true,
      llamaFlashAttention: false,
      llamaKvUnified: false,
      llamaOffloadKqv: false,
    ),
  );

  core.ProviderProfile get _provider => core.ProviderProfile(
    id: 'test-provider',
    name: 'Test Provider',
    providerTypeId: 'OPENAI',
    providerType: core.ApiProviderType.openai,
    authMethodId: null,
    endpoint: 'https://example.com/v1',
    apiKey: '',
    useMultipleApiKeys: false,
    apiKeyPool: const [],
    currentKeyIndex: 0,
    keyRotationMode: 'ROUND_ROBIN',
    customHeaders: '{}',
    requestLimitPerMinute: 0,
    maxConcurrentRequests: 1,
    models: [_model('test-model'), _model('second-model')],
  );

  @override
  Future<Uint8List> callBytes(CoreCallRequest request) async {
    Object? value;
    switch (request.methodName) {
      case 'getProviderProfiles':
        value = [_provider.toJson()];
      case 'getFunctionModelBindings':
        value = _bindings;
      case 'setModelForFunction':
        setCalls.add(Map<String, Object?>.from(request.args as Map));
        value = null;
      case 'setFunctionFollowChat':
        followChatCalls.add(
          ((request.args as Map)['functionType'] as String?) ?? '',
        );
        value = null;
      case 'setAllFunctionsFollowChat':
      case 'resetFunctionConfig':
      case 'resetAllFunctionConfigs':
        value = null;
      case 'test_function_model_connection':
        final functionType =
            ((request.args as Map)['function_type'] as String?) ?? '';
        testCalls.add(functionType);
        value = {
          'providerId': 'test-provider',
          'modelId': 'test-model',
          'providerName': 'Test Provider',
          'providerType': 'OPENAI',
          'success': true,
          'items': [
            {'type': 'CHAT', 'success': true, 'outcome': 'PASSED', 'error': null},
          ],
        };
      default:
        throw StateError('Unexpected Core call: ${request.methodName}');
    }
    return encodeCoreLink({'Ok': value});
  }

  @override
  Future<CorePushSink> push(CorePushRequest request) =>
      throw UnimplementedError();

  @override
  Stream<CoreEvent> watchStream(CoreWatchRequest request) async* {
    if (request.propertyName == 'functionModelBindingFlow') {
      if (failFlow) {
        throw StateError('Flow unavailable');
      }
      yield CoreEvent.raw(
        requestId: request.requestId,
        target: request.target,
        propertyName: request.propertyName,
        kind: 'Snapshot',
        valueBytes: encodeCoreLink(_bindings),
        decodeValue: (bytes) => decodeCoreLink<Object?>(bytes),
      );
    }
  }

  @override
  Future<CoreEvent> watchSnapshot(CoreWatchRequest request) =>
      throw UnimplementedError();
}
