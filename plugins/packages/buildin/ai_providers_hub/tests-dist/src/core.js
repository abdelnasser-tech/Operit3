"use strict";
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
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.A2A_SERVER_LIMIT = exports.CONFIG_FILE = exports.HF_SORTS = void 0;
exports.defaultProvidersConfig = defaultProvidersConfig;
exports.normalizeProvidersConfig = normalizeProvidersConfig;
exports.redactedConfig = redactedConfig;
exports.loadConfig = loadConfig;
exports.saveConfig = saveConfig;
exports.parseJsonBody = parseJsonBody;
exports.requireOk = requireOk;
exports.poolsideBaseUrl = poolsideBaseUrl;
exports.poolsideHeaders = poolsideHeaders;
exports.requirePoolsideKey = requirePoolsideKey;
exports.poolsideChatRequest = poolsideChatRequest;
exports.parsePoolsideChat = parsePoolsideChat;
exports.parseModelList = parseModelList;
exports.queritSearchRequest = queritSearchRequest;
exports.parseQueritResults = parseQueritResults;
exports.hfSearchUrl = hfSearchUrl;
exports.hfHeaders = hfHeaders;
exports.parseHfRows = parseHfRows;
exports.agentCardUrl = agentCardUrl;
exports.parseAgentCard = parseAgentCard;
exports.validateAgentCard = validateAgentCard;
exports.a2aSendRequest = a2aSendRequest;
exports.a2aGetTaskRequest = a2aGetTaskRequest;
exports.extractA2aText = extractA2aText;
exports.parseA2aResponse = parseA2aResponse;
exports.buildAgentCard = buildAgentCard;
function defaultProvidersConfig() {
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
        a2aBearerToken: "",
        timeoutSeconds: 60,
    };
}
function clampInt(v, min, max, fallback) {
    const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : fallback;
    return Math.min(max, Math.max(min, n));
}
function clampNum(v, min, max, fallback) {
    const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
    return Math.min(max, Math.max(min, n));
}
function cleanString(v, fallback) {
    return typeof v === "string" ? v.trim() : fallback;
}
exports.HF_SORTS = ["downloads", "likes", "lastModified", "trendingScore", "createdAt"];
function normalizeProvidersConfig(input) {
    const base = defaultProvidersConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    return {
        poolsideAccess: c.poolsideAccess === "self_managed" || c.poolsideAccess === "openrouter" ? c.poolsideAccess : "hosted",
        poolsideBaseUrl: cleanString(c.poolsideBaseUrl, ""),
        poolsideApiKey: cleanString(c.poolsideApiKey, ""),
        poolsideModel: cleanString(c.poolsideModel, base.poolsideModel) || base.poolsideModel,
        poolsideTemperature: clampNum(c.poolsideTemperature, 0, 2, base.poolsideTemperature),
        poolsideMaxTokens: clampInt(c.poolsideMaxTokens, 1, 128000, base.poolsideMaxTokens),
        queritApiKey: cleanString(c.queritApiKey, ""),
        queritCount: clampInt(c.queritCount, 1, 50, base.queritCount),
        huggingFaceToken: cleanString(c.huggingFaceToken, ""),
        hfLimit: clampInt(c.hfLimit, 1, 100, base.hfLimit),
        hfSort: exports.HF_SORTS.includes(c.hfSort) ? c.hfSort : base.hfSort,
        a2aBearerToken: cleanString(c.a2aBearerToken, ""),
        timeoutSeconds: clampInt(c.timeoutSeconds, 5, 300, base.timeoutSeconds),
    };
}
/** Config view with keys replaced by configured yes/no. Keys are never returned. */
function redactedConfig(cfg) {
    const { poolsideApiKey, queritApiKey, huggingFaceToken, a2aBearerToken, ...rest } = cfg;
    return {
        ...rest,
        poolsideKeyConfigured: poolsideApiKey !== "",
        queritKeyConfigured: queritApiKey !== "",
        huggingFaceTokenConfigured: huggingFaceToken !== "",
        a2aTokenConfigured: a2aBearerToken !== "",
    };
}
exports.CONFIG_FILE = "ai_providers_hub.json";
function configPath(deps) {
    return (deps.configDir.endsWith("/") ? deps.configDir : deps.configDir + "/") + exports.CONFIG_FILE;
}
async function loadConfig(deps) {
    try {
        const found = await deps.files.exists(configPath(deps));
        if (!found.exists)
            return defaultProvidersConfig();
        const raw = await deps.files.read(configPath(deps));
        const text = typeof raw === "string" ? raw : raw.content;
        if (text.trim() === "")
            return defaultProvidersConfig();
        return normalizeProvidersConfig(JSON.parse(text));
    }
    catch (error) {
        if (error instanceof SyntaxError)
            throw new Error(exports.CONFIG_FILE + " is not valid JSON; nothing was overwritten.");
        return defaultProvidersConfig();
    }
}
async function saveConfig(deps, cfg) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeProvidersConfig(cfg), null, 2));
}
function parseJsonBody(body, what) {
    try {
        return JSON.parse(body);
    }
    catch {
        throw new Error(what + " returned non-JSON: " + body.slice(0, 200));
    }
}
function requireOk(response, what) {
    if (response.status === 429) {
        throw new Error(what + " rate limited this request (HTTP 429). Stop and retry later, do not hammer the provider.");
    }
    if (response.status < 200 || response.status >= 300) {
        throw new Error(what + " failed with HTTP " + response.status + ": " + response.body.slice(0, 300));
    }
}
/* Poolside */
function poolsideBaseUrl(cfg) {
    if (cfg.poolsideAccess === "openrouter")
        return "https://openrouter.ai/api/v1";
    if (cfg.poolsideAccess === "self_managed") {
        if (cfg.poolsideBaseUrl === "")
            throw new Error("Poolside access is self_managed but no base URL is configured. Set poolside_base_url, e.g. https://my-host/v1.");
        return cfg.poolsideBaseUrl.replace(/\/+$/, "");
    }
    return "https://inference.poolside.ai/v1";
}
function poolsideHeaders(cfg) {
    const headers = { "Content-Type": "application/json" };
    if (cfg.poolsideApiKey !== "")
        headers.Authorization = "Bearer " + cfg.poolsideApiKey;
    return headers;
}
function requirePoolsideKey(cfg) {
    if (cfg.poolsideAccess !== "self_managed" && cfg.poolsideApiKey === "") {
        throw new Error("No Poolside API key configured. Set poolside_api_key in AI Providers Hub settings (hosted: platform.poolside.ai API Keys tab; OpenRouter: openrouter.ai keys). Self-managed endpoints with auth off need no key.");
    }
}
function poolsideChatRequest(cfg, prompt, options) {
    const messages = [];
    if (options.system)
        messages.push({ role: "system", content: options.system });
    messages.push({ role: "user", content: prompt });
    const body = {
        model: options.model || cfg.poolsideModel,
        messages,
        temperature: options.temperature ?? cfg.poolsideTemperature,
        max_tokens: options.maxTokens ?? cfg.poolsideMaxTokens,
        ...(options.extraBody ?? {}),
    };
    return { url: poolsideBaseUrl(cfg) + "/chat/completions", method: "POST", headers: poolsideHeaders(cfg), body: JSON.stringify(body) };
}
function parsePoolsideChat(body) {
    const data = parseJsonBody(body, "Poolside");
    const choices = Array.isArray(data.choices) ? data.choices : [];
    const first = (choices[0] ?? {});
    const message = (first.message ?? {});
    return {
        content: typeof message.content === "string" ? message.content : "",
        reasoning: typeof message.reasoning_content === "string" ? message.reasoning_content : null,
        model: typeof data.model === "string" ? data.model : null,
        usage: data.usage ?? null,
    };
}
function parseModelList(body, what) {
    const data = parseJsonBody(body, what);
    const rows = Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : [];
    return rows.map((r) => {
        const row = r;
        return typeof row.id === "string" ? row.id : JSON.stringify(row).slice(0, 120);
    });
}
/* Querit */
function queritSearchRequest(cfg, query, count, extraBody) {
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
function parseQueritResults(body) {
    const data = parseJsonBody(body, "Querit");
    const results = (data.results ?? {});
    const rows = Array.isArray(results.result) ? results.result : [];
    return rows.map((r) => {
        const row = r;
        return {
            url: typeof row.url === "string" ? row.url : "",
            title: typeof row.title === "string" ? row.title : "",
            snippet: typeof row.snippet === "string" ? row.snippet : "",
            siteName: typeof row.site_name === "string" ? row.site_name : "",
            pageAge: typeof row.page_age === "string" ? row.page_age : null,
        };
    });
}
function hfSearchUrl(cfg, kind, options) {
    const pairs = [];
    const add = (key, value) => pairs.push(encodeURIComponent(key) + "=" + encodeURIComponent(value));
    if (options.search)
        add("search", options.search);
    add("sort", options.sort && exports.HF_SORTS.includes(options.sort) ? options.sort : cfg.hfSort);
    add("direction", String(options.direction === 1 ? 1 : -1));
    add("limit", String(Math.min(100, Math.max(1, Math.floor(options.limit ?? cfg.hfLimit)))));
    if (options.pipelineTag && kind === "models")
        add("pipeline_tag", options.pipelineTag);
    if (options.author)
        add("author", options.author);
    for (const filter of options.filters ?? [])
        add("filter", filter);
    return "https://huggingface.co/api/" + kind + "?" + pairs.join("&");
}
function hfHeaders(cfg) {
    const headers = { Accept: "application/json" };
    if (cfg.huggingFaceToken !== "")
        headers.Authorization = "Bearer " + cfg.huggingFaceToken;
    return headers;
}
function parseHfRows(body) {
    const data = parseJsonBody(body, "Hugging Face");
    const rows = Array.isArray(data) ? data : [];
    return rows.map((r) => {
        const row = r;
        return {
            id: typeof row.id === "string" ? row.id : "",
            downloads: typeof row.downloads === "number" ? row.downloads : null,
            likes: typeof row.likes === "number" ? row.likes : null,
            pipelineTag: typeof row.pipeline_tag === "string" ? row.pipeline_tag : null,
            lastModified: typeof row.lastModified === "string" ? row.lastModified : null,
            gated: row.gated ?? null,
            tags: Array.isArray(row.tags) ? row.tags.filter((t) => typeof t === "string").slice(0, 12) : [],
        };
    });
}
/* A2A client and agent card */
function agentCardUrl(baseUrl) {
    const base = baseUrl.replace(/\/+$/, "");
    if (base.endsWith("/.well-known/agent-card.json") || base.endsWith("/.well-known/agent.json"))
        return base;
    return base + "/.well-known/agent-card.json";
}
function parseAgentCard(body) {
    const card = parseJsonBody(body, "A2A agent card");
    const skills = Array.isArray(card.skills) ? card.skills : [];
    return {
        name: typeof card.name === "string" ? card.name : "",
        description: typeof card.description === "string" ? card.description : "",
        version: typeof card.version === "string" ? card.version : "",
        protocolVersion: typeof card.protocolVersion === "string" ? card.protocolVersion : null,
        url: typeof card.url === "string" ? card.url : "",
        skills: skills.map((s) => {
            const skill = s;
            return {
                id: typeof skill.id === "string" ? skill.id : "",
                name: typeof skill.name === "string" ? skill.name : "",
                description: typeof skill.description === "string" ? skill.description : "",
            };
        }),
        capabilities: (card.capabilities ?? {}),
        defaultInputModes: Array.isArray(card.defaultInputModes) ? card.defaultInputModes.filter((m) => typeof m === "string") : [],
        defaultOutputModes: Array.isArray(card.defaultOutputModes) ? card.defaultOutputModes.filter((m) => typeof m === "string") : [],
    };
}
function validateAgentCard(card) {
    const problems = [];
    if (card.name === "")
        problems.push("name is missing");
    if (card.description === "")
        problems.push("description is missing");
    if (card.version === "")
        problems.push("version is missing");
    if (card.url === "")
        problems.push("url (JSON-RPC endpoint) is missing");
    if (card.skills.length === 0)
        problems.push("no skills listed");
    for (const skill of card.skills) {
        if (skill.id === "")
            problems.push("a skill has no id");
    }
    return problems;
}
function a2aSendRequest(endpoint, text, token, options) {
    const message = {
        role: "user",
        parts: [{ kind: "text", text }],
        messageId: options.messageId || "msg-" + Date.now().toString(36),
    };
    if (options.contextId)
        message.contextId = options.contextId;
    if (options.taskId)
        message.taskId = options.taskId;
    const configuration = {};
    if (options.acceptedOutputModes)
        configuration.acceptedOutputModes = options.acceptedOutputModes;
    if (options.blocking !== undefined)
        configuration.blocking = options.blocking;
    if (options.historyLength !== undefined)
        configuration.historyLength = options.historyLength;
    const params = { message };
    if (Object.keys(configuration).length > 0)
        params.configuration = configuration;
    if (options.metadata)
        params.metadata = options.metadata;
    const headers = { "Content-Type": "application/json" };
    if (token !== "")
        headers.Authorization = "Bearer " + token;
    return {
        url: endpoint,
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: "req-" + Date.now().toString(36), method: "message/send", params }),
    };
}
function a2aGetTaskRequest(endpoint, taskId, token, historyLength) {
    const headers = { "Content-Type": "application/json" };
    if (token !== "")
        headers.Authorization = "Bearer " + token;
    const params = { id: taskId };
    if (historyLength !== undefined)
        params.historyLength = historyLength;
    return {
        url: endpoint,
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: "req-" + Date.now().toString(36), method: "tasks/get", params }),
    };
}
/** Extracts readable text from an A2A Task or Message result. */
function extractA2aText(result) {
    const texts = [];
    const visit = (value) => {
        if (value === null || typeof value !== "object")
            return;
        if (Array.isArray(value)) {
            value.forEach(visit);
            return;
        }
        const record = value;
        if (record.kind === "text" && typeof record.text === "string")
            texts.push(record.text);
        for (const key of ["artifacts", "parts", "history", "status", "message"]) {
            if (key in record)
                visit(record[key]);
        }
    };
    visit(result);
    return texts.join("\n");
}
function parseA2aResponse(body) {
    const data = parseJsonBody(body, "A2A agent");
    if (data.error && typeof data.error === "object") {
        const err = data.error;
        return { result: null, error: "JSON-RPC error " + String(err.code ?? "") + ": " + String(err.message ?? JSON.stringify(err)), text: "" };
    }
    return { result: data.result ?? null, error: null, text: extractA2aText(data.result) };
}
function buildAgentCard(options) {
    const card = {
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
    if (options.documentationUrl)
        card.documentationUrl = options.documentationUrl;
    return card;
}
exports.A2A_SERVER_LIMIT = "Operit serves itself as an A2A agent natively: enable A2A in External HTTP Chat settings and the host " +
    "serves /.well-known/agent-card.json plus JSON-RPC message/send and tasks/get at /a2a. " +
    "This tool only builds and validates card JSON for another agent or a proxy; it does not start or " +
    "configure the native server. Use a2a_send to call other agents, including Operit itself at its /a2a URL.";
