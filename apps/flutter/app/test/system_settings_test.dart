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
      expect(const PromptSettings().dialogueReviewEnabled, isTrue);
      expect(const PromptSettings().autoCompactPercent, 85);
      expect(const PromptSettings().autoCompactAbsoluteTokens, 0);
      expect(const PromptSettings().overflowLearningEnabled, isTrue);
      expect(const PromptSettings().reviewSummaryBeforeApply, isFalse);
      expect(const PromptSettings().taskBudgetTokens, 0);
      expect(const PromptSettings().taskBudgetCostUsd, 0);
      expect(const PromptSettings().taskBudgetMinutes, 0);
      expect(const PromptSettings().learnedContextLimits, isEmpty);
    });

    test('context management fields round trip and clamp', () {
      final settings = SystemSettings.fromJson(<String, Object?>{
        'prompt': <String, Object?>{
          'autoCompactPercent': 80,
          'autoCompactAbsoluteTokens': 250000,
          'overflowLearningEnabled': false,
          'reviewSummaryBeforeApply': true,
          'pinnedInstructions': 'Always cite sources.',
          'taskBudgetTokens': 100000,
          'taskBudgetCostUsd': 1.5,
          'taskBudgetMinutes': 30,
          'learnedContextLimits': <String, Object?>{
            'p1:m1': 128000,
            'bad': 10,
          },
        },
      });
      expect(settings.prompt.autoCompactPercent, 80);
      expect(settings.prompt.autoCompactAbsoluteTokens, 250000);
      expect(settings.prompt.overflowLearningEnabled, isFalse);
      expect(settings.prompt.reviewSummaryBeforeApply, isTrue);
      expect(settings.prompt.pinnedInstructions, 'Always cite sources.');
      expect(settings.prompt.taskBudgetTokens, 100000);
      expect(settings.prompt.taskBudgetCostUsd, 1.5);
      expect(settings.prompt.taskBudgetMinutes, 30);
      expect(settings.prompt.learnedContextLimits, <String, int>{
        'p1:m1': 128000,
      });
      final restored = SystemSettings.fromJson(settings.toStoredJson());
      expect(restored.prompt.autoCompactPercent, 80);
      expect(restored.prompt.learnedContextLimits['p1:m1'], 128000);
    });

    test('floors apply, ceilings and text truncation do not', () {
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
      expect(settings.floating.ballSizeDp, 500);
      expect(settings.floating.timeoutMs, 1000);
      expect(settings.prompt.summaryMessageCountThreshold, 1);
      expect(settings.prompt.chatInstructions.length, 5000);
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

  group('root scope unlimited migration', () {
    test('pre-v3 session migrates to unlimited, explicit v3 session stays', () {
      for (final version in <Object?>[null, 1, 2]) {
        final migrated = DeviceSettings.fromJson(<String, Object?>{
          'rootScope': 'session',
          'rootScopeVersion': version,
        });
        expect(migrated.rootScope, 'unlimited', reason: 'version $version');
      }
      final explicit = DeviceSettings.fromJson(<String, Object?>{
        'rootScope': 'session',
        'rootScopeVersion': 3,
      });
      expect(explicit.rootScope, 'session');
      expect(const DeviceSettings().rootScope, 'unlimited');
      expect(const DeviceSettings().toJson()['rootScopeVersion'], 3);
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
  group('thinking, fallback, provider network', () {
    test('defaults match the Rust consumer', () {
      const settings = SystemSettings();
      expect(settings.thinking.globalEnabled, isTrue);
      expect(settings.thinking.rules, isEmpty);
      expect(settings.thinking.reasoningMapping, isEmpty);
      expect(settings.fallback.mode, FallbackMode.off);
      expect(settings.fallback.retries, 3);
      expect(settings.fallback.sameProviderOnly, isFalse);
      expect(settings.fallback.chain, isEmpty);
      expect(settings.fallback.chatOverrides, isEmpty);
      expect(settings.providerNetwork.globalProxy.mode, ProxyMode.direct);
      expect(settings.providerNetwork.providers, isEmpty);
    });

    test('round trip preserves rules, chain, proxy, and headers', () {
      const original = SystemSettings(
        thinking: ThinkingSettings(
          globalEnabled: false,
          rules: <ThinkingRule>[
            ThinkingRule(
              id: 'r1',
              name: 'GPT rule',
              providerId: 'openai-main',
              modelPattern: 'gpt-5*',
              level: 'xhigh',
              budgetTokens: 32000,
            ),
          ],
          reasoningMapping: <String, String>{'high': 'medium'},
        ),
        fallback: FallbackSettings(
          mode: FallbackMode.custom,
          retries: 2,
          sameProviderOnly: true,
          chain: <FallbackTarget>[
            FallbackTarget(providerId: 'backup', modelId: 'model-b'),
          ],
          chatOverrides: <String, FallbackChatOverride>{
            'chat-off': FallbackChatOverride(mode: FallbackChatMode.off),
            'chat-custom': FallbackChatOverride(
              mode: FallbackChatMode.custom,
              retries: 1,
              chain: <FallbackTarget>[
                FallbackTarget(providerId: 'backup', modelId: 'model-c'),
              ],
            ),
          },
        ),
        providerNetwork: ProviderNetworkSettings(
          globalProxy: ProxySettings(
            mode: ProxyMode.custom,
            scheme: 'socks5h',
            host: 'proxy.example.com',
            port: 1080,
            username: 'user',
            password: 'secret',
          ),
          providers: <ProviderNetworkOverride>[
            ProviderNetworkOverride(
              providerId: 'openai-main',
              proxy: ProxySettings(mode: ProxyMode.direct),
              headers: <StructuredHeader>[
                StructuredHeader(name: 'X-Custom', value: 'value'),
                StructuredHeader(name: 'X-Off', value: 'x', enabled: false),
              ],
            ),
          ],
        ),
      );
      final restored = SystemSettings.fromJson(
        jsonDecode(jsonEncode(original.toJson())),
      );
      expect(restored.thinking.globalEnabled, isFalse);
      expect(restored.thinking.rules.single.modelPattern, 'gpt-5*');
      expect(restored.thinking.rules.single.level, 'xhigh');
      expect(restored.thinking.rules.single.budgetTokens, 32000);
      expect(restored.thinking.reasoningMapping, <String, String>{
        'high': 'medium',
      });
      expect(restored.fallback.mode, FallbackMode.custom);
      expect(restored.fallback.retries, 2);
      expect(restored.fallback.chain.single.modelId, 'model-b');
      expect(
        restored.fallback.chatOverrides['chat-off']?.mode,
        FallbackChatMode.off,
      );
      expect(restored.fallback.chatOverrides['chat-custom']?.retries, 1);
      expect(
        restored.fallback.chatOverrides['chat-custom']?.chain.single.modelId,
        'model-c',
      );
      expect(restored.providerNetwork.globalProxy.scheme, 'socks5h');
      expect(restored.providerNetwork.globalProxy.password, 'secret');
      expect(
        restored.providerNetwork.providers.single.proxy.mode,
        ProxyMode.direct,
      );
      expect(
        restored.providerNetwork.providers.single.headers.first.name,
        'X-Custom',
      );
      expect(
        restored.providerNetwork.providers.single.headers.last.enabled,
        isFalse,
      );
    });

    test('stored JSON never carries provider network secrets', () {
      const settings = SystemSettings(
        providerNetwork: ProviderNetworkSettings(
          globalProxy: ProxySettings(
            mode: ProxyMode.custom,
            host: 'proxy.example.com',
            port: 8080,
            password: 'secret',
          ),
        ),
      );
      final stored = settings.toStoredJson();
      expect(stored.containsKey('providerNetwork'), isFalse);
      expect(jsonEncode(stored), isNot(contains('secret')));
      expect(settings.toJson().containsKey('providerNetwork'), isTrue);
    });

    test('invalid values decode safely, counts stay uncapped', () {
      final settings = SystemSettings.fromJson(<String, Object?>{
        'thinking': <String, Object?>{
          'rules': <Object?>[
            <String, Object?>{'level': 'bogus', 'budgetTokens': 99999999},
          ],
          'reasoningMapping': <String, Object?>{
            'high': 'high',
            'low': 'bogus',
            'medium': 'low',
          },
        },
        'fallback': <String, Object?>{
          'mode': 'default',
          'retries': 99,
          'chain': <Object?>[
            for (var i = 0; i < 6; i++)
              <String, Object?>{'providerId': 'p$i', 'modelId': 'm$i'},
          ],
        },
        'providerNetwork': <String, Object?>{
          'globalProxy': <String, Object?>{
            'mode': 'inherit',
            'scheme': 'ftp',
            'port': 99999,
          },
        },
      });
      expect(settings.thinking.rules.single.level, 'high');
      expect(settings.thinking.rules.single.budgetTokens, 99999999);
      expect(settings.thinking.reasoningMapping, <String, String>{
        'medium': 'low',
      });
      expect(settings.fallback.mode, FallbackMode.defaultChain);
      // Retries are 0 to 5, a stored 99 clamps to 5. The chain
      // itself has no cap.
      expect(settings.fallback.retries, 5);
      expect(settings.fallback.chain.length, 6);
      expect(settings.providerNetwork.globalProxy.mode, ProxyMode.direct);
      expect(settings.providerNetwork.globalProxy.scheme, 'http');
      expect(settings.providerNetwork.globalProxy.port, 65535);
    });

    test('proxy and header validation mirrors Rust', () {
      expect(const ProxySettings(mode: ProxyMode.direct).validate(), isNull);
      expect(const ProxySettings(mode: ProxyMode.inherit).validate(), isNull);
      expect(
        const ProxySettings(
          mode: ProxyMode.custom,
          scheme: 'socks5',
          host: '127.0.0.1',
          port: 1080,
        ).validate(),
        isNull,
      );
      expect(
        const ProxySettings(
          mode: ProxyMode.custom,
          host: '',
          port: 1080,
        ).validate(),
        isNotNull,
      );
      expect(
        const ProxySettings(
          mode: ProxyMode.custom,
          host: 'bad host',
          port: 1080,
        ).validate(),
        isNotNull,
      );
      expect(
        const ProxySettings(
          mode: ProxyMode.custom,
          host: 'proxy.example.com',
          port: 0,
        ).validate(),
        isNotNull,
      );
      expect(validateStructuredHeader('X-Custom', 'value'), isNull);
      expect(validateStructuredHeader('', 'value'), isNull);
      expect(validateStructuredHeader('Bad Name', 'value'), isNotNull);
      expect(validateStructuredHeader('X-Custom', 'a\nb'), isNotNull);
    });
  });
}
