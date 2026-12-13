import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/external_http/ExternalHttpChatSettingsPanel.dart';

Map<String, dynamic> sampleConfig() => <String, dynamic>{
  'enabled': false,
  'port': 8765,
  'bindAddress': '0.0.0.0',
  'bearerToken': '',
  'requireAuth': true,
  'agentCardPublic': true,
  'a2aEnabled': true,
  'externalChatEnabled': true,
  'webUiEnabled': true,
  'corsEnabled': false,
  'corsAllowedOrigins': '*',
  'agentName': 'Operit 3',
  'agentDescription': 'Assistant',
  'agentVersion': '2.0.0',
  'providerOrganization': 'Operit 3',
  'providerUrl': '',
  'documentationUrl': '',
  'publicBaseUrl': '',
  'skillId': 'chat',
  'skillName': 'Chat',
  'skillDescription': 'Chat skill',
  'skillTags': 'chat,assistant',
  'systemPrompt': '',
  'enableThinking': true,
  'recordTokenUsage': true,
  'historyTurns': 20,
  'maxTasks': 100,
  'taskRetentionMinutes': 60,
  'maxRequestBytes': 262144,
  'requestTimeoutSeconds': 300,
  'defaultBlocking': true,
  'allowTaskCancel': true,
};

Map<String, dynamic> sampleStatus() => <String, dynamic>{
  'running': false,
  'enabled': false,
  'boundAddress': null,
  'lastError': null,
  'requestCount': 0,
  'taskCount': 0,
  'contextCount': 0,
  'urls': <String, dynamic>{
    'webUrl': 'http://<device-ip>:8765/',
    'agentCardUrl': 'http://<device-ip>:8765/.well-known/agent-card.json',
    'a2aUrl': 'http://<device-ip>:8765/a2a',
    'chatUrl': 'http://<device-ip>:8765/api/chat',
    'openAiUrl': 'http://<device-ip>:8765/v1/chat/completions',
  },
};

void main() {
  test('validation mirrors Rust ranges', () {
    expect(validateExternalHttpConfig(sampleConfig()), isNull);
    final badPort = sampleConfig()..['port'] = 80;
    expect(validateExternalHttpConfig(badPort), contains('Port'));
    final shortToken = sampleConfig()..['bearerToken'] = 'short';
    expect(validateExternalHttpConfig(shortToken), contains('Bearer token'));
    final noSurface = sampleConfig()
      ..['enabled'] = true
      ..['a2aEnabled'] = false
      ..['externalChatEnabled'] = false
      ..['webUiEnabled'] = false;
    expect(validateExternalHttpConfig(noSurface), contains('Enable at least'));
  });

  testWidgets('panel shows every server option and saves', (tester) async {
    Map<String, dynamic>? saved;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ListView(
            children: <Widget>[
              ExternalHttpChatSettingsPanel(
                loadConfigOverride: () async => sampleConfig(),
                loadStatusOverride: () async => sampleStatus(),
                saveConfigOverride: (config) async {
                  saved = config;
                  return <String, dynamic>{
                    'config': config,
                    'status': sampleStatus(),
                  };
                },
              ),
            ],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('External HTTP Chat and A2A server'), findsOneWidget);
    expect(find.text('Enable server'), findsOneWidget);
    expect(find.text('A2A agent'), findsOneWidget);
    expect(find.text('Require bearer token'), findsOneWidget);
    expect(find.text('Bind address'), findsOneWidget);
    expect(find.text('Port'), findsOneWidget);

    await tester.ensureVisible(find.text('Save and apply'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save and apply'));
    await tester.pumpAndSettle();
    expect(saved, isNotNull);
    expect(saved!['port'], 8765);
    expect(saved!['bindAddress'], '0.0.0.0');
    expect(saved!['enabled'], false);
  });
}
