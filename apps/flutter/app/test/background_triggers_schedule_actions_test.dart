import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/system/BackgroundTriggersSettingsPanel.dart';

/// Dec 15, 2026: schedules could only be neutered with a DISABLED
/// prompt stub. The panel must offer true disable, enable and delete,
/// show disabled state with next fire none, and leave Scheduler-owned
/// entries to the Scheduler panel.
void main() {
  const channel = MethodChannel('operit/background_triggers');

  testWidgets('schedule disable enable delete actions reach native', (
    tester,
  ) async {
    final calls = <MethodCall>[];
    var schedules = <Map<String, Object?>>[
      <String, Object?>{
        'id': 'muse_dialogue_check',
        'enabled': true,
        'exact': true,
        'nextFireAtMillis': 1893456000000,
        'lastFiredAtMillis': 0,
      },
      <String, Object?>{
        'id': 'off_one',
        'enabled': false,
        'exact': true,
        'nextFireAtMillis': 0,
        'lastFiredAtMillis': 0,
      },
      <String, Object?>{
        'id': 'scheduler:morning',
        'enabled': true,
        'exact': true,
        'nextFireAtMillis': 1893456000000,
        'lastFiredAtMillis': 0,
      },
    ];
    final binding = TestWidgetsFlutterBinding.ensureInitialized();
    binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (
      call,
    ) async {
      calls.add(call);
      switch (call.method) {
        case 'status':
          return jsonEncode(<String, Object?>{
            'enabled': true,
            'schedules': schedules,
            'routes': <Object?>[],
            'deliveryLog': <Object?>[],
            'nextFireAtMillis': 1893456000000,
            'pendingCount': 0,
          });
        case 'disableSchedule':
          schedules = schedules
              .map(
                (s) => s['id'] == 'muse_dialogue_check'
                    ? <String, Object?>{
                        ...s,
                        'enabled': false,
                        'nextFireAtMillis': 0,
                      }
                    : s,
              )
              .toList();
          return '{"ok":true,"disabled":true}';
        case 'enableSchedule':
          return '{"ok":true,"enabledSchedule":true}';
        case 'deleteSchedule':
          schedules = schedules.where((s) => s['id'] != 'off_one').toList();
          return '{"ok":true,"deleted":true,"pendingRemoved":1}';
        default:
          return null;
      }
    });
    addTearDown(
      () => binding.defaultBinaryMessenger.setMockMethodCallHandler(
        channel,
        null,
      ),
    );

    // Tall surface so the lazy ListView builds the schedule rows.
    tester.view.physicalSize = const Size(1080, 4000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(body: BackgroundTriggersSettingsPanel()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('muse_dialogue_check'), findsOneWidget);
    expect(
      find.textContaining('disabled, exact true, next fire none'),
      findsOneWidget,
    );
    expect(find.textContaining('managed in Scheduler'), findsOneWidget);
    // One disable (enabled schedule), one enable (disabled schedule),
    // none for the Scheduler-owned entry.
    expect(find.text('Disable schedule'), findsOneWidget);
    expect(find.text('Enable schedule'), findsOneWidget);
    expect(find.byIcon(Icons.delete_outline), findsNWidgets(2));

    await tester.ensureVisible(find.text('Disable schedule'));
    await tester.tap(find.text('Disable schedule'));
    await tester.pumpAndSettle();
    expect(
      calls.where((c) => c.method == 'disableSchedule').single.arguments,
      <String, Object?>{'id': 'muse_dialogue_check'},
    );
    // After refresh both background schedules show disabled, next none.
    expect(find.textContaining('next fire none'), findsNWidgets(2));

    await tester.ensureVisible(find.byIcon(Icons.delete_outline).last);
    await tester.tap(find.byIcon(Icons.delete_outline).last);
    await tester.pumpAndSettle();
    expect(find.text('Delete schedule'), findsWidgets);
    await tester.tap(find.widgetWithText(FilledButton, 'Delete schedule'));
    await tester.pumpAndSettle();
    expect(
      calls.where((c) => c.method == 'deleteSchedule').single.arguments,
      <String, Object?>{'id': 'off_one'},
    );
    expect(find.text('off_one'), findsNothing);
  });
}
