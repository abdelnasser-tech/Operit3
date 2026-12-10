import settingsScreen from "./settings.ui.js";
import { loadDocumentChatConfig, normalizeDocumentChatConfig, saveDocumentChatConfig, type DocumentChatConfig } from "./config";

const SETTINGS_ROUTE = "toolpkg:com.operit.document_chat:ui:settings";

/** Reads or saves settings through the plugin's main runtime. */
export async function settingsRequest(request: { action: "read" | "save" } & Partial<DocumentChatConfig>): Promise<DocumentChatConfig> {
  const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  if (request.action === "save") {
    const stored = await loadDocumentChatConfig(deps);
    const next = normalizeDocumentChatConfig({ ...stored, ...request });
    await saveDocumentChatConfig(deps, next);
    return next;
  }
  if (request.action !== "read") throw new Error("Unknown document chat settings action");
  return loadDocumentChatConfig(deps);
}

ToolPkg.ipc.on("document_chat.settings", settingsRequest);

/** Registers the settings UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "文档问答", en: "Document Chat" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "document-chat-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "Description", order: 180 });
  return true;
}
