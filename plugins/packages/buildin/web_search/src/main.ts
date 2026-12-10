import screen from "./ui/web_search_settings/index.ui.js";
import { loadWebSearchConfig, saveWebSearchConfig, normalizeWebSearchConfig, WEB_SEARCH_PROVIDERS, type WebSearchConfig } from "./config";

export type WebSearchSettingsAction = "read" | "save";

export interface WebSearchSettingsRequest {
  action: WebSearchSettingsAction;
  config?: Partial<WebSearchConfig>;
}

export interface WebSearchSettingsSnapshot {
  config: WebSearchConfig;
  providers: typeof WEB_SEARCH_PROVIDERS;
}

async function configFiles(): Promise<{ configDir: string; files: { exists(path: string): Promise<{ exists: boolean }>; read(path: string): Promise<{ content: string } | string>; mkdir(path: string, recursive?: boolean): Promise<unknown>; write(path: string, content: string, overwrite?: boolean): Promise<unknown> } }> {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

/** Reads or saves the Web Search settings. Keys are stored locally in the plugin config dir, never logged. */
export async function settingsRequest(request: WebSearchSettingsRequest): Promise<WebSearchSettingsSnapshot> {
  const deps = await configFiles();
  if (request.action === "save") {
    if (!request.config || typeof request.config !== "object") throw new Error("Invalid web search settings");
    const current = await loadWebSearchConfig(deps);
    const merged: WebSearchConfig = normalizeWebSearchConfig({ ...current, ...request.config });
    await saveWebSearchConfig(deps, merged);
    return { config: merged, providers: WEB_SEARCH_PROVIDERS };
  }
  if (request.action !== "read") throw new Error("Unknown web search settings action");
  const config = await loadWebSearchConfig(deps);
  return { config, providers: WEB_SEARCH_PROVIDERS };
}

ToolPkg.ipc.on("web_search.settings", settingsRequest);

const WEB_SEARCH_ROUTE = "toolpkg:com.operit.web_search:ui:settings";

/** Registers the Web Search settings screen. Search tools live in the web_search_tools subpackage. */
export function registerToolPkg(): boolean {
  const title = { zh: "网络搜索", en: "Web Search" };
  ToolPkg.registerUiRoute({ id: "settings", route: WEB_SEARCH_ROUTE, title, runtime: "compose_dsl", screen });
  ToolPkg.registerNavigationEntry({ id: "web-search-settings", route: WEB_SEARCH_ROUTE, title, surface: "toolbox", icon: "Search", order: 200 });
  ToolPkg.registerNavigationEntry({ id: "web-search-settings-sidebar", route: WEB_SEARCH_ROUTE, title, surface: "main_sidebar_plugins", icon: "Search", order: 200 });
  return true;
}
