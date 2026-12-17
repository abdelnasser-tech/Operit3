import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/SystemSettings.dart';
import 'package:operit2/data/preferences/WorkspaceDefaults.dart';

void main() {
  group('defaults preserve existing behavior', () {
    test('new chats start private and trust asks about new and changed', () {
      const defaults = WorkspaceDefaultsSettings();
      expect(defaults.defaultWorkspaceMode, DefaultWorkspaceMode.privateChat);
      expect(
        defaults.trustMode,
        ProjectToolsTrustMode.askNewAndChanged,
      );
      expect(const SystemSettings().workspaceDefaults.defaultWorkspaceMode,
          DefaultWorkspaceMode.privateChat);
    });

    test('malformed stored values fall back to defaults', () {
      final defaults = WorkspaceDefaultsSettings.fromJson(<String, Object?>{
        'defaultWorkspaceMode': 'bogus',
        'trustMode': 'trustEverythingPlease',
        'specificWorkspaceId': '   ',
        'perWorkspaceTrust': <String, Object?>{
          'ws-1': 'neverRun',
          'ws-2': 'bogus',
          '': 'trustEverything',
        },
      });
      expect(defaults.defaultWorkspaceMode, DefaultWorkspaceMode.privateChat);
      expect(defaults.trustMode, ProjectToolsTrustMode.askNewAndChanged);
      expect(defaults.specificWorkspaceId, isNull);
      expect(defaults.perWorkspaceTrust, <String, ProjectToolsTrustMode>{
        'ws-1': ProjectToolsTrustMode.neverRun,
      });
    });

    test('json round trip keeps every field', () {
      const defaults = WorkspaceDefaultsSettings(
        defaultWorkspaceMode: DefaultWorkspaceMode.specific,
        specificWorkspaceId: 'ws-9',
        lastUsedWorkspaceId: 'ws-3',
        trustMode: ProjectToolsTrustMode.askNewOnly,
        perWorkspaceTrust: <String, ProjectToolsTrustMode>{
          'ws-9': ProjectToolsTrustMode.trustEverything,
        },
        knownProjectTools: <String, String>{'mcp_tool': 'mcp_tool(path)'},
      );
      final restored = WorkspaceDefaultsSettings.fromJson(defaults.toJson());
      expect(restored.defaultWorkspaceMode, DefaultWorkspaceMode.specific);
      expect(restored.specificWorkspaceId, 'ws-9');
      expect(restored.lastUsedWorkspaceId, 'ws-3');
      expect(restored.trustMode, ProjectToolsTrustMode.askNewOnly);
      expect(
        restored.trustModeForWorkspace('ws-9'),
        ProjectToolsTrustMode.trustEverything,
      );
      expect(
        restored.trustModeForWorkspace('other'),
        ProjectToolsTrustMode.askNewOnly,
      );
      expect(restored.knownProjectTools['mcp_tool'], 'mcp_tool(path)');
      final settings = SystemSettings.fromJson(
        const SystemSettings(workspaceDefaults: defaults).toJson(),
      );
      expect(settings.workspaceDefaults.specificWorkspaceId, 'ws-9');
    });
  });

  group('default workspace resolution', () {
    const workspaces = <WorkspaceChoice>[
      WorkspaceChoice(id: 'app-new', isAppWorkspace: true, createdAt: 200),
      WorkspaceChoice(id: 'app-old', isAppWorkspace: true, createdAt: 100),
      WorkspaceChoice(id: 'project', isAppWorkspace: false, createdAt: 150),
    ];

    test('private mode binds nothing', () {
      final resolution = resolveDefaultWorkspace(
        settings: const WorkspaceDefaultsSettings(),
        workspaces: workspaces,
      );
      expect(resolution.workspaceId, isNull);
      expect(resolution.fallbackReason, isNull);
    });

    test('app workspace mode picks the oldest app workspace', () {
      final resolution = resolveDefaultWorkspace(
        settings: const WorkspaceDefaultsSettings(
          defaultWorkspaceMode: DefaultWorkspaceMode.appWorkspace,
        ),
        workspaces: workspaces,
      );
      expect(resolution.workspaceId, 'app-old');
    });

    test('app workspace mode with none asks the caller to create one', () {
      final resolution = resolveDefaultWorkspace(
        settings: const WorkspaceDefaultsSettings(
          defaultWorkspaceMode: DefaultWorkspaceMode.appWorkspace,
        ),
        workspaces: const <WorkspaceChoice>[],
      );
      expect(resolution.workspaceId, isNull);
      expect(resolution.fallbackReason, appWorkspaceMissingReason);
    });

    test('specific mode binds the chosen workspace', () {
      final resolution = resolveDefaultWorkspace(
        settings: const WorkspaceDefaultsSettings(
          defaultWorkspaceMode: DefaultWorkspaceMode.specific,
          specificWorkspaceId: 'project',
        ),
        workspaces: workspaces,
      );
      expect(resolution.workspaceId, 'project');
      expect(resolution.fallbackReason, isNull);
    });

    test('deleted specific workspace falls back plainly', () {
      final resolution = resolveDefaultWorkspace(
        settings: const WorkspaceDefaultsSettings(
          defaultWorkspaceMode: DefaultWorkspaceMode.specific,
          specificWorkspaceId: 'gone',
        ),
        workspaces: workspaces,
      );
      expect(resolution.workspaceId, isNull);
      expect(resolution.fallbackReason, contains('deleted'));
    });

    test('last used binds, tracks, and falls back after deletion', () {
      const defaults = WorkspaceDefaultsSettings(
        defaultWorkspaceMode: DefaultWorkspaceMode.lastUsed,
      );
      expect(
        resolveDefaultWorkspace(settings: defaults, workspaces: workspaces)
            .fallbackReason,
        contains('No workspace has been used yet'),
      );
      final tracked = defaults.withLastUsed('project');
      expect(tracked.lastUsedWorkspaceId, 'project');
      expect(
        resolveDefaultWorkspace(settings: tracked, workspaces: workspaces)
            .workspaceId,
        'project',
      );
      // Repeat and blank updates are no-ops so callers can skip saves.
      expect(identical(tracked.withLastUsed('project'), tracked), isTrue);
      expect(identical(tracked.withLastUsed('  '), tracked), isTrue);
      expect(identical(tracked.withLastUsed(null), tracked), isTrue);
      final deleted = resolveDefaultWorkspace(
        settings: tracked,
        workspaces: const <WorkspaceChoice>[],
      );
      expect(deleted.workspaceId, isNull);
      expect(deleted.fallbackReason, contains('deleted'));
    });
  });

  group('project tools trust decisions', () {
    test('ask about new and changed', () {
      const mode = ProjectToolsTrustMode.askNewAndChanged;
      expect(
        decideProjectToolTrust(
          mode: mode,
          knownFingerprint: null,
          fingerprint: 'tool(a)',
        ),
        ProjectToolTrustDecision.ask,
      );
      expect(
        decideProjectToolTrust(
          mode: mode,
          knownFingerprint: 'tool(a)',
          fingerprint: 'tool(a)',
        ),
        ProjectToolTrustDecision.run,
      );
      expect(
        decideProjectToolTrust(
          mode: mode,
          knownFingerprint: 'tool(a)',
          fingerprint: 'tool(a,b)',
        ),
        ProjectToolTrustDecision.ask,
      );
    });

    test('ask about new only ignores changes', () {
      const mode = ProjectToolsTrustMode.askNewOnly;
      expect(
        decideProjectToolTrust(
          mode: mode,
          knownFingerprint: null,
          fingerprint: 'tool(a)',
        ),
        ProjectToolTrustDecision.ask,
      );
      expect(
        decideProjectToolTrust(
          mode: mode,
          knownFingerprint: 'tool(a)',
          fingerprint: 'tool(a,b)',
        ),
        ProjectToolTrustDecision.run,
      );
    });

    test('trust everything and never run are absolute', () {
      expect(
        decideProjectToolTrust(
          mode: ProjectToolsTrustMode.trustEverything,
          knownFingerprint: null,
          fingerprint: 'tool(a)',
        ),
        ProjectToolTrustDecision.run,
      );
      expect(
        decideProjectToolTrust(
          mode: ProjectToolsTrustMode.neverRun,
          knownFingerprint: 'tool(a)',
          fingerprint: 'tool(a)',
        ),
        ProjectToolTrustDecision.block,
      );
    });

    test('labels match the AndroidHarness wording', () {
      expect(
        projectToolsTrustModeLabel(ProjectToolsTrustMode.askNewAndChanged),
        'Ask about new and changed tools',
      );
      expect(
        projectToolsTrustModeLabel(ProjectToolsTrustMode.askNewOnly),
        'Ask about new tools only',
      );
      expect(
        projectToolsTrustModeLabel(ProjectToolsTrustMode.trustEverything),
        'Trust everything',
      );
      expect(
        projectToolsTrustModeLabel(ProjectToolsTrustMode.neverRun),
        'Never run them',
      );
      expect(
        projectToolsTrustModeDescription(
          ProjectToolsTrustMode.trustEverything,
        ),
        contains('git pull'),
      );
    });
  });
}
