"use strict";
/**
 * Remote Operit core logic on the peer-link transport.
 *
 * Operit 1 sent chat requests to /api/external-chat on a LAN HTTP
 * server with a Bearer token. Operit 2 and Operit 3 pair devices over
 * peer-link (HTTP, WebSocket, TCP, relay, ICE and more carriers under
 * one authenticated Link protocol) and expose the paired device to
 * ToolPkgs as Tools.device(nodeId): the same Chat and tool namespaces,
 * routed to that device, plus catalog() for discovery and call() for
 * any named remote tool. This module is the testable half: it takes an
 * injected device factory, so node tests drive a fake paired device
 * and production wiring passes Tools.device.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveTargetNodeId = resolveTargetNodeId;
exports.testConnection = testConnection;
exports.listRemoteTools = listRemoteTools;
exports.listRemoteChats = listRemoteChats;
exports.remoteChat = remoteChat;
exports.agentStatus = agentStatus;
exports.cancelRemoteChat = cancelRemoteChat;
exports.callRemoteTool = callRemoteTool;
exports.configure = configure;
exports.getConfig = getConfig;
const config_1 = require("./config");
function has(params, key) {
    return Object.prototype.hasOwnProperty.call(params, key) && params[key] !== undefined;
}
function optString(params, key) {
    if (!has(params, key))
        return undefined;
    if (typeof params[key] !== "string")
        throw new Error(`Invalid ${key}: expected string`);
    return params[key].trim();
}
function optBoolean(params, key) {
    if (!has(params, key))
        return undefined;
    if (typeof params[key] !== "boolean")
        throw new Error(`Invalid ${key}: expected boolean`);
    return params[key];
}
function optNumber(params, key) {
    if (!has(params, key))
        return undefined;
    const value = params[key];
    if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new Error(`Invalid ${key}: expected number`);
    }
    return value;
}
function pick(value, fallback) {
    return value === undefined ? fallback : value;
}
function clampTimeout(value) {
    return Math.min(86400000, Math.max(1000, Math.floor(value)));
}
const SETUP_HINT = "Pair the other device first in Settings, Runtime, Device Space, then copy its device ID "
    + "into Remote Operit Setup (Toolbox) or pass node_id. Peer-link carries the call, so no "
    + "LAN URL or Bearer token is needed.";
function resolveTargetNodeId(deps, params) {
    const nodeId = pick(optString(params, "node_id"), (0, config_1.resolveNodeId)(deps.config, deps.getEnv));
    if (!nodeId)
        throw new Error(`Remote Operit is not configured: no paired device node ID. ${SETUP_HINT}`);
    if (!(0, config_1.isValidNodeId)(nodeId)) {
        throw new Error("Invalid node_id: expected the exact paired device ID, at most 256 chars, "
            + `no spaces. ${SETUP_HINT}`);
    }
    return nodeId;
}
function resolveCallTimeout(deps, params) {
    const value = optNumber(params, "timeout_ms");
    if (value !== undefined && value <= 0)
        throw new Error("Invalid timeout_ms: expected positive integer");
    return clampTimeout(pick(value, (0, config_1.resolveTimeoutMs)(deps.config, deps.getEnv)));
}
function openDevice(deps, params) {
    const nodeId = resolveTargetNodeId(deps, params);
    const timeoutMs = resolveCallTimeout(deps, params);
    return {
        nodeId,
        timeoutMs,
        device: deps.device(nodeId, timeoutMs),
        label: (0, config_1.resolveDeviceLabel)(deps.config, deps.getEnv),
    };
}
function catalogSummary(tools, includeNames, nameLimit) {
    const categories = {};
    const sources = {};
    for (const tool of tools) {
        const category = tool.category || "uncategorized";
        const source = tool.source || "unknown";
        categories[category] = (categories[category] ?? 0) + 1;
        sources[source] = (sources[source] ?? 0) + 1;
    }
    const summary = {
        toolCount: tools.length,
        categories,
        sources,
    };
    if (includeNames) {
        const names = tools.map((tool) => tool.name).sort();
        summary.toolNames = names.slice(0, nameLimit);
        summary.toolNamesTruncated = names.length > nameLimit;
    }
    return summary;
}
/** Health check: a real catalog round trip over peer-link proves pairing. */
async function testConnection(deps, params) {
    const { nodeId, timeoutMs, device, label } = openDevice(deps, params);
    const includeNames = pick(optBoolean(params, "include_catalog_names"), deps.config.includeCatalogNames);
    const nameLimitRaw = optNumber(params, "catalog_name_limit");
    const nameLimit = Math.min(500, Math.max(0, Math.floor(pick(nameLimitRaw, deps.config.catalogNameLimit))));
    const started = Date.now();
    const catalog = await device.catalog();
    return {
        success: true,
        packageVersion: config_1.PACKAGE_VERSION,
        transport: "peer-link (Tools.device)",
        nodeId,
        deviceLabel: label,
        timeoutMs,
        roundTripMs: Date.now() - started,
        ...catalogSummary(catalog.tools ?? [], includeNames, nameLimit),
    };
}
async function listRemoteTools(deps, params) {
    const { nodeId, timeoutMs, device, label } = openDevice(deps, params);
    const query = (optString(params, "query") ?? "").toLowerCase();
    const category = optString(params, "category") ?? "";
    const source = optString(params, "source") ?? "";
    const includeParameters = pick(optBoolean(params, "include_parameters"), false);
    const limitRaw = optNumber(params, "limit");
    const limit = Math.min(500, Math.max(1, Math.floor(pick(limitRaw, deps.config.catalogNameLimit || 50))));
    const catalog = await device.catalog();
    const all = catalog.tools ?? [];
    const matched = all.filter((tool) => {
        if (query && !`${tool.name} ${tool.description ?? ""}`.toLowerCase().includes(query))
            return false;
        if (category && tool.category !== category)
            return false;
        if (source && tool.source !== source)
            return false;
        return true;
    });
    return {
        success: true,
        packageVersion: config_1.PACKAGE_VERSION,
        nodeId,
        deviceLabel: label,
        timeoutMs,
        totalCount: all.length,
        matchedCount: matched.length,
        tools: matched.slice(0, limit).map((tool) => ({
            name: tool.name,
            description: tool.description ?? "",
            category: tool.category ?? "",
            source: tool.source ?? "",
            packageName: tool.packageName ?? "",
            ...(includeParameters ? { parameters: tool.parameters ?? [] } : {}),
        })),
        truncated: matched.length > limit,
    };
}
async function listRemoteChats(deps, params) {
    const { nodeId, timeoutMs, device, label } = openDevice(deps, params);
    const listParams = {};
    const query = optString(params, "query");
    if (query)
        listParams.query = query;
    const match = optString(params, "match");
    if (match) {
        if (!["contains", "exact", "regex"].includes(match)) {
            throw new Error("Invalid match: expected contains, exact, or regex");
        }
        listParams.match = match;
    }
    const limit = optNumber(params, "limit");
    if (limit !== undefined)
        listParams.limit = Math.min(200, Math.max(1, Math.floor(limit)));
    const sortBy = optString(params, "sort_by");
    if (sortBy) {
        if (!["updatedAt", "createdAt", "messageCount"].includes(sortBy)) {
            throw new Error("Invalid sort_by: expected updatedAt, createdAt, or messageCount");
        }
        listParams.sort_by = sortBy;
    }
    const sortOrder = optString(params, "sort_order");
    if (sortOrder) {
        if (!["asc", "desc"].includes(sortOrder))
            throw new Error("Invalid sort_order: expected asc or desc");
        listParams.sort_order = sortOrder;
    }
    const result = await device.Chat.listChats(listParams);
    return {
        success: true,
        packageVersion: config_1.PACKAGE_VERSION,
        nodeId,
        deviceLabel: label,
        timeoutMs,
        totalCount: result.totalCount,
        currentChatId: result.currentChatId,
        chats: result.chats,
    };
}
function parseFloatingMode(value, fallback) {
    if (value === undefined)
        return fallback;
    if (!config_1.FLOATING_MODES.includes(value)) {
        throw new Error(`Invalid floating_mode: expected one of ${config_1.FLOATING_MODES.join(", ")}`);
    }
    return value;
}
/**
 * The Operit 1 remote_operit_chat, on peer-link: resolve or create the
 * remote chat, optionally show the floating window there, send one
 * message, wait for the final reply, then honor stop_after and
 * auto_exit_after_ms exactly as configured.
 */
async function remoteChat(deps, params) {
    const cfg = deps.config;
    const message = optString(params, "message") ?? "";
    if (!message)
        throw new Error("Invalid message: expected non-empty string");
    const maxMessageChars = Math.max(0, Math.floor(pick(optNumber(params, "max_message_chars"), cfg.maxMessageChars)));
    if (maxMessageChars > 0 && message.length > maxMessageChars) {
        throw new Error(`Message is ${message.length} chars, over the configured max_message_chars ${maxMessageChars}`);
    }
    const resultMaxChars = Math.max(0, Math.floor(pick(optNumber(params, "result_max_chars"), cfg.resultMaxChars)));
    const group = pick(optString(params, "group"), cfg.group);
    const createNewChat = pick(optBoolean(params, "create_new_chat"), cfg.createNewChat);
    const requestedChatId = pick(optString(params, "chat_id"), cfg.chatId);
    const createIfNone = pick(optBoolean(params, "create_if_none"), cfg.createIfNone);
    const showFloating = pick(optBoolean(params, "show_floating"), cfg.showFloating);
    const floatingMode = parseFloatingMode(optString(params, "floating_mode"), cfg.floatingMode);
    const autoEnterVoiceChat = pick(optBoolean(params, "auto_enter_voice_chat"), cfg.autoEnterVoiceChat);
    const keepFloatingIfExists = pick(optBoolean(params, "keep_floating_if_exists"), cfg.keepFloatingIfExists);
    const floatingStartTimeoutMs = Math.min(120000, Math.max(1000, Math.floor(pick(optNumber(params, "floating_start_timeout_ms"), cfg.floatingStartTimeoutMs))));
    const autoExitRaw = pick(optNumber(params, "auto_exit_after_ms"), cfg.autoExitAfterMs);
    if (!Number.isInteger(autoExitRaw) || autoExitRaw < -1) {
        throw new Error("Invalid auto_exit_after_ms: expected -1 or non-negative integer");
    }
    const stopAfter = pick(optBoolean(params, "stop_after"), cfg.stopAfter);
    const notifyReply = pick(optBoolean(params, "notify_reply"), cfg.notifyReply);
    const setAsCurrentChat = pick(optBoolean(params, "set_as_current_chat"), cfg.setAsCurrentChat);
    const { nodeId, timeoutMs, device, label } = openDevice(deps, params);
    const result = {
        packageVersion: config_1.PACKAGE_VERSION,
        transport: "peer-link (Tools.device)",
        nodeId,
        deviceLabel: label,
        timeoutMs,
    };
    let floatingStarted = false;
    try {
        if (showFloating) {
            const started = await device.Chat.startService({
                initial_mode: floatingMode,
                auto_enter_voice_chat: autoEnterVoiceChat,
                keep_if_exists: keepFloatingIfExists,
                timeout_ms: floatingStartTimeoutMs,
            });
            floatingStarted = true;
            result.floating = { mode: floatingMode, isConnected: started.isConnected };
        }
        let chatId = "";
        let createdChat = false;
        if (createNewChat) {
            const created = await device.Chat.createNew({ setAsCurrentChat });
            chatId = created.chatId;
            createdChat = true;
        }
        else if (requestedChatId) {
            chatId = requestedChatId;
        }
        else {
            const listed = await device.Chat.listChats({ limit: 1 });
            chatId = listed.currentChatId ?? listed.chats[0]?.id ?? "";
            if (!chatId) {
                if (!createIfNone) {
                    throw new Error("No chat exists on the remote device and create_if_none is false");
                }
                const created = await device.Chat.createNew({ setAsCurrentChat });
                chatId = created.chatId;
                createdChat = true;
            }
        }
        if (!chatId)
            throw new Error("Remote device returned no chat ID");
        result.chatId = chatId;
        result.createdChat = createdChat;
        if (group) {
            await device.Chat.updateGroup([chatId], group);
            result.group = group;
        }
        if (setAsCurrentChat && !createdChat) {
            await device.Chat.switchTo(chatId);
            result.setAsCurrentChat = true;
        }
        const sent = await device.Chat.sendMessage({
            kind: "submit",
            chatId,
            runtime: showFloating ? "floating" : "main",
            input: { text: message, attachments: [], replyToMessageTimestamp: null },
            turn: { kind: "execute" },
            notifyReply,
        });
        const outcomeType = sent.outcome?.type ?? "";
        const failed = outcomeType === "blocked" || outcomeType === "not_persisted";
        let aiResponse = sent.aiResponse ?? "";
        let truncated = false;
        if (resultMaxChars > 0 && aiResponse.length > resultMaxChars) {
            aiResponse = aiResponse.slice(0, resultMaxChars);
            truncated = true;
        }
        result.success = !failed;
        result.aiResponse = aiResponse;
        result.aiResponseTruncated = truncated;
        result.sentAt = sent.sentAt;
        result.receivedAt = sent.receivedAt ?? null;
        result.outcome = sent.outcome ?? null;
        if (failed) {
            result.error = sent.outcome?.message
                || `Remote chat send outcome: ${outcomeType || "unknown"}`;
        }
        return result;
    }
    finally {
        if (stopAfter) {
            try {
                const stopped = await device.Chat.stopService();
                result.serviceStopped = true;
                result.serviceConnectedAfterStop = stopped.isConnected;
            }
            catch (error) {
                result.serviceStopped = false;
                result.stopError = error instanceof Error ? error.message : String(error);
            }
            if (autoExitRaw >= 0)
                result.autoExitIgnored = "stop_after already stops the service";
        }
        else if (showFloating && floatingStarted && autoExitRaw >= 0) {
            deps.schedule(autoExitRaw, () => {
                void device.Chat.stopService().catch(() => undefined);
            });
            result.autoExitScheduledMs = autoExitRaw;
        }
    }
}
async function agentStatus(deps, params) {
    const chatId = optString(params, "chat_id") ?? "";
    if (!chatId)
        throw new Error("Invalid chat_id: expected non-empty string");
    const { nodeId, timeoutMs, device, label } = openDevice(deps, params);
    const status = await device.Chat.agentStatus(chatId);
    return { success: true, packageVersion: config_1.PACKAGE_VERSION, nodeId, deviceLabel: label, timeoutMs, status };
}
async function cancelRemoteChat(deps, params) {
    const chatId = optString(params, "chat_id") ?? "";
    if (!chatId)
        throw new Error("Invalid chat_id: expected non-empty string");
    const { nodeId, timeoutMs, device, label } = openDevice(deps, params);
    const cancelled = await device.Chat.cancel(chatId);
    return {
        success: true,
        packageVersion: config_1.PACKAGE_VERSION,
        nodeId,
        deviceLabel: label,
        timeoutMs,
        chatId: cancelled.chatId,
        cancelRequested: cancelled.cancelRequested,
    };
}
/**
 * Generic remote tool call, the peer-link capability Operit 1 could
 * not offer over its chat-only HTTP API. Gated by the stored
 * allow/allowed/blocked options so the setup screen controls it.
 */
async function callRemoteTool(deps, params) {
    if (!deps.config.allowRemoteToolCall) {
        throw new Error("Remote tool calls are disabled in Remote Operit Setup (allow_remote_tool_call)");
    }
    const toolName = optString(params, "tool_name") ?? "";
    if (!toolName)
        throw new Error("Invalid tool_name: expected non-empty string");
    const allowed = (0, config_1.parsePrefixes)(deps.config.allowedToolPrefixes);
    const blocked = (0, config_1.parsePrefixes)(deps.config.blockedToolPrefixes);
    if (allowed.length > 0 && !allowed.some((prefix) => toolName.startsWith(prefix))) {
        throw new Error(`Tool ${toolName} is outside the allowed_tool_prefixes in Remote Operit Setup`);
    }
    if (blocked.some((prefix) => toolName.startsWith(prefix))) {
        throw new Error(`Tool ${toolName} matches blocked_tool_prefixes in Remote Operit Setup`);
    }
    let toolParams = {};
    const paramsJson = optString(params, "params_json");
    if (paramsJson) {
        let parsed;
        try {
            parsed = JSON.parse(paramsJson);
        }
        catch (error) {
            throw new Error(`Invalid params_json: ${error instanceof Error ? error.message : String(error)}`);
        }
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
            throw new Error("Invalid params_json: expected a JSON object");
        }
        toolParams = parsed;
    }
    else if (has(params, "params")) {
        const value = params.params;
        if (value === null || typeof value !== "object" || Array.isArray(value)) {
            throw new Error("Invalid params: expected object");
        }
        toolParams = value;
    }
    const { nodeId, timeoutMs, device, label } = openDevice(deps, params);
    const data = await device.call(toolName, toolParams);
    return {
        success: true,
        packageVersion: config_1.PACKAGE_VERSION,
        nodeId,
        deviceLabel: label,
        timeoutMs,
        toolName,
        data,
    };
}
const CONFIGURE_FIELDS = [
    ["node_id", "nodeId"],
    ["device_label", "deviceLabel"],
    ["timeout_ms", "timeoutMs"],
    ["group", "group"],
    ["create_new_chat", "createNewChat"],
    ["chat_id", "chatId"],
    ["create_if_none", "createIfNone"],
    ["show_floating", "showFloating"],
    ["floating_mode", "floatingMode"],
    ["auto_enter_voice_chat", "autoEnterVoiceChat"],
    ["keep_floating_if_exists", "keepFloatingIfExists"],
    ["floating_start_timeout_ms", "floatingStartTimeoutMs"],
    ["auto_exit_after_ms", "autoExitAfterMs"],
    ["stop_after", "stopAfter"],
    ["notify_reply", "notifyReply"],
    ["set_as_current_chat", "setAsCurrentChat"],
    ["include_catalog_names", "includeCatalogNames"],
    ["catalog_name_limit", "catalogNameLimit"],
    ["allow_remote_tool_call", "allowRemoteToolCall"],
    ["allowed_tool_prefixes", "allowedToolPrefixes"],
    ["blocked_tool_prefixes", "blockedToolPrefixes"],
    ["max_message_chars", "maxMessageChars"],
    ["result_max_chars", "resultMaxChars"],
];
/**
 * Operit 1 remote_operit_configure: persist connection and defaults,
 * optionally test right away. Partial updates merge with stored
 * settings, an empty string clears a text option, false is stored.
 */
async function configure(deps, params) {
    const next = { ...deps.config };
    const persistedKeys = [];
    for (const [paramName, configKey] of CONFIGURE_FIELDS) {
        if (!has(params, paramName))
            continue;
        const value = params[paramName];
        const expected = typeof deps.config[configKey];
        if (typeof value !== expected) {
            throw new Error(`Invalid ${paramName}: expected ${expected}`);
        }
        if (paramName === "floating_mode")
            parseFloatingMode(value, deps.config.floatingMode);
        if (paramName === "auto_exit_after_ms" && (!Number.isInteger(value) || value < -1)) {
            throw new Error("Invalid auto_exit_after_ms: expected -1 or non-negative integer");
        }
        if (paramName === "timeout_ms" && value <= 0) {
            throw new Error("Invalid timeout_ms: expected positive integer");
        }
        next[configKey] = value;
        persistedKeys.push(paramName);
    }
    const normalized = (0, config_1.normalizeRemoteOperitConfig)(next);
    if (normalized.nodeId && !(0, config_1.isValidNodeId)(normalized.nodeId)) {
        throw new Error(`Invalid node_id: expected the exact paired device ID, no spaces. ${SETUP_HINT}`);
    }
    await deps.saveConfig(normalized);
    const result = {
        success: true,
        configured: (0, config_1.isValidNodeId)((0, config_1.resolveNodeId)(normalized, deps.getEnv)),
        persistedKeys,
        config: (0, config_1.effectiveRemoteOperitConfig)(normalized, deps.getEnv),
    };
    if (optBoolean(params, "test_connection") === true) {
        try {
            const health = await testConnection({ ...deps, config: normalized }, {});
            result.health = health;
            result.success = health.success === true;
        }
        catch (error) {
            result.success = false;
            result.health = {
                success: false,
                error: error instanceof Error ? error.message : String(error),
            };
            result.error = result.health.error;
        }
    }
    return result;
}
function getConfig(deps) {
    return {
        success: true,
        config: (0, config_1.effectiveRemoteOperitConfig)(deps.config, deps.getEnv),
        setupHint: SETUP_HINT,
    };
}
