"use strict";
/**
 * Model Compare settings (com.operit.model_compare).
 *
 * Every option the tools accept has a stored default here, and the settings
 * screen exposes all of them: no hidden defaults. Stored in the package
 * config dir via the injected FileDeps, never in the Core generic
 * preference store (same pattern as Document Chat and Dev Toolkit).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MODEL_COMPARE_CACHE_FILE = exports.MODEL_COMPARE_CONFIG_FILE = void 0;
exports.defaultModelCompareConfig = defaultModelCompareConfig;
exports.normalizeModelCompareConfig = normalizeModelCompareConfig;
exports.cacheFilePath = cacheFilePath;
exports.loadModelCompareConfig = loadModelCompareConfig;
exports.saveModelCompareConfig = saveModelCompareConfig;
exports.parseCompareModelsSetting = parseCompareModelsSetting;
exports.MODEL_COMPARE_CONFIG_FILE = "model_compare.json";
exports.MODEL_COMPARE_CACHE_FILE = "model_prices_cache.json";
function defaultModelCompareConfig() {
    return {
        priceSource: "auto",
        defaultSort: "price",
        sortDescending: false,
        defaultInputTokens: 2000,
        defaultOutputTokens: 800,
        defaultCachedInputTokens: 0,
        tasksPerMonth: 100,
        cacheTtlHours: 24,
        defaultLimit: 50,
        compareModels: "",
        leaderSynthesis: true,
        useFunctionBindings: false,
        includeCostsInCompare: true,
        synthesisMaxChars: 8000,
        includeFreeModels: true,
    };
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
function normalizeModelCompareConfig(input) {
    const base = defaultModelCompareConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    const priceSource = c.priceSource === "llm_prices" || c.priceSource === "models_dev" || c.priceSource === "openrouter" || c.priceSource === "configured"
        ? c.priceSource
        : "auto";
    const defaultSort = c.defaultSort === "intelligence" || c.defaultSort === "speed" || c.defaultSort === "context" || c.defaultSort === "name"
        ? c.defaultSort
        : "price";
    return {
        priceSource,
        defaultSort,
        sortDescending: c.sortDescending === true,
        defaultInputTokens: clampInt(c.defaultInputTokens, 1, 1000000, base.defaultInputTokens),
        defaultOutputTokens: clampInt(c.defaultOutputTokens, 1, 1000000, base.defaultOutputTokens),
        defaultCachedInputTokens: clampInt(c.defaultCachedInputTokens, 0, 1000000, base.defaultCachedInputTokens),
        tasksPerMonth: clampInt(c.tasksPerMonth, 1, 100000, base.tasksPerMonth),
        cacheTtlHours: clampInt(c.cacheTtlHours, 0, 720, base.cacheTtlHours),
        defaultLimit: clampInt(c.defaultLimit, 1, 500, base.defaultLimit),
        compareModels: typeof c.compareModels === "string" ? c.compareModels.trim() : "",
        leaderSynthesis: c.leaderSynthesis !== false,
        useFunctionBindings: c.useFunctionBindings === true,
        includeCostsInCompare: c.includeCostsInCompare !== false,
        synthesisMaxChars: clampInt(c.synthesisMaxChars, 500, 32000, base.synthesisMaxChars),
        includeFreeModels: c.includeFreeModels !== false,
    };
}
function configFilePath(deps, fileName) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${fileName}`;
}
function cacheFilePath(deps) {
    return configFilePath(deps, exports.MODEL_COMPARE_CACHE_FILE);
}
async function loadModelCompareConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configFilePath(deps, exports.MODEL_COMPARE_CONFIG_FILE));
    }
    catch {
        return defaultModelCompareConfig();
    }
    if (!found.exists)
        return defaultModelCompareConfig();
    const raw = await deps.files.read(configFilePath(deps, exports.MODEL_COMPARE_CONFIG_FILE));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "")
        return defaultModelCompareConfig();
    try {
        return normalizeModelCompareConfig(JSON.parse(text));
    }
    catch {
        throw new Error("Model Compare settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveModelCompareConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configFilePath(deps, exports.MODEL_COMPARE_CONFIG_FILE), JSON.stringify(normalizeModelCompareConfig(config), null, 2));
}
/** Splits the comma-separated compareModels setting into clean model refs. */
function parseCompareModelsSetting(value) {
    return value.split(",").map((s) => s.trim()).filter((s) => s !== "");
}
