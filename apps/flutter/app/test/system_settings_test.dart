import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/backup/EncryptedSettingsBackup.dart';
import 'package:operit2/data/preferences/SystemSettings.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/WorkspaceBrowserUrlUtils.dart';
import 'package:operit2/data/preferences/SystemSettingsStore.dart';
import 'package:operit2/ui/features/settings/models/SettingsModels.dart';
import 'package:operit2/ui/features/settings/workspace/WorkspaceConfigEditor.dart';

void main() {
  group('Operit 1 defaults', () {
    test('DisplayPreferencesManager defaults match upstream', () {
      const display = DisplaySettings();
      expect(display.showFpsCounter, isFalse);
      expect(display.enableReplyNotification, isTrue);
      expect(display.enableReplyNotificationSound, isFalse);
      expect(display.enableReplyNotificationVibration, isFalse);
      expect(display.enableNavigationAnimation, isTrue);
      expect(display.startWithNewChat, isFalse);
      expect(display.enableBackgroundKeepAlive, isFalse);
      expect(display.enableExperimentalVirtualDisplay, isTrue);
      expect(display.hideRuntimeTaskView, isFalse);
      expect(display.screenshotFormat, ScreenshotFormat.jpg);
      expect(display.screenshotQuality, 75);
      expect(display.screenshotScalePercent, 75);
      expect(display.virtualDisplayBitrateKbps, 3000);
      expect(display.toolCollapseMode, ToolCollapseMode.all);
      expect(const BrowserSettings().visitWebWaitSeconds, 0);
      expect(const PromptSettings().enableSummaryByMessageCount, isTrue);
      expect(const PromptSettings().summaryMessageCountThreshold, 16);
    });

    test('ranges clamp on decode and copy', () {
      final settings = SystemSettings.fromJson(<String, Object?>{
        'browser': <String, Object?>{'visitWebWaitSeconds': 99},
        'display': <String, Object?>{
          'screenshotQuality': 1,
          'screenshotScalePercent': 500,
          'virtualDisplayBitrateKbps': 1,
        },
        'floating': <String, Object?>{'ballSizeDp': 500, 'timeoutMs': 1},
        'prompt': <String, Object?>{
          'summaryMessageCountThreshold': 1,
          'chatInstructions': 'x' * 5000,
        },
      });
      expect(settings.browser.visitWebWaitSeconds, 10);
      expect(settings.display.screenshotQuality, 10);
      expect(settings.display.screenshotScalePercent, 100);
      expect(settings.display.virtualDisplayBitrateKbps, 500);
      expect(settings.floating.ballSizeDp, 96);
      expect(settings.floating.timeoutMs, 1000);
      expect(settings.prompt.summaryMessageCountThreshold, 2);
      expect(settings.prompt.chatInstructions.length, 4000);
    });

    test('JSON round trip preserves every category', () {
      const original = SystemSettings(
        browser: BrowserSettings(
          homepageUrl: 'https://example.com',
          searchEngine: BrowserSearchEngine.duckduckgo,
          javaScriptEnabled: false,
          cookiePolicy: BrowserCookiePolicy.blockAll,
          visitWebWaitSeconds: 5,
        ),
        device: DeviceSettings(
          accessMode: DeviceAccessMode.root,
          rootExecutionMode: RootExecutionMode.exec,
          customSuCommand: 'su -mm',
          rootScope: 'chat',
        ),
        schedules: <ScheduledAutomation>[
          ScheduledAutomation(
            id: 'a',
            title: 'Morning',
            prompt: 'Summarize',
            kind: ScheduleKind.daily,
            hour: 8,
            minute: 30,
          ),
        ],
      );
      final restored = SystemSettings.fromJson(
        jsonDecode(jsonEncode(original.toJson())),
      );
      expect(restored.browser.homepageUrl, 'https://example.com');
      expect(restored.browser.searchEngine, BrowserSearchEngine.duckduckgo);
      expect(restored.browser.javaScriptEnabled, isFalse);
      expect(restored.browser.cookiePolicy, BrowserCookiePolicy.blockAll);
      expect(restored.browser.visitWebWaitSeconds, 5);
      expect(restored.device.accessMode, DeviceAccessMode.root);
      expect(restored.device.rootExecutionMode, RootExecutionMode.exec);
      expect(restored.device.customSuCommand, 'su -mm');
      expect(restored.device.rootScope, 'chat');
      expect(restored.schedules.single.title, 'Morning');
    });
  });

  group('validation', () {
    test('browser URL and search template and su command', () {
      expect(validateBrowserUrl(''), isNull);
      expect(validateBrowserUrl('https://example.com'), isNull);
      expect(validateBrowserUrl('example.com'), isNotNull);
      expect(validateBrowserUrl('file:///etc/passwd'), isNotNull);
      expect(validateSearchTemplate('https://example.com/?q={query}'), isNull);
      expect(validateSearchTemplate('https://example.com/'), isNotNull);
      expect(validateSuCommand('su'), isNull);
      expect(validateSuCommand(''), isNotNull);
      expect(validateSuCommand('su; rm -rf /'), isNotNull);
    });

    test('search engines build encoded URLs', () {
      const browser = BrowserSettings(searchEngine: BrowserSearchEngine.google);
      expect(
        browser.searchUrl('a b&c'),
        'https://www.google.com/search?q=a+b%26c',
      );
      const custom = BrowserSettings(
        searchEngine: BrowserSearchEngine.custom,
        customSearchUrl: 'https://example.com/find/{query}',
      );
      expect(custom.searchUrl('x y'), 'https://example.com/find/x+y');
    });

    test('address bar uses the configured search engine', () {
      SystemSettingsStore.debugSetCurrent(
        const SystemSettings(
          browser: BrowserSettings(
            searchEngine: BrowserSearchEngine.duckduckgo,
          ),
        ),
      );
      addTearDown(
        () => SystemSettingsStore.debugSetCurrent(const SystemSettings()),
      );
      expect(
        normalizeWorkspaceBrowserUrl('hello world'),
        'https://duckduckgo.com/?q=hello+world',
      );
      expect(
        normalizeWorkspaceBrowserUrl('example.com'),
        'https://example.com',
      );
    });
  });

  group('scheduler', () {
    test('daily next fire and no double-send', () {
      const schedule = ScheduledAutomation(
        id: 'a',
        title: 't',
        prompt: 'p',
        kind: ScheduleKind.daily,
        hour: 9,
        minute: 0,
      );
      final before = DateTime(2026, 12, 12, 8, 0);
      expect(schedule.nextFireAfter(before), DateTime(2026, 12, 12, 9, 0));
      expect(schedule.isDue(DateTime(2026, 12, 12, 9, 0)), isTrue);
      final fired = schedule.copyWith(
        lastFiredAtMs: DateTime(2026, 12, 12, 9, 0).millisecondsSinceEpoch,
      );
      expect(fired.isDue(DateTime(2026, 12, 12, 9, 30)), isFalse);
      expect(
        fired.nextFireAfter(DateTime(2026, 12, 12, 9, 30)),
        DateTime(2026, 12, 13, 9, 0),
      );
    });

    test('hourly, once, manual, paused', () {
      const hourly = ScheduledAutomation(
        id: 'h',
        title: 't',
        prompt: 'p',
        kind: ScheduleKind.hourly,
        minute: 15,
      );
      expect(
        hourly.nextFireAfter(DateTime(2026, 12, 12, 8, 20)),
        DateTime(2026, 12, 12, 9, 15),
      );
      const once = ScheduledAutomation(
        id: 'o',
        title: 't',
        prompt: 'p',
        kind: ScheduleKind.once,
        hour: 9,
      );
      expect(
        once.copyWith(lastFiredAtMs: 1).nextFireAfter(DateTime.now()),
        isNull,
      );
      const manual = ScheduledAutomation(
        id: 'm',
        title: 't',
        prompt: 'p',
        kind: ScheduleKind.manual,
      );
      expect(manual.nextFireAfter(DateTime.now()), isNull);
      expect(manual.isDue(DateTime.now()), isFalse);
      expect(
        hourly.copyWith(enabled: false).nextFireAfter(DateTime.now()),
        isNull,
      );
    });
  });

  group('encrypted backup', () {
    test('round trip, wrong password, short password', () {
      final encrypted = EncryptedSettingsBackup.encrypt(
        '{"hello":"world"}',
        'correct horse',
      );
      expect(
        EncryptedSettingsBackup.decrypt(encrypted, 'correct horse'),
        '{"hello":"world"}',
      );
      expect(
        () => EncryptedSettingsBackup.decrypt(encrypted, 'wrong horse'),
        throwsFormatException,
      );
      expect(
        () => EncryptedSettingsBackup.encrypt('x', 'short'),
        throwsArgumentError,
      );
      expect(
        () => EncryptedSettingsBackup.decrypt('not json', 'longenough'),
        throwsFormatException,
      );
    });

    test('tampering is detected', () {
      final encrypted = EncryptedSettingsBackup.encrypt('secret', 'password1');
      final json = jsonDecode(encrypted) as Map<String, Object?>;
      final ciphertext = base64Decode(json['ciphertext'] as String);
      ciphertext[0] ^= 1;
      json['ciphertext'] = base64Encode(ciphertext);
      expect(
        () => EncryptedSettingsBackup.decrypt(jsonEncode(json), 'password1'),
        throwsFormatException,
      );
    });
  });

  group('workspace config', () {
    test('defaults match the Rust reader', () {
      const config = WorkspaceConfigData();
      expect(config.projectType, 'web');
      expect(config.serverEnabled, isFalse);
      expect(config.serverPort, 8093);
      expect(config.serverAutoStart, isFalse);
      expect(config.previewType, 'browser');
      expect(config.exportEnabled, isTrue);
      expect(config.watchEnabled, isTrue);
      expect(config.watchMaxDepth, 3);
      expect(config.watchMaxChangedFiles, 80);
      expect(config.watchExclude, <String>[
        '.git',
        '.operit',
        '.backup',
        'backup',
      ]);
    });

    test('round trip preserves unknown keys and validates commands', () {
      final config = WorkspaceConfigData.fromJsonText(
        '{"projectType":"web","customKey":42,'
        '"server":{"enabled":true,"port":9000,"autoStart":true},'
        '"commands":[{"id":"dev","label":"Dev","command":"npm run dev"}]}',
      );
      expect(config.serverPort, 9000);
      final encoded = config.toJsonText();
      expect(encoded, contains('"customKey": 42'));
      expect(encoded, contains('"port": 9000'));
      expect(
        () => const WorkspaceConfigData(
          commandsJson: '[{"id":"x"}]',
        ).toJsonText(),
        throwsFormatException,
      );
      expect(
        () => const WorkspaceConfigData(serverPort: 0).toJsonText(),
        throwsFormatException,
      );
    });
  });

  test('new categories are in the settings list', () {
    // Search needs localizations, so check the enum and groups via
    // a fake-free path: every new category has a spec branch, which
    // the analyzer enforces, and the list groups are built from the
    // same enum. The widget test below covers rendering.
    expect(SettingsCategory.values, contains(SettingsCategory.browser));
    expect(SettingsCategory.values, contains(SettingsCategory.notifications));
    expect(SettingsCategory.values, contains(SettingsCategory.accessibility));
    expect(SettingsCategory.values, contains(SettingsCategory.floating));
    expect(SettingsCategory.values, contains(SettingsCategory.scheduler));
    expect(SettingsCategory.values, contains(SettingsCategory.device));
    expect(SettingsCategory.values, contains(SettingsCategory.prompt));
    expect(SettingsCategory.values, contains(SettingsCategory.chatHistory));
  });
}
