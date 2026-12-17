"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const search_js_1 = require("../src/search.js");
const deep_research_js_1 = require("../src/deep_research.js");
const config_js_1 = require("../src/config.js");
const fake_runtime_js_1 = require("./support/fake_runtime.js");
function ddgHtml(results) {
    return results.map((r) => `<a class="result__a" href="${r.url}">${r.title}</a><a class="result__snippet" href="#">${r.snippet}</a>`).join("\n");
}
/** Search stub: every query returns one shared source plus one query-specific source. */
function researchRuntime() {
    const runtime = new fake_runtime_js_1.FakeRuntime();
    runtime.onHttp((r) => r.url.includes("html.duckduckgo.com"), (request) => {
        const body = decodeURIComponent(String(request.body ?? ""));
        const query = /q=([^&]+)/.exec(body)?.[1]?.replace(/\+/g, " ") ?? "query";
        const slug = query.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
        return {
            status: 200,
            ok: true,
            body: ddgHtml([
                { title: "Shared Source", url: "https://shared.example.com/report", snippet: "shared evidence snippet" },
                { title: `Source for ${query}`, url: `https://${slug}.example.com/page`, snippet: `evidence about ${query}` },
            ]),
        };
    });
    runtime.visitHandler = async (url) => ({
        title: `Fetched ${url}`,
        content: `Full page text from ${url}. `.repeat(20),
        links: [],
    });
    return runtime;
}
function fakeChat(handler) {
    const calls = [];
    const chat = {
        async call(options) {
            const system = options.turns.find((t) => t.kind === "SYSTEM")?.content ?? "";
            const user = options.turns.find((t) => t.kind === "USER")?.content ?? "";
            calls.push({ functionType: options.functionType, system, user });
            return { text: handler(system, user) };
        },
    };
    return { chat, calls };
}
(0, node_test_1.test)("deep research plans with the model, dedupes, fetches, follows up, and synthesizes with citations", async () => {
    (0, search_js_1.clearSearchCache)();
    const runtime = researchRuntime();
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo", deepRounds: 2, deepMaxSources: 10 }, runtime);
    const { chat, calls } = fakeChat((system) => {
        if (system.includes("plan web research"))
            return '["alpha angle", "beta angle"]';
        if (system.includes("follow-up"))
            return '["gamma gap"]';
        return "The shared source anchors the answer [1], and the angle sources agree [2].";
    });
    const result = await (0, deep_research_js_1.deepResearch)({ query: "test topic" }, ctx, chat);
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.planSource, "model");
    strict_1.default.deepEqual(result.plan[0], ["test topic", "alpha angle", "beta angle"]);
    strict_1.default.deepEqual(result.plan[1], ["gamma gap"]);
    const shared = result.sources.filter((s) => s.url === "https://shared.example.com/report");
    strict_1.default.equal(shared.length, 1, "shared source deduped across queries");
    strict_1.default.equal(shared[0].index, 1, "most-repeated source ranks first");
    strict_1.default.ok(shared[0].queries.length >= 3);
    strict_1.default.ok(shared[0].text.includes("Full page text"), "top source fetched");
    strict_1.default.match(result.synthesis, /\[1\]/);
    strict_1.default.equal(result.modelUsed, true);
    strict_1.default.match(result.report, /## Synthesis/);
    strict_1.default.match(result.report, /## Sources/);
    strict_1.default.match(result.report, /Limits:/);
    strict_1.default.ok(calls.every((c) => c.functionType === "CHAT"));
});
(0, node_test_1.test)("deep research with synthesis off returns the evidence report and never calls the model to write", async () => {
    (0, search_js_1.clearSearchCache)();
    const runtime = researchRuntime();
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" }, runtime);
    const { chat, calls } = fakeChat(() => "should not be used for synthesis");
    const result = await (0, deep_research_js_1.deepResearch)({ query: "offline topic", subQueries: ["one angle"], rounds: 1, synthesize: false }, ctx, chat);
    strict_1.default.equal(result.planSource, "caller");
    strict_1.default.equal(result.synthesis, "");
    strict_1.default.match(result.report, /## Evidence/);
    strict_1.default.match(result.report, /Shared Source/);
    strict_1.default.equal(calls.length, 0);
});
(0, node_test_1.test)("deep research falls back to the facet plan and evidence when the model fails", async () => {
    (0, search_js_1.clearSearchCache)();
    const runtime = researchRuntime();
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" }, runtime);
    const chat = { async call() { throw new Error("no model bound"); } };
    const result = await (0, deep_research_js_1.deepResearch)({ query: "fallback topic", rounds: 1 }, ctx, chat);
    strict_1.default.equal(result.planSource, "facets");
    strict_1.default.match(result.warnings.join("\n"), /Model planning failed \(no model bound\)/);
    strict_1.default.match(result.warnings.join("\n"), /Synthesis failed \(no model bound\)/);
    strict_1.default.equal(result.synthesis, "");
    strict_1.default.ok(result.sources.length > 0, "evidence still collected");
    strict_1.default.match(result.report, /nothing was invented/);
});
(0, node_test_1.test)("deep research refuses when Deep Research is off, and says so plainly", async () => {
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({ deepResearchEnabled: false });
    const result = await (0, deep_research_js_1.deepResearch)({ query: "anything" }, ctx);
    strict_1.default.equal(result.success, false);
    strict_1.default.match(result.report, /turned off in Web Search settings/);
    strict_1.default.equal(result.sources.length, 0);
});
(0, node_test_1.test)("deep research fetch failures keep snippets and warn, fetch 0 fetches nothing", async () => {
    (0, search_js_1.clearSearchCache)();
    const runtime = researchRuntime();
    runtime.visitHandler = async () => { throw new Error("paywall"); };
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" }, runtime);
    const result = await (0, deep_research_js_1.deepResearch)({ query: "walled topic", subQueries: ["angle"], rounds: 1, synthesize: false, fetchTopSources: 2 }, ctx);
    strict_1.default.ok(result.sources.every((s) => s.text === ""));
    strict_1.default.match(result.warnings.join("\n"), /Could not fetch full text/);
    strict_1.default.match(result.report, /snippet only/);
    (0, search_js_1.clearSearchCache)();
    const runtime2 = researchRuntime();
    const { ctx: ctx2 } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" }, runtime2);
    await (0, deep_research_js_1.deepResearch)({ query: "snippets topic", subQueries: ["angle"], rounds: 1, synthesize: false, fetchTopSources: 0 }, ctx2);
    // Search itself visits engine results pages (visit routing since 0.2.2);
    // fetch 0 must still fetch no source pages.
    strict_1.default.equal(runtime2.visits.filter((url) => url.includes("example.com")).length, 0);
});
(0, node_test_1.test)("deep research saves the report when asked and names the path", async () => {
    (0, search_js_1.clearSearchCache)();
    const dir = (0, fake_runtime_js_1.tempDir)();
    const runtime = researchRuntime();
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" }, runtime);
    const deps = (0, fake_runtime_js_1.makeFileDeps)(dir);
    const result = await (0, deep_research_js_1.deepResearch)({ query: "Saved Topic!", subQueries: ["angle"], rounds: 1, synthesize: false, saveReport: true }, ctx, undefined, deps);
    strict_1.default.ok(result.savedReportPath);
    strict_1.default.ok(result.savedReportPath.includes("deep_research_reports"));
    strict_1.default.ok(node_fs_1.default.existsSync(result.savedReportPath));
    const saved = node_fs_1.default.readFileSync(result.savedReportPath, "utf8");
    strict_1.default.match(saved, /# Deep research: Saved Topic!/);
    strict_1.default.ok(saved.includes(result.savedReportPath), "saved copy names its own path");
    node_fs_1.default.rmSync(dir, { recursive: true, force: true });
});
(0, node_test_1.test)("deep research options have no upper caps and function type validates", async () => {
    (0, search_js_1.clearSearchCache)();
    const runtime = researchRuntime();
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" }, runtime);
    const { chat, calls } = fakeChat((system) => system.includes("plan") ? '["a","b","c","d","e","f","g","h","i","j","k","l","m","n"]' : "Answer [1].");
    const result = await (0, deep_research_js_1.deepResearch)({ query: "clamp topic", rounds: 9, maxSubQueries: 99, maxSources: 2, functionType: "summary" }, ctx, chat);
    strict_1.default.equal(result.plan[0].length, 15, "main query plus every planned sub-query, no cap");
    strict_1.default.ok(result.sources.length <= 2);
    strict_1.default.ok(calls.every((c) => c.functionType === "SUMMARY"));
    strict_1.default.equal((0, config_js_1.parseDeepFunctionType)("nonsense"), "CHAT");
    strict_1.default.equal((0, config_js_1.parseDeepFunctionType)(" grep "), "GREP");
});
(0, node_test_1.test)("deep research settings round-trip and normalize without upper caps", async () => {
    const dir = (0, fake_runtime_js_1.tempDir)();
    const deps = (0, fake_runtime_js_1.makeFileDeps)(dir);
    const config = (0, config_js_1.defaultWebSearchConfig)();
    config.deepMaxSubQueries = 4;
    config.deepRounds = 3;
    config.deepSynthesize = false;
    config.deepFunctionType = "SUMMARY";
    config.deepSaveReports = true;
    await (0, config_js_1.saveWebSearchConfig)(deps, config);
    const loaded = await (0, config_js_1.loadWebSearchConfig)(deps);
    strict_1.default.equal(loaded.deepMaxSubQueries, 4);
    strict_1.default.equal(loaded.deepRounds, 3);
    strict_1.default.equal(loaded.deepSynthesize, false);
    strict_1.default.equal(loaded.deepFunctionType, "SUMMARY");
    strict_1.default.equal(loaded.deepSaveReports, true);
    const clamped = (0, config_js_1.normalizeWebSearchConfig)({ deepRounds: 99, deepFetchTopSources: -5, deepFunctionType: "bogus" });
    strict_1.default.equal(clamped.deepRounds, 99);
    strict_1.default.equal(clamped.deepFetchTopSources, 0);
    strict_1.default.equal(clamped.deepFunctionType, "CHAT");
    strict_1.default.ok(node_fs_1.default.existsSync(node_path_1.default.join(dir, "web_search_config.json")));
    node_fs_1.default.rmSync(dir, { recursive: true, force: true });
});
(0, node_test_1.test)("facet plan and query list parsing are deterministic", () => {
    strict_1.default.deepEqual((0, deep_research_js_1.facetPlan)("topic", 2), ["topic", "topic evidence", "topic latest developments"]);
    strict_1.default.deepEqual((0, deep_research_js_1.parseQueryList)('Here: ["one", "two", "one"] done', 5), ["one", "two"]);
    strict_1.default.deepEqual((0, deep_research_js_1.parseQueryList)("- first query\n2. second query", 5), ["first query", "second query"]);
});
