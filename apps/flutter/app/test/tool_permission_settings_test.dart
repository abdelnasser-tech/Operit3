import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/bridge/OperitRuntimeBridge.dart';
import 'package:operit2/core/link/CoreLinkCodec.dart';
import 'package:operit2/core/link/CoreLinkProtocol.dart';
import 'package:operit2/core/logging/ClientLogger.dart';
import 'package:operit2/core/proxy/generated/CoreProxyClients.g.dart';
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/ui/features/settings/tools/ToolPermissionSettingsPanel.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

void main() {
  setUpAll(ClientLogger.initialize);

  Future<void> pumpPanel(WidgetTester tester, _ToolPermissionBridge bridge) async {
    await tester.pumpWidget(
      OperitTheme(
        initialThemePreferenceSnapshot:
            UserPreferencesManager.defaultThemePreferenceSnapshot,
        initialThemeIsReady: false,
        unconfiguredChildEnabled: true,
        hostInteractionHostsEnabled: false,
        child: Scaffold(
          body: ToolPermissionSettingsPanel(
            clients: GeneratedCoreProxyClients(bridge),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('lists every tool with its stored permission', (tester) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    expect(find.text('write_file'), findsOneWidget);
    expect(find.text('read_file'), findsOneWidget);
    expect(find.text('execute_cli_command'), findsOneWidget);
    expect(find.text('Global mode: Read only.'), findsNothing);
    expect(find.textContaining('Global mode: Read only'), findsOneWidget);
    // write_file has a stored Forbid override, read_file has none.
    expect(find.text('Override'), findsOneWidget);
    expect(find.text('Global mode'), findsWidgets);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('changing a tool permission calls Core once per change', (
    tester,
  ) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    final row = find.byKey(const ValueKey('tool-permission-read_file'));
    await tester.tap(
      find.descendant(of: row, matching: find.text('Allow')),
    );
    await tester.pumpAndSettle();

    expect(bridge.setCalls, [
      {'toolName': 'read_file', 'permission': 'Allow'},
    ]);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('search filters the tool list', (tester) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    await tester.enterText(find.byType(TextField), 'write');
    await tester.pumpAndSettle();

    expect(find.text('write_file'), findsOneWidget);
    expect(find.text('read_file'), findsNothing);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('reset all clears every override', (tester) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    await tester.tap(find.text('Reset all'));
    await tester.pumpAndSettle();

    expect(bridge.resetAllCalls, 1);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('a failed load falls back to a retry card', (tester) async {
    final bridge = _ToolPermissionBridge()..failLoad = true;
    await pumpPanel(tester, bridge);

    expect(find.text('Could not load tool permissions'), findsOneWidget);
    expect(find.text('write_file'), findsNothing);

    bridge.failLoad = false;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(find.text('write_file'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}

class _ToolPermissionBridge extends OperitRuntimeBridge {
  bool failLoad = false;
  final List<Map<String, Object?>> setCalls = [];
  var resetAllCalls = 0;

  @override
  Future<Uint8List> callBytes(CoreCallRequest request) async {
    Object? value;
    switch (request.methodName) {
      case 'listBuiltinToolNames':
        if (failLoad) throw StateError('Core unavailable');
        value = ['write_file', 'read_file', 'execute_cli_command'];
      case 'getToolPermissionOverrides':
        value = {'write_file': 'Forbid'};
      case 'getAiPermissionMode':
        value = 'ReadOnly';
      case 'setToolPermission':
        setCalls.add(Map<String, Object?>.from(request.args as Map));
        value = null;
      case 'resetToolPermissionOverrides':
        resetAllCalls++;
        value = null;
      default:
        throw StateError('Unexpected Core call: ${request.methodName}');
    }
    return encodeCoreLink({'Ok': value});
  }

  @override
  Future<CorePushSink> push(CorePushRequest request) =>
      throw UnimplementedError();

  @override
  Stream<CoreEvent> watchStream(CoreWatchRequest request) =>
      const Stream<CoreEvent>.empty();

  @override
  Future<CoreEvent> watchSnapshot(CoreWatchRequest request) =>
      throw UnimplementedError();
}
