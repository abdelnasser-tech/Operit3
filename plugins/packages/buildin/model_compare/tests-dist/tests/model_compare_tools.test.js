"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const fake_runtime_js_1 = require("./support/fake_runtime.js");
const completed = [];
let files = new fake_runtime_js_1.FakeFiles();
let net = new fake_runtime_js_1.FakeNet();
let models = new fake_runtime_js_1.FakeModels([]);
let chat = new fake_runtime_js_1.FakeCompareChat();
function installGlobals() {
    files = new fake_runtime_js_1.FakeFiles();
    net = new fake_runtime_js_1.FakeNet();
    models = new fake_runtime_js_1.FakeModels([]);
    chat = new fake_runtime_js_1.FakeCompareChat();
    const g = globalThis;
    g.Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
    g.ToolPkg = {
        getConfigDir: () => files.configDir,
        registerUiRoute: (def) => { installGlobals.routes.push(def); },
        registerNavigationEntry: (def) => { installGlobals.entries.push(def); },
        ipc: { on: () => undefined },
    };
    g.complete = (result) => { completed.push(result); };
    installGlobals.routes = [];
    installGlobals.entries = [];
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
const tools = require("../../dist/packages/model_compare_tools.js");
const main = require("../../dist/main.js");
async function call(name, params) {
    completed.length = 0;
    await tools[name](params);
    strict_1.default.equal(completed.length, 1, `${name} must complete exactly once`);
    return completed[0];
}
function closeTo(actual, expected) {
    strict_1.default.ok(typeof actual === "number" && Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${String(actual)}`);
}
(0, node_test_1.test)("registerToolPkg registers the settings route and a toolbox entry", () => {
    installGlobals();
    strict_1.default.equal(main.registerToolPkg(), true);
    const routes = installGlobals.routes;
    const entries = installGlobals.entries;
    strict_1.default.equal(routes.length, 1);
    strict_1.default.equal(routes[0].route, "toolpkg:com.operit.model_compare:ui:settings");
    strict_1.default.equal(entries.length, 1);
    strict_1.default.equal(entries[0].surface, "toolbox");
});
(0, node_test_1.test)("list_model_prices falls back to the bundled snapshot offline, sorted cheapest first", async () => {
    installGlobals();
    net.failWith = "network down";
    const result = await call("list_model_prices", {});
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.price_source, "fallback");
    strict_1.default.equal(result.price_from_fallback, true);
    strict_1.default.equal(result.total_matching, 27);
    strict_1.default.equal(result.returned, 27);
    const rows = result.models;
    strict_1.default.equal(rows[0].id, "amazon-nova-micro");
    strict_1.default.ok(rows[0].blended_per_million < rows[1].blended_per_million);
    strict_1.default.match(String(result.results), /bundled offline snapshot 2026-12-01/);
    const openai = await call("list_model_prices", { provider: "openai" });
    strict_1.default.equal(openai.total_matching, 7);
    const freeOnly = await call("list_model_prices", { free_only: true });
    strict_1.default.equal(freeOnly.total_matching, 0);
    const limited = await call("list_model_prices", { limit: 3 });
    strict_1.default.equal(limited.returned, 3);
});
(0, node_test_1.test)("refresh_model_prices fetches llm-prices, caches it, and the cache is used when the network fails", async () => {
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
    strict_1.default.equal(refreshed.success, true);
    strict_1.default.equal(refreshed.price_source, "llm_prices");
    strict_1.default.equal(refreshed.rows, 2);
    strict_1.default.equal(refreshed.warning, null);
    net.failWith = "network down";
    const listed = await call("list_model_prices", {});
    strict_1.default.equal(listed.price_source, "llm_prices");
    strict_1.default.equal(listed.price_from_cache, true);
    strict_1.default.equal(listed.total_matching, 2);
});
(0, node_test_1.test)("refresh_model_prices reports the fallback instead of hiding a failed fetch", async () => {
    installGlobals();
    net.failWith = "network down";
    const refreshed = await call("refresh_model_prices", { force: true });
    strict_1.default.equal(refreshed.success, true);
    strict_1.default.equal(refreshed.price_source, "fallback");
    strict_1.default.equal(refreshed.rows, 27);
    strict_1.default.match(String(refreshed.warning), /bundled offline snapshot/);
});
(0, node_test_1.test)("estimate_task_cost prices each model, names the cheapest, and rejects unknown models", async () => {
    installGlobals();
    models = new fake_runtime_js_1.FakeModels(configuredModels());
    globalThis.Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
    net.failWith = "network down";
    const result = await call("estimate_task_cost", { model_ids: ["openai/gpt-5", "openai/gpt-5-mini"], input_tokens: 2000, output_tokens: 800, tasks_per_month: 100 });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.cheapest, "openai/gpt-5-mini");
    const estimates = result.estimates;
    strict_1.default.equal(estimates.length, 2);
    closeTo(estimates.find((e) => e.model === "openai/gpt-5")?.cost_per_task, 0.0105);
    closeTo(estimates.find((e) => e.model === "openai/gpt-5-mini")?.cost_per_task, 0.0021);
    closeTo(estimates.find((e) => e.model === "openai/gpt-5-mini")?.cost_per_month, 0.21);
    const unknown = await call("estimate_task_cost", { model_id: "nope/nothing" });
    strict_1.default.equal(unknown.success, false);
    strict_1.default.match(String(unknown.message), /No price found for: nope\/nothing/);
});
(0, node_test_1.test)("list_configured_models shows configured pricing and capabilities", async () => {
    installGlobals();
    models = new fake_runtime_js_1.FakeModels(configuredModels());
    globalThis.Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
    const result = await call("list_configured_models", {});
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.models.length, 4);
    strict_1.default.match(String(result.results), /openai\/gpt-5/);
    strict_1.default.match(String(result.results), /in \$1.25\/M, out \$10\.00\/M/);
});
(0, node_test_1.test)("compare_models with supplied answers merges them and runs the Leader synthesis", async () => {
    installGlobals();
    models = new fake_runtime_js_1.FakeModels(configuredModels());
    globalThis.Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
    net.failWith = "network down";
    const result = await call("compare_models", {
        prompt: "What is 2+2?",
        models: ["openai/gpt-5", "anthropic/claude-sonnet-5"],
        answers: [
            { model: "openai/gpt-5", text: "First line.\nShared line here." },
            { model: "anthropic/claude-sonnet-5", text: "Second line.\nShared line here." },
        ],
    });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.answers_source, "supplied");
    strict_1.default.equal(result.leader_model_used, true);
    strict_1.default.match(String(result.synthesis), /Leader synthesis: merged best answer/);
    strict_1.default.match(String(result.results), /Shared line here/);
    const merged = result.merged;
    strict_1.default.deepEqual(merged.consensusLines, ["Shared line here."]);
    strict_1.default.match(String(result.results), /Cost plan/);
});
(0, node_test_1.test)("compare_models in function-binding mode answers in parallel and labels each by binding", async () => {
    installGlobals();
    models = new fake_runtime_js_1.FakeModels(configuredModels());
    globalThis.Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
    net.failWith = "network down";
    const result = await call("compare_models", {
        prompt: "What is 2+2?",
        models: ["openai/gpt-5", "anthropic/claude-sonnet-5"],
        use_function_bindings: true,
    });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.answers_source, "function_binding");
    const answers = result.answers;
    strict_1.default.deepEqual(answers.map((a) => a.label), ["function:CHAT", "function:MEMORY"]);
    strict_1.default.equal(result.leader_model_used, true);
    strict_1.default.equal(chat.calls.length, 3);
    strict_1.default.deepEqual(chat.calls.map((c) => c.functionType), ["CHAT", "MEMORY", "CHAT"]);
    strict_1.default.match(String(result.results), /labeled by the function binding/);
});
(0, node_test_1.test)("compare_models with no answers returns a labeled baseline, never a mislabeled answer", async () => {
    installGlobals();
    models = new fake_runtime_js_1.FakeModels(configuredModels());
    globalThis.Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
    net.failWith = "network down";
    const result = await call("compare_models", {
        prompt: "What is 2+2?",
        models: ["openai/gpt-5", "anthropic/claude-sonnet-5"],
    });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.answers_source, "baseline_only");
    strict_1.default.equal(result.leader_model_used, false);
    strict_1.default.match(String(result.baseline_answer), /Answer from the CHAT binding/);
    strict_1.default.match(String(result.results), /NOT an answer from any of/);
    strict_1.default.deepEqual(result.missing_answers_for, ["openai/gpt-5", "anthropic/claude-sonnet-5"]);
});
(0, node_test_1.test)("compare_models rejects one model, unknown models, and answers for the wrong model", async () => {
    installGlobals();
    models = new fake_runtime_js_1.FakeModels(configuredModels());
    globalThis.Tools = { Files: files.files, Net: net.net, Models: models.models, Chat: chat.chat };
    const one = await call("compare_models", { prompt: "Hi", models: ["openai/gpt-5"] });
    strict_1.default.equal(one.success, false);
    strict_1.default.match(String(one.message), /at least 2 models/);
    const unknown = await call("compare_models", { prompt: "Hi", models: ["openai/gpt-5", "nope/nothing"] });
    strict_1.default.equal(unknown.success, false);
    strict_1.default.match(String(unknown.message), /Unknown models/);
    const wrong = await call("compare_models", {
        prompt: "Hi",
        models: ["openai/gpt-5", "anthropic/claude-sonnet-5"],
        answers: [
            { model: "openai/gpt-5", text: "One." },
            { model: "google/gemini-2.5-flash", text: "Not compared." },
        ],
    });
    strict_1.default.equal(wrong.success, false);
    strict_1.default.match(String(wrong.message), /does not match any compared model/);
});
(0, node_test_1.test)("synthesize_compare falls back to the deterministic merge when the Leader fails, and honors leader off", async () => {
    installGlobals();
    const answers = [
        { model: "openai/gpt-5", text: "Plants convert sunlight into energy.\nChlorophyll captures light." },
        { model: "anthropic/claude-sonnet-5", text: "Plants convert sunlight into energy.\nLeaves do the work." },
    ];
    const off = await call("synthesize_compare", { prompt: "Explain photosynthesis.", answers, leader_synthesis: false });
    strict_1.default.equal(off.success, true);
    strict_1.default.equal(off.leader_model_used, false);
    strict_1.default.match(String(off.synthesis), /Plants convert sunlight into energy/);
    strict_1.default.match(String(off.synthesis), /Only openai\/gpt-5 makes these points/);
    chat.failLeader = true;
    const failed = await call("synthesize_compare", { prompt: "Explain photosynthesis.", answers });
    strict_1.default.equal(failed.success, true);
    strict_1.default.equal(failed.leader_model_used, false);
    strict_1.default.match(String(failed.leader_note), /Leader synthesis failed/);
    strict_1.default.match(String(failed.synthesis), /Plants convert sunlight into energy/);
});
(0, node_test_1.test)("settings get and update round-trip every exposed option, with clamping", async () => {
    installGlobals();
    const before = await call("get_model_compare_settings", {});
    strict_1.default.equal(before.priceSource, "auto");
    strict_1.default.equal(before.defaultInputTokens, 2000);
    const updated = await call("update_model_compare_settings", {
        price_source: "models_dev",
        default_input_tokens: 5000,
        default_output_tokens: 0,
        cache_ttl_hours: 999,
        leader_synthesis: false,
        compare_models: "openai/gpt-5, anthropic/claude-sonnet-5",
    });
    strict_1.default.equal(updated.success, true);
    strict_1.default.equal(updated.priceSource, "models_dev");
    strict_1.default.equal(updated.defaultInputTokens, 5000);
    strict_1.default.equal(updated.defaultOutputTokens, 1);
    strict_1.default.equal(updated.cacheTtlHours, 720);
    strict_1.default.equal(updated.leaderSynthesis, false);
    strict_1.default.equal(updated.compareModels, "openai/gpt-5, anthropic/claude-sonnet-5");
    const after = await call("get_model_compare_settings", {});
    strict_1.default.equal(after.priceSource, "models_dev");
    strict_1.default.equal(after.defaultInputTokens, 5000);
});
