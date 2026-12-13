import settingsScreen from "./settings.ui.js";
import {
  PC_AGENT_RESOURCE_KEY, effectiveWindowsControlConfig, loadWindowsControlConfig,
  normalizeWindowsControlConfig, parsePastedAgentConfig, saveWindowsControlConfig,
  type WindowsControlConfig,
} from "./config";
import { windowsTestConnection, type AgentDeps } from "./agent";

const SETTINGS_ROUTE = "toolpkg:com.operit.windows_bundle:ui:settings";

export interface SettingsReply {
  config: Omit<WindowsControlConfig, "token"> & { tokenConfigured: boolean };
  effective: Record<string, unknown>;
  health: Record<string, unknown> | null;
  exportedPath: string;
}

function fileDeps() {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

export function agentDeps(config: WindowsControlConfig): AgentDeps {
  return {
    config,
    getEnv: (name: string) => getEnv(name),
    http: async (options) => {
      const response = await Tools.Net.http(options);
      return { statusCode: response.statusCode, content: response.content, url: response.url };
    },
    saveLargeOutput: async (fileName: string, content: string) => {
      await Tools.Files.mkdir(OPERIT_CLEAN_ON_EXIT_DIR, true);
      const filePath = `${OPERIT_CLEAN_ON_EXIT_DIR}/${fileName}`;
      await Tools.Files.write(filePath, content, false);
      return filePath;
    },
  };
}

function replyConfig(config: WindowsControlConfig): SettingsReply["config"] {
  const { token, ...rest } = config;
  return { ...rest, tokenConfigured: token !== "" };
}

/**
 * Setup screen backend. Actions: read stored settings, save them,
 * save and run the real connection test, apply the pasted wizard
 * config and test, or export and share the PC agent ZIP resource.
 * The stored token is never sent back to the screen; an empty token
 * field on save keeps the stored token, and clearToken wipes it.
 */
export async function settingsRequest(
  request: {
    action: "read" | "save" | "test" | "paste" | "export";
    pastedConfig?: string;
    clearToken?: boolean;
    share?: boolean;
  } & Partial<WindowsControlConfig>,
): Promise<SettingsReply> {
  const deps = fileDeps();
  const getEnvValue = (name: string) => getEnv(name);
  const stored = await loadWindowsControlConfig(deps);

  if (request.action === "read") {
    return {
      config: replyConfig(stored),
      effective: effectiveWindowsControlConfig(stored, getEnvValue),
      health: null,
      exportedPath: "",
    };
  }

  if (request.action === "export") {
    const path = await ToolPkg.readResource(PC_AGENT_RESOURCE_KEY, "operit-pc-agent.zip");
    if (!path) throw new Error("Installer resource not found in the Windows Control package.");
    if (request.share !== false) {
      await Tools.Files.share(path, "Operit PC Agent");
    }
    return {
      config: replyConfig(stored),
      effective: effectiveWindowsControlConfig(stored, getEnvValue),
      health: null,
      exportedPath: path,
    };
  }

  if (request.action !== "save" && request.action !== "test" && request.action !== "paste") {
    throw new Error("Unknown windows control settings action");
  }

  const { action: _action, pastedConfig, clearToken, share: _share, ...fields } = request;
  const pasted = request.action === "paste" ? parsePastedAgentConfig(pastedConfig ?? "") : {};
  const merged: WindowsControlConfig = normalizeWindowsControlConfig({ ...stored, ...fields, ...pasted });
  if (clearToken === true) {
    merged.token = "";
  } else if (!merged.token && stored.token && request.action !== "paste") {
    merged.token = stored.token;
  }
  await saveWindowsControlConfig(deps, merged);

  let health: Record<string, unknown> | null = null;
  if (request.action === "test" || request.action === "paste") {
    health = await windowsTestConnection(agentDeps(merged), {});
  }
  return {
    config: replyConfig(merged),
    effective: effectiveWindowsControlConfig(merged, getEnvValue),
    health,
    exportedPath: "",
  };
}

ToolPkg.ipc.on("windows_control.settings", settingsRequest);

/** Registers the Windows Quick Setup UI route and toolbox entry. */
export function registerToolPkg(): boolean {
  const title = { zh: "Windows Quick Setup", en: "Windows Quick Setup" };
  ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settingsScreen });
  ToolPkg.registerNavigationEntry({ id: "windows-control-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "DesktopWindows", order: 169 });
  return true;
}
