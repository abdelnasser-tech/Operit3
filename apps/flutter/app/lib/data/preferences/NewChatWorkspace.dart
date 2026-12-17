// ignore_for_file: file_names

import 'package:flutter/foundation.dart';

import '../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import 'SystemSettingsStore.dart';
import 'WorkspaceDefaults.dart';

/// New chat creation honoring the default workspace setting.
///
/// Every user initiated new chat goes through here so the setting is
/// honored the same way from the drawer, the slash command, startup,
/// and the model selector. An explicit workspace, for example from a
/// workspace section in the sidebar, always wins over the default.
/// Scheduled automations, the floating window, and voice entry keep
/// their private workspace on purpose: they are not the user opening a
/// chat, and binding them to a project workspace would change what
/// they can touch without being asked.
///
/// The resolved workspace becomes the chat Primary grant with edit
/// access, recorded through setChatWorkspaceGrants so the grants sheet
/// and every existing reader agree. A configured workspace that was
/// deleted falls back to a private chat workspace with a plain reason
/// in [NewChatResult.fallbackReason], never a crash.
class NewChatResult {
  const NewChatResult({
    required this.chatId,
    required this.workspaceId,
    this.fallbackReason,
  });

  final String chatId;

  /// Primary workspace the chat was bound to, null for private.
  final String? workspaceId;

  /// Plain reason the configured default was not used, when it was not.
  final String? fallbackReason;
}

/// Resolves the workspace a new chat should start in, creating the app
/// workspace on first use when that mode is selected and none exists.
Future<DefaultWorkspaceResolution> resolveNewChatWorkspace({
  required GeneratedCoreProxyClients clients,
  String? explicitWorkspaceId,
}) async {
  final explicit = explicitWorkspaceId?.trim();
  if (explicit != null && explicit.isNotEmpty) {
    return DefaultWorkspaceResolution(workspaceId: explicit);
  }
  final settings = await SystemSettingsStore.instance.load();
  final defaults = settings.workspaceDefaults;
  if (defaults.defaultWorkspaceMode == DefaultWorkspaceMode.privateChat) {
    return const DefaultWorkspaceResolution();
  }
  final service = clients.application.workspaceService();
  final workspaces = await service.listWorkspaces();
  final resolution = resolveDefaultWorkspace(
    settings: defaults,
    workspaces: <WorkspaceChoice>[
      for (final workspace in workspaces)
        WorkspaceChoice(
          id: workspace.id,
          isAppWorkspace: workspace.kind == core_proxy.WorkspaceKind.app,
          createdAt: workspace.createdAt,
        ),
    ],
  );
  if (resolution.fallbackReason == appWorkspaceMissingReason) {
    final created = await service.createWorkspaceFromSource(
      name: 'App workspace',
      kind: 'App',
      path: '/operitapp/workspaces/app',
      source: null,
    );
    return DefaultWorkspaceResolution(workspaceId: created.id);
  }
  return resolution;
}

/// Creates one new chat honoring the default workspace setting, binds
/// the Primary grant, and records the workspace as last used.
Future<NewChatResult> createNewChatWithDefaults({
  required GeneratedCoreProxyClients clients,
  bool setAsCurrentChat = true,
  String? explicitWorkspaceId,
  String? sourceChatId,
  String? parentChatId,
  Object? input,
}) async {
  final resolution = await resolveNewChatWorkspace(
    clients: clients,
    explicitWorkspaceId: explicitWorkspaceId,
  );
  final chatId = await clients.chatRuntimeHolderMain.createNewChat(
    setAsCurrentChat: setAsCurrentChat,
    sourceChatId: sourceChatId,
    parentChatId: parentChatId,
    workspaceId: resolution.workspaceId,
    input: input,
  );
  final workspaceId = resolution.workspaceId;
  if (workspaceId != null) {
    // Record the explicit Primary grant. The chat row already carries
    // the workspace, so a failure here leaves a working primary binding
    // and only loses the stored grant row; log it plainly.
    try {
      await clients.application.workspaceService().setChatWorkspaceGrants(
        chatId: chatId,
        grants: <core_proxy.ChatWorkspaceGrant>[
          core_proxy.ChatWorkspaceGrant(
            workspaceId: workspaceId,
            access: core_proxy.WorkspaceAccess.edit,
            primary: true,
          ),
        ],
      );
    } catch (error) {
      debugPrint('Primary workspace grant not recorded for $chatId: $error');
    }
    await recordLastUsedWorkspace(workspaceId);
  }
  if (resolution.fallbackReason != null) {
    debugPrint('New chat workspace fallback: ${resolution.fallbackReason}');
  }
  return NewChatResult(
    chatId: chatId,
    workspaceId: workspaceId,
    fallbackReason: resolution.fallbackReason,
  );
}

/// Records [workspaceId] as the last used primary workspace, saving
/// only when it changed. Called by new chat creation and by the switch
/// workspace sheet when the user saves a primary workspace.
Future<void> recordLastUsedWorkspace(String? workspaceId) async {
  final settings = SystemSettingsStore.current.value;
  final updated = settings.workspaceDefaults.withLastUsed(workspaceId);
  if (identical(updated, settings.workspaceDefaults)) return;
  try {
    await SystemSettingsStore.instance.save(
      settings.copyWith(workspaceDefaults: updated),
    );
  } catch (error) {
    debugPrint('Last used workspace not saved: $error');
  }
}
