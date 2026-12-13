import settingsScreen from "./settings.ui.js";
import {
  effectiveRemoteOperitConfig, loadRemoteOperitConfig, normalizeRemoteOperitConfig,
  saveRemoteOperitConfig, type RemoteOperitConfig,
} from "./config";
import { testConnection, type RemoteDevice } from "./remote";

const SETTINGS_ROUTE = "toolpkg:com.operit.remote_operit_bundle:ui:settings";

export interface SettingsReply {
  config: RemoteOperitConfig;
  effective: Record<string, unknown>;
  health: Record<string, unknown> | null;
}

/**
 * Reads, saves, or saves and tests settings through the main runtime.
 * The test is a real peer-link catalog round trip to the paired
 * device, the same check remote_operit_test_connection runs.
 */
export async function settingsRequest(
  request: { action: "read" | "save" | "test" } & Partial<RemoteOperitConfig>,
): Promise<SettingsReply> {
  const fileDeps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
  const getEnvValue = (name: string) => getEnv(name);
  if (request.action === "read") {
    const config = await loadRemoteOperitConfig(fileDeps);
    return { config, effective: effectiveRemoteOperitConfig(config, getEnvValue), health: null };
  }
  if (request.action !== "save" && request.action !== "test") {
    throw new Error("Unknown remote operit settings action");
  }
  const stored = await loadRemoteOperitConfig(fileDeps);
  const config = normalizeRemoteOperitConfig({ ...stored, ...request });
  await saveRemoteOperitConfig(fileDeps, config);
  let health: Record<string, unknown> | null = null;
  if (request.action === "test") {
    try {
      health = await testConnection({
        config,
        getEnv: getEnvValue,
        device: (nodeId: string, timeoutMs: number) =>
          Tools.device(nodeId, { timeoutMs }) as unknown as RemoteDevice,
        saveConfig: (next) => saveRemoteOperitConfig(fileDeps, next),
        schedule: (delayMs: number, run: () => void) => { setTimeout(run, delayMs); },
      }, {});
    } catch (error) {
      health = {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
  return { config, effective: effectiveRemoteOperitConfig(config, getEnvValue), health };
}

ToolPkg.ipc.on("remote_operit.settings", settingsRequest);

/** Registers the setup UI route and the toolbox navigation entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "Remote Operit Setup", en: "Remote Operit Setup" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "remote-operit-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "Devices", order: 168 });
  return true;
}
