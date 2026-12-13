/**
 * AI Providers Hub core (com.operit.ai_providers_hub).
 *
 * Integrations from the FMHY entries visited Dec 12, 2026:
 * - Poolside: OpenAI-compatible API. Hosted base https://inference.poolside.ai/v1,
 *   self-managed https://<model-hostname>/v1, or OpenRouter. Endpoints
 *   GET /v1/models and POST /v1/chat/completions, Bearer key, thinking on by
 *   default with reasoning_content in the response (docs.poolside.ai).
 * - Querit: POST https://api.querit.ai/v1/search, Bearer key, {query, count},
 *   results.result[] with url, title, snippet, site_name, page_age (querit.ai).
 * - Hugging Face Hub: GET https://huggingface.co/api/models|datasets|spaces
 *   with search, sort, direction, limit, pipeline_tag, author, filter.
 *   Anonymous works, a token raises limits.
 * - A2A client: GET <base>/.well-known/agent-card.json, then JSON-RPC 2.0
 *   message/send and tasks/get to the card url. Operit 2 already has an A2A
 *   client in the market UI; this exposes it as tools. Serving Operit itself
 *   as an A2A agent (Operit 1) needs a host HTTP listener, which a ToolPkg
 *   cannot provide, so build_agent_card only produces and validates the card
 *   JSON for a host or proxy to serve. That limit is stated in every result.
 * Keys live only in this package config file and are never returned.
 *
 * FMHY unvisited pass, Dec 13, 2026:
 * - ZCode is Z.ai's desktop coding agent. The useful provider surface is the
 *   GLM Coding Plan and API key endpoints it connects to: Z.ai global
 *   https://api.z.ai/api/coding/paas/v4 (OpenAI protocol) and
 *   https://api.z.ai/api/anthropic (Anthropic protocol), BigModel China
 *   https://open.bigmodel.cn/api/coding/paas/v4 and
 *   https://open.bigmodel.cn/api/anthropic (code.z.ai Connect Models and FAQ).
 *   Coding Plan keys, Team keys, and pay-as-you-go keys are not interchangeable,
 *   so access method and protocol are explicit settings and a custom base URL
 *   covers every other channel. Model glm-5.4 is the Coding Plan default.
 * - Mage and Suno have no raw HTTP path confirmed in this pass. Both offer an
 *   official remote MCP connector with account sign-in and no API key: Mage
 *   https://mcp.mage.space/mcp and Suno https://api.suno.com/mcp. The
 *   mcp_preset tool returns import-ready config for those, with the limits
 *   stated. Suno has no public self-serve API key; third-party Suno keys are
 *   not Suno keys and are not integrated.
 */

export interface ProvidersConfig {
  /** Poolside access method: hosted, self_managed, or openrouter. */
  poolsideAccess: "hosted" | "self_managed" | "openrouter";
  /** Self-managed Poolside base URL, e.g. https://my-host/v1. Used only for self_managed. */
  poolsideBaseUrl: string;
  /** Poolside API key. Empty means Poolside calls fail with an explanation. */
  poolsideApiKey: string;
  /** Default Poolside model id. */
  poolsideModel: string;
  /** Default temperature for Poolside chat, 0 or more, no upper limit. */
  poolsideTemperature: number;
  /** Default max output tokens for Poolside chat, 1 or more, no upper limit. */
  poolsideMaxTokens: number;
  /** Querit API key. */
  queritApiKey: string;
  /** Default Querit result count, 1 or more, no upper limit. */
  queritCount: number;
  /** Hugging Face token. Optional, raises Hub rate limits. */
  huggingFaceToken: string;
  /** Default Hugging Face result limit, 1 or more; the Hugging Face API caps one page at 1000. */
  hfLimit: number;
  /** Default Hugging Face sort: downloads, likes, lastModified, trendingScore, createdAt. */
  hfSort: string;
  /** GLM access method: zai_coding, zai_anthropic, bigmodel_coding, bigmodel_anthropic, or custom. */
  glmAccess: "zai_coding" | "zai_anthropic" | "bigmodel_coding" | "bigmodel_anthropic" | "custom";
  /** GLM protocol for custom access: openai or anthropic. Presets imply their protocol. */
  glmProtocol: "openai" | "anthropic";
  /** Custom GLM base URL. Used only for custom access. */
  glmBaseUrl: string;
  /** GLM API key: Coding Plan, Team, or pay-as-you-go key matching the access method. */
  glmApiKey: string;
  /** Default GLM model id, e.g. glm-5.4, glm-5.3, glm-5.3-flash. */
  glmModel: string;
  /** Default GLM temperature, 0 or more, no upper limit. */
  glmTemperature: number;
  /** Default GLM max output tokens, 1 or more, no upper limit. */
  glmMaxTokens: number;
  /** A2A bearer token sent to remote agents when a call does not name one. */
  a2aBearerToken: string;
  /** HTTP timeout in seconds for provider calls, 1 or more, no upper limit. */
  timeoutSeconds: number;
}

export function defaultProvidersConfig(): ProvidersConfig {
  return {
    poolsideAccess: "hosted",
    poolsideBaseUrl: "",
    poolsideApiKey: "",
    poolsideModel: "poolside/laguna-s-2.1",
    poolsideTemperature: 0.7,
    poolsideMaxTokens: 4096,
    queritApiKey: "",
    queritCount: 10,
    huggingFaceToken: "",
    hfLimit: 20,
    hfSort: "downloads",
    glmAccess: "zai_coding",
    glmProtocol: "openai",
    glmBaseUrl: "",
    glmApiKey: "",
    glmModel: "glm-5.4",
    glmTemperature: 0.7,
    glmMaxTokens: 4096,
    a2aBearerToken: "",
    timeoutSeconds: 60,
  };
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : fallback;
  return Math.min(max, Math.max(min, n));
}
function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}
function cleanString(v: unknown, fallback: string): string {
  return typeof v === "string" ? v.trim() : fallback;
}

export const HF_SORTS = ["downloads", "likes", "lastModified", "trendingScore", "createdAt"];
export const GLM_ACCESSES = ["zai_coding", "zai_anthropic", "bigmodel_coding", "bigmodel_anthropic", "custom"];

export function normalizeProvidersConfig(input: unknown): ProvidersConfig {
  const base = defaultProvidersConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  return {
    poolsideAccess: c.poolsideAccess === "self_managed" || c.poolsideAccess === "openrouter" ? c.poolsideAccess : "hosted",
    poolsideBaseUrl: cleanString(c.poolsideBaseUrl, ""),
    poolsideApiKey: cleanString(c.poolsideApiKey, ""),
    poolsideModel: cleanString(c.poolsideModel, base.poolsideModel) || base.poolsideModel,
    poolsideTemperature: clampNum(c.poolsideTemperature, 0, Number.MAX_SAFE_INTEGER, base.poolsideTemperature),
    poolsideMaxTokens: clampInt(c.poolsideMaxTokens, 1, Number.MAX_SAFE_INTEGER, base.poolsideMaxTokens),
    queritApiKey: cleanString(c.queritApiKey, ""),
    queritCount: clampInt(c.queritCount, 1, Number.MAX_SAFE_INTEGER, base.queritCount),
    huggingFaceToken: cleanString(c.huggingFaceToken, ""),
    hfLimit: clampInt(c.hfLimit, 1, Number.MAX_SAFE_INTEGER, base.hfLimit),
    hfSort: HF_SORTS.includes(c.hfSort as string) ? (c.hfSort as string) : base.hfSort,
    glmAccess: GLM_ACCESSES.includes(c.glmAccess as string) ? (c.glmAccess as ProvidersConfig["glmAccess"]) : base.glmAccess,
    glmProtocol: c.glmProtocol === "anthropic" ? "anthropic" : "openai",
    glmBaseUrl: cleanString(c.glmBaseUrl, ""),
    glmApiKey: cleanString(c.glmApiKey, ""),
    glmModel: cleanString(c.glmModel, base.glmModel) || base.glmModel,
    glmTemperature: clampNum(c.glmTemperature, 0, Number.MAX_SAFE_INTEGER, base.glmTemperature),
    glmMaxTokens: clampInt(c.glmMaxTokens, 1, Number.MAX_SAFE_INTEGER, base.glmMaxTokens),
    a2aBearerToken: cleanString(c.a2aBearerToken, ""),
    timeoutSeconds: clampInt(c.timeoutSeconds, 1, Number.MAX_SAFE_INTEGER, base.timeoutSeconds),
  };
}

/** Config view with keys replaced by configured yes/no. Keys are never returned. */
export function redactedConfig(cfg: ProvidersConfig): Record<string, unknown> {
  const { poolsideApiKey, queritApiKey, huggingFaceToken, glmApiKey, a2aBearerToken, ...rest } = cfg;
  return {
    ...rest,
    poolsideKeyConfigured: poolsideApiKey !== "",
    queritKeyConfigured: queritApiKey !== "",
    huggingFaceTokenConfigured: huggingFaceToken !== "",
    glmKeyConfigured: glmApiKey !== "",
    a2aTokenConfigured: a2aBearerToken !== "",
  };
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

export const CONFIG_FILE = "ai_providers_hub.json";

function configPath(deps: FileDeps): string {
  return (deps.configDir.endsWith("/") ? deps.configDir : deps.configDir + "/") + CONFIG_FILE;
}

export async function loadConfig(deps: FileDeps): Promise<ProvidersConfig> {
  try {
    const found = await deps.files.exists(configPath(deps));
    if (!found.exists) return defaultProvidersConfig();
    const raw = await deps.files.read(configPath(deps));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "") return defaultProvidersConfig();
    return normalizeProvidersConfig(JSON.parse(text));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(CONFIG_FILE + " is not valid JSON; nothing was overwritten.");
    return defaultProvidersConfig();
  }
}

export async function saveConfig(deps: FileDeps, cfg: ProvidersConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeProvidersConfig(cfg), null, 2));
}

/* HTTP plumbing, injected so tests never touch the network */

export interface HttpRequest {
  url: string;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
}
export interface HttpResponse {
  status: number;
  body: string;
}
export type HttpCaller = (request: HttpRequest) => Promise<HttpResponse>;

export function parseJsonBody(body: string, what: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(what + " returned non-JSON: " + body.slice(0, 200));
  }
}

export function requireOk(response: HttpResponse, what: string): void {
  if (response.status === 429) {
    throw new Error(what + " rate limited this request (HTTP 429). Stop and retry later, do not hammer the provider.");
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(what + " failed with HTTP " + response.status + ": " + response.body.slice(0, 300));
  }
}

/* Poolside */

export function poolsideBaseUrl(cfg: ProvidersConfig): string {
  if (cfg.poolsideAccess === "openrouter") return "https://openrouter.ai/api/v1";
  if (cfg.poolsideAccess === "self_managed") {
    if (cfg.poolsideBaseUrl === "") throw new Error("Poolside access is self_managed but no base URL is configured. Set poolside_base_url, e.g. https://my-host/v1.");
    return cfg.poolsideBaseUrl.replace(/\/+$/, "");
  }
  return "https://inference.poolside.ai/v1";
}

export function poolsideHeaders(cfg: ProvidersConfig): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.poolsideApiKey !== "") headers.Authorization = "Bearer " + cfg.poolsideApiKey;
  return headers;
}

export function requirePoolsideKey(cfg: ProvidersConfig): void {
  if (cfg.poolsideAccess !== "self_managed" && cfg.poolsideApiKey === "") {
    throw new Error("No Poolside API key configured. Set poolside_api_key in AI Providers Hub settings (hosted: platform.poolside.ai API Keys tab; OpenRouter: openrouter.ai keys). Self-managed endpoints with auth off need no key.");
  }
}

export interface PoolsideChatOptions {
  model?: string;
  system?: string;
  temperature?: number;
  maxTokens?: number;
  extraBody?: Record<string, unknown>;
}

export function poolsideChatRequest(cfg: ProvidersConfig, prompt: string, options: PoolsideChatOptions): HttpRequest {
  const messages: { role: string; content: string }[] = [];
  if (options.system) messages.push({ role: "system", content: options.system });
  messages.push({ role: "user", content: prompt });
  const body: Record<string, unknown> = {
    model: options.model || cfg.poolsideModel,
    messages,
    temperature: options.temperature ?? cfg.poolsideTemperature,
    max_tokens: options.maxTokens ?? cfg.poolsideMaxTokens,
    ...(options.extraBody ?? {}),
  };
  return { url: poolsideBaseUrl(cfg) + "/chat/completions", method: "POST", headers: poolsideHeaders(cfg), body: JSON.stringify(body) };
}

export function parsePoolsideChat(body: string): { content: string; reasoning: string | null; model: string | null; usage: unknown } {
  const data = parseJsonBody(body, "Poolside") as Record<string, unknown>;
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const first = (choices[0] ?? {}) as Record<string, unknown>;
  const message = (first.message ?? {}) as Record<string, unknown>;
  return {
    content: typeof message.content === "string" ? message.content : "",
    reasoning: typeof message.reasoning_content === "string" ? message.reasoning_content : null,
    model: typeof data.model === "string" ? data.model : null,
    usage: data.usage ?? null,
  };
}

export function parseModelList(body: string, what: string): string[] {
  const data = parseJsonBody(body, what) as Record<string, unknown>;
  const rows = Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : [];
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return typeof row.id === "string" ? row.id : JSON.stringify(row).slice(0, 120);
  });
}

/* Querit */

export function queritSearchRequest(cfg: ProvidersConfig, query: string, count: number, extraBody?: Record<string, unknown>): HttpRequest {
  if (cfg.queritApiKey === "") {
    throw new Error("No Querit API key configured. Set querit_api_key in AI Providers Hub settings. Free tier: 1000 searches per month.");
  }
  return {
    url: "https://api.querit.ai/v1/search",
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + cfg.queritApiKey },
    body: JSON.stringify({ query, count, ...(extraBody ?? {}) }),
  };
}

export interface QueritResult {
  url: string;
  title: string;
  snippet: string;
  siteName: string;
  pageAge: string | null;
}

export function parseQueritResults(body: string): QueritResult[] {
  const data = parseJsonBody(body, "Querit") as Record<string, unknown>;
  const results = (data.results ?? {}) as Record<string, unknown>;
  const rows = Array.isArray(results.result) ? results.result : [];
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      url: typeof row.url === "string" ? row.url : "",
      title: typeof row.title === "string" ? row.title : "",
      snippet: typeof row.snippet === "string" ? row.snippet : "",
      siteName: typeof row.site_name === "string" ? row.site_name : "",
      pageAge: typeof row.page_age === "string" ? row.page_age : null,
    };
  });
}

/* Hugging Face Hub */

export type HfKind = "models" | "datasets" | "spaces";

export interface HfSearchOptions {
  search?: string;
  sort?: string;
  direction?: number;
  limit?: number;
  pipelineTag?: string;
  author?: string;
  filters?: string[];
}

export function hfSearchUrl(cfg: ProvidersConfig, kind: HfKind, options: HfSearchOptions): string {
  const pairs: string[] = [];
  const add = (key: string, value: string) => pairs.push(encodeURIComponent(key) + "=" + encodeURIComponent(value));
  if (options.search) add("search", options.search);
  add("sort", options.sort && HF_SORTS.includes(options.sort) ? options.sort : cfg.hfSort);
  add("direction", String(options.direction === 1 ? 1 : -1));
  add("limit", String(Math.min(1000, Math.max(1, Math.floor(options.limit ?? cfg.hfLimit)))));
  if (options.pipelineTag && kind === "models") add("pipeline_tag", options.pipelineTag);
  if (options.author) add("author", options.author);
  for (const filter of options.filters ?? []) add("filter", filter);
  return "https://huggingface.co/api/" + kind + "?" + pairs.join("&");
}

export function hfHeaders(cfg: ProvidersConfig): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (cfg.huggingFaceToken !== "") headers.Authorization = "Bearer " + cfg.huggingFaceToken;
  return headers;
}

export interface HfRow {
  id: string;
  downloads: number | null;
  likes: number | null;
  pipelineTag: string | null;
  lastModified: string | null;
  gated: unknown;
  tags: string[];
}

export function parseHfRows(body: string): HfRow[] {
  const data = parseJsonBody(body, "Hugging Face");
  const rows = Array.isArray(data) ? data : [];
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: typeof row.id === "string" ? row.id : "",
      downloads: typeof row.downloads === "number" ? row.downloads : null,
      likes: typeof row.likes === "number" ? row.likes : null,
      pipelineTag: typeof row.pipeline_tag === "string" ? row.pipeline_tag : null,
      lastModified: typeof row.lastModified === "string" ? row.lastModified : null,
      gated: row.gated ?? null,
      tags: Array.isArray(row.tags) ? row.tags.filter((t): t is string => typeof t === "string").slice(0, 12) : [],
    };
  });
}

/* GLM via Z.ai / BigModel (the provider surface behind ZCode) */

export function glmProtocol(cfg: ProvidersConfig): "openai" | "anthropic" {
  if (cfg.glmAccess === "zai_anthropic" || cfg.glmAccess === "bigmodel_anthropic") return "anthropic";
  if (cfg.glmAccess === "custom") return cfg.glmProtocol;
  return "openai";
}

export function glmBaseUrl(cfg: ProvidersConfig): string {
  switch (cfg.glmAccess) {
    case "zai_coding": return "https://api.z.ai/api/coding/paas/v4";
    case "zai_anthropic": return "https://api.z.ai/api/anthropic";
    case "bigmodel_coding": return "https://open.bigmodel.cn/api/coding/paas/v4";
    case "bigmodel_anthropic": return "https://open.bigmodel.cn/api/anthropic";
    case "custom":
      if (cfg.glmBaseUrl === "") throw new Error("GLM access is custom but no base URL is configured. Set glm_base_url to the provider base, e.g. https://api.z.ai/api/coding/paas/v4.");
      return cfg.glmBaseUrl.replace(/\/+$/, "");
  }
}

export function glmHeaders(cfg: ProvidersConfig): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.glmApiKey !== "") {
    if (glmProtocol(cfg) === "anthropic") {
      headers["x-api-key"] = cfg.glmApiKey;
      headers.Authorization = "Bearer " + cfg.glmApiKey;
      headers["anthropic-version"] = "2023-06-01";
    } else {
      headers.Authorization = "Bearer " + cfg.glmApiKey;
    }
  }
  return headers;
}

export function requireGlmKey(cfg: ProvidersConfig): void {
  if (cfg.glmApiKey === "") {
    throw new Error("No GLM API key configured. Set glm_api_key in AI Providers Hub settings. Use the key type that matches glm_access: Coding Plan, Team, and pay-as-you-go keys are not interchangeable. Z.ai keys: z.ai/manage-apikey/apikey-list. BigModel keys come from the BigModel console.");
  }
}

export interface GlmChatOptions {
  model?: string;
  system?: string;
  temperature?: number;
  maxTokens?: number;
  extraBody?: Record<string, unknown>;
}

export function glmChatRequest(cfg: ProvidersConfig, prompt: string, options: GlmChatOptions): HttpRequest {
  const model = options.model || cfg.glmModel;
  const temperature = options.temperature ?? cfg.glmTemperature;
  const maxTokens = options.maxTokens ?? cfg.glmMaxTokens;
  if (glmProtocol(cfg) === "anthropic") {
    const body: Record<string, unknown> = {
      model,
      max_tokens: maxTokens,
      temperature,
      messages: [{ role: "user", content: prompt }],
      ...(options.system ? { system: options.system } : {}),
      ...(options.extraBody ?? {}),
    };
    return { url: glmBaseUrl(cfg) + "/v1/messages", method: "POST", headers: glmHeaders(cfg), body: JSON.stringify(body) };
  }
  const messages: { role: string; content: string }[] = [];
  if (options.system) messages.push({ role: "system", content: options.system });
  messages.push({ role: "user", content: prompt });
  const body: Record<string, unknown> = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    ...(options.extraBody ?? {}),
  };
  return { url: glmBaseUrl(cfg) + "/chat/completions", method: "POST", headers: glmHeaders(cfg), body: JSON.stringify(body) };
}

export function glmModelsRequest(cfg: ProvidersConfig): HttpRequest {
  const suffix = glmProtocol(cfg) === "anthropic" ? "/v1/models" : "/models";
  return { url: glmBaseUrl(cfg) + suffix, method: "GET", headers: glmHeaders(cfg) };
}

export function parseGlmChat(body: string): { content: string; reasoning: string | null; model: string | null; usage: unknown } {
  const data = parseJsonBody(body, "GLM") as Record<string, unknown>;
  if (Array.isArray(data.content)) {
    const blocks = data.content as Record<string, unknown>[];
    const text = blocks.filter((b) => b.type === "text").map((b) => String(b.text ?? "")).join("");
    const thinking = blocks.filter((b) => b.type === "thinking").map((b) => String(b.thinking ?? "")).join("");
    return {
      content: text,
      reasoning: thinking === "" ? null : thinking,
      model: typeof data.model === "string" ? data.model : null,
      usage: data.usage ?? null,
    };
  }
  return parsePoolsideChat(body);
}

/* Official remote MCP presets (account sign-in, no API key) */

export interface McpPreset {
  id: string;
  name: string;
  url: string;
  transport: "streamable-http";
  auth: string;
  notes: string;
  config: Record<string, unknown>;
}

export const MCP_PRESETS: Record<string, Omit<McpPreset, "config">> = {
  mage: {
    id: "mage",
    name: "Mage",
    url: "https://mcp.mage.space/mcp",
    transport: "streamable-http",
    auth: "Sign in with your Mage account when the MCP client connects. No API key in the config.",
    notes: "Image, video, and audio generation paid in Gems from the connected Mage account. Results are kept 30 days, so download what you want to keep. A separate Mage API key exists for server code, but its raw HTTP paths were not confirmed in this pass, so no direct HTTP provider is shipped for it.",
  },
  suno: {
    id: "suno",
    name: "Suno",
    url: "https://api.suno.com/mcp",
    transport: "streamable-http",
    auth: "Sign in with your Suno account when the MCP client connects. No API key in the config. Early-access sign-up may be required.",
    notes: "Songs use the connected Suno plan credits and land in that Suno library. Suno has no public self-serve API key as of Dec 2026; its developer API is a partner beta. Third-party Suno API keys are not Suno keys and are not integrated.",
  },
};

export function mcpPreset(id: string): McpPreset {
  const preset = MCP_PRESETS[id.trim().toLowerCase()];
  if (!preset) {
    throw new Error("Unknown MCP preset: " + id + ". Available: " + Object.keys(MCP_PRESETS).join(", ") + ".");
  }
  return {
    ...preset,
    config: {
      mcpServers: {
        [preset.id]: { url: preset.url, type: preset.transport },
      },
    },
  };
}

/* A2A client and agent card */

export function agentCardUrl(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  if (base.endsWith("/.well-known/agent-card.json") || base.endsWith("/.well-known/agent.json")) return base;
  return base + "/.well-known/agent-card.json";
}

export interface AgentCardSummary {
  name: string;
  description: string;
  version: string;
  protocolVersion: string | null;
  url: string;
  skills: { id: string; name: string; description: string }[];
  capabilities: Record<string, unknown>;
  defaultInputModes: string[];
  defaultOutputModes: string[];
}

export function parseAgentCard(body: string): AgentCardSummary {
  const card = parseJsonBody(body, "A2A agent card") as Record<string, unknown>;
  const skills = Array.isArray(card.skills) ? card.skills : [];
  return {
    name: typeof card.name === "string" ? card.name : "",
    description: typeof card.description === "string" ? card.description : "",
    version: typeof card.version === "string" ? card.version : "",
    protocolVersion: typeof card.protocolVersion === "string" ? card.protocolVersion : null,
    url: typeof card.url === "string" ? card.url : "",
    skills: skills.map((s) => {
      const skill = s as Record<string, unknown>;
      return {
        id: typeof skill.id === "string" ? skill.id : "",
        name: typeof skill.name === "string" ? skill.name : "",
        description: typeof skill.description === "string" ? skill.description : "",
      };
    }),
    capabilities: (card.capabilities ?? {}) as Record<string, unknown>,
    defaultInputModes: Array.isArray(card.defaultInputModes) ? card.defaultInputModes.filter((m): m is string => typeof m === "string") : [],
    defaultOutputModes: Array.isArray(card.defaultOutputModes) ? card.defaultOutputModes.filter((m): m is string => typeof m === "string") : [],
  };
}

export function validateAgentCard(card: AgentCardSummary): string[] {
  const problems: string[] = [];
  if (card.name === "") problems.push("name is missing");
  if (card.description === "") problems.push("description is missing");
  if (card.version === "") problems.push("version is missing");
  if (card.url === "") problems.push("url (JSON-RPC endpoint) is missing");
  if (card.skills.length === 0) problems.push("no skills listed");
  for (const skill of card.skills) {
    if (skill.id === "") problems.push("a skill has no id");
  }
  return problems;
}

export interface A2aSendOptions {
  contextId?: string;
  taskId?: string;
  acceptedOutputModes?: string[];
  blocking?: boolean;
  historyLength?: number;
  metadata?: Record<string, unknown>;
  messageId?: string;
}

export function a2aSendRequest(endpoint: string, text: string, token: string, options: A2aSendOptions): HttpRequest {
  const message: Record<string, unknown> = {
    role: "user",
    parts: [{ kind: "text", text }],
    messageId: options.messageId || "msg-" + Date.now().toString(36),
  };
  if (options.contextId) message.contextId = options.contextId;
  if (options.taskId) message.taskId = options.taskId;
  const configuration: Record<string, unknown> = {};
  if (options.acceptedOutputModes) configuration.acceptedOutputModes = options.acceptedOutputModes;
  if (options.blocking !== undefined) configuration.blocking = options.blocking;
  if (options.historyLength !== undefined) configuration.historyLength = options.historyLength;
  const params: Record<string, unknown> = { message };
  if (Object.keys(configuration).length > 0) params.configuration = configuration;
  if (options.metadata) params.metadata = options.metadata;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token !== "") headers.Authorization = "Bearer " + token;
  return {
    url: endpoint,
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: "req-" + Date.now().toString(36), method: "message/send", params }),
  };
}

export function a2aGetTaskRequest(endpoint: string, taskId: string, token: string, historyLength?: number): HttpRequest {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token !== "") headers.Authorization = "Bearer " + token;
  const params: Record<string, unknown> = { id: taskId };
  if (historyLength !== undefined) params.historyLength = historyLength;
  return {
    url: endpoint,
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: "req-" + Date.now().toString(36), method: "tasks/get", params }),
  };
}

/** Extracts readable text from an A2A Task or Message result. */
export function extractA2aText(result: unknown): string {
  const texts: string[] = [];
  const visit = (value: unknown): void => {
    if (value === null || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    const record = value as Record<string, unknown>;
    if (record.kind === "text" && typeof record.text === "string") texts.push(record.text);
    for (const key of ["artifacts", "parts", "history", "status", "message"]) {
      if (key in record) visit(record[key]);
    }
  };
  visit(result);
  return texts.join("\n");
}

export function parseA2aResponse(body: string): { result: unknown; error: string | null; text: string } {
  const data = parseJsonBody(body, "A2A agent") as Record<string, unknown>;
  if (data.error && typeof data.error === "object") {
    const err = data.error as Record<string, unknown>;
    return { result: null, error: "JSON-RPC error " + String(err.code ?? "") + ": " + String(err.message ?? JSON.stringify(err)), text: "" };
  }
  return { result: data.result ?? null, error: null, text: extractA2aText(data.result) };
}

export interface BuildCardOptions {
  name: string;
  description: string;
  version: string;
  url: string;
  protocolVersion?: string;
  skills: { id: string; name: string; description: string; tags?: string[]; examples?: string[] }[];
  streaming?: boolean;
  pushNotifications?: boolean;
  stateTransitionHistory?: boolean;
  defaultInputModes?: string[];
  defaultOutputModes?: string[];
  providerOrganization?: string;
  providerUrl?: string;
  documentationUrl?: string;
}

export function buildAgentCard(options: BuildCardOptions): Record<string, unknown> {
  const card: Record<string, unknown> = {
    protocolVersion: options.protocolVersion || "0.3.0",
    name: options.name,
    description: options.description,
    url: options.url,
    version: options.version,
    capabilities: {
      streaming: options.streaming === true,
      pushNotifications: options.pushNotifications === true,
      stateTransitionHistory: options.stateTransitionHistory === true,
    },
    defaultInputModes: options.defaultInputModes ?? ["text/plain"],
    defaultOutputModes: options.defaultOutputModes ?? ["text/plain"],
    skills: options.skills.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      tags: s.tags ?? [],
      examples: s.examples ?? [],
    })),
  };
  if (options.providerOrganization || options.providerUrl) {
    card.provider = { organization: options.providerOrganization ?? "", url: options.providerUrl ?? "" };
  }
  if (options.documentationUrl) card.documentationUrl = options.documentationUrl;
  return card;
}

export const A2A_SERVER_LIMIT =
  "Operit serves itself as an A2A agent natively: enable A2A in External HTTP Chat settings and the host " +
  "serves /.well-known/agent-card.json plus JSON-RPC message/send and tasks/get at /a2a. " +
  "This tool only builds and validates card JSON for another agent or a proxy; it does not start or " +
  "configure the native server. Use a2a_send to call other agents, including Operit itself at its /a2a URL.";
