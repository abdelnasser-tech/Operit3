import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:operit2/core/bridge/OperitRuntimeBridge.dart';
import 'package:operit2/core/link/CoreLinkCodec.dart';
import 'package:operit2/core/link/CoreLinkProtocol.dart';
import 'package:operit2/core/proxy/generated/CoreProxyClients.g.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart' as core;
import 'package:operit2/ui/features/settings/local_models/LocalServerSettingsPanel.dart';

void main() {
  testWidgets(
    'local server test connection pings Ollama, lists models, and saves the provider',
    (tester) async {
      final bridge = _Bridge();
      final httpClient = MockClient((request) async {
        if (request.url.path == '/api/version') {
          return http.Response('{"version": "0.12.3"}', 200);
        }
        if (request.url.path == '/api/tags') {
          return http.Response(
            '{"models": [{"name": "llama3.1:8b", "size": 4700000000, '
            '"modified_at": "2026-01-05T12:00:00Z", "details": '
            '{"family": "llama", "parameter_size": "8.0B", '
            '"quantization_level": "Q4_K_M"}}]}',
            200,
          );
        }
        if (request.url.path == '/api/pull') {
          return http.Response('{"status": "success"}', 200);
        }
        return http.Response('Not found', 404);
      });
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: LocalServerSettingsPanel(
                clients: GeneratedCoreProxyClients(bridge),
                httpClient: httpClient,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);

      // The form shows every option the task requires.
      expect(find.text('Server host'), findsOneWidget);
      expect(find.text('Port'), findsOneWidget);
      expect(find.text('Model'), findsOneWidget);
      expect(find.text('Context size'), findsOneWidget);
      expect(find.text('Threads'), findsOneWidget);
      expect(find.text('GPU layers'), findsOneWidget);
      expect(find.text('Timeout (seconds)'), findsOneWidget);
      expect(find.text('Auto-discover models'), findsOneWidget);
      expect(find.text('Test connection'), findsOneWidget);
      expect(find.text('Pull model'), findsOneWidget);
      expect(find.text('Delete model'), findsOneWidget);

      // Typing a model shows the can-I-run-it estimate immediately.
      await tester.enterText(
        find.byWidgetPredicate(
          (widget) =>
              widget is TextField &&
              widget.decoration?.labelText == 'Model',
        ),
        'llama3.1:8b',
      );
      await tester.pump();
      expect(find.textContaining('Can I run it?'), findsOneWidget);
      expect(
        find.textContaining('Can I run it? About 6.9 GiB'),
        findsOneWidget,
      );
      // With no VRAM or RAM entered, the verdict is "too large".
      expect(find.textContaining('Too large for this device'), findsOneWidget);

      // Test connection pings the server, lists its models, saves the
      // provider in Core, adds the model, and runs the chat test.
      await tester.ensureVisible(find.text('Test connection'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Test connection'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.textContaining('Ollama 0.12.3'), findsOneWidget);
      expect(find.textContaining('Chat test passed'), findsOneWidget);
      expect(find.text('Models on this server'), findsOneWidget);
      expect(find.text('llama3.1:8b'), findsWidgets);
      expect(bridge.createdProviderId, 'ollama-provider-id');
      expect(bridge.createdModels, contains('llama3.1:8b'));
      expect(bridge.testedConnections, contains('llama3.1:8b'));
      expect(
        find.textContaining('Pick its model in the chat model picker'),
        findsOneWidget,
      );

      // Pull downloads the model on the server and refreshes the list.
      await tester.ensureVisible(find.text('Pull model'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Pull model'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.textContaining('Pulled llama3.1:8b'), findsOneWidget);
    },
  );

  testWidgets(
    'local server test connection reports an unreachable server plainly',
    (tester) async {
      final bridge = _Bridge();
      final httpClient = MockClient((request) async {
        throw http.ClientException('Connection refused', request.url);
      });
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: LocalServerSettingsPanel(
                clients: GeneratedCoreProxyClients(bridge),
                httpClient: httpClient,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Test connection'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.textContaining('unreachable'), findsOneWidget);
      expect(bridge.createdProviderId, isNull);
    },
  );

  testWidgets(
    'generic local server lists models through v1 models',
    (tester) async {
      final bridge = _Bridge();
      final httpClient = MockClient((request) async {
        if (request.url.path == '/v1/models') {
          return http.Response(
            '{"data": [{"id": "local-model"}, {"id": "local-model"}]}',
            200,
          );
        }
        return http.Response('Not found', 404);
      });
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: LocalServerSettingsPanel(
                clients: GeneratedCoreProxyClients(bridge),
                httpClient: httpClient,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      // Switch the server kind to LM Studio.
      await tester.tap(find.text('Ollama'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('LM Studio').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Test connection'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.textContaining('LM Studio at'), findsOneWidget);
      expect(find.text('local-model'), findsWidgets);
    },
  );
}

class _Bridge extends OperitRuntimeBridge {
  final List<Map<String, Object?>> providers = <Map<String, Object?>>[];
  String? createdProviderId;
  final List<String> createdModels = <String>[];
  final List<String> testedConnections = <String>[];

  Map<String, Object?> _providerJson(String id) {
    return <String, Object?>{
      'id': id,
      'name': 'Ollama',
      'providerTypeId': 'OLLAMA',
      'providerType': 'OLLAMA',
      'endpoint': 'http://localhost:11434/v1/chat/completions',
      'apiKey': '',
      'useMultipleApiKeys': false,
      'apiKeyPool': <Object?>[],
      'currentKeyIndex': 0,
      'keyRotationMode': 'ROUND_ROBIN',
      'customHeaders': '{}',
      'requestLimitPerMinute': 0,
      'maxConcurrentRequests': 0,
      'models': <Object?>[],
    };
  }

  @override
  Future<Uint8List> callBytes(CoreCallRequest request) async {
    final Object? result;
    switch (request.methodName) {
      case 'getProviderProfiles':
        result = providers;
      case 'createProvider':
        createdProviderId = 'ollama-provider-id';
        providers.add(_providerJson(createdProviderId!));
        result = createdProviderId;
      case 'createProviderModel':
        final args = request.args as Map;
        createdModels.add(args['modelId'] as String);
        result = args['modelId'];
      case 'test_model_connection':
        final args = request.args as Map;
        testedConnections.add(args['model_id'] as String);
        result = core.ModelConnectionTestReport(
          providerId: args['provider_id'] as String,
          modelId: args['model_id'] as String,
          providerName: 'Ollama',
          providerType: 'OLLAMA',
          success: true,
          items: const <core
              .CoreOperitProvidersChatLlmproviderModelConfigConnectionTesterModelConnectionTestItem>[
            core.CoreOperitProvidersChatLlmproviderModelConfigConnectionTesterModelConnectionTestItem(
              type: core.ModelConnectionTestType.chat,
              success: true,
              outcome: core.ModelConnectionTestOutcome.passed,
              error: null,
            ),
          ],
        ).toJson();
      default:
        throw UnsupportedError('Unexpected call: ${request.methodName}');
    }
    return encodeCoreLink({'Ok': result});
  }

  @override
  Future<CorePushSink> push(CorePushRequest request) async {
    throw UnsupportedError('unused');
  }

  @override
  Future<CoreEvent> watchSnapshot(CoreWatchRequest request) =>
      throw UnsupportedError('unused');

  @override
  Stream<CoreEvent> watchStream(CoreWatchRequest request) =>
      const Stream.empty();
}
