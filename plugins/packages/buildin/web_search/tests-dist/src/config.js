"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.WEB_SEARCH_CONFIG_FILE = exports.DEFAULT_FALLBACK_ORDER = exports.KEYLESS_PROVIDER_IDS = exports.KEYED_PROVIDER_IDS = exports.WEB_SEARCH_PROVIDERS = void 0;
exports.providerInfo = providerInfo;
exports.isKnownProvider = isKnownProvider;
exports.defaultWebSearchConfig = defaultWebSearchConfig;
exports.normalizeWebSearchConfig = normalizeWebSearchConfig;
exports.resolveStoredApiKey = resolveStoredApiKey;
exports.resolveApiKey = resolveApiKey;
exports.configuredKeyedProviders = configuredKeyedProviders;
exports.redactConfigForLog = redactConfigForLog;
exports.webSearchConfigDir = webSearchConfigDir;
exports.loadWebSearchConfig = loadWebSearchConfig;
exports.saveWebSearchConfig = saveWebSearchConfig;
/**
 * Every provider Operit 1 or AndroidHarness had, in Harness's "auto" try
 * order for keyed providers (general quality first, shared-key Marginalia
 * last), then the keyless engines. Adding a provider here is the one place
 * its id has to be registered: the tools, the fallback chain and Settings
 * all read this list.
 */
exports.WEB_SEARCH_PROVIDERS = [
    { id: "tavily", label: "Tavily", kind: "keyed", keyEnvVars: ["TAVILY_API_KEY"], keyUrl: "https://app.tavily.com/home", strength: "Agent-oriented results with clean page text; best for research and reading sources." },
    { id: "brave_api", label: "Brave Search API", kind: "keyed", keyEnvVars: ["BRAVE_API_KEY", "BRAVE_SEARCH_API_KEY"], keyUrl: "https://brave.com/search/api/", strength: "Independent web index; solid general results, news and recency filters." },
    { id: "serper", label: "Serper", kind: "keyed", keyEnvVars: ["SERPER_API_KEY"], keyUrl: "https://serper.dev/api-keys", strength: "Google results; best for exact names, products, local and very popular queries." },
    { id: "linkup", label: "Linkup", kind: "keyed", keyEnvVars: ["LINKUP_API_KEY"], keyUrl: "https://app.linkup.so/api-keys", strength: "Agent search with page extracts; best for factual questions that need context." },
    { id: "exa", label: "Exa", kind: "keyed", keyEnvVars: ["EXA_API_KEY"], keyUrl: "https://dashboard.exa.ai/api-keys", strength: "Searches by meaning, not keywords; best for descriptive queries, similar sites, papers, companies and people." },
    { id: "jina", label: "Jina Search", kind: "keyed", keyEnvVars: ["JINA_API_KEY"], keyUrl: "https://jina.ai/api-dashboard/key-manager", strength: "Returns full page text with results when pages will be read; best for deep reading." },
    { id: "langsearch", label: "LangSearch", kind: "keyed", keyEnvVars: ["LANGSEARCH_API_KEY"], keyUrl: "https://langsearch.com/api-keys", strength: "Free general web search; a good extra independent source." },
    { id: "serpapi", label: "SerpApi", kind: "keyed", keyEnvVars: ["SERPAPI_API_KEY"], keyUrl: "https://serpapi.com/manage-api-key", strength: "Google results with dates; small monthly quota, save it for queries that need Google." },
    { id: "firecrawl", label: "Firecrawl", kind: "keyed", keyEnvVars: ["FIRECRAWL_API_KEY"], keyUrl: "https://www.firecrawl.dev/app/api-keys", strength: "Web search from a scraping platform; use when others come up short." },
    { id: "zhipu", label: "Zhipu Search", kind: "keyed", keyEnvVars: ["ZHIPU_SEARCH_API_KEY", "ZHIPU_API_KEY"], keyUrl: "https://open.bigmodel.cn/", strength: "Zhipu AI web search API with structured results (Operit 1 zhipu_search)." },
    { id: "marginalia", label: "Marginalia", kind: "keyed", keyEnvVars: ["MARGINALIA_API_KEY"], keyUrl: "https://about.marginalia-search.com/article/api/", strength: "Independent index of small, non-commercial and personal sites; blogs, essays and niche topics. Works with the shared \"public\" key when no personal key is set." },
    { id: "duckduckgo", label: "DuckDuckGo", kind: "keyless", keyEnvVars: [], keyUrl: "", strength: "Keyless HTML search; free, no key needed." },
    { id: "bing", label: "Bing", kind: "keyless", keyEnvVars: [], keyUrl: "", strength: "Keyless HTML search; free, no key needed (Operit 1 various_search)." },
    { id: "brave", label: "Brave Search", kind: "keyless", keyEnvVars: [], keyUrl: "", strength: "Keyless HTML search; free, no key needed." },
    { id: "google", label: "Google", kind: "keyless", keyEnvVars: [], keyUrl: "", strength: "Keyless HTML search; free, no key needed, often JS-walled so best effort (Operit 1 google_search)." },
    { id: "baidu", label: "Baidu", kind: "keyless", keyEnvVars: [], keyUrl: "", strength: "Keyless search; free, no key needed (Operit 1 various_search)." },
    { id: "sogou", label: "Sogou", kind: "keyless", keyEnvVars: [], keyUrl: "", strength: "Keyless search; free, no key needed (Operit 1 various_search)." },
    { id: "quark", label: "Quark", kind: "keyless", keyEnvVars: [], keyUrl: "", strength: "Keyless search; free, no key needed (Operit 1 various_search)." },
];
exports.KEYED_PROVIDER_IDS = exports.WEB_SEARCH_PROVIDERS.filter((p) => p.kind === "keyed").map((p) => p.id);
exports.KEYLESS_PROVIDER_IDS = exports.WEB_SEARCH_PROVIDERS.filter((p) => p.kind === "keyless").map((p) => p.id);
/** Keyless engines tried in order when no keyed provider answers. */
exports.DEFAULT_FALLBACK_ORDER = ["duckduckgo", "bing", "brave", "google"];
function providerInfo(id) {
    return exports.WEB_SEARCH_PROVIDERS.find((p) => p.id === id);
}
function isKnownProvider(id) {
    return providerInfo(id) !== undefined;
}
exports.WEB_SEARCH_CONFIG_FILE = "web_search_config.json";
function defaultWebSearchConfig() {
    return {
        provider: "auto",
        maxResults: 10,
        timeoutMs: 10000,
        safeSearch: "moderate",
        region: "",
        language: "",
        freshness: "",
        fallbackOrder: [...exports.DEFAULT_FALLBACK_ORDER],
        cacheEnabled: true,
        cacheTtlMs: 600000,
        deepResearchEnabled: true,
        includeRawContent: false,
        keys: {},
    };
}
function normalizeWebSearchConfig(raw) {
    const base = defaultWebSearchConfig();
    if (!raw || typeof raw !== "object")
        return base;
    const input = raw;
    const clamp = (value, min, max, fallback) => {
        const n = typeof value === "number" ? value : parseInt(String(value ?? ""), 10);
        if (isNaN(n))
            return fallback;
        return Math.min(max, Math.max(min, n));
    };
    const provider = typeof input.provider === "string" && (input.provider === "auto" || isKnownProvider(input.provider))
        ? input.provider : base.provider;
    const safeSearch = input.safeSearch === "off" || input.safeSearch === "strict" ? input.safeSearch : "moderate";
    const freshness = input.freshness === "day" || input.freshness === "week" || input.freshness === "month" || input.freshness === "year"
        ? input.freshness : "";
    const fallbackOrder = Array.isArray(input.fallbackOrder)
        ? input.fallbackOrder.filter((id) => typeof id === "string" && isKnownProvider(id))
        : base.fallbackOrder;
    const keys = {};
    if (input.keys && typeof input.keys === "object") {
        for (const [id, key] of Object.entries(input.keys)) {
            if (isKnownProvider(id) && typeof key === "string" && key.trim())
                keys[id] = key.trim();
        }
    }
    return {
        provider,
        maxResults: clamp(input.maxResults, 1, 50, base.maxResults),
        timeoutMs: clamp(input.timeoutMs, 1000, 60000, base.timeoutMs),
        safeSearch,
        region: typeof input.region === "string" ? input.region.trim().toLowerCase() : "",
        language: typeof input.language === "string" ? input.language.trim().toLowerCase() : "",
        freshness,
        fallbackOrder: fallbackOrder.length > 0 ? fallbackOrder : [...base.fallbackOrder],
        cacheEnabled: input.cacheEnabled !== false,
        cacheTtlMs: clamp(input.cacheTtlMs, 0, 86400000, base.cacheTtlMs),
        deepResearchEnabled: input.deepResearchEnabled !== false,
        includeRawContent: input.includeRawContent === true,
        keys,
    };
}
/** Key from settings or env vars only, never a shared default. Used for the auto chain: a shared key must not slow every search down. */
function resolveStoredApiKey(config, providerId, getEnvValue) {
    const stored = config.keys[providerId];
    if (stored && stored.trim())
        return stored.trim();
    const info = providerInfo(providerId);
    if (!info)
        return "";
    for (const name of info.keyEnvVars) {
        const value = getEnvValue(name);
        if (value && value.trim())
            return value.trim();
    }
    return "";
}
/** Settings file first, then environment variables (the Operit 1/2 names). */
function resolveApiKey(config, providerId, getEnvValue) {
    const stored = config.keys[providerId];
    if (stored && stored.trim())
        return stored.trim();
    const info = providerInfo(providerId);
    if (!info)
        return "";
    for (const name of info.keyEnvVars) {
        const value = getEnvValue(name);
        if (value && value.trim())
            return value.trim();
    }
    if (providerId === "marginalia")
        return "public";
    return "";
}
function configuredKeyedProviders(config, getEnvValue) {
    return exports.KEYED_PROVIDER_IDS.filter((id) => resolveStoredApiKey(config, id, getEnvValue) !== "");
}
/** Keys must never appear in logs, errors, or rendered results. */
function redactConfigForLog(config) {
    const keys = {};
    for (const id of exports.KEYED_PROVIDER_IDS)
        keys[id] = resolveApiKey(config, id, () => undefined) !== "" || Boolean(config.keys[id]);
    return { ...config, keys };
}
/** Where the config file lives. Overridable in tests. */
function webSearchConfigDir(getPluginConfigDirValue) {
    return getPluginConfigDirValue("com.operit.web_search");
}
async function loadWebSearchConfig(deps) {
    const path = `${deps.configDir}/${exports.WEB_SEARCH_CONFIG_FILE}`;
    try {
        const found = await deps.files.exists(path);
        if (!found.exists)
            return defaultWebSearchConfig();
        const raw = await deps.files.read(path);
        const text = typeof raw === "string" ? raw : raw.content;
        return normalizeWebSearchConfig(JSON.parse(text));
    }
    catch (_error) {
        return defaultWebSearchConfig();
    }
}
async function saveWebSearchConfig(deps, config) {
    const normalized = normalizeWebSearchConfig(config);
    await deps.files.mkdir(deps.configDir, true);
    await deps.files.write(`${deps.configDir}/${exports.WEB_SEARCH_CONFIG_FILE}`, JSON.stringify(normalized, null, 2), false);
    return normalized;
}
