import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit_ui/operit_ui.dart';
import 'package:operit2/core/backup/BackupSchedule.dart';
import 'package:operit2/core/host/TaskerService.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/ui/features/chat/PendingChatDraftHandler.dart';
import 'package:operit2/ui/features/packages/utils/MCPProjectDeployer.dart';
import 'package:operit2/ui/features/settings/data/AnnualReportModel.dart';
import 'package:operit2/ui/main/MainLayoutController.dart';
import 'package:operit2/ui/main/TopBarController.dart';
import 'package:operit2/ui/main/components/AppContent.dart';
import 'package:operit2/ui/main/navigation/AppNavigationModels.dart';
import 'package:operit2/ui/main/screens/OperitScreens.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

/// Covers the browser shell bar, backup schedule, annual report,
/// MCP deployer analysis, and Tasker bridge added in this wave.
void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('app shell top bar', () {
    test('only the browser route hides the shell bar', () {
      expect(const BrowserScreenRoute().hidesAppShellTopBar, isTrue);
      expect(const AiChatScreenRoute().hidesAppShellTopBar, isFalse);
      expect(const SettingsScreenRoute().hidesAppShellTopBar, isFalse);
    });

    testWidgets('browser-like page gets no shell bar, only status inset', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(400, 800);
      tester.view.padding = const FakeViewPadding(top: 24, bottom: 48);
      tester.view.viewPadding = const FakeViewPadding(top: 24, bottom: 48);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetPadding);
      addTearDown(tester.view.resetViewPadding);

      Future<void> pump(OperitScreen screen) async {
        final layout = MainLayoutController();
        final topBar = TopBarController();
        final entry = RouteEntry(
          instanceId: screen.routeTypeName,
          routeId: screen.routeTypeName,
        );
        final router = AppRouterState(entry);
        addTearDown(layout.dispose);
        addTearDown(topBar.dispose);
        addTearDown(router.dispose);
        await tester.pumpWidget(
          OperitTheme(
            initialThemePreferenceSnapshot:
                UserPreferencesManager.defaultThemePreferenceSnapshot,
            initialThemeIsReady: false,
            unconfiguredChildEnabled: true,
            hostInteractionHostsEnabled: false,
            child: MainLayoutScope(
              controller: layout,
              child: TopBarScope(
                controller: topBar,
                child: Scaffold(
                  body: AppContent(
                    routerState: router,
                    currentScreen: screen,
                    currentRouteEntry: entry,
                    currentRouteTitle: screen.title!,
                    useTabletLayout: false,
                    isTabletSidebarExpanded: false,
                    canGoBack: false,
                    enableNavigationAnimation: false,
                    isNavigatingBack: false,
                    topBarController: topBar,
                    appBarEntries: const <NavigationEntrySpec>[],
                    onGoBack: () {},
                    onNavigationButtonPressed: () {},
                    onAppBarEntrySelected: (_) {},
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      await pump(const _ProbeRoute(hidesAppShellTopBar: true));
      expect(find.byType(ThemeTopBarChrome), findsNothing);
      expect(find.text('Browser'), findsNothing);
      expect(
        tester
            .getRect(find.byKey(const ValueKey<String>('probe-page')).last)
            .top,
        closeTo(24, 0.1),
      );

      await pump(const _ProbeRoute(hidesAppShellTopBar: false));
      expect(find.byType(ThemeTopBarChrome), findsOneWidget);
      expect(
        tester
            .getRect(find.byKey(const ValueKey<String>('probe-page')).last)
            .top,
        greaterThan(24),
      );
      expect(tester.takeException(), isNull);
    });
  });

  group('backup schedule', () {
    test('defaults preserve daily midnight keep ten', () {
      const schedule = ChatBackupSchedule();
      expect(schedule.enabled, isTrue);
      expect(schedule.intervalDays, 1);
      expect(schedule.hour, 0);
      expect(schedule.retentionCount, 10);
      expect(schedule.copiesToDelete(12), 2);
      expect(schedule.copiesToDelete(10), 0);
    });

    test('weekly time gate and catch-up', () {
      const schedule = ChatBackupSchedule(intervalDays: 7, hour: 3, minute: 30);
      final last = DateTime(2026, 12, 1, 4);
      expect(
        schedule.isDue(now: DateTime(2026, 12, 8, 3), lastBackupAt: last),
        isFalse,
      );
      expect(
        schedule.isDue(now: DateTime(2026, 12, 8, 3, 30), lastBackupAt: last),
        isTrue,
      );
      // Missed by days: catch-up runs on open.
      expect(
        schedule.isDue(now: DateTime(2026, 12, 20, 9), lastBackupAt: last),
        isTrue,
      );
      const noCatchUp = ChatBackupSchedule(
        intervalDays: 7,
        hour: 3,
        minute: 30,
        catchUpOnOpen: false,
      );
      expect(
        noCatchUp.isDue(now: DateTime(2026, 12, 20, 9), lastBackupAt: last),
        isFalse,
      );
      expect(
        noCatchUp.nextDueAt(now: DateTime(2026, 12, 20, 9), lastBackupAt: last),
        DateTime(2026, 12, 22, 3, 30),
      );
    });

    test('disabled never due, unlimited retention, json clamps', () {
      const off = ChatBackupSchedule(enabled: false);
      expect(off.isDue(now: DateTime(2026), lastBackupAt: null), isFalse);
      expect(off.nextDueAt(now: DateTime(2026)), isNull);
      const unlimited = ChatBackupSchedule(retentionCount: 0);
      expect(unlimited.copiesToDelete(500), 0);
      final decoded = ChatBackupSchedule.fromJson(<String, Object?>{
        'enabled': false,
        'intervalDays': 9999,
        'hour': 99,
        'minute': -5,
        'retentionCount': 3,
        'catchUpOnOpen': false,
      });
      expect(decoded.intervalDays, 365);
      expect(decoded.hour, 23);
      expect(decoded.minute, 0);
      expect(ChatBackupSchedule.fromJson(decoded.toJson()), decoded);
      expect(ChatBackupSchedule.fromJson(null), const ChatBackupSchedule());
    });
  });

  group('annual report', () {
    core_proxy.UsageRequestRecord record(
      DateTime at, {
      String model = 'model-a',
      String provider = 'provider-a',
      int input = 100,
      int output = 50,
      double cost = 0.01,
      String? chatId = 'chat-1',
    }) {
      return core_proxy.UsageRequestRecord(
        reportedUsage: null,
        id: 'r-${at.millisecondsSinceEpoch}-$model',
        createdAtMs: at.millisecondsSinceEpoch,
        providerModel: model,
        provider: provider,
        modelName: model,
        functionType: core_proxy.FunctionType.chat,
        source: core_proxy.UsageRequestSource.chatResponse,
        chatId: chatId,
        inputTokens: input,
        outputTokens: output,
        cachedInputTokens: 10,
        cacheWriteTokens: 0,
        reasoningTokens: 5,
        waitDurationMs: 100,
        outputDurationMs: 200,
        totalDurationMs: 300,
        status: core_proxy.UsageRequestStatus.completed,
        originNodeId: '',
        providerId: '',
        keyId: '',
        keyFingerprint: '',
        estimatedCost: cost,
        currency: 'USD',
        stream: true,
      );
    }

    test('computes totals, streak, rankings, and markdown toggles', () {
      final records = <core_proxy.UsageRequestRecord>[
        record(DateTime(2026, 1, 1, 9)),
        record(DateTime(2026, 1, 2, 9)),
        record(DateTime(2026, 1, 3, 21), model: 'model-b', input: 300),
        record(DateTime(2025, 12, 31, 9)),
      ];
      final chats = <core_proxy.ChatHistoryListItem>[
        const core_proxy.ChatHistoryListItem(
          id: 'chat-1',
          title: 'One',
          group: null,
          parentChatId: null,
          updatedAt: '2026-02-01T10:00:00',
          displayOrder: 0,
          messageCount: 42,
          workspaceId: null,
          workspaceName: null,
          locked: false,
          pinned: false,
        ),
      ];
      final report = AnnualReport.compute(
        year: 2026,
        records: records,
        chats: chats,
      );
      expect(report.requests, 3);
      expect(report.totalTokens, 150 + 150 + 350);
      expect(report.activeDays, 3);
      expect(report.longestStreakDays, 3);
      expect(report.busiestMonth, 1);
      expect(report.peakHour, 9);
      expect(report.topModels.first.name, 'model-b');
      expect(report.chatsUpdated, 1);
      expect(report.messagesInUpdatedChats, 42);
      expect(report.costByCurrency['USD'], closeTo(0.03, 0.0001));

      final full = report.toMarkdown(includeCost: true, includeChats: true);
      expect(full, contains('# Operit 2026 Annual Report'));
      expect(full, contains('Estimated cost'));
      expect(full, contains('Chats updated: 1'));
      final lean = report.toMarkdown(includeCost: false, includeChats: false);
      expect(lean, isNot(contains('Estimated cost')));
      expect(lean, isNot(contains('Chats updated')));

      expect(
        AnnualReport.availableYears(
          records: records,
          chats: chats,
          now: DateTime(2026, 6, 1),
        ),
        <int>[2026, 2025],
      );
      final empty = AnnualReport.compute(
        year: 2024,
        records: records,
        chats: chats,
      );
      expect(empty.isEmpty, isTrue);
      expect(empty.requests, 0);
    });
  });

  group('mcp deployer', () {
    Future<Directory> project(Map<String, String> files) async {
      final dir = await Directory.systemTemp.createTemp('mcp-deploy-');
      addTearDown(() => dir.delete(recursive: true));
      for (final entry in files.entries) {
        final file = File('${dir.path}/${entry.key}');
        await file.parent.create(recursive: true);
        await file.writeAsString(entry.value);
      }
      return dir;
    }

    test('detects TypeScript, env keys, and README example', () async {
      final dir = await project(<String, String>{
        'package.json': jsonEncode(<String, Object?>{
          'name': '@scope/my-mcp',
          'dependencies': <String, String>{'typescript': '^5'},
        }),
        'tsconfig.json':
            '{"compilerOptions":{"outDir":"build","rootDir":"src"}}',
        'src/index.ts': 'export {};',
        '.env.example': 'API_KEY=\n# comment\nBASE_URL=https://x\n',
        'README.md':
            '# My MCP\n\n```json\n{"mcpServers":{"my-mcp":{"command":"node","args":["build/index.js"],"env":{"TOKEN":""}}}}\n```\n',
      });
      final analysis = await analyzeMcpProject(dir.path);
      expect(analysis.type, McpProjectType.typescript);
      expect(analysis.suggestedServerId, 'my-mcp');
      expect(analysis.command, 'node');
      expect(analysis.args.single, '${dir.path}/build/index.js');
      expect(
        analysis.envKeys,
        containsAll(<String>['API_KEY', 'BASE_URL', 'TOKEN']),
      );
      expect(analysis.configExample, contains('mcpServers'));
      expect(analysis.warnings.join(' '), contains('does not exist yet'));
    });

    test('detects Python module and venv command', () async {
      final dir = await project(<String, String>{
        'pyproject.toml': '[project]\nname = "my-server"\n',
        'requirements.txt': 'mcp\n',
        'src/my_server/__init__.py': '',
        '.venv/bin/python': '',
      });
      final analysis = await analyzeMcpProject(dir.path);
      expect(analysis.type, McpProjectType.python);
      expect(analysis.command, '${dir.path}/.venv/bin/python');
      expect(analysis.args, <String>['-m', 'my_server']);
    });

    test('config build and env parsing reject bad lines', () {
      final json = buildMcpDeployConfig(
        serverId: 'demo',
        command: 'node',
        args: <String>['/tmp/index.js', ''],
        env: parseMcpEnvLines('KEY=value\nOTHER: x\n# note\n'),
        autoApprove: <String>['read_file'],
        disabled: true,
      );
      final decoded = jsonDecode(json) as Map;
      final server = (decoded['mcpServers'] as Map)['demo'] as Map;
      expect(server['args'], <String>['/tmp/index.js']);
      expect(server['env'], <String, String>{'KEY': 'value', 'OTHER': 'x'});
      expect(server['disabled'], isTrue);
      expect(() => parseMcpEnvLines('NO_SEPARATOR'), throwsFormatException);
      expect(() => parseMcpEnvLines('1BAD=value'), throwsFormatException);
    });

    test('missing folder is a readable error', () async {
      expect(
        () => analyzeMcpProject('/definitely/not/a/folder'),
        throwsStateError,
      );
    });
  });

  group('tasker bridge', () {
    test('trigger sends task name and parameters', () async {
      const channel = MethodChannel('operit/tasker-test');
      MethodCall? seen;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
            seen = call;
            return true;
          });
      addTearDown(() {
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(channel, null);
      });
      final service = TaskerService(channel: channel);
      expect(
        await service.triggerTask(taskName: 'Morning', par1: 'a', par2: 'b'),
        isTrue,
      );
      expect(seen?.method, 'triggerTask');
      expect(seen?.arguments, <String, Object?>{
        'taskName': 'Morning',
        'par1': 'a',
        'par2': 'b',
      });
    });

    test('inbound prompt lands in the chat draft', () async {
      const channel = MethodChannel('operit/tasker-test-inbound');
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(channel, (call) async {
            if (call.method == 'takePendingPrompt') return 'from tasker';
            return null;
          });
      addTearDown(() {
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .setMockMethodCallHandler(channel, null);
      });
      final service = TaskerService(channel: channel)..initialize();
      await Future<void>.delayed(Duration.zero);
      expect(service.lastPrompt.value, 'from tasker');
      expect(PendingChatDraftHandler.takePendingDraft(), 'from tasker');
    });
  });
}

class _ProbeRoute extends OperitScreen {
  const _ProbeRoute({required super.hidesAppShellTopBar})
    : super(routeTypeName: 'Probe', title: 'Browser', keepAlive: true);

  @override
  String stableScreenKey() => 'Probe:$hidesAppShellTopBar';

  @override
  Widget build(BuildContext context) {
    return const SizedBox.expand(
      key: ValueKey<String>('probe-page'),
      child: ColoredBox(color: Colors.black),
    );
  }
}
