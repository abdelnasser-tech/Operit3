import screen from "./ui/web_search_settings/index.ui.js";
import { loadWebSearchConfig, saveWebSearchConfig, normalizeWebSearchConfig, providerReadiness, WEB_SEARCH_PROVIDERS, type ProviderReadiness, type WebSearchConfig } from "./config";
import { defaultSearchRuntime, testSearchProvider, type KeyTestResult, type SearchContext } from "./search";

export type { KeyTestResult } from "./search";

export type WebSearchSettingsAction = "read" | "save" | "test";

export interface WebSearchSettingsRequest {
  action: WebSearchSettingsAction;
  config?: Partial<WebSearchConfig>;
  /** Provider to test, for the "test" action. */
  provider?: string;
}

export interface WebSearchSaveStatus {
  saved: boolean;
  message: string;
  /** Keys that were checked and rejected, so they were NOT stored. The rest of the settings were still saved. */
  keyWarnings: string[];
}

export interface WebSearchSettingsSnapshot {
  config: WebSearchConfig;
  providers: typeof WEB_SEARCH_PROVIDERS;
  /** Harness readiness per provider id, computed with env keys included. */
  readiness: Record<string, ProviderReadiness>;
  test?: KeyTestResult;
  saveStatus?: WebSearchSaveStatus;
}

async function configFiles(): Promise<{ configDir: string; files: { exists(path: string): Promise<{ exists: boolean }>; read(path: string): Promise<{ content: string } | string>; mkdir(path: string, recursive?: boolean): Promise<unknown>; write(path: string, content: string, overwrite?: boolean): Promise<unknown> } }> {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

function readinessOf(config: WebSearchConfig): Record<string, ProviderReadiness> {
  const out: Record<string, ProviderReadiness> = {};
  for (const p of WEB_SEARCH_PROVIDERS) out[p.id] = providerReadiness(config, p.id, (name: string) => getEnv(name));
  return out;
}

function searchContext(config: WebSearchConfig): SearchContext {
  return { config, runtime: defaultSearchRuntime(), getEnv: (name: string) => getEnv(name) };
}

/** Reads, saves, or tests the Web Search settings. Keys are stored locally in the plugin config dir, never logged. */
export async function settingsRequest(request: WebSearchSettingsRequest): Promise<WebSearchSettingsSnapshot> {
  const deps = await configFiles();
  if (request.action === "test") {
    if (!request.provider || typeof request.provider !== "string") throw new Error("Choose a provider to test");
    const stored = await loadWebSearchConfig(deps);
    // Test the draft config from the screen when given, so a key can be
    // tested before it is saved (Harness: a bad paste never becomes the
    // stored credential). Fall back to the stored config.
    const draft = request.config && typeof request.config === "object"
      ? normalizeWebSearchConfig({ ...stored, ...request.config })
      : stored;
    const result = await testSearchProvider(request.provider.trim().toLowerCase(), searchContext(draft));
    return { config: draft, providers: WEB_SEARCH_PROVIDERS, readiness: readinessOf(draft), test: result };
  }
  if (request.action === "save") {
    if (!request.config || typeof request.config !== "object") throw new Error("Invalid web search settings");
    const current = await loadWebSearchConfig(deps);
    const merged: WebSearchConfig = normalizeWebSearchConfig({ ...current, ...request.config });
    // Harness save-and-check: only keys that are new or changed cost a check
    // request, and a key that fails is not stored. The rest of the settings
    // still save, and the status says exactly which key was rejected and why.
    const keyWarnings: string[] = [];
    const keysToStore: Record<string, string> = { ...merged.keys };
    for (const [id, key] of Object.entries(merged.keys)) {
      if (merged.disabledProviders.includes(id)) continue;
      if (current.keys[id] === key) continue;
      const result = await testSearchProvider(id, searchContext({ ...merged, keys: { ...merged.keys, [id]: key } }));
      if (!result.ok) {
        keyWarnings.push(`${result.label}: not saved. ${result.error ?? "Key check failed."}`);
        if (current.keys[id]) keysToStore[id] = current.keys[id];
        else delete keysToStore[id];
      }
    }
    const toSave: WebSearchConfig = { ...merged, keys: keysToStore };
    await saveWebSearchConfig(deps, toSave);
    const message = keyWarnings.length > 0
      ? `Web search settings saved, except ${keyWarnings.length} key${keyWarnings.length === 1 ? "" : "s"}.`
      : "Web search settings saved.";
    return { config: toSave, providers: WEB_SEARCH_PROVIDERS, readiness: readinessOf(toSave), saveStatus: { saved: true, message, keyWarnings } };
  }
  if (request.action !== "read") throw new Error("Unknown web search settings action");
  const config = await loadWebSearchConfig(deps);
  return { config, providers: WEB_SEARCH_PROVIDERS, readiness: readinessOf(config) };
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
