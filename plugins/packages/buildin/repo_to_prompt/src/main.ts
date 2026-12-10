import settingsScreen from "./settings.ui.js";
import { loadRepoToPromptConfig, normalizeRepoToPromptConfig, saveRepoToPromptConfig, type RepoToPromptConfig } from "./config";

const SETTINGS_ROUTE = "toolpkg:com.operit.repo_to_prompt:ui:settings";

/** Reads or saves settings through the plugin's main runtime. */
export async function settingsRequest(request: { action: "read" | "save" } & Partial<RepoToPromptConfig>): Promise<RepoToPromptConfig> {
  const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  if (request.action === "save") {
    const stored = await loadRepoToPromptConfig(deps);
    const next = normalizeRepoToPromptConfig({ ...stored, ...request });
    await saveRepoToPromptConfig(deps, next);
    return next;
  }
  if (request.action !== "read") throw new Error("Unknown repo-to-prompt settings action");
  return loadRepoToPromptConfig(deps);
}

ToolPkg.ipc.on("repo_to_prompt.settings", settingsRequest);

/** Registers the settings UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "仓库转提示词", en: "Repo to Prompt" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "repo-to-prompt-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "FolderCopy", order: 190 });
  return true;
}
