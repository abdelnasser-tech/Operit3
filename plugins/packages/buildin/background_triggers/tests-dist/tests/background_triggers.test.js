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
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const main_1 = require("../src/main");
function fakeHost() {
    const host = {
        sent: [],
        acks: [],
        seen: [],
        async createChat() { return "chat-new"; },
        async sendToChat(chatId, prompt, notifyReply) {
            host.sent.push({ chatId, prompt, notifyReply });
        },
        async readAck() { return host.acks; },
        async writeAck(ids) { host.acks = ids; },
        async seenIds() { return host.seen; },
        async rememberSeen(ids) { host.seen = ids; },
        log() { },
    };
    return host;
}
const data = {
    deliveryId: "d1", routeId: "github", kind: "github", event: "push",
    chatId: "", prompt: "act on push", payload: "{}", notifyReply: true,
};
(0, node_test_1.default)("webhook delivery creates background chat, sends, acks", async () => {
    const host = fakeHost();
    strict_1.default.equal(await (0, main_1.handleTrigger)(data, host), true);
    strict_1.default.deepEqual(host.sent, [{ chatId: "chat-new", prompt: "act on push", notifyReply: true }]);
    strict_1.default.deepEqual(host.acks, ["d1"]);
    strict_1.default.deepEqual(host.seen, ["d1"]);
});
(0, node_test_1.default)("duplicate delivery does not send twice", async () => {
    const host = fakeHost();
    host.seen = ["d1"];
    strict_1.default.equal(await (0, main_1.handleTrigger)(data, host), false);
    strict_1.default.equal(host.sent.length, 0);
    strict_1.default.deepEqual(host.acks, ["d1"]);
});
(0, node_test_1.default)("existing chat is reused, no new chat", async () => {
    const host = fakeHost();
    await (0, main_1.handleTrigger)({ ...data, deliveryId: "d2", chatId: "chat-9" }, host);
    strict_1.default.deepEqual(host.sent, [{ chatId: "chat-9", prompt: "act on push", notifyReply: true }]);
});
(0, node_test_1.default)("extracts trigger from nested host event payload", () => {
    const event = { eventPayload: { payload: { topic: "external.trigger.received", data } } };
    strict_1.default.deepEqual((0, main_1.extractTrigger)(event), data);
    strict_1.default.equal((0, main_1.extractTrigger)({ nope: true }), null);
});
// Schedule CRUD tools against a mocked native control server.
const controlCalls = [];
let controlProof = {};
globalThis.Tools = {
    Files: {
        async read() { return { content: "test-token" }; },
    },
    Net: {
        async http(request) {
            controlCalls.push({
                method: request.method,
                url: request.url,
                body: request.body ? JSON.parse(request.body) : undefined,
            });
            return { statusCode: 200, content: JSON.stringify(controlProof) };
        },
    },
    System: { terminal: { async run() { return {}; } } },
};
async function loadTools() {
    return Promise.resolve().then(() => __importStar(require("../src/packages/background_trigger_tools")));
}
// Tool exports are wrap() versions that report through complete().
async function invoke(tool, params = {}) {
    return new Promise((resolve, reject) => {
        globalThis.complete = (result) => {
            if (result.success)
                resolve(result.results);
            else
                reject(new Error(result.error));
        };
        tool(params);
    });
}
(0, node_test_1.default)("disable_schedule posts to native disable and verifies proof", async () => {
    const tools = await loadTools();
    controlCalls.length = 0;
    controlProof = {
        ok: true, disabled: true,
        schedule: { id: "muse_dialogue_check", enabled: false, nextFireAtMillis: 0 },
        schedulesArmed: [], pendingCount: 0,
    };
    const result = JSON.parse(await invoke(tools.background_trigger_disable_schedule, { id: "muse_dialogue_check" }));
    strict_1.default.equal(result.disabled, true);
    strict_1.default.equal(result.scheduleEnabled, false);
    strict_1.default.equal(result.nextFireAtMillis, 0);
    strict_1.default.deepEqual(controlCalls, [{
            method: "POST",
            url: "http://127.0.0.1:8766/control/schedules/muse_dialogue_check/disable",
            body: {},
        }]);
});
(0, node_test_1.default)("disable_schedule throws when native proof still shows armed", async () => {
    const tools = await loadTools();
    controlProof = {
        ok: true,
        schedule: { id: "s", enabled: true, nextFireAtMillis: 9000 },
        schedulesArmed: [{ id: "s", nextFireAtMillis: 9000 }],
    };
    await strict_1.default.rejects(() => invoke(tools.background_trigger_disable_schedule, { id: "s" }), /did not disable/);
});
(0, node_test_1.default)("delete_schedule returns existed and pendingRemoved, id encoded", async () => {
    const tools = await loadTools();
    controlCalls.length = 0;
    controlProof = {
        ok: true, deleted: true, existed: true, pendingRemoved: 2,
        pendingCount: 1, schedules: [{ id: "kept", enabled: true }],
        schedulesArmed: [], nextFireAtMillis: 0,
    };
    const result = JSON.parse(await invoke(tools.background_trigger_delete_schedule, { id: "a/b c" }));
    strict_1.default.equal(result.deleted, true);
    strict_1.default.equal(result.pendingRemoved, 2);
    strict_1.default.equal(controlCalls[0].url, "http://127.0.0.1:8766/control/schedules/a%2Fb%20c/delete");
});
(0, node_test_1.default)("enable, list, get and partial update hit the right endpoints", async () => {
    const tools = await loadTools();
    controlCalls.length = 0;
    controlProof = {
        ok: true, updated: true,
        schedule: { id: "s", enabled: true, nextFireAtMillis: 12345 },
        schedules: [{ id: "s", enabled: true, nextFireAtMillis: 12345 }],
        schedulesArmed: [{ id: "s", nextFireAtMillis: 12345 }],
        nextFireAtMillis: 12345, pendingCount: 0,
    };
    const enabled = JSON.parse(await invoke(tools.background_trigger_enable_schedule, { id: "s" }));
    strict_1.default.equal(enabled.scheduleEnabled, true);
    strict_1.default.equal(enabled.nextFireAtMillis, 12345);
    const listed = JSON.parse(await invoke(tools.background_trigger_list_schedules));
    strict_1.default.equal(listed.schedules.length, 1);
    const got = JSON.parse(await invoke(tools.background_trigger_get_schedule, { id: "s" }));
    strict_1.default.equal(got.schedule.id, "s");
    await invoke(tools.background_trigger_update_schedule, { id: "s", intervalSeconds: 600 });
    strict_1.default.deepEqual(controlCalls.map((c) => `${c.method} ${c.url}`), [
        "POST http://127.0.0.1:8766/control/schedules/s/enable",
        "GET http://127.0.0.1:8766/control/schedules",
        "GET http://127.0.0.1:8766/control/schedules/s",
        "POST http://127.0.0.1:8766/control/schedules/s/update",
    ]);
    // Partial update sends only the provided field, prompt preserved natively.
    strict_1.default.deepEqual(controlCalls[3].body, { intervalSeconds: 600 });
});
(0, node_test_1.default)("schedule CRUD tools require an id", async () => {
    const tools = await loadTools();
    await strict_1.default.rejects(() => invoke(tools.background_trigger_disable_schedule, {}), /id is required/);
    await strict_1.default.rejects(() => invoke(tools.background_trigger_delete_schedule, { id: "  " }), /id is required/);
});
