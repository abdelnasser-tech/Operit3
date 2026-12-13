import { test } from "node:test";
import assert from "node:assert/strict";

import {
  A2A_SERVER_LIMIT, a2aGetTaskRequest, a2aSendRequest, agentCardUrl, buildAgentCard, defaultProvidersConfig,
  hfSearchUrl, normalizeProvidersConfig, parseA2aResponse, parseAgentCard, parseHfRows,
  parsePoolsideChat, parseQueritResults, poolsideBaseUrl, poolsideChatRequest,
  glmBaseUrl, glmChatRequest, glmModelsRequest, glmProtocol, mcpPreset, parseGlmChat,
  queritSearchRequest, redactedConfig, requireGlmKey, requireOk, validateAgentCard,
} from "../src/core.js";

test("config redaction never returns keys", () => {
  const cfg = normalizeProvidersConfig({ poolsideApiKey: "secret-1", queritApiKey: "secret-2", hfSort: "bogus" });
  const view = redactedConfig(cfg);
  assert.equal(view.poolsideKeyConfigured, true);
  assert.equal(view.queritKeyConfigured, true);
  assert.equal(JSON.stringify(view).includes("secret"), false);
  assert.equal(cfg.hfSort, "downloads");
});

test("poolside base urls per access method", () => {
  const base = defaultProvidersConfig();
  assert.equal(poolsideBaseUrl(base), "https://inference.poolside.ai/v1");
  assert.equal(poolsideBaseUrl({ ...base, poolsideAccess: "openrouter" }), "https://openrouter.ai/api/v1");
  assert.equal(
    poolsideBaseUrl({ ...base, poolsideAccess: "self_managed", poolsideBaseUrl: "https://my-host/v1/" }),
    "https://my-host/v1",
  );
  assert.throws(() => poolsideBaseUrl({ ...base, poolsideAccess: "self_managed" }), /no base URL/);
});

test("poolside chat request and response parsing", () => {
  const cfg = { ...defaultProvidersConfig(), poolsideApiKey: "k" };
  const request = poolsideChatRequest(cfg, "Fix it", { system: "Be terse", extraBody: { seed: 7 } });
  assert.equal(request.url, "https://inference.poolside.ai/v1/chat/completions");
  assert.equal(request.headers.Authorization, "Bearer k");
  const body = JSON.parse(request.body ?? "{}");
  assert.equal(body.model, "poolside/laguna-s-2.1");
  assert.equal(body.messages[0].role, "system");
  assert.equal(body.seed, 7);
  const parsed = parsePoolsideChat(JSON.stringify({
    model: "poolside/laguna-s-2.1",
    choices: [{ message: { content: "Done", reasoning_content: "thinking" } }],
    usage: { total_tokens: 10 },
  }));
  assert.equal(parsed.content, "Done");
  assert.equal(parsed.reasoning, "thinking");
});

test("querit request needs a key and parses results", () => {
  assert.throws(() => queritSearchRequest(defaultProvidersConfig(), "q", 5), /No Querit API key/);
  const cfg = { ...defaultProvidersConfig(), queritApiKey: "k" };
  const request = queritSearchRequest(cfg, "latest llm", 3);
  assert.equal(request.url, "https://api.querit.ai/v1/search");
  assert.deepEqual(JSON.parse(request.body ?? "{}"), { query: "latest llm", count: 3 });
  const results = parseQueritResults(JSON.stringify({
    results: { result: [{ url: "https://x.dev", title: "T", snippet: "S", site_name: "x.dev", page_age: "2026-01-01" }] },
  }));
  assert.equal(results[0].siteName, "x.dev");
});

test("hugging face search url and rows", () => {
  const url = hfSearchUrl(defaultProvidersConfig(), "models", {
    search: "qwen3", pipelineTag: "text-generation", filters: ["gguf", "license:mit"], limit: 5,
  });
  assert.ok(url.startsWith("https://huggingface.co/api/models?"));
  assert.ok(url.includes("pipeline_tag=text-generation"));
  assert.ok(url.includes("filter=gguf"));
  assert.ok(url.includes("filter=license%3Amit"));
  const rows = parseHfRows(JSON.stringify([{ id: "Qwen/Qwen3", downloads: 10, likes: 2, pipeline_tag: "text-generation", tags: ["gguf"] }]));
  assert.equal(rows[0].id, "Qwen/Qwen3");
  assert.equal(rows[0].downloads, 10);
});

test("429 is a hard stop with a clear message", () => {
  assert.throws(() => requireOk({ status: 429, body: "" }, "Querit"), /rate limited/);
  assert.throws(() => requireOk({ status: 500, body: "boom" }, "Poolside"), /HTTP 500/);
});

test("a2a card url, parse, validate, build", () => {
  assert.equal(agentCardUrl("https://agent.example/"), "https://agent.example/.well-known/agent-card.json");
  assert.equal(
    agentCardUrl("https://agent.example/.well-known/agent-card.json"),
    "https://agent.example/.well-known/agent-card.json",
  );
  const card = buildAgentCard({
    name: "Operit", description: "Chat agent", url: "https://host/a2a", version: "1.0.0",
    skills: [{ id: "chat", name: "Chat", description: "Chat" }],
  });
  const summary = parseAgentCard(JSON.stringify(card));
  assert.deepEqual(validateAgentCard(summary), []);
  assert.equal(summary.skills[0].id, "chat");
  const bad = parseAgentCard(JSON.stringify({ name: "" }));
  assert.ok(validateAgentCard(bad).length >= 4);
});

test("a2a send and get task requests and response text", () => {
  const send = a2aSendRequest("https://host/a2a", "Hello", "tok", { contextId: "c1", blocking: true });
  const sendBody = JSON.parse(send.body ?? "{}");
  assert.equal(sendBody.method, "message/send");
  assert.equal(sendBody.params.message.parts[0].text, "Hello");
  assert.equal(sendBody.params.message.contextId, "c1");
  assert.equal(sendBody.params.configuration.blocking, true);
  assert.equal(send.headers.Authorization, "Bearer tok");
  const get = a2aGetTaskRequest("https://host/a2a", "task-1", "", 5);
  assert.equal(JSON.parse(get.body ?? "{}").method, "tasks/get");
  const parsed = parseA2aResponse(JSON.stringify({
    jsonrpc: "2.0", id: "1",
    result: { id: "task-1", artifacts: [{ parts: [{ kind: "text", text: "Answer" }] }] },
  }));
  assert.equal(parsed.text, "Answer");
  const failed = parseA2aResponse(JSON.stringify({ jsonrpc: "2.0", id: "1", error: { code: -32602, message: "bad" } }));
  assert.ok(failed.error?.includes("-32602"));
});

test("a2a server wording points at the native server, not a ToolPkg limit", () => {
  assert.ok(A2A_SERVER_LIMIT.includes("serves itself as an A2A agent natively"));
  assert.ok(A2A_SERVER_LIMIT.includes("External HTTP Chat settings"));
  assert.ok(A2A_SERVER_LIMIT.includes("/a2a"));
  assert.equal(A2A_SERVER_LIMIT.includes("cannot listen"), false);
});

test("glm access methods map to documented Z.ai and BigModel endpoints", () => {
  const base = defaultProvidersConfig();
  assert.equal(glmBaseUrl(base), "https://api.z.ai/api/coding/paas/v4");
  assert.equal(glmProtocol(base), "openai");
  assert.equal(glmBaseUrl({ ...base, glmAccess: "zai_anthropic" }), "https://api.z.ai/api/anthropic");
  assert.equal(glmProtocol({ ...base, glmAccess: "zai_anthropic" }), "anthropic");
  assert.equal(glmBaseUrl({ ...base, glmAccess: "bigmodel_coding" }), "https://open.bigmodel.cn/api/coding/paas/v4");
  assert.equal(glmBaseUrl({ ...base, glmAccess: "bigmodel_anthropic" }), "https://open.bigmodel.cn/api/anthropic");
  assert.equal(glmBaseUrl({ ...base, glmAccess: "custom", glmBaseUrl: "https://proxy.example/v1/" }), "https://proxy.example/v1");
  assert.throws(() => glmBaseUrl({ ...base, glmAccess: "custom" }), /no base URL/);
  assert.equal(normalizeProvidersConfig({ glmAccess: "bogus" }).glmAccess, "zai_coding");
});

test("glm chat requests per protocol and response parsing", () => {
  const cfg = { ...defaultProvidersConfig(), glmApiKey: "k" };
  const openai = glmChatRequest(cfg, "Fix it", { system: "Be terse", extraBody: { seed: 3 } });
  assert.equal(openai.url, "https://api.z.ai/api/coding/paas/v4/chat/completions");
  assert.equal(openai.headers.Authorization, "Bearer " + "k");
  const openaiBody = JSON.parse(openai.body ?? "{}");
  assert.equal(openaiBody.model, "glm-5.4");
  assert.equal(openaiBody.messages[0].role, "system");
  assert.equal(openaiBody.seed, 3);
  const anthropic = glmChatRequest({ ...cfg, glmAccess: "zai_anthropic" }, "Fix it", { system: "Be terse" });
  assert.equal(anthropic.url, "https://api.z.ai/api/anthropic/v1/messages");
  assert.equal(anthropic.headers["x-api-key"], "k");
  assert.equal(anthropic.headers["anthropic-version"], "2023-06-01");
  const anthropicBody = JSON.parse(anthropic.body ?? "{}");
  assert.equal(anthropicBody.system, "Be terse");
  assert.equal(anthropicBody.messages[0].content, "Fix it");
  assert.equal(glmModelsRequest(cfg).url, "https://api.z.ai/api/coding/paas/v4/models");
  assert.equal(glmModelsRequest({ ...cfg, glmAccess: "bigmodel_anthropic" }).url, "https://open.bigmodel.cn/api/anthropic/v1/models");
  const parsed = parseGlmChat(JSON.stringify({
    model: "glm-5.4",
    content: [{ type: "thinking", thinking: "plan" }, { type: "text", text: "Done" }],
    usage: { input_tokens: 5 },
  }));
  assert.equal(parsed.content, "Done");
  assert.equal(parsed.reasoning, "plan");
  assert.throws(() => requireGlmKey(defaultProvidersConfig()), /not interchangeable/);
  const view = redactedConfig(cfg);
  assert.equal(view.glmKeyConfigured, true);
  assert.equal(JSON.stringify(view).includes("\"k\""), false);
});

test("mage and suno mcp presets are official, keyless, and state their limits", () => {
  const mage = mcpPreset("mage");
  assert.equal(mage.url, "https://mcp.mage.space/mcp");
  assert.deepEqual(mage.config, { mcpServers: { mage: { url: "https://mcp.mage.space/mcp", type: "streamable-http" } } });
  assert.ok(mage.notes.includes("30 days"));
  const suno = mcpPreset("SUNO");
  assert.equal(suno.url, "https://api.suno.com/mcp");
  assert.ok(suno.notes.includes("no public self-serve API key"));
  assert.ok(suno.auth.includes("No API key"));
  assert.throws(() => mcpPreset("bing"), /Unknown MCP preset/);
});
