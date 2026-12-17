import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { clearSearchCache } from "../src/search.js";
import { deepResearch, facetPlan, parseQueryList, type DeepChatCaller } from "../src/deep_research.js";
import { defaultWebSearchConfig, loadWebSearchConfig, normalizeWebSearchConfig, parseDeepFunctionType, saveWebSearchConfig } from "../src/config.js";
import { FakeRuntime, fakeContext, makeFileDeps, tempDir } from "./support/fake_runtime.js";

function ddgHtml(results: { title: string; url: string; snippet: string }[]): string {
  return results.map((r) =>
    `<a class="result__a" href="${r.url}">${r.title}</a><a class="result__snippet" href="#">${r.snippet}</a>`,
  ).join("\n");
}

/** Search stub: every query returns one shared source plus one query-specific source. */
function researchRuntime(): FakeRuntime {
  const runtime = new FakeRuntime();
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

function fakeChat(handler: (system: string, user: string) => string): { chat: DeepChatCaller; calls: { functionType: string; system: string; user: string }[] } {
  const calls: { functionType: string; system: string; user: string }[] = [];
  const chat: DeepChatCaller = {
    async call(options) {
      const system = options.turns.find((t) => t.kind === "SYSTEM")?.content ?? "";
      const user = options.turns.find((t) => t.kind === "USER")?.content ?? "";
      calls.push({ functionType: options.functionType, system, user });
      return { text: handler(system, user) };
    },
  };
  return { chat, calls };
}

test("deep research plans with the model, dedupes, fetches, follows up, and synthesizes with citations", async () => {
  clearSearchCache();
  const runtime = researchRuntime();
  const { ctx } = fakeContext({ provider: "duckduckgo", deepRounds: 2, deepMaxSources: 10 }, runtime);
  const { chat, calls } = fakeChat((system) => {
    if (system.includes("plan web research")) return '["alpha angle", "beta angle"]';
    if (system.includes("follow-up")) return '["gamma gap"]';
    return "The shared source anchors the answer [1], and the angle sources agree [2].";
  });
  const result = await deepResearch({ query: "test topic" }, ctx, chat);
  assert.equal(result.success, true);
  assert.equal(result.planSource, "model");
  assert.deepEqual(result.plan[0], ["test topic", "alpha angle", "beta angle"]);
  assert.deepEqual(result.plan[1], ["gamma gap"]);
  const shared = result.sources.filter((s) => s.url === "https://shared.example.com/report");
  assert.equal(shared.length, 1, "shared source deduped across queries");
  assert.equal(shared[0].index, 1, "most-repeated source ranks first");
  assert.ok(shared[0].queries.length >= 3);
  assert.ok(shared[0].text.includes("Full page text"), "top source fetched");
  assert.match(result.synthesis, /\[1\]/);
  assert.equal(result.modelUsed, true);
  assert.match(result.report, /## Synthesis/);
  assert.match(result.report, /## Sources/);
  assert.match(result.report, /Limits:/);
  assert.ok(calls.every((c) => c.functionType === "CHAT"));
});

test("deep research with synthesis off returns the evidence report and never calls the model to write", async () => {
  clearSearchCache();
  const runtime = researchRuntime();
  const { ctx } = fakeContext({ provider: "duckduckgo" }, runtime);
  const { chat, calls } = fakeChat(() => "should not be used for synthesis");
  const result = await deepResearch(
    { query: "offline topic", subQueries: ["one angle"], rounds: 1, synthesize: false },
    ctx, chat,
  );
  assert.equal(result.planSource, "caller");
  assert.equal(result.synthesis, "");
  assert.match(result.report, /## Evidence/);
  assert.match(result.report, /Shared Source/);
  assert.equal(calls.length, 0);
});

test("deep research falls back to the facet plan and evidence when the model fails", async () => {
  clearSearchCache();
  const runtime = researchRuntime();
  const { ctx } = fakeContext({ provider: "duckduckgo" }, runtime);
  const chat: DeepChatCaller = { async call() { throw new Error("no model bound"); } };
  const result = await deepResearch({ query: "fallback topic", rounds: 1 }, ctx, chat);
  assert.equal(result.planSource, "facets");
  assert.match(result.warnings.join("\n"), /Model planning failed \(no model bound\)/);
  assert.match(result.warnings.join("\n"), /Synthesis failed \(no model bound\)/);
  assert.equal(result.synthesis, "");
  assert.ok(result.sources.length > 0, "evidence still collected");
  assert.match(result.report, /nothing was invented/);
});

test("deep research refuses when Deep Research is off, and says so plainly", async () => {
  const { ctx } = fakeContext({ deepResearchEnabled: false });
  const result = await deepResearch({ query: "anything" }, ctx);
  assert.equal(result.success, false);
  assert.match(result.report, /turned off in Web Search settings/);
  assert.equal(result.sources.length, 0);
});

test("deep research fetch failures keep snippets and warn, fetch 0 fetches nothing", async () => {
  clearSearchCache();
  const runtime = researchRuntime();
  runtime.visitHandler = async () => { throw new Error("paywall"); };
  const { ctx } = fakeContext({ provider: "duckduckgo" }, runtime);
  const result = await deepResearch(
    { query: "walled topic", subQueries: ["angle"], rounds: 1, synthesize: false, fetchTopSources: 2 },
    ctx,
  );
  assert.ok(result.sources.every((s) => s.text === ""));
  assert.match(result.warnings.join("\n"), /Could not fetch full text/);
  assert.match(result.report, /snippet only/);

  clearSearchCache();
  const runtime2 = researchRuntime();
  const { ctx: ctx2 } = fakeContext({ provider: "duckduckgo" }, runtime2);
  await deepResearch(
    { query: "snippets topic", subQueries: ["angle"], rounds: 1, synthesize: false, fetchTopSources: 0 },
    ctx2,
  );
  // Search itself visits engine results pages (visit routing since 0.2.2);
  // fetch 0 must still fetch no source pages.
  assert.equal(runtime2.visits.filter((url) => url.includes("example.com")).length, 0);
});

test("deep research saves the report when asked and names the path", async () => {
  clearSearchCache();
  const dir = tempDir();
  const runtime = researchRuntime();
  const { ctx } = fakeContext({ provider: "duckduckgo" }, runtime);
  const deps = makeFileDeps(dir);
  const result = await deepResearch(
    { query: "Saved Topic!", subQueries: ["angle"], rounds: 1, synthesize: false, saveReport: true },
    ctx, undefined, deps,
  );
  assert.ok(result.savedReportPath);
  assert.ok(result.savedReportPath!.includes("deep_research_reports"));
  assert.ok(fs.existsSync(result.savedReportPath!));
  const saved = fs.readFileSync(result.savedReportPath!, "utf8");
  assert.match(saved, /# Deep research: Saved Topic!/);
  assert.ok(saved.includes(result.savedReportPath!), "saved copy names its own path");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("deep research options have no upper caps and function type validates", async () => {
  clearSearchCache();
  const runtime = researchRuntime();
  const { ctx } = fakeContext({ provider: "duckduckgo" }, runtime);
  const { chat, calls } = fakeChat((system) =>
    system.includes("plan") ? '["a","b","c","d","e","f","g","h","i","j","k","l","m","n"]' : "Answer [1].");
  const result = await deepResearch(
    { query: "clamp topic", rounds: 9, maxSubQueries: 99, maxSources: 2, functionType: "summary" },
    ctx, chat,
  );
  assert.equal(result.plan[0].length, 15, "main query plus every planned sub-query, no cap");
  assert.ok(result.sources.length <= 2);
  assert.ok(calls.every((c) => c.functionType === "SUMMARY"));
  assert.equal(parseDeepFunctionType("nonsense"), "CHAT");
  assert.equal(parseDeepFunctionType(" grep "), "GREP");
});

test("deep research settings round-trip and normalize without upper caps", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const config = defaultWebSearchConfig();
  config.deepMaxSubQueries = 4;
  config.deepRounds = 3;
  config.deepSynthesize = false;
  config.deepFunctionType = "SUMMARY";
  config.deepSaveReports = true;
  await saveWebSearchConfig(deps, config);
  const loaded = await loadWebSearchConfig(deps);
  assert.equal(loaded.deepMaxSubQueries, 4);
  assert.equal(loaded.deepRounds, 3);
  assert.equal(loaded.deepSynthesize, false);
  assert.equal(loaded.deepFunctionType, "SUMMARY");
  assert.equal(loaded.deepSaveReports, true);
  const clamped = normalizeWebSearchConfig({ deepRounds: 99, deepFetchTopSources: -5, deepFunctionType: "bogus" as never });
  assert.equal(clamped.deepRounds, 99);
  assert.equal(clamped.deepFetchTopSources, 0);
  assert.equal(clamped.deepFunctionType, "CHAT");
  assert.ok(fs.existsSync(path.join(dir, "web_search_config.json")));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("facet plan and query list parsing are deterministic", () => {
  assert.deepEqual(facetPlan("topic", 2), ["topic", "topic evidence", "topic latest developments"]);
  assert.deepEqual(parseQueryList('Here: ["one", "two", "one"] done', 5), ["one", "two"]);
  assert.deepEqual(parseQueryList("- first query\n2. second query", 5), ["first query", "second query"]);
});
