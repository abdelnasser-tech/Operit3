const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("stream");
const { createApiHandler } = require("../src/handlers/api-handler");
const { DEFAULT_CONFIG, PRESET_COMMANDS } = require("../src/config/constants");

function makeHandler() {
  const state = {
    config: { ...DEFAULT_CONFIG, bindAddress: "192.168.1.10", apiToken: "secret-token" }
  };
  const calls = [];
  const handler = createApiHandler({
    state,
    configStore: {
      saveConfig() {},
      ensureApiToken(value) { return String(value || "").trim() || "generated-token"; },
      normalizeAllowedPresets(value) { return value.filter((name) => PRESET_COMMANDS[name]); }
    },
    startupStateStore: {
      loadState() { return { issueType: "bindAddressUnavailable" }; },
      saveState() {}
    },
    restartAgent() { return true; },
    processService: {
      getNetworkSnapshot() { return { recommendedHost: "192.168.1.11", ipv4Candidates: [] }; },
      getUserSnapshot() { return { username: "tester" }; },
      async runCommand(shell, command) {
        calls.push(["runCommand", shell, command]);
        return { exitCode: 0, timedOut: false, durationMs: 5, stdout: "ok", stderr: "" };
      },
      startSession(shell, command, options) {
        calls.push(["startSession", shell, command, options]);
        return { sessionId: "s1", shell, status: "running", pid: 42 };
      },
      listSessions() { return { items: [] }; }
    },
    fileService: {
      listDirectory(path, depth) { return { path, depth, items: [] }; }
    },
    logger: { info() {}, warn() {}, error() {} },
    presetCommands: PRESET_COMMANDS,
    runtimeInfo: {
      pid: () => 123,
      host: () => "TEST-PC",
      uptimeSec: () => 60,
      runtimeBindAddress: () => "192.168.1.10",
      bindOverrideActive: () => false
    },
    versionInfo: { agentVersion: "0.3.0" }
  });
  return { handler, state, calls };
}

async function call(handler, { method = "GET", path, body, headers = {}, remoteAddress = "192.168.1.20" }) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
  req.method = method;
  req.headers = headers;
  req.socket = { remoteAddress };
  let statusCode = 0;
  let payload = "";
  const res = {
    writeHead(code) { statusCode = code; },
    end(text) { payload = text || ""; }
  };
  const handled = await handler.handleApiRequest(req, res, new URL(path, "http://agent"));
  return { handled, statusCode, data: payload ? JSON.parse(payload) : null };
}

const bearer = { authorization: "Bearer secret-token" };

test("unauthenticated health is minimal, authorized health is detailed", async () => {
  const { handler } = makeHandler();
  const anon = await call(handler, { path: "/api/health" });
  assert.equal(anon.statusCode, 200);
  assert.equal(anon.data.ok, true);
  assert.equal(anon.data.version, "0.3.0");
  assert.equal(anon.data.host, undefined);
  assert.equal(anon.data.network, undefined);
  assert.equal(anon.data.user, undefined);
  const authed = await call(handler, { path: "/api/health", headers: bearer });
  assert.equal(authed.data.host, "TEST-PC");
  assert.equal(authed.data.user.username, "tester");
  const loopback = await call(handler, { path: "/api/health", remoteAddress: "127.0.0.1" });
  assert.equal(loopback.data.host, "TEST-PC");
});

test("config, presets, and startup state require token or loopback", async () => {
  const { handler } = makeHandler();
  for (const path of ["/api/config", "/api/presets", "/api/startup/state"]) {
    const anon = await call(handler, { path });
    assert.equal(anon.statusCode, 401, path);
    const authed = await call(handler, { path, headers: bearer });
    assert.equal(authed.statusCode, 200, path);
  }
});

test("token value only goes to loopback callers", async () => {
  const { handler } = makeHandler();
  const remote = await call(handler, { path: "/api/config", headers: bearer });
  assert.equal(remote.data.apiToken, undefined);
  assert.equal(remote.data.apiTokenConfigured, true);
  const local = await call(handler, { path: "/api/config", remoteAddress: "::1" });
  assert.equal(local.data.apiToken, "secret-token");
});

test("config update requires auth and reports restart requirement", async () => {
  const { handler, state } = makeHandler();
  const anon = await call(handler, {
    method: "POST", path: "/api/config", body: { apiToken: "attacker-token" }
  });
  assert.equal(anon.statusCode, 401);
  assert.equal(state.config.apiToken, "secret-token");
  const authed = await call(handler, {
    method: "POST", path: "/api/config", headers: bearer,
    body: { bindAddress: "10.0.0.5", maxCommandMs: 60000, allowedPresets: ["whoami", "bogus"] }
  });
  assert.equal(authed.statusCode, 200);
  assert.equal(authed.data.restartRequired, true);
  assert.equal(authed.data.config.apiToken, undefined);
  assert.deepEqual(state.config.allowedPresets, ["whoami"]);
  const local = await call(handler, {
    method: "POST", path: "/api/config", remoteAddress: "127.0.0.1",
    body: { apiToken: "" }
  });
  assert.equal(local.data.config.apiToken, "generated-token");
});

test("command execute accepts bearer, x-operit-token, and body token, rejects wrong token", async () => {
  const { handler, calls } = makeHandler();
  for (const options of [
    { headers: bearer, body: { preset: "whoami" } },
    { headers: { "x-operit-token": "secret-token" }, body: { preset: "whoami" } },
    { body: { preset: "whoami", token: "secret-token" } }
  ]) {
    const result = await call(handler, { method: "POST", path: "/api/command/execute", ...options });
    assert.equal(result.statusCode, 200);
    assert.equal(result.data.stdout, "ok");
  }
  assert.equal(calls.length, 3);
  const wrong = await call(handler, {
    method: "POST", path: "/api/command/execute",
    headers: { authorization: "Bearer secret-tokem" }, body: { preset: "whoami" }
  });
  assert.equal(wrong.statusCode, 401);
  const disallowed = await call(handler, {
    method: "POST", path: "/api/command/execute", headers: bearer, body: { preset: "nope" }
  });
  assert.equal(disallowed.statusCode, 400);
});

test("process start forwards cols and rows", async () => {
  const { handler, calls } = makeHandler();
  const result = await call(handler, {
    method: "POST", path: "/api/process/start", headers: bearer,
    body: { shell: "pwsh", command: "codex", cols: 200, rows: 50, max_runtime_ms: 1000 }
  });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(calls[0], ["startSession", "pwsh", "codex", { maxRuntimeMs: 1000, cols: 200, rows: 50 }]);
});

test("startup bind recovery requires auth", async () => {
  const { handler } = makeHandler();
  const anon = await call(handler, {
    method: "POST", path: "/api/startup/apply_recommended_bind", body: {}
  });
  assert.equal(anon.statusCode, 401);
  const authed = await call(handler, {
    method: "POST", path: "/api/startup/apply_recommended_bind", headers: bearer, body: {}
  });
  assert.equal(authed.statusCode, 200);
  assert.equal(authed.data.bindAddress, "192.168.1.11");
  assert.equal(authed.data.config.apiToken, undefined);
});
