"use strict";
/**
 * Background triggers agent side. Native code owns the webhook server,
 * GitHub HMAC, ntfy stream, UnifiedPush receiver, polling and exact
 * alarms. This package receives external.trigger.received, wakes the
 * agent in a background chat with full tools, and acknowledges the
 * delivery so native code stops replaying it. No chat UI needs to open.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleTrigger = handleTrigger;
exports.extractTrigger = extractTrigger;
exports.onExternalTrigger = onExternalTrigger;
exports.registerToolPkg = registerToolPkg;
const MAX_SEEN = 500;
/** Handles one delivery. Returns true when the agent turn was submitted. */
async function handleTrigger(data, host) {
    const seen = await host.seenIds();
    if (seen.includes(data.deliveryId)) {
        host.log(`duplicate delivery ${data.deliveryId} ignored`);
        await ack(host, data.deliveryId);
        return false;
    }
    const chatId = data.chatId && data.chatId.trim() !== ""
        ? data.chatId.trim()
        : await host.createChat();
    await host.sendToChat(chatId, data.prompt, data.notifyReply !== false);
    const nextSeen = [...seen, data.deliveryId].slice(-MAX_SEEN);
    await host.rememberSeen(nextSeen);
    await ack(host, data.deliveryId);
    host.log(`trigger ${data.kind} route=${data.routeId} event=${data.event} ` +
        `delivery=${data.deliveryId} chat=${chatId} submitted`);
    return true;
}
async function ack(host, deliveryId) {
    const current = await host.readAck();
    if (!current.includes(deliveryId)) {
        await host.writeAck([...current, deliveryId].slice(-MAX_SEEN));
    }
}
/** Extracts trigger data from a host event hook payload, any nesting. */
function extractTrigger(event) {
    const candidates = [event];
    const root = event;
    if (root && typeof root === "object") {
        candidates.push(root.eventPayload, root.payload, root.data);
        const payload = root.eventPayload;
        if (payload)
            candidates.push(payload.payload, payload.data);
        const inner = payload?.payload;
        if (inner)
            candidates.push(inner.data);
    }
    for (const candidate of candidates) {
        if (!candidate || typeof candidate !== "object")
            continue;
        const record = candidate;
        if (typeof record.deliveryId === "string" && typeof record.prompt === "string") {
            return {
                deliveryId: record.deliveryId,
                routeId: String(record.routeId ?? ""),
                kind: String(record.kind ?? ""),
                event: String(record.event ?? ""),
                chatId: String(record.chatId ?? ""),
                prompt: record.prompt,
                payload: String(record.payload ?? ""),
                notifyReply: record.notifyReply !== false,
            };
        }
    }
    return null;
}
function externalDir() {
    // App-specific external storage, where native code writes status.json
    // and reads ack.json and import.json.
    return "/sdcard/Android/data/app.operit3/files/background_triggers";
}
function realHost() {
    const dir = externalDir();
    const configDir = ToolPkg.getConfigDir();
    async function readJson(path, fallback) {
        try {
            const result = await Tools.Files.read(path);
            return typeof result?.content === "string" ? result.content : fallback;
        }
        catch {
            return fallback;
        }
    }
    async function readIds(path) {
        try {
            const parsed = JSON.parse(await readJson(path, "[]"));
            return Array.isArray(parsed) ? parsed.map(String) : [];
        }
        catch {
            return [];
        }
    }
    return {
        async createChat() {
            const created = await Tools.Chat.createNew({ setAsCurrentChat: false });
            const chatId = created?.chatId ?? created?.id ?? created?.chat?.id;
            if (!chatId)
                throw new Error("createNew returned no chat id");
            return String(chatId);
        },
        async sendToChat(chatId, prompt, notifyReply) {
            return Tools.Chat.sendMessage({
                kind: "submit",
                chatId,
                runtime: "main",
                input: { text: prompt, attachments: [], replyToMessageTimestamp: null },
                turn: { kind: "execute" },
                notifyReply,
            });
        },
        readAck: () => readIds(`${dir}/ack.json`),
        async writeAck(ids) {
            await Tools.Files.write(`${dir}/ack.json`, JSON.stringify(ids));
        },
        seenIds: () => readIds(`${configDir}/seen_deliveries.json`),
        async rememberSeen(ids) {
            await Tools.Files.write(`${configDir}/seen_deliveries.json`, JSON.stringify(ids));
        },
        log(message) {
            console.log(`[background_triggers] ${message}`);
        },
    };
}
async function onExternalTrigger(event) {
    const data = extractTrigger(event);
    if (!data) {
        console.log("[background_triggers] event without trigger data ignored");
        return;
    }
    try {
        await handleTrigger(data, realHost());
    }
    catch (error) {
        // No ack on failure: native code replays until this succeeds.
        console.log(`[background_triggers] delivery ${data.deliveryId} failed, will replay: ${error}`);
        throw error;
    }
}
async function onBackgroundTriggersStart() {
    console.log("[background_triggers] ready, native triggers replay pending deliveries");
}
exports.onBackgroundTriggersStart = onBackgroundTriggersStart;
function registerToolPkg() {
    ToolPkg.registerHostEventHook({
        id: "background_triggers_external",
        source: "broadcast",
        trigger: { kind: "broadcast", topic: "external.trigger.received" },
        function: onExternalTrigger,
    });
    ToolPkg.registerAppLifecycleHook({
        id: "background_triggers_start",
        event: "application_on_create",
        function: onBackgroundTriggersStart,
    });
    return true;
}
