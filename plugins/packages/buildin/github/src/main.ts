import settingsScreen from "./settings.ui.js";
import {
  loadGithubConfig, normalizeGithubConfig, saveGithubConfig,
  type GithubConfig,
} from "./config";

const SETTINGS_ROUTE = "toolpkg:com.operit.github:ui:settings";

/** Reads or saves settings through the plugin's main runtime. */
export async function settingsRequest(
  request: { action: "read" | "save" } & Partial<GithubConfig>,
): Promise<GithubConfig> {
  const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  if (request.action === "save") {
    const stored = await loadGithubConfig(deps);
    const next = normalizeGithubConfig({ ...stored, ...request });
    await saveGithubConfig(deps, next);
    return next;
  }
  if (request.action !== "read") throw new Error("Unknown github settings action");
  return loadGithubConfig(deps);
}

ToolPkg.ipc.on("github.settings", settingsRequest);

/** Registers the settings UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "GitHub", en: "GitHub" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "github-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "Code", order: 166 });
  return true;
}
