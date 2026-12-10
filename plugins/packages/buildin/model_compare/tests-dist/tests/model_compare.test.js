"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const config_js_1 = require("../src/config.js");
const compare_js_1 = require("../src/compare.js");
const pricing_js_1 = require("../src/pricing.js");
function row(partial) {
    const merged = {
        name: partial.id,
        inputPerMillion: 1,
        outputPerMillion: 4,
        cachedInputPerMillion: null,
        cacheWritePerMillion: null,
        contextTokens: null,
        maxOutputTokens: null,
        intelligenceScore: null,
        speedTokensPerSec: null,
        currency: "USD",
        source: "llm_prices",
        updatedAt: "2026-12-01",
        pricePerRequest: null,
        free: false,
        ...partial,
    };
    merged.free = merged.inputPerMillion === 0 && merged.outputPerMillion === 0;
    return merged;
}
(0, node_test_1.test)("pricing math: cost split, cached rate, blended 3:1, and zero-cost free model", () => {
    const gpt4o = pricing_js_1.FALLBACK_ROWS.find((r) => r.id === "gpt-4o");
    strict_1.default.ok(gpt4o);
    strict_1.default.equal(gpt4o.inputPerMillion, 2.5);
    strict_1.default.equal(gpt4o.outputPerMillion, 10);
    strict_1.default.equal(gpt4o.cachedInputPerMillion, 1.25);
    // 2000 in (1000 cached) + 800 out: 1000*2.5 + 1000*1.25 + 800*10, all per million.
    const cost = (0, pricing_js_1.estimateCost)(gpt4o, { inputTokens: 2000, outputTokens: 800, cachedInputTokens: 1000 });
    strict_1.default.ok(cost);
    strict_1.default.equal(cost.inputCost, 0.0025);
    strict_1.default.equal(cost.cachedCost, 0.00125);
    strict_1.default.equal(cost.outputCost, 0.008);
    strict_1.default.equal(cost.totalCost, 0.01175);
    // Blended (3*2.5 + 1*10) / 4 = 4.375.
    strict_1.default.equal((0, pricing_js_1.blendedPerMillion)(gpt4o), 4.375);
    strict_1.default.equal(cost.blendedPerMillion, 4.375);
    // Cached tokens beyond the input are clamped to the input count.
    const clamped = (0, pricing_js_1.estimateCost)(gpt4o, { inputTokens: 100, outputTokens: 0, cachedInputTokens: 500 });
    strict_1.default.ok(clamped);
    strict_1.default.equal(clamped.inputCost, 0);
    strict_1.default.equal(clamped.cachedCost, 100 * 1.25 / 1000000);
    // A free model costs nothing and has a zero blended price.
    const free = row({ id: "free-model", provider: "test", inputPerMillion: 0, outputPerMillion: 0 });
    strict_1.default.equal((0, pricing_js_1.estimateCost)(free, { inputTokens: 1000, outputTokens: 1000, cachedInputTokens: 0 })?.totalCost, 0);
    strict_1.default.equal((0, pricing_js_1.blendedPerMillion)(free), 0);
    strict_1.default.equal((0, pricing_js_1.scorePerDollar)(free), null);
    // No cached rate published: cached tokens fall back to the input rate.
    const nocache = row({ id: "nc", provider: "test", inputPerMillion: 2, outputPerMillion: 8 });
    strict_1.default.equal((0, pricing_js_1.estimateCost)(nocache, { inputTokens: 1000, outputTokens: 0, cachedInputTokens: 1000 })?.totalCost, 0.002);
    // Per-request billing has no per-token cost.
    const perRequest = row({ id: "pr", provider: "test", inputPerMillion: null, outputPerMillion: null, pricePerRequest: 0.05 });
    strict_1.default.equal((0, pricing_js_1.estimateCost)(perRequest, { inputTokens: 1000, outputTokens: 1000, cachedInputTokens: 0 }), null);
    strict_1.default.equal((0, pricing_js_1.blendedPerMillion)(perRequest), null);
});
(0, node_test_1.test)("score per dollar uses the blended price only when a score exists", () => {
    const scored = row({ id: "s", provider: "test", inputPerMillion: 1, outputPerMillion: 4, intelligenceScore: 50 });
    // Blended (3*1 + 4) / 4 = 1.75; 50 / 1.75 = 28.571...
    strict_1.default.ok(Math.abs(((0, pricing_js_1.scorePerDollar)(scored) ?? 0) - 28.571428571428573) < 1e-9);
    strict_1.default.equal((0, pricing_js_1.scorePerDollar)(row({ id: "u", provider: "test" })), null);
    strict_1.default.equal((0, pricing_js_1.scorePerDollar)(row({ id: "c", provider: "test", currency: "CNY", intelligenceScore: 50 })), null);
});
(0, node_test_1.test)("token estimate is chars/4 rounded up, labeled an estimate", () => {
    strict_1.default.equal((0, pricing_js_1.estimateTokens)(""), 0);
    strict_1.default.equal((0, pricing_js_1.estimateTokens)("abcd"), 1);
    strict_1.default.equal((0, pricing_js_1.estimateTokens)("abcde"), 2);
    strict_1.default.equal((0, pricing_js_1.estimateTokens)("x".repeat(100)), 25);
});
(0, node_test_1.test)("llm-prices parser reads the real current-v1 shape, including null cached prices", () => {
    const parsed = (0, pricing_js_1.parseLlmPrices)({
        updated_at: "2026-12-01",
        prices: [
            { id: "gpt-4o", vendor: "openai", name: "GPT-4o", input: 2.5, output: 10, input_cached: 1.25 },
            { id: "deepseek-chat", vendor: "deepseek", name: "DeepSeek Chat", input: 0.27, output: 1.1, input_cached: null },
            { id: "bad", vendor: "x", name: "Bad", input: -1, output: 2, input_cached: null },
            { id: "", vendor: "x", name: "No id", input: 1, output: 1, input_cached: null },
        ],
    });
    strict_1.default.equal(parsed.updatedAt, "2026-12-01");
    // The negative-input row survives with a null input price (output-only pricing is real); the id-less row is dropped.
    strict_1.default.equal(parsed.rows.length, 3);
    strict_1.default.equal(parsed.rows[0].source, "llm_prices");
    strict_1.default.equal(parsed.rows[1].cachedInputPerMillion, null);
    strict_1.default.equal(parsed.rows[2].id, "bad");
    strict_1.default.equal(parsed.rows[2].inputPerMillion, null);
    strict_1.default.equal(parsed.rows[2].outputPerMillion, 2);
    strict_1.default.deepEqual((0, pricing_js_1.parseLlmPrices)({ nope: true }), { rows: [], updatedAt: null });
    strict_1.default.deepEqual((0, pricing_js_1.parseLlmPrices)(null), { rows: [], updatedAt: null });
});
(0, node_test_1.test)("models.dev parser reads provider-keyed cost/limit shape and skips unknown shapes", () => {
    const parsed = (0, pricing_js_1.parseModelsDev)({
        anthropic: {
            id: "anthropic",
            name: "Anthropic",
            models: {
                "claude-sonnet-5": {
                    name: "Claude Sonnet 5",
                    cost: { input: 2, output: 10, cache_read: 0.2, cache_write: 2.5 },
                    limit: { context: 1000000, output: 64000 },
                },
                "no-cost": { name: "No cost at all" },
            },
        },
        broken: { models: "not-an-object" },
    });
    strict_1.default.equal(parsed.rows.length, 1);
    const sonnet = parsed.rows[0];
    strict_1.default.equal(sonnet.provider, "anthropic");
    strict_1.default.equal(sonnet.inputPerMillion, 2);
    strict_1.default.equal(sonnet.outputPerMillion, 10);
    strict_1.default.equal(sonnet.cachedInputPerMillion, 0.2);
    strict_1.default.equal(sonnet.cacheWritePerMillion, 2.5);
    strict_1.default.equal(sonnet.contextTokens, 1000000);
    strict_1.default.equal(sonnet.maxOutputTokens, 64000);
    strict_1.default.equal(sonnet.source, "models_dev");
    strict_1.default.deepEqual((0, pricing_js_1.parseModelsDev)([]), { rows: [], updatedAt: null });
});
(0, node_test_1.test)("openrouter parser converts per-token pricing to per-million", () => {
    const parsed = (0, pricing_js_1.parseOpenRouter)({
        data: [
            { id: "openai/gpt-5", name: "GPT-5", context_length: 272000, pricing: { prompt: "0.00000125", completion: "0.00001", input_cache_read: "0.000000125" } },
            { id: "free-model", name: "Free", context_length: 1000, pricing: { prompt: "0", completion: "0" } },
            { id: "", name: "No id", pricing: { prompt: "0.001", completion: "0.001" } },
        ],
    });
    strict_1.default.equal(parsed.rows.length, 2);
    const gpt5 = parsed.rows[0];
    strict_1.default.equal(gpt5.provider, "openai");
    strict_1.default.equal(gpt5.inputPerMillion, 1.25);
    strict_1.default.equal(gpt5.outputPerMillion, 10);
    strict_1.default.equal(gpt5.cachedInputPerMillion, 0.125);
    strict_1.default.equal(gpt5.contextTokens, 272000);
    strict_1.default.equal(parsed.rows[1].free, true);
});
(0, node_test_1.test)("configured parser keeps currency, handles COUNT billing, and drops unpriced rows", () => {
    const caps = { directImage: false, directAudio: false, directVideo: false, toolCall: true };
    const rows = (0, pricing_js_1.parseConfigured)([
        { providerId: "openai", providerName: "OpenAI", modelId: "gpt-5", capabilities: caps, pricing: { billingMode: "TOKEN", inputPricePerMillion: 1.25, cachedInputPricePerMillion: 0.125, cacheWritePricePerMillion: null, outputPricePerMillion: 10, pricePerRequest: 0, currency: "USD" } },
        { providerId: "deepseek", providerName: "DeepSeek", modelId: "chat", capabilities: caps, pricing: { billingMode: "TOKEN", inputPricePerMillion: 0.27, cachedInputPricePerMillion: null, cacheWritePricePerMillion: null, outputPricePerMillion: 1.1, pricePerRequest: 0, currency: "CNY" } },
        { providerId: "local", providerName: "Local", modelId: "per-call", capabilities: caps, pricing: { billingMode: "COUNT", inputPricePerMillion: 0, cachedInputPricePerMillion: null, cacheWritePricePerMillion: null, outputPricePerMillion: 0, pricePerRequest: 0.02, currency: "USD" } },
        { providerId: "local", providerName: "Local", modelId: "no-price", capabilities: caps, pricing: null },
    ]);
    strict_1.default.equal(rows.length, 3);
    strict_1.default.equal(rows[0].currency, "USD");
    strict_1.default.equal(rows[1].currency, "CNY");
    strict_1.default.equal((0, pricing_js_1.blendedPerMillion)(rows[1]), null);
    strict_1.default.equal(rows[2].inputPerMillion, null);
    strict_1.default.equal(rows[2].pricePerRequest, 0.02);
});
(0, node_test_1.test)("fallback table is the 2026-12-01 llm-prices snapshot: known rows, no invented scores or context", () => {
    strict_1.default.equal(pricing_js_1.FALLBACK_UPDATED_AT, "2026-12-01");
    strict_1.default.ok(pricing_js_1.FALLBACK_ROWS.length >= 20);
    for (const fallbackRow of pricing_js_1.FALLBACK_ROWS) {
        strict_1.default.equal(fallbackRow.source, "fallback");
        strict_1.default.equal(fallbackRow.updatedAt, "2026-12-01");
        strict_1.default.equal(fallbackRow.intelligenceScore, null);
        strict_1.default.equal(fallbackRow.speedTokensPerSec, null);
        strict_1.default.equal(fallbackRow.contextTokens, null);
        strict_1.default.ok((fallbackRow.inputPerMillion ?? -1) >= 0 && (fallbackRow.outputPerMillion ?? -1) >= 0);
    }
    const sonnet = pricing_js_1.FALLBACK_ROWS.find((r) => r.id === "claude-sonnet-5.5");
    strict_1.default.ok(sonnet && sonnet.inputPerMillion === 2 && sonnet.outputPerMillion === 10 && sonnet.cachedInputPerMillion === 0.2);
    const mini = pricing_js_1.FALLBACK_ROWS.find((r) => r.id === "gpt-4o-mini");
    strict_1.default.ok(mini && mini.inputPerMillion === 0.15 && mini.outputPerMillion === 0.6);
    const flash = pricing_js_1.FALLBACK_ROWS.find((r) => r.id === "gemini-2.5-flash");
    strict_1.default.ok(flash && flash.inputPerMillion === 0.3 && flash.outputPerMillion === 2.5 && flash.cachedInputPerMillion === 0.03);
});
(0, node_test_1.test)("sorting: price by blended with nulls last, intelligence/speed fall back to price, context best-first", () => {
    const rows = [
        row({ id: "expensive", provider: "a", inputPerMillion: 10, outputPerMillion: 40 }),
        row({ id: "cheap", provider: "a", inputPerMillion: 0.1, outputPerMillion: 0.4 }),
        row({ id: "mid", provider: "a", inputPerMillion: 1, outputPerMillion: 4, contextTokens: 200000 }),
        row({ id: "nocontext", provider: "a", inputPerMillion: 0.5, outputPerMillion: 2 }),
        row({ id: "count", provider: "a", inputPerMillion: null, outputPerMillion: null, pricePerRequest: 0.01 }),
        row({ id: "scored", provider: "a", inputPerMillion: 5, outputPerMillion: 20, intelligenceScore: 60, speedTokensPerSec: 120 }),
        row({ id: "fast", provider: "a", inputPerMillion: 2, outputPerMillion: 8, speedTokensPerSec: 200 }),
    ];
    strict_1.default.deepEqual((0, pricing_js_1.sortModels)(rows, "price").map((r) => r.id), ["cheap", "nocontext", "mid", "fast", "scored", "expensive", "count"]);
    strict_1.default.deepEqual((0, pricing_js_1.sortModels)(rows, "price", true).map((r) => r.id), ["expensive", "scored", "fast", "mid", "nocontext", "cheap", "count"]);
    // Intelligence: scored first (only row with a score), then the rest by price.
    strict_1.default.equal((0, pricing_js_1.sortModels)(rows, "intelligence")[0].id, "scored");
    // Speed: fast (200) before scored (120), then the rest by price.
    strict_1.default.deepEqual((0, pricing_js_1.sortModels)(rows, "speed").slice(0, 2).map((r) => r.id), ["fast", "scored"]);
    // Context: mid (200k) first, the rest by price.
    strict_1.default.equal((0, pricing_js_1.sortModels)(rows, "context")[0].id, "mid");
    strict_1.default.deepEqual((0, pricing_js_1.sortModels)(rows, "name").map((r) => r.id), ["cheap", "count", "expensive", "fast", "mid", "nocontext", "scored"]);
});
(0, node_test_1.test)("filtering: provider, query, price caps, min context, free-only", () => {
    const rows = [
        row({ id: "gpt-5", provider: "openai", name: "GPT-5", inputPerMillion: 1.25, outputPerMillion: 10, contextTokens: 272000 }),
        row({ id: "gpt-5-mini", provider: "openai", name: "GPT-5 Mini", inputPerMillion: 0.25, outputPerMillion: 2, contextTokens: 272000 }),
        row({ id: "free-thing", provider: "x", inputPerMillion: 0, outputPerMillion: 0 }),
    ];
    strict_1.default.equal((0, pricing_js_1.filterModels)(rows, { provider: "openai" }).length, 2);
    strict_1.default.equal((0, pricing_js_1.filterModels)(rows, { query: "mini" }).length, 1);
    strict_1.default.equal((0, pricing_js_1.filterModels)(rows, { maxInputPrice: 0.5 }).length, 2);
    strict_1.default.equal((0, pricing_js_1.filterModels)(rows, { maxOutputPrice: 5 }).length, 2);
    strict_1.default.equal((0, pricing_js_1.filterModels)(rows, { minContext: 300000 }).length, 0);
    strict_1.default.deepEqual((0, pricing_js_1.filterModels)(rows, { freeOnly: true }).map((r) => r.id), ["free-thing"]);
    strict_1.default.equal((0, pricing_js_1.filterModels)(rows, { includeFree: false }).length, 2);
});
(0, node_test_1.test)("findPriceRow matches provider/id, bare id, and exact name", () => {
    strict_1.default.equal((0, pricing_js_1.findPriceRow)(pricing_js_1.FALLBACK_ROWS, "openai/gpt-4o")?.id, "gpt-4o");
    strict_1.default.equal((0, pricing_js_1.findPriceRow)(pricing_js_1.FALLBACK_ROWS, "GPT-4o")?.id, "gpt-4o");
    strict_1.default.equal((0, pricing_js_1.findPriceRow)(pricing_js_1.FALLBACK_ROWS, "GPT-4o Mini")?.id, "gpt-4o-mini");
    strict_1.default.equal((0, pricing_js_1.findPriceRow)(pricing_js_1.FALLBACK_ROWS, "no/such-model"), null);
});
(0, node_test_1.test)("config defaults and normalization clamp every exposed option", () => {
    const defaults = (0, config_js_1.defaultModelCompareConfig)();
    strict_1.default.equal(defaults.priceSource, "auto");
    strict_1.default.equal(defaults.defaultSort, "price");
    strict_1.default.equal(defaults.defaultInputTokens, 2000);
    strict_1.default.equal(defaults.defaultOutputTokens, 800);
    strict_1.default.equal(defaults.cacheTtlHours, 24);
    strict_1.default.equal(defaults.leaderSynthesis, true);
    const normalized = (0, config_js_1.normalizeModelCompareConfig)({
        priceSource: "bogus",
        defaultSort: "bogus",
        defaultInputTokens: 0,
        defaultOutputTokens: 99999999,
        cacheTtlHours: -5,
        defaultLimit: 999,
        synthesisMaxChars: 10,
        leaderSynthesis: false,
        compareModels: "  openai/gpt-5 , ",
    });
    strict_1.default.equal(normalized.priceSource, "auto");
    strict_1.default.equal(normalized.defaultSort, "price");
    strict_1.default.equal(normalized.defaultInputTokens, 1);
    strict_1.default.equal(normalized.defaultOutputTokens, 1000000);
    strict_1.default.equal(normalized.cacheTtlHours, 0);
    strict_1.default.equal(normalized.defaultLimit, 500);
    strict_1.default.equal(normalized.synthesisMaxChars, 500);
    strict_1.default.equal(normalized.leaderSynthesis, false);
    strict_1.default.equal(normalized.compareModels, "openai/gpt-5 ,");
    strict_1.default.deepEqual((0, config_js_1.normalizeModelCompareConfig)(null), defaults);
});
(0, node_test_1.test)("compare validation: qualified and bare ids, dedupe, unknown, ambiguous", () => {
    const configured = [
        { providerId: "anthropic", providerName: "Anthropic", modelId: "claude-sonnet-5" },
        { providerId: "openai", providerName: "OpenAI", modelId: "gpt-5" },
        { providerId: "openai", providerName: "OpenAI", modelId: "shared" },
        { providerId: "xai", providerName: "xAI", modelId: "shared" },
    ];
    strict_1.default.deepEqual((0, compare_js_1.parseModelRefs)([" anthropic/claude-sonnet-5 ", "gpt-5"]), ["anthropic/claude-sonnet-5", "gpt-5"]);
    strict_1.default.deepEqual((0, compare_js_1.parseModelRefs)("openai/gpt-5, gpt-5"), ["openai/gpt-5", "gpt-5"]);
    const validated = (0, compare_js_1.validateCompareModels)(["anthropic/claude-sonnet-5", "gpt-5", "gpt-5", "nope", "shared"], configured);
    strict_1.default.equal(validated.valid.length, 2);
    strict_1.default.deepEqual(validated.unknown, ["nope"]);
    strict_1.default.equal(validated.ambiguous.length, 1);
    strict_1.default.equal(validated.ambiguous[0].ref, "shared");
    strict_1.default.deepEqual(validated.ambiguous[0].candidates, ["openai/shared", "xai/shared"]);
    strict_1.default.equal((0, compare_js_1.checkCompareCount)(1), "Compare needs at least 2 models, got 1.");
    strict_1.default.equal((0, compare_js_1.checkCompareCount)(6), "Compare supports at most 5 models, got 6. Drop 1.");
    strict_1.default.equal((0, compare_js_1.checkCompareCount)(3), null);
});
function answer(label, text) {
    return { label, provider: label.split("/")[0], modelId: label.split("/")[1] ?? label, functionType: null, text, source: "supplied", latencyMs: null, error: null };
}
(0, node_test_1.test)("compare merge: consensus lines, unique points, agreement, identical answers, per-answer cost", () => {
    const prompt = "What is 2+2?";
    const answers = [
        answer("anthropic/claude-sonnet-5", "The answer is 4.\nIt follows from addition.\nOnly Claude notes the proof."),
        answer("openai/gpt-5", "The answer is 4.\nIt follows from addition.\nOnly GPT notes the history."),
    ];
    const merged = (0, compare_js_1.mergeCompareResults)(prompt, answers, pricing_js_1.FALLBACK_ROWS);
    strict_1.default.deepEqual(merged.consensusLines, ["The answer is 4.", "It follows from addition."]);
    strict_1.default.equal(merged.uniquePoints[0].points[0], "Only Claude notes the proof.");
    strict_1.default.equal(merged.uniquePoints[1].points[0], "Only GPT notes the history.");
    strict_1.default.ok(merged.meanAgreement !== null && merged.meanAgreement > 0 && merged.meanAgreement < 1);
    strict_1.default.equal(merged.hasIdenticalAnswers, false);
    strict_1.default.equal(merged.perAnswer.length, 2);
    strict_1.default.ok((merged.perAnswer[0].estimatedCost ?? -1) > 0);
    strict_1.default.equal(merged.perAnswer[0].currency, "USD");
    const identical = (0, compare_js_1.mergeCompareResults)(prompt, [answer("a/x", "Same text here."), answer("b/y", "Same text here.")], pricing_js_1.FALLBACK_ROWS);
    strict_1.default.equal(identical.hasIdenticalAnswers, true);
    strict_1.default.equal(identical.meanAgreement, 1);
    const failed = (0, compare_js_1.mergeCompareResults)(prompt, [
        { ...answer("a/x", ""), text: "", error: "timed out" },
        answer("b/y", "Only one answer."),
    ], pricing_js_1.FALLBACK_ROWS);
    strict_1.default.equal(failed.consensusLines.length, 0);
    strict_1.default.equal(failed.meanAgreement, null);
    strict_1.default.equal(failed.perAnswer[0].error, "timed out");
});
(0, node_test_1.test)("compare plan prices each model and the leader prompt attributes every claim", () => {
    const plan = (0, compare_js_1.buildComparePlan)([{ provider: "openai", modelId: "gpt-4o", key: "openai/gpt-4o" }, { provider: "anthropic", modelId: "claude-sonnet-5", key: "anthropic/claude-sonnet-5" }], pricing_js_1.FALLBACK_ROWS, { inputTokens: 2000, outputTokens: 800, cachedInputTokens: 0 });
    strict_1.default.equal(plan.length, 2);
    strict_1.default.ok((plan[0].costEstimate?.totalCost ?? 0) > 0);
    strict_1.default.equal(plan[0].blendedPerMillion, 4.375);
    strict_1.default.ok((plan[1].costEstimate?.totalCost ?? 0) < (plan[0].costEstimate?.totalCost ?? 0));
    const unknownPlan = (0, compare_js_1.buildComparePlan)([{ provider: "nope", modelId: "nothing", key: "nope/nothing" }], pricing_js_1.FALLBACK_ROWS, { inputTokens: 100, outputTokens: 100, cachedInputTokens: 0 });
    strict_1.default.equal(unknownPlan[0].priceRow, null);
    strict_1.default.equal(unknownPlan[0].costEstimate, null);
});
(0, node_test_1.test)("supplied answers must match the compared models, one each", () => {
    const validated = (0, compare_js_1.validateCompareModels)(["openai/gpt-5", "anthropic/claude-sonnet-5"], [
        { providerId: "openai", providerName: "OpenAI", modelId: "gpt-5" },
        { providerId: "anthropic", providerName: "Anthropic", modelId: "claude-sonnet-5" },
    ]).valid;
    const good = (0, compare_js_1.normalizeSuppliedAnswers)([{ model: "gpt-5", text: "Answer one." }, { model: "anthropic/claude-sonnet-5", text: "Answer two." }], validated);
    strict_1.default.equal(good.errors.length, 0);
    strict_1.default.equal(good.answers.length, 2);
    strict_1.default.equal(good.answers[0].label, "openai/gpt-5");
    const bad = (0, compare_js_1.normalizeSuppliedAnswers)([
        { model: "gpt-5", text: "Answer one." },
        { model: "gpt-5", text: "Duplicate." },
        { model: "someone/else", text: "Stranger." },
        { model: "anthropic/claude-sonnet-5", text: "   " },
    ], validated);
    strict_1.default.equal(bad.answers.length, 1);
    strict_1.default.equal(bad.errors.length, 3);
});
(0, node_test_1.test)("leader prompt and deterministic synthesis never add facts beyond the answers", () => {
    const prompt = "Explain photosynthesis.";
    const answers = [
        answer("a/x", "Plants convert sunlight into energy.\nChlorophyll captures light."),
        answer("b/y", "Plants convert sunlight into energy.\nLeaves do the work."),
    ];
    const merged = (0, compare_js_1.mergeCompareResults)(prompt, answers, pricing_js_1.FALLBACK_ROWS);
    const leader = (0, compare_js_1.buildLeaderPrompt)(prompt, answers, merged, 8000);
    strict_1.default.match(leader.system, /only facts that appear in at least one answer/);
    strict_1.default.match(leader.system, /Attribute each claim/);
    strict_1.default.match(leader.user, /Original prompt/);
    strict_1.default.match(leader.user, /Answer from a\/x/);
    strict_1.default.match(leader.user, /Answer from b\/y/);
    const synthesis = (0, compare_js_1.buildDeterministicSynthesis)(prompt, answers, merged);
    strict_1.default.match(synthesis, /Plants convert sunlight into energy/);
    strict_1.default.match(synthesis, /Only a\/x makes these points/);
    strict_1.default.match(synthesis, /Chlorophyll captures light/);
    strict_1.default.equal((0, compare_js_1.buildDeterministicSynthesis)(prompt, [], merged), "No model produced an answer, so there is nothing to synthesize.");
});
