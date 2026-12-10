import { test } from "node:test";
import assert from "node:assert/strict";

import { FakeFiles, FakeCompareChat, FakeModels, FakeNet } from "./support/fake_runtime.js";

const completed: Record<string, unknown>[] = [];
let files = new FakeFiles();
let net = new FakeNet();
let models = new FakeModels([]);
let chat = new FakeCompareChat();

function installGlobals(): void {
  files = new FakeFiles();
  net = new FakeNet();
  models = new FakeModels([]);
  chat = new FakeCompareChat();
  const g = globalThis as unknown as Record<string, unknown>;
  g.Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
  g.ToolPkg = {
    getConfigDir: () => files.configDir,
    registerUiRoute: (def: unknown) => { (installGlobals as unknown as { routes: unknown[] }).routes.push(def); },
    registerNavigationEntry: (def: unknown) => { (installGlobals as unknown as { entries: unknown[] }).entries.push(def); },
    ipc: { on: () => undefined },
  };
  g.complete = (result: unknown) => { completed.push(result as Record<string, unknown>); };
  (installGlobals as unknown as { routes: unknown[] }).routes = [];
  (installGlobals as unknown as { entries: unknown[] }).entries = [];
}

function configuredModels() {
  const caps = { directImage: false, directAudio: false, directVideo: false, toolCall: true };
  return [
    { providerId: "openai", providerName: "OpenAI", providerTypeId: "openai", endpoint: "https://api.openai.com/v1", modelId: "gpt-5", capabilities: caps, pricing: { billingMode: "TOKEN", inputPricePerMillion: 1.25, cachedInputPricePerMillion: 0.125, cacheWritePricePerMillion: null, outputPricePerMillion: 10, pricePerRequest: 0, currency: "USD" } },
    { providerId: "openai", providerName: "OpenAI", providerTypeId: "openai", endpoint: "https://api.openai.com/v1", modelId: "gpt-5-mini", capabilities: caps, pricing: { billingMode: "TOKEN", inputPricePerMillion: 0.25, cachedInputPricePerMillion: 0.025, cacheWritePricePerMillion: null, outputPricePerMillion: 2, pricePerRequest: 0, currency: "USD" } },
    { providerId: "anthropic", providerName: "Anthropic", providerTypeId: "anthropic", endpoint: "https://api.anthropic.com", modelId: "claude-sonnet-5", capabilities: caps, pricing: { billingMode: "TOKEN", inputPricePerMillion: 2, cachedInputPricePerMillion: 0.2, cacheWritePricePerMillion: null, outputPricePerMillion: 10, pricePerRequest: 0, currency: "USD" } },
    { providerId: "google", providerName: "Google", providerTypeId: "google", endpoint: "https://generativelanguage.googleapis.com", modelId: "gemini-2.5-flash", capabilities: caps, pricing: { billingMode: "TOKEN", inputPricePerMillion: 0.3, cachedInputPricePerMillion: 0.03, cacheWritePricePerMillion: null, outputPricePerMillion: 2.5, pricePerRequest: 0, currency: "USD" } },
  ];
}

// Globals first: dist/main.js calls ToolPkg.ipc.on at load time.
installGlobals();
const tools = require("../../dist/packages/model_compare_tools.js") as Record<string, (params: any) => Promise<void>>;
const main = require("../../dist/main.js") as { registerToolPkg: () => boolean };

async function call(name: string, params?: unknown): Promise<Record<string, unknown>> {
  completed.length = 0;
  await tools[name](params);
  assert.equal(completed.length, 1, `${name} must complete exactly once`);
  return completed[0];
}

function closeTo(actual: unknown, expected: number): void {
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${String(actual)}`);
}

test("registerToolPkg registers the settings route and a toolbox entry", () => {
  installGlobals();
  assert.equal(main.registerToolPkg(), true);
  const routes = (installGlobals as unknown as { routes: { id: string; route: string }[] }).routes;
  const entries = (installGlobals as unknown as { entries: { id: string; surface: string }[] }).entries;
  assert.equal(routes.length, 1);
  assert.equal(routes[0].route, "toolpkg:com.operit.model_compare:ui:settings");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].surface, "toolbox");
});

test("list_model_prices falls back to the bundled snapshot offline, sorted cheapest first", async () => {
  installGlobals();
  net.failWith = "network down";
  const result = await call("list_model_prices", {});
  assert.equal(result.success, true);
  assert.equal(result.price_source, "fallback");
  assert.equal(result.price_from_fallback, true);
  assert.equal(result.total_matching, 27);
  assert.equal(result.returned, 27);
  const rows = result.models as { id: string; blended_per_million: number }[];
  assert.equal(rows[0].id, "amazon-nova-micro");
  assert.ok(rows[0].blended_per_million < rows[1].blended_per_million);
  assert.match(String(result.results), /bundled offline snapshot 2026-12-01/);
  const openai = await call("list_model_prices", { provider: "openai" });
  assert.equal(openai.total_matching, 7);
  const freeOnly = await call("list_model_prices", { free_only: true });
  assert.equal(freeOnly.total_matching, 0);
  const limited = await call("list_model_prices", { limit: 3 });
  assert.equal(limited.returned, 3);
});

test("refresh_model_prices fetches llm-prices, caches it, and the cache is used when the network fails", async () => {
  installGlobals();
  net.responses.set("https://www.llm-prices.com/current-v1.json", {
    statusCode: 200,
    content: JSON.stringify({
      updated_at: "2026-12-01",
      prices: [
        { id: "gpt-5", vendor: "openai", name: "GPT-5", input: 1.25, output: 10, input_cached: 0.125 },
        { id: "gpt-5-mini", vendor: "openai", name: "GPT-5 Mini", input: 0.25, output: 2, input_cached: 0.025 },
      ],
    }),
  });
  const refreshed = await call("refresh_model_prices", { source: "llm_prices", force: true });
  assert.equal(refreshed.success, true);
  assert.equal(refreshed.price_source, "llm_prices");
  assert.equal(refreshed.rows, 2);
  assert.equal(refreshed.warning, null);
  net.failWith = "network down";
  const listed = await call("list_model_prices", {});
  assert.equal(listed.price_source, "llm_prices");
  assert.equal(listed.price_from_cache, true);
  assert.equal(listed.total_matching, 2);
});

test("refresh_model_prices reports the fallback instead of hiding a failed fetch", async () => {
  installGlobals();
  net.failWith = "network down";
  const refreshed = await call("refresh_model_prices", { force: true });
  assert.equal(refreshed.success, true);
  assert.equal(refreshed.price_source, "fallback");
  assert.equal(refreshed.rows, 27);
  assert.match(String(refreshed.warning), /bundled offline snapshot/);
});

test("estimate_task_cost prices each model, names the cheapest, and rejects unknown models", async () => {
  installGlobals();
  models = new FakeModels(configuredModels());
  (globalThis as unknown as Record<string, unknown>).Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
  net.failWith = "network down";
  const result = await call("estimate_task_cost", { model_ids: ["openai/gpt-5", "openai/gpt-5-mini"], input_tokens: 2000, output_tokens: 800, tasks_per_month: 100 });
  assert.equal(result.success, true);
  assert.equal(result.cheapest, "openai/gpt-5-mini");
  const estimates = result.estimates as { model: string; cost_per_task: number; cost_per_month: number }[];
  assert.equal(estimates.length, 2);
  closeTo(estimates.find((e) => e.model === "openai/gpt-5")?.cost_per_task, 0.0105);
  closeTo(estimates.find((e) => e.model === "openai/gpt-5-mini")?.cost_per_task, 0.0021);
  closeTo(estimates.find((e) => e.model === "openai/gpt-5-mini")?.cost_per_month, 0.21);
  const unknown = await call("estimate_task_cost", { model_id: "nope/nothing" });
  assert.equal(unknown.success, false);
  assert.match(String(unknown.message), /No price found for: nope\/nothing/);
});

test("list_configured_models shows configured pricing and capabilities", async () => {
  installGlobals();
  models = new FakeModels(configuredModels());
  (globalThis as unknown as Record<string, unknown>).Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
  const result = await call("list_configured_models", {});
  assert.equal(result.success, true);
  assert.equal((result.models as unknown[]).length, 4);
  assert.match(String(result.results), /openai\/gpt-5/);
  assert.match(String(result.results), /in \$1.25\/M, out \$10\.00\/M/);
});

test("compare_models with supplied answers merges them and runs the Leader synthesis", async () => {
  installGlobals();
  models = new FakeModels(configuredModels());
  (globalThis as unknown as Record<string, unknown>).Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
  net.failWith = "network down";
  const result = await call("compare_models", {
    prompt: "What is 2+2?",
    models: ["openai/gpt-5", "anthropic/claude-sonnet-5"],
    answers: [
      { model: "openai/gpt-5", text: "First line.\nShared line here." },
      { model: "anthropic/claude-sonnet-5", text: "Second line.\nShared line here." },
    ],
  });
  assert.equal(result.success, true);
  assert.equal(result.answers_source, "supplied");
  assert.equal(result.leader_model_used, true);
  assert.match(String(result.synthesis), /Leader synthesis: merged best answer/);
  assert.match(String(result.results), /Shared line here/);
  const merged = result.merged as { consensusLines: string[] };
  assert.deepEqual(merged.consensusLines, ["Shared line here."]);
  assert.match(String(result.results), /Cost plan/);
});

test("compare_models in function-binding mode answers in parallel and labels each by binding", async () => {
  installGlobals();
  models = new FakeModels(configuredModels());
  (globalThis as unknown as Record<string, unknown>).Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
  net.failWith = "network down";
  const result = await call("compare_models", {
    prompt: "What is 2+2?",
    models: ["openai/gpt-5", "anthropic/claude-sonnet-5"],
    use_function_bindings: true,
  });
  assert.equal(result.success, true);
  assert.equal(result.answers_source, "function_binding");
  const answers = result.answers as { label: string; functionType: string }[];
  assert.deepEqual(answers.map((a) => a.label), ["function:CHAT", "function:MEMORY"]);
  assert.equal(result.leader_model_used, true);
  assert.equal(chat.calls.length, 3);
  assert.deepEqual(chat.calls.map((c) => c.functionType), ["CHAT", "MEMORY", "CHAT"]);
  assert.match(String(result.results), /labeled by the function binding/);
});

test("compare_models with no answers returns a labeled baseline, never a mislabeled answer", async () => {
  installGlobals();
  models = new FakeModels(configuredModels());
  (globalThis as unknown as Record<string, unknown>).Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
  net.failWith = "network down";
  const result = await call("compare_models", {
    prompt: "What is 2+2?",
    models: ["openai/gpt-5", "anthropic/claude-sonnet-5"],
  });
  assert.equal(result.success, true);
  assert.equal(result.answers_source, "baseline_only");
  assert.equal(result.leader_model_used, false);
  assert.match(String(result.baseline_answer), /Answer from the CHAT binding/);
  assert.match(String(result.results), /NOT an answer from any of/);
  assert.deepEqual(result.missing_answers_for, ["openai/gpt-5", "anthropic/claude-sonnet-5"]);
});

test("compare_models rejects one model, unknown models, and answers for the wrong model", async () => {
  installGlobals();
  models = new FakeModels(configuredModels());
  (globalThis as unknown as Record<string, unknown>).Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
  const one = await call("compare_models", { prompt: "Hi", models: ["openai/gpt-5"] });
  assert.equal(one.success, false);
  assert.match(String(one.message), /at least 2 models/);
  const unknown = await call("compare_models", { prompt: "Hi", models: ["openai/gpt-5", "nope/nothing"] });
  assert.equal(unknown.success, false);
  assert.match(String(unknown.message), /Unknown models/);
  const wrong = await call("compare_models", {
    prompt: "Hi",
    models: ["openai/gpt-5", "anthropic/claude-sonnet-5"],
    answers: [
      { model: "openai/gpt-5", text: "One." },
      { model: "google/gemini-2.5-flash", text: "Not compared." },
    ],
  });
  assert.equal(wrong.success, false);
  assert.match(String(wrong.message), /does not match any compared model/);
});

test("synthesize_compare falls back to the deterministic merge when the Leader fails, and honors leader off", async () => {
  installGlobals();
  const answers = [
    { model: "openai/gpt-5", text: "Plants convert sunlight into energy.\nChlorophyll captures light." },
    { model: "anthropic/claude-sonnet-5", text: "Plants convert sunlight into energy.\nLeaves do the work." },
  ];
  const off = await call("synthesize_compare", { prompt: "Explain photosynthesis.", answers, leader_synthesis: false });
  assert.equal(off.success, true);
  assert.equal(off.leader_model_used, false);
  assert.match(String(off.synthesis), /Plants convert sunlight into energy/);
  assert.match(String(off.synthesis), /Only openai\/gpt-5 makes these points/);
  chat.failLeader = true;
  const failed = await call("synthesize_compare", { prompt: "Explain photosynthesis.", answers });
  assert.equal(failed.success, true);
  assert.equal(failed.leader_model_used, false);
  assert.match(String(failed.leader_note), /Leader synthesis failed/);
  assert.match(String(failed.synthesis), /Plants convert sunlight into energy/);
});

test("settings get and update round-trip every exposed option, with clamping", async () => {
  installGlobals();
  const before = await call("get_model_compare_settings", {});
  assert.equal(before.priceSource, "auto");
  assert.equal(before.defaultInputTokens, 2000);
  const updated = await call("update_model_compare_settings", {
    price_source: "models_dev",
    default_input_tokens: 5000,
    default_output_tokens: 0,
    cache_ttl_hours: 999,
    leader_synthesis: false,
    compare_models: "openai/gpt-5, anthropic/claude-sonnet-5",
  });
  assert.equal(updated.success, true);
  assert.equal(updated.priceSource, "models_dev");
  assert.equal(updated.defaultInputTokens, 5000);
  assert.equal(updated.defaultOutputTokens, 1);
  assert.equal(updated.cacheTtlHours, 720);
  assert.equal(updated.leaderSynthesis, false);
  assert.equal(updated.compareModels, "openai/gpt-5, anthropic/claude-sonnet-5");
  const after = await call("get_model_compare_settings", {});
  assert.equal(after.priceSource, "models_dev");
  assert.equal(after.defaultInputTokens, 5000);
});
