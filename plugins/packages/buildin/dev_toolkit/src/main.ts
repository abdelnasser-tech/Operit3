import settingsScreen from "./settings.ui.js";
import { loadDevToolkitConfig, normalizeDevToolkitConfig, saveDevToolkitConfig, type DevToolkitConfig } from "./config";

const SETTINGS_ROUTE = "toolpkg:com.operit.dev_toolkit:ui:settings";

/** Reads or saves settings through the plugin's main runtime. */
export async function settingsRequest(request: { action: "read" | "save" } & Partial<DevToolkitConfig>): Promise<DevToolkitConfig> {
  const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  if (request.action === "save") {
    const stored = await loadDevToolkitConfig(deps);
    const next = normalizeDevToolkitConfig({ ...stored, ...request });
    await saveDevToolkitConfig(deps, next);
    return next;
  }
  if (request.action !== "read") throw new Error("Unknown dev toolkit settings action");
  return loadDevToolkitConfig(deps);
}

ToolPkg.ipc.on("dev_toolkit.settings", settingsRequest);

/** Registers the settings UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "开发者工具箱", en: "Dev Toolkit" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "dev-toolkit-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "Build", order: 170 });
  return true;
}
