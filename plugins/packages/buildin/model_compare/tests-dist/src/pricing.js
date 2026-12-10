"use strict";
/**
 * Model pricing: keyless sources, parsers, cost math, sorting, cache.
 *
 * Sources (all fetched without an API key; no key is stored or sent):
 * - llm-prices.com: GET https://www.llm-prices.com/current-v1.json
 *   { updated_at, prices: [{ id, vendor, name, input, output, input_cached }] }
 *   Prices are USD per million tokens. Small file, tried first.
 * - Models.dev: GET https://models.dev/api.json
 *   { [providerId]: { id, name, models: { [modelId]: { name, cost: { input, output,
 *   cache_read, cache_write }, limit: { context, output } } } } }
 *   Costs are USD per million tokens. Large file (several MB), fetched on
 *   demand and cached; never fetched twice inside the cache TTL.
 * - OpenRouter: GET https://openrouter.ai/api/v1/models
 *   { data: [{ id, name, context_length, pricing: { prompt, completion,
 *   input_cache_read } }] } — pricing is USD *per token*, so it is
 *   multiplied by 1,000,000. No key is needed for the catalog endpoint.
 * - Configured models: Tools.Models.listSummaries() pricing, in the
 *   provider's own currency (USD or CNY). CNY rows are never converted:
 *   there is no exchange rate in the app, so their blended USD cost is
 *   null and they sort after USD rows, with the currency shown.
 * - Bundled fallback: a snapshot of llm-prices current-v1.json as
 *   published 2026-12-01 (fetched 2026-12-10). Used only when every
 *   network source and the cache fail. Every fallback row is labeled
 *   source "fallback" with updated_at 2026-12-01, so a stale price is
 *   never presented as live.
 *
 * NOT fetched: Artificial Analysis, LMArena / Arena, Countless.dev,
 * AI Plan Value, PricePerToken and OpenRouter Rankings have no free
 * JSON API (Artificial Analysis API access is a paid Pro feature), so
 * there is nothing keyless to fetch from them. Intelligence and speed
 * are therefore optional fields: they are only populated when a source
 * actually supplies them (none of the three keyless sources does
 * today), and sorting by intelligence or speed falls back to price
 * order for rows that lack a score. No benchmark score is ever
 * invented. See also MODEL_PRICE_LIMITS.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.FALLBACK_ROWS = exports.FALLBACK_UPDATED_AT = exports.MODEL_PRICE_LIMITS = exports.BLENDED_OUTPUT_WEIGHT = exports.BLENDED_INPUT_WEIGHT = exports.PRICE_SOURCE_URLS = void 0;
exports.normalizeRow = normalizeRow;
exports.parseLlmPrices = parseLlmPrices;
exports.parseModelsDev = parseModelsDev;
exports.parseOpenRouter = parseOpenRouter;
exports.parseConfigured = parseConfigured;
exports.blendedPerMillion = blendedPerMillion;
exports.estimateCost = estimateCost;
exports.scorePerDollar = scorePerDollar;
exports.estimateTokens = estimateTokens;
exports.filterModels = filterModels;
exports.sortModels = sortModels;
exports.formatUsd = formatUsd;
exports.formatPriceRow = formatPriceRow;
exports.normalizePriceCache = normalizePriceCache;
exports.loadPriceCache = loadPriceCache;
exports.savePriceCache = savePriceCache;
exports.getModelPrices = getModelPrices;
exports.findPriceRow = findPriceRow;
const config_1 = require("./config");
exports.PRICE_SOURCE_URLS = {
    llm_prices: "https://www.llm-prices.com/current-v1.json",
    models_dev: "https://models.dev/api.json",
    openrouter: "https://openrouter.ai/api/v1/models",
};
/** Blended price mixes input and output at 3:1, the usual chat mix. */
exports.BLENDED_INPUT_WEIGHT = 3;
exports.BLENDED_OUTPUT_WEIGHT = 1;
exports.MODEL_PRICE_LIMITS = "Prices are list prices from the selected keyless source (or the bundled 2026-12-01 snapshot when offline); " +
    "providers change them without notice, so verify before spending. Token counts are estimates (about 4 characters per token). " +
    "Intelligence and speed scores are shown only when a source supplies them; none of the keyless sources does, so those sorts fall back to price order. " +
    "Artificial Analysis and LMArena have no free JSON API and are not fetched.";
function isRecord(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}
function finiteNumber(value) {
    if (typeof value === "number" && Number.isFinite(value))
        return value;
    if (typeof value === "string" && value.trim() !== "") {
        const n = Number(value);
        if (Number.isFinite(n))
            return n;
    }
    return null;
}
function nonNegative(value) {
    const n = finiteNumber(value);
    return n !== null && n >= 0 ? n : null;
}
function positiveInt(value) {
    const n = finiteNumber(value);
    return n !== null && n > 0 ? Math.floor(n) : null;
}
function cleanId(value, fallback) {
    return typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
}
/**
 * Builds one row, rejecting negative prices and rows with no usable price
 * at all (both per-million prices null and no per-request price).
 */
function normalizeRow(partial) {
    const input = partial.inputPerMillion === undefined ? null : partial.inputPerMillion;
    const output = partial.outputPerMillion === undefined ? null : partial.outputPerMillion;
    const perRequest = partial.pricePerRequest === undefined ? null : partial.pricePerRequest;
    if (input !== null && input < 0)
        return null;
    if (output !== null && output < 0)
        return null;
    if (perRequest !== null && perRequest < 0)
        return null;
    if (input === null && output === null && perRequest === null)
        return null;
    const free = input === 0 && output === 0;
    return {
        id: partial.id,
        provider: partial.provider,
        name: partial.name !== undefined && partial.name !== "" ? partial.name : partial.id,
        inputPerMillion: input,
        outputPerMillion: output,
        cachedInputPerMillion: partial.cachedInputPerMillion ?? null,
        cacheWritePerMillion: partial.cacheWritePerMillion ?? null,
        contextTokens: partial.contextTokens ?? null,
        maxOutputTokens: partial.maxOutputTokens ?? null,
        intelligenceScore: partial.intelligenceScore ?? null,
        speedTokensPerSec: partial.speedTokensPerSec ?? null,
        currency: partial.currency ?? "USD",
        source: partial.source,
        updatedAt: partial.updatedAt ?? null,
        pricePerRequest: perRequest,
        free,
    };
}
/** llm-prices.com current-v1.json: { updated_at, prices: [{ id, vendor, name, input, output, input_cached }] } */
function parseLlmPrices(data) {
    const rows = [];
    if (!isRecord(data) || !Array.isArray(data.prices))
        return { rows, updatedAt: null };
    const updatedAt = typeof data.updated_at === "string" ? data.updated_at : null;
    for (const entry of data.prices) {
        if (!isRecord(entry))
            continue;
        const row = normalizeRow({
            id: cleanId(entry.id, ""),
            provider: cleanId(entry.vendor, "unknown"),
            name: typeof entry.name === "string" ? entry.name : undefined,
            inputPerMillion: nonNegative(entry.input),
            outputPerMillion: nonNegative(entry.output),
            cachedInputPerMillion: nonNegative(entry.input_cached),
            source: "llm_prices",
            updatedAt,
        });
        if (row !== null && row.id !== "")
            rows.push(row);
    }
    return { rows, updatedAt };
}
/**
 * Models.dev api.json: providers keyed by id, each with models keyed by id.
 * Cost is USD per million tokens: cost.input / cost.output /
 * cost.cache_read / cost.cache_write. Limits live under limit.context and
 * limit.output. Unknown shapes are skipped, never guessed.
 */
function parseModelsDev(data) {
    const rows = [];
    if (!isRecord(data))
        return { rows, updatedAt: null };
    for (const [providerId, provider] of Object.entries(data)) {
        if (!isRecord(provider) || !isRecord(provider.models))
            continue;
        for (const [modelId, model] of Object.entries(provider.models)) {
            if (!isRecord(model))
                continue;
            const cost = isRecord(model.cost) ? model.cost : isRecord(model.pricing) ? model.pricing : null;
            const limit = isRecord(model.limit) ? model.limit : null;
            const row = normalizeRow({
                id: modelId,
                provider: providerId,
                name: typeof model.name === "string" ? model.name : undefined,
                inputPerMillion: cost === null ? null : nonNegative(cost.input ?? cost.prompt),
                outputPerMillion: cost === null ? null : nonNegative(cost.output ?? cost.completion),
                cachedInputPerMillion: cost === null ? null : nonNegative(cost.cache_read ?? cost.input_cache_read),
                cacheWritePerMillion: cost === null ? null : nonNegative(cost.cache_write ?? cost.input_cache_write),
                contextTokens: limit === null ? positiveInt(model.context ?? model.context_length) : positiveInt(limit.context ?? model.context),
                maxOutputTokens: limit === null ? null : positiveInt(limit.output),
                source: "models_dev",
                updatedAt: null,
            });
            if (row !== null)
                rows.push(row);
        }
    }
    return { rows, updatedAt: null };
}
/**
 * OpenRouter /v1/models: { data: [{ id, name, context_length,
 * pricing: { prompt, completion, input_cache_read } }] }.
 * OpenRouter pricing is USD per token, so every price is multiplied by
 * 1,000,000 to give the per-million figure used everywhere else.
 */
function parseOpenRouter(data) {
    const rows = [];
    if (!isRecord(data) || !Array.isArray(data.data))
        return { rows, updatedAt: null };
    for (const entry of data.data) {
        if (!isRecord(entry))
            continue;
        const pricing = isRecord(entry.pricing) ? entry.pricing : null;
        const perTokenToPerMillion = (value) => {
            const n = nonNegative(value);
            return n === null ? null : n * 1000000;
        };
        const id = cleanId(entry.id, "");
        if (id === "")
            continue;
        const provider = id.includes("/") ? id.split("/")[0] : "openrouter";
        const row = normalizeRow({
            id,
            provider,
            name: typeof entry.name === "string" ? entry.name : undefined,
            inputPerMillion: pricing === null ? null : perTokenToPerMillion(pricing.prompt),
            outputPerMillion: pricing === null ? null : perTokenToPerMillion(pricing.completion),
            cachedInputPerMillion: pricing === null ? null : perTokenToPerMillion(pricing.input_cache_read),
            contextTokens: positiveInt(entry.context_length),
            maxOutputTokens: isRecord(entry.top_provider) ? positiveInt(entry.top_provider.max_completion_tokens) : null,
            source: "openrouter",
            updatedAt: null,
        });
        if (row !== null)
            rows.push(row);
    }
    return { rows, updatedAt: null };
}
/** Configured models from Tools.Models.listSummaries(): prices stay in their own currency. */
function parseConfigured(models) {
    const rows = [];
    for (const model of models) {
        if (!model || typeof model.modelId !== "string" || model.modelId === "")
            continue;
        const pricing = model.pricing;
        const currency = pricing !== null && pricing.currency === "CNY" ? "CNY" : "USD";
        if (pricing === null) {
            const row = normalizeRow({
                id: model.modelId,
                provider: model.providerId,
                name: `${model.providerName} ${model.modelId}`,
                inputPerMillion: null,
                outputPerMillion: null,
                source: "configured",
            });
            if (row !== null)
                rows.push(row);
            continue;
        }
        if (pricing.billingMode === "COUNT") {
            const row = normalizeRow({
                id: model.modelId,
                provider: model.providerId,
                name: `${model.providerName} ${model.modelId}`,
                inputPerMillion: null,
                outputPerMillion: null,
                currency,
                source: "configured",
                pricePerRequest: nonNegative(pricing.pricePerRequest),
            });
            if (row !== null)
                rows.push(row);
            continue;
        }
        const row = normalizeRow({
            id: model.modelId,
            provider: model.providerId,
            name: `${model.providerName} ${model.modelId}`,
            inputPerMillion: nonNegative(pricing.inputPricePerMillion),
            outputPerMillion: nonNegative(pricing.outputPricePerMillion),
            cachedInputPerMillion: nonNegative(pricing.cachedInputPricePerMillion),
            cacheWritePerMillion: nonNegative(pricing.cacheWritePricePerMillion),
            currency,
            source: "configured",
            pricePerRequest: null,
        });
        if (row !== null)
            rows.push(row);
    }
    return rows;
}
/**
 * Bundled fallback snapshot: llm-prices.com current-v1.json, updated_at
 * 2026-12-01, read 2026-12-10. Context is null on every row because
 * llm-prices publishes no context window. Refresh overwrites this table;
 * it is never presented as live data.
 */
exports.FALLBACK_UPDATED_AT = "2026-12-01";
exports.FALLBACK_ROWS = [
    { id: "amazon-nova-micro", provider: "amazon", name: "Amazon Nova Micro", inputPerMillion: 0.035, outputPerMillion: 0.14, cachedInputPerMillion: null, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "amazon-nova-lite", provider: "amazon", name: "Amazon Nova Lite", inputPerMillion: 0.06, outputPerMillion: 0.24, cachedInputPerMillion: null, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "claude-3-haiku", provider: "anthropic", name: "Claude 3 Haiku", inputPerMillion: 0.25, outputPerMillion: 1.25, cachedInputPerMillion: 0.025, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "claude-3.5-haiku", provider: "anthropic", name: "Claude 3.5 Haiku", inputPerMillion: 0.8, outputPerMillion: 4, cachedInputPerMillion: 0.08, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "claude-4.5-haiku", provider: "anthropic", name: "Claude 4.5 Haiku", inputPerMillion: 1, outputPerMillion: 5, cachedInputPerMillion: 0.1, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "claude-haiku-5.5", provider: "anthropic", name: "Claude Haiku 5.5", inputPerMillion: 0.1, outputPerMillion: 0.5, cachedInputPerMillion: 0.01, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "claude-sonnet-4.6", provider: "anthropic", name: "Claude Sonnet 4.6", inputPerMillion: 3, outputPerMillion: 15, cachedInputPerMillion: 0.3, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "claude-sonnet-5", provider: "anthropic", name: "Claude Sonnet 5", inputPerMillion: 2, outputPerMillion: 10, cachedInputPerMillion: 0.2, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "claude-sonnet-5.5", provider: "anthropic", name: "Claude Sonnet 5.5", inputPerMillion: 2, outputPerMillion: 10, cachedInputPerMillion: 0.2, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "claude-opus-5", provider: "anthropic", name: "Claude Opus 5", inputPerMillion: 5, outputPerMillion: 25, cachedInputPerMillion: 0.5, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "claude-opus-5.5", provider: "anthropic", name: "Claude Opus 5.5", inputPerMillion: 4, outputPerMillion: 20, cachedInputPerMillion: 0.2, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "deepseek-chat", provider: "deepseek", name: "DeepSeek Chat", inputPerMillion: 0.27, outputPerMillion: 1.1, cachedInputPerMillion: null, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "deepseek-reasoner", provider: "deepseek", name: "DeepSeek Reasoner", inputPerMillion: 0.55, outputPerMillion: 2.19, cachedInputPerMillion: null, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "deepseek-v4-flash", provider: "deepseek", name: "DeepSeek-V4-Flash", inputPerMillion: 0.14, outputPerMillion: 0.28, cachedInputPerMillion: 0.028, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gemini-2.0-flash", provider: "google", name: "Gemini 2.0 Flash", inputPerMillion: 0.1, outputPerMillion: 0.4, cachedInputPerMillion: null, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gemini-2.5-flash", provider: "google", name: "Gemini 2.5 Flash", inputPerMillion: 0.3, outputPerMillion: 2.5, cachedInputPerMillion: 0.03, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gemini-2.5-flash-lite", provider: "google", name: "Gemini 2.5 Flash-Lite", inputPerMillion: 0.1, outputPerMillion: 0.4, cachedInputPerMillion: 0.01, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gemini-2.5-pro", provider: "google", name: "Gemini 2.5 Pro", inputPerMillion: 1.25, outputPerMillion: 10, cachedInputPerMillion: 0.125, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gemini-3-flash-preview", provider: "google", name: "Gemini 3 Flash Preview", inputPerMillion: 0.5, outputPerMillion: 3, cachedInputPerMillion: null, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gemini-3-pro-preview", provider: "google", name: "Gemini 3 Pro", inputPerMillion: 2, outputPerMillion: 12, cachedInputPerMillion: null, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gpt-4o", provider: "openai", name: "GPT-4o", inputPerMillion: 2.5, outputPerMillion: 10, cachedInputPerMillion: 1.25, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gpt-4o-mini", provider: "openai", name: "GPT-4o Mini", inputPerMillion: 0.15, outputPerMillion: 0.6, cachedInputPerMillion: 0.075, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gpt-4.1", provider: "openai", name: "GPT-4.1", inputPerMillion: 2, outputPerMillion: 8, cachedInputPerMillion: 0.5, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gpt-4.1-mini", provider: "openai", name: "GPT-4.1 Mini", inputPerMillion: 0.4, outputPerMillion: 1.6, cachedInputPerMillion: 0.1, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gpt-5", provider: "openai", name: "GPT-5", inputPerMillion: 1.25, outputPerMillion: 10, cachedInputPerMillion: 0.125, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gpt-5-mini", provider: "openai", name: "GPT-5 Mini", inputPerMillion: 0.25, outputPerMillion: 2, cachedInputPerMillion: 0.025, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
    { id: "gpt-5-nano", provider: "openai", name: "GPT-5 Nano", inputPerMillion: 0.05, outputPerMillion: 0.4, cachedInputPerMillion: 0.005, cacheWritePerMillion: null, contextTokens: null, maxOutputTokens: null, intelligenceScore: null, speedTokensPerSec: null, currency: "USD", source: "fallback", updatedAt: exports.FALLBACK_UPDATED_AT, pricePerRequest: null, free: false },
];
/** Blended price per million at the 3:1 input/output mix; null when either price or the currency is not USD. */
function blendedPerMillion(row) {
    if (row.currency !== "USD")
        return null;
    if (row.inputPerMillion === null || row.outputPerMillion === null)
        return null;
    return (exports.BLENDED_INPUT_WEIGHT * row.inputPerMillion + exports.BLENDED_OUTPUT_WEIGHT * row.outputPerMillion) / (exports.BLENDED_INPUT_WEIGHT + exports.BLENDED_OUTPUT_WEIGHT);
}
/** Cost of one task. Returns null when the row has no per-million prices (per-request billing, or no pricing at all). */
function estimateCost(row, tokens) {
    if (row.inputPerMillion === null || row.outputPerMillion === null)
        return null;
    const cached = Math.min(Math.max(0, Math.floor(tokens.cachedInputTokens)), Math.max(0, Math.floor(tokens.inputTokens)));
    const freshInput = Math.max(0, Math.floor(tokens.inputTokens)) - cached;
    const output = Math.max(0, Math.floor(tokens.outputTokens));
    const cachedRate = row.cachedInputPerMillion !== null ? row.cachedInputPerMillion : row.inputPerMillion;
    const inputCost = (freshInput * row.inputPerMillion) / 1000000;
    const cachedCost = (cached * cachedRate) / 1000000;
    const outputCost = (output * row.outputPerMillion) / 1000000;
    return {
        inputCost,
        cachedCost,
        outputCost,
        totalCost: inputCost + cachedCost + outputCost,
        blendedPerMillion: blendedPerMillion(row),
        currency: row.currency,
    };
}
/** Intelligence per dollar of blended price; null when there is no score, no blended price, or the model is free (unbounded). */
function scorePerDollar(row) {
    const blended = blendedPerMillion(row);
    if (row.intelligenceScore === null || blended === null || blended <= 0)
        return null;
    return row.intelligenceScore / blended;
}
/** Rough token count: about 4 characters per token. Always labeled an estimate, never exact usage. */
function estimateTokens(text) {
    if (text === "")
        return 0;
    return Math.max(1, Math.ceil(text.length / 4));
}
function filterModels(rows, filter) {
    const query = (filter.query ?? "").trim().toLowerCase();
    return rows.filter((row) => {
        if (filter.provider !== undefined && filter.provider !== "" && row.provider.toLowerCase() !== filter.provider.toLowerCase())
            return false;
        if (query !== "" && !`${row.id} ${row.name} ${row.provider}`.toLowerCase().includes(query))
            return false;
        if (filter.maxInputPrice !== undefined && (row.inputPerMillion === null || row.inputPerMillion > filter.maxInputPrice))
            return false;
        if (filter.maxOutputPrice !== undefined && (row.outputPerMillion === null || row.outputPerMillion > filter.maxOutputPrice))
            return false;
        if (filter.minContext !== undefined && (row.contextTokens === null || row.contextTokens < filter.minContext))
            return false;
        if (filter.freeOnly === true && !row.free)
            return false;
        if (filter.includeFree === false && row.free)
            return false;
        return true;
    });
}
function nullsLast(a, b, descending) {
    if (a === null && b === null)
        return 0;
    if (a === null)
        return 1;
    if (b === null)
        return -1;
    return descending ? b - a : a - b;
}
/**
 * Sorts by the requested key. Rows without the key sort last in either
 * direction. Price sorts by blended per-million (USD); non-USD rows sort
 * after USD rows because their blended price is not comparable.
 */
function sortModels(rows, sortBy, descending = false) {
    const copy = [...rows];
    switch (sortBy) {
        case "intelligence":
            return copy.sort((a, b) => {
                const byScore = nullsLast(a.intelligenceScore, b.intelligenceScore, true);
                if (byScore !== 0)
                    return byScore;
                return nullsLast(blendedPerMillion(a), blendedPerMillion(b), false);
            });
        case "speed":
            return copy.sort((a, b) => {
                const bySpeed = nullsLast(a.speedTokensPerSec, b.speedTokensPerSec, true);
                if (bySpeed !== 0)
                    return bySpeed;
                return nullsLast(blendedPerMillion(a), blendedPerMillion(b), false);
            });
        case "context":
            return copy.sort((a, b) => {
                const byContext = nullsLast(a.contextTokens, b.contextTokens, true);
                if (byContext !== 0)
                    return byContext;
                return nullsLast(blendedPerMillion(a), blendedPerMillion(b), false);
            });
        case "name":
            return copy.sort((a, b) => {
                const byName = a.name.localeCompare(b.name);
                return descending ? -byName : byName;
            });
        case "price":
        default:
            return copy.sort((a, b) => nullsLast(blendedPerMillion(a), blendedPerMillion(b), descending));
    }
}
function formatUsd(value) {
    if (value === 0)
        return "$0";
    if (value < 0.01)
        return `$${value.toFixed(4)}`;
    if (value < 1)
        return `$${value.toFixed(3)}`;
    return `$${value.toFixed(2)}`;
}
function formatPriceRow(row, estimate) {
    const input = row.inputPerMillion === null ? "n/a" : formatUsd(row.inputPerMillion);
    const output = row.outputPerMillion === null ? "n/a" : formatUsd(row.outputPerMillion);
    const cached = row.cachedInputPerMillion === null ? "n/a" : formatUsd(row.cachedInputPerMillion);
    const context = row.contextTokens === null ? "unknown" : `${row.contextTokens.toLocaleString()}`;
    const blended = blendedPerMillion(row);
    const task = estimate === null ? "cost n/a (per-request billing or no pricing)" : `${formatUsd(estimate.totalCost)} per task`;
    const perRequest = row.pricePerRequest !== null ? `, ${formatUsd(row.pricePerRequest)} ${row.currency} per request` : "";
    return `${row.name} (${row.provider}/${row.id}) — in ${input}/M, out ${output}/M, cached ${cached}/M, context ${context}, blended ${blended === null ? "n/a" : formatUsd(blended) + "/M"}, ${task}${perRequest} [${row.source}${row.updatedAt ? `, ${row.updatedAt}` : ""}]`;
}
function normalizePriceCache(input) {
    if (!isRecord(input) || input.version !== 1 || !Array.isArray(input.rows))
        return null;
    const rows = [];
    for (const entry of input.rows) {
        if (!isRecord(entry) || typeof entry.id !== "string" || typeof entry.provider !== "string")
            continue;
        const row = normalizeRow({
            id: entry.id,
            provider: entry.provider,
            name: typeof entry.name === "string" ? entry.name : undefined,
            inputPerMillion: nonNegative(entry.inputPerMillion),
            outputPerMillion: nonNegative(entry.outputPerMillion),
            cachedInputPerMillion: nonNegative(entry.cachedInputPerMillion),
            cacheWritePerMillion: nonNegative(entry.cacheWritePerMillion),
            contextTokens: positiveInt(entry.contextTokens),
            maxOutputTokens: positiveInt(entry.maxOutputTokens),
            intelligenceScore: finiteNumber(entry.intelligenceScore),
            speedTokensPerSec: finiteNumber(entry.speedTokensPerSec),
            currency: entry.currency === "CNY" ? "CNY" : "USD",
            source: entry.source === "llm_prices" || entry.source === "models_dev" || entry.source === "openrouter" || entry.source === "configured" ? entry.source : "fallback",
            updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : null,
            pricePerRequest: nonNegative(entry.pricePerRequest),
        });
        if (row !== null)
            rows.push(row);
    }
    if (rows.length === 0)
        return null;
    return {
        version: 1,
        source: input.source === "llm_prices" || input.source === "models_dev" || input.source === "openrouter" || input.source === "configured" ? input.source : "fallback",
        fetchedAt: typeof input.fetchedAt === "string" ? input.fetchedAt : new Date(0).toISOString(),
        updatedAt: typeof input.updatedAt === "string" ? input.updatedAt : null,
        rows,
    };
}
async function loadPriceCache(deps) {
    try {
        const found = await deps.files.exists((0, config_1.cacheFilePath)(deps));
        if (!found.exists)
            return null;
        const raw = await deps.files.read((0, config_1.cacheFilePath)(deps));
        const text = typeof raw === "string" ? raw : raw.content;
        if (text.trim() === "")
            return null;
        return normalizePriceCache(JSON.parse(text));
    }
    catch {
        return null;
    }
}
async function savePriceCache(deps, cache) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write((0, config_1.cacheFilePath)(deps), JSON.stringify(cache, null, 2));
}
const AUTO_SOURCE_ORDER = ["llm_prices", "models_dev", "openrouter"];
async function fetchSourceRows(http, source) {
    const url = exports.PRICE_SOURCE_URLS[source];
    if (url === undefined)
        throw new Error(`No fetch URL for price source ${source}`);
    const response = await http.http({ url, method: "GET" });
    if (!response.ok)
        throw new Error(`${source} returned HTTP ${response.status}`);
    let data;
    try {
        data = JSON.parse(response.body);
    }
    catch {
        throw new Error(`${source} returned a response that is not JSON`);
    }
    const parsed = source === "llm_prices" ? parseLlmPrices(data) : source === "models_dev" ? parseModelsDev(data) : parseOpenRouter(data);
    if (parsed.rows.length === 0)
        throw new Error(`${source} returned no usable model prices`);
    return parsed;
}
/**
 * Resolves the price table for a request: fresh cache first (unless
 * forced), then the requested source (or each auto source in order, then
 * the configured models), then the bundled fallback. Never throws for a
 * missing network: the fallback table is always returned instead, with
 * fromFallback and fetchError saying so.
 */
async function getModelPrices(deps, http, config, options = {}) {
    const requested = options.source === "llm_prices" || options.source === "models_dev" || options.source === "openrouter" || options.source === "configured"
        ? options.source
        : config.priceSource;
    const now = new Date().toISOString();
    const cache = await loadPriceCache(deps);
    const ttlMs = config.cacheTtlHours * 60 * 60 * 1000;
    const cacheFresh = cache !== null && config.cacheTtlHours > 0 && Date.parse(cache.fetchedAt) + ttlMs > Date.now() &&
        (requested === "auto" || cache.source === requested || (requested === "configured" && cache.source === "configured"));
    if (cache !== null && cacheFresh && options.forceRefresh !== true) {
        return { rows: cache.rows, source: cache.source, fetchedAt: cache.fetchedAt, updatedAt: cache.updatedAt, fromCache: true, fromFallback: false, fetchError: null };
    }
    const errors = [];
    const trySources = requested === "auto" ? [...AUTO_SOURCE_ORDER] : [requested];
    for (const source of trySources) {
        if (source === "configured") {
            if (options.listConfigured === undefined) {
                errors.push("configured models are unavailable to this caller");
                continue;
            }
            try {
                const rows = parseConfigured(await options.listConfigured());
                if (rows.length === 0)
                    throw new Error("no configured models with pricing");
                const result = { version: 1, source, fetchedAt: now, updatedAt: null, rows };
                await savePriceCache(deps, result).catch(() => undefined);
                return { rows, source, fetchedAt: now, updatedAt: null, fromCache: false, fromFallback: false, fetchError: null };
            }
            catch (error) {
                errors.push(`configured: ${error instanceof Error ? error.message : String(error)}`);
                continue;
            }
        }
        try {
            const parsed = await fetchSourceRows(http, source);
            const result = { version: 1, source, fetchedAt: now, updatedAt: parsed.updatedAt, rows: parsed.rows };
            await savePriceCache(deps, result).catch(() => undefined);
            return { rows: parsed.rows, source, fetchedAt: now, updatedAt: parsed.updatedAt, fromCache: false, fromFallback: false, fetchError: null };
        }
        catch (error) {
            errors.push(`${source}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    if (requested === "auto" && options.listConfigured !== undefined) {
        try {
            const rows = parseConfigured(await options.listConfigured());
            if (rows.length > 0) {
                const result = { version: 1, source: "configured", fetchedAt: now, updatedAt: null, rows };
                await savePriceCache(deps, result).catch(() => undefined);
                return { rows, source: "configured", fetchedAt: now, updatedAt: null, fromCache: false, fromFallback: false, fetchError: errors.join("; ") };
            }
        }
        catch (error) {
            errors.push(`configured: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
    if (cache !== null) {
        return { rows: cache.rows, source: cache.source, fetchedAt: cache.fetchedAt, updatedAt: cache.updatedAt, fromCache: true, fromFallback: false, fetchError: errors.join("; ") };
    }
    return { rows: exports.FALLBACK_ROWS, source: "fallback", fetchedAt: now, updatedAt: exports.FALLBACK_UPDATED_AT, fromCache: false, fromFallback: true, fetchError: errors.join("; ") };
}
/** Finds one row by "provider/id", bare id, or name (case-insensitive); null when nothing matches. */
function findPriceRow(rows, ref) {
    const wanted = ref.trim().toLowerCase();
    if (wanted === "")
        return null;
    const exact = rows.find((r) => `${r.provider}/${r.id}`.toLowerCase() === wanted || r.id.toLowerCase() === wanted);
    if (exact !== undefined)
        return exact;
    const byName = rows.filter((r) => r.name.toLowerCase() === wanted);
    if (byName.length === 1)
        return byName[0];
    return null;
}
