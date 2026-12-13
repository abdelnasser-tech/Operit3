import settingsScreen from "./settings.ui.js";
import {
  loadApkEditorConfig, normalizeApkEditorConfig, saveApkEditorConfig,
  type ApkEditorConfig,
} from "./config";

const SETTINGS_ROUTE = "toolpkg:com.operit.apk_editor:ui:settings";

/** Reads or saves settings through the plugin's main runtime. */
export async function settingsRequest(
  request: { action: "read" | "save" } & Partial<ApkEditorConfig>,
): Promise<ApkEditorConfig> {
  const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  if (request.action === "save") {
    const stored = await loadApkEditorConfig(deps);
    const next = normalizeApkEditorConfig({ ...stored, ...request });
    await saveApkEditorConfig(deps, next);
    return next;
  }
  if (request.action !== "read") throw new Error("Unknown APK Editor settings action");
  return loadApkEditorConfig(deps);
}

ToolPkg.ipc.on("apk_editor.settings", settingsRequest);

/** Registers the settings UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "APK Editor", en: "APK Editor" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "apk-editor-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "Build", order: 172 });
  return true;
}
