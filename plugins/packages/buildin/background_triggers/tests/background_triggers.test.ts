import assert from "node:assert/strict";
import test from "node:test";
import { extractTrigger, handleTrigger, type TriggerHost } from "../src/main";

function fakeHost(): TriggerHost & { sent: unknown[]; acks: string[]; seen: string[] } {
  const host = {
    sent: [] as unknown[],
    acks: [] as string[],
    seen: [] as string[],
    async createChat() { return "chat-new"; },
    async sendToChat(chatId: string, prompt: string, notifyReply: boolean) {
      host.sent.push({ chatId, prompt, notifyReply });
    },
    async readAck() { return host.acks; },
    async writeAck(ids: string[]) { host.acks = ids; },
    async seenIds() { return host.seen; },
    async rememberSeen(ids: string[]) { host.seen = ids; },
    log() {},
  };
  return host;
}

const data = {
  deliveryId: "d1", routeId: "github", kind: "github", event: "push",
  chatId: "", prompt: "act on push", payload: "{}", notifyReply: true,
};

test("webhook delivery creates background chat, sends, acks", async () => {
  const host = fakeHost();
  assert.equal(await handleTrigger(data, host), true);
  assert.deepEqual(host.sent, [{ chatId: "chat-new", prompt: "act on push", notifyReply: true }]);
  assert.deepEqual(host.acks, ["d1"]);
  assert.deepEqual(host.seen, ["d1"]);
});

test("duplicate delivery does not send twice", async () => {
  const host = fakeHost();
  host.seen = ["d1"];
  assert.equal(await handleTrigger(data, host), false);
  assert.equal(host.sent.length, 0);
  assert.deepEqual(host.acks, ["d1"]);
});

test("existing chat is reused, no new chat", async () => {
  const host = fakeHost();
  await handleTrigger({ ...data, deliveryId: "d2", chatId: "chat-9" }, host);
  assert.deepEqual(host.sent, [{ chatId: "chat-9", prompt: "act on push", notifyReply: true }]);
});

test("extracts trigger from nested host event payload", () => {
  const event = { eventPayload: { payload: { topic: "external.trigger.received", data } } };
  assert.deepEqual(extractTrigger(event), data);
  assert.equal(extractTrigger({ nope: true }), null);
});
