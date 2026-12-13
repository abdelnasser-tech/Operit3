import settingsScreen from "./settings.ui.js";
import {
  loadToolboxConfig, normalizeToolboxConfig, saveToolboxConfig,
  type ToolboxConfig,
} from "./config";

const SETTINGS_ROUTE = "toolpkg:com.operit.toolbox:ui:settings";

/** Reads or saves settings through the plugin's main runtime. */
export async function settingsRequest(
  request: { action: "read" | "save" } & Partial<ToolboxConfig>,
): Promise<ToolboxConfig> {
  const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  if (request.action === "save") {
    const stored = await loadToolboxConfig(deps);
    const next = normalizeToolboxConfig({ ...stored, ...request });
    await saveToolboxConfig(deps, next);
    return next;
  }
  if (request.action !== "read") throw new Error("Unknown toolbox settings action");
  return loadToolboxConfig(deps);
}

ToolPkg.ipc.on("toolbox.settings", settingsRequest);

/** Registers the settings UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "工具箱", en: "Toolbox" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "toolbox-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "Functions", order: 165 });
  return true;
}
