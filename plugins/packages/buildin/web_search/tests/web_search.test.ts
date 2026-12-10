import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  buildSearchChain,
  clearSearchCache,
  deepSearch,
  parseBingHtml,
  parseBraveHtml,
  parseDuckDuckGoHtml,
  parseGoogleHtml,
  parseRenderedSearchResults,
  renderSearchResults,
  renderWebSearch,
  searchWeb,
  webFetch,
  type WebSearchResult,
} from "../src/search.js";
import {
  defaultWebSearchConfig,
  loadWebSearchConfig,
  normalizeWebSearchConfig,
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
  assert.deepEqual(buildSearchChain(config, () => undefined, "auto"), ["duckduckgo", "bing", "brave", "google"]);
  assert.deepEqual(buildSearchChain(config, (name) => (name === "SERPER_API_KEY" ? "k" : undefined), "auto"),
    ["serper", "duckduckgo", "bing", "brave", "google"]);
  assert.deepEqual(buildSearchChain(config, () => undefined, "marginalia"),
    ["marginalia", "duckduckgo", "bing", "brave", "google"]);
  assert.deepEqual(buildSearchChain(config, () => undefined, "bing"), ["bing", "duckduckgo", "brave", "google"]);
});

test("config normalizes out-of-range values and unknown providers", () => {
  const config = normalizeWebSearchConfig({ provider: "nope", maxResults: 999, timeoutMs: 5, safeSearch: "weird", fallbackOrder: ["duckduckgo", "nope"], keys: { tavily: "  tvly-x ", nope: "y" } });
  assert.equal(config.provider, "auto");
  assert.equal(config.maxResults, 50);
  assert.equal(config.timeoutMs, 1000);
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
