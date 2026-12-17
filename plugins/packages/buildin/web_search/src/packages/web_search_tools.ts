/* METADATA
{
    "api_version": "2.0.0",
    "name": "web_search_tools",
    "display_name": {
        "zh": "网络搜索工具",
        "en": "Web Search Tools"
    },
    "description": {
        "zh": "web_search、combined_search、按引擎搜索、图片搜索、web_fetch、deep_search 与 deep_research。已配置 API Key 时用 Tavily / Brave / Serper 等付费搜索 API，未配置时用 DuckDuckGo 等免 Key 引擎兜底。",
        "en": "web_search, combined_search, per-engine search, image search, web_fetch, deep_search, and deep_research. Keyed search APIs (Tavily, Brave, Serper, and more) when the user configures a key in Web Search settings; keyless DuckDuckGo / Bing / Brave / Google engines as fallback when no key is set."
    },
    "category": "Search",
    "tools": [
        {
            "name": "web_search",
            "description": { "zh": "搜索网络并返回带标题、链接、摘要和日期的结果。Deep Research 和所有模型都调用这个工具。已配置 API Key 时用付费搜索 API，未配置时用免 Key 引擎。", "en": "Search the web and return results with title, URL, snippet, and date when available. This is the tool Deep Research and every model calls. Uses a keyed search API when the user configured a key in Web Search settings, otherwise keyless engines. Use it whenever the user asks to search, look something up, or check current information." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数（默认按设置，无上限）", "en": "Number of results to return (default from settings, no upper limit; each engine applies its own provider maximum)." }, "type": "number", "required": false },
                { "name": "provider", "description": { "zh": "搜索引擎：auto 或 tavily / brave_api / serper / serpapi / linkup / exa / jina / langsearch / firecrawl / zhipu / marginalia / duckduckgo / bing / brave / google / baidu / sogou / quark", "en": "Search provider: auto, or tavily / brave_api / serper / serpapi / linkup / exa / jina / langsearch / firecrawl / zhipu / marginalia / duckduckgo / bing / brave / google / baidu / sogou / quark." }, "type": "string", "required": false },
                { "name": "freshness", "description": { "zh": "时间范围：day / week / month / year", "en": "Recency filter: day / week / month / year." }, "type": "string", "required": false },
                { "name": "search_depth", "description": { "zh": "Tavily 搜索深度：basic 或 advanced（默认 basic）。仅用于 Tavily。", "en": "Tavily search depth: basic or advanced (default basic). Only used when the provider is Tavily." }, "type": "string", "required": false },
                { "name": "topic", "description": { "zh": "Tavily 搜索类别：general 或 news（默认 general）。仅用于 Tavily。", "en": "Tavily topic: general or news (default general). Only used when the provider is Tavily." }, "type": "string", "required": false },
                { "name": "days", "description": { "zh": "Tavily：包含在搜索结果中的过去天数。仅用于 Tavily。", "en": "Tavily: number of past days to include in results. Only used when the provider is Tavily." }, "type": "number", "required": false },
                { "name": "include_images", "description": { "zh": "Tavily：在响应中包含与查询相关的图像列表（默认 false）。仅用于 Tavily。", "en": "Tavily: include a list of images related to the query in the response (default false). Only used when the provider is Tavily." }, "type": "boolean", "required": false },
                { "name": "include_raw_content", "description": { "zh": "包含每个搜索结果的已清理和解析的 HTML 内容（默认 false）。用于 Tavily 和 Exa。", "en": "Include cleaned and parsed HTML content for each search result (default false). Used by Tavily and Exa." }, "type": "boolean", "required": false },
                { "name": "include_domains", "description": { "zh": "Tavily：要专门包含在搜索结果中的域名列表。仅用于 Tavily。", "en": "Tavily: domain list to specifically include in results. Only used when the provider is Tavily." }, "type": "array", "required": false },
                { "name": "exclude_domains", "description": { "zh": "Tavily：要专门排除的域名列表。仅用于 Tavily。", "en": "Tavily: domain list to specifically exclude from results. Only used when the provider is Tavily." }, "type": "array", "required": false },
                { "name": "include_answer", "description": { "zh": "Tavily：在响应中包含生成的答案（默认 false）。仅用于 Tavily。", "en": "Tavily: include a generated answer in the response (default false). Only used when the provider is Tavily." }, "type": "boolean", "required": false },
                { "name": "engine", "description": { "zh": "Zhipu 搜索引擎：search_std / search_pro / search_pro_sogou / search_pro_quark（默认 search_std）。仅用于 Zhipu。", "en": "Zhipu search engine: search_std, search_pro, search_pro_sogou, search_pro_quark (default search_std). Only used when the provider is Zhipu." }, "type": "string", "required": false },
                { "name": "content_size", "description": { "zh": "Zhipu 内容长度：medium 或 high（默认 medium）。仅用于 Zhipu。", "en": "Zhipu content size: medium or high (default medium). Only used when the provider is Zhipu." }, "type": "string", "required": false },
                { "name": "api_key", "description": { "zh": "Zhipu API Key（可选，不传则读取设置或环境变量）。仅用于 Zhipu。", "en": "Zhipu API key for this call only (optional, uses the key from Web Search settings or env vars otherwise). Only used when the provider is Zhipu." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "search",
            "description": { "zh": "兼容工具名：等同于 web_search。", "en": "Compatibility alias: equivalent to web_search." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false },
                { "name": "provider", "description": { "zh": "搜索引擎", "en": "Search provider." }, "type": "string", "required": false },
                { "name": "freshness", "description": { "zh": "时间范围", "en": "Recency filter." }, "type": "string", "required": false },
                { "name": "search_depth", "description": { "zh": "Tavily 搜索深度：basic 或 advanced（默认 basic）。", "en": "Tavily search depth: basic or advanced (default basic)." }, "type": "string", "required": false },
                { "name": "topic", "description": { "zh": "Tavily 搜索类别：general 或 news（默认 general）。", "en": "Tavily topic: general or news (default general)." }, "type": "string", "required": false },
                { "name": "days", "description": { "zh": "Tavily：包含在搜索结果中的过去天数。", "en": "Tavily: number of past days to include in results." }, "type": "number", "required": false },
                { "name": "include_images", "description": { "zh": "Tavily：在响应中包含与查询相关的图像列表（默认 false）。", "en": "Tavily: include a list of images related to the query (default false)." }, "type": "boolean", "required": false },
                { "name": "include_raw_content", "description": { "zh": "包含每个搜索结果的已清理和解析的 HTML 内容（默认 false）。", "en": "Include cleaned and parsed HTML content for each search result (default false)." }, "type": "boolean", "required": false },
                { "name": "include_domains", "description": { "zh": "Tavily：要专门包含在搜索结果中的域名列表。", "en": "Tavily: domain list to specifically include in results." }, "type": "array", "required": false },
                { "name": "exclude_domains", "description": { "zh": "Tavily：要专门排除的域名列表。", "en": "Tavily: domain list to specifically exclude from results." }, "type": "array", "required": false },
                { "name": "include_answer", "description": { "zh": "Tavily：在响应中包含生成的答案（默认 false）。", "en": "Tavily: include a generated answer in the response (default false)." }, "type": "boolean", "required": false },
                { "name": "engine", "description": { "zh": "Zhipu 搜索引擎：search_std / search_pro / search_pro_sogou / search_pro_quark（默认 search_std）。", "en": "Zhipu search engine: search_std, search_pro, search_pro_sogou, search_pro_quark (default search_std)." }, "type": "string", "required": false },
                { "name": "content_size", "description": { "zh": "Zhipu 内容长度：medium 或 high（默认 medium）。", "en": "Zhipu content size: medium or high (default medium)." }, "type": "string", "required": false },
                { "name": "api_key", "description": { "zh": "Zhipu API Key（可选，不传则读取设置或环境变量）。", "en": "Zhipu API key for this call only (optional, uses the key from Web Search settings or env vars otherwise)." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "combined_search",
            "description": { "zh": "在多个平台同时执行搜索（Operit 1 various_search 的 combined_search）。", "en": "Run searches across multiple platforms at once (Operit 1 various_search combined_search)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "platforms", "description": { "zh": "平台列表，用逗号分隔，例如 bing,baidu,sogou,quark", "en": "Comma-separated platform list, e.g. bing,baidu,sogou,quark." }, "type": "string", "required": false },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "search_duckduckgo",
            "description": { "zh": "使用 DuckDuckGo 搜索（免 Key）。", "en": "Search using DuckDuckGo (no key needed)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "search_bing",
            "description": { "zh": "使用必应搜索（免 Key，Operit 1 various_search）。", "en": "Search using Bing (no key needed, Operit 1 various_search)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "search_baidu",
            "description": { "zh": "使用百度搜索（免 Key，Operit 1 various_search）。", "en": "Search using Baidu (no key needed, Operit 1 various_search)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "search_sogou",
            "description": { "zh": "使用搜狗搜索（免 Key，Operit 1 various_search）。", "en": "Search using Sogou (no key needed, Operit 1 various_search)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "search_quark",
            "description": { "zh": "使用夸克搜索（免 Key，Operit 1 various_search）。", "en": "Search using Quark (no key needed, Operit 1 various_search)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "search_brave",
            "description": { "zh": "使用 Brave 搜索（免 Key HTML 版；配置了 Brave API Key 时 web_search 会用 API 版）。", "en": "Search using Brave (keyless HTML version; web_search uses the Brave API version when a Brave key is configured)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "search_google",
            "description": { "zh": "使用 Google 搜索（免 Key，Operit 1 google_search）。", "en": "Search using Google (no key needed, Operit 1 google_search)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "search_scholar",
            "description": { "zh": "Google Scholar 学术搜索，失败时自动用镜像站（Operit 1 google_search）。", "en": "Google Scholar academic search, with mirror fallback (Operit 1 google_search)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索查询", "en": "Search query." }, "type": "string", "required": true },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "search_images",
            "description": { "zh": "图片搜索（Operit 1 various_search：Bing、DuckDuckGo、Wikimedia、Ecosia、Pexels、Pixabay）。", "en": "Image search (Operit 1 various_search: Bing, DuckDuckGo, Wikimedia, Ecosia, Pexels, Pixabay)." },
            "parameters": [
                { "name": "query", "description": { "zh": "搜索关键词", "en": "Search keywords." }, "type": "string", "required": true },
                { "name": "engine", "description": { "zh": "图片引擎：bing / duckduckgo / wikimedia / ecosia / pexels / pixabay", "en": "Image engine: bing / duckduckgo / wikimedia / ecosia / pexels / pixabay." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "web_fetch",
            "description": { "zh": "读取一个网页的正文。Deep Research 用它深入阅读搜索结果。", "en": "Read the readable text of a webpage URL. Deep Research uses it to deep-read search results." },
            "parameters": [
                { "name": "url", "description": { "zh": "要读取的网页 URL", "en": "Webpage URL to read." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "deep_search",
            "description": { "zh": "深度搜索：对主查询和每个子查询并行搜索并合并去重，用于 Deep Research 的研究计划。", "en": "Deep search: searches the main query and each sub-query in parallel, then merges and dedupes. Use for a Deep Research plan step." },
            "parameters": [
                { "name": "query", "description": { "zh": "主查询", "en": "Main query." }, "type": "string", "required": true },
                { "name": "sub_queries", "description": { "zh": "子查询列表", "en": "Sub-query list." }, "type": "array", "required": false },
                { "name": "max_results", "description": { "zh": "返回结果数", "en": "Number of results to return." }, "type": "number", "required": false },
                { "name": "provider", "description": { "zh": "搜索引擎", "en": "Search provider." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "deep_research",
            "description": { "en": "Full deep research (Operit 1 deepsearching): plans sub-queries, searches them all, ranks and dedupes sources, fetches the top pages, runs follow-up rounds from the gaps, and writes a synthesis citing sources as [n]. Every option can be set per call, otherwise Web Search settings apply. If the model or a fetch fails, it returns the collected evidence and says what failed instead of inventing an answer." },
            "parameters": [
                { "name": "query", "description": { "en": "Research question." }, "type": "string", "required": true },
                { "name": "sub_queries", "description": { "en": "Your own planned sub-queries. When given, model planning is skipped." }, "type": "array", "required": false },
                { "name": "provider", "description": { "en": "Search provider id, or auto. Default is the configured provider." }, "type": "string", "required": false },
                { "name": "freshness", "description": { "en": "Recency filter: day, week, month, or year." }, "type": "string", "required": false },
                { "name": "include_domains", "description": { "en": "Only these domains (Tavily). Array or comma-separated." }, "type": "array", "required": false },
                { "name": "exclude_domains", "description": { "en": "Never these domains (Tavily). Array or comma-separated." }, "type": "array", "required": false },
                { "name": "max_sub_queries", "description": { "en": "Planned sub-queries per round, 1 or more, no upper limit. Default from settings (6)." }, "type": "number", "required": false },
                { "name": "results_per_query", "description": { "en": "Results requested per query, 1 or more, no upper limit. Default from settings (8)." }, "type": "number", "required": false },
                { "name": "max_sources", "description": { "en": "Sources kept after ranking, 1 or more, no upper limit. Default from settings (12)." }, "type": "number", "required": false },
                { "name": "fetch_top_sources", "description": { "en": "Top sources whose full page text is fetched, 0 or more, no upper limit. 0 is snippets only. Default from settings (6)." }, "type": "number", "required": false },
                { "name": "max_source_chars", "description": { "en": "Fetched characters kept per source, 1 or more, no upper limit. Default from settings (4000)." }, "type": "number", "required": false },
                { "name": "rounds", "description": { "en": "Search rounds, 1 or more, no upper limit. Later rounds plan follow-ups from the gaps. Default from settings (2)." }, "type": "number", "required": false },
                { "name": "plan_with_model", "description": { "en": "Ask the model to plan sub-queries. Off uses a fixed facet plan. Default from settings (on)." }, "type": "boolean", "required": false },
                { "name": "synthesize", "description": { "en": "Write a cited synthesis. Off returns the evidence report only. Default from settings (on)." }, "type": "boolean", "required": false },
                { "name": "function_type", "description": { "en": "Function binding for planning and synthesis: CHAT, SUMMARY, TITLE_GENERATION, MEMORY, UI_CONTROLLER, TRANSLATION, GREP, ROLE_RESPONSE_PLANNER. Default from settings (CHAT)." }, "type": "string", "required": false },
                { "name": "save_report", "description": { "en": "Save the report as Markdown in the plugin config dir, deep_research_reports. Default from settings (off)." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "web_search_status",
            "description": { "zh": "查看网络搜索的当前配置：默认搜索引擎、已配置 API Key 的服务商（只显示是否配置，不显示 Key）、缓存状态。", "en": "Show the current web search setup: default provider, which providers have an API key configured (yes/no only, never the key itself), cache state with entry count and age, and the last error recorded per engine with its age. Takes no parameters." },
            "parameters": []
        }
    ]
}*/

import { loadWebSearchConfig, configuredKeyedProviders, providerInfo, type WebSearchConfig } from "../config";
import { defaultSearchRuntime, deepSearch, lastEngineErrors, renderWebSearch, searchCacheStatus, searchImages, searchScholar, searchWeb, webFetch, type SearchContext } from "../search";
import { deepResearch, type DeepResearchOptions } from "../deep_research";

async function context(): Promise<SearchContext> {
  const config: WebSearchConfig = await loadWebSearchConfig({
    configDir: ToolPkg.getConfigDir(),
    files: Tools.Files,
  });
  return { config, runtime: defaultSearchRuntime(), getEnv: (name: string) => getEnv(name) };
}

async function wrap<TParams>(handler: (params: TParams) => Promise<unknown>, params: TParams): Promise<void> {
  try {
    complete(await handler(params));
  } catch (error) {
    complete({ success: false, message: error instanceof Error ? error.message : String(error) });
  }
}

interface SearchParams {
  query: string;
  max_results?: number;
  provider?: string;
  freshness?: "day" | "week" | "month" | "year";
  search_depth?: "basic" | "advanced";
  topic?: "general" | "news";
  days?: number;
  include_images?: boolean;
  include_raw_content?: boolean;
  include_domains?: string[] | string;
  exclude_domains?: string[] | string;
  include_answer?: boolean;
  engine?: string;
  content_size?: "medium" | "high";
  api_key?: string;
}

/** Accepts a domain list as an array or a comma-separated string. */
function asStringList(value: string[] | string | undefined): string[] | undefined {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === "string" && value.trim()) return value.split(",").map((v) => v.trim()).filter(Boolean);
  return undefined;
}

async function webSearch(params: SearchParams): Promise<unknown> {
  const ctx = await context();
  const text = await renderWebSearch({
    query: params.query,
    maxResults: params.max_results,
    provider: params.provider,
    freshness: params.freshness,
    deep: params.search_depth === "advanced" ? true : undefined,
    searchDepth: params.search_depth,
    topic: params.topic,
    days: params.days,
    includeImages: params.include_images,
    includeRawContent: params.include_raw_content,
    includeDomains: asStringList(params.include_domains),
    excludeDomains: asStringList(params.exclude_domains),
    includeAnswer: params.include_answer,
    engine: params.engine,
    contentSize: params.content_size,
    apiKey: params.api_key,
  }, ctx);
  return { success: true, results: text };
}

async function combinedSearch(params: { query: string; platforms?: string; max_results?: number }): Promise<unknown> {
  const ctx = await context();
  const platforms = (params.platforms ?? "bing,baidu,sogou,quark").split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);
  const sections: string[] = [];
  for (const platform of platforms) {
    sections.push(await renderWebSearch({ query: params.query, maxResults: params.max_results, provider: platform }, ctx));
  }
  return { success: true, results: sections.join("\n\n") };
}

async function engineSearch(engine: string, params: SearchParams): Promise<unknown> {
  const ctx = await context();
  const text = await renderWebSearch({ query: params.query, maxResults: params.max_results, provider: engine, freshness: params.freshness }, ctx);
  return { success: true, results: text };
}

async function imageSearch(params: { query: string; engine?: string }): Promise<unknown> {
  const ctx = await context();
  return { success: true, results: await searchImages(params, ctx) };
}

async function fetchPage(params: { url: string }): Promise<unknown> {
  const ctx = await context();
  return { success: true, results: await webFetch(params.url, ctx) };
}

async function deepSearchTool(params: { query: string; sub_queries?: string[]; max_results?: number; provider?: string }): Promise<unknown> {
  const ctx = await context();
  return { success: true, results: await deepSearch({ query: params.query, subQueries: params.sub_queries, maxResults: params.max_results, provider: params.provider }, ctx) };
}

interface DeepResearchParams {
  query: string;
  sub_queries?: string[];
  provider?: string;
  freshness?: "day" | "week" | "month" | "year";
  include_domains?: string[] | string;
  exclude_domains?: string[] | string;
  max_sub_queries?: number;
  results_per_query?: number;
  max_sources?: number;
  fetch_top_sources?: number;
  max_source_chars?: number;
  rounds?: number;
  plan_with_model?: boolean;
  synthesize?: boolean;
  function_type?: string;
  save_report?: boolean;
}

async function deepResearchTool(params: DeepResearchParams): Promise<unknown> {
  const ctx = await context();
  const options: DeepResearchOptions = {
    query: params.query,
    subQueries: params.sub_queries,
    provider: params.provider,
    freshness: params.freshness,
    includeDomains: asStringList(params.include_domains),
    excludeDomains: asStringList(params.exclude_domains),
    maxSubQueries: params.max_sub_queries,
    resultsPerQuery: params.results_per_query,
    maxSources: params.max_sources,
    fetchTopSources: params.fetch_top_sources,
    maxSourceChars: params.max_source_chars,
    rounds: params.rounds,
    planWithModel: params.plan_with_model,
    synthesize: params.synthesize,
    functionType: params.function_type,
    saveReport: params.save_report,
  };
  const result = await deepResearch(options, ctx, Tools.Chat, { configDir: ToolPkg.getConfigDir(), files: Tools.Files });
  return {
    success: result.success,
    results: result.report,
    plan: result.plan,
    plan_source: result.planSource,
    sources: result.sources,
    synthesis: result.synthesis,
    model_used: result.modelUsed,
    warnings: result.warnings,
    saved_report_path: result.savedReportPath,
    limits: result.limits,
  };
}

async function scholarSearch(params: { query: string; max_results?: number }): Promise<unknown> {
  const ctx = await context();
  return { success: true, results: await searchScholar(params, ctx) };
}

function formatAge(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60} min ago`;
}

async function status(): Promise<unknown> {
  const ctx = await context();
  const keyed = configuredKeyedProviders(ctx.config, ctx.getEnv);
  const providerLabel = ctx.config.provider === "auto" ? "auto" : providerInfo(ctx.config.provider)?.label ?? ctx.config.provider;
  const now = ctx.runtime.now();
  const cache = searchCacheStatus();
  const cacheDetail = cache.entries === 0
    ? "0 entries"
    : `${cache.entries} ${cache.entries === 1 ? "entry" : "entries"}, newest ${cache.newestAt !== null ? formatAge(cache.newestAt, now) : "unknown"}, oldest ${cache.oldestAt !== null ? formatAge(cache.oldestAt, now) : "unknown"}`;
  const engineErrors = lastEngineErrors();
  const lines = [
    `Web search provider: ${providerLabel}`,
    `Keyed providers with a key configured: ${keyed.length > 0 ? keyed.map((id) => providerInfo(id)?.label ?? id).join(", ") : "none (keyless engines will be used)"}`,
    `Keyless fallback order: ${ctx.config.fallbackOrder.join(", ")}`,
    `Default results: ${ctx.config.maxResults}, timeout: ${ctx.config.timeoutMs}ms, safe search: ${ctx.config.safeSearch}, region: ${ctx.config.region || "default"}, language: ${ctx.config.language || "default"}`,
    `Cache: ${ctx.config.cacheEnabled ? `on (${Math.round(ctx.config.cacheTtlMs / 60000)} min)` : "off"}, ${cacheDetail}. A repeat of the same query and settings within the cache time returns the cached answer, so judge a fresh patch with a new query formulation.`,
    engineErrors.length > 0
      ? `Last engine errors (most recent first): ${engineErrors.map((record) => `${record.engine}: ${record.message} (${formatAge(record.at, now)})`).join("; ")}`
      : "Last engine errors: none recorded this session.",
    `Deep Research: ${ctx.config.deepResearchEnabled ? "on" : "off"}`,
    `Deep research defaults: ${ctx.config.deepMaxSubQueries} sub-queries, ${ctx.config.deepResultsPerQuery} results per query, ${ctx.config.deepMaxSources} sources, fetch top ${ctx.config.deepFetchTopSources} (${ctx.config.deepMaxSourceChars} chars each), ${ctx.config.deepRounds} round(s), model planning ${ctx.config.deepPlanWithModel ? "on" : "off"}, synthesis ${ctx.config.deepSynthesize ? "on" : "off"} via ${ctx.config.deepFunctionType}, save reports ${ctx.config.deepSaveReports ? "on" : "off"}.`,
    "Add an API key in Web Search settings (Tavily, Brave, Serper, and more) to use the keyed providers.",
  ];
  return { success: true, results: lines.join("\n") };
}

exports.web_search = (params: SearchParams) => wrap(webSearch, params);
exports.search = (params: SearchParams) => wrap(webSearch, params);
exports.combined_search = (params: { query: string; platforms?: string; max_results?: number }) => wrap(combinedSearch, params);
exports.search_duckduckgo = (params: SearchParams) => wrap((p: SearchParams) => engineSearch("duckduckgo", p), params);
exports.search_bing = (params: SearchParams) => wrap((p: SearchParams) => engineSearch("bing", p), params);
exports.search_baidu = (params: SearchParams) => wrap((p: SearchParams) => engineSearch("baidu", p), params);
exports.search_sogou = (params: SearchParams) => wrap((p: SearchParams) => engineSearch("sogou", p), params);
exports.search_quark = (params: SearchParams) => wrap((p: SearchParams) => engineSearch("quark", p), params);
exports.search_brave = (params: SearchParams) => wrap((p: SearchParams) => engineSearch("brave", p), params);
exports.search_google = (params: SearchParams) => wrap((p: SearchParams) => engineSearch("google", p), params);
exports.search_scholar = (params: { query: string; max_results?: number }) => wrap(scholarSearch, params);
exports.search_images = (params: { query: string; engine?: string }) => wrap(imageSearch, params);
exports.web_fetch = (params: { url: string }) => wrap(fetchPage, params);
exports.deep_research = (params: DeepResearchParams) => wrap(deepResearchTool, params);
exports.deep_search = (params: { query: string; sub_queries?: string[]; max_results?: number; provider?: string }) => wrap(deepSearchTool, params);
exports.web_search_status = () => wrap(status, undefined as never);
