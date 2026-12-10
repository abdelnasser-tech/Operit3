import { test } from "node:test";
import assert from "node:assert/strict";

import { defaultModelCompareConfig, normalizeModelCompareConfig } from "../src/config.js";
import {
  buildComparePlan,
  buildDeterministicSynthesis,
  buildLeaderPrompt,
  checkCompareCount,
  mergeCompareResults,
  normalizeSuppliedAnswers,
  parseModelRefs,
  validateCompareModels,
  type CompareAnswer,
} from "../src/compare.js";
import {
  blendedPerMillion,
  estimateCost,
  estimateTokens,
  FALLBACK_ROWS,
  FALLBACK_UPDATED_AT,
  filterModels,
  findPriceRow,
  parseConfigured,
  parseLlmPrices,
  parseModelsDev,
  parseOpenRouter,
  scorePerDollar,
  sortModels,
  type ModelPriceRow,
} from "../src/pricing.js";

function row(partial: Partial<ModelPriceRow> & { id: string; provider: string }): ModelPriceRow {
  const merged: ModelPriceRow = {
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

test("pricing math: cost split, cached rate, blended 3:1, and zero-cost free model", () => {
  const gpt4o = FALLBACK_ROWS.find((r) => r.id === "gpt-4o");
  assert.ok(gpt4o);
  assert.equal(gpt4o.inputPerMillion, 2.5);
  assert.equal(gpt4o.outputPerMillion, 10);
  assert.equal(gpt4o.cachedInputPerMillion, 1.25);
  // 2000 in (1000 cached) + 800 out: 1000*2.5 + 1000*1.25 + 800*10, all per million.
  const cost = estimateCost(gpt4o, { inputTokens: 2000, outputTokens: 800, cachedInputTokens: 1000 });
  assert.ok(cost);
  assert.equal(cost.inputCost, 0.0025);
  assert.equal(cost.cachedCost, 0.00125);
  assert.equal(cost.outputCost, 0.008);
  assert.equal(cost.totalCost, 0.01175);
  // Blended (3*2.5 + 1*10) / 4 = 4.375.
  assert.equal(blendedPerMillion(gpt4o), 4.375);
  assert.equal(cost.blendedPerMillion, 4.375);
  // Cached tokens beyond the input are clamped to the input count.
  const clamped = estimateCost(gpt4o, { inputTokens: 100, outputTokens: 0, cachedInputTokens: 500 });
  assert.ok(clamped);
  assert.equal(clamped.inputCost, 0);
  assert.equal(clamped.cachedCost, 100 * 1.25 / 1000000);
  // A free model costs nothing and has a zero blended price.
  const free = row({ id: "free-model", provider: "test", inputPerMillion: 0, outputPerMillion: 0 });
  assert.equal(estimateCost(free, { inputTokens: 1000, outputTokens: 1000, cachedInputTokens: 0 })?.totalCost, 0);
  assert.equal(blendedPerMillion(free), 0);
  assert.equal(scorePerDollar(free), null);
  // No cached rate published: cached tokens fall back to the input rate.
  const nocache = row({ id: "nc", provider: "test", inputPerMillion: 2, outputPerMillion: 8 });
  assert.equal(estimateCost(nocache, { inputTokens: 1000, outputTokens: 0, cachedInputTokens: 1000 })?.totalCost, 0.002);
  // Per-request billing has no per-token cost.
  const perRequest = row({ id: "pr", provider: "test", inputPerMillion: null, outputPerMillion: null, pricePerRequest: 0.05 });
  assert.equal(estimateCost(perRequest, { inputTokens: 1000, outputTokens: 1000, cachedInputTokens: 0 }), null);
  assert.equal(blendedPerMillion(perRequest), null);
});

test("score per dollar uses the blended price only when a score exists", () => {
  const scored = row({ id: "s", provider: "test", inputPerMillion: 1, outputPerMillion: 4, intelligenceScore: 50 });
  // Blended (3*1 + 4) / 4 = 1.75; 50 / 1.75 = 28.571...
  assert.ok(Math.abs((scorePerDollar(scored) ?? 0) - 28.571428571428573) < 1e-9);
  assert.equal(scorePerDollar(row({ id: "u", provider: "test" })), null);
  assert.equal(scorePerDollar(row({ id: "c", provider: "test", currency: "CNY", intelligenceScore: 50 })), null);
});

test("token estimate is chars/4 rounded up, labeled an estimate", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("abcde"), 2);
  assert.equal(estimateTokens("x".repeat(100)), 25);
});

test("llm-prices parser reads the real current-v1 shape, including null cached prices", () => {
  const parsed = parseLlmPrices({
    updated_at: "2026-12-01",
    prices: [
      { id: "gpt-4o", vendor: "openai", name: "GPT-4o", input: 2.5, output: 10, input_cached: 1.25 },
      { id: "deepseek-chat", vendor: "deepseek", name: "DeepSeek Chat", input: 0.27, output: 1.1, input_cached: null },
      { id: "bad", vendor: "x", name: "Bad", input: -1, output: 2, input_cached: null },
      { id: "", vendor: "x", name: "No id", input: 1, output: 1, input_cached: null },
    ],
  });
  assert.equal(parsed.updatedAt, "2026-12-01");
  // The negative-input row survives with a null input price (output-only pricing is real); the id-less row is dropped.
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.rows[0].source, "llm_prices");
  assert.equal(parsed.rows[1].cachedInputPerMillion, null);
  assert.equal(parsed.rows[2].id, "bad");
  assert.equal(parsed.rows[2].inputPerMillion, null);
  assert.equal(parsed.rows[2].outputPerMillion, 2);
  assert.deepEqual(parseLlmPrices({ nope: true }), { rows: [], updatedAt: null });
  assert.deepEqual(parseLlmPrices(null), { rows: [], updatedAt: null });
});

test("models.dev parser reads provider-keyed cost/limit shape and skips unknown shapes", () => {
  const parsed = parseModelsDev({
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
  assert.equal(parsed.rows.length, 1);
  const sonnet = parsed.rows[0];
  assert.equal(sonnet.provider, "anthropic");
  assert.equal(sonnet.inputPerMillion, 2);
  assert.equal(sonnet.outputPerMillion, 10);
  assert.equal(sonnet.cachedInputPerMillion, 0.2);
  assert.equal(sonnet.cacheWritePerMillion, 2.5);
  assert.equal(sonnet.contextTokens, 1000000);
  assert.equal(sonnet.maxOutputTokens, 64000);
  assert.equal(sonnet.source, "models_dev");
  assert.deepEqual(parseModelsDev([]), { rows: [], updatedAt: null });
});

test("openrouter parser converts per-token pricing to per-million", () => {
  const parsed = parseOpenRouter({
    data: [
      { id: "openai/gpt-5", name: "GPT-5", context_length: 272000, pricing: { prompt: "0.00000125", completion: "0.00001", input_cache_read: "0.000000125" } },
      { id: "free-model", name: "Free", context_length: 1000, pricing: { prompt: "0", completion: "0" } },
      { id: "", name: "No id", pricing: { prompt: "0.001", completion: "0.001" } },
    ],
  });
  assert.equal(parsed.rows.length, 2);
  const gpt5 = parsed.rows[0];
  assert.equal(gpt5.provider, "openai");
  assert.equal(gpt5.inputPerMillion, 1.25);
  assert.equal(gpt5.outputPerMillion, 10);
  assert.equal(gpt5.cachedInputPerMillion, 0.125);
  assert.equal(gpt5.contextTokens, 272000);
  assert.equal(parsed.rows[1].free, true);
});

test("configured parser keeps currency, handles COUNT billing, and drops unpriced rows", () => {
  const caps = { directImage: false, directAudio: false, directVideo: false, toolCall: true };
  const rows = parseConfigured([
    { providerId: "openai", providerName: "OpenAI", modelId: "gpt-5", capabilities: caps, pricing: { billingMode: "TOKEN", inputPricePerMillion: 1.25, cachedInputPricePerMillion: 0.125, cacheWritePricePerMillion: null, outputPricePerMillion: 10, pricePerRequest: 0, currency: "USD" } },
    { providerId: "deepseek", providerName: "DeepSeek", modelId: "chat", capabilities: caps, pricing: { billingMode: "TOKEN", inputPricePerMillion: 0.27, cachedInputPricePerMillion: null, cacheWritePricePerMillion: null, outputPricePerMillion: 1.1, pricePerRequest: 0, currency: "CNY" } },
    { providerId: "local", providerName: "Local", modelId: "per-call", capabilities: caps, pricing: { billingMode: "COUNT", inputPricePerMillion: 0, cachedInputPricePerMillion: null, cacheWritePricePerMillion: null, outputPricePerMillion: 0, pricePerRequest: 0.02, currency: "USD" } },
    { providerId: "local", providerName: "Local", modelId: "no-price", capabilities: caps, pricing: null },
  ]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].currency, "USD");
  assert.equal(rows[1].currency, "CNY");
  assert.equal(blendedPerMillion(rows[1]), null);
  assert.equal(rows[2].inputPerMillion, null);
  assert.equal(rows[2].pricePerRequest, 0.02);
});

test("fallback table is the 2026-12-01 llm-prices snapshot: known rows, no invented scores or context", () => {
  assert.equal(FALLBACK_UPDATED_AT, "2026-12-01");
  assert.ok(FALLBACK_ROWS.length >= 20);
  for (const fallbackRow of FALLBACK_ROWS) {
    assert.equal(fallbackRow.source, "fallback");
    assert.equal(fallbackRow.updatedAt, "2026-12-01");
    assert.equal(fallbackRow.intelligenceScore, null);
    assert.equal(fallbackRow.speedTokensPerSec, null);
    assert.equal(fallbackRow.contextTokens, null);
    assert.ok((fallbackRow.inputPerMillion ?? -1) >= 0 && (fallbackRow.outputPerMillion ?? -1) >= 0);
  }
  const sonnet = FALLBACK_ROWS.find((r) => r.id === "claude-sonnet-5.5");
  assert.ok(sonnet && sonnet.inputPerMillion === 2 && sonnet.outputPerMillion === 10 && sonnet.cachedInputPerMillion === 0.2);
  const mini = FALLBACK_ROWS.find((r) => r.id === "gpt-4o-mini");
  assert.ok(mini && mini.inputPerMillion === 0.15 && mini.outputPerMillion === 0.6);
  const flash = FALLBACK_ROWS.find((r) => r.id === "gemini-2.5-flash");
  assert.ok(flash && flash.inputPerMillion === 0.3 && flash.outputPerMillion === 2.5 && flash.cachedInputPerMillion === 0.03);
});

test("sorting: price by blended with nulls last, intelligence/speed fall back to price, context best-first", () => {
  const rows = [
    row({ id: "expensive", provider: "a", inputPerMillion: 10, outputPerMillion: 40 }),
    row({ id: "cheap", provider: "a", inputPerMillion: 0.1, outputPerMillion: 0.4 }),
    row({ id: "mid", provider: "a", inputPerMillion: 1, outputPerMillion: 4, contextTokens: 200000 }),
    row({ id: "nocontext", provider: "a", inputPerMillion: 0.5, outputPerMillion: 2 }),
    row({ id: "count", provider: "a", inputPerMillion: null, outputPerMillion: null, pricePerRequest: 0.01 }),
    row({ id: "scored", provider: "a", inputPerMillion: 5, outputPerMillion: 20, intelligenceScore: 60, speedTokensPerSec: 120 }),
    row({ id: "fast", provider: "a", inputPerMillion: 2, outputPerMillion: 8, speedTokensPerSec: 200 }),
  ];
  assert.deepEqual(sortModels(rows, "price").map((r) => r.id), ["cheap", "nocontext", "mid", "fast", "scored", "expensive", "count"]);
  assert.deepEqual(sortModels(rows, "price", true).map((r) => r.id), ["expensive", "scored", "fast", "mid", "nocontext", "cheap", "count"]);
  // Intelligence: scored first (only row with a score), then the rest by price.
  assert.equal(sortModels(rows, "intelligence")[0].id, "scored");
  // Speed: fast (200) before scored (120), then the rest by price.
  assert.deepEqual(sortModels(rows, "speed").slice(0, 2).map((r) => r.id), ["fast", "scored"]);
  // Context: mid (200k) first, the rest by price.
  assert.equal(sortModels(rows, "context")[0].id, "mid");
  assert.deepEqual(sortModels(rows, "name").map((r) => r.id), ["cheap", "count", "expensive", "fast", "mid", "nocontext", "scored"]);
});

test("filtering: provider, query, price caps, min context, free-only", () => {
  const rows = [
    row({ id: "gpt-5", provider: "openai", name: "GPT-5", inputPerMillion: 1.25, outputPerMillion: 10, contextTokens: 272000 }),
    row({ id: "gpt-5-mini", provider: "openai", name: "GPT-5 Mini", inputPerMillion: 0.25, outputPerMillion: 2, contextTokens: 272000 }),
    row({ id: "free-thing", provider: "x", inputPerMillion: 0, outputPerMillion: 0 }),
  ];
  assert.equal(filterModels(rows, { provider: "openai" }).length, 2);
  assert.equal(filterModels(rows, { query: "mini" }).length, 1);
  assert.equal(filterModels(rows, { maxInputPrice: 0.5 }).length, 2);
  assert.equal(filterModels(rows, { maxOutputPrice: 5 }).length, 2);
  assert.equal(filterModels(rows, { minContext: 300000 }).length, 0);
  assert.deepEqual(filterModels(rows, { freeOnly: true }).map((r) => r.id), ["free-thing"]);
  assert.equal(filterModels(rows, { includeFree: false }).length, 2);
});

test("findPriceRow matches provider/id, bare id, and exact name", () => {
  assert.equal(findPriceRow(FALLBACK_ROWS, "openai/gpt-4o")?.id, "gpt-4o");
  assert.equal(findPriceRow(FALLBACK_ROWS, "GPT-4o")?.id, "gpt-4o");
  assert.equal(findPriceRow(FALLBACK_ROWS, "GPT-4o Mini")?.id, "gpt-4o-mini");
  assert.equal(findPriceRow(FALLBACK_ROWS, "no/such-model"), null);
});

test("config defaults and normalization clamp every exposed option", () => {
  const defaults = defaultModelCompareConfig();
  assert.equal(defaults.priceSource, "auto");
  assert.equal(defaults.defaultSort, "price");
  assert.equal(defaults.defaultInputTokens, 2000);
  assert.equal(defaults.defaultOutputTokens, 800);
  assert.equal(defaults.cacheTtlHours, 24);
  assert.equal(defaults.leaderSynthesis, true);
  const normalized = normalizeModelCompareConfig({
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
  assert.equal(normalized.priceSource, "auto");
  assert.equal(normalized.defaultSort, "price");
  assert.equal(normalized.defaultInputTokens, 1);
  assert.equal(normalized.defaultOutputTokens, 1000000);
  assert.equal(normalized.cacheTtlHours, 0);
  assert.equal(normalized.defaultLimit, 500);
  assert.equal(normalized.synthesisMaxChars, 500);
  assert.equal(normalized.leaderSynthesis, false);
  assert.equal(normalized.compareModels, "openai/gpt-5 ,");
  assert.deepEqual(normalizeModelCompareConfig(null), defaults);
});

test("compare validation: qualified and bare ids, dedupe, unknown, ambiguous", () => {
  const configured = [
    { providerId: "anthropic", providerName: "Anthropic", modelId: "claude-sonnet-5" },
    { providerId: "openai", providerName: "OpenAI", modelId: "gpt-5" },
    { providerId: "openai", providerName: "OpenAI", modelId: "shared" },
    { providerId: "xai", providerName: "xAI", modelId: "shared" },
  ];
  assert.deepEqual(parseModelRefs([" anthropic/claude-sonnet-5 ", "gpt-5"]), ["anthropic/claude-sonnet-5", "gpt-5"]);
  assert.deepEqual(parseModelRefs("openai/gpt-5, gpt-5"), ["openai/gpt-5", "gpt-5"]);
  const validated = validateCompareModels(["anthropic/claude-sonnet-5", "gpt-5", "gpt-5", "nope", "shared"], configured);
  assert.equal(validated.valid.length, 2);
  assert.deepEqual(validated.unknown, ["nope"]);
  assert.equal(validated.ambiguous.length, 1);
  assert.equal(validated.ambiguous[0].ref, "shared");
  assert.deepEqual(validated.ambiguous[0].candidates, ["openai/shared", "xai/shared"]);
  assert.equal(checkCompareCount(1), "Compare needs at least 2 models, got 1.");
  assert.equal(checkCompareCount(6), "Compare supports at most 5 models, got 6. Drop 1.");
  assert.equal(checkCompareCount(3), null);
});

function answer(label: string, text: string): CompareAnswer {
  return { label, provider: label.split("/")[0], modelId: label.split("/")[1] ?? label, functionType: null, text, source: "supplied", latencyMs: null, error: null };
}

test("compare merge: consensus lines, unique points, agreement, identical answers, per-answer cost", () => {
  const prompt = "What is 2+2?";
  const answers = [
    answer("anthropic/claude-sonnet-5", "The answer is 4.\nIt follows from addition.\nOnly Claude notes the proof."),
    answer("openai/gpt-5", "The answer is 4.\nIt follows from addition.\nOnly GPT notes the history."),
  ];
  const merged = mergeCompareResults(prompt, answers, FALLBACK_ROWS);
  assert.deepEqual(merged.consensusLines, ["The answer is 4.", "It follows from addition."]);
  assert.equal(merged.uniquePoints[0].points[0], "Only Claude notes the proof.");
  assert.equal(merged.uniquePoints[1].points[0], "Only GPT notes the history.");
  assert.ok(merged.meanAgreement !== null && merged.meanAgreement > 0 && merged.meanAgreement < 1);
  assert.equal(merged.hasIdenticalAnswers, false);
  assert.equal(merged.perAnswer.length, 2);
  assert.ok((merged.perAnswer[0].estimatedCost ?? -1) > 0);
  assert.equal(merged.perAnswer[0].currency, "USD");
  const identical = mergeCompareResults(prompt, [answer("a/x", "Same text here."), answer("b/y", "Same text here.")], FALLBACK_ROWS);
  assert.equal(identical.hasIdenticalAnswers, true);
  assert.equal(identical.meanAgreement, 1);
  const failed = mergeCompareResults(prompt, [
    { ...answer("a/x", ""), text: "", error: "timed out" },
    answer("b/y", "Only one answer."),
  ], FALLBACK_ROWS);
  assert.equal(failed.consensusLines.length, 0);
  assert.equal(failed.meanAgreement, null);
  assert.equal(failed.perAnswer[0].error, "timed out");
});

test("compare plan prices each model and the leader prompt attributes every claim", () => {
  const plan = buildComparePlan(
    [{ provider: "openai", modelId: "gpt-4o", key: "openai/gpt-4o" }, { provider: "anthropic", modelId: "claude-sonnet-5", key: "anthropic/claude-sonnet-5" }],
    FALLBACK_ROWS,
    { inputTokens: 2000, outputTokens: 800, cachedInputTokens: 0 },
  );
  assert.equal(plan.length, 2);
  assert.ok((plan[0].costEstimate?.totalCost ?? 0) > 0);
  assert.equal(plan[0].blendedPerMillion, 4.375);
  assert.ok((plan[1].costEstimate?.totalCost ?? 0) < (plan[0].costEstimate?.totalCost ?? 0));
  const unknownPlan = buildComparePlan(
    [{ provider: "nope", modelId: "nothing", key: "nope/nothing" }],
    FALLBACK_ROWS,
    { inputTokens: 100, outputTokens: 100, cachedInputTokens: 0 },
  );
  assert.equal(unknownPlan[0].priceRow, null);
  assert.equal(unknownPlan[0].costEstimate, null);
});

test("supplied answers must match the compared models, one each", () => {
  const validated = validateCompareModels(["openai/gpt-5", "anthropic/claude-sonnet-5"], [
    { providerId: "openai", providerName: "OpenAI", modelId: "gpt-5" },
    { providerId: "anthropic", providerName: "Anthropic", modelId: "claude-sonnet-5" },
  ]).valid;
  const good = normalizeSuppliedAnswers(
    [{ model: "gpt-5", text: "Answer one." }, { model: "anthropic/claude-sonnet-5", text: "Answer two." }],
    validated,
  );
  assert.equal(good.errors.length, 0);
  assert.equal(good.answers.length, 2);
  assert.equal(good.answers[0].label, "openai/gpt-5");
  const bad = normalizeSuppliedAnswers(
    [
      { model: "gpt-5", text: "Answer one." },
      { model: "gpt-5", text: "Duplicate." },
      { model: "someone/else", text: "Stranger." },
      { model: "anthropic/claude-sonnet-5", text: "   " },
    ],
    validated,
  );
  assert.equal(bad.answers.length, 1);
  assert.equal(bad.errors.length, 3);
});

test("leader prompt and deterministic synthesis never add facts beyond the answers", () => {
  const prompt = "Explain photosynthesis.";
  const answers = [
    answer("a/x", "Plants convert sunlight into energy.\nChlorophyll captures light."),
    answer("b/y", "Plants convert sunlight into energy.\nLeaves do the work."),
  ];
  const merged = mergeCompareResults(prompt, answers, FALLBACK_ROWS);
  const leader = buildLeaderPrompt(prompt, answers, merged, 8000);
  assert.match(leader.system, /only facts that appear in at least one answer/);
  assert.match(leader.system, /Attribute each claim/);
  assert.match(leader.user, /Original prompt/);
  assert.match(leader.user, /Answer from a\/x/);
  assert.match(leader.user, /Answer from b\/y/);
  const synthesis = buildDeterministicSynthesis(prompt, answers, merged);
  assert.match(synthesis, /Plants convert sunlight into energy/);
  assert.match(synthesis, /Only a\/x makes these points/);
  assert.match(synthesis, /Chlorophyll captures light/);
  assert.equal(buildDeterministicSynthesis(prompt, [], merged), "No model produced an answer, so there is nothing to synthesize.");
});
