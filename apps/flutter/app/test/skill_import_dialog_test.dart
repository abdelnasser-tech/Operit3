import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:file_selector_platform_interface/file_selector_platform_interface.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/core/bridge/OperitRuntimeBridge.dart';
import 'package:operit2/core/link/CoreLinkCodec.dart';
import 'package:operit2/core/link/CoreLinkProtocol.dart';
import 'package:operit2/core/proxy/generated/CoreProxyClients.g.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart';
import 'package:operit2/data/preferences/SystemSettings.dart';
import 'package:operit2/data/preferences/SystemSettingsStore.dart';
import 'package:operit2/ui/features/packages/dialogs/SkillImportDialog.dart';
import 'package:operit2/ui/features/packages/market/MarketGate.dart';

void main() {
  test('the real denylist gate blocks a denied skill import', () async {
    SystemSettingsStore.debugSetCurrent(
      const SystemSettings(
        market: MarketSettings(
          denylistEntries: <PluginDenylistEntry>[
            PluginDenylistEntry(packageName: 'evil-skill', reason: 'malware'),
          ],
        ),
      ),
    );
    addTearDown(
      () => SystemSettingsStore.debugSetCurrent(const SystemSettings()),
    );
    await expectLater(
      MarketGate.checkImport(packageName: 'evil-skill'),
      throwsA(
        isA<StateError>().having(
          (error) => error.message,
          'message',
          contains('evil-skill'),
        ),
      ),
    );
    await MarketGate.checkImport(packageName: 'good-skill');
  });

  testWidgets('ZIP import applies the chosen scope to every new skill', (
    tester,
  ) async {
    final bridge = _SkillImportBridge(['alpha', 'beta']);
    final result = await _importZip(tester, bridge);

    expect(result?.message, bridge.message);
    expect(bridge.scopedSkills, {'alpha': 'space', 'beta': 'space'});
    expect(bridge.scopedSkills, isNot(contains('existing')));
    expect(find.byType(SkillImportDialog), findsNothing);
  });

  testWidgets('partial ZIP success preserves the import report', (
    tester,
  ) async {
    final bridge = _SkillImportBridge(['alpha'])
      ..message = 'Imported 1 skills; failed: 1\nSkill beta already exists';
    final result = await _importZip(tester, bridge);

    expect(result?.message, bridge.message);
    expect(bridge.scopedSkills, {'alpha': 'space'});
  });

  testWidgets('copied skill reports its load error without the description', (
    tester,
  ) async {
    final bridge = _SkillImportBridge([])
      ..message = 'Imported skill: neat-freak - A very long skill description'
      ..loadErrors = {
        'neat-freak': 'Skill content does not match its registered location',
      };
    final result = await _importZip(tester, bridge);

    expect(result, isNull);
    expect(bridge.scopedSkills, isEmpty);
    expect(find.byType(SkillImportDialog), findsOneWidget);
    expect(
      find.textContaining(
        'Skill content does not match its registered location',
      ),
      findsOneWidget,
    );
    expect(find.textContaining('A very long skill description'), findsNothing);
    expect(find.textContaining('Bad state:'), findsNothing);
  });

  testWidgets(
    'success report without a loaded skill stays open with a short error',
    (tester) async {
      final bridge = _SkillImportBridge(
        [],
      )..message = 'Imported skill: neat-freak - A very long skill description';
      final result = await _importZip(tester, bridge);

      expect(result, isNull);
      expect(bridge.scopedSkills, isEmpty);
      expect(find.byType(SkillImportDialog), findsOneWidget);
      expect(find.textContaining('Skill files were imported but could not be loaded'), findsOneWidget);
      expect(
        find.textContaining('A very long skill description'),
        findsNothing,
      );
    },
  );

  testWidgets('a ZIP with no imported skills stays open and shows the error', (
    tester,
  ) async {
    final bridge = _SkillImportBridge([])
      ..message = 'No SKILL.md found in the imported zip'
      ..loadErrors = {'unrelated': 'An existing skill is broken'};
    final result = await _importZip(tester, bridge);

    expect(result, isNull);
    expect(bridge.scopedSkills, isEmpty);
    expect(find.byType(SkillImportDialog), findsOneWidget);
    expect(find.textContaining(bridge.message), findsOneWidget);
    expect(find.textContaining('An existing skill is broken'), findsNothing);
  });

  testWidgets('.md import fills the fields from the file and imports it', (
    tester,
  ) async {
    const mdContent =
        '---\nname: deep-research\ndescription: Deep research. Collaborative research plan.\n---\n\n# Deep Research Protocol\n\nDo research in four phases.';
    final bridge = _SkillImportBridge(['deep-research'])
      ..message =
          'Imported skill: deep-research - Deep research. Collaborative research plan.';
    final result = await _importMarkdown(tester, bridge, mdContent);

    expect(result?.message, bridge.message);
    expect(bridge.scopedSkills, {'deep-research': 'space'});
    expect(bridge.directSkillId, 'deep-research');
    expect(bridge.directContent, startsWith('# Deep Research Protocol'));
    expect(bridge.directContent, isNot(contains('name: deep-research')));
    expect(find.byType(SkillImportDialog), findsNothing);
  });

  testWidgets('an empty .md file shows an error and does not import', (
    tester,
  ) async {
    final bridge = _SkillImportBridge(['deep-research']);
    final result = await _importMarkdown(
      tester,
      bridge,
      '  \n',
      proceedToImport: false,
    );

    expect(result, isNull);
    expect(bridge.imported, isFalse);
    expect(find.byType(SkillImportDialog), findsOneWidget);
    expect(find.text('The .md file is empty.'), findsOneWidget);
  });
}

Future<SkillImportResult?> _importZip(
  WidgetTester tester,
  _SkillImportBridge bridge,
) async {
  final originalSelector = FileSelectorPlatform.instance;
  FileSelectorPlatform.instance = _ZipSelector();
  addTearDown(() => FileSelectorPlatform.instance = originalSelector);
  SkillImportResult? result;
  final gateCalls = <String>[];
  await tester.pumpWidget(
    MaterialApp(
      locale: const Locale('en'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        body: Builder(
          builder: (context) => TextButton(
            onPressed: () async {
              result = await showDialog<SkillImportResult>(
                context: context,
                builder: (_) => SkillImportDialog(
                  clients: GeneratedCoreProxyClients(bridge),
                  denylistCheck: ({zipPath = '', skillId = ''}) async {
                    gateCalls.add('zip:$zipPath skill:$skillId');
                  },
                ),
              );
            },
            child: const Text('Open import'),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('Open import'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('ZIP'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Select ZIP file'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Import'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Device space'));
  await tester.pumpAndSettle();
  expect(gateCalls, <String>['zip:/tmp/skills.zip skill:']);
  return result;
}

class _ZipSelector extends FileSelectorPlatform {
  @override
  Future<XFile?> openFile({
    List<XTypeGroup>? acceptedTypeGroups,
    String? initialDirectory,
    String? confirmButtonText,
  }) async => XFile('/tmp/skills.zip');
}

Future<SkillImportResult?> _importMarkdown(
  WidgetTester tester,
  _SkillImportBridge bridge,
  String mdContent, {
  bool proceedToImport = true,
}) async {
  // The picked file is served from memory, not a temp file on disk:
  // real dart:io awaits (createTemp, writeAsString) never complete inside
  // a testWidgets body on this VM, the isolate waits forever for the
  // completion event, so the file-backed picker path is untestable here.
  // XFile.fromData exercises the same dialog code: readAsString and name.
  final originalSelector = FileSelectorPlatform.instance;
  FileSelectorPlatform.instance = _MarkdownSelector(mdContent);
  addTearDown(() => FileSelectorPlatform.instance = originalSelector);
  SkillImportResult? result;
  final gateCalls = <String>[];
  await tester.pumpWidget(
    MaterialApp(
      locale: const Locale('en'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        body: Builder(
          builder: (context) => TextButton(
            onPressed: () async {
              result = await showDialog<SkillImportResult>(
                context: context,
                builder: (_) => SkillImportDialog(
                  clients: GeneratedCoreProxyClients(bridge),
                  denylistCheck: ({zipPath = '', skillId = ''}) async {
                    gateCalls.add('zip:$zipPath skill:$skillId');
                  },
                ),
              );
            },
            child: const Text('Open import'),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.text('Open import'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('.md'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Select .md file'));
  await tester.pumpAndSettle();
  if (!proceedToImport) return result;
  // The Skill ID field is filled in from the file.
  expect(find.text('deep-research'), findsOneWidget);
  await tester.tap(find.text('Import'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Device space'));
  await tester.pumpAndSettle();
  expect(gateCalls, <String>['zip: skill:deep-research']);
  return result;
}

class _MarkdownSelector extends FileSelectorPlatform {
  _MarkdownSelector(this.content);

  final String content;

  @override
  Future<XFile?> openFile({
    List<XTypeGroup>? acceptedTypeGroups,
    String? initialDirectory,
    String? confirmButtonText,
  }) async => XFile.fromData(
    Uint8List.fromList(utf8.encode(content)),
    name: 'Deep Research.md',
    path: '/tmp/Deep Research.md',
  );
}

class _SkillImportBridge extends OperitRuntimeBridge {
  _SkillImportBridge(this.newSkills);

  final List<String> newSkills;
  final Map<String, String> scopedSkills = {};
  bool imported = false;
  String? directSkillId;
  String? directContent;
  String message = 'Imported 2 skills; failed: 0';
  Map<String, String> loadErrors = {};

  @override
  Future<Uint8List> callBytes(CoreCallRequest request) async {
    final Object? result;
    switch (request.methodName) {
      case 'getAvailableSkillPackages':
        result = {
          for (final id in ['existing', if (imported) ...newSkills])
            id: SkillPackage(
              name: id,
              description: '',
              directory: '/operitapp/data/extensions/device/skills/$id',
              skillFile:
                  '/operitapp/data/extensions/device/skills/$id/SKILL.md',
            ).toJson(),
        };
      case 'getSkillLoadErrors':
        result = loadErrors;
      case 'importSkillFromZip':
        expect((request.args as Map)['zipFile'], '/tmp/skills.zip');
        imported = true;
        result = message;
      case 'importSkillFromDirectInput':
        final args = request.args as Map;
        directSkillId = args['skillId'] as String?;
        directContent = args['content'] as String?;
        imported = true;
        result = message;
      case 'setExtensionScope':
        final args = request.args as Map;
        expect(args['kind'], 'skill');
        scopedSkills[args['id'] as String] = args['scope'] as String;
        result = null;
      default:
        throw UnsupportedError('Unexpected Core call: ${request.methodName}');
    }
    return encodeCoreLink({'Ok': result});
  }

  @override
  Future<CorePushSink> push(CorePushRequest request) =>
      throw UnimplementedError();
  @override
  Future<CoreEvent> watchSnapshot(CoreWatchRequest request) =>
      throw UnimplementedError();
  @override
  Stream<CoreEvent> watchStream(CoreWatchRequest request) =>
      const Stream.empty();
}
