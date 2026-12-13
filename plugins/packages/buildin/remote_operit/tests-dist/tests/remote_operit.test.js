"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const config_js_1 = require("../src/config.js");
const remote = __importStar(require("../src/remote.js"));
function fakeDeps(overrides = {}, env = {}, deviceOverrides = {}) {
    const state = {
        calls: [], saved: [], scheduled: [], deviceArgs: [],
        sendRequests: [], startOptions: [], toolCalls: [],
    };
    const device = {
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
    const deps = {
        config: { ...(0, config_js_1.defaultRemoteOperitConfig)(), nodeId: "node-abc", ...overrides },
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
(0, node_test_1.test)("config defaults match Operit 1 and normalization clamps every range", () => {
    const cfg = (0, config_js_1.defaultRemoteOperitConfig)();
    strict_1.default.equal(cfg.timeoutMs, 60000);
    strict_1.default.equal(cfg.createIfNone, true);
    strict_1.default.equal(cfg.autoExitAfterMs, -1);
    strict_1.default.equal(cfg.createNewChat, false);
    strict_1.default.equal(cfg.showFloating, false);
    strict_1.default.equal(cfg.stopAfter, false);
    const normalized = (0, config_js_1.normalizeRemoteOperitConfig)({
        nodeId: "  node-1  ", timeoutMs: 5, floatingMode: "bogus",
        autoExitAfterMs: -99, catalogNameLimit: 9999, maxMessageChars: -3,
        createIfNone: "yes", allowRemoteToolCall: false,
    });
    strict_1.default.equal(normalized.nodeId, "node-1");
    strict_1.default.equal(normalized.timeoutMs, 1000);
    strict_1.default.equal(normalized.floatingMode, "WINDOW");
    strict_1.default.equal(normalized.autoExitAfterMs, -1);
    strict_1.default.equal(normalized.catalogNameLimit, 500);
    strict_1.default.equal(normalized.maxMessageChars, 0);
    strict_1.default.equal(normalized.createIfNone, true);
    strict_1.default.equal(normalized.allowRemoteToolCall, false);
    strict_1.default.equal((0, config_js_1.isValidNodeId)("node-abc_123"), true);
    strict_1.default.equal((0, config_js_1.isValidNodeId)("has space"), false);
    strict_1.default.equal((0, config_js_1.isValidNodeId)(""), false);
});
(0, node_test_1.test)("env fills node ID and timeout only when settings leave them unset", () => {
    const env = { REMOTE_OPERIT_NODE_ID: "env-node", REMOTE_OPERIT_TIMEOUT_MS: "45000" };
    const bare = (0, config_js_1.defaultRemoteOperitConfig)();
    strict_1.default.equal((0, config_js_1.resolveNodeId)(bare, (n) => env[n]), "env-node");
    strict_1.default.equal((0, config_js_1.resolveTimeoutMs)(bare, (n) => env[n]), 45000);
    const stored = { ...bare, nodeId: "stored-node", timeoutMs: 90000 };
    strict_1.default.equal((0, config_js_1.resolveNodeId)(stored, (n) => env[n]), "stored-node");
    strict_1.default.equal((0, config_js_1.resolveTimeoutMs)(stored, (n) => env[n]), 90000);
    const effective = (0, config_js_1.effectiveRemoteOperitConfig)(bare, (n) => env[n]);
    strict_1.default.equal(effective.configured, true);
    strict_1.default.equal(effective.nodeIdSource, "REMOTE_OPERIT_NODE_ID env");
    strict_1.default.equal((0, config_js_1.effectiveRemoteOperitConfig)(bare, () => undefined).configured, false);
});
(0, node_test_1.test)("test connection proves pairing with a catalog round trip", async () => {
    const { deps, state } = fakeDeps({ deviceLabel: "Tablet" });
    const result = await remote.testConnection(deps, {});
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.nodeId, "node-abc");
    strict_1.default.equal(result.deviceLabel, "Tablet");
    strict_1.default.equal(result.toolCount, 3);
    strict_1.default.deepEqual(result.categories, { Files: 2, Web: 1 });
    strict_1.default.equal(result.toolNames, undefined);
    strict_1.default.deepEqual(state.deviceArgs, [{ nodeId: "node-abc", timeoutMs: 60000 }]);
    const named = await remote.testConnection(deps, { include_catalog_names: true, catalog_name_limit: 2 });
    strict_1.default.deepEqual(named.toolNames, ["read_file", "search_web"]);
    strict_1.default.equal(named.toolNamesTruncated, true);
});
(0, node_test_1.test)("missing or invalid node ID fails with setup instructions, no device opened", async () => {
    const { deps, state } = fakeDeps({ nodeId: "" });
    await strict_1.default.rejects(remote.testConnection(deps, {}), /Device Space/);
    await strict_1.default.rejects(remote.testConnection(deps, { node_id: "has space" }), /Invalid node_id/);
    strict_1.default.equal(state.deviceArgs.length, 0);
});
(0, node_test_1.test)("chat defaults to the remote current chat and forwards every option", async () => {
    const { deps, state } = fakeDeps({ group: "ops", notifyReply: true });
    const result = await remote.remoteChat(deps, { message: "inspect logs" });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.chatId, "current-chat");
    strict_1.default.equal(result.createdChat, false);
    strict_1.default.equal(result.aiResponse, "remote reply");
    strict_1.default.deepEqual(state.calls, ["listChats", "updateGroup", "sendMessage"]);
    const request = state.sendRequests[0];
    strict_1.default.equal(request.kind, "submit");
    strict_1.default.equal(request.runtime, "main");
    strict_1.default.equal(request.notifyReply, true);
    strict_1.default.deepEqual(request.input, { text: "inspect logs", attachments: [], replyToMessageTimestamp: null });
    strict_1.default.deepEqual(request.turn, { kind: "execute" });
});
(0, node_test_1.test)("chat creates, floats, groups, switches, and stops after when told", async () => {
    const { deps, state } = fakeDeps();
    const result = await remote.remoteChat(deps, {
        message: "do it", create_new_chat: true, group: "ops",
        show_floating: true, floating_mode: "BALL", auto_enter_voice_chat: true,
        keep_floating_if_exists: false, floating_start_timeout_ms: 3000,
        set_as_current_chat: true, stop_after: true, auto_exit_after_ms: 5000,
    });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.chatId, "new-chat");
    strict_1.default.equal(result.createdChat, true);
    strict_1.default.equal(result.serviceStopped, true);
    strict_1.default.match(String(result.autoExitIgnored), /stop_after/);
    strict_1.default.deepEqual(state.startOptions, [{
            initial_mode: "BALL", auto_enter_voice_chat: true,
            keep_if_exists: false, timeout_ms: 3000,
        }]);
    strict_1.default.equal(state.sendRequests[0].runtime, "floating");
    strict_1.default.deepEqual(state.calls, ["startService", "createNew", "updateGroup", "sendMessage", "stopService"]);
});
(0, node_test_1.test)("auto exit schedules a real stop, set-as-current switches existing chats", async () => {
    const { deps, state } = fakeDeps();
    const result = await remote.remoteChat(deps, {
        message: "hi", chat_id: "chat-9", show_floating: true,
        auto_exit_after_ms: 2500, set_as_current_chat: true,
    });
    strict_1.default.equal(result.autoExitScheduledMs, 2500);
    strict_1.default.equal(state.scheduled.length, 1);
    strict_1.default.equal(state.scheduled[0].delayMs, 2500);
    strict_1.default.deepEqual(state.calls, ["startService", "switchTo", "sendMessage"]);
    state.scheduled[0].run();
    await new Promise((resolve) => setTimeout(resolve, 0));
    strict_1.default.ok(state.calls.includes("stopService"));
});
(0, node_test_1.test)("create_if_none false with no remote chat is a clear error", async () => {
    const { deps } = fakeDeps({}, {}, {
        listChats: async () => ({ totalCount: 0, currentChatId: null, chats: [] }),
    });
    await strict_1.default.rejects(remote.remoteChat(deps, { message: "hi", create_if_none: false }), /create_if_none is false/);
    const created = await remote.remoteChat(deps, { message: "hi" });
    strict_1.default.equal(created.chatId, "new-chat");
    strict_1.default.equal(created.createdChat, true);
});
(0, node_test_1.test)("message and result size limits are enforced, blocked outcome fails", async () => {
    const { deps } = fakeDeps({ maxMessageChars: 3, resultMaxChars: 6 });
    await strict_1.default.rejects(remote.remoteChat(deps, { message: "toolong" }), /max_message_chars/);
    const result = await remote.remoteChat(deps, { message: "hi" });
    strict_1.default.equal(result.aiResponse, "remote");
    strict_1.default.equal(result.aiResponseTruncated, true);
    const blocked = fakeDeps({}, {}, {
        sendMessage: async () => ({
            chatId: "c", message: "m", aiResponse: null, sentAt: 1,
            outcome: { type: "blocked", message: "needs approval" },
        }),
    });
    const failed = await remote.remoteChat(blocked.deps, { message: "hi", chat_id: "c" });
    strict_1.default.equal(failed.success, false);
    strict_1.default.equal(failed.error, "needs approval");
    await strict_1.default.rejects(remote.remoteChat(deps, { message: "  " }), /non-empty/);
    await strict_1.default.rejects(remote.remoteChat(deps, { message: "hi", floating_mode: "bogus" }), /floating_mode/);
    await strict_1.default.rejects(remote.remoteChat(deps, { message: "hi", auto_exit_after_ms: -2 }), /auto_exit_after_ms/);
});
(0, node_test_1.test)("configure merges partial updates, stores false, clears text, tests on request", async () => {
    const { deps, state } = fakeDeps({ group: "old", createIfNone: true });
    const result = await remote.configure(deps, {
        node_id: "node-xyz", group: "", create_if_none: false,
        timeout_ms: 120000, test_connection: true,
    });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.configured, true);
    strict_1.default.deepEqual(result.persistedKeys, ["node_id", "timeout_ms", "group", "create_if_none"]);
    strict_1.default.equal(state.saved.length, 1);
    strict_1.default.equal(state.saved[0].nodeId, "node-xyz");
    strict_1.default.equal(state.saved[0].group, "");
    strict_1.default.equal(state.saved[0].createIfNone, false);
    strict_1.default.equal(state.saved[0].timeoutMs, 120000);
    strict_1.default.equal(result.health.toolCount, 3);
    strict_1.default.deepEqual(state.deviceArgs, [{ nodeId: "node-xyz", timeoutMs: 120000 }]);
    await strict_1.default.rejects(remote.configure(deps, { node_id: "has space" }), /Invalid node_id/);
    await strict_1.default.rejects(remote.configure(deps, { timeout_ms: "soon" }), /expected number/);
    strict_1.default.equal(state.saved.length, 1);
});
(0, node_test_1.test)("configure test failure still saves and reports the health error", async () => {
    const { deps, state } = fakeDeps();
    deps.device = () => { throw new Error("peer offline"); };
    const result = await remote.configure(deps, { node_id: "node-off", test_connection: true });
    strict_1.default.equal(result.success, false);
    strict_1.default.equal(state.saved[0].nodeId, "node-off");
    strict_1.default.match(String(result.error), /peer offline/);
});
(0, node_test_1.test)("list tools filters, list chats validates, status and cancel route", async () => {
    const { deps } = fakeDeps();
    const tools = await remote.listRemoteTools(deps, { query: "file", include_parameters: true });
    strict_1.default.equal(tools.matchedCount, 2);
    strict_1.default.deepEqual(tools.tools[0].parameters, [{ name: "path" }]);
    const byCategory = await remote.listRemoteTools(deps, { category: "Web", limit: 1 });
    strict_1.default.equal(byCategory.matchedCount, 1);
    const chats = await remote.listRemoteChats(deps, { query: "Hi", match: "exact", sort_by: "updatedAt" });
    strict_1.default.equal(chats.currentChatId, "current-chat");
    await strict_1.default.rejects(remote.listRemoteChats(deps, { match: "fuzzy" }), /Invalid match/);
    const status = await remote.agentStatus(deps, { chat_id: "c1" });
    strict_1.default.equal(status.status.state, "idle");
    const cancelled = await remote.cancelRemoteChat(deps, { chat_id: "c1" });
    strict_1.default.equal(cancelled.cancelRequested, true);
});
(0, node_test_1.test)("remote tool call honors allow, allowed, and blocked gates plus params_json", async () => {
    const { deps, state } = fakeDeps();
    const result = await remote.callRemoteTool(deps, {
        tool_name: "read_file", params_json: "{\"path\":\"/tmp/a\"}",
    });
    strict_1.default.equal(result.success, true);
    strict_1.default.deepEqual(state.toolCalls, [{ name: "read_file", params: { path: "/tmp/a" } }]);
    await remote.callRemoteTool(deps, { tool_name: "write_file", params: { path: "/tmp/b" } });
    strict_1.default.deepEqual(state.toolCalls[1].params, { path: "/tmp/b" });
    await strict_1.default.rejects(remote.callRemoteTool(deps, { tool_name: "read_file", params_json: "[]" }), /JSON object/);
    const gated = fakeDeps({ allowedToolPrefixes: "read_,search_", blockedToolPrefixes: "search_web" });
    await strict_1.default.rejects(remote.callRemoteTool(gated.deps, { tool_name: "write_file" }), /allowed_tool_prefixes/);
    await strict_1.default.rejects(remote.callRemoteTool(gated.deps, { tool_name: "search_web" }), /blocked_tool_prefixes/);
    const off = fakeDeps({ allowRemoteToolCall: false });
    await strict_1.default.rejects(remote.callRemoteTool(off.deps, { tool_name: "read_file" }), /allow_remote_tool_call/);
    strict_1.default.equal(off.state.calls.length, 0);
});
(0, node_test_1.test)("manifest, metadata, and setup screen agree on ids, tools, and options", () => {
    const here = __dirname;
    const pkg = (0, node_path_1.join)(here, "..", "..");
    const manifest = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(pkg, "manifest.json"), "utf8"));
    strict_1.default.equal(manifest.toolpkg_id, "com.operit.remote_operit_bundle");
    strict_1.default.equal(manifest.subpackages[0].id, "remote_operit");
    strict_1.default.equal(manifest.subpackages[0].entry, "dist/packages/remote_operit.js");
    const toolsSource = (0, node_fs_1.readFileSync)((0, node_path_1.join)(pkg, "src", "packages", "remote_operit.ts"), "utf8");
    const metaText = toolsSource.split("/* METADATA")[1].split("*/")[0];
    const meta = JSON.parse(metaText);
    strict_1.default.equal(meta.name, "remote_operit");
    const names = meta.tools.map((tool) => tool.name);
    strict_1.default.deepEqual(names, [
        "usage_advice", "remote_operit_configure", "remote_operit_get_config",
        "remote_operit_test_connection", "remote_operit_chat", "remote_operit_list_chats",
        "remote_operit_list_tools", "remote_operit_call_tool", "remote_operit_agent_status",
        "remote_operit_cancel_chat",
    ]);
    for (const name of names) {
        strict_1.default.ok(toolsSource.includes(`exports.${name} =`), `missing export ${name}`);
    }
    const envNames = meta.env.map((entry) => entry.name);
    strict_1.default.deepEqual(envNames, [
        "REMOTE_OPERIT_NODE_ID", "REMOTE_OPERIT_DEVICE_LABEL", "REMOTE_OPERIT_TIMEOUT_MS",
    ]);
    const ui = (0, node_fs_1.readFileSync)((0, node_path_1.join)(pkg, "src", "settings.ui.ts"), "utf8");
    for (const key of Object.keys((0, config_js_1.defaultRemoteOperitConfig)())) {
        strict_1.default.ok(ui.includes(`"${key}"`), `setup screen misses option ${key}`);
    }
    const main = (0, node_fs_1.readFileSync)((0, node_path_1.join)(pkg, "src", "main.ts"), "utf8");
    strict_1.default.ok(main.includes("remote_operit.settings"));
    strict_1.default.ok(main.includes("toolpkg:com.operit.remote_operit_bundle:ui:settings"));
    strict_1.default.ok(!toolsSource.includes("\u2014") && !ui.includes("\u2014") && !main.includes("\u2014"));
});
