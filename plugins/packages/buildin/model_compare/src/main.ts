import settingsScreen from "./settings.ui.js";
import { loadModelCompareConfig, normalizeModelCompareConfig, saveModelCompareConfig, type ModelCompareConfig } from "./config";

const SETTINGS_ROUTE = "toolpkg:com.operit.model_compare:ui:settings";

/** Reads or saves settings through the plugin's main runtime. */
export async function settingsRequest(request: { action: "read" | "save" } & Partial<ModelCompareConfig>): Promise<ModelCompareConfig> {
  const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  if (request.action === "save") {
    const stored = await loadModelCompareConfig(deps);
    const next = normalizeModelCompareConfig({ ...stored, ...request });
    await saveModelCompareConfig(deps, next);
    return next;
  }
  if (request.action !== "read") throw new Error("Unknown model compare settings action");
  return loadModelCompareConfig(deps);
}

ToolPkg.ipc.on("model_compare.settings", settingsRequest);

/** Registers the settings UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "模型对比", en: "Model Compare" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "model-compare-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "CompareArrows", order: 190 });
  return true;
}
