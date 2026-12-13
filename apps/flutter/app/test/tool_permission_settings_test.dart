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

  Future<void> pumpPanel(
    WidgetTester tester,
    _ToolPermissionBridge bridge,
  ) async {
    tester.view.physicalSize = const Size(900, 2600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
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

  Future<void> finish(WidgetTester tester) async {
    // Let any snackbar expire so no timer is left pending.
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  }

  Future<void> tapKey(WidgetTester tester, String key) async {
    await tester.tap(find.byKey(ValueKey(key)));
    await tester.pumpAndSettle();
  }

  testWidgets('lists every tool with its stored permission', (tester) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    expect(find.text('write_file'), findsOneWidget);
    expect(find.text('read_file'), findsOneWidget);
    expect(find.text('execute_cli_command'), findsOneWidget);
    expect(find.text('clock_probe:get_current_date'), findsOneWidget);
    expect(find.text('clock_probe:get_current_weekday'), findsOneWidget);
    expect(find.textContaining('Global mode: Read only'), findsOneWidget);
    // write_file, both clock_probe tools, and other_pkg:lookup carry a
    // stored override; the rest follow the global mode.
    expect(find.text('Override'), findsNWidgets(4));
    expect(find.text('Global mode'), findsWidgets);
    expect(find.text('Choose one option for all'), findsOneWidget);
    expect(find.text('Allow all'), findsOneWidget);
    expect(find.text('Ask all'), findsOneWidget);
    expect(find.text('Forbid all'), findsOneWidget);
    expect(find.text('Clear overrides (use global mode)'), findsOneWidget);
    expect(
      find.text('Scope: all tools, 8 tools, 4 with an override now.'),
      findsOneWidget,
    );
    await finish(tester);
  });

  testWidgets('changing a tool permission calls Core once per change', (
    tester,
  ) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    final row = find.byKey(const ValueKey('tool-permission-read_file'));
    await tester.tap(find.descendant(of: row, matching: find.text('Allow')));
    await tester.pumpAndSettle();

    expect(bridge.setCalls, [
      {'toolName': 'read_file', 'permission': 'Allow'},
    ]);
    expect(bridge.overrides['read_file'], 'Allow');
    await finish(tester);
  });

  testWidgets('search filters the tool list', (tester) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    await tester.enterText(find.byType(TextField), 'write');
    await tester.pumpAndSettle();

    expect(find.text('write_file'), findsOneWidget);
    expect(find.text('read_file'), findsNothing);
    await finish(tester);
  });

  testWidgets(
    'allow all applies to search results only, then a per-tool change wins',
    (tester) async {
      final bridge = _ToolPermissionBridge();
      await pumpPanel(tester, bridge);

      await tester.enterText(find.byType(TextField), 'file');
      await tester.pumpAndSettle();
      await tapKey(tester, 'tool-permission-scope-search');
      expect(
        find.text(
          'Scope: the search results, 2 tools, 1 with an override now.',
        ),
        findsOneWidget,
      );
      await tapKey(tester, 'tool-permission-allow-all');

      expect(bridge.saveCalls, hasLength(1));
      expect(bridge.overrides, <String, String>{
        'write_file': 'Allow',
        'read_file': 'Allow',
        'clock_probe:get_current_date': 'Allow',
        'clock_probe:get_current_time': 'Forbid',
        'other_pkg:lookup': 'Ask',
      });
      expect(
        find.text('Allow set for 2 tools in the search results. 2 changed.'),
        findsOneWidget,
      );

      // A per-tool change after the bulk action wins for that tool and
      // leaves the other bulk result in place.
      final row = find.byKey(const ValueKey('tool-permission-write_file'));
      await tester.tap(find.descendant(of: row, matching: find.text('Forbid')));
      await tester.pumpAndSettle();
      expect(bridge.overrides['write_file'], 'Forbid');
      expect(bridge.overrides['read_file'], 'Allow');
      await finish(tester);
    },
  );

  testWidgets('ask all applies to one category only', (tester) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    await tapKey(tester, 'tool-permission-scope-category');
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Files (2)').last);
    await tester.pumpAndSettle();
    expect(
      find.text('Scope: category Files, 2 tools, 1 with an override now.'),
      findsOneWidget,
    );
    await tapKey(tester, 'tool-permission-ask-all');

    expect(bridge.overrides['write_file'], 'Ask');
    expect(bridge.overrides['read_file'], 'Ask');
    expect(bridge.overrides['clock_probe:get_current_time'], 'Forbid');
    expect(bridge.overrides.containsKey('execute_cli_command'), isFalse);
    expect(
      find.text('Ask set for 2 tools in category Files. 2 changed.'),
      findsOneWidget,
    );
    await finish(tester);
  });

  testWidgets('allow all applies to one package only', (tester) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    await tapKey(tester, 'tool-permission-scope-package');
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('clock_probe (3)').last);
    await tester.pumpAndSettle();
    expect(
      find.text('Scope: package clock_probe, 3 tools, 2 with an override now.'),
      findsOneWidget,
    );
    await tapKey(tester, 'tool-permission-allow-all');

    expect(bridge.overrides['clock_probe:get_current_date'], 'Allow');
    expect(bridge.overrides['clock_probe:get_current_time'], 'Allow');
    expect(bridge.overrides['clock_probe:get_current_weekday'], 'Allow');
    expect(bridge.overrides['write_file'], 'Forbid');
    expect(bridge.overrides['other_pkg:lookup'], 'Ask');
    // One clock tool was already Allow, so two overrides changed.
    expect(
      find.text('Allow set for 3 tools in package clock_probe. 2 changed.'),
      findsOneWidget,
    );
    await finish(tester);
  });

  testWidgets('forbid all needs confirmation and reports changed count', (
    tester,
  ) async {
    final bridge = _ToolPermissionBridge();
    await pumpPanel(tester, bridge);

    await tapKey(tester, 'tool-permission-forbid-all');
    expect(find.text('Forbid all tools in scope?'), findsOneWidget);
    expect(bridge.saveCalls, isEmpty);

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(bridge.saveCalls, isEmpty);
    expect(bridge.overrides['read_file'], isNull);

    await tapKey(tester, 'tool-permission-forbid-all');
    await tester.tap(
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.text('Forbid all'),
      ),
    );
    await tester.pumpAndSettle();

    expect(bridge.saveCalls, hasLength(1));
    expect(bridge.overrides.values.toSet(), {'Forbid'});
    expect(bridge.overrides, hasLength(8));
    // write_file and clock_probe:get_current_time were already Forbid.
    expect(
      find.text('Forbid set for 8 tools in all tools. 6 changed.'),
      findsOneWidget,
    );
    await finish(tester);
  });

  testWidgets(
    'clear overrides returns the scope to global mode and keeps the rest',
    (tester) async {
      final bridge = _ToolPermissionBridge();
      await pumpPanel(tester, bridge);

      await tester.enterText(find.byType(TextField), 'file');
      await tester.pumpAndSettle();
      await tapKey(tester, 'tool-permission-scope-search');
      await tapKey(tester, 'tool-permission-clear-scope');

      expect(bridge.overrides.containsKey('write_file'), isFalse);
      expect(bridge.overrides['other_pkg:lookup'], 'Ask');
      expect(
        find.text(
          'Cleared overrides for 2 tools in the search results. '
          '1 changed. The global mode now applies to them.',
        ),
        findsOneWidget,
      );

      await tapKey(tester, 'tool-permission-scope-all');
      await tapKey(tester, 'tool-permission-clear-scope');
      expect(bridge.overrides, isEmpty);
      expect(
        find.text(
          'Cleared overrides for 8 tools in all tools. '
          '3 changed. The global mode now applies to them.',
        ),
        findsOneWidget,
      );
      await finish(tester);
    },
  );

  testWidgets('a failed load falls back to a retry card', (tester) async {
    final bridge = _ToolPermissionBridge()..failLoad = true;
    await pumpPanel(tester, bridge);

    expect(find.text('Could not load tool permissions'), findsOneWidget);
    expect(find.text('write_file'), findsNothing);

    bridge.failLoad = false;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(find.text('write_file'), findsOneWidget);
    await finish(tester);
  });
}

class _ToolPermissionBridge extends OperitRuntimeBridge {
  bool failLoad = false;
  final List<Map<String, Object?>> setCalls = [];
  final List<Map<String, String>> saveCalls = [];
  var resetAllCalls = 0;
  Map<String, String> overrides = <String, String>{
    'write_file': 'Forbid',
    'clock_probe:get_current_date': 'Allow',
    'clock_probe:get_current_time': 'Forbid',
    'other_pkg:lookup': 'Ask',
  };

  @override
  Future<Uint8List> callBytes(CoreCallRequest request) async {
    Object? value;
    switch (request.methodName) {
      case 'listBuiltinToolNames':
        if (failLoad) throw StateError('Core unavailable');
        value = [
          'write_file',
          'read_file',
          'execute_cli_command',
          'browser_navigate',
        ];
      case 'getPublicToolNames':
        value = [
          'write_file',
          'read_file',
          'execute_cli_command',
          'browser_navigate',
          'clock_probe:get_current_date',
          'clock_probe:get_current_time',
          'clock_probe:get_current_weekday',
          'other_pkg:lookup',
        ];
      case 'getToolPermissionOverrides':
        value = Map<String, String>.of(overrides);
      case 'getAiPermissionMode':
        value = 'ReadOnly';
      case 'setToolPermission':
        final args = Map<String, Object?>.from(request.args as Map);
        setCalls.add(args);
        overrides[args['toolName']! as String] = args['permission']! as String;
        value = null;
      case 'saveToolPermissionOverrides':
        final args = Map<String, Object?>.from(request.args as Map);
        final saved = Map<String, String>.from(args['overrides']! as Map);
        saveCalls.add(saved);
        overrides = Map<String, String>.of(saved);
        value = null;
      case 'resetToolPermissionOverrides':
        resetAllCalls++;
        overrides = <String, String>{};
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
