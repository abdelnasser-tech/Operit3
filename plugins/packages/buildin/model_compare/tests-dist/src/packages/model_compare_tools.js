"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "model_compare_tools",
    "display_name": {
        "en": "Model Compare Tools"
    },
    "description": {
        "en": "Model price comparison and multi-model side-by-side compare (Countless.dev / AI Plan Value / llm-prices.com / Models.dev / PricePerToken / Artificial Analysis / LMArena style): keyless price tables with a bundled offline fallback, cost per task, and a Leader synthesis. Prices come from llm-prices.com, Models.dev, OpenRouter, or your configured models; no API key is used. Artificial Analysis and LMArena have no free JSON API and are not fetched, so intelligence and speed scores appear only when a source supplies them. Per-model answers are supplied by the caller or gathered through the distinct function-model bindings; a ToolPkg cannot call an arbitrary configured model by id, and no answer is ever labeled as a model that did not produce it."
    },
    "category": "AI",
    "tools": [
        {
            "name": "list_model_prices",
            "description": { "en": "List model prices: input, output, and cached input price per million tokens, context window, blended price, and estimated cost for a task. Sort by price, intelligence, speed, context, or name. Intelligence and speed are only present when the source supplies them; otherwise those sorts fall back to price order. Prices are list prices: verify before spending." },
            "parameters": [
                { "name": "source", "description": { "en": "Price source: auto, llm_prices, models_dev, openrouter, configured. Default is the configured source (auto)." }, "type": "string", "required": false },
                { "name": "sort_by", "description": { "en": "price, intelligence, speed, context, or name. Default is the configured sort (price)." }, "type": "string", "required": false },
                { "name": "sort_descending", "description": { "en": "Reverse the sort order (price and name only; intelligence, speed, and context already sort best-first)." }, "type": "boolean", "required": false },
                { "name": "provider", "description": { "en": "Only models from this provider, e.g. anthropic." }, "type": "string", "required": false },
                { "name": "query", "description": { "en": "Free-text filter on model id, name, or provider." }, "type": "string", "required": false },
                { "name": "max_input_price", "description": { "en": "Only models with input price per million at or below this USD value." }, "type": "number", "required": false },
                { "name": "max_output_price", "description": { "en": "Only models with output price per million at or below this USD value." }, "type": "number", "required": false },
                { "name": "min_context", "description": { "en": "Only models with a context window of at least this many tokens." }, "type": "number", "required": false },
                { "name": "free_only", "description": { "en": "Only $0 models." }, "type": "boolean", "required": false },
                { "name": "limit", "description": { "en": "Max rows to return, 1-500. Default is the configured limit (50)." }, "type": "number", "required": false },
                { "name": "input_tokens", "description": { "en": "Input tokens per task for the cost estimate. Default is the configured value (2000)." }, "type": "number", "required": false },
                { "name": "output_tokens", "description": { "en": "Output tokens per task for the cost estimate. Default is the configured value (800)." }, "type": "number", "required": false },
                { "name": "cached_input_tokens", "description": { "en": "Cached input tokens per task (subset of input tokens). Default is the configured value (0)." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "refresh_model_prices",
            "description": { "en": "Refresh the cached price table from the selected keyless source (or every auto source in order). On failure the bundled offline snapshot is used and the failure is reported, never hidden." },
            "parameters": [
                { "name": "source", "description": { "en": "Price source: auto, llm_prices, models_dev, openrouter, configured. Default is the configured source (auto)." }, "type": "string", "required": false },
                { "name": "force", "description": { "en": "Ignore a fresh cache and fetch again. Default false (a fresh cache is returned as-is)." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "estimate_task_cost",
            "description": { "en": "Estimate what one task (and a month of tasks) costs on each named model, from the current price table. Cheapest is named; per-request-billed models report cost as not available instead of a made-up per-token figure." },
            "parameters": [
                { "name": "model_ids", "description": { "en": "Models to price, as \"provider/model\" or bare model ids, e.g. [\"anthropic/claude-sonnet-5\", \"openai/gpt-5\"]." }, "type": "array", "required": false },
                { "name": "model_id", "description": { "en": "One model to price, when model_ids is not given." }, "type": "string", "required": false },
                { "name": "input_tokens", "description": { "en": "Input tokens per task. Default is the configured value (2000)." }, "type": "number", "required": false },
                { "name": "output_tokens", "description": { "en": "Output tokens per task. Default is the configured value (800)." }, "type": "number", "required": false },
                { "name": "cached_input_tokens", "description": { "en": "Cached input tokens per task. Default is the configured value (0)." }, "type": "number", "required": false },
                { "name": "tasks_per_month", "description": { "en": "Tasks per month for the monthly estimate. Default is the configured value (100)." }, "type": "number", "required": false },
                { "name": "source", "description": { "en": "Price source: auto, llm_prices, models_dev, openrouter, configured. Default is the configured source (auto)." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "list_configured_models",
            "description": { "en": "List the models actually configured in Operit 3, with each provider, capabilities, and configured pricing (currency included). These are the models a compare can name; a model that is not configured here cannot be compared." },
            "parameters": []
        },
        {
            "name": "compare_models",
            "description": { "en": "Compare 2-5 configured models on one prompt, side by side, with per-model cost estimates and a Leader synthesis from the configured chat model. Give per-model answers in \"answers\" when you have them (one answer per model, gathered one chat per model), or set use_function_bindings to answer through the distinct function-model bindings (CHAT, MEMORY, TRANSLATION, SUMMARY, GREP) in parallel. With neither, the tool returns the costed plan plus one baseline answer from the configured chat model only, and says which answers are still missing. No answer is ever labeled as a model that did not produce it." },
            "parameters": [
                { "name": "prompt", "description": { "en": "The one prompt every model answers." }, "type": "string", "required": true },
                { "name": "models", "description": { "en": "2-5 models as \"provider/model\" or bare model ids, e.g. [\"anthropic/claude-sonnet-5\", \"openai/gpt-5\"]. Default is the configured compare-models list." }, "type": "array", "required": false },
                { "name": "answers", "description": { "en": "Per-model answers already gathered, as [{model, text}]. One per compared model; the model must match the models list." }, "type": "array", "required": false },
                { "name": "use_function_bindings", "description": { "en": "Answer through the distinct function-model bindings in parallel instead of using supplied answers. Each answer is labeled by its function type; bind different models to different functions in Settings to compare different models. Default is the configured value (false)." }, "type": "boolean", "required": false },
                { "name": "leader_synthesis", "description": { "en": "Run the Leader synthesis after the compare. Default is the configured value (true)." }, "type": "boolean", "required": false },
                { "name": "input_tokens", "description": { "en": "Input tokens per task for cost estimates. Default is the configured value (2000)." }, "type": "number", "required": false },
                { "name": "output_tokens", "description": { "en": "Expected output tokens per answer for cost estimates. Default is the configured value (800)." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "synthesize_compare",
            "description": { "en": "Merge already-gathered answers from 2-5 models into one best answer with the Leader synthesis (configured chat model), with the deterministic consensus-plus-unique-points merge as the fallback when the Leader call fails. No new model answers are gathered here." },
            "parameters": [
                { "name": "prompt", "description": { "en": "The original prompt the models answered." }, "type": "string", "required": true },
                { "name": "answers", "description": { "en": "Per-model answers as [{model, text}], 2-5 entries." }, "type": "array", "required": true },
                { "name": "models", "description": { "en": "Optional models the answers must match, as \"provider/model\" or bare model ids. When given, answers for other models are rejected." }, "type": "array", "required": false },
                { "name": "leader_synthesis", "description": { "en": "Use the configured chat model as Leader. False returns only the deterministic merge. Default is the configured value (true)." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "get_model_compare_settings",
            "description": { "en": "Show the Model Compare settings: price source, default sort, task token profile, cache lifetime, default compare models, Leader synthesis, function-binding compare, and list limit." },
            "parameters": []
        },
        {
            "name": "update_model_compare_settings",
            "description": { "en": "Change Model Compare settings. Only the fields given are changed; every option is exposed, none is hidden." },
            "parameters": [
                { "name": "price_source", "description": { "en": "auto, llm_prices, models_dev, openrouter, or configured." }, "type": "string", "required": false },
                { "name": "default_sort", "description": { "en": "price, intelligence, speed, context, or name." }, "type": "string", "required": false },
                { "name": "sort_descending", "description": { "en": "Reverse the sort order (price and name only)." }, "type": "boolean", "required": false },
                { "name": "default_input_tokens", "description": { "en": "Default input tokens per task, 1-1000000." }, "type": "number", "required": false },
                { "name": "default_output_tokens", "description": { "en": "Default output tokens per task, 1-1000000." }, "type": "number", "required": false },
                { "name": "default_cached_input_tokens", "description": { "en": "Default cached input tokens per task, 0-1000000." }, "type": "number", "required": false },
                { "name": "tasks_per_month", "description": { "en": "Tasks per month, 1-100000." }, "type": "number", "required": false },
                { "name": "cache_ttl_hours", "description": { "en": "Price cache lifetime in hours, 0-720. 0 disables the cache." }, "type": "number", "required": false },
                { "name": "default_limit", "description": { "en": "Default rows listed, 1-500." }, "type": "number", "required": false },
                { "name": "compare_models", "description": { "en": "Default compare models, comma-separated \"provider/model\" or bare model ids." }, "type": "string", "required": false },
                { "name": "leader_synthesis", "description": { "en": "Run the Leader synthesis after a compare." }, "type": "boolean", "required": false },
                { "name": "use_function_bindings", "description": { "en": "Default to function-binding mode when compare_models has no supplied answers." }, "type": "boolean", "required": false },
                { "name": "include_costs_in_compare", "description": { "en": "Include per-model cost estimates in compare results." }, "type": "boolean", "required": false },
                { "name": "synthesis_max_chars", "description": { "en": "Max characters sent to the Leader, 500-32000." }, "type": "number", "required": false },
                { "name": "include_free_models", "description": { "en": "Include $0 models in price lists." }, "type": "boolean", "required": false }
            ]
        }
    ]
}*/
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("../config");
const compare_1 = require("../compare");
const pricing_1 = require("../pricing");
function deps() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
async function config() {
    return (0, config_1.loadModelCompareConfig)(deps());
}
function net() {
    return {
        async http(request) {
            const response = await Tools.Net.http({
                url: request.url,
                method: request.method,
            });
            return {
                status: typeof response?.statusCode === "number" ? response.statusCode : 0,
                body: String(response?.content ?? ""),
                ok: typeof response?.statusCode === "number" && response.statusCode >= 200 && response.statusCode < 300,
            };
        },
    };
}
async function listConfigured() {
    const result = await Tools.Models.listSummaries();
    const models = Array.isArray(result?.models) ? result.models : [];
    return models;
}
async function listConfiguredRefs() {
    const models = await listConfigured();
    return models.map((m) => ({ providerId: m.providerId, providerName: m.providerName, modelId: m.modelId }));
}
function wrap(handler, params) {
    return handler(params).then((result) => { complete(result); }, (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); });
}
function requireText(value, name) {
    if (typeof value !== "string" || value.trim() === "")
        throw new Error(`${name} is required`);
    return value.trim();
}
function optionalInt(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
}
function priceMeta(fetch) {
    return {
        price_source: fetch.source,
        price_fetched_at: fetch.fetchedAt,
        price_updated_at: fetch.updatedAt,
        price_from_cache: fetch.fromCache,
        price_from_fallback: fetch.fromFallback,
        price_fetch_error: fetch.fetchError,
    };
}
function rowJson(row, tokens) {
    const estimate = (0, pricing_1.estimateCost)(row, tokens);
    return {
        id: row.id,
        provider: row.provider,
        name: row.name,
        input_per_million: row.inputPerMillion,
        output_per_million: row.outputPerMillion,
        cached_input_per_million: row.cachedInputPerMillion,
        cache_write_per_million: row.cacheWritePerMillion,
        context_tokens: row.contextTokens,
        max_output_tokens: row.maxOutputTokens,
        intelligence_score: row.intelligenceScore,
        speed_tokens_per_sec: row.speedTokensPerSec,
        currency: row.currency,
        source: row.source,
        updated_at: row.updatedAt,
        price_per_request: row.pricePerRequest,
        free: row.free,
        blended_per_million: (0, pricing_1.blendedPerMillion)(row),
        score_per_dollar: (0, pricing_1.scorePerDollar)(row),
        estimated_task_cost: estimate === null ? null : estimate.totalCost,
        estimated_task_cost_currency: estimate === null ? null : estimate.currency,
    };
}
async function listPricesTool(params) {
    const cfg = await config();
    const tokens = {
        inputTokens: optionalInt(params.input_tokens, cfg.defaultInputTokens),
        outputTokens: optionalInt(params.output_tokens, cfg.defaultOutputTokens),
        cachedInputTokens: optionalInt(params.cached_input_tokens, cfg.defaultCachedInputTokens),
    };
    const sortBy = params.sort_by === "intelligence" || params.sort_by === "speed" || params.sort_by === "context" || params.sort_by === "name" ? params.sort_by : cfg.defaultSort;
    const descending = typeof params.sort_descending === "boolean" ? params.sort_descending : cfg.sortDescending;
    const limit = Math.min(500, Math.max(1, optionalInt(params.limit, cfg.defaultLimit)));
    const fetch = await (0, pricing_1.getModelPrices)(deps(), net(), cfg, { source: typeof params.source === "string" ? params.source : undefined, listConfigured });
    const filtered = (0, pricing_1.filterModels)(fetch.rows, {
        provider: typeof params.provider === "string" ? params.provider : undefined,
        query: typeof params.query === "string" ? params.query : undefined,
        maxInputPrice: typeof params.max_input_price === "number" ? params.max_input_price : undefined,
        maxOutputPrice: typeof params.max_output_price === "number" ? params.max_output_price : undefined,
        minContext: typeof params.min_context === "number" ? Math.floor(params.min_context) : undefined,
        freeOnly: params.free_only === true,
        includeFree: cfg.includeFreeModels,
    });
    const sorted = (0, pricing_1.sortModels)(filtered, sortBy, descending);
    const page = sorted.slice(0, limit);
    const lines = page.map((row) => (0, pricing_1.formatPriceRow)(row, (0, pricing_1.estimateCost)(row, tokens)));
    const header = `Model prices (${sorted.length} matching, showing ${page.length}) from ${fetch.source}` +
        `${fetch.updatedAt ? `, data ${fetch.updatedAt}` : ""}` +
        `${fetch.fromCache ? " (cached)" : ""}${fetch.fromFallback ? " (bundled offline snapshot 2026-12-01)" : ""}, ` +
        `sorted by ${sortBy}, task ${tokens.inputTokens.toLocaleString()} in / ${tokens.outputTokens.toLocaleString()} out tokens.`;
    return {
        success: true,
        results: `${header}\n${lines.join("\n")}\n\n${pricing_1.MODEL_PRICE_LIMITS}`,
        models: page.map((row) => rowJson(row, tokens)),
        total_matching: sorted.length,
        returned: page.length,
        sort_by: sortBy,
        ...priceMeta(fetch),
        limits: pricing_1.MODEL_PRICE_LIMITS,
    };
}
async function refreshPricesTool(params) {
    const cfg = await config();
    const fetch = await (0, pricing_1.getModelPrices)(deps(), net(), cfg, {
        source: typeof params.source === "string" ? params.source : undefined,
        forceRefresh: params.force === true,
        listConfigured,
    });
    const warning = fetch.fromFallback
        ? `All network price sources failed (${fetch.fetchError ?? "unknown error"}); using the bundled offline snapshot from 2026-12-01.`
        : fetch.fetchError !== null
            ? `Note: ${fetch.fetchError}`
            : null;
    return {
        success: true,
        results: `Price table refreshed from ${fetch.source}: ${fetch.rows.length} models${fetch.updatedAt ? `, data ${fetch.updatedAt}` : ""}${fetch.fromCache ? " (served from cache)" : ""}${fetch.fromFallback ? " (bundled offline snapshot)" : ""}.${warning ? ` ${warning}` : ""}`,
        rows: fetch.rows.length,
        warning,
        ...priceMeta(fetch),
        limits: pricing_1.MODEL_PRICE_LIMITS,
    };
}
async function estimateTaskCostTool(params) {
    const cfg = await config();
    const refs = (0, compare_1.parseModelRefs)(params.model_ids ?? params.model_id);
    if (refs.length === 0)
        throw new Error("Name at least one model in model_ids or model_id.");
    const tokens = {
        inputTokens: optionalInt(params.input_tokens, cfg.defaultInputTokens),
        outputTokens: optionalInt(params.output_tokens, cfg.defaultOutputTokens),
        cachedInputTokens: optionalInt(params.cached_input_tokens, cfg.defaultCachedInputTokens),
    };
    const tasksPerMonth = optionalInt(params.tasks_per_month, cfg.tasksPerMonth);
    const fetch = await (0, pricing_1.getModelPrices)(deps(), net(), cfg, { source: typeof params.source === "string" ? params.source : undefined, listConfigured });
    const priced = refs.map((ref) => {
        const row = (0, pricing_1.findPriceRow)(fetch.rows, ref);
        if (row === null)
            return { ref, row: null, estimate: null };
        return { ref, row, estimate: (0, pricing_1.estimateCost)(row, tokens) };
    });
    const missing = priced.filter((p) => p.row === null).map((p) => p.ref);
    if (missing.length > 0)
        throw new Error(`No price found for: ${missing.join(", ")}. Use list_model_prices to see what the current table covers.`);
    const comparable = priced.filter((p) => p.estimate !== null && p.estimate.currency === "USD");
    const cheapest = comparable.length === 0 ? null : [...comparable].sort((a, b) => (a.estimate?.totalCost ?? 0) - (b.estimate?.totalCost ?? 0))[0];
    const lines = priced.map((p) => {
        const row = p.row;
        if (p.estimate === null)
            return `${row.provider}/${row.id}: cost n/a (per-request billing or no pricing)`;
        const monthly = p.estimate.totalCost * tasksPerMonth;
        return `${row.provider}/${row.id}: ${(0, pricing_1.formatUsd)(p.estimate.totalCost)} ${p.estimate.currency} per task (${(0, pricing_1.formatUsd)(p.estimate.inputCost)} in + ${(0, pricing_1.formatUsd)(p.estimate.cachedCost)} cached + ${(0, pricing_1.formatUsd)(p.estimate.outputCost)} out), ${(0, pricing_1.formatUsd)(monthly)} ${p.estimate.currency}/month at ${tasksPerMonth} tasks/month`;
    });
    return {
        success: true,
        results: `Cost for ${tokens.inputTokens.toLocaleString()} in / ${tokens.outputTokens.toLocaleString()} out tokens (${tokens.cachedInputTokens.toLocaleString()} cached) per task:\n${lines.join("\n")}` +
            (cheapest !== null && cheapest.row !== null ? `\nCheapest: ${cheapest.row.provider}/${cheapest.row.id} at ${(0, pricing_1.formatUsd)(cheapest.estimate?.totalCost ?? 0)} per task.` : "") +
            `\n\n${pricing_1.MODEL_PRICE_LIMITS}`,
        estimates: priced.map((p) => ({
            model: p.row === null ? p.ref : `${p.row.provider}/${p.row.id}`,
            row: p.row === null ? null : rowJson(p.row, tokens),
            cost_per_task: p.estimate === null ? null : p.estimate.totalCost,
            cost_per_month: p.estimate === null ? null : p.estimate.totalCost * tasksPerMonth,
            currency: p.estimate === null ? null : p.estimate.currency,
        })),
        cheapest: cheapest === null || cheapest.row === null ? null : `${cheapest.row.provider}/${cheapest.row.id}`,
        tasks_per_month: tasksPerMonth,
        ...priceMeta(fetch),
        limits: pricing_1.MODEL_PRICE_LIMITS,
    };
}
async function listConfiguredModelsTool() {
    const models = await listConfigured();
    if (models.length === 0) {
        return { success: true, results: "No models are configured in Operit 3. Configure providers and models in Settings first.", models: [] };
    }
    const lines = models.map((m) => {
        const pricing = m.pricing;
        const price = pricing === null
            ? "no pricing configured"
            : pricing.billingMode === "COUNT"
                ? `${(0, pricing_1.formatUsd)(pricing.pricePerRequest)} ${pricing.currency} per request`
                : `in ${(0, pricing_1.formatUsd)(pricing.inputPricePerMillion)}/M, out ${(0, pricing_1.formatUsd)(pricing.outputPricePerMillion)}/M, cached ${pricing.cachedInputPricePerMillion === null ? "n/a" : (0, pricing_1.formatUsd)(pricing.cachedInputPricePerMillion)}/M (${pricing.currency})`;
        const caps = pricing === null ? "" : `, tools ${m.capabilities.toolCall ? "yes" : "no"}, images ${m.capabilities.directImage ? "yes" : "no"}`;
        return `${m.providerId}/${m.modelId} (${m.providerName}) — ${price}${caps}`;
    });
    return {
        success: true,
        results: `${models.length} configured model(s):\n${lines.join("\n")}`,
        models: models.map((m) => ({
            provider_id: m.providerId,
            provider_name: m.providerName,
            model_id: m.modelId,
            capabilities: m.capabilities,
            pricing: m.pricing,
            has_pricing: m.pricing !== null,
        })),
    };
}
async function runFunctionBindingCompare(prompt, count) {
    const functionTypes = compare_1.COMPARE_FUNCTION_TYPES.slice(0, count);
    const calls = functionTypes.map(async (functionType) => {
        const callStarted = Date.now();
        try {
            const result = await Tools.Chat.call({
                functionType,
                recordTokenUsage: true,
                enableThinking: false,
                turns: [
                    { kind: "SYSTEM", content: "Answer the user's prompt directly and completely. Do not mention that you are one of several models being compared." },
                    { kind: "USER", content: prompt },
                ],
            });
            const text = typeof result?.text === "string" ? result.text : "";
            if (text.trim() === "")
                throw new Error("Model returned an empty answer");
            return {
                label: `function:${functionType}`,
                provider: "",
                modelId: functionType,
                functionType,
                text,
                source: "function_binding",
                latencyMs: Date.now() - callStarted,
                error: null,
            };
        }
        catch (error) {
            return {
                label: `function:${functionType}`,
                provider: "",
                modelId: functionType,
                functionType,
                text: "",
                source: "function_binding",
                latencyMs: Date.now() - callStarted,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    });
    return Promise.all(calls);
}
async function compareModelsTool(params) {
    const cfg = await config();
    const prompt = requireText(params.prompt, "prompt");
    const refs = (0, compare_1.parseModelRefs)(params.models);
    const modelRefs = refs.length > 0 ? refs : (0, config_1.parseCompareModelsSetting)(cfg.compareModels);
    if (modelRefs.length === 0)
        throw new Error("Name 2-5 models in models, or set default compare models in Model Compare settings.");
    const configured = await listConfiguredRefs();
    const validated = (0, compare_1.validateCompareModels)(modelRefs, configured);
    const countError = (0, compare_1.checkCompareCount)(validated.valid.length);
    if (countError !== null) {
        const details = [
            validated.unknown.length > 0 ? `Unknown models (not configured): ${validated.unknown.join(", ")}.` : "",
            ...validated.ambiguous.map((a) => `Ambiguous "${a.ref}": matches ${a.candidates.join(", ")}; qualify it as provider/model.`),
        ].filter((s) => s !== "").join(" ");
        throw new Error(`${countError} ${details} Use list_configured_models to see the configured models.`);
    }
    if (validated.unknown.length > 0 || validated.ambiguous.length > 0) {
        const details = [
            validated.unknown.length > 0 ? `Unknown models (not configured): ${validated.unknown.join(", ")}.` : "",
            ...validated.ambiguous.map((a) => `Ambiguous "${a.ref}": matches ${a.candidates.join(", ")}; qualify it as provider/model.`),
        ].filter((s) => s !== "").join(" ");
        throw new Error(`Some models could not be resolved. ${details} Use list_configured_models to see the configured models.`);
    }
    const tokens = {
        inputTokens: optionalInt(params.input_tokens, cfg.defaultInputTokens),
        outputTokens: optionalInt(params.output_tokens, cfg.defaultOutputTokens),
        cachedInputTokens: 0,
    };
    const fetch = await (0, pricing_1.getModelPrices)(deps(), net(), cfg, { listConfigured });
    const plan = (0, compare_1.buildComparePlan)(validated.valid, fetch.rows, tokens);
    const planText = (0, compare_1.formatComparePlan)(plan, tokens);
    const useLeader = typeof params.leader_synthesis === "boolean" ? params.leader_synthesis : cfg.leaderSynthesis;
    const useFunctionBindings = typeof params.use_function_bindings === "boolean" ? params.use_function_bindings : cfg.useFunctionBindings;
    if (params.answers !== undefined) {
        const normalized = (0, compare_1.normalizeSuppliedAnswers)(params.answers, validated.valid);
        if (normalized.errors.length > 0)
            throw new Error(`Supplied answers have problems: ${normalized.errors.join(" ")}`);
        if (normalized.answers.length < compare_1.MIN_COMPARE_MODELS)
            throw new Error(`Need answers for at least ${compare_1.MIN_COMPARE_MODELS} models; got ${normalized.answers.length}.`);
        const missing = validated.valid.filter((v) => !normalized.answers.some((a) => a.label.toLowerCase() === v.key.toLowerCase())).map((v) => v.key);
        if (missing.length > 0)
            throw new Error(`Missing answers for: ${missing.join(", ")}.`);
        const synthesis = await (0, compare_1.synthesizeCompare)(Tools.Chat, prompt, normalized.answers, fetch.rows, cfg, useLeader);
        const sideBySide = (0, compare_1.formatSideBySide)(normalized.answers, synthesis.merged);
        return {
            success: true,
            results: `Side-by-side compare for: ${prompt}\n\nCost plan (${tokens.inputTokens.toLocaleString()} in / ${tokens.outputTokens.toLocaleString()} out tokens):\n${planText}\n\n${sideBySide}\n\n--- Leader synthesis (${synthesis.leaderModelUsed ? "configured chat model" : "deterministic merge"}) ---\n${synthesis.synthesis}\n\n${compare_1.COMPARE_LIMITS}`,
            prompt,
            answers_source: "supplied",
            models: plan.map((row) => ({ key: row.key, provider: row.provider, model_id: row.modelId, price_row: row.priceRow === null ? null : rowJson(row.priceRow, tokens), estimated_task_cost: row.costEstimate === null ? null : row.costEstimate.totalCost })),
            answers: normalized.answers,
            merged: synthesis.merged,
            synthesis: synthesis.synthesis,
            leader_model_used: synthesis.leaderModelUsed,
            leader_note: synthesis.leaderNote,
            ...priceMeta(fetch),
            limits: compare_1.COMPARE_LIMITS,
        };
    }
    if (useFunctionBindings) {
        const answers = await runFunctionBindingCompare(prompt, validated.valid.length);
        const failed = answers.filter((a) => a.error !== null);
        const successful = answers.filter((a) => a.error === null);
        if (successful.length < 2) {
            throw new Error(`Function-binding compare produced only ${successful.length} usable answer(s): ${failed.map((f) => `${f.label}: ${f.error ?? "empty"}`).join("; ")}. Check that different models are bound to CHAT, MEMORY, TRANSLATION, SUMMARY, and GREP in Settings.`);
        }
        const synthesis = await (0, compare_1.synthesizeCompare)(Tools.Chat, prompt, answers, fetch.rows, cfg, useLeader);
        const sideBySide = (0, compare_1.formatSideBySide)(answers, synthesis.merged);
        const bindingNote = "Each answer is labeled by the function binding that produced it (CHAT, MEMORY, TRANSLATION, SUMMARY, GREP). " +
            "The model behind each binding is whatever Settings binds there; bind different models to different functions to compare different models. " +
            (synthesis.merged.hasIdenticalAnswers ? "Two or more answers are identical, which usually means the same model is bound to more than one function." : "");
        return {
            success: true,
            results: `Side-by-side compare for: ${prompt}\n\nCost plan (${tokens.inputTokens.toLocaleString()} in / ${tokens.outputTokens.toLocaleString()} out tokens):\n${planText}\n\n${sideBySide}\n\n--- Leader synthesis (${synthesis.leaderModelUsed ? "configured chat model" : "deterministic merge"}) ---\n${synthesis.synthesis}\n\n${bindingNote}\n\n${compare_1.COMPARE_LIMITS}`,
            prompt,
            answers_source: "function_binding",
            models: plan.map((row) => ({ key: row.key, provider: row.provider, model_id: row.modelId, price_row: row.priceRow === null ? null : rowJson(row.priceRow, tokens), estimated_task_cost: row.costEstimate === null ? null : row.costEstimate.totalCost })),
            answers,
            merged: synthesis.merged,
            synthesis: synthesis.synthesis,
            leader_model_used: synthesis.leaderModelUsed,
            leader_note: synthesis.leaderNote,
            binding_note: bindingNote,
            ...priceMeta(fetch),
            limits: compare_1.COMPARE_LIMITS,
        };
    }
    // No supplied answers and no function-binding mode: one clearly labeled
    // baseline from the configured chat model, plus the costed plan. The
    // baseline is never presented as any listed model's answer.
    const baseline = await Tools.Chat.call({
        functionType: "CHAT",
        recordTokenUsage: true,
        enableThinking: false,
        turns: [
            { kind: "SYSTEM", content: "Answer the user's prompt directly and completely." },
            { kind: "USER", content: prompt },
        ],
    });
    const baselineText = typeof baseline.text === "string" ? baseline.text : "";
    const missing = validated.valid.map((v) => v.key).join(", ");
    return {
        success: true,
        results: `Compare plan for: ${prompt}\n\nCost plan (${tokens.inputTokens.toLocaleString()} in / ${tokens.outputTokens.toLocaleString()} out tokens):\n${planText}\n\n` +
            `No per-model answers were supplied and function-binding compare is off, so this is a plan plus one baseline answer from the configured chat model only. ` +
            `It is NOT an answer from any of: ${missing}.\n\n--- Baseline answer (configured chat model, CHAT binding) ---\n${baselineText}\n\n` +
            `To finish the compare: gather one answer per model (ask each model in its own chat) and call compare_models again with answers, or call it with use_function_bindings true after binding different models to CHAT, MEMORY, TRANSLATION, SUMMARY, and GREP in Settings.\n\n${compare_1.COMPARE_LIMITS}`,
        prompt,
        answers_source: "baseline_only",
        models: plan.map((row) => ({ key: row.key, provider: row.provider, model_id: row.modelId, price_row: row.priceRow === null ? null : rowJson(row.priceRow, tokens), estimated_task_cost: row.costEstimate === null ? null : row.costEstimate.totalCost })),
        answers: [],
        baseline_answer: baselineText,
        missing_answers_for: validated.valid.map((v) => v.key),
        synthesis: null,
        leader_model_used: false,
        ...priceMeta(fetch),
        limits: compare_1.COMPARE_LIMITS,
    };
}
async function synthesizeCompareTool(params) {
    const cfg = await config();
    const prompt = requireText(params.prompt, "prompt");
    if (!Array.isArray(params.answers) || params.answers.length === 0)
        throw new Error("answers is required: an array of {model, text} with 2-5 entries.");
    const countError = (0, compare_1.checkCompareCount)(params.answers.length);
    if (countError !== null)
        throw new Error(countError);
    const fetch = await (0, pricing_1.getModelPrices)(deps(), net(), cfg, { listConfigured });
    let answers;
    const modelRefs = (0, compare_1.parseModelRefs)(params.models);
    if (modelRefs.length > 0) {
        const configured = await listConfiguredRefs();
        const validated = (0, compare_1.validateCompareModels)(modelRefs, configured);
        if (validated.unknown.length > 0 || validated.ambiguous.length > 0) {
            throw new Error(`Some models could not be resolved: ${[...validated.unknown, ...validated.ambiguous.map((a) => a.ref)].join(", ")}. Use list_configured_models to see the configured models.`);
        }
        const normalized = (0, compare_1.normalizeSuppliedAnswers)(params.answers, validated.valid);
        if (normalized.errors.length > 0)
            throw new Error(`Supplied answers have problems: ${normalized.errors.join(" ")}`);
        answers = normalized.answers;
    }
    else {
        answers = params.answers.map((entry) => {
            if (entry === null || typeof entry !== "object" || Array.isArray(entry))
                throw new Error("Each answer must be an object with model and text.");
            const record = entry;
            if (typeof record.model !== "string" || typeof record.text !== "string" || record.text.trim() === "")
                throw new Error("Each answer needs a non-empty model and text.");
            return {
                label: record.model.trim(),
                provider: record.model.trim().includes("/") ? record.model.trim().split("/")[0] : "",
                modelId: record.model.trim().includes("/") ? record.model.trim().split("/").slice(1).join("/") : record.model.trim(),
                functionType: null,
                text: record.text,
                source: "supplied",
                latencyMs: null,
                error: null,
            };
        });
    }
    if (answers.length < 2)
        throw new Error("Need at least 2 usable answers to synthesize.");
    const useLeader = typeof params.leader_synthesis === "boolean" ? params.leader_synthesis : cfg.leaderSynthesis;
    const synthesis = await (0, compare_1.synthesizeCompare)(Tools.Chat, prompt, answers, fetch.rows, cfg, useLeader);
    const sideBySide = (0, compare_1.formatSideBySide)(answers, synthesis.merged);
    return {
        success: true,
        results: `Leader synthesis for: ${prompt}\n\n${sideBySide}\n\n--- Leader synthesis (${synthesis.leaderModelUsed ? "configured chat model" : "deterministic merge"}) ---\n${synthesis.synthesis}\n\n${compare_1.COMPARE_LIMITS}`,
        prompt,
        answers,
        merged: synthesis.merged,
        synthesis: synthesis.synthesis,
        leader_model_used: synthesis.leaderModelUsed,
        leader_note: synthesis.leaderNote,
        ...priceMeta(fetch),
        limits: compare_1.COMPARE_LIMITS,
    };
}
async function getSettings() {
    const cfg = await config();
    return { success: true, results: JSON.stringify(cfg, null, 2), ...cfg };
}
async function updateSettings(params) {
    const d = deps();
    const cfg = await config();
    const overrides = {};
    if (params.price_source !== undefined)
        overrides.priceSource = params.price_source;
    if (params.default_sort !== undefined)
        overrides.defaultSort = params.default_sort;
    if (params.sort_descending !== undefined)
        overrides.sortDescending = params.sort_descending;
    if (params.default_input_tokens !== undefined)
        overrides.defaultInputTokens = params.default_input_tokens;
    if (params.default_output_tokens !== undefined)
        overrides.defaultOutputTokens = params.default_output_tokens;
    if (params.default_cached_input_tokens !== undefined)
        overrides.defaultCachedInputTokens = params.default_cached_input_tokens;
    if (params.tasks_per_month !== undefined)
        overrides.tasksPerMonth = params.tasks_per_month;
    if (params.cache_ttl_hours !== undefined)
        overrides.cacheTtlHours = params.cache_ttl_hours;
    if (params.default_limit !== undefined)
        overrides.defaultLimit = params.default_limit;
    if (params.compare_models !== undefined)
        overrides.compareModels = params.compare_models;
    if (params.leader_synthesis !== undefined)
        overrides.leaderSynthesis = params.leader_synthesis;
    if (params.use_function_bindings !== undefined)
        overrides.useFunctionBindings = params.use_function_bindings;
    if (params.include_costs_in_compare !== undefined)
        overrides.includeCostsInCompare = params.include_costs_in_compare;
    if (params.synthesis_max_chars !== undefined)
        overrides.synthesisMaxChars = params.synthesis_max_chars;
    if (params.include_free_models !== undefined)
        overrides.includeFreeModels = params.include_free_models;
    const next = (0, config_1.normalizeModelCompareConfig)({ ...cfg, ...overrides });
    await (0, config_1.saveModelCompareConfig)(d, next);
    return { success: true, results: "Model Compare settings saved.", ...next };
}
exports.list_model_prices = (params) => wrap(listPricesTool, params);
exports.refresh_model_prices = (params) => wrap(refreshPricesTool, params);
exports.estimate_task_cost = (params) => wrap(estimateTaskCostTool, params);
exports.list_configured_models = () => wrap(listConfiguredModelsTool, undefined);
exports.compare_models = (params) => wrap(compareModelsTool, params);
exports.synthesize_compare = (params) => wrap(synthesizeCompareTool, params);
exports.get_model_compare_settings = () => wrap(getSettings, undefined);
exports.update_model_compare_settings = (params) => wrap(updateSettings, params);
