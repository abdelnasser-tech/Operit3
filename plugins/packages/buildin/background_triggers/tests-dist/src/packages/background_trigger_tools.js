"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "background_trigger_tools",
    "display_name": {
        "en": "Background Trigger Tools",
        "zh": "Background Trigger Tools"
    },
    "description": {
        "en": "Webhook, push, polling and exact schedule triggers that wake the agent in the background.",
        "zh": "Background triggers."
    },
    "category": "Automation",
    "tools": [
        {
            "name": "background_trigger_status",
            "description": {
                "en": "Redacted status: server, addresses, routes, polls, schedules, pending count, delivery log.",
                "zh": "Redacted status: server, addresses, routes, polls, schedules, pending count, delivery log."
            },
            "parameters": []
        },
        {
            "name": "background_trigger_log",
            "description": {
                "en": "Delivery log, newest entries last. No payloads, no secrets.",
                "zh": "Delivery log, newest entries last. No payloads, no secrets."
            },
            "parameters": []
        },
        {
            "name": "background_trigger_open_settings",
            "description": {
                "en": "Open native background trigger settings: port, bind, token, routes, polls, schedules, ntfy, UnifiedPush, exact alarms, battery, test delivery, log.",
                "zh": "Open native background trigger settings: port, bind, token, routes, polls, schedules, ntfy, UnifiedPush, exact alarms, battery, test delivery, log."
            },
            "parameters": []
        },
        {
            "name": "background_trigger_create_route",
            "description": {
                "en": "Create or replace a webhook route by id. kind GENERIC, GITHUB, NTFY or UNIFIED_PUSH. chatId empty creates a new background chat per delivery. promptTemplate supports {route} {kind} {event} {deliveryId} {time} {payload}.",
                "zh": "Create or replace a webhook route by id. kind GENERIC, GITHUB, NTFY or UNIFIED_PUSH. chatId empty creates a new background chat per delivery. promptTemplate supports {route} {kind} {event} {deliveryId} {time} {payload}."
            },
            "parameters": [
                {
                    "name": "id",
                    "description": {
                        "en": "id",
                        "zh": "id"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "kind",
                    "description": {
                        "en": "kind",
                        "zh": "kind"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "chatId",
                    "description": {
                        "en": "chatId",
                        "zh": "chatId"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "promptTemplate",
                    "description": {
                        "en": "promptTemplate",
                        "zh": "promptTemplate"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "eventFilter",
                    "description": {
                        "en": "eventFilter",
                        "zh": "eventFilter"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "notify",
                    "description": {
                        "en": "notify",
                        "zh": "notify"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "openApp",
                    "description": {
                        "en": "openApp",
                        "zh": "openApp"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating",
                    "description": {
                        "en": "floating",
                        "zh": "floating"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "notifyReply",
                    "description": {
                        "en": "notifyReply",
                        "zh": "notifyReply"
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "background_trigger_create_poll",
            "description": {
                "en": "Create or replace a polling fallback target. Conditional ETag requests, backoff, any interval from 5 seconds up with no upper cap. jsonPath watches one JSON field such as sha.",
                "zh": "Create or replace a polling fallback target. Conditional ETag requests, backoff, any interval from 5 seconds up with no upper cap. jsonPath watches one JSON field such as sha."
            },
            "parameters": [
                {
                    "name": "id",
                    "description": {
                        "en": "id",
                        "zh": "id"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "url",
                    "description": {
                        "en": "url",
                        "zh": "url"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "intervalSeconds",
                    "description": {
                        "en": "intervalSeconds",
                        "zh": "intervalSeconds"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "chatId",
                    "description": {
                        "en": "chatId",
                        "zh": "chatId"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "promptTemplate",
                    "description": {
                        "en": "promptTemplate",
                        "zh": "promptTemplate"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "jsonPath",
                    "description": {
                        "en": "jsonPath",
                        "zh": "jsonPath"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "notify",
                    "description": {
                        "en": "notify",
                        "zh": "notify"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "openApp",
                    "description": {
                        "en": "openApp",
                        "zh": "openApp"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating",
                    "description": {
                        "en": "floating",
                        "zh": "floating"
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "background_trigger_create_schedule",
            "description": {
                "en": "Create or replace an exact schedule that fires with the process dead and after reboot as agent execution. dailyTime HH:mm, intervalSeconds, cron, or atMillis. missedPolicy catch_up_once, catch_up_all or skip. retryCount 0 retries until acknowledged.",
                "zh": "Create or replace an exact schedule that fires with the process dead and after reboot as agent execution. dailyTime HH:mm, intervalSeconds, cron, or atMillis. missedPolicy catch_up_once, catch_up_all or skip. retryCount 0 retries until acknowledged."
            },
            "parameters": [
                {
                    "name": "id",
                    "description": {
                        "en": "id",
                        "zh": "id"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "prompt",
                    "description": {
                        "en": "prompt",
                        "zh": "prompt"
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "dailyTime",
                    "description": {
                        "en": "dailyTime",
                        "zh": "dailyTime"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "intervalSeconds",
                    "description": {
                        "en": "intervalSeconds",
                        "zh": "intervalSeconds"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "cron",
                    "description": {
                        "en": "cron",
                        "zh": "cron"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "atMillis",
                    "description": {
                        "en": "atMillis",
                        "zh": "atMillis"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "exact",
                    "description": {
                        "en": "exact",
                        "zh": "exact"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "missedPolicy",
                    "description": {
                        "en": "missedPolicy",
                        "zh": "missedPolicy"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "maxCatchUp",
                    "description": {
                        "en": "maxCatchUp",
                        "zh": "maxCatchUp"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "retryCount",
                    "description": {
                        "en": "retryCount",
                        "zh": "retryCount"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "retryDelaySeconds",
                    "description": {
                        "en": "retryDelaySeconds",
                        "zh": "retryDelaySeconds"
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "chatId",
                    "description": {
                        "en": "chatId",
                        "zh": "chatId"
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "notify",
                    "description": {
                        "en": "notify",
                        "zh": "notify"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "openApp",
                    "description": {
                        "en": "openApp",
                        "zh": "openApp"
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "floating",
                    "description": {
                        "en": "floating",
                        "zh": "floating"
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "background_trigger_test",
            "description": {
                "en": "Open settings at the test delivery controls for a route.",
                "zh": "Open settings at the test delivery controls for a route."
            },
            "parameters": [
                {
                    "name": "routeId",
                    "description": {
                        "en": "routeId",
                        "zh": "routeId"
                    },
                    "type": "string",
                    "required": false
                }
            ]
        }
    ]
}
*/
Object.defineProperty(exports, "__esModule", { value: true });
exports.background_trigger_status = background_trigger_status;
exports.background_trigger_log = background_trigger_log;
exports.background_trigger_open_settings = background_trigger_open_settings;
exports.background_trigger_create_route = background_trigger_create_route;
exports.background_trigger_create_poll = background_trigger_create_poll;
exports.background_trigger_create_schedule = background_trigger_create_schedule;
exports.background_trigger_test = background_trigger_test;
/**
 * Agent tools for background triggers: status, delivery log, creating
 * routes, polls and schedules, opening native settings, and test
 * delivery. Definitions go to the native loopback control server, which
 * merges by id, preserves stored secrets, arms alarms and returns proof.
 * Secrets never pass through these tools.
 */
const DIR = "/sdcard/Android/data/app.operit3/files/background_triggers";
const CONTROL = "http://127.0.0.1:8766/control";
async function readFile(path) {
    const result = await Tools.Files.read(path);
    return typeof result?.content === "string" ? result.content : "";
}
/**
 * Native direct control plane. Definitions go straight to the loopback
 * control server in the app process, which merges, arms the exact alarm,
 * starts the foreground service and returns armed proof with next-fire in
 * the same response. The old import.json file path failed on device three
 * builds in a row (written, never consumed, zero alarms), so it is gone:
 * no file notice, no broadcast, no status polling.
 */
async function controlRequest(method, path, body) {
    const token = (await readFile(`${DIR}/control.token`)).trim();
    if (!token) {
        throw new Error("Trigger control token missing. Open Operit 3 once so the native " +
            "control server starts, then retry.");
    }
    let lastError = null;
    for (let attempt = 0; attempt < 5; attempt++) {
        try {
            const response = await Tools.Net.http({
                url: `${CONTROL}${path}`,
                method: method,
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
                body: body === undefined ? undefined : JSON.stringify(body),
            });
            const statusCode = typeof response?.statusCode === "number" ? response.statusCode : 0;
            const content = String(response?.content ?? "");
            const parsed = content ? JSON.parse(content) : {};
            if (statusCode >= 200 && statusCode < 300)
                return parsed;
            throw new Error(`Trigger control HTTP ${statusCode}: ${parsed.error ?? content}`);
        }
        catch (error) {
            lastError = error;
            await new Promise((resolve) => setTimeout(resolve, 600));
        }
    }
    throw new Error("Native trigger control server unreachable at 127.0.0.1:8766 after " +
        `5 attempts (${String(lastError)}). Open Operit 3 once, then retry. ` +
        "Definitions were NOT written to import.json; nothing is armed.");
}
async function importDefinitions(definitions) {
    const proof = await controlRequest("POST", "/definitions", definitions);
    const schedules = proof.schedules ?? [];
    const armed = proof.schedulesArmed ?? [];
    const hasSchedule = Array.isArray(definitions.schedules);
    if (proof.enabled !== true || (hasSchedule && (armed.length === 0 ||
        armed.some((a) => !(a.nextFireAtMillis > 0))))) {
        throw new Error("Native control accepted definitions but did not arm: " +
            JSON.stringify(proof));
    }
    return JSON.stringify({
        armed: true,
        enabled: true,
        running: proof.running === true,
        watchdogArmed: proof.watchdogArmed === true,
        controlListening: proof.controlListening === true,
        exactAlarmAllowed: proof.exactAlarmAllowed === true,
        batteryExempt: proof.batteryExempt === true,
        nextFireAtMillis: proof.nextFireAtMillis ?? 0,
        schedules: schedules.map((s) => ({
            id: s.id, enabled: s.enabled, nextFireAtMillis: s.nextFireAtMillis,
        })),
    });
}
function wakeOptions(params) {
    return {
        notify: params.notify === true,
        openApp: params.openApp === true,
        floating: params.floating === true,
        notifyReply: params.notifyReply !== false,
    };
}
async function background_trigger_status() {
    try {
        return JSON.stringify(await controlRequest("GET", "/status"));
    }
    catch {
        try {
            return await readFile(`${DIR}/status.json`);
        }
        catch {
            return JSON.stringify({
                ok: false,
                error: "No status yet. Open Operit 3 once so the native control server starts, then retry.",
                settings: "background_trigger_open_settings",
            });
        }
    }
}
async function background_trigger_log() {
    const status = JSON.parse(await background_trigger_status());
    return JSON.stringify(status.deliveryLog ?? []);
}
async function background_trigger_open_settings() {
    await Tools.System.terminal.run({
        sessionName: "background-triggers",
        command: "am start -n app.operit3/app.operit.trigger.TriggerSettingsActivity",
        waitMs: 5000,
    });
    return "Background trigger settings opened. Port, bind address, token, routes, polls, schedules, ntfy, UnifiedPush, exact alarm and battery options are there.";
}
async function background_trigger_create_route(params) {
    const id = String(params.id ?? "").trim();
    if (!id)
        throw new Error("id is required");
    return importDefinitions({
        enabled: true,
        routes: [{
                id,
                kind: String(params.kind ?? "GENERIC").toUpperCase(),
                enabled: params.enabled !== false,
                chatId: String(params.chatId ?? ""),
                promptTemplate: String(params.promptTemplate ?? ""),
                eventFilter: String(params.eventFilter ?? ""),
                wake: wakeOptions(params),
            }],
    });
}
async function background_trigger_create_poll(params) {
    const id = String(params.id ?? "").trim();
    const url = String(params.url ?? "").trim();
    if (!id || !url)
        throw new Error("id and url are required");
    return importDefinitions({
        enabled: true,
        polls: [{
                id,
                url,
                enabled: params.enabled !== false,
                intervalSeconds: Math.max(5, Number(params.intervalSeconds ?? 120)),
                chatId: String(params.chatId ?? ""),
                promptTemplate: String(params.promptTemplate ?? ""),
                jsonPath: String(params.jsonPath ?? ""),
                backoffBaseSeconds: Number(params.backoffBaseSeconds ?? 30),
                backoffMaxSeconds: Number(params.backoffMaxSeconds ?? 3600),
                wake: wakeOptions(params),
            }],
    });
}
async function background_trigger_create_schedule(params) {
    const id = String(params.id ?? "").trim();
    const prompt = String(params.promptTemplate ?? params.prompt ?? "").trim();
    if (!id || !prompt)
        throw new Error("id and prompt are required");
    return importDefinitions({
        enabled: true,
        schedules: [{
                id,
                enabled: params.enabled !== false,
                atMillis: Number(params.atMillis ?? 0),
                intervalSeconds: Number(params.intervalSeconds ?? 0),
                dailyTime: String(params.dailyTime ?? ""),
                cron: String(params.cron ?? ""),
                exact: params.exact !== false,
                chatId: String(params.chatId ?? ""),
                promptTemplate: prompt,
                missedPolicy: String(params.missedPolicy ?? "catch_up_once"),
                maxCatchUp: Number(params.maxCatchUp ?? 10),
                retryCount: Number(params.retryCount ?? 0),
                retryDelaySeconds: Number(params.retryDelaySeconds ?? 60),
                wake: wakeOptions(params),
            }],
    });
}
async function background_trigger_test(params) {
    const routeId = String(params.routeId ?? "generic");
    const result = await controlRequest("POST", `/test/${encodeURIComponent(routeId)}`, {});
    return JSON.stringify({ ok: result.ok === true, routeId, delivery: "test" });
}
async function wrap(handler, params) {
    try {
        complete({ success: true, results: await handler(params ?? {}) });
    }
    catch (error) {
        complete({ success: false, error: String(error) });
    }
}
exports.background_trigger_status = () => wrap(background_trigger_status, {});
exports.background_trigger_log = () => wrap(background_trigger_log, {});
exports.background_trigger_open_settings = () => wrap(background_trigger_open_settings, {});
exports.background_trigger_create_route = (params) => wrap(background_trigger_create_route, params);
exports.background_trigger_create_poll = (params) => wrap(background_trigger_create_poll, params);
exports.background_trigger_create_schedule = (params) => wrap(background_trigger_create_schedule, params);
exports.background_trigger_test = (params) => wrap(background_trigger_test, params);
