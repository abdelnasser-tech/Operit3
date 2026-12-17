// ignore_for_file: file_names

/// Default workspace for new chats and the global project tools trust
/// mode.
///
/// Background: AndroidHarness and its forks ask the user to trust the
/// workspace MCP and project tools for every new chat, because each new
/// chat gets a fresh private workspace and there is no default workspace
/// setting. Stock AndroidHarness inherits the current project workspace.
/// Operit 3 fixes both halves: a default workspace for new chats, and a
/// global trust mode so the prompt never repeats per chat.
///
/// Operit 3 has no workspace MCP config trust prompt of its own. Project
/// tools here are the non-built-in public tools (MCP server tools and
/// package tools) that pass through the Rust tool execution preflight in
/// AIToolHandler, governed by per-tool Allow, Ask, or Forbid overrides
/// and the global AI permission mode. The trust mode below is enforced
/// in that same preflight, ahead of the global mode and never weakening
/// a per-tool Forbid or Ask. Rust reads this object from
/// system_settings_v1 under the workspaceDefaults key, the same file
/// SystemSettingsStore writes, and records approved project tool
/// fingerprints back into knownProjectTools.
library;

/// Which workspace a brand new chat starts in when the user did not pick
/// one explicitly, for example from a workspace section in the sidebar.
enum DefaultWorkspaceMode {
  /// Fresh private chat workspace, no connected workspace. This is the
  /// behavior before this setting existed, so it stays the default.
  privateChat,

  /// The app workspace: the oldest workspace of kind App, created on
  /// first use when none exists yet.
  appWorkspace,

  /// The workspace most recently used as a chat primary workspace.
  lastUsed,

  /// One specific workspace the user chose in settings.
  specific,
}

/// Global trust mode for project tools, matching the AndroidHarness
/// wording. Applies to every chat and workspace unless a per-workspace
/// override is set.
enum ProjectToolsTrustMode {
  /// Ask before a project tool runs the first time, and again when its
  /// shape changed since it was approved. The default.
  askNewAndChanged,

  /// Ask before a project tool runs the first time. Later changes run
  /// without asking.
  askNewOnly,

  /// Never ask. Project tools added later, including after a git pull,
  /// run without asking. Explicit user choice only.
  trustEverything,

  /// Project tools never run.
  neverRun,
}

/// What the trust gate decides for one project tool call.
enum ProjectToolTrustDecision {
  /// Run without a trust prompt.
  run,

  /// Ask the user first, record the tool when approved.
  ask,

  /// Block the tool without asking.
  block,
}

/// Stored settings for the default workspace and project tools trust.
class WorkspaceDefaultsSettings {
  const WorkspaceDefaultsSettings({
    this.defaultWorkspaceMode = DefaultWorkspaceMode.privateChat,
    this.specificWorkspaceId,
    this.lastUsedWorkspaceId,
    this.trustMode = ProjectToolsTrustMode.askNewAndChanged,
    this.perWorkspaceTrust = const <String, ProjectToolsTrustMode>{},
    this.knownProjectTools = const <String, String>{},
  });

  factory WorkspaceDefaultsSettings.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    return WorkspaceDefaultsSettings(
      defaultWorkspaceMode: _enum(
        DefaultWorkspaceMode.values,
        json['defaultWorkspaceMode'],
        DefaultWorkspaceMode.privateChat,
      ),
      specificWorkspaceId: _id(json['specificWorkspaceId']),
      lastUsedWorkspaceId: _id(json['lastUsedWorkspaceId']),
      trustMode: _enum(
        ProjectToolsTrustMode.values,
        json['trustMode'],
        ProjectToolsTrustMode.askNewAndChanged,
      ),
      perWorkspaceTrust: _trustOverrides(json['perWorkspaceTrust']),
      knownProjectTools: _stringMap(json['knownProjectTools']),
    );
  }

  final DefaultWorkspaceMode defaultWorkspaceMode;

  /// Workspace chosen for [DefaultWorkspaceMode.specific], by id.
  final String? specificWorkspaceId;

  /// Most recent primary workspace, for [DefaultWorkspaceMode.lastUsed].
  final String? lastUsedWorkspaceId;

  /// Global project tools trust mode.
  final ProjectToolsTrustMode trustMode;

  /// Per-workspace trust overrides, keyed by workspace id. An override
  /// wins over [trustMode] for chats whose primary workspace matches.
  final Map<String, ProjectToolsTrustMode> perWorkspaceTrust;

  /// Approved project tools, name to shape fingerprint, recorded by the
  /// Rust preflight after approval or under trust everything. The Dart
  /// side only carries this through saves so it is never wiped.
  final Map<String, String> knownProjectTools;

  WorkspaceDefaultsSettings copyWith({
    DefaultWorkspaceMode? defaultWorkspaceMode,
    String? specificWorkspaceId,
    bool clearSpecificWorkspaceId = false,
    String? lastUsedWorkspaceId,
    bool clearLastUsedWorkspaceId = false,
    ProjectToolsTrustMode? trustMode,
    Map<String, ProjectToolsTrustMode>? perWorkspaceTrust,
    Map<String, String>? knownProjectTools,
  }) {
    return WorkspaceDefaultsSettings(
      defaultWorkspaceMode: defaultWorkspaceMode ?? this.defaultWorkspaceMode,
      specificWorkspaceId: clearSpecificWorkspaceId
          ? null
          : specificWorkspaceId ?? this.specificWorkspaceId,
      lastUsedWorkspaceId: clearLastUsedWorkspaceId
          ? null
          : lastUsedWorkspaceId ?? this.lastUsedWorkspaceId,
      trustMode: trustMode ?? this.trustMode,
      perWorkspaceTrust: perWorkspaceTrust ?? this.perWorkspaceTrust,
      knownProjectTools: knownProjectTools ?? this.knownProjectTools,
    );
  }

  /// Records [workspaceId] as the last used primary workspace. Blank ids
  /// and repeats return this unchanged so callers can skip the save.
  WorkspaceDefaultsSettings withLastUsed(String? workspaceId) {
    final id = workspaceId?.trim();
    if (id == null || id.isEmpty || id == lastUsedWorkspaceId) return this;
    return copyWith(lastUsedWorkspaceId: id);
  }

  /// Effective trust mode for a chat whose primary workspace is
  /// [workspaceId], or the global mode when there is no override.
  ProjectToolsTrustMode trustModeForWorkspace(String? workspaceId) {
    if (workspaceId == null) return trustMode;
    return perWorkspaceTrust[workspaceId] ?? trustMode;
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'defaultWorkspaceMode': defaultWorkspaceMode.name,
    'specificWorkspaceId': specificWorkspaceId,
    'lastUsedWorkspaceId': lastUsedWorkspaceId,
    'trustMode': trustMode.name,
    'perWorkspaceTrust': <String, Object?>{
      for (final entry in perWorkspaceTrust.entries)
        entry.key: entry.value.name,
    },
    'knownProjectTools': knownProjectTools,
  };
}

T _enum<T extends Enum>(List<T> values, Object? name, T fallback) {
  for (final value in values) {
    if (value.name == name) return value;
  }
  return fallback;
}

String? _id(Object? value) {
  if (value is! String) return null;
  final trimmed = value.trim();
  return trimmed.isEmpty ? null : trimmed;
}

Map<String, ProjectToolsTrustMode> _trustOverrides(Object? value) {
  if (value is! Map) return const <String, ProjectToolsTrustMode>{};
  final result = <String, ProjectToolsTrustMode>{};
  for (final entry in value.entries) {
    final id = _id(entry.key);
    if (id == null) continue;
    for (final mode in ProjectToolsTrustMode.values) {
      if (mode.name == entry.value) result[id] = mode;
    }
  }
  return result;
}

Map<String, String> _stringMap(Object? value) {
  if (value is! Map) return const <String, String>{};
  return <String, String>{
    for (final entry in value.entries)
      if (entry.key is String && entry.value is String)
        entry.key as String: entry.value as String,
  };
}

/// One workspace as default resolution sees it: identity, kind, and age.
/// Kept free of the generated proxy models so resolution stays unit
/// testable without a runtime.
class WorkspaceChoice {
  const WorkspaceChoice({
    required this.id,
    required this.isAppWorkspace,
    required this.createdAt,
  });

  final String id;
  final bool isAppWorkspace;
  final int createdAt;
}

/// Outcome of resolving the default workspace for one new chat.
class DefaultWorkspaceResolution {
  const DefaultWorkspaceResolution({this.workspaceId, this.fallbackReason});

  /// Workspace to bind as Primary, or null for a private chat workspace.
  final String? workspaceId;

  /// Plain reason the configured default could not be used, when the
  /// resolution fell back to a private chat workspace. Null on success
  /// and for the private chat mode itself.
  final String? fallbackReason;
}

/// Resolves which workspace a new chat starts in.
///
/// A specific or last used workspace that no longer exists falls back to
/// a private chat workspace with a plain reason, never a crash and never
/// a binding to a deleted workspace. The app workspace mode picks the
/// oldest app workspace; when none exists the caller creates one, which
/// [needsAppWorkspaceCreation] reports through a null id plus the
/// [appWorkspaceMissingReason] sentinel.
DefaultWorkspaceResolution resolveDefaultWorkspace({
  required WorkspaceDefaultsSettings settings,
  required List<WorkspaceChoice> workspaces,
}) {
  final byId = <String, WorkspaceChoice>{
    for (final workspace in workspaces) workspace.id: workspace,
  };
  switch (settings.defaultWorkspaceMode) {
    case DefaultWorkspaceMode.privateChat:
      return const DefaultWorkspaceResolution();
    case DefaultWorkspaceMode.appWorkspace:
      final appWorkspaces =
          workspaces.where((workspace) => workspace.isAppWorkspace).toList()
            ..sort((a, b) => a.createdAt.compareTo(b.createdAt));
      if (appWorkspaces.isEmpty) {
        return const DefaultWorkspaceResolution(
          fallbackReason: appWorkspaceMissingReason,
        );
      }
      return DefaultWorkspaceResolution(workspaceId: appWorkspaces.first.id);
    case DefaultWorkspaceMode.lastUsed:
      final id = settings.lastUsedWorkspaceId;
      if (id == null) {
        return const DefaultWorkspaceResolution(
          fallbackReason:
              'No workspace has been used yet, so this chat starts in a '
              'private chat workspace.',
        );
      }
      if (!byId.containsKey(id)) {
        return const DefaultWorkspaceResolution(
          fallbackReason:
              'The last used workspace was deleted, so this chat starts '
              'in a private chat workspace.',
        );
      }
      return DefaultWorkspaceResolution(workspaceId: id);
    case DefaultWorkspaceMode.specific:
      final id = settings.specificWorkspaceId;
      if (id == null) {
        return const DefaultWorkspaceResolution(
          fallbackReason:
              'No default workspace is chosen yet, so this chat starts '
              'in a private chat workspace.',
        );
      }
      if (!byId.containsKey(id)) {
        return const DefaultWorkspaceResolution(
          fallbackReason:
              'The chosen default workspace was deleted, so this chat '
              'starts in a private chat workspace.',
        );
      }
      return DefaultWorkspaceResolution(workspaceId: id);
  }
}

/// Sentinel fallback reason meaning the caller should create the app
/// workspace and bind the new chat to it.
const String appWorkspaceMissingReason = 'app-workspace-missing';

/// Decides what the trust gate does for one project tool call. Mirrors
/// the Rust preflight decision exactly; the Rust side is the enforcer,
/// this copy drives settings explanations and tests.
///
/// [knownFingerprint] is the approved shape for this tool name, or null
/// when the tool was never approved. [fingerprint] is the current shape.
ProjectToolTrustDecision decideProjectToolTrust({
  required ProjectToolsTrustMode mode,
  required String? knownFingerprint,
  required String fingerprint,
}) {
  switch (mode) {
    case ProjectToolsTrustMode.neverRun:
      return ProjectToolTrustDecision.block;
    case ProjectToolsTrustMode.trustEverything:
      return ProjectToolTrustDecision.run;
    case ProjectToolsTrustMode.askNewOnly:
      return knownFingerprint == null
          ? ProjectToolTrustDecision.ask
          : ProjectToolTrustDecision.run;
    case ProjectToolsTrustMode.askNewAndChanged:
      return knownFingerprint == fingerprint
          ? ProjectToolTrustDecision.run
          : ProjectToolTrustDecision.ask;
  }
}

/// User facing label for one trust mode, AndroidHarness wording.
String projectToolsTrustModeLabel(ProjectToolsTrustMode mode) {
  return switch (mode) {
    ProjectToolsTrustMode.askNewAndChanged =>
      'Ask about new and changed tools',
    ProjectToolsTrustMode.askNewOnly => 'Ask about new tools only',
    ProjectToolsTrustMode.trustEverything => 'Trust everything',
    ProjectToolsTrustMode.neverRun => 'Never run them',
  };
}

/// User facing explanation for one trust mode, defaults stated plainly.
String projectToolsTrustModeDescription(ProjectToolsTrustMode mode) {
  return switch (mode) {
    ProjectToolsTrustMode.askNewAndChanged =>
      'Default. Asks once per project tool, in any chat, and again if '
          'the tool changes. The answer is remembered globally, not per '
          'chat.',
    ProjectToolsTrustMode.askNewOnly =>
      'Asks the first time a project tool runs. If the tool later '
          'changes, it runs without asking again.',
    ProjectToolsTrustMode.trustEverything =>
      'Never asks. Warning: project tools added later, including after '
          'a git pull, run without asking. Per-tool Ask and Forbid '
          'settings still apply.',
    ProjectToolsTrustMode.neverRun =>
      'Project tools, meaning MCP server tools and package tools, '
          'never run. Built-in tools are unaffected.',
  };
}

/// User facing label for one default workspace mode.
String defaultWorkspaceModeLabel(DefaultWorkspaceMode mode) {
  return switch (mode) {
    DefaultWorkspaceMode.privateChat => 'Private chat workspace',
    DefaultWorkspaceMode.appWorkspace => 'App workspace',
    DefaultWorkspaceMode.lastUsed => 'Last used workspace',
    DefaultWorkspaceMode.specific => 'A specific workspace',
  };
}

/// User facing explanation for one default workspace mode.
String defaultWorkspaceModeDescription(DefaultWorkspaceMode mode) {
  return switch (mode) {
    DefaultWorkspaceMode.privateChat =>
      'Default. Every new chat starts fresh with no connected '
          'workspace, exactly as before this setting.',
    DefaultWorkspaceMode.appWorkspace =>
      'New chats start in the app workspace, created on first use when '
          'none exists. It becomes the Primary workspace for new files.',
    DefaultWorkspaceMode.lastUsed =>
      'New chats start in the workspace most recently used as a chat '
          'Primary workspace. Falls back to a private chat workspace '
          'when none was used or it was deleted.',
    DefaultWorkspaceMode.specific =>
      'New chats start in the workspace chosen below. Falls back to a '
          'private chat workspace if it was deleted.',
  };
}
