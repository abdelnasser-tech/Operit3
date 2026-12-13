/* METADATA
{
    "api_version": "2.0.0",
    "name": "ai_providers_hub_tools",
    "display_name": { "en": "AI Providers Hub Tools" },
    "description": {
        "en": "GLM coding models via Z.ai or BigModel (the provider surface behind ZCode; Coding Plan OpenAI or Anthropic protocol, or a custom base URL), Poolside coding models (OpenAI-compatible, hosted, self-managed, or OpenRouter), Querit AI web search, official Mage and Suno remote MCP presets (account sign-in, no API key), Hugging Face Hub model/dataset/space search, and an A2A agent client (discover agent cards, send message/send, poll tasks/get) plus an agent card builder and validator. API keys are allowed and live only in this package settings; no tool ever returns a key. Operit now serves itself as an A2A agent natively: enable it in External HTTP Chat settings, and the host serves /.well-known/agent-card.json plus JSON-RPC message/send and tasks/get at /a2a. build_agent_card remains for building or validating a card for another agent or a proxy; it does not start or configure the native server."
    },
    "category": "AI",
    "tools": [
        { "name": "poolside_list_models", "description": { "en": "List Poolside models from GET /v1/models on the configured access method (hosted, self-managed, or OpenRouter)." }, "parameters": [] },
        { "name": "poolside_chat", "description": { "en": "Chat with a Poolside coding model via POST /v1/chat/completions. Thinking is on by default on hosted inference, so reasoning_content is returned separately when present. extra_body_json passes any extra OpenAI-compatible fields through verbatim." }, "parameters": [
            { "name": "prompt", "description": { "en": "User prompt." }, "type": "string", "required": true },
            { "name": "model", "description": { "en": "Model id. Default is the configured model (poolside/laguna-s-2.1)." }, "type": "string", "required": false },
            { "name": "system", "description": { "en": "Optional system prompt." }, "type": "string", "required": false },
            { "name": "temperature", "description": { "en": "0 or more, no upper limit. Default is the configured value (0.7)." }, "type": "number", "required": false },
            { "name": "max_tokens", "description": { "en": "Max output tokens, 1 or more, no upper limit. Default is the configured value (4096)." }, "type": "number", "required": false },
            { "name": "extra_body_json", "description": { "en": "Extra request fields as a JSON object string, merged into the request body." }, "type": "string", "required": false }
        ] },
        { "name": "querit_search", "description": { "en": "Search the web with Querit, an AI search API built for LLMs. Needs a Querit API key; free tier is 1000 searches per month. extra_body_json passes extra fields such as country or language filters through verbatim." }, "parameters": [
            { "name": "query", "description": { "en": "Search query." }, "type": "string", "required": true },
            { "name": "count", "description": { "en": "Results to return, 1 or more, no upper limit. Default is the configured value (10)." }, "type": "number", "required": false },
            { "name": "extra_body_json", "description": { "en": "Extra request fields as a JSON object string." }, "type": "string", "required": false }
        ] },
        { "name": "huggingface_search", "description": { "en": "Search Hugging Face Hub models, datasets, or spaces. Works without a token; a configured token raises rate limits. Filters are facet tags such as gguf or license:mit, repeated filters combine with AND." }, "parameters": [
            { "name": "kind", "description": { "en": "models, datasets, or spaces. Default models." }, "type": "string", "required": false },
            { "name": "search", "description": { "en": "Free-text search, e.g. qwen3 gguf." }, "type": "string", "required": false },
            { "name": "sort", "description": { "en": "downloads, likes, lastModified, trendingScore, or createdAt. Default is the configured sort." }, "type": "string", "required": false },
            { "name": "direction", "description": { "en": "-1 descending (default) or 1 ascending." }, "type": "number", "required": false },
            { "name": "limit", "description": { "en": "Results, 1 or more; the Hugging Face API caps one page at 1000. Default is the configured limit (20)." }, "type": "number", "required": false },
            { "name": "pipeline_tag", "description": { "en": "Model task filter, e.g. text-generation. Models only." }, "type": "string", "required": false },
            { "name": "author", "description": { "en": "Author or organization filter." }, "type": "string", "required": false },
            { "name": "filters", "description": { "en": "Facet filter tags, e.g. [\"gguf\", \"license:mit\"]." }, "type": "array", "required": false }
        ] },
        { "name": "a2a_discover", "description": { "en": "Fetch and validate a remote A2A agent card from <base>/.well-known/agent-card.json. Returns name, skills, capabilities, and the JSON-RPC endpoint to send to." }, "parameters": [
            { "name": "base_url", "description": { "en": "Agent base URL, or the full agent-card.json URL." }, "type": "string", "required": true }
        ] },
        { "name": "a2a_send", "description": { "en": "Send a message to a remote A2A agent with JSON-RPC message/send. Give either endpoint (from a2a_discover) or base_url to discover first. Returns the task or message result and its readable text." }, "parameters": [
            { "name": "text", "description": { "en": "Message text for the remote agent." }, "type": "string", "required": true },
            { "name": "endpoint", "description": { "en": "JSON-RPC endpoint URL from the agent card." }, "type": "string", "required": false },
            { "name": "base_url", "description": { "en": "Agent base URL; the card is fetched first to find the endpoint." }, "type": "string", "required": false },
            { "name": "bearer_token", "description": { "en": "Bearer token for this call. Default is the configured A2A token. Never stored from this parameter." }, "type": "string", "required": false },
            { "name": "context_id", "description": { "en": "Context id grouping related tasks." }, "type": "string", "required": false },
            { "name": "task_id", "description": { "en": "Existing task id to continue, e.g. after input-required." }, "type": "string", "required": false },
            { "name": "blocking", "description": { "en": "Wait for the task to finish when the agent supports it." }, "type": "boolean", "required": false },
            { "name": "history_length", "description": { "en": "History messages to include in the result." }, "type": "number", "required": false }
        ] },
        { "name": "a2a_get_task", "description": { "en": "Poll a remote A2A task with JSON-RPC tasks/get." }, "parameters": [
            { "name": "endpoint", "description": { "en": "JSON-RPC endpoint URL from the agent card." }, "type": "string", "required": true },
            { "name": "task_id", "description": { "en": "Task id from a2a_send." }, "type": "string", "required": true },
            { "name": "bearer_token", "description": { "en": "Bearer token for this call. Default is the configured A2A token." }, "type": "string", "required": false },
            { "name": "history_length", "description": { "en": "History messages to include." }, "type": "number", "required": false }
        ] },
        { "name": "build_agent_card", "description": { "en": "Build and validate an A2A agent card JSON for another agent or a proxy. Operit serves itself natively when A2A is enabled in External HTTP Chat settings (card at /.well-known/agent-card.json, JSON-RPC at /a2a); this tool does not start or configure that native server." }, "parameters": [
            { "name": "name", "description": { "en": "Agent name." }, "type": "string", "required": true },
            { "name": "description", "description": { "en": "What the agent does." }, "type": "string", "required": true },
            { "name": "url", "description": { "en": "JSON-RPC endpoint URL callers will POST to." }, "type": "string", "required": true },
            { "name": "version", "description": { "en": "Agent version, e.g. 1.0.0." }, "type": "string", "required": false },
            { "name": "skills_json", "description": { "en": "Skills as a JSON array string: [{id, name, description, tags, examples}]. Default is one general chat skill." }, "type": "string", "required": false },
            { "name": "protocol_version", "description": { "en": "A2A protocol version. Default 0.3.0." }, "type": "string", "required": false },
            { "name": "streaming", "description": { "en": "Advertise streaming. Only true if the serving host really streams." }, "type": "boolean", "required": false },
            { "name": "push_notifications", "description": { "en": "Advertise push notifications. Only true if really supported." }, "type": "boolean", "required": false }
        ] },
        { "name": "glm_list_models", "description": { "en": "List GLM models from the configured Z.ai or BigModel access method. Coding Plan, Team, and pay-as-you-go keys are not interchangeable; the key must match glm_access." }, "parameters": [] },
        { "name": "glm_chat", "description": { "en": "Chat with a GLM model (default glm-5.4) through the configured Z.ai or BigModel endpoint, OpenAI or Anthropic protocol per glm_access. extra_body_json passes any extra fields through verbatim, e.g. thinking controls." }, "parameters": [
            { "name": "prompt", "description": { "en": "User prompt." }, "type": "string", "required": true },
            { "name": "model", "description": { "en": "Model id, e.g. glm-5.4, glm-5.3, glm-5.3-flash. Default is the configured model." }, "type": "string", "required": false },
            { "name": "system", "description": { "en": "Optional system prompt." }, "type": "string", "required": false },
            { "name": "temperature", "description": { "en": "0 or more, no upper limit. Default is the configured value (0.7)." }, "type": "number", "required": false },
            { "name": "max_tokens", "description": { "en": "Max output tokens, 1 or more, no upper limit. Default is the configured value (4096)." }, "type": "number", "required": false },
            { "name": "extra_body_json", "description": { "en": "Extra request fields as a JSON object string, merged into the request body." }, "type": "string", "required": false }
        ] },
        { "name": "mcp_preset", "description": { "en": "Return import-ready remote MCP config for an official connector: mage (image, video, audio generation paid in Gems) or suno (music generation on Suno plan credits). Both use account sign-in, no API key. Suno has no public self-serve API key; this preset is the official route." }, "parameters": [
            { "name": "preset", "description": { "en": "mage or suno." }, "type": "string", "required": true }
        ] },
        { "name": "get_ai_providers_settings", "description": { "en": "Show AI Providers Hub settings. Keys are shown only as configured yes/no, never the key itself." }, "parameters": [] },
        { "name": "update_ai_providers_settings", "description": { "en": "Change AI Providers Hub settings, including API keys. Only the fields given are changed; pass an empty string to clear a key." }, "parameters": [
            { "name": "poolside_access", "description": { "en": "hosted, self_managed, or openrouter." }, "type": "string", "required": false },
            { "name": "poolside_base_url", "description": { "en": "Self-managed base URL, e.g. https://my-host/v1." }, "type": "string", "required": false },
            { "name": "poolside_api_key", "description": { "en": "Poolside or OpenRouter API key." }, "type": "string", "required": false },
            { "name": "poolside_model", "description": { "en": "Default Poolside model id." }, "type": "string", "required": false },
            { "name": "poolside_temperature", "description": { "en": "Default temperature, 0 or more, no upper limit." }, "type": "number", "required": false },
            { "name": "poolside_max_tokens", "description": { "en": "Default max output tokens, 1 or more, no upper limit." }, "type": "number", "required": false },
            { "name": "querit_api_key", "description": { "en": "Querit API key." }, "type": "string", "required": false },
            { "name": "querit_count", "description": { "en": "Default Querit result count, 1 or more, no upper limit." }, "type": "number", "required": false },
            { "name": "huggingface_token", "description": { "en": "Hugging Face token. Optional." }, "type": "string", "required": false },
            { "name": "hf_limit", "description": { "en": "Default Hugging Face limit, 1 or more; the API caps one page at 1000." }, "type": "number", "required": false },
            { "name": "hf_sort", "description": { "en": "downloads, likes, lastModified, trendingScore, or createdAt." }, "type": "string", "required": false },
            { "name": "glm_access", "description": { "en": "zai_coding, zai_anthropic, bigmodel_coding, bigmodel_anthropic, or custom." }, "type": "string", "required": false },
            { "name": "glm_protocol", "description": { "en": "openai or anthropic. Used only for custom access; presets imply their protocol." }, "type": "string", "required": false },
            { "name": "glm_base_url", "description": { "en": "Custom GLM base URL. Used only for custom access." }, "type": "string", "required": false },
            { "name": "glm_api_key", "description": { "en": "GLM API key matching glm_access (Coding Plan, Team, or pay-as-you-go; not interchangeable)." }, "type": "string", "required": false },
            { "name": "glm_model", "description": { "en": "Default GLM model id, e.g. glm-5.4." }, "type": "string", "required": false },
            { "name": "glm_temperature", "description": { "en": "Default GLM temperature, 0 or more, no upper limit." }, "type": "number", "required": false },
            { "name": "glm_max_tokens", "description": { "en": "Default GLM max output tokens, 1 or more, no upper limit." }, "type": "number", "required": false },
            { "name": "a2a_bearer_token", "description": { "en": "Default bearer token for remote A2A agents." }, "type": "string", "required": false },
            { "name": "timeout_seconds", "description": { "en": "HTTP timeout in seconds, 1 or more, no upper limit." }, "type": "number", "required": false }
        ] }
    ]
}*/

import {
  A2A_SERVER_LIMIT, a2aGetTaskRequest, a2aSendRequest, agentCardUrl, buildAgentCard, glmChatRequest,
  glmModelsRequest, glmProtocol, mcpPreset, parseGlmChat, requireGlmKey,
  hfHeaders, hfSearchUrl, loadConfig, normalizeProvidersConfig, parseA2aResponse,
  parseAgentCard, parseHfRows, parseModelList, parsePoolsideChat, parseQueritResults,
  poolsideBaseUrl, poolsideChatRequest, poolsideHeaders, queritSearchRequest, redactedConfig,
  requireOk, requirePoolsideKey, saveConfig, validateAgentCard,
  type FileDeps, type HfKind, type HttpCaller, type HttpRequest,
} from "../core.js";

function deps(): FileDeps {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

function wrap<T>(handler: (params: T) => Promise<unknown>, params: T): Promise<void> {
  return handler(params).then(
    (result) => { complete(result); },
    (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); },
  );
}

function requireText(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new Error(name + " is required");
  return value.trim();
}
function optText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
function optNum(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
function extraBody(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const parsed = JSON.parse(value) as unknown;
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("extra_body_json must be a JSON object string.");
  }
  return parsed as Record<string, unknown>;
}

async function httpCaller(timeoutSeconds: number): Promise<HttpCaller> {
  return async (request: HttpRequest) => {
    const response: any = await Tools.Net.http({
      url: request.url,
      method: request.method,
      headers: request.headers,
      body: request.body,
      read_timeout: Math.min(2147483647, timeoutSeconds * 1000),
      connect_timeout: Math.min(2147483647, timeoutSeconds * 1000),
    });
    return {
      status: typeof response?.statusCode === "number" ? response.statusCode : 0,
      body: String(response?.content ?? ""),
    };
  };
}

async function poolsideListModels(): Promise<unknown> {
  const cfg = await loadConfig(deps());
  requirePoolsideKey(cfg);
  const call = await httpCaller(cfg.timeoutSeconds);
  const response = await call({ url: poolsideBaseUrl(cfg) + "/models", method: "GET", headers: poolsideHeaders(cfg) });
  requireOk(response, "Poolside");
  const models = parseModelList(response.body, "Poolside");
  return { success: true, results: models.length ? models.join("\n") : "No models returned.", models, access: cfg.poolsideAccess };
}

async function poolsideChat(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  requirePoolsideKey(cfg);
  const prompt = requireText(params.prompt, "prompt");
  const call = await httpCaller(cfg.timeoutSeconds);
  const request = poolsideChatRequest(cfg, prompt, {
    model: optText(params.model) || undefined,
    system: optText(params.system) || undefined,
    temperature: optNum(params.temperature),
    maxTokens: optNum(params.max_tokens),
    extraBody: extraBody(params.extra_body_json),
  });
  const response = await call(request);
  requireOk(response, "Poolside");
  const parsed = parsePoolsideChat(response.body);
  return { success: true, results: parsed.content, ...parsed };
}

async function queritSearch(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const query = requireText(params.query, "query");
  const count = Math.max(1, Math.floor(optNum(params.count) ?? cfg.queritCount));
  const call = await httpCaller(cfg.timeoutSeconds);
  const response = await call(queritSearchRequest(cfg, query, count, extraBody(params.extra_body_json)));
  requireOk(response, "Querit");
  const results = parseQueritResults(response.body);
  const lines = results.map((r, i) => (i + 1) + ". " + r.title + " (" + r.siteName + ")\n" + r.url + "\n" + r.snippet);
  return { success: true, results: lines.length ? lines.join("\n\n") : "No results.", search_results: results };
}

async function hfSearch(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const kind: HfKind = params.kind === "datasets" || params.kind === "spaces" ? params.kind : "models";
  const url = hfSearchUrl(cfg, kind, {
    search: optText(params.search) || undefined,
    sort: optText(params.sort) || undefined,
    direction: optNum(params.direction),
    limit: optNum(params.limit),
    pipelineTag: optText(params.pipeline_tag) || undefined,
    author: optText(params.author) || undefined,
    filters: Array.isArray(params.filters) ? params.filters.filter((f): f is string => typeof f === "string") : undefined,
  });
  const call = await httpCaller(cfg.timeoutSeconds);
  const response = await call({ url, method: "GET", headers: hfHeaders(cfg) });
  requireOk(response, "Hugging Face");
  const rows = parseHfRows(response.body);
  const lines = rows.map((r) =>
    r.id + (r.pipelineTag ? " [" + r.pipelineTag + "]" : "") +
    (r.downloads !== null ? " downloads " + r.downloads : "") +
    (r.likes !== null ? " likes " + r.likes : "") +
    (r.gated ? " gated" : ""));
  return { success: true, results: lines.length ? lines.join("\n") : "No results.", kind, rows };
}

async function discover(baseUrl: string, timeoutSeconds: number): Promise<{ card: ReturnType<typeof parseAgentCard>; problems: string[]; cardUrl: string }> {
  const cardUrl = agentCardUrl(baseUrl);
  const call = await httpCaller(timeoutSeconds);
  const response = await call({ url: cardUrl, method: "GET", headers: { Accept: "application/json" } });
  requireOk(response, "A2A agent card");
  const card = parseAgentCard(response.body);
  return { card, problems: validateAgentCard(card), cardUrl };
}

async function a2aDiscover(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const { card, problems, cardUrl } = await discover(requireText(params.base_url, "base_url"), cfg.timeoutSeconds);
  const lines = [
    card.name + " " + card.version + (card.protocolVersion ? " (A2A " + card.protocolVersion + ")" : ""),
    card.description,
    "Endpoint: " + card.url,
    "Skills: " + (card.skills.map((s) => s.id + " - " + s.name).join("; ") || "(none)"),
    problems.length ? "Card problems: " + problems.join(", ") : "Card is valid.",
  ];
  return { success: true, results: lines.join("\n"), card, problems, card_url: cardUrl };
}

async function a2aSend(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const text = requireText(params.text, "text");
  let endpoint = optText(params.endpoint);
  if (endpoint === "") {
    const baseUrl = optText(params.base_url);
    if (baseUrl === "") throw new Error("Give endpoint or base_url.");
    const { card, problems } = await discover(baseUrl, cfg.timeoutSeconds);
    if (card.url === "") throw new Error("Agent card has no url endpoint. Problems: " + problems.join(", "));
    endpoint = card.url;
  }
  const token = optText(params.bearer_token) || cfg.a2aBearerToken;
  const call = await httpCaller(cfg.timeoutSeconds);
  const response = await call(a2aSendRequest(endpoint, text, token, {
    contextId: optText(params.context_id) || undefined,
    taskId: optText(params.task_id) || undefined,
    blocking: typeof params.blocking === "boolean" ? params.blocking : undefined,
    historyLength: optNum(params.history_length),
  }));
  requireOk(response, "A2A agent");
  const parsed = parseA2aResponse(response.body);
  if (parsed.error) throw new Error(parsed.error);
  return { success: true, results: parsed.text || JSON.stringify(parsed.result, null, 2), endpoint, result: parsed.result };
}

async function a2aGetTask(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const token = optText(params.bearer_token) || cfg.a2aBearerToken;
  const call = await httpCaller(cfg.timeoutSeconds);
  const response = await call(a2aGetTaskRequest(
    requireText(params.endpoint, "endpoint"),
    requireText(params.task_id, "task_id"),
    token,
    optNum(params.history_length),
  ));
  requireOk(response, "A2A agent");
  const parsed = parseA2aResponse(response.body);
  if (parsed.error) throw new Error(parsed.error);
  return { success: true, results: parsed.text || JSON.stringify(parsed.result, null, 2), result: parsed.result };
}

async function buildCard(params: Record<string, unknown>): Promise<unknown> {
  let skills = [{ id: "chat", name: "Chat", description: "General chat and task help.", tags: ["chat"], examples: ["Summarize this document."] }];
  if (typeof params.skills_json === "string" && params.skills_json.trim() !== "") {
    const parsed = JSON.parse(params.skills_json) as unknown;
    if (!Array.isArray(parsed)) throw new Error("skills_json must be a JSON array string.");
    skills = parsed as typeof skills;
  }
  const card = buildAgentCard({
    name: requireText(params.name, "name"),
    description: requireText(params.description, "description"),
    url: requireText(params.url, "url"),
    version: optText(params.version) || "1.0.0",
    protocolVersion: optText(params.protocol_version) || undefined,
    skills,
    streaming: params.streaming === true,
    pushNotifications: params.push_notifications === true,
  });
  const problems = validateAgentCard(parseAgentCard(JSON.stringify(card)));
  return {
    success: true,
    results: JSON.stringify(card, null, 2) + "\n\n" + (problems.length ? "Problems: " + problems.join(", ") + "\n" : "Card is valid.\n") + A2A_SERVER_LIMIT,
    card, problems, limit: A2A_SERVER_LIMIT,
  };
}

async function glmListModels(): Promise<unknown> {
  const cfg = await loadConfig(deps());
  requireGlmKey(cfg);
  const call = await httpCaller(cfg.timeoutSeconds);
  const response = await call(glmModelsRequest(cfg));
  requireOk(response, "GLM");
  const models = parseModelList(response.body, "GLM");
  return { success: true, results: models.length ? models.join("\n") : "No models returned.", models, access: cfg.glmAccess, protocol: glmProtocol(cfg) };
}

async function glmChat(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  requireGlmKey(cfg);
  const prompt = requireText(params.prompt, "prompt");
  const call = await httpCaller(cfg.timeoutSeconds);
  const response = await call(glmChatRequest(cfg, prompt, {
    model: optText(params.model) || undefined,
    system: optText(params.system) || undefined,
    temperature: optNum(params.temperature),
    maxTokens: optNum(params.max_tokens),
    extraBody: extraBody(params.extra_body_json),
  }));
  requireOk(response, "GLM");
  const parsed = parseGlmChat(response.body);
  return { success: true, results: parsed.content, ...parsed, access: cfg.glmAccess, protocol: glmProtocol(cfg) };
}

async function mcpPresetTool(params: Record<string, unknown>): Promise<unknown> {
  const preset = mcpPreset(requireText(params.preset, "preset"));
  const lines = [
    preset.name + " MCP: " + preset.url + " (" + preset.transport + ")",
    preset.auth,
    preset.notes,
    "Import this config in MCP settings:",
    JSON.stringify(preset.config, null, 2),
  ];
  return { success: true, results: lines.join("\n\n"), preset };
}

async function getSettings(): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const view = redactedConfig(cfg);
  return { success: true, results: JSON.stringify(view, null, 2), ...view };
}

async function updateSettings(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const map: Record<string, string> = {
    poolside_access: "poolsideAccess",
    poolside_base_url: "poolsideBaseUrl",
    poolside_api_key: "poolsideApiKey",
    poolside_model: "poolsideModel",
    poolside_temperature: "poolsideTemperature",
    poolside_max_tokens: "poolsideMaxTokens",
    querit_api_key: "queritApiKey",
    querit_count: "queritCount",
    huggingface_token: "huggingFaceToken",
    hf_limit: "hfLimit",
    hf_sort: "hfSort",
    glm_access: "glmAccess",
    glm_protocol: "glmProtocol",
    glm_base_url: "glmBaseUrl",
    glm_api_key: "glmApiKey",
    glm_model: "glmModel",
    glm_temperature: "glmTemperature",
    glm_max_tokens: "glmMaxTokens",
    a2a_bearer_token: "a2aBearerToken",
    timeout_seconds: "timeoutSeconds",
  };
  const overrides: Record<string, unknown> = {};
  for (const [from, to] of Object.entries(map)) {
    if (params[from] !== undefined) overrides[to] = params[from];
  }
  const next = normalizeProvidersConfig({ ...cfg, ...overrides });
  await saveConfig(deps(), next);
  const view = redactedConfig(next);
  return { success: true, results: "AI Providers Hub settings saved. Keys are stored in the package config and never returned.", ...view };
}

exports.poolside_list_models = () => wrap(poolsideListModels, undefined as never);
exports.poolside_chat = (params: Record<string, unknown>) => wrap(poolsideChat, params);
exports.querit_search = (params: Record<string, unknown>) => wrap(queritSearch, params);
exports.huggingface_search = (params: Record<string, unknown>) => wrap(hfSearch, params);
exports.a2a_discover = (params: Record<string, unknown>) => wrap(a2aDiscover, params);
exports.a2a_send = (params: Record<string, unknown>) => wrap(a2aSend, params);
exports.a2a_get_task = (params: Record<string, unknown>) => wrap(a2aGetTask, params);
exports.build_agent_card = (params: Record<string, unknown>) => wrap(buildCard, params);
exports.glm_list_models = () => wrap(glmListModels, undefined as never);
exports.glm_chat = (params: Record<string, unknown>) => wrap(glmChat, params);
exports.mcp_preset = (params: Record<string, unknown>) => wrap(mcpPresetTool, params);
exports.get_ai_providers_settings = () => wrap(getSettings, undefined as never);
exports.update_ai_providers_settings = (params: Record<string, unknown>) => wrap(updateSettings, params);
