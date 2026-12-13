"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const core_js_1 = require("../src/core.js");
(0, node_test_1.test)("config redaction never returns keys", () => {
    const cfg = (0, core_js_1.normalizeProvidersConfig)({ poolsideApiKey: "secret-1", queritApiKey: "secret-2", hfSort: "bogus" });
    const view = (0, core_js_1.redactedConfig)(cfg);
    strict_1.default.equal(view.poolsideKeyConfigured, true);
    strict_1.default.equal(view.queritKeyConfigured, true);
    strict_1.default.equal(JSON.stringify(view).includes("secret"), false);
    strict_1.default.equal(cfg.hfSort, "downloads");
});
(0, node_test_1.test)("poolside base urls per access method", () => {
    const base = (0, core_js_1.defaultProvidersConfig)();
    strict_1.default.equal((0, core_js_1.poolsideBaseUrl)(base), "https://inference.poolside.ai/v1");
    strict_1.default.equal((0, core_js_1.poolsideBaseUrl)({ ...base, poolsideAccess: "openrouter" }), "https://openrouter.ai/api/v1");
    strict_1.default.equal((0, core_js_1.poolsideBaseUrl)({ ...base, poolsideAccess: "self_managed", poolsideBaseUrl: "https://my-host/v1/" }), "https://my-host/v1");
    strict_1.default.throws(() => (0, core_js_1.poolsideBaseUrl)({ ...base, poolsideAccess: "self_managed" }), /no base URL/);
});
(0, node_test_1.test)("poolside chat request and response parsing", () => {
    const cfg = { ...(0, core_js_1.defaultProvidersConfig)(), poolsideApiKey: "k" };
    const request = (0, core_js_1.poolsideChatRequest)(cfg, "Fix it", { system: "Be terse", extraBody: { seed: 7 } });
    strict_1.default.equal(request.url, "https://inference.poolside.ai/v1/chat/completions");
    strict_1.default.equal(request.headers.Authorization, "Bearer k");
    const body = JSON.parse(request.body ?? "{}");
    strict_1.default.equal(body.model, "poolside/laguna-s-2.1");
    strict_1.default.equal(body.messages[0].role, "system");
    strict_1.default.equal(body.seed, 7);
    const parsed = (0, core_js_1.parsePoolsideChat)(JSON.stringify({
        model: "poolside/laguna-s-2.1",
        choices: [{ message: { content: "Done", reasoning_content: "thinking" } }],
        usage: { total_tokens: 10 },
    }));
    strict_1.default.equal(parsed.content, "Done");
    strict_1.default.equal(parsed.reasoning, "thinking");
});
(0, node_test_1.test)("querit request needs a key and parses results", () => {
    strict_1.default.throws(() => (0, core_js_1.queritSearchRequest)((0, core_js_1.defaultProvidersConfig)(), "q", 5), /No Querit API key/);
    const cfg = { ...(0, core_js_1.defaultProvidersConfig)(), queritApiKey: "k" };
    const request = (0, core_js_1.queritSearchRequest)(cfg, "latest llm", 3);
    strict_1.default.equal(request.url, "https://api.querit.ai/v1/search");
    strict_1.default.deepEqual(JSON.parse(request.body ?? "{}"), { query: "latest llm", count: 3 });
    const results = (0, core_js_1.parseQueritResults)(JSON.stringify({
        results: { result: [{ url: "https://x.dev", title: "T", snippet: "S", site_name: "x.dev", page_age: "2026-01-01" }] },
    }));
    strict_1.default.equal(results[0].siteName, "x.dev");
});
(0, node_test_1.test)("hugging face search url and rows", () => {
    const url = (0, core_js_1.hfSearchUrl)((0, core_js_1.defaultProvidersConfig)(), "models", {
        search: "qwen3", pipelineTag: "text-generation", filters: ["gguf", "license:mit"], limit: 5,
    });
    strict_1.default.ok(url.startsWith("https://huggingface.co/api/models?"));
    strict_1.default.ok(url.includes("pipeline_tag=text-generation"));
    strict_1.default.ok(url.includes("filter=gguf"));
    strict_1.default.ok(url.includes("filter=license%3Amit"));
    const rows = (0, core_js_1.parseHfRows)(JSON.stringify([{ id: "Qwen/Qwen3", downloads: 10, likes: 2, pipeline_tag: "text-generation", tags: ["gguf"] }]));
    strict_1.default.equal(rows[0].id, "Qwen/Qwen3");
    strict_1.default.equal(rows[0].downloads, 10);
});
(0, node_test_1.test)("429 is a hard stop with a clear message", () => {
    strict_1.default.throws(() => (0, core_js_1.requireOk)({ status: 429, body: "" }, "Querit"), /rate limited/);
    strict_1.default.throws(() => (0, core_js_1.requireOk)({ status: 500, body: "boom" }, "Poolside"), /HTTP 500/);
});
(0, node_test_1.test)("a2a card url, parse, validate, build", () => {
    strict_1.default.equal((0, core_js_1.agentCardUrl)("https://agent.example/"), "https://agent.example/.well-known/agent-card.json");
    strict_1.default.equal((0, core_js_1.agentCardUrl)("https://agent.example/.well-known/agent-card.json"), "https://agent.example/.well-known/agent-card.json");
    const card = (0, core_js_1.buildAgentCard)({
        name: "Operit", description: "Chat agent", url: "https://host/a2a", version: "1.0.0",
        skills: [{ id: "chat", name: "Chat", description: "Chat" }],
    });
    const summary = (0, core_js_1.parseAgentCard)(JSON.stringify(card));
    strict_1.default.deepEqual((0, core_js_1.validateAgentCard)(summary), []);
    strict_1.default.equal(summary.skills[0].id, "chat");
    const bad = (0, core_js_1.parseAgentCard)(JSON.stringify({ name: "" }));
    strict_1.default.ok((0, core_js_1.validateAgentCard)(bad).length >= 4);
});
(0, node_test_1.test)("a2a send and get task requests and response text", () => {
    const send = (0, core_js_1.a2aSendRequest)("https://host/a2a", "Hello", "tok", { contextId: "c1", blocking: true });
    const sendBody = JSON.parse(send.body ?? "{}");
    strict_1.default.equal(sendBody.method, "message/send");
    strict_1.default.equal(sendBody.params.message.parts[0].text, "Hello");
    strict_1.default.equal(sendBody.params.message.contextId, "c1");
    strict_1.default.equal(sendBody.params.configuration.blocking, true);
    strict_1.default.equal(send.headers.Authorization, "Bearer tok");
    const get = (0, core_js_1.a2aGetTaskRequest)("https://host/a2a", "task-1", "", 5);
    strict_1.default.equal(JSON.parse(get.body ?? "{}").method, "tasks/get");
    const parsed = (0, core_js_1.parseA2aResponse)(JSON.stringify({
        jsonrpc: "2.0", id: "1",
        result: { id: "task-1", artifacts: [{ parts: [{ kind: "text", text: "Answer" }] }] },
    }));
    strict_1.default.equal(parsed.text, "Answer");
    const failed = (0, core_js_1.parseA2aResponse)(JSON.stringify({ jsonrpc: "2.0", id: "1", error: { code: -32602, message: "bad" } }));
    strict_1.default.ok(failed.error?.includes("-32602"));
});
(0, node_test_1.test)("a2a server wording points at the native server, not a ToolPkg limit", () => {
    strict_1.default.ok(core_js_1.A2A_SERVER_LIMIT.includes("serves itself as an A2A agent natively"));
    strict_1.default.ok(core_js_1.A2A_SERVER_LIMIT.includes("External HTTP Chat settings"));
    strict_1.default.ok(core_js_1.A2A_SERVER_LIMIT.includes("/a2a"));
    strict_1.default.equal(core_js_1.A2A_SERVER_LIMIT.includes("cannot listen"), false);
});
(0, node_test_1.test)("glm access methods map to documented Z.ai and BigModel endpoints", () => {
    const base = (0, core_js_1.defaultProvidersConfig)();
    strict_1.default.equal((0, core_js_1.glmBaseUrl)(base), "https://api.z.ai/api/coding/paas/v4");
    strict_1.default.equal((0, core_js_1.glmProtocol)(base), "openai");
    strict_1.default.equal((0, core_js_1.glmBaseUrl)({ ...base, glmAccess: "zai_anthropic" }), "https://api.z.ai/api/anthropic");
    strict_1.default.equal((0, core_js_1.glmProtocol)({ ...base, glmAccess: "zai_anthropic" }), "anthropic");
    strict_1.default.equal((0, core_js_1.glmBaseUrl)({ ...base, glmAccess: "bigmodel_coding" }), "https://open.bigmodel.cn/api/coding/paas/v4");
    strict_1.default.equal((0, core_js_1.glmBaseUrl)({ ...base, glmAccess: "bigmodel_anthropic" }), "https://open.bigmodel.cn/api/anthropic");
    strict_1.default.equal((0, core_js_1.glmBaseUrl)({ ...base, glmAccess: "custom", glmBaseUrl: "https://proxy.example/v1/" }), "https://proxy.example/v1");
    strict_1.default.throws(() => (0, core_js_1.glmBaseUrl)({ ...base, glmAccess: "custom" }), /no base URL/);
    strict_1.default.equal((0, core_js_1.normalizeProvidersConfig)({ glmAccess: "bogus" }).glmAccess, "zai_coding");
});
(0, node_test_1.test)("glm chat requests per protocol and response parsing", () => {
    const cfg = { ...(0, core_js_1.defaultProvidersConfig)(), glmApiKey: "k" };
    const openai = (0, core_js_1.glmChatRequest)(cfg, "Fix it", { system: "Be terse", extraBody: { seed: 3 } });
    strict_1.default.equal(openai.url, "https://api.z.ai/api/coding/paas/v4/chat/completions");
    strict_1.default.equal(openai.headers.Authorization, "Bearer " + "k");
    const openaiBody = JSON.parse(openai.body ?? "{}");
    strict_1.default.equal(openaiBody.model, "glm-5.4");
    strict_1.default.equal(openaiBody.messages[0].role, "system");
    strict_1.default.equal(openaiBody.seed, 3);
    const anthropic = (0, core_js_1.glmChatRequest)({ ...cfg, glmAccess: "zai_anthropic" }, "Fix it", { system: "Be terse" });
    strict_1.default.equal(anthropic.url, "https://api.z.ai/api/anthropic/v1/messages");
    strict_1.default.equal(anthropic.headers["x-api-key"], "k");
    strict_1.default.equal(anthropic.headers["anthropic-version"], "2023-06-01");
    const anthropicBody = JSON.parse(anthropic.body ?? "{}");
    strict_1.default.equal(anthropicBody.system, "Be terse");
    strict_1.default.equal(anthropicBody.messages[0].content, "Fix it");
    strict_1.default.equal((0, core_js_1.glmModelsRequest)(cfg).url, "https://api.z.ai/api/coding/paas/v4/models");
    strict_1.default.equal((0, core_js_1.glmModelsRequest)({ ...cfg, glmAccess: "bigmodel_anthropic" }).url, "https://open.bigmodel.cn/api/anthropic/v1/models");
    const parsed = (0, core_js_1.parseGlmChat)(JSON.stringify({
        model: "glm-5.4",
        content: [{ type: "thinking", thinking: "plan" }, { type: "text", text: "Done" }],
        usage: { input_tokens: 5 },
    }));
    strict_1.default.equal(parsed.content, "Done");
    strict_1.default.equal(parsed.reasoning, "plan");
    strict_1.default.throws(() => (0, core_js_1.requireGlmKey)((0, core_js_1.defaultProvidersConfig)()), /not interchangeable/);
    const view = (0, core_js_1.redactedConfig)(cfg);
    strict_1.default.equal(view.glmKeyConfigured, true);
    strict_1.default.equal(JSON.stringify(view).includes("\"k\""), false);
});
(0, node_test_1.test)("mage and suno mcp presets are official, keyless, and state their limits", () => {
    const mage = (0, core_js_1.mcpPreset)("mage");
    strict_1.default.equal(mage.url, "https://mcp.mage.space/mcp");
    strict_1.default.deepEqual(mage.config, { mcpServers: { mage: { url: "https://mcp.mage.space/mcp", type: "streamable-http" } } });
    strict_1.default.ok(mage.notes.includes("30 days"));
    const suno = (0, core_js_1.mcpPreset)("SUNO");
    strict_1.default.equal(suno.url, "https://api.suno.com/mcp");
    strict_1.default.ok(suno.notes.includes("no public self-serve API key"));
    strict_1.default.ok(suno.auth.includes("No API key"));
    strict_1.default.throws(() => (0, core_js_1.mcpPreset)("bing"), /Unknown MCP preset/);
});
