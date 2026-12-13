import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

declare const __dirname: string;

import {
  defaultRemoteOperitConfig, effectiveRemoteOperitConfig, isValidNodeId,
  normalizeRemoteOperitConfig, resolveNodeId, resolveTimeoutMs,
  type RemoteOperitConfig,
} from "../src/config.js";
import * as remote from "../src/remote.js";
import type { RemoteDeps, RemoteDevice } from "../src/remote.js";

interface FakeState {
  calls: string[];
  saved: RemoteOperitConfig[];
  scheduled: Array<{ delayMs: number; run: () => void }>;
  deviceArgs: Array<{ nodeId: string; timeoutMs: number }>;
  sendRequests: Record<string, unknown>[];
  startOptions: Record<string, unknown>[];
  toolCalls: Array<{ name: string; params: Record<string, unknown> }>;
}

function fakeDeps(
  overrides: Partial<RemoteOperitConfig> = {},
  env: Record<string, string> = {},
  deviceOverrides: Partial<RemoteDevice["Chat"]> = {},
): { deps: RemoteDeps; state: FakeState } {
  const state: FakeState = {
    calls: [], saved: [], scheduled: [], deviceArgs: [],
    sendRequests: [], startOptions: [], toolCalls: [],
  };
  const device: RemoteDevice = {
    catalog: async () => {
      state.calls.push("catalog");
      return {
        tools: [
          { name: "read_file", description: "Read a file", category: "Files", source: "builtin", parameters: [{ name: "path" }] },
          { name: "write_file", description: "Write a file", category: "Files", source: "builtin" },
          { name: "search_web", description: "Search", category: "Web", source: "package", packageName: "web_search" },
        ],
      };
    },
    call: async (name, params) => {
      state.calls.push("call:" + name);
      state.toolCalls.push({ name, params: params ?? {} });
      return { ok: true, name };
    },
    Chat: {
      createNew: async () => { state.calls.push("createNew"); return { chatId: "new-chat", createdAt: 1 }; },
      listChats: async () => {
        state.calls.push("listChats");
        return {
          totalCount: 1, currentChatId: "current-chat",
          chats: [{ id: "current-chat", title: "Hi", messageCount: 2, isCurrent: true }],
        };
      },
      sendMessage: async (request) => {
        state.calls.push("sendMessage");
        state.sendRequests.push(request);
        return {
          chatId: String(request.chatId), message: "m", aiResponse: "remote reply",
          receivedAt: 20, sentAt: 10, outcome: { type: "committed" },
        };
      },
      startService: async (options) => {
        state.calls.push("startService");
        state.startOptions.push(options ?? {});
        return { isConnected: true, connectionTime: 5 };
      },
      stopService: async () => { state.calls.push("stopService"); return { isConnected: false, connectionTime: 6 }; },
      updateGroup: async () => { state.calls.push("updateGroup"); return "ok"; },
      switchTo: async () => { state.calls.push("switchTo"); return {}; },
      agentStatus: async (chatId) => ({ chatId, state: "idle", isIdle: true }),
      cancel: async (chatId) => ({ chatId, cancelRequested: true }),
      ...deviceOverrides,
    },
  };
  const deps: RemoteDeps = {
    config: { ...defaultRemoteOperitConfig(), nodeId: "node-abc", ...overrides },
    getEnv: (name) => env[name],
    device: (nodeId, timeoutMs) => {
      state.deviceArgs.push({ nodeId, timeoutMs });
      return device;
    },
    saveConfig: async (config) => { state.saved.push(config); },
    schedule: (delayMs, run) => { state.scheduled.push({ delayMs, run }); },
  };
  return { deps, state };
}

test("config defaults match Operit 1 and normalization clamps every range", () => {
  const cfg = defaultRemoteOperitConfig();
  assert.equal(cfg.timeoutMs, 60000);
  assert.equal(cfg.createIfNone, true);
  assert.equal(cfg.autoExitAfterMs, -1);
  assert.equal(cfg.createNewChat, false);
  assert.equal(cfg.showFloating, false);
  assert.equal(cfg.stopAfter, false);
  const normalized = normalizeRemoteOperitConfig({
    nodeId: "  node-1  ", timeoutMs: 5, floatingMode: "bogus",
    autoExitAfterMs: -99, catalogNameLimit: 9999, maxMessageChars: -3,
    createIfNone: "yes", allowRemoteToolCall: false,
  });
  assert.equal(normalized.nodeId, "node-1");
  assert.equal(normalized.timeoutMs, 1000);
  assert.equal(normalized.floatingMode, "WINDOW");
  assert.equal(normalized.autoExitAfterMs, -1);
  assert.equal(normalized.catalogNameLimit, 500);
  assert.equal(normalized.maxMessageChars, 0);
  assert.equal(normalized.createIfNone, true);
  assert.equal(normalized.allowRemoteToolCall, false);
  assert.equal(isValidNodeId("node-abc_123"), true);
  assert.equal(isValidNodeId("has space"), false);
  assert.equal(isValidNodeId(""), false);
});

test("env fills node ID and timeout only when settings leave them unset", () => {
  const env = { REMOTE_OPERIT_NODE_ID: "env-node", REMOTE_OPERIT_TIMEOUT_MS: "45000" };
  const bare = defaultRemoteOperitConfig();
  assert.equal(resolveNodeId(bare, (n) => env[n]), "env-node");
  assert.equal(resolveTimeoutMs(bare, (n) => env[n]), 45000);
  const stored = { ...bare, nodeId: "stored-node", timeoutMs: 90000 };
  assert.equal(resolveNodeId(stored, (n) => env[n]), "stored-node");
  assert.equal(resolveTimeoutMs(stored, (n) => env[n]), 90000);
  const effective = effectiveRemoteOperitConfig(bare, (n) => env[n]);
  assert.equal(effective.configured, true);
  assert.equal(effective.nodeIdSource, "REMOTE_OPERIT_NODE_ID env");
  assert.equal(effectiveRemoteOperitConfig(bare, () => undefined).configured, false);
});

test("test connection proves pairing with a catalog round trip", async () => {
  const { deps, state } = fakeDeps({ deviceLabel: "Tablet" });
  const result = await remote.testConnection(deps, {});
  assert.equal(result.success, true);
  assert.equal(result.nodeId, "node-abc");
  assert.equal(result.deviceLabel, "Tablet");
  assert.equal(result.toolCount, 3);
  assert.deepEqual(result.categories, { Files: 2, Web: 1 });
  assert.equal(result.toolNames, undefined);
  assert.deepEqual(state.deviceArgs, [{ nodeId: "node-abc", timeoutMs: 60000 }]);
  const named = await remote.testConnection(deps, { include_catalog_names: true, catalog_name_limit: 2 });
  assert.deepEqual(named.toolNames, ["read_file", "search_web"]);
  assert.equal(named.toolNamesTruncated, true);
});

test("missing or invalid node ID fails with setup instructions, no device opened", async () => {
  const { deps, state } = fakeDeps({ nodeId: "" });
  await assert.rejects(remote.testConnection(deps, {}), /Device Space/);
  await assert.rejects(remote.testConnection(deps, { node_id: "has space" }), /Invalid node_id/);
  assert.equal(state.deviceArgs.length, 0);
});

test("chat defaults to the remote current chat and forwards every option", async () => {
  const { deps, state } = fakeDeps({ group: "ops", notifyReply: true });
  const result = await remote.remoteChat(deps, { message: "inspect logs" });
  assert.equal(result.success, true);
  assert.equal(result.chatId, "current-chat");
  assert.equal(result.createdChat, false);
  assert.equal(result.aiResponse, "remote reply");
  assert.deepEqual(state.calls, ["listChats", "updateGroup", "sendMessage"]);
  const request = state.sendRequests[0];
  assert.equal(request.kind, "submit");
  assert.equal(request.runtime, "main");
  assert.equal(request.notifyReply, true);
  assert.deepEqual(request.input, { text: "inspect logs", attachments: [], replyToMessageTimestamp: null });
  assert.deepEqual(request.turn, { kind: "execute" });
});

test("chat creates, floats, groups, switches, and stops after when told", async () => {
  const { deps, state } = fakeDeps();
  const result = await remote.remoteChat(deps, {
    message: "do it", create_new_chat: true, group: "ops",
    show_floating: true, floating_mode: "BALL", auto_enter_voice_chat: true,
    keep_floating_if_exists: false, floating_start_timeout_ms: 3000,
    set_as_current_chat: true, stop_after: true, auto_exit_after_ms: 5000,
  });
  assert.equal(result.success, true);
  assert.equal(result.chatId, "new-chat");
  assert.equal(result.createdChat, true);
  assert.equal(result.serviceStopped, true);
  assert.match(String(result.autoExitIgnored), /stop_after/);
  assert.deepEqual(state.startOptions, [{
    initial_mode: "BALL", auto_enter_voice_chat: true,
    keep_if_exists: false, timeout_ms: 3000,
  }]);
  assert.equal(state.sendRequests[0].runtime, "floating");
  assert.deepEqual(state.calls, ["startService", "createNew", "updateGroup", "sendMessage", "stopService"]);
});

test("auto exit schedules a real stop, set-as-current switches existing chats", async () => {
  const { deps, state } = fakeDeps();
  const result = await remote.remoteChat(deps, {
    message: "hi", chat_id: "chat-9", show_floating: true,
    auto_exit_after_ms: 2500, set_as_current_chat: true,
  });
  assert.equal(result.autoExitScheduledMs, 2500);
  assert.equal(state.scheduled.length, 1);
  assert.equal(state.scheduled[0].delayMs, 2500);
  assert.deepEqual(state.calls, ["startService", "switchTo", "sendMessage"]);
  state.scheduled[0].run();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(state.calls.includes("stopService"));
});

test("create_if_none false with no remote chat is a clear error", async () => {
  const { deps } = fakeDeps({}, {}, {
    listChats: async () => ({ totalCount: 0, currentChatId: null, chats: [] }),
  });
  await assert.rejects(
    remote.remoteChat(deps, { message: "hi", create_if_none: false }),
    /create_if_none is false/,
  );
  const created = await remote.remoteChat(deps, { message: "hi" });
  assert.equal(created.chatId, "new-chat");
  assert.equal(created.createdChat, true);
});

test("message and result size limits are enforced, blocked outcome fails", async () => {
  const { deps } = fakeDeps({ maxMessageChars: 3, resultMaxChars: 6 });
  await assert.rejects(remote.remoteChat(deps, { message: "toolong" }), /max_message_chars/);
  const result = await remote.remoteChat(deps, { message: "hi" });
  assert.equal(result.aiResponse, "remote");
  assert.equal(result.aiResponseTruncated, true);
  const blocked = fakeDeps({}, {}, {
    sendMessage: async () => ({
      chatId: "c", message: "m", aiResponse: null, sentAt: 1,
      outcome: { type: "blocked", message: "needs approval" },
    }),
  });
  const failed = await remote.remoteChat(blocked.deps, { message: "hi", chat_id: "c" });
  assert.equal(failed.success, false);
  assert.equal(failed.error, "needs approval");
  await assert.rejects(remote.remoteChat(deps, { message: "  " }), /non-empty/);
  await assert.rejects(
    remote.remoteChat(deps, { message: "hi", floating_mode: "bogus" }),
    /floating_mode/,
  );
  await assert.rejects(
    remote.remoteChat(deps, { message: "hi", auto_exit_after_ms: -2 }),
    /auto_exit_after_ms/,
  );
});

test("configure merges partial updates, stores false, clears text, tests on request", async () => {
  const { deps, state } = fakeDeps({ group: "old", createIfNone: true });
  const result = await remote.configure(deps, {
    node_id: "node-xyz", group: "", create_if_none: false,
    timeout_ms: 120000, test_connection: true,
  });
  assert.equal(result.success, true);
  assert.equal(result.configured, true);
  assert.deepEqual(result.persistedKeys, ["node_id", "timeout_ms", "group", "create_if_none"]);
  assert.equal(state.saved.length, 1);
  assert.equal(state.saved[0].nodeId, "node-xyz");
  assert.equal(state.saved[0].group, "");
  assert.equal(state.saved[0].createIfNone, false);
  assert.equal(state.saved[0].timeoutMs, 120000);
  assert.equal((result.health as Record<string, unknown>).toolCount, 3);
  assert.deepEqual(state.deviceArgs, [{ nodeId: "node-xyz", timeoutMs: 120000 }]);
  await assert.rejects(remote.configure(deps, { node_id: "has space" }), /Invalid node_id/);
  await assert.rejects(remote.configure(deps, { timeout_ms: "soon" }), /expected number/);
  assert.equal(state.saved.length, 1);
});

test("configure test failure still saves and reports the health error", async () => {
  const { deps, state } = fakeDeps();
  deps.device = () => { throw new Error("peer offline"); };
  const result = await remote.configure(deps, { node_id: "node-off", test_connection: true });
  assert.equal(result.success, false);
  assert.equal(state.saved[0].nodeId, "node-off");
  assert.match(String(result.error), /peer offline/);
});

test("list tools filters, list chats validates, status and cancel route", async () => {
  const { deps } = fakeDeps();
  const tools = await remote.listRemoteTools(deps, { query: "file", include_parameters: true });
  assert.equal(tools.matchedCount, 2);
  assert.deepEqual((tools.tools as Array<Record<string, unknown>>)[0].parameters, [{ name: "path" }]);
  const byCategory = await remote.listRemoteTools(deps, { category: "Web", limit: 1 });
  assert.equal(byCategory.matchedCount, 1);
  const chats = await remote.listRemoteChats(deps, { query: "Hi", match: "exact", sort_by: "updatedAt" });
  assert.equal(chats.currentChatId, "current-chat");
  await assert.rejects(remote.listRemoteChats(deps, { match: "fuzzy" }), /Invalid match/);
  const status = await remote.agentStatus(deps, { chat_id: "c1" });
  assert.equal((status.status as Record<string, unknown>).state, "idle");
  const cancelled = await remote.cancelRemoteChat(deps, { chat_id: "c1" });
  assert.equal(cancelled.cancelRequested, true);
});

test("remote tool call honors allow, allowed, and blocked gates plus params_json", async () => {
  const { deps, state } = fakeDeps();
  const result = await remote.callRemoteTool(deps, {
    tool_name: "read_file", params_json: "{\"path\":\"/tmp/a\"}",
  });
  assert.equal(result.success, true);
  assert.deepEqual(state.toolCalls, [{ name: "read_file", params: { path: "/tmp/a" } }]);
  await remote.callRemoteTool(deps, { tool_name: "write_file", params: { path: "/tmp/b" } });
  assert.deepEqual(state.toolCalls[1].params, { path: "/tmp/b" });
  await assert.rejects(
    remote.callRemoteTool(deps, { tool_name: "read_file", params_json: "[]" }),
    /JSON object/,
  );
  const gated = fakeDeps({ allowedToolPrefixes: "read_,search_", blockedToolPrefixes: "search_web" });
  await assert.rejects(
    remote.callRemoteTool(gated.deps, { tool_name: "write_file" }),
    /allowed_tool_prefixes/,
  );
  await assert.rejects(
    remote.callRemoteTool(gated.deps, { tool_name: "search_web" }),
    /blocked_tool_prefixes/,
  );
  const off = fakeDeps({ allowRemoteToolCall: false });
  await assert.rejects(
    remote.callRemoteTool(off.deps, { tool_name: "read_file" }),
    /allow_remote_tool_call/,
  );
  assert.equal(off.state.calls.length, 0);
});

test("manifest, metadata, and setup screen agree on ids, tools, and options", () => {
  const here = __dirname;
  const pkg = join(here, "..", "..");
  const manifest = JSON.parse(readFileSync(join(pkg, "manifest.json"), "utf8"));
  assert.equal(manifest.toolpkg_id, "com.operit.remote_operit_bundle");
  assert.equal(manifest.subpackages[0].id, "remote_operit");
  assert.equal(manifest.subpackages[0].entry, "dist/packages/remote_operit.js");
  const toolsSource = readFileSync(join(pkg, "src", "packages", "remote_operit.ts"), "utf8");
  const metaText = toolsSource.split("/* METADATA")[1].split("*/")[0];
  const meta = JSON.parse(metaText);
  assert.equal(meta.name, "remote_operit");
  const names = meta.tools.map((tool: { name: string }) => tool.name);
  assert.deepEqual(names, [
    "usage_advice", "remote_operit_configure", "remote_operit_get_config",
    "remote_operit_test_connection", "remote_operit_chat", "remote_operit_list_chats",
    "remote_operit_list_tools", "remote_operit_call_tool", "remote_operit_agent_status",
    "remote_operit_cancel_chat",
  ]);
  for (const name of names) {
    assert.ok(toolsSource.includes(`exports.${name} =`), `missing export ${name}`);
  }
  const envNames = meta.env.map((entry: { name: string }) => entry.name);
  assert.deepEqual(envNames, [
    "REMOTE_OPERIT_NODE_ID", "REMOTE_OPERIT_DEVICE_LABEL", "REMOTE_OPERIT_TIMEOUT_MS",
  ]);
  const ui = readFileSync(join(pkg, "src", "settings.ui.ts"), "utf8");
  for (const key of Object.keys(defaultRemoteOperitConfig())) {
    assert.ok(ui.includes(`"${key}"`), `setup screen misses option ${key}`);
  }
  const main = readFileSync(join(pkg, "src", "main.ts"), "utf8");
  assert.ok(main.includes("remote_operit.settings"));
  assert.ok(main.includes("toolpkg:com.operit.remote_operit_bundle:ui:settings"));
  assert.ok(!toolsSource.includes("\u2014") && !ui.includes("\u2014") && !main.includes("\u2014"));
});
