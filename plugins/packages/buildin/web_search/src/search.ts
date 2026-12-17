/**
 * Web Search engines for Operit 3.
 *
 * Ported, not reinvented:
 * - Operit 1 various_search.ts: Bing/Baidu/Sogou/Quark via Tools.Net.visit,
 *   combined_search, and the `search` / `search_web` compatibility aliases.
 * - Operit 1 google_search.ts: Google + Google Scholar via visit, Scholar
 *   mirror fallback.
 * - Operit 1 zhipu_search.ts: Zhipu web_search API.
 * - Operit 2 external duckduckgo.ts: keyless DuckDuckGo HTML POST + fetch.
 * - Operit 2 external tavily.ts: keyed Tavily search/extract/crawl/map.
 * - AndroidHarness SearchBackends.kt / SearchApiBackends.kt: the keyed API
 *   request/response shapes (Tavily, Brave API, Serper, SerpApi, Linkup,
 *   Exa, Jina, LangSearch, Firecrawl, Marginalia), the keyless HTML
 *   parsers (DuckDuckGo, Bing, Brave, Google regexes, ported verbatim),
 *   key failover, the "first engine answers, others get a grace period"
 *   merge, and the numbered WebSearchText render format.
 *
 * Nothing here is Operit 3 inventing a search backend: every engine, URL,
 * header, and response field below comes from one of those sources.
 */

import {
  configuredKeyedProviders,
  providerInfo,
  resolveApiKey,
  type Freshness,
  type WebSearchConfig,
} from "./config";

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  date?: string;
  /** Provider id that produced this result, for the "via ..." tag. */
  source?: string;
}

export interface SearchOptions {
  query: string;
  maxResults?: number;
  /** Provider id, or "auto". Overrides config.provider for this call. */
  provider?: string;
  freshness?: Freshness;
  /** "basic" | "advanced" for Tavily; deep Linkup/Exa runs when true. */
  deep?: boolean;
  /** Tavily search depth: "basic" or "advanced". Overrides deep for Tavily. */
  searchDepth?: "basic" | "advanced";
  /** Tavily topic: "general" or "news". */
  topic?: "general" | "news";
  /** Tavily: number of past days to include in results. */
  days?: number;
  /** Tavily: include a list of images related to the query in the response. */
  includeImages?: boolean;
  /** Exa/Tavily also return full page text when true. */
  includeRawContent?: boolean;
  /** Tavily: domain list to specifically include in results. */
  includeDomains?: string[];
  /** Tavily: domain list to specifically exclude from results. */
  excludeDomains?: string[];
  /** Tavily: include a generated answer in the response. */
  includeAnswer?: boolean;
  /** Zhipu search engine: search_std, search_pro, search_pro_sogou, search_pro_quark. */
  engine?: string;
  /** Zhipu content size: medium or high. */
  contentSize?: "medium" | "high";
  /** Zhipu per-call API key override. Settings and env keys are used when this is not set. */
  apiKey?: string;
}

export interface HttpRequest {
  url: string;
  method: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
}

export interface HttpResponse {
  status: number;
  body: string;
  ok: boolean;
}

export interface VisitResult {
  title: string;
  content: string;
  links: { text: string; url: string }[];
  imageLinks?: string[];
  visitKey?: string;
}

/** Everything search needs from the host, injectable so tests can fake it. */
export interface SearchRuntime {
  http(request: HttpRequest): Promise<HttpResponse>;
  visit(url: string, includeImageLinks?: boolean): Promise<VisitResult>;
  now(): number;
}

export interface SearchContext {
  config: WebSearchConfig;
  runtime: SearchRuntime;
  getEnv: (name: string) => string | undefined;
}

export const SEARCH_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const MAX_SNIPPET_CHARS = 10000;
const MAX_FETCH_CHARS = 1000000;

/* ------------------------------------------------------------------ */
/* Small shared helpers                                                */
/* ------------------------------------------------------------------ */

export function cleanHtml(value: string | undefined | null): string {
  return String(value ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function shortSnippet(text: string | undefined | null): string {
  const flat = cleanHtml(text);
  if (flat.length <= MAX_SNIPPET_CHARS) return flat;
  const cut = flat.lastIndexOf(" ", 400);
  return flat.slice(0, cut > 200 ? cut : 400) + "…";
}

export function canonicalResultUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/#.*$/, "");
  return trimmed.endsWith("/") && trimmed.length > 8 ? trimmed.slice(0, -1) : trimmed;
}

/** Hostname without the URL class (the package lib is es2020, no DOM). */
export function hostOf(rawUrl: string): string {
  const match = rawUrl.trim().match(/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\/([^/?#]+)/);
  if (!match) return "";
  return match[1].split("@").pop()?.replace(/:\d+$/, "") ?? "";
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Base64 or base64url to a UTF-8 string, without Buffer or atob (neither is guaranteed in the plugin runtime). */
function decodeBase64ToString(input: string): string | null {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  if (!normalized || /[^A-Za-z0-9+/=]/.test(normalized)) return null;
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of normalized) {
    if (ch === "=") break;
    const value = BASE64_ALPHABET.indexOf(ch);
    if (value < 0) return null;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
      buffer &= (1 << bits) - 1;
    }
  }
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) {
      out += String.fromCharCode(b);
      i += 1;
    } else if ((b & 0xe0) === 0xc0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f));
      i += 2;
    } else if ((b & 0xf0) === 0xe0 && i + 2 < bytes.length) {
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f));
      i += 3;
    } else if ((b & 0xf8) === 0xf0 && i + 3 < bytes.length) {
      const codePoint = ((b & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
      const adjusted = codePoint - 0x10000;
      out += String.fromCharCode(0xd800 + (adjusted >> 10), 0xdc00 + (adjusted & 0x3ff));
      i += 4;
    } else {
      return null;
    }
  }
  return out;
}

/**
 * Unwrap a Bing ck/a redirect to its real target.
 * Shape: https://www.bing.com/ck/a?!&&p=<hash>&u=a1<base64url target>&ntb=1
 * The u value carries an "a1" prefix, then the target URL in base64url
 * (padding usually omitted). Returns the target for ck/a links, the input
 * unchanged for any other URL, and null for a ck/a link that cannot be
 * decoded, so callers drop it instead of showing a redirect URL.
 */
export function unwrapBingRedirect(rawUrl: string): string | null {
  const href = rawUrl.trim().replace(/&amp;/g, "&");
  const match = /^https?:\/\/([^\/?#]+)([^#]*)/i.exec(href);
  if (!match) return href;
  const host = (match[1].split("@").pop() ?? "").replace(/:\d+$/, "").toLowerCase();
  if (host !== "bing.com" && !host.endsWith(".bing.com")) return href;
  const pathAndQuery = match[2] || "";
  if (!/^\/ck\/a(\?|$)/i.test(pathAndQuery)) return href;
  const query = pathAndQuery.split("?")[1] || "";
  for (const pair of query.split("&")) {
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    if (pair.slice(0, eq) !== "u") continue;
    let value = pair.slice(eq + 1);
    try { value = decodeURIComponent(value); } catch (_error) { /* keep raw value */ }
    const payload = value.startsWith("a1") ? value.slice(2) : value;
    const decoded = decodeBase64ToString(payload)?.trim();
    if (decoded && /^https?:\/\//i.test(decoded)) return decoded;
    return null;
  }
  return null;
}

export function toQueryString(params: Record<string, string | undefined>): string {
  return Object.entries(params)
    .filter((entry): entry is [string, string] => entry[1] !== undefined && entry[1] !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
}

function parseJsonObject(body: string): Record<string, any> | null {
  try {
    const value = JSON.parse(body);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch (_error) {
    return null;
  }
}

function pickText(obj: Record<string, any>, ...names: string[]): string | undefined {
  for (const name of names) {
    const value = obj[name];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function resultFromFields(obj: Record<string, any>, title: string, url: string, snippet: string[], date?: string): WebSearchResult | null {
  const link = pickText(obj, url);
  const heading = pickText(obj, title);
  if (!link || !heading) return null;
  const snippetText = pickText(obj, ...snippet);
  const dateText = date ? pickText(obj, date) : undefined;
  return { title: heading, url: link, snippet: snippetText ? shortSnippet(snippetText) : "", date: dateText?.slice(0, 10) };
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

/* ------------------------------------------------------------------ */
/* Keyless HTML parsers (AndroidHarness SearchBackends.kt, ported)     */
/* ------------------------------------------------------------------ */

export function parseDuckDuckGoHtml(html: string): WebSearchResult[] {
  const linkRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs;
  const snippetRegex = /result__snippet[^>]*>(.*?)<\/a>/gs;
  const links = [...html.matchAll(linkRegex)];
  const snippets = [...html.matchAll(snippetRegex)].map((m) => cleanHtml(m[1]));
  return links.map((match, idx) => {
    let href = match[1];
    const uddg = /[?&]uddg=([^&]+)/.exec(href)?.[1];
    if (uddg) {
      try { href = decodeURIComponent(uddg); } catch (_error) { /* keep href */ }
    }
    return { title: cleanHtml(match[2]), url: href, snippet: snippets[idx] ?? "" };
  }).filter((r) => r.url.startsWith("http"));
}

export function parseBingHtml(html: string): WebSearchResult[] {
  const out: WebSearchResult[] = [];
  for (const item of html.matchAll(/<li class="b_algo".*?<\/li>/gs)) {
    const block = item[0];
    const link = /<h2><a[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/.exec(block);
    if (!link) continue;
    // Raw Bing HTML also carries ck/a redirect hrefs; show real targets only.
    const url = unwrapBingRedirect(link[1]);
    if (!url || !url.startsWith("http")) continue;
    const snippet = /<p[^>]*>(.*?)<\/p>/s.exec(block)?.[1];
    out.push({ title: cleanHtml(link[2]), url, snippet: cleanHtml(snippet ?? "") });
  }
  return out;
}

export function parseBraveHtml(html: string): WebSearchResult[] {
  const resultsBlock = /<div[^>]*id="results"[^>]*>(.*?)(?:<footer|<div[^>]*id="footer"|$)/s.exec(html)?.[1] ?? "";
  if (!resultsBlock) return [];
  // Split on snippet-div boundaries instead of matching closing tags: real
  // Brave markup nests divs, so a lazy </div> match spans across results.
  const snippetBlocks = resultsBlock
    .split(/(?=<div[^>]*class="[^"]*snippet[^"]*")/g)
    .filter((part) => /^<div[^>]*class="[^"]*snippet[^"]*"/.test(part));
  const skip = (url: string, title: string): boolean =>
    url.includes("brave.com") || url.includes("hackerone.com") || !title.trim() || title.toLowerCase() === "report a security issue";
  if (snippetBlocks.length > 0) {
    return snippetBlocks.map((block) => {
      const link = /<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>(.{2,200}?)<\/a>/s.exec(block);
      if (!link) return null;
      if (skip(link[1], cleanHtml(link[2]))) return null;
      const snippet = /class="[^"]*snippet-description[^"]*"[^>]*>(.*?)<\/p>/s.exec(block)?.[1]
        ?? /class="[^"]*snippet[^"]*"[^>]*>(.*?)</s.exec(block)?.[1];
      return { title: cleanHtml(link[2]), url: link[1], snippet: cleanHtml(snippet ?? "") };
    }).filter((r): r is WebSearchResult => r !== null);
  }
  const snippets = [...resultsBlock.matchAll(/class="[^"]*snippet[^"]*"[^>]*>(.*?)</gs)].map((m) => cleanHtml(m[1]));
  return [...resultsBlock.matchAll(/<a[^>]*href="(https?:\/\/[^"]+)"[^>]*>(.{2,200}?)<\/a>/gs)]
    .map((match, idx) => ({ title: cleanHtml(match[2]), url: match[1], snippet: snippets[idx] ?? "" }))
    .filter((r) => !skip(r.url, r.title));
}

export function parseGoogleHtml(html: string): WebSearchResult[] {
  const out: WebSearchResult[] = [];
  for (const match of html.matchAll(/<a href="(\/url\?q=[^"]+)"[^>]*>.*?<h3[^>]*>(.*?)<\/h3>/gs)) {
    let target = match[1].replace("/url?q=", "").split("&")[0];
    try { target = decodeURIComponent(target.replace(/&amp;/g, "&")); } catch (_error) { /* keep */ }
    if (!target.startsWith("http")) continue;
    out.push({ title: cleanHtml(match[2]), url: target, snippet: "" });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Keyed API backends (AndroidHarness SearchApiBackends.kt + O1/O2)    */
/* ------------------------------------------------------------------ */

function googleRange(freshness?: Freshness): string | undefined {
  return freshness === "day" ? "qdr:d" : freshness === "week" ? "qdr:w" : freshness === "month" ? "qdr:m" : freshness === "year" ? "qdr:y" : undefined;
}

function freshnessSince(freshness: Freshness | undefined): string | undefined {
  if (!freshness) return undefined;
  const now = new Date();
  const days = freshness === "day" ? 1 : freshness === "week" ? 7 : freshness === "month" ? 30 : 365;
  return new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10);
}

async function fetchKeyed(runtime: SearchRuntime, request: HttpRequest, timeoutMs: number, label: string): Promise<HttpResponse> {
  const response = await withTimeout(runtime.http(request), timeoutMs, label);
  if (!response.ok) throw new Error(`${label} answered HTTP ${response.status}`);
  return response;
}

/** What one keyed fetcher returns: results, plus a generated answer when the provider supplies one (Tavily include_answer). */
export interface KeyedFetchOutcome {
  results: WebSearchResult[];
  answer?: string;
}

type KeyedFetcher = (ctx: SearchContext, options: SearchOptions, key: string) => Promise<KeyedFetchOutcome>;

const KEYED_FETCHERS: Record<string, KeyedFetcher> = {
  async tavily(ctx, options, key) {
    const body: Record<string, any> = {
      query: options.query,
      search_depth: options.searchDepth ?? (options.deep ? "advanced" : "basic"),
      topic: options.topic === "news" ? "news" : "general",
      max_results: Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 20),
      include_answer: options.includeAnswer ?? false,
      include_images: options.includeImages ?? false,
      include_raw_content: options.includeRawContent ?? ctx.config.includeRawContent,
    };
    if (options.days !== undefined && Number.isFinite(options.days) && options.days > 0) body.days = Math.floor(options.days);
    if (options.includeDomains && options.includeDomains.length > 0) body.include_domains = options.includeDomains;
    if (options.excludeDomains && options.excludeDomains.length > 0) body.exclude_domains = options.excludeDomains;
    // Harness tavilyTimeRange: freshness maps to a time_range, not a date filter.
    const freshness = options.freshness ?? ctx.config.freshness;
    if (freshness === "day") body.time_range = "day";
    if (freshness === "week") body.time_range = "week";
    if (freshness === "month") body.time_range = "month";
    if (freshness === "year") body.time_range = "year";
    const response = await fetchKeyed(ctx.runtime, {
      url: "https://api.tavily.com/search", method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, ctx.config.timeoutMs, "Tavily");
    const data = parseJsonObject(response.body);
    const list = Array.isArray(data?.results) ? data.results : [];
    const answer = typeof data?.answer === "string" && data.answer.trim() ? data.answer.trim() : undefined;
    return { results: list.map((o: any) => resultFromFields(o, "title", "url", ["content"], "published_date")).filter((r): r is WebSearchResult => r !== null), answer };
  },

  async brave_api(ctx, options, key) {
    const freshness = options.freshness ?? ctx.config.freshness;
    const query = toQueryString({
      q: options.query,
      count: String(Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 20)),
      safesearch: ctx.config.safeSearch === "off" ? "off" : ctx.config.safeSearch,
      search_lang: ctx.config.language || undefined,
      country: ctx.config.region || undefined,
      freshness: freshness === "day" ? "pd" : freshness === "week" ? "pw" : freshness === "month" ? "pm" : freshness === "year" ? "py" : undefined,
    });
    const response = await fetchKeyed(ctx.runtime, {
      url: `https://api.search.brave.com/res/v1/web/search?${query}`, method: "GET",
      headers: { "X-Subscription-Token": key, Accept: "application/json" },
    }, ctx.config.timeoutMs, "Brave Search API");
    const data = parseJsonObject(response.body);
    const web = data?.web;
    const list = Array.isArray(web?.results) ? web.results : Array.isArray(data?.results) ? data.results : [];
    return { results: list.map((o: any) => resultFromFields(o, "title", "url", ["description"], "age")).filter((r): r is WebSearchResult => r !== null) };
  },

  async serper(ctx, options, key) {
    const body: Record<string, any> = { q: options.query, num: Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 100) };
    if (ctx.config.region) body.gl = ctx.config.region;
    if (ctx.config.language) body.hl = ctx.config.language;
    const range = googleRange(options.freshness ?? ctx.config.freshness);
    if (range) body.tbs = range;
    const response = await fetchKeyed(ctx.runtime, {
      url: "https://google.serper.dev/search", method: "POST",
      headers: { "X-API-KEY": key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, ctx.config.timeoutMs, "Serper");
    const data = parseJsonObject(response.body);
    const list = Array.isArray(data?.organic) ? data.organic : [];
    return { results: list.map((o: any) => resultFromFields(o, "title", "link", ["snippet"], "date")).filter((r): r is WebSearchResult => r !== null) };
  },

  async serpapi(ctx, options, key) {
    const range = googleRange(options.freshness ?? ctx.config.freshness);
    const query = toQueryString({ engine: "google", q: options.query, api_key: key, gl: ctx.config.region || undefined, hl: ctx.config.language || undefined, tbs: range });
    const response = await fetchKeyed(ctx.runtime, {
      url: `https://serpapi.com/search.json?${query}`, method: "GET",
      headers: { Accept: "application/json" },
    }, ctx.config.timeoutMs, "SerpApi");
    const data = parseJsonObject(response.body);
    const list = Array.isArray(data?.organic_results) ? data.organic_results : [];
    return { results: list.map((o: any) => resultFromFields(o, "title", "link", ["snippet"], "date")).filter((r): r is WebSearchResult => r !== null) };
  },

  async linkup(ctx, options, key) {
    const body: Record<string, any> = {
      q: options.query,
      depth: options.deep ? "standard" : "fast",
      outputType: "searchResults",
      maxResults: Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 50),
    };
    const since = freshnessSince(options.freshness ?? ctx.config.freshness);
    if (since) body.fromDate = since;
    const response = await fetchKeyed(ctx.runtime, {
      url: "https://api.linkup.so/v1/search", method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, ctx.config.timeoutMs, "Linkup");
    const data = parseJsonObject(response.body);
    const list = Array.isArray(data?.results) ? data.results : [];
    return {
      results: list.filter((o: any) => String(o?.type ?? "").toLowerCase() !== "image")
        .map((o: any) => resultFromFields(o, "name", "url", ["content"], "publishedAt")).filter((r): r is WebSearchResult => r !== null),
    };
  },

  async exa(ctx, options, key) {
    const body: Record<string, any> = {
      query: options.query,
      type: "auto",
      numResults: Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 100),
      contents: { highlights: { numSentences: 3, highlightsPerUrl: 1 } },
    };
    if (options.includeRawContent ?? ctx.config.includeRawContent) body.contents.text = { maxCharacters: 60000 };
    const since = freshnessSince(options.freshness ?? ctx.config.freshness);
    if (since) body.startPublishedDate = `${since}T00:00:00.000Z`;
    if (ctx.config.region) body.userLocation = ctx.config.region.toUpperCase();
    const response = await fetchKeyed(ctx.runtime, {
      url: "https://api.exa.ai/search", method: "POST",
      headers: { "x-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, ctx.config.timeoutMs, "Exa");
    const data = parseJsonObject(response.body);
    const list = Array.isArray(data?.results) ? data.results : [];
    return {
      results: list.map((o: any): WebSearchResult | null => {
        const url = pickText(o, "url");
        if (!url) return null;
        const highlights = Array.isArray(o.highlights) ? o.highlights.filter((h: any) => typeof h === "string").join(" ") : "";
        const snippet = highlights || pickText(o, "summary", "text") || "";
        const result: WebSearchResult = { title: pickText(o, "title") ?? url, url, snippet: shortSnippet(snippet) };
        const date = pickText(o, "publishedDate");
        if (date) result.date = date.slice(0, 10);
        return result;
      }).filter((r): r is WebSearchResult => r !== null),
    };
  },

  async jina(ctx, options, key) {
    const body: Record<string, any> = { q: options.query, num: Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 20) };
    if (ctx.config.region) body.gl = ctx.config.region;
    if (ctx.config.language) body.hl = ctx.config.language;
    const headers: Record<string, string> = { Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json" };
    if (!(options.includeRawContent ?? ctx.config.includeRawContent) && !options.deep) headers["X-Respond-With"] = "no-content";
    const response = await fetchKeyed(ctx.runtime, {
      url: "https://s.jina.ai/", method: "POST", headers, body: JSON.stringify(body),
    }, ctx.config.timeoutMs, "Jina Search");
    const data = parseJsonObject(response.body);
    const code = typeof data?.code === "number" ? data.code : null;
    if (code !== null && code >= 400) throw new Error(`Jina Search answered ${code}`);
    const list = Array.isArray(data?.data) ? data.data : [];
    return { results: list.map((o: any) => resultFromFields(o, "title", "url", ["description", "content"], "date")).filter((r): r is WebSearchResult => r !== null) };
  },

  async langsearch(ctx, options, key) {
    const freshness = options.freshness ?? ctx.config.freshness;
    const body: Record<string, any> = {
      query: options.query,
      count: Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 50),
      freshness: freshness === "day" ? "oneDay" : freshness === "week" ? "oneWeek" : freshness === "month" ? "oneMonth" : freshness === "year" ? "oneYear" : "noLimit",
    };
    const response = await fetchKeyed(ctx.runtime, {
      url: "https://api.langsearch.com/v1/web-search", method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, ctx.config.timeoutMs, "LangSearch");
    const data = parseJsonObject(response.body);
    const code = typeof data?.code === "number" ? data.code : null;
    if (code !== null && code >= 400) throw new Error(`LangSearch answered ${code}`);
    const list = Array.isArray(data?.data?.webPages?.value) ? data.data.webPages.value : [];
    return { results: list.map((o: any) => resultFromFields(o, "name", "url", ["snippet", "summary"], "datePublished")).filter((r): r is WebSearchResult => r !== null) };
  },

  async firecrawl(ctx, options, key) {
    const body: Record<string, any> = {
      query: options.query.slice(0, 500),
      limit: Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 100),
      sources: ["web"],
    };
    const range = googleRange(options.freshness ?? ctx.config.freshness);
    if (range) body.tbs = range;
    if (ctx.config.region) body.country = ctx.config.region.toUpperCase();
    const response = await fetchKeyed(ctx.runtime, {
      url: "https://api.firecrawl.dev/v2/search", method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, ctx.config.timeoutMs, "Firecrawl");
    const data = parseJsonObject(response.body);
    const nested = data?.data;
    const list = Array.isArray(nested?.web) ? nested.web : Array.isArray(nested) ? nested : [];
    return { results: list.map((o: any) => resultFromFields(o, "title", "url", ["description", "snippet"])).filter((r): r is WebSearchResult => r !== null) };
  },

  async zhipu(ctx, options, key) {
    // Operit 1 zhipu_search defaults: engine search_std, content_size medium.
    const engine = ["search_std", "search_pro", "search_pro_sogou", "search_pro_quark"].includes(options.engine ?? "")
      ? options.engine as string
      : "search_std";
    const contentSize = options.contentSize === "high" ? "high" : "medium";
    const body: Record<string, any> = {
      search_query: options.query,
      search_engine: engine,
      search_intent: true,
      count: Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 50),
      content_size: contentSize,
    };
    const freshness = options.freshness ?? ctx.config.freshness;
    if (freshness === "day") body.search_recency_filter = "oneDay";
    if (freshness === "week") body.search_recency_filter = "oneWeek";
    if (freshness === "month") body.search_recency_filter = "oneMonth";
    if (freshness === "year") body.search_recency_filter = "oneYear";
    const response = await fetchKeyed(ctx.runtime, {
      url: "https://open.bigmodel.cn/api/paas/v4/web_search", method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, ctx.config.timeoutMs, "Zhipu Search");
    const data = parseJsonObject(response.body);
    const list = Array.isArray(data?.search_result) ? data.search_result : [];
    return { results: list.map((o: any) => resultFromFields(o, "title", "link", ["content"], "publish_date")).filter((r): r is WebSearchResult => r !== null) };
  },

  async marginalia(ctx, options, key) {
    const query = toQueryString({ query: options.query, count: String(Math.min(Math.max(options.maxResults ?? ctx.config.maxResults, 1), 100)) });
    const response = await fetchKeyed(ctx.runtime, {
      url: `https://api2.marginalia-search.com/search?${query}`, method: "GET",
      headers: { "API-Key": key, Accept: "application/json" },
    }, ctx.config.timeoutMs, "Marginalia");
    const data = parseJsonObject(response.body);
    const list = Array.isArray(data?.results) ? data.results : [];
    return { results: list.map((o: any) => resultFromFields(o, "title", "url", ["description"])).filter((r): r is WebSearchResult => r !== null) };
  },
};

/* ------------------------------------------------------------------ */
/* Keyless engines                                                     */
/* ------------------------------------------------------------------ */

function keylessSearchUrl(engine: string, query: string, config: WebSearchConfig, freshness?: Freshness): string {
  const encoded = encodeURIComponent(query);
  const lang = config.language || undefined;
  const country = config.region || undefined;
  const fresh = freshness ?? config.freshness;
  switch (engine) {
    case "duckduckgo": {
      let url = `https://html.duckduckgo.com/html/?q=${encoded}`;
      if (lang && country) url += `&kl=${country.toLowerCase()}-${lang}`;
      if (fresh === "day") url += "&df=d";
      if (fresh === "week") url += "&df=w";
      if (fresh === "month") url += "&df=m";
      if (fresh === "year") url += "&df=y";
      if (config.safeSearch === "off") url += "&kp=-2";
      if (config.safeSearch === "strict") url += "&kp=2";
      return url;
    }
    case "bing": {
      let url = `https://www.bing.com/search?q=${encoded}`;
      if (lang) url += `&setlang=${lang}`;
      if (country) url += `&cc=${country}`;
      if (config.safeSearch === "off") url += "&adlt=off";
      if (config.safeSearch === "strict") url += "&adlt=strict";
      return url;
    }
    case "brave": {
      let url = `https://search.brave.com/search?q=${encoded}`;
      if (fresh === "day") url += "&tf=pd";
      if (fresh === "week") url += "&tf=pw";
      if (fresh === "month") url += "&tf=pm";
      if (fresh === "year") url += "&tf=py";
      return url;
    }
    case "google": {
      // Operit 1 google_search: language defaults to en, region defaults to us, not empty.
      let url = `https://www.google.com/search?q=${encoded}&num=10`;
      url += `&hl=${lang ?? "en"}`;
      url += `&gl=${country ?? "us"}`;
      const range = googleRange(fresh);
      if (range) url += `&tbs=${range}`;
      if (config.safeSearch === "off") url += "&safe=off";
      return url;
    }
    default:
      return `https://html.duckduckgo.com/html/?q=${encoded}`;
  }
}

function parseKeylessHtml(engine: string, html: string): WebSearchResult[] {
  switch (engine) {
    case "duckduckgo": return parseDuckDuckGoHtml(html);
    case "bing": return parseBingHtml(html);
    case "brave": return parseBraveHtml(html);
    case "google": return parseGoogleHtml(html);
    default: return parseDuckDuckGoHtml(html);
  }
}

const VISIT_ENGINE_URLS: Record<string, (query: string, config: WebSearchConfig, freshness?: Freshness) => string> = {
  baidu: (q) => `https://www.baidu.com/s?wd=${encodeURIComponent(q)}`,
  sogou: (q) => `https://www.sogou.com/web?query=${encodeURIComponent(q)}`,
  quark: (q) => `https://quark.sm.cn/s?q=${encodeURIComponent(q)}`,
  duckduckgo: (q, c, f) => keylessSearchUrl("duckduckgo", q, c, f),
  bing: (q, c, f) => keylessSearchUrl("bing", q, c, f),
  brave: (q, c, f) => keylessSearchUrl("brave", q, c, f),
};

/** SERP navigation/support hosts that must never crowd out organic results. */
const VISIT_SKIP_HOSTS: Record<string, string[]> = {
  duckduckgo: ["duckduckgo.com"],
  bing: ["microsoft.com", "msn.com", "bing.com"],
  brave: ["brave.com"],
  google: ["google.com", "gstatic.com", "googleusercontent.com", "youtube.com"],
};

/** Operit 1 various_search fetched Baidu/Sogou/Quark with Tools.Net.visit and read its extracted links. */
async function fetchVisitEngine(ctx: SearchContext, engine: string, options: SearchOptions): Promise<WebSearchResult[]> {
  const buildUrl = VISIT_ENGINE_URLS[engine];
  if (!buildUrl) return [];
  const url = buildUrl(options.query, ctx.config, options.freshness);
  const result = await withTimeout(ctx.runtime.visit(url), ctx.config.timeoutMs, providerInfo(engine)?.label ?? engine);
  const host = hostOf(url);
  const skipHosts = VISIT_SKIP_HOSTS[engine] ?? [];
  const out: WebSearchResult[] = [];
  const seen = new Set<string>();
  for (const link of result.links ?? []) {
    let href = (link.url ?? "").trim();
    if (!href.startsWith("http")) continue;
    // DuckDuckGo visit links arrive as /l/?uddg=<encoded> redirects; decode before host filtering.
    const uddg = /[?&]uddg=([^&]+)/.exec(href)?.[1];
    if (uddg) { try { href = decodeURIComponent(uddg); } catch (_e) { /* keep href */ } }
    if (!href.startsWith("http")) continue;
    // Bing visit links arrive as bing.com/ck/a redirects. Unwrap before the
    // host filter, which would otherwise drop every organic result and force
    // the raw HTTP fallback. An undecodable ck/a link is dropped, never shown.
    const unwrapped = unwrapBingRedirect(href);
    if (!unwrapped) continue;
    href = unwrapped;
    if (!href.startsWith("http")) continue;
    const linkHost = hostOf(href);
    if (!linkHost) continue;
    if (linkHost === host || linkHost.endsWith(`.${host}`)) continue;
    if (skipHosts.some((s) => linkHost === s || linkHost.endsWith(`.${s}`))) continue;
    const key = canonicalResultUrl(href);
    if (seen.has(key)) continue;
    seen.add(key);
    const title = cleanHtml(link.text);
    if (!title) continue;
    out.push({ title, url: href, snippet: snippetNearTitle(result.content, title) });
    if (out.length >= (options.maxResults ?? ctx.config.maxResults)) break;
  }
  return out;
}

function snippetNearTitle(content: string, title: string): string {
  const flat = cleanHtml(content);
  const idx = flat.toLowerCase().indexOf(title.toLowerCase().slice(0, 40));
  if (idx < 0) return "";
  return shortSnippet(flat.slice(Math.max(0, idx + title.length), idx + title.length + 300));
}

/* Google via the WebView visit path (Operit 1 google_search_fixed port).
   Plain HTTP to google.com/search answers with a 429 challenge page. A rendered
   visit with udm=14 (web-only), filter=0 and host rotation returns real results. */
const GOOGLE_VISIT_HOSTS = ["www.google.ca", "www.google.com.au", "www.google.co.uk", "www.google.co.nz", "www.google.ie", "www.google.com"];
const GOOGLE_VISIT_BLOCK_RE = /unusual traffic|verifying your request|recaptcha|before you continue|i'm not a robot|sorry\/index/i;

function googleVisitUrl(host: string, query: string, config: WebSearchConfig, freshness?: Freshness): string {
  const encoded = encodeURIComponent(query);
  const lang = config.language || "en";
  const country = config.region || "us";
  let url = `https://${host}/search?q=${encoded}&num=${Math.min(Math.max(config.maxResults || 10, 1), 20)}&hl=${lang}&gl=${country}&udm=14&filter=0&pws=0`;
  const range = googleRange(freshness ?? config.freshness);
  if (range) url += `&tbs=${range}`;
  if (config.safeSearch === "off") url += "&safe=off";
  if (config.safeSearch === "strict") url += "&safe=active";
  return url;
}

function unwrapGoogleRedirect(href: string): string {
  // Plugin TS has no DOM lib, so parse without the URL type.
  const match = /^https?:\/\/([^\/?#]+)([^#]*)/i.exec(href);
  if (!match) return href;
  const host = match[1].toLowerCase();
  if (!/(^|\.)google\.[a-z.]+$/.test(host)) return href;
  const pathAndQuery = match[2] || "";
  if (!/^\/url(\?|$)/i.test(pathAndQuery)) return href;
  const query = pathAndQuery.split("?")[1] || "";
  for (const pair of query.split("&")) {
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const key = pair.slice(0, eq);
    if (key !== "q" && key !== "url") continue;
    let value = pair.slice(eq + 1).replace(/\+/g, " ");
    try { value = decodeURIComponent(value); } catch (_error) { /* keep */ }
    if (/^https?:\/\//i.test(value)) return value;
  }
  return href;
}

function resultsFromGoogleVisit(result: any, maxResults: number): WebSearchResult[] {
  const out: WebSearchResult[] = [];
  const seen = new Set<string>();
  for (const link of (result && result.links) || []) {
    const href = unwrapGoogleRedirect((link.url || "").trim());
    if (!href.startsWith("http")) continue;
    const linkHost = hostOf(href);
    if (!linkHost) continue;
    if (/(^|\.)google\.[a-z.]+$/.test(linkHost)) continue;
    const key = canonicalResultUrl(href);
    if (seen.has(key)) continue;
    seen.add(key);
    const title = cleanHtml(link.text);
    if (!title) continue;
    out.push({ title, url: href, snippet: snippetNearTitle((result && result.content) || "", title) });
    if (out.length >= maxResults) break;
  }
  return out;
}

async function fetchGoogleViaVisit(ctx: SearchContext, options: SearchOptions): Promise<WebSearchResult[]> {
  let lastError: Error | null = null;
  const maxResults = options.maxResults ?? ctx.config.maxResults;
  for (const host of GOOGLE_VISIT_HOSTS) {
    const url = googleVisitUrl(host, options.query, ctx.config, options.freshness);
    try {
      const result: any = await withTimeout(ctx.runtime.visit(url), Math.max(ctx.config.timeoutMs || 10000, 20000), "Google");
      const content = String((result && result.content) || "");
      if (GOOGLE_VISIT_BLOCK_RE.test(content)) { lastError = new Error(`Google showed a block page on ${host}`); continue; }
      const results = resultsFromGoogleVisit(result, maxResults);
      if (results.length > 0) return results;
      lastError = new Error(`Google returned no parseable results on ${host} (links=${((result && result.links) || []).length}, text=${content.length})`);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }
  if (lastError) throw new Error(`Google via visit failed on every host: ${lastError.message}`);
  return [];
}

async function fetchKeylessEngine(ctx: SearchContext, engine: string, options: SearchOptions): Promise<WebSearchResult[]> {
  if (engine === "google") {
    try {
      const googleViaVisit = await fetchGoogleViaVisit(ctx, options);
      if (googleViaVisit.length > 0) return googleViaVisit;
    } catch (error) {
      /* Google visit failed; fall through to the plain HTTP path. */
    }
  }
  // Engines whose raw-GET HTML is bot-walled (DuckDuckGo anomaly/202, Brave 429
  // captcha) go through the visit path; raw HTTP stays as the fallback.
  if (VISIT_ENGINE_URLS[engine]) {
    try {
      const viaVisit = await fetchVisitEngine(ctx, engine, options);
      if (viaVisit.length > 0) return viaVisit;
    } catch (_e) { /* fall through to raw HTTP */ }
  }
  const url = keylessSearchUrl(engine, options.query, ctx.config, options.freshness);
  const response = await withTimeout(ctx.runtime.http({
    url, method: "GET",
    headers: {
      "User-Agent": SEARCH_USER_AGENT,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": ctx.config.language ? `${ctx.config.language},en;q=0.8` : "en-US,en;q=0.8",
    },
  }), ctx.config.timeoutMs, providerInfo(engine)?.label ?? engine);
  if (!response.ok) throw new Error(`${providerInfo(engine)?.label ?? engine} answered HTTP ${response.status}`);
  return parseKeylessHtml(engine, response.body);
}

/* ------------------------------------------------------------------ */
/* Chain, cache, render                                                */
/* ------------------------------------------------------------------ */

/** "auto": keyed providers with a key first (Harness order), then the fallback order. Explicit provider first, then the fallback order. Disabled providers (Harness disabledSearchProviders) never take part in any chain. */
export function buildSearchChain(config: WebSearchConfig, getEnv: (name: string) => string | undefined, requestedProvider?: string): string[] {
  const explicit = (requestedProvider ?? config.provider ?? "auto").trim().toLowerCase();
  const fallback = config.fallbackOrder.filter((id) => id !== explicit && !config.disabledProviders.includes(id));
  if (explicit !== "auto" && providerInfo(explicit)) return config.disabledProviders.includes(explicit) ? fallback : [explicit, ...fallback];
  return [...configuredKeyedProviders(config, getEnv), ...fallback];
}

interface CacheEntry { at: number; results: WebSearchResult[]; via: string[]; answer?: string; }
const SEARCH_CACHE = new Map<string, CacheEntry>();
const MAX_CACHE_ENTRIES = 10000;

export function clearSearchCache(): void {
  SEARCH_CACHE.clear();
}

export interface SearchCacheStatus {
  entries: number;
  /** Epoch ms of the oldest cached entry, or null when empty. */
  oldestAt: number | null;
  /** Epoch ms of the newest cached entry, or null when empty. */
  newestAt: number | null;
}

/** Cache size and age, so a retest right after a patch can tell a stale hit from a fresh answer. */
export function searchCacheStatus(): SearchCacheStatus {
  let oldestAt: number | null = null;
  let newestAt: number | null = null;
  for (const entry of SEARCH_CACHE.values()) {
    if (oldestAt === null || entry.at < oldestAt) oldestAt = entry.at;
    if (newestAt === null || entry.at > newestAt) newestAt = entry.at;
  }
  return { entries: SEARCH_CACHE.size, oldestAt, newestAt };
}

export interface EngineErrorRecord {
  engine: string;
  message: string;
  /** Epoch ms when the error was recorded. */
  at: number;
}

/**
 * Last failure per engine, kept in module state like the search cache, so
 * web_search_status can show it without a search having just run. A later
 * success does not erase the record; the timestamp says how old it is.
 */
const LAST_ENGINE_ERRORS = new Map<string, EngineErrorRecord>();

/** Strip anything key-shaped before an error is stored or shown. */
function sanitizeEngineError(message: string): string {
  return message
    .replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, "$1[redacted]")
    .replace(/([?&](?:api_key|apikey|key|token)=)[^&\s]+/gi, "$1[redacted]")
    .slice(0, 300);
}

export function recordEngineError(engine: string, message: string, at: number): void {
  LAST_ENGINE_ERRORS.set(engine, { engine, message: sanitizeEngineError(message), at });
}

/** Most recent first. */
export function lastEngineErrors(): EngineErrorRecord[] {
  return [...LAST_ENGINE_ERRORS.values()].sort((a, b) => b.at - a.at);
}

export function clearEngineErrors(): void {
  LAST_ENGINE_ERRORS.clear();
}

function cacheKey(options: SearchOptions, chain: string[], config: WebSearchConfig): string {
  // Every setting that changes what a search returns must be in the key.
  // Before this fix it was only query/count/freshness/chain, so changing
  // safe search, region, language, or include-page-text returned the old
  // cached results and looked like the setting had not saved.
  return JSON.stringify({ q: options.query.trim().toLowerCase(), n: options.maxResults, f: options.freshness ?? "", chain, s: config.safeSearch, r: config.region, l: config.language, raw: config.includeRawContent, deep: options.deep ?? false, sd: options.searchDepth ?? "", t: options.topic ?? "", days: options.days ?? 0, img: options.includeImages ?? false, idom: options.includeDomains ?? [], xdom: options.excludeDomains ?? [], ans: options.includeAnswer ?? false, eng: options.engine ?? "", cs: options.contentSize ?? "" });
}

/** Harness WebSearchText format: numbered title, URL, optional [date] snippet. A Tavily answer, when present, is rendered first, like Operit 1 tavily formatSearchResults. */
export function renderSearchResults(query: string, results: WebSearchResult[], via: string[], answer?: string): string {
  if (results.length === 0) return `No web search results found for "${query}". Try rephrasing the query.`;
  const lines = results.map((r, i) => {
    const date = r.date ? `[${r.date}] ` : "";
    return `${i + 1}. ${r.title}\n   ${r.url}\n   ${date}${r.snippet}`;
  });
  const body = `Search results for "${query}" (via ${via.join("+") || "web search"}):\n${lines.join("\n")}`;
  return answer ? `Answer: ${answer}\n${body}` : body;
}

export function parseRenderedSearchResults(text: string): WebSearchResult[] {
  if (!text) return [];
  const out: WebSearchResult[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const title = /^(\d+)\.\s+(.+)$/.exec(lines[i].trim())?.[2];
    if (!title) continue;
    const url = (lines[i + 1] ?? "").trim();
    if (!url.startsWith("http://") && !url.startsWith("https://")) continue;
    out.push({ title, url, snippet: "" });
    i += 1;
  }
  return out;
}

export interface SearchOutcome {
  results: WebSearchResult[];
  via: string[];
  errors: Record<string, string>;
  cached: boolean;
  /** Generated answer from a provider that supplies one (Tavily include_answer). */
  answer?: string;
}

async function runOneEngine(ctx: SearchContext, engine: string, options: SearchOptions): Promise<{ results: WebSearchResult[]; answer?: string }> {
  const info = providerInfo(engine);
  if (!info) throw new Error(`Unknown search provider: ${engine}`);
  if (info.kind === "keyed") {
    const fetcher = KEYED_FETCHERS[engine];
    if (!fetcher) throw new Error(`${info.label} has no fetcher yet`);
    // A per-call api_key (Zhipu, Operit 1 zhipu_search) overrides the stored and env key for this call.
    const key = engine === "zhipu" && options.apiKey && options.apiKey.trim()
      ? options.apiKey.trim()
      : resolveApiKey(ctx.config, engine, ctx.getEnv);
    if (!key) throw new Error(`${info.label} has no API key configured. Add one in Web Search settings.`);
    const outcome = await fetcher(ctx, options, key);
    return { results: outcome.results.map((r) => ({ ...r, source: engine })), answer: outcome.answer };
  }
  const results = await fetchKeylessEngine(ctx, engine, options);
  return { results: results.map((r) => ({ ...r, source: engine })) };
}

export async function searchWeb(options: SearchOptions, ctx: SearchContext): Promise<SearchOutcome> {
  const query = (options.query ?? "").trim();
  const maxResults = Math.max(options.maxResults ?? ctx.config.maxResults, 1);
  if (!query) return { results: [], via: [], errors: {}, cached: false };
  const chain = buildSearchChain(ctx.config, ctx.getEnv, options.provider);
  const key = cacheKey({ ...options, maxResults }, chain, ctx.config);
  if (ctx.config.cacheEnabled) {
    const hit = SEARCH_CACHE.get(key);
    if (hit && ctx.runtime.now() - hit.at < ctx.config.cacheTtlMs) {
      return { results: hit.results.slice(0, maxResults), via: hit.via, errors: {}, cached: true, answer: hit.answer };
    }
  }
  const collected: WebSearchResult[] = [];
  const seen = new Set<string>();
  const used: string[] = [];
  const errors: Record<string, string> = {};
  let answer: string | undefined;
  for (const engine of chain) {
    if (collected.length >= maxResults) break;
    try {
      const outcome = await runOneEngine(ctx, engine, { ...options, maxResults: maxResults - collected.length });
      const results = outcome.results;
      if (!answer && outcome.answer) answer = outcome.answer;
      if (results.length === 0) {
        errors[engine] = "returned no results";
        recordEngineError(engine, errors[engine], ctx.runtime.now());
        continue;
      }
      used.push(engine);
      for (const result of results) {
        // Final safety net for every engine, keyed included: a Bing ck/a
        // redirect is unwrapped here if an earlier path missed it, and an
        // undecodable one is dropped. Result URLs are real targets only.
        const unwrappedUrl = unwrapBingRedirect(result.url);
        if (!unwrappedUrl) continue;
        const cleanResult = unwrappedUrl === result.url ? result : { ...result, url: unwrappedUrl };
        const canonical = canonicalResultUrl(cleanResult.url);
        if (seen.has(canonical)) continue;
        seen.add(canonical);
        collected.push(cleanResult);
        if (collected.length >= maxResults) break;
      }
    } catch (error) {
      errors[engine] = error instanceof Error ? error.message : String(error);
      recordEngineError(engine, errors[engine], ctx.runtime.now());
    }
  }
  const outcome: SearchOutcome = { results: collected.slice(0, maxResults), via: used, errors, cached: false, answer };
  if (ctx.config.cacheEnabled && collected.length > 0) {
    SEARCH_CACHE.set(key, { at: ctx.runtime.now(), results: outcome.results, via: used, answer });
    while (SEARCH_CACHE.size > MAX_CACHE_ENTRIES) {
      const first = SEARCH_CACHE.keys().next().value;
      if (first === undefined) break;
      SEARCH_CACHE.delete(first);
    }
  }
  return outcome;
}

/**
 * Harness SearchKeyCheck.explain, ported: turn an HTTP status + body into a
 * plain-language reason. The extracted detail is at most 200 chars and comes
 * only from the message/detail/error/msg field, never from a header or a key.
 */
export function explainKeyError(name: string, status: number, body: string, retryAfter?: string | null): string {
  const detail = /"(?:message|detail|error|msg)"\s*:\s*"([^"]{1,200})"/.exec(body ?? "")?.[1]?.trim().replace(/\.$/, "") || undefined;
  const credits = detail !== undefined && /credit|quota|run out|balance/i.test(detail);
  if (status === 402 || status === 432 || status === 433 || credits) {
    return `${name} has no credits left on this key, or its plan limit was reached. Check the ${name} dashboard.`;
  }
  if (status === 401 || status === 403) {
    return `${name} rejected this key${detail ? ` (${detail})` : ""}. Check that the whole key was copied, that it is a ${name} key, and that it is still active.`;
  }
  if (status === 429) {
    const seconds = retryAfter !== undefined && retryAfter !== null && retryAfter !== "" ? Number(retryAfter) : NaN;
    return `${name} is rate limiting this key right now. Wait${!isNaN(seconds) ? ` ${seconds} seconds` : " a moment"} and test again.`;
  }
  return `${name} returned HTTP ${status}${detail ? `: ${detail}` : ""}. Try again shortly.`;
}

export interface KeyTestResult {
  providerId: string;
  label: string;
  ok: boolean;
  /** Number of results the test search returned. */
  resultCount: number;
  latencyMs: number;
  via: string[];
  /** Plain-language failure reason, or undefined on success. Never contains the key. */
  error?: string;
  /** True when a key (stored or env) is configured for this provider. */
  keyConfigured: boolean;
}

/**
 * Test one provider with a real 1-result search, Harness SearchKeyCheck
 * style: the query is "android", the request is the same one web_search
 * sends, and the call timeout is 40s (Harness connect 15s / read 30s /
 * call 40s). Keyed providers without a key fail fast with a plain message
 * instead of hitting the network. Keyless providers run a real search.
 * The key is never in the result, the error, or a log.
 */
export async function testSearchProvider(providerId: string, ctx: SearchContext, query = "android"): Promise<KeyTestResult> {
  const info = providerInfo(providerId);
  const label = info?.label ?? providerId;
  const started = ctx.runtime.now();
  const latency = (): number => Math.max(0, ctx.runtime.now() - started);
  if (!info) return { providerId, label, ok: false, resultCount: 0, latencyMs: latency(), via: [], error: `Unknown search provider: ${providerId}`, keyConfigured: false };
  if (ctx.config.disabledProviders.includes(providerId)) {
    return { providerId, label, ok: false, resultCount: 0, latencyMs: latency(), via: [], error: `${label} is turned off in Web Search settings. Turn it on to test it.`, keyConfigured: false };
  }
  const keyConfigured = info.kind === "keyless" || resolveApiKey(ctx.config, providerId, ctx.getEnv) !== "";
  if (info.kind === "keyed" && !keyConfigured) {
    return { providerId, label, ok: false, resultCount: 0, latencyMs: latency(), via: [], error: `${label} has no API key configured. Add one in Web Search settings.`, keyConfigured: false };
  }
  const testCtx: SearchContext = { ...ctx, config: { ...ctx.config, timeoutMs: 40000 } };
  try {
    const outcome = await searchWeb({ query, maxResults: 1, provider: providerId }, testCtx);
    if (outcome.results.length === 0) {
      const detail = Object.entries(outcome.errors).map(([engine, message]) => `${engine}: ${message}`).join("; ");
      const status = /HTTP (\d+)/.exec(detail)?.[1];
      if (status) return { providerId, label, ok: false, resultCount: 0, latencyMs: latency(), via: outcome.via, error: explainKeyError(label, Number(status), ""), keyConfigured };
      return { providerId, label, ok: false, resultCount: 0, latencyMs: latency(), via: outcome.via, error: detail ? `${label} test returned no results. ${detail}` : `${label} test returned no results.`, keyConfigured };
    }
    return { providerId, label, ok: true, resultCount: outcome.results.length, latencyMs: latency(), via: outcome.via, keyConfigured };
  } catch (error) {
    return { providerId, label, ok: false, resultCount: 0, latencyMs: latency(), via: [], error: error instanceof Error ? error.message : String(error), keyConfigured };
  }
}

export async function renderWebSearch(options: SearchOptions, ctx: SearchContext): Promise<string> {
  const query = (options.query ?? "").trim();
  if (!query) return "Search query is empty. Provide a query to search the web.";
  const outcome = await searchWeb(options, ctx);
  if (outcome.results.length === 0) {
    const tried = buildSearchChain(ctx.config, ctx.getEnv, options.provider).join(", ");
    const details = Object.entries(outcome.errors).map(([engine, message]) => `${engine}: ${message}`).join("; ");
    return `Web search found no results for "${query}". Tried: ${tried}. ${details ? `Details: ${details}. ` : ""}If every engine failed, check the connection, or add a search API key in Web Search settings (Tavily, Brave, Serper) and try again.`;
  }
  const rendered = renderSearchResults(query, outcome.results, outcome.via, outcome.answer);
  const failed = Object.entries(outcome.errors || {}).map(([engine, message]) => `${engine}: ${message}`);
  return failed.length ? `${rendered}\n[fallback: ${failed.join("; ")}]` : rendered;
}

/**
 * Deep search for Deep Research: runs the main query plus each sub-query
 * in parallel (the skill's plan step), merges and dedupes. Operit 1
 * deepsearching did this with plan-mode sub-agents; this is the same
 * behaviour as one tool call so any model, including Muse Ember, can use it.
 */
export async function deepSearch(params: { query: string; subQueries?: string[]; maxResults?: number; provider?: string }, ctx: SearchContext): Promise<string> {
  if (!ctx.config.deepResearchEnabled) {
    return "Deep Research is turned off in Web Search settings. Turn it on, or use web_search for single queries.";
  }
  const queries = [params.query, ...(params.subQueries ?? [])].map((q) => (q ?? "").trim()).filter(Boolean);
  if (queries.length === 0) return "Deep search needs a query.";
  const maxResults = Math.max(params.maxResults ?? ctx.config.maxResults, 1);
  const perQuery = await Promise.all(queries.map((query) =>
    searchWeb({ query, maxResults, provider: params.provider }, ctx).catch(() => ({ results: [], via: [], errors: {}, cached: false } as SearchOutcome))));
  const collected: WebSearchResult[] = [];
  const seen = new Set<string>();
  const used = new Set<string>();
  const sections: string[] = [];
  perQuery.forEach((outcome, index) => {
    outcome.via.forEach((v) => used.add(v));
    const mine: WebSearchResult[] = [];
    for (const result of outcome.results) {
      const canonical = canonicalResultUrl(result.url);
      if (seen.has(canonical)) continue;
      seen.add(canonical);
      collected.push(result);
      mine.push(result);
    }
    if (mine.length > 0) sections.push(renderSearchResults(queries[index], mine, outcome.via, outcome.answer));
  });
  if (collected.length === 0) return `Deep search found no results for "${params.query}". Try rephrasing, or add a search API key in Web Search settings.`;
  return `Deep search results for "${params.query}" (via ${[...used].join("+") || "web search"}):\n\n${sections.join("\n\n")}`;
}

/** web_fetch: the second half of what Deep Research calls. Visit a URL and return its readable text. */
export async function webFetch(url: string, ctx: SearchContext): Promise<string> {
  const target = (url ?? "").trim();
  if (!target.startsWith("http://") && !target.startsWith("https://")) {
    return `web_fetch needs an http(s) URL, got: ${target}`;
  }
  try {
    const result = await withTimeout(ctx.runtime.visit(target), ctx.config.timeoutMs, "web_fetch");
    const title = cleanHtml(result.title);
    let content = cleanHtml(result.content);
    if (content.length > MAX_FETCH_CHARS) content = content.slice(0, MAX_FETCH_CHARS) + "\n\n[Content truncated. Fetch again or open the page to read more.]";
    const header = [`Fetched: ${target}`, title ? `Title: ${title}` : "", result.visitKey ? `Visit key: ${result.visitKey}` : ""].filter(Boolean).join("\n");
    return `${header}\n\n${content || "(The page returned no readable text.)"}`;
  } catch (error) {
    return `web_fetch failed for ${target}: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Image search, ported from Operit 1 various_search.ts (visit with image links). */
export async function searchImages(params: { query: string; engine?: string }, ctx: SearchContext): Promise<string> {
  const query = (params.query ?? "").trim();
  if (!query) return "Image search needs a query.";
  const engine = (params.engine ?? "bing").toLowerCase();
  const urls: Record<string, string> = {
    bing: `https://www.bing.com/images/search?q=${encodeURIComponent(query)}`,
    duckduckgo: `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
    wikimedia: `https://commons.wikimedia.org/wiki/Special:MediaSearch?type=image&search=${encodeURIComponent(query)}`,
    ecosia: `https://www.ecosia.org/images?q=${encodeURIComponent(query)}`,
    pexels: `https://www.pexels.com/search/${encodeURIComponent(query)}/`,
    pixabay: `https://pixabay.com/images/search/${encodeURIComponent(query)}/`,
  };
  const url = urls[engine] ?? urls.bing;
  try {
    const result = await withTimeout(ctx.runtime.visit(url, true), ctx.config.timeoutMs, "image search");
    const images = (result.imageLinks ?? []).slice(0, Math.max(ctx.config.maxResults, 1));
    if (images.length === 0) return `No images found for "${query}" on ${engine}.`;
    const lines = images.map((link, i) => {
      const name = link.split("/").pop()?.split("?")[0] || "image";
      return `[${i + 1}] ${name} - ${link}`;
    });
    return `Images for "${query}" (${engine}):\n${lines.join("\n")}${result.visitKey ? `\nVisit key: ${result.visitKey}` : ""}`;
  } catch (error) {
    return `Image search failed for "${query}": ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Google Scholar, ported from Operit 1 google_search.ts, with its mirror fallback. */
export async function searchScholar(params: { query: string; maxResults?: number }, ctx: SearchContext): Promise<string> {
  const query = (params.query ?? "").trim();
  if (!query) return "Scholar search needs a query.";
  const maxResults = Math.min(Math.max(params.maxResults ?? ctx.config.maxResults, 1), 20);
  const language = ctx.config.language || "en";
  const attempts = [
    `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}&hl=${language}&as_sdt=0,5&num=${maxResults}`,
    `https://xs.cntpj.com/scholar?q=${encodeURIComponent(query)}&hl=${language}&as_sdt=0,5&num=${maxResults}`,
  ];
  let lastError = "";
  for (const url of attempts) {
    try {
      const result = await withTimeout(ctx.runtime.visit(url), ctx.config.timeoutMs, "Google Scholar");
      const content = cleanHtml(result.content);
      if (!content && (result.links ?? []).length === 0) continue;
      const out: WebSearchResult[] = [];
      const seen = new Set<string>();
      for (const link of result.links ?? []) {
        const rawHref = (link.url ?? "").trim();
        if (!rawHref.startsWith("http") || rawHref.includes("scholar.google.com")) continue;
        const href = unwrapBingRedirect(rawHref);
        if (!href) continue;
        const key = canonicalResultUrl(href);
        if (seen.has(key)) continue;
        seen.add(key);
        const title = cleanHtml(link.text);
        if (!title) continue;
        out.push({ title, url: href, snippet: snippetNearTitle(result.content, title) });
        if (out.length >= maxResults) break;
      }
      if (out.length > 0) return renderSearchResults(query, out, ["google_scholar"]);
      if (content) return `Google Scholar results for "${query}":\n${content}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }
  return `Google Scholar search failed for "${query}"${lastError ? `: ${lastError}` : ""}. Google Scholar often blocks automated visits; try web_search instead.`;
}

/** Production runtime: OkHttp for raw HTTP (same calls as Operit 2 tavily.ts / duckduckgo.ts), Tools.Net.visit for page visits. */
export function defaultSearchRuntime(): SearchRuntime {
  return {
    async http(request: HttpRequest): Promise<HttpResponse> {
      const client = OkHttp.newClient();
      let builder = client.newRequest().url(request.url).method(request.method);
      if (request.headers) builder = builder.headers(request.headers);
      if (request.body !== undefined) builder = builder.body(request.body, "json");
      const response = await builder.build().execute();
      return { status: response.statusCode, body: String(response.content ?? ""), ok: response.isSuccessful() };
    },
    async visit(url: string, includeImageLinks?: boolean): Promise<VisitResult> {
      const result: any = await Tools.Net.visit(includeImageLinks ? { url, include_image_links: true } : url);
      if (typeof result === "string") return { title: "", content: result, links: [] };
      return {
        title: String(result.title ?? ""),
        content: String(result.content ?? ""),
        links: Array.isArray(result.links) ? result.links.map((l: any) => ({ text: String(l.text ?? l.title ?? ""), url: String(l.url ?? l.href ?? "") })) : [],
        imageLinks: Array.isArray(result.imageLinks) ? result.imageLinks.map(String) : [],
        visitKey: result.visitKey ? String(result.visitKey) : undefined,
      };
    },
    now(): number {
      return Date.now();
    },
  };
}
