import settingsScreen from "./settings.ui.js";
import {
  loadCodeRunnerConfig, normalizeCodeRunnerConfig, saveCodeRunnerConfig,
  type CodeRunnerConfig,
} from "./config";

const SETTINGS_ROUTE = "toolpkg:com.operit.code_runner:ui:settings";

/** Reads or saves settings through the plugin's main runtime. */
export async function settingsRequest(
  request: { action: "read" | "save" } & Partial<CodeRunnerConfig>,
): Promise<CodeRunnerConfig> {
  const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  if (request.action === "save") {
    const stored = await loadCodeRunnerConfig(deps);
    const next = normalizeCodeRunnerConfig({ ...stored, ...request });
    await saveCodeRunnerConfig(deps, next);
    return next;
  }
  if (request.action !== "read") throw new Error("Unknown code runner settings action");
  return loadCodeRunnerConfig(deps);
}

ToolPkg.ipc.on("code_runner.settings", settingsRequest);

/** Registers the settings UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "Code Runner", en: "Code Runner" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "code-runner-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "PlayArrow", order: 167 });
  return true;
}
