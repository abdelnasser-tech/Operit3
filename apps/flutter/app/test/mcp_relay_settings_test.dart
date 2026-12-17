import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/access_links/McpRelaySettingsPanel.dart';

Map<String, dynamic> sampleConfig() => <String, dynamic>{
  'mode': 'off',
  'port': 8770,
  'deviceId': 'device-test',
  'deviceName': 'Operit 3',
  'relayUrl': '',
  'allowPrivateRelayUrl': false,
  'hasRelayDeviceSecret': false,
  'allowRootShell': false,
  'commandTimeoutSeconds': 120,
  'maxCommandChars': 8192,
  'maxOutputBytes': 262144,
  'auditRetention': 200,
  'tokens': <dynamic>[],
};

Map<String, dynamic> sampleStatus() => <String, dynamic>{
  'running': false,
  'enabled': false,
  'mode': 'off',
  'boundAddress': null,
  'startedAtMs': null,
  'port': 8770,
  'relayConnected': false,
  'requestCount': 0,
  'lastError': null,
  'mcpUrl': '',
};

void main() {
  test('default off config validates', () {
    expect(validateMcpRelayConfig(sampleConfig()), isNull);
  });

  test('enabling a mode needs an active token', () {
    final config = sampleConfig()..['mode'] = 'loopback';
    expect(validateMcpRelayConfig(config), contains('client token'));
    config['tokens'] = <dynamic>[
      <String, dynamic>{'revoked': true},
    ];
    expect(validateMcpRelayConfig(config), contains('client token'));
    config['tokens'] = <dynamic>[
      <String, dynamic>{'revoked': false},
    ];
    expect(validateMcpRelayConfig(config), isNull);
  });

  test('relay URL rules mirror Rust', () {
    final config = sampleConfig()
      ..['mode'] = 'relay'
      ..['tokens'] = <dynamic>[
        <String, dynamic>{'revoked': false},
      ]
      ..['hasRelayDeviceSecret'] = true;
    config['relayUrl'] = 'ws://relay.example.com/device';
    expect(validateMcpRelayConfig(config), contains('wss://'));
    config['relayUrl'] = 'wss://user:pass@relay.example.com/device';
    expect(validateMcpRelayConfig(config), contains('username'));
    config['relayUrl'] = 'wss://relay.example.com/device';
    expect(validateMcpRelayConfig(config), isNull);
    config['hasRelayDeviceSecret'] = false;
    expect(validateMcpRelayConfig(config), contains('device secret'));
  });

  testWidgets('panel shows warning, modes, and token section', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SingleChildScrollView(
            child: McpRelaySettingsPanel(
              loadConfigOverride: () async => sampleConfig(),
              loadStatusOverride: () async => sampleStatus(),
              loadAuditOverride: () async => <dynamic>[],
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('External MCP relay'), findsOneWidget);
    expect(find.textContaining('SSH'), findsWidgets);
    expect(find.text('Tunnel mode'), findsOneWidget);
    expect(find.text('Client tokens'), findsOneWidget);
    expect(find.text('Audit log'), findsOneWidget);
    expect(find.textContaining('hash'), findsWidgets);
  });
}
