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

// Schedule CRUD tools against a mocked native control server.
const controlCalls: Array<{ method: string; url: string; body: any }> = [];
let controlProof: any = {};
(globalThis as any).Tools = {
  Files: {
    async read() { return { content: "test-token" }; },
  },
  Net: {
    async http(request: any) {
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

async function loadTools(): Promise<any> {
  return import("../src/packages/background_trigger_tools");
}

// Tool exports are wrap() versions that report through complete().
async function invoke(tool: (params: any) => void, params: any = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    (globalThis as any).complete = (result: any) => {
      if (result.success) resolve(result.results);
      else reject(new Error(result.error));
    };
    tool(params);
  });
}

test("disable_schedule posts to native disable and verifies proof", async () => {
  const tools = await loadTools();
  controlCalls.length = 0;
  controlProof = {
    ok: true, disabled: true,
    schedule: { id: "muse_dialogue_check", enabled: false, nextFireAtMillis: 0 },
    schedulesArmed: [], pendingCount: 0,
  };
  const result = JSON.parse(
    await invoke(tools.background_trigger_disable_schedule, { id: "muse_dialogue_check" }),
  );
  assert.equal(result.disabled, true);
  assert.equal(result.scheduleEnabled, false);
  assert.equal(result.nextFireAtMillis, 0);
  assert.deepEqual(controlCalls, [{
    method: "POST",
    url: "http://127.0.0.1:8766/control/schedules/muse_dialogue_check/disable",
    body: {},
  }]);
});

test("disable_schedule throws when native proof still shows armed", async () => {
  const tools = await loadTools();
  controlProof = {
    ok: true,
    schedule: { id: "s", enabled: true, nextFireAtMillis: 9000 },
    schedulesArmed: [{ id: "s", nextFireAtMillis: 9000 }],
  };
  await assert.rejects(
    () => invoke(tools.background_trigger_disable_schedule, { id: "s" }),
    /did not disable/,
  );
});

test("delete_schedule returns existed and pendingRemoved, id encoded", async () => {
  const tools = await loadTools();
  controlCalls.length = 0;
  controlProof = {
    ok: true, deleted: true, existed: true, pendingRemoved: 2,
    pendingCount: 1, schedules: [{ id: "kept", enabled: true }],
    schedulesArmed: [], nextFireAtMillis: 0,
  };
  const result = JSON.parse(
    await invoke(tools.background_trigger_delete_schedule, { id: "a/b c" }),
  );
  assert.equal(result.deleted, true);
  assert.equal(result.pendingRemoved, 2);
  assert.equal(
    controlCalls[0].url,
    "http://127.0.0.1:8766/control/schedules/a%2Fb%20c/delete",
  );
});

test("enable, list, get and partial update hit the right endpoints", async () => {
  const tools = await loadTools();
  controlCalls.length = 0;
  controlProof = {
    ok: true, updated: true,
    schedule: { id: "s", enabled: true, nextFireAtMillis: 12345 },
    schedules: [{ id: "s", enabled: true, nextFireAtMillis: 12345 }],
    schedulesArmed: [{ id: "s", nextFireAtMillis: 12345 }],
    nextFireAtMillis: 12345, pendingCount: 0,
  };
  const enabled = JSON.parse(
    await invoke(tools.background_trigger_enable_schedule, { id: "s" }),
  );
  assert.equal(enabled.scheduleEnabled, true);
  assert.equal(enabled.nextFireAtMillis, 12345);
  const listed = JSON.parse(await invoke(tools.background_trigger_list_schedules));
  assert.equal(listed.schedules.length, 1);
  const got = JSON.parse(await invoke(tools.background_trigger_get_schedule, { id: "s" }));
  assert.equal(got.schedule.id, "s");
  await invoke(tools.background_trigger_update_schedule, { id: "s", intervalSeconds: 600 });
  assert.deepEqual(
    controlCalls.map((c) => `${c.method} ${c.url}`),
    [
      "POST http://127.0.0.1:8766/control/schedules/s/enable",
      "GET http://127.0.0.1:8766/control/schedules",
      "GET http://127.0.0.1:8766/control/schedules/s",
      "POST http://127.0.0.1:8766/control/schedules/s/update",
    ],
  );
  // Partial update sends only the provided field, prompt preserved natively.
  assert.deepEqual(controlCalls[3].body, { intervalSeconds: 600 });
});

test("schedule CRUD tools require an id", async () => {
  const tools = await loadTools();
  await assert.rejects(
    () => invoke(tools.background_trigger_disable_schedule, {}),
    /id is required/,
  );
  await assert.rejects(
    () => invoke(tools.background_trigger_delete_schedule, { id: "  " }),
    /id is required/,
  );
});
