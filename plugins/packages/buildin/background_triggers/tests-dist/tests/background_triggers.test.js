"use strict";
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
