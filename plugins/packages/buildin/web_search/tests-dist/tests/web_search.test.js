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
const config_js_1 = require("../src/config.js");
const fake_runtime_js_1 = require("./support/fake_runtime.js");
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
(0, node_test_1.test)("DuckDuckGo HTML parser decodes redirect links and pairs snippets", () => {
    const results = (0, search_js_1.parseDuckDuckGoHtml)(DDG_HTML);
    strict_1.default.equal(results.length, 2);
    strict_1.default.equal(results[0].url, "https://example.com/first");
    strict_1.default.equal(results[0].title, "First Title");
    strict_1.default.equal(results[0].snippet, "first snippet here");
    strict_1.default.equal(results[1].url, "https://example.org/second");
});
(0, node_test_1.test)("Bing, Brave, and Google HTML parsers return title, URL, snippet", () => {
    const bing = (0, search_js_1.parseBingHtml)(BING_HTML);
    strict_1.default.equal(bing.length, 2);
    strict_1.default.equal(bing[0].title, "Bing One");
    strict_1.default.equal(bing[0].snippet, "bing snippet one");
    const brave = (0, search_js_1.parseBraveHtml)(BRAVE_HTML);
    strict_1.default.equal(brave.length, 2);
    strict_1.default.equal(brave[0].url, "https://search.example.com/a");
    strict_1.default.equal(brave[0].snippet, "brave snippet a");
    const google = (0, search_js_1.parseGoogleHtml)(GOOGLE_HTML);
    strict_1.default.equal(google.length, 2);
    strict_1.default.equal(google[0].url, "https://google.example.com/x");
    strict_1.default.equal(google[0].title, "Google X");
});
(0, node_test_1.test)("rendered results round-trip through the parser", () => {
    const results = [
        { title: "Alpha", url: "https://alpha.example.com", snippet: "alpha snip", date: "2026-12-01" },
        { title: "Beta", url: "https://beta.example.com", snippet: "beta snip" },
    ];
    const text = (0, search_js_1.renderSearchResults)("test query", results, ["tavily"]);
    strict_1.default.match(text, /1\. Alpha/);
    strict_1.default.match(text, /\[2026-12-01\] alpha snip/);
    strict_1.default.match(text, /via tavily/);
    const parsed = (0, search_js_1.parseRenderedSearchResults)(text);
    strict_1.default.equal(parsed.length, 2);
    strict_1.default.equal(parsed[1].url, "https://beta.example.com");
    strict_1.default.equal((0, search_js_1.renderSearchResults)("q", [], ["x"]), 'No web search results found for "q". Try rephrasing the query.');
});
(0, node_test_1.test)("auto chain uses a keyed provider first when its key is set", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({}, undefined, { TAVILY_API_KEY: "tvly-test" });
    runtime.onHttpUrl("api.tavily.com/search", TAVILY_BODY);
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const outcome = await (0, search_js_1.searchWeb)({ query: "hello world" }, ctx);
    strict_1.default.equal(outcome.via[0], "tavily");
    strict_1.default.equal(outcome.results[0].title, "Tavily One");
    strict_1.default.equal(outcome.results[0].date, "2026-12-01");
    strict_1.default.equal(outcome.results[0].source, "tavily");
    strict_1.default.ok(outcome.results.length >= 2);
});
(0, node_test_1.test)("auto chain falls back to DuckDuckGo when no key is configured", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "auto" });
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const outcome = await (0, search_js_1.searchWeb)({ query: "hello world" }, ctx);
    strict_1.default.equal(outcome.results.length, 2);
    strict_1.default.deepEqual(outcome.via, ["duckduckgo"]);
    strict_1.default.equal(runtime.requests.filter((r) => r.url.includes("duckduckgo")).length, 1);
});
(0, node_test_1.test)("a failed keyed provider falls back to the next engine and records the error", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({}, undefined, { TAVILY_API_KEY: "tvly-bad" });
    runtime.onHttpUrl("api.tavily.com/search", JSON.stringify({ error: "invalid key" }), 401);
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const outcome = await (0, search_js_1.searchWeb)({ query: "hello world" }, ctx);
    strict_1.default.equal(outcome.results.length, 2);
    strict_1.default.deepEqual(outcome.via, ["duckduckgo"]);
    strict_1.default.match(outcome.errors.tavily, /401/);
});
(0, node_test_1.test)("a timed-out engine falls back instead of hanging the search", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ timeoutMs: 50 }, undefined, { TAVILY_API_KEY: "tvly-test" });
    runtime.onHttp((r) => r.url.includes("api.tavily.com"), () => new Promise(() => { }));
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const outcome = await (0, search_js_1.searchWeb)({ query: "hello world" }, ctx);
    strict_1.default.equal(outcome.results.length, 2);
    strict_1.default.deepEqual(outcome.via, ["duckduckgo"]);
    strict_1.default.match(outcome.errors.tavily, /timed out/);
});
(0, node_test_1.test)("empty results from every engine return a friendly message, not a crash", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" });
    runtime.onHttpUrl("html.duckduckgo.com", "<html><body>nothing here</body></html>");
    runtime.onHttpUrl("bing.com/search", "<html></html>");
    runtime.onHttpUrl("search.brave.com", "<html></html>");
    runtime.onHttpUrl("google.com/search", "<html></html>");
    const text = await (0, search_js_1.renderWebSearch)({ query: "zzzqqq" }, ctx);
    strict_1.default.match(text, /found no results/);
    strict_1.default.match(text, /duckduckgo/);
});
(0, node_test_1.test)("cache serves the second identical search without a new request", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo", cacheEnabled: true, cacheTtlMs: 600000 });
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const ddgRequests = () => runtime.requests.filter((r) => r.url.includes("duckduckgo")).length;
    const first = await (0, search_js_1.searchWeb)({ query: "cached query" }, ctx);
    strict_1.default.equal(first.cached, false);
    strict_1.default.equal(ddgRequests(), 1);
    const second = await (0, search_js_1.searchWeb)({ query: "cached query" }, ctx);
    strict_1.default.equal(second.cached, true);
    strict_1.default.equal(second.results.length, 2);
    strict_1.default.equal(ddgRequests(), 1);
});
(0, node_test_1.test)("cache expiry re-searches after the TTL", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo", cacheEnabled: true, cacheTtlMs: 1000 });
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    await (0, search_js_1.searchWeb)({ query: "ttl query" }, ctx);
    runtime.clock += 2000;
    const second = await (0, search_js_1.searchWeb)({ query: "ttl query" }, ctx);
    strict_1.default.equal(second.cached, false);
    strict_1.default.equal(runtime.requests.filter((r) => r.url.includes("duckduckgo")).length, 2);
});
(0, node_test_1.test)("Serper parses Google-style organic results", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "serper" }, undefined, { SERPER_API_KEY: "serper-test" });
    runtime.onHttpUrl("google.serper.dev/search", SERPER_BODY);
    const outcome = await (0, search_js_1.searchWeb)({ query: "serper test" }, ctx);
    strict_1.default.equal(outcome.results.length, 1);
    strict_1.default.equal(outcome.results[0].url, "https://serper.example.com/1");
    strict_1.default.equal(outcome.via[0], "serper");
});
(0, node_test_1.test)("explicit provider order is honoured and dedupes by URL", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" });
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    runtime.onHttpUrl("bing.com/search", BING_HTML.split("bing.example.com").join("example.com"));
    const outcome = await (0, search_js_1.searchWeb)({ query: "dup test", maxResults: 10 }, ctx);
    const urls = outcome.results.map((r) => r.url);
    strict_1.default.equal(new Set(urls).size, urls.length);
});
(0, node_test_1.test)("buildSearchChain puts configured keyed providers before keyless fallback", () => {
    const config = (0, config_js_1.defaultWebSearchConfig)();
    // Marginalia counts through its shared "public" key, so Auto tries it
    // before the keyless engines, last among the keyed providers.
    strict_1.default.deepEqual((0, search_js_1.buildSearchChain)(config, () => undefined, "auto"), ["marginalia", "duckduckgo", "bing", "brave", "google"]);
    strict_1.default.deepEqual((0, search_js_1.buildSearchChain)(config, (name) => (name === "SERPER_API_KEY" ? "k" : undefined), "auto"), ["serper", "marginalia", "duckduckgo", "bing", "brave", "google"]);
    strict_1.default.deepEqual((0, search_js_1.buildSearchChain)(config, () => undefined, "marginalia"), ["marginalia", "duckduckgo", "bing", "brave", "google"]);
    strict_1.default.deepEqual((0, search_js_1.buildSearchChain)(config, () => undefined, "bing"), ["bing", "duckduckgo", "brave", "google"]);
});
(0, node_test_1.test)("config normalizes out-of-range values and unknown providers", () => {
    const config = (0, config_js_1.normalizeWebSearchConfig)({ provider: "nope", maxResults: 999, timeoutMs: 5, safeSearch: "weird", fallbackOrder: ["duckduckgo", "nope"], keys: { tavily: "  tvly-x ", nope: "y" } });
    strict_1.default.equal(config.provider, "auto");
    strict_1.default.equal(config.maxResults, 999);
    strict_1.default.equal(config.timeoutMs, 5);
    strict_1.default.equal(config.safeSearch, "moderate");
    strict_1.default.deepEqual(config.fallbackOrder, ["duckduckgo"]);
    strict_1.default.deepEqual(config.keys, { tavily: "tvly-x" });
});
(0, node_test_1.test)("API keys resolve from settings first, then env vars, Marginalia falls back to public", () => {
    const config = (0, config_js_1.defaultWebSearchConfig)();
    config.keys.tavily = "from-settings";
    strict_1.default.equal((0, config_js_1.resolveApiKey)(config, "tavily", () => "from-env"), "from-settings");
    strict_1.default.equal((0, config_js_1.resolveApiKey)(config, "tavily", () => undefined), "from-settings");
    const empty = (0, config_js_1.defaultWebSearchConfig)();
    strict_1.default.equal((0, config_js_1.resolveApiKey)(empty, "tavily", (name) => (name === "TAVILY_API_KEY" ? "from-env" : undefined)), "from-env");
    strict_1.default.equal((0, config_js_1.resolveApiKey)(empty, "marginalia", () => undefined), "public");
    strict_1.default.equal((0, config_js_1.resolveApiKey)(empty, "tavily", () => undefined), "");
});
(0, node_test_1.test)("config survives a save/load round-trip through the plugin config dir", async () => {
    const dir = (0, fake_runtime_js_1.tempDir)();
    const deps = (0, fake_runtime_js_1.makeFileDeps)(dir);
    const config = (0, config_js_1.defaultWebSearchConfig)();
    config.provider = "tavily";
    config.keys.tavily = "tvly-roundtrip";
    config.maxResults = 5;
    await (0, config_js_1.saveWebSearchConfig)(deps, config);
    const loaded = await (0, config_js_1.loadWebSearchConfig)(deps);
    strict_1.default.equal(loaded.provider, "tavily");
    strict_1.default.equal(loaded.keys.tavily, "tvly-roundtrip");
    strict_1.default.equal(loaded.maxResults, 5);
    strict_1.default.ok(node_fs_1.default.existsSync(node_path_1.default.join(dir, "web_search_config.json")));
    const missing = await (0, config_js_1.loadWebSearchConfig)((0, fake_runtime_js_1.makeFileDeps)((0, fake_runtime_js_1.tempDir)()));
    strict_1.default.equal(missing.provider, "auto");
    node_fs_1.default.rmSync(dir, { recursive: true, force: true });
});
(0, node_test_1.test)("deep_search merges sub-queries and dedupes", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" });
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const text = await (0, search_js_1.deepSearch)({ query: "main", subQueries: ["sub one", "sub two"] }, ctx);
    strict_1.default.match(text, /Deep search results for "main"/);
    strict_1.default.match(text, /First Title/);
    const count = (text.match(/First Title/g) ?? []).length;
    strict_1.default.equal(count, 1);
});
(0, node_test_1.test)("deep_search refuses when Deep Research is turned off", async () => {
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({ deepResearchEnabled: false });
    const text = await (0, search_js_1.deepSearch)({ query: "main" }, ctx);
    strict_1.default.match(text, /turned off/);
});
(0, node_test_1.test)("web_fetch returns page text and visit key", async () => {
    const runtime = new fake_runtime_js_1.FakeRuntime();
    runtime.visitHandler = async () => ({
        title: "Page Title",
        content: "Hello page content.",
        links: [],
        visitKey: "visit-123",
    });
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({}, runtime);
    const text = await (0, search_js_1.webFetch)("https://example.com/page", ctx);
    strict_1.default.match(text, /Page Title/);
    strict_1.default.match(text, /Hello page content/);
    strict_1.default.match(text, /visit-123/);
    strict_1.default.match(await (0, search_js_1.webFetch)("ftp://example.com", ctx), /needs an http/);
});
/* --- Dec 10, 2026: safe search save bug, key test, save status, Harness nuances --- */
(0, node_test_1.test)("safe search parses case-insensitively: 'Off' saves as off, not moderate", () => {
    strict_1.default.equal((0, config_js_1.parseSafeSearchLevel)("Off"), "off");
    strict_1.default.equal((0, config_js_1.parseSafeSearchLevel)("OFF"), "off");
    strict_1.default.equal((0, config_js_1.parseSafeSearchLevel)(" off "), "off");
    strict_1.default.equal((0, config_js_1.parseSafeSearchLevel)("Strict"), "strict");
    strict_1.default.equal((0, config_js_1.parseSafeSearchLevel)("Moderate"), "moderate");
    strict_1.default.equal((0, config_js_1.parseSafeSearchLevel)("nonsense"), "moderate");
    strict_1.default.equal((0, config_js_1.parseSafeSearchLevel)(undefined), "moderate");
    // The exact bug: normalize used to coerce "Off" to "moderate".
    strict_1.default.equal((0, config_js_1.normalizeWebSearchConfig)({ safeSearch: "Off" }).safeSearch, "off");
    strict_1.default.equal((0, config_js_1.normalizeWebSearchConfig)({ safeSearch: "STRICT" }).safeSearch, "strict");
});
(0, node_test_1.test)("freshness parses case-insensitively, invalid values become empty", () => {
    strict_1.default.equal((0, config_js_1.parseFreshness)("Day"), "day");
    strict_1.default.equal((0, config_js_1.parseFreshness)("WEEK"), "week");
    strict_1.default.equal((0, config_js_1.parseFreshness)("Month"), "month");
    strict_1.default.equal((0, config_js_1.parseFreshness)("Year"), "year");
    strict_1.default.equal((0, config_js_1.parseFreshness)("nope"), "");
    strict_1.default.equal((0, config_js_1.normalizeWebSearchConfig)({ freshness: "Day" }).freshness, "day");
});
(0, node_test_1.test)("every field survives a save/load round-trip, including safe search off and disabled providers", async () => {
    const dir = (0, fake_runtime_js_1.tempDir)();
    const deps = (0, fake_runtime_js_1.makeFileDeps)(dir);
    const config = (0, config_js_1.defaultWebSearchConfig)();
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
    await (0, config_js_1.saveWebSearchConfig)(deps, config);
    const loaded = await (0, config_js_1.loadWebSearchConfig)(deps);
    strict_1.default.equal(loaded.provider, "brave_api");
    strict_1.default.equal(loaded.keys.brave_api, "fake-brave-key-for-test-only");
    strict_1.default.equal(loaded.keys.tavily, "fake-tavily-key-for-test-only");
    strict_1.default.equal(loaded.maxResults, 25);
    strict_1.default.equal(loaded.timeoutMs, 30000);
    strict_1.default.equal(loaded.safeSearch, "off");
    strict_1.default.equal(loaded.region, "us");
    strict_1.default.equal(loaded.language, "en");
    strict_1.default.equal(loaded.freshness, "week");
    strict_1.default.deepEqual(loaded.fallbackOrder, ["google", "duckduckgo"]);
    strict_1.default.deepEqual(loaded.disabledProviders, ["serper"]);
    strict_1.default.equal(loaded.cacheEnabled, false);
    strict_1.default.equal(loaded.cacheTtlMs, 300000);
    strict_1.default.equal(loaded.deepResearchEnabled, false);
    strict_1.default.equal(loaded.includeRawContent, true);
    node_fs_1.default.rmSync(dir, { recursive: true, force: true });
});
(0, node_test_1.test)("disabled providers never enter any search chain", () => {
    const config = (0, config_js_1.defaultWebSearchConfig)();
    config.keys.tavily = "fake-key";
    config.keys.brave_api = "fake-key";
    config.disabledProviders = ["tavily"];
    const chain = (0, search_js_1.buildSearchChain)(config, () => undefined);
    strict_1.default.ok(!chain.includes("tavily"));
    strict_1.default.ok(chain.includes("brave_api"));
    // An explicitly requested disabled provider falls back to the fallback order.
    const explicit = (0, search_js_1.buildSearchChain)(config, () => undefined, "tavily");
    strict_1.default.ok(!explicit.includes("tavily"));
});
(0, node_test_1.test)("readiness matches Harness: off, free, keys, shared, needs key", () => {
    const config = (0, config_js_1.defaultWebSearchConfig)();
    config.keys.tavily = "fake-key";
    config.disabledProviders = ["serper"];
    strict_1.default.equal((0, config_js_1.providerReadiness)(config, "tavily", () => undefined), "keys");
    strict_1.default.equal((0, config_js_1.providerReadiness)(config, "serper", () => undefined), "off");
    strict_1.default.equal((0, config_js_1.providerReadiness)(config, "duckduckgo", () => undefined), "free");
    strict_1.default.equal((0, config_js_1.providerReadiness)(config, "marginalia", () => undefined), "shared");
    strict_1.default.equal((0, config_js_1.providerReadiness)(config, "exa", () => undefined), "needs_key");
});
(0, node_test_1.test)("key test succeeds with one real result and never shows the key", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ keys: { tavily: "fake-tavily-key" } });
    runtime.onHttpUrl("api.tavily.com/search", TAVILY_BODY);
    const result = await (0, search_js_1.testSearchProvider)("tavily", ctx);
    strict_1.default.equal(result.ok, true);
    strict_1.default.equal(result.resultCount, 1);
    strict_1.default.equal(result.keyConfigured, true);
    strict_1.default.ok(!JSON.stringify(result).includes("fake-tavily-key"));
});
(0, node_test_1.test)("key test fails fast with no key, and for a turned-off provider", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx } = (0, fake_runtime_js_1.fakeContext)({});
    const noKey = await (0, search_js_1.testSearchProvider)("tavily", ctx);
    strict_1.default.equal(noKey.ok, false);
    strict_1.default.match(noKey.error ?? "", /no API key/);
    const { ctx: ctx2 } = (0, fake_runtime_js_1.fakeContext)({ disabledProviders: ["tavily"], keys: { tavily: "fake-key" } });
    const off = await (0, search_js_1.testSearchProvider)("tavily", ctx2);
    strict_1.default.equal(off.ok, false);
    strict_1.default.match(off.error ?? "", /turned off/);
});
(0, node_test_1.test)("key test explains a rejected key and a rate limit in plain language", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ keys: { tavily: "fake-bad-key" } });
    runtime.onHttpUrl("api.tavily.com/search", JSON.stringify({ error: "invalid key" }), 401);
    const result = await (0, search_js_1.testSearchProvider)("tavily", ctx);
    strict_1.default.equal(result.ok, false);
    strict_1.default.match(result.error ?? "", /rejected this key/);
    strict_1.default.ok(!JSON.stringify(result).includes("fake-bad-key"));
    strict_1.default.match((0, search_js_1.explainKeyError)("Tavily", 401, '{"message":"invalid api key"}'), /rejected this key.*invalid api key/);
    strict_1.default.match((0, search_js_1.explainKeyError)("Tavily", 429, "{}", "120"), /rate limiting.*120 seconds/);
    strict_1.default.match((0, search_js_1.explainKeyError)("Tavily", 402, '{"error":"out of credits"}'), /no credits left/);
    strict_1.default.match((0, search_js_1.explainKeyError)("Tavily", 500, '{"detail":"boom"}'), /HTTP 500: boom/);
});
(0, node_test_1.test)("keyless test runs a real search, no key needed", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo" });
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const result = await (0, search_js_1.testSearchProvider)("duckduckgo", ctx);
    strict_1.default.equal(result.ok, true);
    strict_1.default.equal(result.resultCount, 1);
});
(0, node_test_1.test)("changing safe search does not return the old cached results", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo", safeSearch: "moderate" });
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const first = await (0, search_js_1.searchWeb)({ query: "cache safe search" }, ctx);
    strict_1.default.equal(first.results.length, 2);
    strict_1.default.equal(runtime.requests.filter((r) => r.url.includes("duckduckgo")).length, 1);
    const ctx2 = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo", safeSearch: "off" }, runtime).ctx;
    const second = await (0, search_js_1.searchWeb)({ query: "cache safe search" }, ctx2);
    strict_1.default.equal(second.results.length, 2);
    const ddgRequests = runtime.requests.filter((r) => r.url.includes("duckduckgo"));
    strict_1.default.equal(ddgRequests.length, 2);
    strict_1.default.ok(ddgRequests[1].url.includes("kp=-2"));
});
(0, node_test_1.test)("Tavily gets a time_range for freshness, Google defaults to en/us (Operit 1)", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ freshness: "week", keys: { tavily: "fake-key" } });
    let tavilyBody = "";
    runtime.onHttp((r) => r.url.includes("api.tavily.com"), (r) => { tavilyBody = r.body ?? ""; return { status: 200, body: TAVILY_BODY, ok: true }; });
    await (0, search_js_1.searchWeb)({ query: "freshness check", provider: "tavily" }, ctx);
    strict_1.default.match(tavilyBody, /"time_range":"week"/);
    (0, search_js_1.clearSearchCache)();
    const { ctx: ctx2, runtime: runtime2 } = (0, fake_runtime_js_1.fakeContext)({ provider: "google" });
    runtime2.onHttpUrl("google.com/search", GOOGLE_HTML);
    await (0, search_js_1.searchWeb)({ query: "google defaults" }, ctx2);
    strict_1.default.ok(runtime2.requests[0].url.includes("hl=en"));
    strict_1.default.ok(runtime2.requests[0].url.includes("gl=us"));
});
(0, node_test_1.test)("maskApiKey never reveals more than the last four characters", () => {
    strict_1.default.equal((0, config_js_1.maskApiKey)(""), "(none)");
    strict_1.default.equal((0, config_js_1.maskApiKey)("fake-tavily-key-for-test"), "…test");
    strict_1.default.ok(!(0, config_js_1.maskApiKey)("fake-tavily-key-for-test").includes("fake"));
});
/* --- Dec 10, 2026: Marginalia shared key in Auto, Tavily options, Zhipu options --- */
(0, node_test_1.test)("Auto includes Marginalia through its shared key, unless it is disabled", async () => {
    (0, search_js_1.clearSearchCache)();
    const config = (0, config_js_1.defaultWebSearchConfig)();
    strict_1.default.deepEqual((0, search_js_1.buildSearchChain)(config, () => undefined, "auto"), ["marginalia", "duckduckgo", "bing", "brave", "google"]);
    const disabled = (0, config_js_1.defaultWebSearchConfig)();
    disabled.disabledProviders = ["marginalia"];
    strict_1.default.deepEqual((0, search_js_1.buildSearchChain)(disabled, () => undefined, "auto"), ["duckduckgo", "bing", "brave", "google"]);
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({});
    runtime.onHttpUrl("api2.marginalia-search.com", MARGINALIA_BODY);
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const outcome = await (0, search_js_1.searchWeb)({ query: "small site essays" }, ctx);
    strict_1.default.equal(outcome.via[0], "marginalia");
    strict_1.default.equal(outcome.results[0].title, "Marginalia One");
    strict_1.default.equal(outcome.results[0].source, "marginalia");
    const marginaliaRequest = runtime.requests.find((r) => r.url.includes("marginalia-search.com"));
    strict_1.default.ok(marginaliaRequest);
    strict_1.default.equal(marginaliaRequest.headers?.["API-Key"], "public");
});
(0, node_test_1.test)("Tavily per-call options are sent, and its answer is rendered", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ keys: { tavily: "fake-tavily-key" } });
    let tavilyBody = "";
    runtime.onHttp((r) => r.url.includes("api.tavily.com"), (r) => { tavilyBody = r.body ?? ""; return { status: 200, body: TAVILY_ANSWER_BODY, ok: true }; });
    const text = await (0, search_js_1.renderWebSearch)({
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
    strict_1.default.equal(sent.search_depth, "advanced");
    strict_1.default.equal(sent.topic, "news");
    strict_1.default.equal(sent.days, 7);
    strict_1.default.equal(sent.include_images, true);
    strict_1.default.equal(sent.include_raw_content, true);
    strict_1.default.deepEqual(sent.include_domains, ["example.com"]);
    strict_1.default.deepEqual(sent.exclude_domains, ["bad.example.com"]);
    strict_1.default.equal(sent.include_answer, true);
    strict_1.default.match(text, /Answer: The answer is 42\./);
    strict_1.default.match(text, /Tavily One/);
});
(0, node_test_1.test)("Tavily defaults match upstream when no options are passed", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ keys: { tavily: "fake-tavily-key" } });
    let tavilyBody = "";
    runtime.onHttp((r) => r.url.includes("api.tavily.com"), (r) => { tavilyBody = r.body ?? ""; return { status: 200, body: TAVILY_BODY, ok: true }; });
    const outcome = await (0, search_js_1.searchWeb)({ query: "tavily defaults", provider: "tavily" }, ctx);
    const sent = JSON.parse(tavilyBody);
    strict_1.default.equal(sent.search_depth, "basic");
    strict_1.default.equal(sent.topic, "general");
    strict_1.default.equal(sent.include_images, false);
    strict_1.default.equal(sent.include_raw_content, false);
    strict_1.default.equal(sent.include_answer, false);
    strict_1.default.equal("days" in sent, false);
    strict_1.default.equal("include_domains" in sent, false);
    strict_1.default.equal("exclude_domains" in sent, false);
    strict_1.default.equal(outcome.answer, undefined);
});
(0, node_test_1.test)("Zhipu engine and content size are per-call, with upstream defaults", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({}, undefined, { ZHIPU_SEARCH_API_KEY: "fake-zhipu-key" });
    let zhipuBody = "";
    runtime.onHttp((r) => r.url.includes("open.bigmodel.cn"), (r) => { zhipuBody = r.body ?? ""; return { status: 200, body: ZHIPU_BODY, ok: true }; });
    const outcome = await (0, search_js_1.searchWeb)({ query: "zhipu options", provider: "zhipu", engine: "search_pro_sogou", contentSize: "high" }, ctx);
    let sent = JSON.parse(zhipuBody);
    strict_1.default.equal(sent.search_engine, "search_pro_sogou");
    strict_1.default.equal(sent.content_size, "high");
    strict_1.default.equal(outcome.results[0].title, "Zhipu One");
    strict_1.default.equal(outcome.via[0], "zhipu");
    (0, search_js_1.clearSearchCache)();
    const { ctx: ctx2, runtime: runtime2 } = (0, fake_runtime_js_1.fakeContext)({}, undefined, { ZHIPU_SEARCH_API_KEY: "fake-zhipu-key" });
    runtime2.onHttp((r) => r.url.includes("open.bigmodel.cn"), (r) => { zhipuBody = r.body ?? ""; return { status: 200, body: ZHIPU_BODY, ok: true }; });
    await (0, search_js_1.searchWeb)({ query: "zhipu defaults", provider: "zhipu" }, ctx2);
    sent = JSON.parse(zhipuBody);
    strict_1.default.equal(sent.search_engine, "search_std");
    strict_1.default.equal(sent.content_size, "medium");
});
(0, node_test_1.test)("Zhipu falls back to DEFAULT_API_KEY and honours a per-call api_key", async () => {
    const empty = (0, config_js_1.defaultWebSearchConfig)();
    strict_1.default.equal((0, config_js_1.resolveApiKey)(empty, "zhipu", (name) => (name === "DEFAULT_API_KEY" ? "from-default" : undefined)), "from-default");
    strict_1.default.equal((0, config_js_1.resolveApiKey)(empty, "zhipu", (name) => (name === "ZHIPU_SEARCH_API_KEY" ? "from-search-key" : name === "DEFAULT_API_KEY" ? "from-default" : undefined)), "from-search-key");
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({});
    let auth = "";
    runtime.onHttp((r) => r.url.includes("open.bigmodel.cn"), (r) => { auth = r.headers?.Authorization ?? ""; return { status: 200, body: ZHIPU_BODY, ok: true }; });
    const outcome = await (0, search_js_1.searchWeb)({ query: "zhipu per-call key", provider: "zhipu", apiKey: "per-call-key" }, ctx);
    strict_1.default.equal(auth, "Bearer per-call-key");
    strict_1.default.equal(outcome.results.length, 1);
    strict_1.default.equal(outcome.via[0], "zhipu");
});
/* --- Dec 17, 2026: Bing ck/a unwrap, last engine errors, cache status, packaging guard --- */
// Real-shaped Bing redirect: u=a1 plus base64url of the target, padding omitted.
const BING_CK_WIKIPEDIA = "https://www.bing.com/ck/a?!&&p=0123456789abcdef&u=a1aHR0cHM6Ly9lbi53aWtpcGVkaWEub3JnL3dpa2kvT3Blcml0&ntb=1";
const BING_CK_EXAMPLE = "https://www.bing.com/ck/a?!&&p=fedcba9876543210&u=a1aHR0cHM6Ly9leGFtcGxlLmNvbS9wYXRoP3E9aGVsbG8gd29ybGQmeD0x&ntb=1";
(0, node_test_1.test)("unwrapBingRedirect decodes ck/a targets and leaves other URLs alone", () => {
    strict_1.default.equal((0, search_js_1.unwrapBingRedirect)(BING_CK_WIKIPEDIA), "https://en.wikipedia.org/wiki/Operit");
    // HTML-escaped ampersands, as they appear in raw Bing markup.
    strict_1.default.equal((0, search_js_1.unwrapBingRedirect)(BING_CK_EXAMPLE.replace(/&/g, "&amp;")), "https://example.com/path?q=hello world&x=1");
    // Base64url alphabet and UTF-8 targets.
    strict_1.default.equal((0, search_js_1.unwrapBingRedirect)("https://www.bing.com/ck/a?u=a1aHR0cHM6Ly9leGFtcGxlLm9yZy_DvG7Dr2NvZGU&ntb=1"), "https://example.org/ünïcode");
    // Non-redirect URLs pass through unchanged, Bing included.
    strict_1.default.equal((0, search_js_1.unwrapBingRedirect)("https://example.com/page"), "https://example.com/page");
    strict_1.default.equal((0, search_js_1.unwrapBingRedirect)("https://www.bing.com/search?q=test"), "https://www.bing.com/search?q=test");
    // Undecodable or target-less ck/a links return null so callers drop them.
    strict_1.default.equal((0, search_js_1.unwrapBingRedirect)("https://www.bing.com/ck/a?u=a1!!!not-base64!!!&ntb=1"), null);
    strict_1.default.equal((0, search_js_1.unwrapBingRedirect)("https://www.bing.com/ck/a?p=abc&ntb=1"), null);
});
(0, node_test_1.test)("Bing HTML parser unwraps ck/a hrefs and drops undecodable ones", () => {
    const html = `
<li class="b_algo"><h2><a href="${BING_CK_WIKIPEDIA.replace(/&/g, "&amp;")}">Operit Wiki</a></h2><p>wiki snippet</p></li>
<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?u=a1!!!&amp;ntb=1">Broken</a></h2><p>broken snippet</p></li>
<li class="b_algo"><h2><a href="https://direct.example.com/page">Direct</a></h2><p>direct snippet</p></li>`;
    const results = (0, search_js_1.parseBingHtml)(html);
    strict_1.default.deepEqual(results.map((r) => r.url), ["https://en.wikipedia.org/wiki/Operit", "https://direct.example.com/page"]);
    strict_1.default.equal(results[0].title, "Operit Wiki");
});
(0, node_test_1.test)("Bing visit results unwrap ck/a instead of falling back to raw HTTP", async () => {
    (0, search_js_1.clearSearchCache)();
    (0, search_js_1.clearEngineErrors)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "bing" });
    runtime.visitHandler = async () => ({
        title: "bing - Search",
        content: "Operit Wiki wiki snippet text. Example Page example snippet text.",
        links: [
            { text: "Images", url: "https://www.bing.com/images/search?q=operit" },
            { text: "Operit Wiki", url: BING_CK_WIKIPEDIA },
            { text: "Example Page", url: BING_CK_EXAMPLE },
        ],
    });
    const outcome = await (0, search_js_1.searchWeb)({ query: "operit", maxResults: 2 }, ctx);
    strict_1.default.deepEqual(outcome.via, ["bing"]);
    strict_1.default.deepEqual(outcome.results.map((r) => r.url), [
        "https://en.wikipedia.org/wiki/Operit",
        "https://example.com/path?q=hello world&x=1",
    ]);
    strict_1.default.equal(runtime.visits.length, 1);
    strict_1.default.equal(runtime.requests.length, 0);
});
(0, node_test_1.test)("fallback line names the failed engine and status keeps its last error", async () => {
    (0, search_js_1.clearSearchCache)();
    (0, search_js_1.clearEngineErrors)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({}, undefined, { TAVILY_API_KEY: "tvly-test-key" });
    runtime.onHttpUrl("api.tavily.com/search", JSON.stringify({ error: "invalid key" }), 401);
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    const text = await (0, search_js_1.renderWebSearch)({ query: "fallback check", maxResults: 2 }, ctx);
    strict_1.default.match(text, /\(via duckduckgo\)/);
    strict_1.default.match(text, /\[fallback: tavily: .*401.*\]/);
    const records = (0, search_js_1.lastEngineErrors)();
    const tavily = records.find((record) => record.engine === "tavily");
    strict_1.default.ok(tavily);
    strict_1.default.match(tavily.message, /401/);
    strict_1.default.equal(tavily.at, runtime.clock);
    strict_1.default.ok(!tavily.message.includes("tvly-test-key"));
});
(0, node_test_1.test)("cache status reports entries and age, and clears with the cache", async () => {
    (0, search_js_1.clearSearchCache)();
    const { ctx, runtime } = (0, fake_runtime_js_1.fakeContext)({ provider: "duckduckgo", cacheEnabled: true, cacheTtlMs: 600000 });
    runtime.onHttpUrl("html.duckduckgo.com", DDG_HTML);
    strict_1.default.deepEqual((0, search_js_1.searchCacheStatus)(), { entries: 0, oldestAt: null, newestAt: null });
    await (0, search_js_1.searchWeb)({ query: "cache status query" }, ctx);
    const status = (0, search_js_1.searchCacheStatus)();
    strict_1.default.equal(status.entries, 1);
    strict_1.default.equal(status.newestAt, runtime.clock);
    strict_1.default.equal(status.oldestAt, runtime.clock);
    (0, search_js_1.clearSearchCache)();
    strict_1.default.equal((0, search_js_1.searchCacheStatus)().entries, 0);
});
(0, node_test_1.test)("packaging guard: manifest entries and compiled output match the TypeScript source", () => {
    // Find the package root from the working directory (CI runs this suite
    // with the package dir as cwd; walking up keeps local runs honest too).
    let root = process.cwd();
    for (let depth = 0; depth < 6; depth++) {
        const manifestPath = node_path_1.default.join(root, "manifest.json");
        if (node_fs_1.default.existsSync(manifestPath) && node_fs_1.default.readFileSync(manifestPath, "utf8").includes("com.operit.web_search"))
            break;
        root = node_path_1.default.dirname(root);
    }
    const manifest = JSON.parse(node_fs_1.default.readFileSync(node_path_1.default.join(root, "manifest.json"), "utf8"));
    strict_1.default.equal(manifest.main, "dist/main.js");
    strict_1.default.equal(manifest.subpackages[0].entry, "dist/packages/web_search_tools.js");
    const tsconfig = JSON.parse(node_fs_1.default.readFileSync(node_path_1.default.join(root, "tsconfig.json"), "utf8"));
    strict_1.default.equal(tsconfig.compilerOptions.outDir, "./dist");
    strict_1.default.equal(tsconfig.compilerOptions.rootDir, "./src");
    // The tracked tests-dist copy is what CI executes for this package, and CI
    // does not recompile it. Every exported function in src/search.ts must be
    // present in the compiled copy, or the suite is testing stale code and
    // this fails loudly instead of passing on an old bundle.
    const source = node_fs_1.default.readFileSync(node_path_1.default.join(root, "src", "search.ts"), "utf8");
    const compiled = node_fs_1.default.readFileSync(node_path_1.default.join(root, "tests-dist", "src", "search.js"), "utf8");
    const exported = [...source.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]);
    strict_1.default.ok(exported.length > 10);
    for (const name of exported) {
        strict_1.default.ok(compiled.includes(name), `tests-dist/src/search.js is stale: missing ${name}. Recompile with tsc -p tsconfig.tests.json`);
    }
    // When dist exists (the APK packaging step and the CI node shard compile
    // it from src), it must carry the current source too.
    const distSearch = node_path_1.default.join(root, "dist", "search.js");
    if (node_fs_1.default.existsSync(distSearch)) {
        const dist = node_fs_1.default.readFileSync(distSearch, "utf8");
        for (const name of exported) {
            strict_1.default.ok(dist.includes(name), `dist/search.js is stale: missing ${name}. Recompile with tsc -p tsconfig.json`);
        }
    }
});
