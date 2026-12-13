// ignore_for_file: file_names

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/workspace/WorkspaceConfigEditor.dart';

Widget _host(WorkspaceConfigEditor editor) {
  return MaterialApp(
    home: Scaffold(body: SingleChildScrollView(child: editor)),
  );
}

void main() {
  group('workspace config paths', () {
    test('collection root defaults to a real workspace folder, never root', () {
      expect(
        defaultWorkspaceConfigPath('/operitapp/workspaces'),
        '/operitapp/workspaces/web',
      );
      expect(
        defaultWorkspaceConfigPath('/operitapp'),
        appWorkspaceConfigDefaultPath,
      );
      expect(defaultWorkspaceConfigPath(''), appWorkspaceConfigDefaultPath);
      expect(
        defaultWorkspaceConfigPath('/operitapp/workspaces/project'),
        '/operitapp/workspaces/project',
      );
      expect(
        defaultWorkspaceConfigPath(downloadOperitWorkspacePath),
        downloadOperitWorkspacePath,
      );
    });

    test('bare roots, typed SAF URIs and relative paths get a clear fix', () {
      for (final root in <String>[
        '',
        '/',
        '/operitapp',
        '/operitapp/workspaces',
        '/virtual',
        '/virtual/android/sdcard',
        '/virtual/android/root',
        '/virtual/linux',
        '/sdcard',
        '/storage/emulated/0',
        'relative/project',
        'content://com.android.externalstorage.documents/tree/primary%3ADownload',
      ]) {
        expect(workspaceConfigPathProblem(root), isNotNull, reason: root);
      }
      for (final folder in <String>[
        appWorkspaceConfigDefaultPath,
        downloadOperitWorkspacePath,
        '/sdcard/Download/Operit/web',
        '/virtual/linux/home/user/project',
        '/virtual/android/documents/MyProject',
      ]) {
        expect(workspaceConfigPathProblem(folder), isNull, reason: folder);
      }
    });

    test('errno 30 becomes a writable-folder fix, not a raw error', () {
      final message = describeWorkspaceConfigError(
        Exception(
          "FileSystemException: Cannot create file, path = "
          "'/operitapp/workspaces/web/.operit/config.json' "
          '(OS Error: Read-only file system, errno = 30)',
        ),
        '/operitapp/workspaces/web',
      );
      expect(message, contains('not writable'));
      expect(message, contains('Pick folder'));
    });
  });

  test('unknown keys survive at the top level and inside sections', () {
    final config = WorkspaceConfigData.fromJsonText(
      jsonEncode(<String, Object?>{
        'projectType': 'web',
        'customTop': <String, Object?>{'keep': 1},
        'server': <String, Object?>{
          'enabled': true,
          'port': 9000,
          'customServer': 'keep',
        },
        'preview': <String, Object?>{'customPreview': true},
        'export': <String, Object?>{'customExport': 2},
        'watch': <String, Object?>{'customWatch': 'keep'},
      }),
    );
    final saved = jsonDecode(config.toJsonText()) as Map<String, Object?>;
    expect(saved['customTop'], <String, Object?>{'keep': 1});
    expect((saved['server'] as Map)['customServer'], 'keep');
    expect((saved['server'] as Map)['port'], 9000);
    expect((saved['preview'] as Map)['customPreview'], true);
    expect((saved['export'] as Map)['customExport'], 2);
    expect((saved['watch'] as Map)['customWatch'], 'keep');
  });

  testWidgets('loads and saves the default app workspace out of the box', (
    tester,
  ) async {
    String? readPath;
    String? writtenPath;
    String? writtenContent;
    await tester.pumpWidget(
      _host(
        WorkspaceConfigEditor(
          workspaceRoot: '/operitapp/workspaces',
          readConfig: (path) async {
            readPath = path;
            return null;
          },
          writeConfig: (path, content) async {
            writtenPath = path;
            writtenContent = content;
            return '$path/.operit/config.json';
          },
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(readPath, '/operitapp/workspaces/web');
    expect(find.textContaining('No config yet'), findsOneWidget);

    await tester.ensureVisible(find.text('Save config'));
    await tester.tap(find.text('Save config'));
    await tester.pumpAndSettle();
    expect(writtenPath, '/operitapp/workspaces/web');
    expect((jsonDecode(writtenContent!) as Map)['projectType'], 'web');
    expect(
      find.text('Saved /operitapp/workspaces/web/.operit/config.json'),
      findsOneWidget,
    );
  });

  testWidgets('saving without loading first still preserves unknown keys', (
    tester,
  ) async {
    String? writtenContent;
    await tester.pumpWidget(
      _host(
        WorkspaceConfigEditor(
          workspaceRoot: '/operitapp/workspaces/web',
          autoLoad: false,
          readConfig: (path) async => jsonEncode(<String, Object?>{
            'customTop': 'keep',
            'server': <String, Object?>{'customServer': 'keep'},
          }),
          writeConfig: (path, content) async {
            writtenContent = content;
            return '$path/.operit/config.json';
          },
        ),
      ),
    );
    await tester.ensureVisible(find.text('Save config'));
    await tester.tap(find.text('Save config'));
    await tester.pumpAndSettle();
    final saved = jsonDecode(writtenContent!) as Map<String, Object?>;
    expect(saved['customTop'], 'keep');
    expect((saved['server'] as Map)['customServer'], 'keep');
  });

  testWidgets('a bare root shows fix actions instead of attempting a save', (
    tester,
  ) async {
    var writes = 0;
    await tester.pumpWidget(
      _host(
        WorkspaceConfigEditor(
          workspaceRoot: '/operitapp/workspaces/web',
          autoLoad: false,
          readConfig: (path) async => null,
          writeConfig: (path, content) async {
            writes++;
            return path;
          },
        ),
      ),
    );
    await tester.enterText(
      find.byType(TextField).first,
      '/operitapp/workspaces',
    );
    await tester.ensureVisible(find.text('Save config'));
    await tester.tap(find.text('Save config'));
    await tester.pumpAndSettle();
    expect(writes, 0);
    // The helper text also mentions a bare storage root; assert the
    // validation error itself, exactly once.
    expect(
      find.textContaining('is a storage root, not a workspace folder'),
      findsOneWidget,
    );
    expect(find.text('Use app workspace'), findsOneWidget);
    expect(find.text('Pick a writable folder'), findsOneWidget);

    await tester.tap(find.text('Use app workspace'));
    await tester.pumpAndSettle();
    expect(find.textContaining('No config yet'), findsOneWidget);
  });

  testWidgets('folder picker mounts a SAF folder and loads it', (tester) async {
    String? readPath;
    await tester.pumpWidget(
      _host(
        WorkspaceConfigEditor(
          workspaceRoot: '/operitapp/workspaces',
          readConfig: (path) async {
            readPath = path;
            return null;
          },
          writeConfig: (path, content) async => path,
          pickFolder: () async => '/virtual/android/documents/MyProject',
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Pick folder'));
    await tester.tap(find.text('Pick folder'));
    await tester.pumpAndSettle();
    expect(readPath, '/virtual/android/documents/MyProject');
    expect(
      find.textContaining('/virtual/android/documents/MyProject'),
      findsWidgets,
    );
  });

  testWidgets('an unwritable folder explains the fix with actions', (
    tester,
  ) async {
    await tester.pumpWidget(
      _host(
        WorkspaceConfigEditor(
          workspaceRoot: '/virtual/android/root',
          autoLoad: false,
          readConfig: (path) async => null,
          writeConfig: (path, content) async =>
              throw Exception('Read-only file system, errno = 30'),
        ),
      ),
    );
    // /virtual/android/root is a bare root, so use a folder under it.
    await tester.enterText(
      find.byType(TextField).first,
      '/virtual/android/root/project',
    );
    await tester.ensureVisible(find.text('Save config'));
    await tester.tap(find.text('Save config'));
    await tester.pumpAndSettle();
    expect(find.textContaining('not writable'), findsOneWidget);
    expect(find.text('Use app workspace'), findsOneWidget);
    expect(find.text('Pick a writable folder'), findsOneWidget);
  });
}
