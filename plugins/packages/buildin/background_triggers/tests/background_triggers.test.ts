import assert from "node:assert/strict";
import test from "node:test";
import {
  ackDeliveries,
  extractTrigger,
  handleTrigger,
  onExternalTrigger,
  type TriggerHost,
} from "../src/main";

function fakeHost(): TriggerHost & {
  sent: unknown[]; acks: string[]; seen: string[];
  httpAcks: string[][]; logs: string[]; failHttpAck: boolean;
} {
  const host = {
    sent: [] as unknown[],
    acks: [] as string[],
    seen: [] as string[],
    httpAcks: [] as string[][],
    logs: [] as string[],
    failHttpAck: false,
    async createChat() { return "chat-new"; },
    async sendToChat(chatId: string, prompt: string, notifyReply: boolean) {
      host.sent.push({ chatId, prompt, notifyReply });
    },
    async ackHttp(ids: string[]) {
      host.httpAcks.push(ids);
      if (host.failHttpAck) throw new Error("connect ECONNREFUSED 127.0.0.1:8766");
      return { requested: ids.length, removed: ids.length, pendingCount: 0 };
    },
    async readAck() { return host.acks; },
    async writeAck(ids: string[]) { host.acks = ids; },
    async seenIds() { return host.seen; },
    async rememberSeen(ids: string[]) { host.seen = ids; },
    log(message: string) { host.logs.push(message); },
  };
  return host;
}

const data = {
  deliveryId: "d1", routeId: "github", kind: "github", event: "push",
  chatId: "", prompt: "act on push", payload: "{}", notifyReply: true,
};

test("webhook delivery creates background chat, sends, acks over http", async () => {
  const host = fakeHost();
  assert.equal(await handleTrigger(data, host), true);
  assert.deepEqual(host.sent, [{ chatId: "chat-new", prompt: "act on push", notifyReply: true }]);
  assert.deepEqual(host.httpAcks, [["d1"]]);
  assert.deepEqual(host.acks, []);
  assert.deepEqual(host.seen, ["d1"]);
  assert.ok(host.logs.some((line) => line.includes("ack via http")));
});

test("duplicate delivery does not send twice, still acks over http", async () => {
  const host = fakeHost();
  host.seen = ["d1"];
  assert.equal(await handleTrigger(data, host), false);
  assert.equal(host.sent.length, 0);
  assert.deepEqual(host.httpAcks, [["d1"]]);
});

test("no ack when handling fails, native replay keeps the delivery", async () => {
  const host = fakeHost();
  host.sendToChat = async () => { throw new Error("send failed"); };
  await assert.rejects(() => handleTrigger(data, host), /send failed/);
  assert.deepEqual(host.httpAcks, []);
  assert.deepEqual(host.acks, []);
  assert.deepEqual(host.seen, []);
});

test("unreachable control server falls back to ack.json", async () => {
  const host = fakeHost();
  host.failHttpAck = true;
  assert.equal(await handleTrigger(data, host), true);
  assert.deepEqual(host.httpAcks, [["d1"]]);
  assert.deepEqual(host.acks, ["d1"]);
  assert.ok(host.logs.some((line) => line.includes("falling back to ack.json")));
  assert.ok(host.logs.some((line) => line.includes("ack via ack.json")));
});

test("ack failure on both paths is logged, handling still succeeds", async () => {
  const host = fakeHost();
  host.failHttpAck = true;
  host.writeAck = async () => { throw new Error("read-only"); };
  assert.equal(await handleTrigger(data, host), true);
  assert.ok(host.logs.some((line) => line.includes("ack FAILED")));
});

test("batch ack sends one http call with deduped deliveryIds", async () => {
  const host = fakeHost();
  assert.equal(await ackDeliveries(host, ["a", "b", "a", " "]), "http");
  assert.deepEqual(host.httpAcks, [["a", "b"]]);
  assert.equal(await ackDeliveries(host, []), "none");
  assert.equal(host.httpAcks.length, 1);
});

test("real host posts /control/ack with bearer auth and deliveryIds", async () => {
  const requests: any[] = [];
  const writes: string[] = [];
  const previousTools = (globalThis as any).Tools;
  const previousToolPkg = (globalThis as any).ToolPkg;
  (globalThis as any).ToolPkg = { getConfigDir: () => "/config" };
  (globalThis as any).Tools = {
    Files: {
      async read(path: string) {
        return { content: path.endsWith("control.token") ? "test-token\n" : "[]" };
      },
      async write(path: string) { writes.push(path); },
      async move() {},
    },
    Chat: {
      async createNew() { return { chatId: "chat-1" }; },
      async sendMessage() { return {}; },
    },
    Net: {
      async http(request: any) {
        requests.push(request);
        return {
          statusCode: 200,
          content: JSON.stringify({ ok: true, requested: 1, removed: 1, pendingCount: 0 }),
        };
      },
    },
  };
  try {
    await onExternalTrigger({ eventPayload: { payload: { data: { ...data, deliveryId: "d-http" } } } });
  } finally {
    (globalThis as any).Tools = previousTools;
    (globalThis as any).ToolPkg = previousToolPkg;
  }
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, "POST");
  assert.equal(requests[0].url, "http://127.0.0.1:8766/control/ack");
  assert.equal(requests[0].headers.Authorization, "Bearer test-token");
  assert.deepEqual(JSON.parse(requests[0].body), { deliveryIds: ["d-http"] });
  // HTTP ack succeeded, so no ack.json write happened.
  assert.ok(!writes.some((path) => path.includes("ack.json")));
});

test("real host falls back to ack.json when control server is down", async () => {
  const writes: string[] = [];
  const previousTools = (globalThis as any).Tools;
  const previousToolPkg = (globalThis as any).ToolPkg;
  (globalThis as any).ToolPkg = { getConfigDir: () => "/config" };
  (globalThis as any).Tools = {
    Files: {
      async read(path: string) {
        return { content: path.endsWith("control.token") ? "test-token" : "[]" };
      },
      async write(path: string) { writes.push(path); },
      async move() {},
    },
    Chat: {
      async createNew() { return { chatId: "chat-1" }; },
      async sendMessage() { return {}; },
    },
    Net: {
      async http() { throw new Error("connect ECONNREFUSED 127.0.0.1:8766"); },
    },
  };
  try {
    await onExternalTrigger({ eventPayload: { payload: { data: { ...data, deliveryId: "d-file" } } } });
  } finally {
    (globalThis as any).Tools = previousTools;
    (globalThis as any).ToolPkg = previousToolPkg;
  }
  assert.ok(writes.some((path) => path.endsWith("ack.json.tmp")));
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
