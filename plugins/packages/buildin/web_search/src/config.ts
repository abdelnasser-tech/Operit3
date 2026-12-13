/**
 * Web Search settings for Operit 3 (com.operit.web_search).
 *
 * Rule (Dec 9, 2026): Operit 3 must not be more limited or less feature
 * packed than Operit 1 or AndroidHarness. Operit 1 shipped keyless scraping
 * (various_search: Bing/Baidu/Sogou/Quark, google_search, duckduckgo) and
 * keyed APIs (zhipu_search, tavily). AndroidHarness ships keyed APIs
 * (Brave, Tavily, Serper, SerpApi, Linkup, Exa, Jina, LangSearch, Firecrawl,
 * Marginalia) with keyless HTML engines as fallback. This package ports all
 * of them: a keyed provider is used when the user configures its key, the
 * keyless engines run when no key is set, so search works out of the box
 * and is not limited when a key is present.
 *
 * No API key is ever shipped in code or in this repo. Keys come from this
 * settings file (edited in the Web Search settings screen) or, as a
 * fallback, from environment variables (TAVILY_API_KEY and friends, the
 * same names Operit 1 / Operit 2 external scripts already used).
 */

export type SafeSearchLevel = "off" | "moderate" | "strict";

/** Function bindings deep_research may call for planning and synthesis. CHAT always exists; the rest follow Functional Config. */
export const DEEP_FUNCTION_TYPES = ["CHAT", "SUMMARY", "TITLE_GENERATION", "MEMORY", "UI_CONTROLLER", "TRANSLATION", "GREP", "ROLE_RESPONSE_PLANNER"] as const;
export type DeepFunctionType = typeof DEEP_FUNCTION_TYPES[number];
export function parseDeepFunctionType(value: unknown): DeepFunctionType {
  const clean = typeof value === "string" ? value.trim().toUpperCase() : "";
  return (DEEP_FUNCTION_TYPES as readonly string[]).includes(clean) ? clean as DeepFunctionType : "CHAT";
}
export type Freshness = "" | "day" | "week" | "month" | "year";

export const SAFE_SEARCH_LEVELS: SafeSearchLevel[] = ["off", "moderate", "strict"];
export const SAFE_SEARCH_LABELS: Record<SafeSearchLevel, string> = { off: "Off", moderate: "Moderate", strict: "Strict" };
export const FRESHNESS_VALUES: Freshness[] = ["", "day", "week", "month", "year"];
export const FRESHNESS_LABELS: Record<Freshness, string> = { "": "Any time", day: "Past day", week: "Past week", month: "Past month", year: "Past year" };

/**
 * Case-insensitive parsing, with trim. This is the save bug the user hit
 * Dec 10, 2026: the settings screen showed "Off" (capital O), and both the
 * screen's save mapping and normalizeWebSearchConfig only accepted the exact
 * lowercase "off", so "Off" was silently coerced to "moderate" on save and
 * the field showed "moderate" again on reload, looking like it never saved.
 * The same trap applied to freshness ("Day" -> ""). Accept any casing.
 */
export function parseSafeSearchLevel(value: unknown): SafeSearchLevel {
  const clean = typeof value === "string" ? value.trim().toLowerCase() : "";
  return clean === "off" || clean === "strict" ? clean : "moderate";
}

export function parseFreshness(value: unknown): Freshness {
  const clean = typeof value === "string" ? value.trim().toLowerCase() : "";
  return clean === "day" || clean === "week" || clean === "month" || clean === "year" ? clean : "";
}

/** One search provider. `kind` decides whether a key is needed. */
export interface WebSearchProviderInfo {
  id: string;
  label: string;
  kind: "keyed" | "keyless";
  /** AndroidHarness grouping, shown in Settings: free (keyless / shared-key), engine, or AI. */
  group: "free" | "engine" | "ai";
  /** Env var names read when no key is stored in settings, in order. */
  keyEnvVars: string[];
  /** Where the user signs up for a key, shown in Settings. */
  keyUrl: string;
  /** What the provider is best for, shown in Settings and to the model. */
  strength: string;
  /** Harness shared key: used when the user saved no key of their own. Only Marginalia has one ("public"). */
  sharedKey?: string;
}

/**
 * Every provider Operit 1 or AndroidHarness had, in Harness's "auto" try
 * order for keyed providers (general quality first, shared-key Marginalia
 * last), then the keyless engines. Adding a provider here is the one place
 * its id has to be registered: the tools, the fallback chain and Settings
 * all read this list. Zhipu is Operit 1 only, not Harness, so it sits with
 * the AI providers just before Marginalia, which must stay last.
 */
export const WEB_SEARCH_PROVIDERS: WebSearchProviderInfo[] = [
  { id: "brave_api", label: "Brave Search API", kind: "keyed", group: "engine", keyEnvVars: ["BRAVE_API_KEY", "BRAVE_SEARCH_API_KEY"], keyUrl: "https://brave.com/search/api/", strength: "Independent web index; solid general results, news and recency filters." },
  { id: "tavily", label: "Tavily", kind: "keyed", group: "ai", keyEnvVars: ["TAVILY_API_KEY"], keyUrl: "https://app.tavily.com/home", strength: "Agent-oriented results with clean page text; best for research and reading sources." },
  { id: "serper", label: "Serper", kind: "keyed", group: "engine", keyEnvVars: ["SERPER_API_KEY"], keyUrl: "https://serper.dev/api-keys", strength: "Google results; best for exact names, products, local and very popular queries." },
  { id: "linkup", label: "Linkup", kind: "keyed", group: "ai", keyEnvVars: ["LINKUP_API_KEY"], keyUrl: "https://app.linkup.so/api-keys", strength: "Agent search with page extracts; best for factual questions that need context." },
  { id: "exa", label: "Exa", kind: "keyed", group: "ai", keyEnvVars: ["EXA_API_KEY"], keyUrl: "https://dashboard.exa.ai/api-keys", strength: "Searches by meaning, not keywords; best for descriptive queries, similar sites, papers, companies and people." },
  { id: "jina", label: "Jina Search", kind: "keyed", group: "ai", keyEnvVars: ["JINA_API_KEY"], keyUrl: "https://jina.ai/api-dashboard/key-manager", strength: "Returns full page text with results when pages will be read; best for deep reading." },
  { id: "langsearch", label: "LangSearch", kind: "keyed", group: "ai", keyEnvVars: ["LANGSEARCH_API_KEY"], keyUrl: "https://langsearch.com/api-keys", strength: "Free general web search; a good extra independent source." },
  { id: "serpapi", label: "SerpApi", kind: "keyed", group: "engine", keyEnvVars: ["SERPAPI_API_KEY"], keyUrl: "https://serpapi.com/manage-api-key", strength: "Google results with dates; small monthly quota, save it for queries that need Google." },
  { id: "firecrawl", label: "Firecrawl", kind: "keyed", group: "ai", keyEnvVars: ["FIRECRAWL_API_KEY"], keyUrl: "https://www.firecrawl.dev/app/api-keys", strength: "Web search from a scraping platform; use when others come up short." },
  { id: "zhipu", label: "Zhipu Search", kind: "keyed", group: "ai", keyEnvVars: ["ZHIPU_SEARCH_API_KEY", "ZHIPU_API_KEY", "DEFAULT_API_KEY"], keyUrl: "https://open.bigmodel.cn/", strength: "Zhipu AI web search API with structured results (Operit 1 zhipu_search)." },
  { id: "marginalia", label: "Marginalia", kind: "keyed", group: "free", keyEnvVars: ["MARGINALIA_API_KEY"], keyUrl: "https://about.marginalia-search.com/article/api/", strength: "Independent index of small, non-commercial and personal sites; blogs, essays and niche topics. Works with the shared \"public\" key when no personal key is set.", sharedKey: "public" },
  { id: "duckduckgo", label: "DuckDuckGo", kind: "keyless", group: "free", keyEnvVars: [], keyUrl: "", strength: "Keyless HTML search; free, no key needed." },
  { id: "bing", label: "Bing", kind: "keyless", group: "free", keyEnvVars: [], keyUrl: "", strength: "Keyless HTML search; free, no key needed (Operit 1 various_search)." },
  { id: "brave", label: "Brave Search", kind: "keyless", group: "free", keyEnvVars: [], keyUrl: "", strength: "Keyless HTML search; free, no key needed." },
  { id: "google", label: "Google", kind: "keyless", group: "free", keyEnvVars: [], keyUrl: "", strength: "Keyless HTML search; free, no key needed, often JS-walled so best effort (Operit 1 google_search)." },
  { id: "baidu", label: "Baidu", kind: "keyless", group: "free", keyEnvVars: [], keyUrl: "", strength: "Keyless search; free, no key needed (Operit 1 various_search)." },
  { id: "sogou", label: "Sogou", kind: "keyless", group: "free", keyEnvVars: [], keyUrl: "", strength: "Keyless search; free, no key needed (Operit 1 various_search)." },
  { id: "quark", label: "Quark", kind: "keyless", group: "free", keyEnvVars: [], keyUrl: "", strength: "Keyless search; free, no key needed (Operit 1 various_search)." },
];

export const KEYED_PROVIDER_IDS = WEB_SEARCH_PROVIDERS.filter((p) => p.kind === "keyed").map((p) => p.id);
export const KEYLESS_PROVIDER_IDS = WEB_SEARCH_PROVIDERS.filter((p) => p.kind === "keyless").map((p) => p.id);

/** Keyless engines tried in order when no keyed provider answers. */
export const DEFAULT_FALLBACK_ORDER: string[] = ["duckduckgo", "bing", "brave", "google"];

export function providerInfo(id: string): WebSearchProviderInfo | undefined {
  return WEB_SEARCH_PROVIDERS.find((p) => p.id === id);
}

export function isKnownProvider(id: string): boolean {
  return providerInfo(id) !== undefined;
}

/** Every option the Settings screen exposes. No hidden defaults. */
export interface WebSearchConfig {
  /** "auto" = keyed providers with keys first, then the fallback order. Any provider id forces that provider first. */
  provider: string;
  /** Results returned per search, 1..50. */
  maxResults: number;
  /** Per-engine timeout in ms, 1000..60000. A timed-out engine falls back to the next one. */
  timeoutMs: number;
  safeSearch: SafeSearchLevel;
  /** Region code, e.g. "us". Empty means the engine default. */
  region: string;
  /** Language code, e.g. "en". Empty means the engine default. */
  language: string;
  /** Default recency filter for searches that do not pass one. */
  freshness: Freshness;
  /** Keyless engines tried in order after the keyed providers. */
  fallbackOrder: string[];
  /** When false, every search hits the network; when true, repeat queries reuse cached results. */
  cacheEnabled: boolean;
  /** How long cached results live, ms. */
  cacheTtlMs: number;
  /** When false, deep_search and deep_research refuse and tell the model to use web_search instead. */
  deepResearchEnabled: boolean;
  /** Deep research: planned sub-queries per round, 1..12. The main query always runs too. */
  deepMaxSubQueries: number;
  /** Deep research: results requested per query, 1..20. */
  deepResultsPerQuery: number;
  /** Deep research: sources kept after ranking and dedupe, 1..30. */
  deepMaxSources: number;
  /** Deep research: top sources whose full page text is fetched, 0..20. 0 means snippets only. */
  deepFetchTopSources: number;
  /** Deep research: characters of fetched text kept per source, 500..20000. */
  deepMaxSourceChars: number;
  /** Deep research: search rounds, 1..3. Later rounds ask the model for follow-up queries from the gaps. */
  deepRounds: number;
  /** Deep research: ask the model to plan sub-queries. Off, or a model failure, uses a fixed facet plan. */
  deepPlanWithModel: boolean;
  /** Deep research: ask the model to write a cited synthesis. Off, or a model failure, returns the evidence report only. */
  deepSynthesize: boolean;
  /** Deep research: function binding used for planning and synthesis. */
  deepFunctionType: DeepFunctionType;
  /** Deep research: save each report as Markdown under the plugin config dir, deep_research_reports. */
  deepSaveReports: boolean;
  /** When true, Exa/Tavily also return full page text with results. */
  includeRawContent: boolean;
  /** API keys by provider id. Empty string means not configured. */
  keys: Record<string, string>;
  /** AndroidHarness disabledSearchProviders: provider ids the user turned off. Disabled providers never take part in search, in any chain. */
  disabledProviders: string[];
}

export const WEB_SEARCH_CONFIG_FILE = "web_search_config.json";

export function defaultWebSearchConfig(): WebSearchConfig {
  return {
    provider: "auto",
    maxResults: 10,
    timeoutMs: 10000,
    safeSearch: "moderate",
    region: "",
    language: "",
    freshness: "",
    fallbackOrder: [...DEFAULT_FALLBACK_ORDER],
    cacheEnabled: true,
    cacheTtlMs: 600000,
    deepResearchEnabled: true,
    deepMaxSubQueries: 6,
    deepResultsPerQuery: 8,
    deepMaxSources: 12,
    deepFetchTopSources: 6,
    deepMaxSourceChars: 4000,
    deepRounds: 2,
    deepPlanWithModel: true,
    deepSynthesize: true,
    deepFunctionType: "CHAT",
    deepSaveReports: false,
    includeRawContent: false,
    keys: {},
    disabledProviders: [],
  };
}

/** Harness readiness, shown as a pill per provider in Settings. */
export type ProviderReadiness = "off" | "free" | "keys" | "shared" | "needs_key";
export function providerReadiness(config: WebSearchConfig, providerId: string, getEnvValue: (name: string) => string | undefined): ProviderReadiness {
  const info = providerInfo(providerId);
  if (!info) return "off";
  if (config.disabledProviders.includes(providerId)) return "off";
  if (info.kind === "keyless") return "free";
  if (resolveStoredApiKey(config, providerId, getEnvValue) !== "") return "keys";
  if (info.sharedKey) return "shared";
  return "needs_key";
}

export function readyProviderLabels(config: WebSearchConfig, getEnvValue: (name: string) => string | undefined): string[] {
  return WEB_SEARCH_PROVIDERS.filter((p) => {
    const r = providerReadiness(config, p.id, getEnvValue);
    return r === "free" || r === "keys" || r === "shared";
  }).map((p) => p.label);
}

export function normalizeWebSearchConfig(raw: unknown): WebSearchConfig {
  const base = defaultWebSearchConfig();
  if (!raw || typeof raw !== "object") return base;
  const input = raw as Partial<WebSearchConfig>;
  const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
    const n = typeof value === "number" ? value : parseInt(String(value ?? ""), 10);
    if (isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  const provider = typeof input.provider === "string" && (input.provider.trim().toLowerCase() === "auto" || isKnownProvider(input.provider.trim().toLowerCase()))
    ? input.provider.trim().toLowerCase() : base.provider;
  const safeSearch: SafeSearchLevel = parseSafeSearchLevel(input.safeSearch);
  const freshness: Freshness = parseFreshness(input.freshness);
  const fallbackOrder = Array.isArray(input.fallbackOrder)
    ? [...new Set(input.fallbackOrder.filter((id): id is string => typeof id === "string" && isKnownProvider(id.trim().toLowerCase())).map((id) => id.trim().toLowerCase()))]
    : base.fallbackOrder;
  const disabledProviders = Array.isArray((input as Partial<WebSearchConfig>).disabledProviders)
    ? [...new Set(((input as Partial<WebSearchConfig>).disabledProviders as unknown[]).filter((id): id is string => typeof id === "string" && isKnownProvider(id.trim().toLowerCase())).map((id) => id.trim().toLowerCase()))]
    : [];
  const keys: Record<string, string> = {};
  if (input.keys && typeof input.keys === "object") {
    for (const [id, key] of Object.entries(input.keys)) {
      if (isKnownProvider(id) && typeof key === "string" && key.trim()) keys[id] = key.trim();
    }
  }
  return {
    provider,
    maxResults: clamp(input.maxResults, 1, Number.MAX_SAFE_INTEGER, base.maxResults),
    timeoutMs: clamp(input.timeoutMs, 1, 2147483647, base.timeoutMs),
    safeSearch,
    region: typeof input.region === "string" ? input.region.trim().toLowerCase() : "",
    language: typeof input.language === "string" ? input.language.trim().toLowerCase() : "",
    freshness,
    fallbackOrder: fallbackOrder.length > 0 ? fallbackOrder : [...base.fallbackOrder],
    cacheEnabled: input.cacheEnabled !== false,
    cacheTtlMs: clamp(input.cacheTtlMs, 0, Number.MAX_SAFE_INTEGER, base.cacheTtlMs),
    deepResearchEnabled: input.deepResearchEnabled !== false,
    deepMaxSubQueries: clamp(input.deepMaxSubQueries, 1, Number.MAX_SAFE_INTEGER, base.deepMaxSubQueries),
    deepResultsPerQuery: clamp(input.deepResultsPerQuery, 1, Number.MAX_SAFE_INTEGER, base.deepResultsPerQuery),
    deepMaxSources: clamp(input.deepMaxSources, 1, Number.MAX_SAFE_INTEGER, base.deepMaxSources),
    deepFetchTopSources: clamp(input.deepFetchTopSources, 0, Number.MAX_SAFE_INTEGER, base.deepFetchTopSources),
    deepMaxSourceChars: clamp(input.deepMaxSourceChars, 1, Number.MAX_SAFE_INTEGER, base.deepMaxSourceChars),
    deepRounds: clamp(input.deepRounds, 1, Number.MAX_SAFE_INTEGER, base.deepRounds),
    deepPlanWithModel: input.deepPlanWithModel !== false,
    deepSynthesize: input.deepSynthesize !== false,
    deepFunctionType: parseDeepFunctionType(input.deepFunctionType),
    deepSaveReports: input.deepSaveReports === true,
    includeRawContent: input.includeRawContent === true,
    keys,
    disabledProviders,
  };
}

/** Never show a full key in a result, log, or error. Last 4 chars only, e.g. "tvly-…abcd". */
export function maskApiKey(key: string): string {
  const clean = (key ?? "").trim();
  if (!clean) return "(none)";
  if (clean.length <= 4) return "…****";
  return `…${clean.slice(-4)}`;
}

/** Key from settings or env vars only, never a shared default. Used by providerReadiness to tell a stored or env key apart from a shared key. */
export function resolveStoredApiKey(config: WebSearchConfig, providerId: string, getEnvValue: (name: string) => string | undefined): string {
  const stored = config.keys[providerId];
  if (stored && stored.trim()) return stored.trim();
  const info = providerInfo(providerId);
  if (!info) return "";
  for (const name of info.keyEnvVars) {
    const value = getEnvValue(name);
    if (value && value.trim()) return value.trim();
  }
  return "";
}

/** Settings file first, then environment variables (the Operit 1/2 names). */
export function resolveApiKey(config: WebSearchConfig, providerId: string, getEnvValue: (name: string) => string | undefined): string {
  const stored = config.keys[providerId];
  if (stored && stored.trim()) return stored.trim();
  const info = providerInfo(providerId);
  if (!info) return "";
  for (const name of info.keyEnvVars) {
    const value = getEnvValue(name);
    if (value && value.trim()) return value.trim();
  }
  if (providerId === "marginalia") return info.sharedKey ?? "";
  return "";
}

/** Keyed providers with a key available, in Harness auto order. A provider counts when its key resolves from settings, env vars, or a shared key, so Marginalia with its shared "public" key takes part in Auto, matching the Settings screen promise that it works with the shared key when no personal key is set. */
export function configuredKeyedProviders(config: WebSearchConfig, getEnvValue: (name: string) => string | undefined): string[] {
  return KEYED_PROVIDER_IDS.filter((id) => !config.disabledProviders.includes(id) && resolveApiKey(config, id, getEnvValue) !== "");
}

/** Keys must never appear in logs, errors, or rendered results. */
export function redactConfigForLog(config: WebSearchConfig): Record<string, unknown> {
  const keys: Record<string, boolean> = {};
  for (const id of KEYED_PROVIDER_IDS) keys[id] = resolveApiKey(config, id, () => undefined) !== "" || Boolean(config.keys[id]);
  return { ...config, keys };
}

/** Where the config file lives. Overridable in tests. */
export function webSearchConfigDir(getPluginConfigDirValue: (pluginId?: string) => string): string {
  return getPluginConfigDirValue("com.operit.web_search");
}

export async function loadWebSearchConfig(deps: {
  configDir: string;
  files: { exists(path: string): Promise<{ exists: boolean }>; read(path: string): Promise<{ content: string } | string> };
}): Promise<WebSearchConfig> {
  const path = `${deps.configDir}/${WEB_SEARCH_CONFIG_FILE}`;
  try {
    const found = await deps.files.exists(path);
    if (!found.exists) return defaultWebSearchConfig();
    const raw = await deps.files.read(path);
    const text = typeof raw === "string" ? raw : raw.content;
    return normalizeWebSearchConfig(JSON.parse(text));
  } catch (_error) {
    return defaultWebSearchConfig();
  }
}

export async function saveWebSearchConfig(deps: {
  configDir: string;
  files: { mkdir(path: string, recursive?: boolean): Promise<unknown>; write(path: string, content: string, overwrite?: boolean): Promise<unknown> };
}, config: WebSearchConfig): Promise<WebSearchConfig> {
  const normalized = normalizeWebSearchConfig(config);
  await deps.files.mkdir(deps.configDir, true);
  await deps.files.write(`${deps.configDir}/${WEB_SEARCH_CONFIG_FILE}`, JSON.stringify(normalized, null, 2), false);
  return normalized;
}
