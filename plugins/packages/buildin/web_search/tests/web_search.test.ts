import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  buildSearchChain,
  clearEngineErrors,
  clearSearchCache,
  deepSearch,
  explainKeyError,
  lastEngineErrors,
  parseBingHtml,
  parseBraveHtml,
  parseDuckDuckGoHtml,
  parseGoogleHtml,
  parseRenderedSearchResults,
  renderSearchResults,
  renderWebSearch,
  searchCacheStatus,
  searchWeb,
  testSearchProvider,
  unwrapBingRedirect,
  webFetch,
  type WebSearchResult,
} from "../src/search.js";
import {
  defaultWebSearchConfig,
  loadWebSearchConfig,
  maskApiKey,
  normalizeWebSearchConfig,
  parseFreshness,
  parseSafeSearchLevel,
  providerReadiness,
  resolveApiKey,
  saveWebSearchConfig,
} from "../src/config.js";
import { FakeRuntime, fakeContext, makeFileDeps, tempDir } from "./support/fake_runtime.js";

const DDG_HTML = `
<div class="results">
<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Ffirst&amp;rut=abc">First Title</a>
<a class="result__snippet" href="#">first snippet here</a>
<a class="result__a" href="https://example.org/second">Second Title</a>
<a class="result__snippet" href="#">second snippet here</a>
</div>`;

const BING_HTML = `
<li class="b_algo"><h2><a href="https://bing.example.com/one">Bing One</a></h2><p>bing snippet one</p></li>
<li class="b_algo"><h2><a href="https://bing.example.com/two">Bing Two</a></h2><p>bing snippet two</p></li>`;

const BRAVE_HTML = `
<div id="results">
<div class="snippet"><a href="https://search.example.com/a">Brave A</a><p class="snippet-description">brave snippet a</p></div>
<div class="snippet"><a href="https://search.example.com/b">Brave B</a><p class="snippet-description">brave snippet b</p></div>
</div><footer></footer>`;

const GOOGLE_HTML = `
<a href="/url?q=https://google.example.com/x&amp;sa=U"><h3>Google X</h3></a>
<a href="/url?q=https://google.example.com/y&amp;sa=U"><h3>Google Y</h3></a>`;

const TAVILY_BODY = JSON.stringify({
  results: [
    { title: "Tavily One", url: "https://tavily.example.com/1", content: "tavily snippet one", published_date: "2026-12-01" },
    { title: "Tavily Two", url: "https://tavily.example.com/2", content: "tavily snippet two", published_date: "2026-12-02" },
  ],
});

const TAVILY_ANSWER_BODY = JSON.stringify({
  answer: "The answer is 42.",
  results: [
    { title: "Tavily One", url: "https://tavily.example.com/1", content: "tavily snippet one", published_date: "2026-12-01" },
  ],
});

const MARGINALIA_BODY = JSON.stringify({
  results: [
    { title: "Marginalia One", url: "https://marginalia.example.com/1", description: "marginalia snippet one" },
  ],
});

const ZHIPU_BODY = JSON.stringify({
  search_result: [
    { title: "Zhipu One", link: "https://zhipu.example.com/1", content: "zhipu snippet one", publish_date: "2026-12-01" },
  ],
});

const SERPER_BODY = JSON.stringify({
  organic: [
    { title: "Serper One", link: "https://serper.example.com/1", snippet: "serper snippet", date: "Dec 1, 2026" },
  ],
});

test("DuckDuckGo HTML parser decodes redirect links and pairs snippets", () => {
  const results = parseDuckDuckGoHtml(DDG_HTML);
  assert.equal(results.length, 2);
  assert.equal(results[0].url, "https://example.com/first");
  assert.equal(results[0].title, "First Title");
  assert.equal(results[0].snippet, "first snippet here");
  assert.equal(results[1].url, "https://example.org/second");
});

test("Bing, Brave, and Google HTML parsers return title, URL, snippet", () => {
  const bing = parseBingHtml(BING_HTML);
  assert.equal(bing.length, 2);
  assert.equal(bing[0].title, "Bing One");
  assert.equal(bing[0].snippet, "bing snippet one");

  const brave = parseBraveHtml(BRAVE_HTML);
  assert.equal(brave.length, 2);
  assert.equal(brave[0].url, "https://search.example.com/a");
  assert.equal(brave[0].snippet, "brave snippet a");

  const google = parseGoogleHtml(GOOGLE_HTML);
  assert.equal(google.length, 2);
  assert.equal(google[0].url, "https://google.example.com/x");
  assert.equal(google[0].title, "Google X");
});

test("rendered results round-trip through the parser", () => {
  const results: WebSearchResult[] = [
    { title: "Alpha", url: "https://alpha.example.com", snippet: "alpha snip", date: "2026-12-01" },
    { title: "Beta", url: "https://beta.example.com", snippet: "beta snip" },
  ];
  const text = renderSearchResults("test query", results, ["tavily"]);
  assert.match(text, /1\. Alpha/);
  assert.match(text, /\[2026-12-01\] alpha snip/);
  assert.match(text, /via tavily/);
  const parsed = parseRenderedSearchResults(text);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1].url, "https://beta.example.com");
  assert.equal(renderSearchResults("q", [], ["x"]), 'No web search results found for "q". Try rephrasing the query.');
});

test("auto chain uses a keyed provider first when its key is set", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({}, undefined, { TAVILY_API_KEY: "tvly-test" });
  runtime.onHttpUrl("api.tavily.com/search", TAVILY_BODY);
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const outcome = await searchWeb({ query: "hello world" }, ctx);
  assert.equal(outcome.via[0], "tavily");
  assert.equal(outcome.results[0].title, "Tavily One");
  assert.equal(outcome.results[0].date, "2026-12-01");
  assert.equal(outcome.results[0].source, "tavily");
  assert.ok(outcome.results.length >= 2);
});

test("auto chain falls back to DuckDuckGo when no key is configured", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "auto" });
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const outcome = await searchWeb({ query: "hello world" }, ctx);
  assert.equal(outcome.results.length, 2);
  assert.deepEqual(outcome.via, ["duckduckgo"]);
  assert.equal(runtime.requests.filter((r) => r.url.includes("duckduckgo")).length, 1);
});

test("a failed keyed provider falls back to the next engine and records the error", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({}, undefined, { TAVILY_API_KEY: "tvly-bad" });
  runtime.onHttpUrl("api.tavily.com/search", JSON.stringify({ error: "invalid key" }), 401);
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const outcome = await searchWeb({ query: "hello world" }, ctx);
  assert.equal(outcome.results.length, 2);
  assert.deepEqual(outcome.via, ["duckduckgo"]);
  assert.match(outcome.errors.tavily, /401/);
});

test("a timed-out engine falls back instead of hanging the search", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ timeoutMs: 50 }, undefined, { TAVILY_API_KEY: "tvly-test" });
  runtime.onHttp(
    (r) => r.url.includes("api.tavily.com"),
    () => new Promise(() => {}),
  );
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const outcome = await searchWeb({ query: "hello world" }, ctx);
  assert.equal(outcome.results.length, 2);
  assert.deepEqual(outcome.via, ["duckduckgo"]);
  assert.match(outcome.errors.tavily, /timed out/);
});

test("empty results from every engine return a friendly message, not a crash", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "duckduckgo" });
  runtime.onHttpUrl("html.duckduckgo.com", "<html><body>nothing here</body></html>");
  runtime.onHttpUrl("bing.com/search", "<html></html>");
  runtime.onHttpUrl("search.brave.com", "<html></html>");
  runtime.onHttpUrl("google.com/search", "<html></html>");
  const text = await renderWebSearch({ query: "zzzqqq" }, ctx);
  assert.match(text, /found no results/);
  assert.match(text, /duckduckgo/);
});

test("cache serves the second identical search without a new request", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "duckduckgo", cacheEnabled: true, cacheTtlMs: 600000 });
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const ddgRequests = () => runtime.requests.filter((r) => r.url.includes("duckduckgo")).length;
  const first = await searchWeb({ query: "cached query" }, ctx);
  assert.equal(first.cached, false);
  assert.equal(ddgRequests(), 1);
  const second = await searchWeb({ query: "cached query" }, ctx);
  assert.equal(second.cached, true);
  assert.equal(second.results.length, 2);
  assert.equal(ddgRequests(), 1);
});

test("cache expiry re-searches after the TTL", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "duckduckgo", cacheEnabled: true, cacheTtlMs: 1000 });
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  await searchWeb({ query: "ttl query" }, ctx);
  runtime.clock += 2000;
  const second = await searchWeb({ query: "ttl query" }, ctx);
  assert.equal(second.cached, false);
  assert.equal(runtime.requests.filter((r) => r.url.includes("duckduckgo")).length, 2);
});

test("Serper parses Google-style organic results", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "serper" }, undefined, { SERPER_API_KEY: "serper-test" });
  runtime.onHttpUrl("google.serper.dev/search", SERPER_BODY);
  const outcome = await searchWeb({ query: "serper test" }, ctx);
  assert.equal(outcome.results.length, 1);
  assert.equal(outcome.results[0].url, "https://serper.example.com/1");
  assert.equal(outcome.via[0], "serper");
});

test("explicit provider order is honoured and dedupes by URL", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "duckduckgo" });
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  runtime.onHttpUrl("bing.com/search", BING_HTML.split("bing.example.com").join("example.com"));
  const outcome = await searchWeb({ query: "dup test", maxResults: 10 }, ctx);
  const urls = outcome.results.map((r) => r.url);
  assert.equal(new Set(urls).size, urls.length);
});

test("buildSearchChain puts configured keyed providers before keyless fallback", () => {
  const config = defaultWebSearchConfig();
  // Marginalia counts through its shared "public" key, so Auto tries it
  // before the keyless engines, last among the keyed providers.
  assert.deepEqual(buildSearchChain(config, () => undefined, "auto"), ["marginalia", "duckduckgo", "bing", "brave", "google"]);
  assert.deepEqual(buildSearchChain(config, (name) => (name === "SERPER_API_KEY" ? "k" : undefined), "auto"),
    ["serper", "marginalia", "duckduckgo", "bing", "brave", "google"]);
  assert.deepEqual(buildSearchChain(config, () => undefined, "marginalia"),
    ["marginalia", "duckduckgo", "bing", "brave", "google"]);
  assert.deepEqual(buildSearchChain(config, () => undefined, "bing"), ["bing", "duckduckgo", "brave", "google"]);
});

test("config normalizes out-of-range values and unknown providers", () => {
  const config = normalizeWebSearchConfig({ provider: "nope", maxResults: 999, timeoutMs: 5, safeSearch: "weird", fallbackOrder: ["duckduckgo", "nope"], keys: { tavily: "  tvly-x ", nope: "y" } });
  assert.equal(config.provider, "auto");
  assert.equal(config.maxResults, 999);
  assert.equal(config.timeoutMs, 5);
  assert.equal(config.safeSearch, "moderate");
  assert.deepEqual(config.fallbackOrder, ["duckduckgo"]);
  assert.deepEqual(config.keys, { tavily: "tvly-x" });
});

test("API keys resolve from settings first, then env vars, Marginalia falls back to public", () => {
  const config = defaultWebSearchConfig();
  config.keys.tavily = "from-settings";
  assert.equal(resolveApiKey(config, "tavily", () => "from-env"), "from-settings");
  assert.equal(resolveApiKey(config, "tavily", () => undefined), "from-settings");
  const empty = defaultWebSearchConfig();
  assert.equal(resolveApiKey(empty, "tavily", (name) => (name === "TAVILY_API_KEY" ? "from-env" : undefined)), "from-env");
  assert.equal(resolveApiKey(empty, "marginalia", () => undefined), "public");
  assert.equal(resolveApiKey(empty, "tavily", () => undefined), "");
});

test("config survives a save/load round-trip through the plugin config dir", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const config = defaultWebSearchConfig();
  config.provider = "tavily";
  config.keys.tavily = "tvly-roundtrip";
  config.maxResults = 5;
  await saveWebSearchConfig(deps, config);
  const loaded = await loadWebSearchConfig(deps);
  assert.equal(loaded.provider, "tavily");
  assert.equal(loaded.keys.tavily, "tvly-roundtrip");
  assert.equal(loaded.maxResults, 5);
  assert.ok(fs.existsSync(path.join(dir, "web_search_config.json")));
  const missing = await loadWebSearchConfig(makeFileDeps(tempDir()));
  assert.equal(missing.provider, "auto");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("deep_search merges sub-queries and dedupes", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "duckduckgo" });
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const text = await deepSearch({ query: "main", subQueries: ["sub one", "sub two"] }, ctx);
  assert.match(text, /Deep search results for "main"/);
  assert.match(text, /First Title/);
  const count = (text.match(/First Title/g) ?? []).length;
  assert.equal(count, 1);
});

test("deep_search refuses when Deep Research is turned off", async () => {
  const { ctx } = fakeContext({ deepResearchEnabled: false });
  const text = await deepSearch({ query: "main" }, ctx);
  assert.match(text, /turned off/);
});

test("web_fetch returns page text and visit key", async () => {
  const runtime = new FakeRuntime();
  runtime.visitHandler = async () => ({
    title: "Page Title",
    content: "Hello page content.",
    links: [],
    visitKey: "visit-123",
  });
  const { ctx } = fakeContext({}, runtime);
  const text = await webFetch("https://example.com/page", ctx);
  assert.match(text, /Page Title/);
  assert.match(text, /Hello page content/);
  assert.match(text, /visit-123/);
  assert.match(await webFetch("ftp://example.com", ctx), /needs an http/);
});

/* --- Dec 10, 2026: safe search save bug, key test, save status, Harness nuances --- */

test("safe search parses case-insensitively: 'Off' saves as off, not moderate", () => {
  assert.equal(parseSafeSearchLevel("Off"), "off");
  assert.equal(parseSafeSearchLevel("OFF"), "off");
  assert.equal(parseSafeSearchLevel(" off "), "off");
  assert.equal(parseSafeSearchLevel("Strict"), "strict");
  assert.equal(parseSafeSearchLevel("Moderate"), "moderate");
  assert.equal(parseSafeSearchLevel("nonsense"), "moderate");
  assert.equal(parseSafeSearchLevel(undefined), "moderate");
  // The exact bug: normalize used to coerce "Off" to "moderate".
  assert.equal(normalizeWebSearchConfig({ safeSearch: "Off" as never }).safeSearch, "off");
  assert.equal(normalizeWebSearchConfig({ safeSearch: "STRICT" as never }).safeSearch, "strict");
});

test("freshness parses case-insensitively, invalid values become empty", () => {
  assert.equal(parseFreshness("Day"), "day");
  assert.equal(parseFreshness("WEEK"), "week");
  assert.equal(parseFreshness("Month"), "month");
  assert.equal(parseFreshness("Year"), "year");
  assert.equal(parseFreshness("nope"), "");
  assert.equal(normalizeWebSearchConfig({ freshness: "Day" as never }).freshness, "day");
});

test("every field survives a save/load round-trip, including safe search off and disabled providers", async () => {
  const dir = tempDir();
  const deps = makeFileDeps(dir);
  const config = defaultWebSearchConfig();
  config.provider = "brave_api";
  config.keys.brave_api = "fake-brave-key-for-test-only";
  config.keys.tavily = "fake-tavily-key-for-test-only";
  config.maxResults = 25;
  config.timeoutMs = 30000;
  config.safeSearch = "off";
  config.region = "us";
  config.language = "en";
  config.freshness = "week";
  config.fallbackOrder = ["google", "google", "duckduckgo", "not-a-provider"];
  config.disabledProviders = ["serper", "serper"];
  config.cacheEnabled = false;
  config.cacheTtlMs = 300000;
  config.deepResearchEnabled = false;
  config.includeRawContent = true;
  await saveWebSearchConfig(deps, config);
  const loaded = await loadWebSearchConfig(deps);
  assert.equal(loaded.provider, "brave_api");
  assert.equal(loaded.keys.brave_api, "fake-brave-key-for-test-only");
  assert.equal(loaded.keys.tavily, "fake-tavily-key-for-test-only");
  assert.equal(loaded.maxResults, 25);
  assert.equal(loaded.timeoutMs, 30000);
  assert.equal(loaded.safeSearch, "off");
  assert.equal(loaded.region, "us");
  assert.equal(loaded.language, "en");
  assert.equal(loaded.freshness, "week");
  assert.deepEqual(loaded.fallbackOrder, ["google", "duckduckgo"]);
  assert.deepEqual(loaded.disabledProviders, ["serper"]);
  assert.equal(loaded.cacheEnabled, false);
  assert.equal(loaded.cacheTtlMs, 300000);
  assert.equal(loaded.deepResearchEnabled, false);
  assert.equal(loaded.includeRawContent, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("disabled providers never enter any search chain", () => {
  const config = defaultWebSearchConfig();
  config.keys.tavily = "fake-key";
  config.keys.brave_api = "fake-key";
  config.disabledProviders = ["tavily"];
  const chain = buildSearchChain(config, () => undefined);
  assert.ok(!chain.includes("tavily"));
  assert.ok(chain.includes("brave_api"));
  // An explicitly requested disabled provider falls back to the fallback order.
  const explicit = buildSearchChain(config, () => undefined, "tavily");
  assert.ok(!explicit.includes("tavily"));
});

test("readiness matches Harness: off, free, keys, shared, needs key", () => {
  const config = defaultWebSearchConfig();
  config.keys.tavily = "fake-key";
  config.disabledProviders = ["serper"];
  assert.equal(providerReadiness(config, "tavily", () => undefined), "keys");
  assert.equal(providerReadiness(config, "serper", () => undefined), "off");
  assert.equal(providerReadiness(config, "duckduckgo", () => undefined), "free");
  assert.equal(providerReadiness(config, "marginalia", () => undefined), "shared");
  assert.equal(providerReadiness(config, "exa", () => undefined), "needs_key");
});

test("key test succeeds with one real result and never shows the key", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ keys: { tavily: "fake-tavily-key" } });
  runtime.onHttpUrl("api.tavily.com/search", TAVILY_BODY);
  const result = await testSearchProvider("tavily", ctx);
  assert.equal(result.ok, true);
  assert.equal(result.resultCount, 1);
  assert.equal(result.keyConfigured, true);
  assert.ok(!JSON.stringify(result).includes("fake-tavily-key"));
});

test("key test fails fast with no key, and for a turned-off provider", async () => {
  clearSearchCache();
  const { ctx } = fakeContext({});
  const noKey = await testSearchProvider("tavily", ctx);
  assert.equal(noKey.ok, false);
  assert.match(noKey.error ?? "", /no API key/);
  const { ctx: ctx2 } = fakeContext({ disabledProviders: ["tavily"], keys: { tavily: "fake-key" } });
  const off = await testSearchProvider("tavily", ctx2);
  assert.equal(off.ok, false);
  assert.match(off.error ?? "", /turned off/);
});

test("key test explains a rejected key and a rate limit in plain language", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ keys: { tavily: "fake-bad-key" } });
  runtime.onHttpUrl("api.tavily.com/search", JSON.stringify({ error: "invalid key" }), 401);
  const result = await testSearchProvider("tavily", ctx);
  assert.equal(result.ok, false);
  assert.match(result.error ?? "", /rejected this key/);
  assert.ok(!JSON.stringify(result).includes("fake-bad-key"));

  assert.match(explainKeyError("Tavily", 401, '{"message":"invalid api key"}'), /rejected this key.*invalid api key/);
  assert.match(explainKeyError("Tavily", 429, "{}", "120"), /rate limiting.*120 seconds/);
  assert.match(explainKeyError("Tavily", 402, '{"error":"out of credits"}'), /no credits left/);
  assert.match(explainKeyError("Tavily", 500, '{"detail":"boom"}'), /HTTP 500: boom/);
});

test("keyless test runs a real search, no key needed", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "duckduckgo" });
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const result = await testSearchProvider("duckduckgo", ctx);
  assert.equal(result.ok, true);
  assert.equal(result.resultCount, 1);
});

test("changing safe search does not return the old cached results", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "duckduckgo", safeSearch: "moderate" });
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const first = await searchWeb({ query: "cache safe search" }, ctx);
  assert.equal(first.results.length, 2);
  assert.equal(runtime.requests.filter((r) => r.url.includes("duckduckgo")).length, 1);
  const ctx2 = fakeContext({ provider: "duckduckgo", safeSearch: "off" }, runtime).ctx;
  const second = await searchWeb({ query: "cache safe search" }, ctx2);
  assert.equal(second.results.length, 2);
  const ddgRequests = runtime.requests.filter((r) => r.url.includes("duckduckgo"));
  assert.equal(ddgRequests.length, 2);
  assert.ok(ddgRequests[1].url.includes("kp=-2"));
});

test("Tavily gets a time_range for freshness, Google defaults to en/us (Operit 1)", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ freshness: "week", keys: { tavily: "fake-key" } });
  let tavilyBody = "";
  runtime.onHttp((r) => r.url.includes("api.tavily.com"), (r) => { tavilyBody = r.body ?? ""; return { status: 200, body: TAVILY_BODY, ok: true }; });
  await searchWeb({ query: "freshness check", provider: "tavily" }, ctx);
  assert.match(tavilyBody, /"time_range":"week"/);

  clearSearchCache();
  const { ctx: ctx2, runtime: runtime2 } = fakeContext({ provider: "google" });
  runtime2.onHttpUrl("google.com/search", GOOGLE_HTML);
  await searchWeb({ query: "google defaults" }, ctx2);
  assert.ok(runtime2.requests[0].url.includes("hl=en"));
  assert.ok(runtime2.requests[0].url.includes("gl=us"));
});

test("maskApiKey never reveals more than the last four characters", () => {
  assert.equal(maskApiKey(""), "(none)");
  assert.equal(maskApiKey("fake-tavily-key-for-test"), "…test");
  assert.ok(!maskApiKey("fake-tavily-key-for-test").includes("fake"));
});

/* --- Dec 10, 2026: Marginalia shared key in Auto, Tavily options, Zhipu options --- */

test("Auto includes Marginalia through its shared key, unless it is disabled", async () => {
  clearSearchCache();
  const config = defaultWebSearchConfig();
  assert.deepEqual(buildSearchChain(config, () => undefined, "auto"), ["marginalia", "duckduckgo", "bing", "brave", "google"]);
  const disabled = defaultWebSearchConfig();
  disabled.disabledProviders = ["marginalia"];
  assert.deepEqual(buildSearchChain(disabled, () => undefined, "auto"), ["duckduckgo", "bing", "brave", "google"]);

  const { ctx, runtime } = fakeContext({});
  runtime.onHttpUrl("api2.marginalia-search.com", MARGINALIA_BODY);
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const outcome = await searchWeb({ query: "small site essays" }, ctx);
  assert.equal(outcome.via[0], "marginalia");
  assert.equal(outcome.results[0].title, "Marginalia One");
  assert.equal(outcome.results[0].source, "marginalia");
  const marginaliaRequest = runtime.requests.find((r) => r.url.includes("marginalia-search.com"));
  assert.ok(marginaliaRequest);
  assert.equal(marginaliaRequest!.headers?.["API-Key"], "public");
});

test("Tavily per-call options are sent, and its answer is rendered", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ keys: { tavily: "fake-tavily-key" } });
  let tavilyBody = "";
  runtime.onHttp((r) => r.url.includes("api.tavily.com"), (r) => { tavilyBody = r.body ?? ""; return { status: 200, body: TAVILY_ANSWER_BODY, ok: true }; });
  const text = await renderWebSearch({
    query: "tavily options",
    provider: "tavily",
    searchDepth: "advanced",
    topic: "news",
    days: 7,
    includeImages: true,
    includeRawContent: true,
    includeDomains: ["example.com"],
    excludeDomains: ["bad.example.com"],
    includeAnswer: true,
  }, ctx);
  const sent = JSON.parse(tavilyBody);
  assert.equal(sent.search_depth, "advanced");
  assert.equal(sent.topic, "news");
  assert.equal(sent.days, 7);
  assert.equal(sent.include_images, true);
  assert.equal(sent.include_raw_content, true);
  assert.deepEqual(sent.include_domains, ["example.com"]);
  assert.deepEqual(sent.exclude_domains, ["bad.example.com"]);
  assert.equal(sent.include_answer, true);
  assert.match(text, /Answer: The answer is 42\./);
  assert.match(text, /Tavily One/);
});

test("Tavily defaults match upstream when no options are passed", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ keys: { tavily: "fake-tavily-key" } });
  let tavilyBody = "";
  runtime.onHttp((r) => r.url.includes("api.tavily.com"), (r) => { tavilyBody = r.body ?? ""; return { status: 200, body: TAVILY_BODY, ok: true }; });
  const outcome = await searchWeb({ query: "tavily defaults", provider: "tavily" }, ctx);
  const sent = JSON.parse(tavilyBody);
  assert.equal(sent.search_depth, "basic");
  assert.equal(sent.topic, "general");
  assert.equal(sent.include_images, false);
  assert.equal(sent.include_raw_content, false);
  assert.equal(sent.include_answer, false);
  assert.equal("days" in sent, false);
  assert.equal("include_domains" in sent, false);
  assert.equal("exclude_domains" in sent, false);
  assert.equal(outcome.answer, undefined);
});

test("Zhipu engine and content size are per-call, with upstream defaults", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({}, undefined, { ZHIPU_SEARCH_API_KEY: "fake-zhipu-key" });
  let zhipuBody = "";
  runtime.onHttp((r) => r.url.includes("open.bigmodel.cn"), (r) => { zhipuBody = r.body ?? ""; return { status: 200, body: ZHIPU_BODY, ok: true }; });
  const outcome = await searchWeb({ query: "zhipu options", provider: "zhipu", engine: "search_pro_sogou", contentSize: "high" }, ctx);
  let sent = JSON.parse(zhipuBody);
  assert.equal(sent.search_engine, "search_pro_sogou");
  assert.equal(sent.content_size, "high");
  assert.equal(outcome.results[0].title, "Zhipu One");
  assert.equal(outcome.via[0], "zhipu");

  clearSearchCache();
  const { ctx: ctx2, runtime: runtime2 } = fakeContext({}, undefined, { ZHIPU_SEARCH_API_KEY: "fake-zhipu-key" });
  runtime2.onHttp((r) => r.url.includes("open.bigmodel.cn"), (r) => { zhipuBody = r.body ?? ""; return { status: 200, body: ZHIPU_BODY, ok: true }; });
  await searchWeb({ query: "zhipu defaults", provider: "zhipu" }, ctx2);
  sent = JSON.parse(zhipuBody);
  assert.equal(sent.search_engine, "search_std");
  assert.equal(sent.content_size, "medium");
});

test("Zhipu falls back to DEFAULT_API_KEY and honours a per-call api_key", async () => {
  const empty = defaultWebSearchConfig();
  assert.equal(resolveApiKey(empty, "zhipu", (name) => (name === "DEFAULT_API_KEY" ? "from-default" : undefined)), "from-default");
  assert.equal(resolveApiKey(empty, "zhipu", (name) => (name === "ZHIPU_SEARCH_API_KEY" ? "from-search-key" : name === "DEFAULT_API_KEY" ? "from-default" : undefined)), "from-search-key");

  clearSearchCache();
  const { ctx, runtime } = fakeContext({});
  let auth = "";
  runtime.onHttp((r) => r.url.includes("open.bigmodel.cn"), (r) => { auth = r.headers?.Authorization ?? ""; return { status: 200, body: ZHIPU_BODY, ok: true }; });
  const outcome = await searchWeb({ query: "zhipu per-call key", provider: "zhipu", apiKey: "per-call-key" }, ctx);
  assert.equal(auth, "Bearer per-call-key");
  assert.equal(outcome.results.length, 1);
  assert.equal(outcome.via[0], "zhipu");
});

/* --- Dec 17, 2026: Bing ck/a unwrap, last engine errors, cache status, packaging guard --- */

// Real-shaped Bing redirect: u=a1 plus base64url of the target, padding omitted.
const BING_CK_WIKIPEDIA = "https://www.bing.com/ck/a?!&&p=0123456789abcdef&u=a1aHR0cHM6Ly9lbi53aWtpcGVkaWEub3JnL3dpa2kvT3Blcml0&ntb=1";
const BING_CK_EXAMPLE = "https://www.bing.com/ck/a?!&&p=fedcba9876543210&u=a1aHR0cHM6Ly9leGFtcGxlLmNvbS9wYXRoP3E9aGVsbG8gd29ybGQmeD0x&ntb=1";

test("unwrapBingRedirect decodes ck/a targets and leaves other URLs alone", () => {
  assert.equal(unwrapBingRedirect(BING_CK_WIKIPEDIA), "https://en.wikipedia.org/wiki/Operit");
  // HTML-escaped ampersands, as they appear in raw Bing markup.
  assert.equal(unwrapBingRedirect(BING_CK_EXAMPLE.replace(/&/g, "&amp;")), "https://example.com/path?q=hello world&x=1");
  // Base64url alphabet and UTF-8 targets.
  assert.equal(
    unwrapBingRedirect("https://www.bing.com/ck/a?u=a1aHR0cHM6Ly9leGFtcGxlLm9yZy_DvG7Dr2NvZGU&ntb=1"),
    "https://example.org/ünïcode",
  );
  // Non-redirect URLs pass through unchanged, Bing included.
  assert.equal(unwrapBingRedirect("https://example.com/page"), "https://example.com/page");
  assert.equal(unwrapBingRedirect("https://www.bing.com/search?q=test"), "https://www.bing.com/search?q=test");
  // Undecodable or target-less ck/a links return null so callers drop them.
  assert.equal(unwrapBingRedirect("https://www.bing.com/ck/a?u=a1!!!not-base64!!!&ntb=1"), null);
  assert.equal(unwrapBingRedirect("https://www.bing.com/ck/a?p=abc&ntb=1"), null);
});

test("Bing HTML parser unwraps ck/a hrefs and drops undecodable ones", () => {
  const html = `
<li class="b_algo"><h2><a href="${BING_CK_WIKIPEDIA.replace(/&/g, "&amp;")}">Operit Wiki</a></h2><p>wiki snippet</p></li>
<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?u=a1!!!&amp;ntb=1">Broken</a></h2><p>broken snippet</p></li>
<li class="b_algo"><h2><a href="https://direct.example.com/page">Direct</a></h2><p>direct snippet</p></li>`;
  const results = parseBingHtml(html);
  assert.deepEqual(results.map((r) => r.url), ["https://en.wikipedia.org/wiki/Operit", "https://direct.example.com/page"]);
  assert.equal(results[0].title, "Operit Wiki");
});

test("Bing visit results unwrap ck/a instead of falling back to raw HTTP", async () => {
  clearSearchCache();
  clearEngineErrors();
  const { ctx, runtime } = fakeContext({ provider: "bing" });
  runtime.visitHandler = async () => ({
    title: "bing - Search",
    content: "Operit Wiki wiki snippet text. Example Page example snippet text.",
    links: [
      { text: "Images", url: "https://www.bing.com/images/search?q=operit" },
      { text: "Operit Wiki", url: BING_CK_WIKIPEDIA },
      { text: "Example Page", url: BING_CK_EXAMPLE },
    ],
  });
  const outcome = await searchWeb({ query: "operit", maxResults: 2 }, ctx);
  assert.deepEqual(outcome.via, ["bing"]);
  assert.deepEqual(outcome.results.map((r) => r.url), [
    "https://en.wikipedia.org/wiki/Operit",
    "https://example.com/path?q=hello world&x=1",
  ]);
  assert.equal(runtime.visits.length, 1);
  assert.equal(runtime.requests.length, 0);
});

test("fallback line names the failed engine and status keeps its last error", async () => {
  clearSearchCache();
  clearEngineErrors();
  const { ctx, runtime } = fakeContext({}, undefined, { TAVILY_API_KEY: "tvly-test-key" });
  runtime.onHttpUrl("api.tavily.com/search", JSON.stringify({ error: "invalid key" }), 401);
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  const text = await renderWebSearch({ query: "fallback check", maxResults: 2 }, ctx);
  assert.match(text, /\(via duckduckgo\)/);
  assert.match(text, /\[fallback: tavily: .*401.*\]/);
  const records = lastEngineErrors();
  const tavily = records.find((record) => record.engine === "tavily");
  if (!tavily) {
    throw new Error("expected a tavily record in lastEngineErrors()");
  }
  assert.match(tavily.message, /401/);
  assert.equal(tavily.at, runtime.clock);
  assert.ok(!tavily.message.includes("tvly-test-key"));
});

test("cache status reports entries and age, and clears with the cache", async () => {
  clearSearchCache();
  const { ctx, runtime } = fakeContext({ provider: "duckduckgo", cacheEnabled: true, cacheTtlMs: 600000 });
  runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
  assert.deepEqual(searchCacheStatus(), { entries: 0, oldestAt: null, newestAt: null });
  await searchWeb({ query: "cache status query" }, ctx);
  const status = searchCacheStatus();
  assert.equal(status.entries, 1);
  assert.equal(status.newestAt, runtime.clock);
  assert.equal(status.oldestAt, runtime.clock);
  clearSearchCache();
  assert.equal(searchCacheStatus().entries, 0);
});

test("packaging guard: manifest entries and compiled output match the TypeScript source", () => {
  // Find the package root from the working directory (CI runs this suite
  // with the package dir as cwd; walking up keeps local runs honest too).
  let root = process.cwd();
  for (let depth = 0; depth < 6; depth++) {
    const manifestPath = path.join(root, "manifest.json");
    if (fs.existsSync(manifestPath) && fs.readFileSync(manifestPath, "utf8").includes("com.operit.web_search")) break;
    root = path.dirname(root);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  assert.equal(manifest.main, "dist/main.js");
  assert.equal(manifest.subpackages[0].entry, "dist/packages/web_search_tools.js");
  const tsconfig = JSON.parse(fs.readFileSync(path.join(root, "tsconfig.json"), "utf8"));
  assert.equal(tsconfig.compilerOptions.outDir, "./dist");
  assert.equal(tsconfig.compilerOptions.rootDir, "./src");
  // The tracked tests-dist copy is what CI executes for this package, and CI
  // does not recompile it. Every exported function in src/search.ts must be
  // present in the compiled copy, or the suite is testing stale code and
  // this fails loudly instead of passing on an old bundle.
  const source = fs.readFileSync(path.join(root, "src", "search.ts"), "utf8");
  const compiled = fs.readFileSync(path.join(root, "tests-dist", "src", "search.js"), "utf8");
  const exported = [...source.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]);
  assert.ok(exported.length > 10);
  for (const name of exported) {
    assert.ok(compiled.includes(name), `tests-dist/src/search.js is stale: missing ${name}. Recompile with tsc -p tsconfig.tests.json`);
  }
  // When dist exists (the APK packaging step and the CI node shard compile
  // it from src), it must carry the current source too.
  const distSearch = path.join(root, "dist", "search.js");
  if (fs.existsSync(distSearch)) {
    const dist = fs.readFileSync(distSearch, "utf8");
    for (const name of exported) {
      assert.ok(dist.includes(name), `dist/search.js is stale: missing ${name}. Recompile with tsc -p tsconfig.json`);
    }
  }
});
