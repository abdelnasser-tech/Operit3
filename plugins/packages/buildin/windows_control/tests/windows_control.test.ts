import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  PACKAGE_VERSION, defaultWindowsControlConfig, effectiveWindowsControlConfig,
  normalizeBaseUrlInput, normalizeWindowsControlConfig, parsePastedAgentConfig,
  type WindowsControlConfig,
} from "../src/config";
import {
  windowsApplyRecommendedBind, windowsEdit, windowsExec, windowsFileList,
  windowsFileReadBase64, windowsFileWriteBase64, windowsGetAgentConfig,
  windowsListPresets, windowsProcessList, windowsProcessRead, windowsProcessResize,
  windowsProcessStart, windowsProcessTerminate, windowsProcessWrite, windowsRead,
  windowsStartupState, windowsTestConnection, windowsUpdateAgentConfig, windowsWrite,
  type AgentDeps, type HttpRequestOptions,
} from "../src/agent";

declare const __dirname: string;
const pkgRoot = join(__dirname, "..", "..");

interface RecordedCall { url: string; method: string; headers: Record<string, string>; body?: Record<string, unknown> }

function makeDeps(
  overrides: Partial<WindowsControlConfig> = {},
  responder?: (call: RecordedCall) => { statusCode: number; data: Record<string, unknown> },
  env: Record<string, string> = {},
): { deps: AgentDeps; calls: RecordedCall[]; saved: Array<{ name: string; content: string }> } {
  const calls: RecordedCall[] = [];
  const saved: Array<{ name: string; content: string }> = [];
  const config = normalizeWindowsControlConfig({
    ...defaultWindowsControlConfig(),
    baseUrl: "192.168.1.10",
    token: "secret-token",
    ...overrides,
  });
  const deps: AgentDeps = {
    config,
    getEnv: (name) => env[name],
    http: async (options: HttpRequestOptions) => {
      const call: RecordedCall = {
        url: options.url, method: options.method, headers: options.headers, body: options.body,
      };
      calls.push(call);
      if (options.url.endsWith("/api/health")) {
        return {
          statusCode: 200,
          content: JSON.stringify({ ok: true, version: PACKAGE_VERSION, host: "PC", port: 58321 }),
          url: options.url,
        };
      }
      const result = responder
        ? responder(call)
        : { statusCode: 200, data: { ok: true, stdout: "done", stderr: "", exitCode: 0 } };
      return { statusCode: result.statusCode, content: JSON.stringify(result.data), url: options.url };
    },
    saveLargeOutput: async (name, content) => {
      saved.push({ name, content });
      return `/clean/${name}`;
    },
  };
  return { deps, calls, saved };
}

test("base URL normalization matches the Operit 1 setup screen", () => {
  assert.equal(normalizeBaseUrlInput("192.168.1.10"), "http://192.168.1.10:58321");
  assert.equal(normalizeBaseUrlInput("192.168.1.10:60000"), "http://192.168.1.10:60000");
  assert.equal(normalizeBaseUrlInput("http://pc.local"), "http://pc.local:58321");
  assert.equal(normalizeBaseUrlInput("https://pc.example.com/agent/"), "https://pc.example.com:58321/agent");
  assert.equal(normalizeBaseUrlInput("[::1]"), "http://[::1]:58321");
  assert.equal(normalizeBaseUrlInput("10.0.0.5", "http://10.0.0.9:59000"), "http://10.0.0.5:59000");
  assert.equal(normalizeBaseUrlInput("  "), "");
});

test("pasted wizard config parses JSON and KEY=value, partial merges", () => {
  const json = parsePastedAgentConfig(JSON.stringify({
    WINDOWS_AGENT_BASE_URL: "http://192.168.1.10:58321",
    WINDOWS_AGENT_TOKEN: "abc",
    WINDOWS_AGENT_DEFAULT_SHELL: "pwsh",
    WINDOWS_AGENT_TIMEOUT_MS: "45000",
  }));
  assert.equal(json.baseUrl, "http://192.168.1.10:58321");
  assert.equal(json.token, "abc");
  assert.equal(json.defaultShell, "pwsh");
  assert.equal(json.timeoutMs, 45000);
  const envText = parsePastedAgentConfig("WINDOWS_AGENT_BASE_URL=192.168.1.20\nWINDOWS_AGENT_TOKEN=xyz\n");
  assert.equal(envText.baseUrl, "http://192.168.1.20:58321");
  assert.equal(envText.token, "xyz");
  assert.throws(() => parsePastedAgentConfig(""), /Paste the config/);
  assert.throws(() => parsePastedAgentConfig("{nope"), /parse failed/);
  assert.throws(() => parsePastedAgentConfig("{}"), /no WINDOWS_AGENT/);
});

test("config normalization keeps large values and effective view hides the token", () => {
  const config = normalizeWindowsControlConfig({
    timeoutMs: 5, defaultCols: 9999, defaultRows: 0, defaultListDepth: 99,
    authMode: "nope", defaultShell: "fish", token: "secret-token", baseUrl: "192.168.1.10",
  });
  assert.equal(config.timeoutMs, 5);
  assert.equal(config.defaultCols, 9999);
  assert.equal(config.defaultRows, 1);
  assert.equal(config.defaultListDepth, 99);
  assert.equal(config.authMode, "both");
  assert.equal(config.defaultShell, "powershell");
  const effective = effectiveWindowsControlConfig(config, () => undefined);
  assert.equal(effective.tokenConfigured, true);
  assert.equal(effective.baseUrlEffective, "http://192.168.1.10:58321");
  assert.equal(JSON.stringify(effective).includes("secret-token"), false);
});

test("env fallbacks apply only while stored values are empty or default", async () => {
  const { deps, calls } = makeDeps(
    { baseUrl: "", token: "" },
    undefined,
    {
      WINDOWS_AGENT_BASE_URL: "http://10.0.0.7:58321",
      WINDOWS_AGENT_TOKEN: "env-token",
      WINDOWS_AGENT_DEFAULT_SHELL: "cmd",
      WINDOWS_AGENT_TIMEOUT_MS: "9000",
    },
  );
  const result = await windowsExec(deps, { command: "whoami" });
  assert.equal(result.success, true);
  assert.equal(calls[0]?.url, "http://10.0.0.7:58321/api/health");
  const exec = calls[1];
  assert.equal(exec?.body?.shell, "cmd");
  assert.equal(exec?.body?.timeoutMs, 9000);
  assert.equal(exec?.headers.Authorization, "Bearer env-token");
});

test("unconfigured and insecure-http settings fail with setup instructions", async () => {
  const missing = makeDeps({ baseUrl: "", token: "" });
  const r1 = await windowsExec(missing.deps, { command: "whoami" });
  assert.equal(r1.success, false);
  assert.match(String(r1.error), /Windows Quick Setup/);
  assert.equal(missing.calls.length, 0);
  const insecure = makeDeps({ allowInsecureHttp: false });
  const r2 = await windowsExec(insecure.deps, { command: "whoami" });
  assert.equal(r2.success, false);
  assert.match(String(r2.error), /Allow insecure HTTP/);
  const loopback = makeDeps({ allowInsecureHttp: false, baseUrl: "127.0.0.1" });
  const r3 = await windowsExec(loopback.deps, { command: "whoami" });
  assert.equal(r3.success, true);
});

test("auth modes send bearer, body, or both", async () => {
  for (const mode of ["both", "bearer", "body"] as const) {
    const { deps, calls } = makeDeps({ authMode: mode });
    await windowsExec(deps, { command: "whoami" });
    const exec = calls[1];
    assert.equal(exec?.headers.Authorization, mode === "body" ? undefined : "Bearer secret-token", mode);
    assert.equal(exec?.body?.token, mode === "bearer" ? undefined : "secret-token", mode);
  }
});

test("version mismatch blocks unless verifyVersion is off", async () => {
  const responder = () => ({ statusCode: 200, data: { ok: true, stdout: "x", exitCode: 0 } });
  const strict = makeDeps({}, responder);
  strict.deps.http = async (options) => options.url.endsWith("/api/health")
    ? { statusCode: 200, content: JSON.stringify({ ok: true, version: "0.2.2" }), url: options.url }
    : { statusCode: 200, content: JSON.stringify({ ok: true, stdout: "x", exitCode: 0 }), url: options.url };
  const blocked = await windowsExec(strict.deps, { command: "whoami" });
  assert.equal(blocked.success, false);
  assert.match(String(blocked.error), /Version mismatch: package=0.3.0, agent=0.2.2/);
  const relaxed = makeDeps({ verifyVersion: false, authMode: "body" }, responder);
  relaxed.deps.http = strict.deps.http;
  const allowed = await windowsExec(relaxed.deps, { command: "whoami" });
  assert.equal(allowed.success, true);
  assert.equal(allowed.agentVersion, "0.2.2");
});

test("401 explains the token is wrong", async () => {
  const { deps } = makeDeps({}, () => ({ statusCode: 401, data: { ok: false, error: "Unauthorized" } }));
  const result = await windowsExec(deps, { command: "whoami" });
  assert.equal(result.success, false);
  assert.match(String(result.error), /rejected the API token/);
});

test("connection test runs the configured preset inside the budget", async () => {
  const { deps, calls } = makeDeps({ connectionTestPreset: "hostname" }, () => ({
    statusCode: 200,
    data: { ok: true, shell: "cmd", stdout: "DESKTOP-1", stderr: "", exitCode: 0, durationMs: 12 },
  }));
  const result = await windowsTestConnection(deps, {});
  assert.equal(result.success, true);
  assert.equal(result.command, "preset:hostname");
  assert.equal(calls[1]?.body?.preset, "hostname");
  assert.ok(Number(calls[1]?.body?.timeoutMs) <= 5000);
  assert.ok(result.health);
  const noHealth = await windowsTestConnection(deps, { include_health: false, preset: "whoami" });
  assert.equal(noHealth.health, undefined);
});

test("exec preset and command are mutually exclusive, shell validated", async () => {
  const { deps, calls } = makeDeps();
  assert.equal((await windowsExec(deps, {})).success, false);
  assert.equal((await windowsExec(deps, { command: "x", preset: "whoami" })).success, false);
  assert.equal((await windowsExec(deps, { command: "x", shell: "fish" })).success, false);
  const preset = await windowsExec(deps, { preset: "list_processes" });
  assert.equal(preset.success, true);
  assert.equal(calls[calls.length - 1]?.body?.preset, "list_processes");
});

test("large output modes save, inline, and truncate", async () => {
  const big = "x".repeat(20000);
  const responder = () => ({ statusCode: 200, data: { ok: true, stdout: big, stderr: "", exitCode: 0 } });
  const save = makeDeps({}, responder);
  const savedResult = await windowsExec(save.deps, { command: "big" });
  assert.equal(savedResult.output, "(saved_to_file)");
  assert.match(String(savedResult.outputSavedTo), /windows_exec_output_/);
  assert.equal(save.saved[0]?.content.includes(big), true);
  const inline = makeDeps({ largeOutputMode: "inline" }, responder);
  assert.equal((await windowsExec(inline.deps, { command: "big" })).output, big);
  const truncate = makeDeps({ largeOutputMode: "truncate", maxInlineOutputChars: 100 }, responder);
  const truncated = await windowsExec(truncate.deps, { command: "big" });
  assert.equal(String(truncated.output).length, 100);
  assert.equal(truncated.outputTruncated, true);
});

test("presets, agent config, startup endpoints hit the right routes and strip token", async () => {
  const { deps, calls } = makeDeps({}, (call) => {
    if (call.url.endsWith("/api/presets")) {
      return { statusCode: 200, data: { items: [{ name: "whoami", shell: "cmd", description: "Show current user", allowed: true }] } };
    }
    if (call.url.endsWith("/api/config") && call.method === "GET") {
      return { statusCode: 200, data: { bindAddress: "192.168.1.10", port: 58321, maxCommandMs: 30000, allowedPresets: ["whoami"], apiToken: "leak-me-not", apiTokenConfigured: true, version: PACKAGE_VERSION } };
    }
    if (call.url.endsWith("/api/config")) {
      return { statusCode: 200, data: { ok: true, restartRequired: true, config: { bindAddress: "10.0.0.5", port: 58321, apiToken: "leak-me-not" } } };
    }
    if (call.url.endsWith("/api/startup/state")) {
      return { statusCode: 200, data: { ok: true, issue: { issueType: "bindAddressUnavailable" } } };
    }
    return { statusCode: 200, data: { ok: true, restartScheduled: true, bindAddress: "192.168.1.11" } };
  });
  const presets = await windowsListPresets(deps, {});
  assert.equal((presets.items as unknown[]).length, 1);
  const agentConfig = await windowsGetAgentConfig(deps, {});
  assert.equal(JSON.stringify(agentConfig).includes("leak-me-not"), false);
  const updated = await windowsUpdateAgentConfig(deps, {
    bind_address: "10.0.0.5", max_command_ms: 60000, allowed_presets: ["whoami", "hostname"],
  });
  assert.equal(updated.restartRequired, true);
  assert.equal(JSON.stringify(updated).includes("leak-me-not"), false);
  const updateCall = calls.find((c) => c.url.endsWith("/api/config") && c.method === "POST");
  assert.equal(updateCall?.body?.bindAddress, "10.0.0.5");
  assert.deepEqual(updateCall?.body?.allowedPresets, ["whoami", "hostname"]);
  assert.equal((await windowsUpdateAgentConfig(deps, {})).success, false);
  const startup = await windowsStartupState(deps, {});
  assert.equal((startup.issue as Record<string, unknown>).issueType, "bindAddressUnavailable");
  const applied = await windowsApplyRecommendedBind(deps, {});
  assert.equal(applied.bindAddress, "192.168.1.11");
});

test("process tools send every option with configured defaults", async () => {
  const responder = (call: RecordedCall) => ({
    statusCode: 200,
    data: {
      ok: true, sessionId: "s1", shell: "powershell", status: "running", pid: 42,
      stdout: "screen text", stderr: "", viewMode: call.body?.view_mode ?? "screen",
      cols: call.body?.cols, rows: call.body?.rows, items: [{ sessionId: "s1" }],
      acceptedChars: 3, wasRunning: true, signalSent: true, removed: false, hasMore: false,
    },
  });
  const { deps, calls } = makeDeps({ defaultMaxRuntimeMs: 60000 }, responder);
  const started = await windowsProcessStart(deps, { command: "codex" });
  assert.equal(started.sessionId, "s1");
  let call = calls[calls.length - 1];
  assert.equal(call?.body?.cols, 120);
  assert.equal(call?.body?.rows, 30);
  assert.equal(call?.body?.max_runtime_ms, 60000);
  await windowsProcessStart(deps, { cols: 200, rows: 50, max_runtime_ms: 1000 });
  call = calls[calls.length - 1];
  assert.equal(call?.body?.cols, 200);
  assert.equal(call?.body?.max_runtime_ms, 1000);
  const read = await windowsProcessRead(deps, { session_id: "s1", view_mode: "stream", stdout_offset: 10 });
  assert.equal(read.viewMode, "stream");
  call = calls[calls.length - 1];
  assert.equal(call?.body?.max_chars, 16384);
  assert.equal(call?.body?.stdout_offset, 10);
  assert.equal((await windowsProcessRead(deps, { session_id: "s1", view_mode: "bogus" })).success, false);
  await windowsProcessWrite(deps, { session_id: "s1", control: "ctrl", input: "c", repeat: 2 });
  call = calls[calls.length - 1];
  assert.equal(call?.body?.control, "ctrl");
  assert.equal(call?.body?.repeat, 2);
  assert.equal((await windowsProcessWrite(deps, { session_id: "s1" })).success, false);
  const resized = await windowsProcessResize(deps, { session_id: "s1", cols: 100, rows: 40 });
  assert.equal(resized.cols, 100);
  await windowsProcessTerminate(deps, { session_id: "s1" });
  assert.equal(calls[calls.length - 1]?.body?.remove, false);
  await windowsProcessList(deps, {});
  assert.equal(calls[calls.length - 1]?.body?.include_exited, true);
});

test("file tools route full, segment, lines, list, base64 with defaults", async () => {
  const responder = (call: RecordedCall) => ({
    statusCode: 200,
    data: {
      ok: true, path: call.body?.path, encoding: call.body?.encoding ?? "utf8",
      content: "hello", base64: "aGVsbG8=", sizeBytes: 5, replacements: 1,
      expectedReplacements: 1, depth: call.body?.depth, items: [{ name: "a.txt" }],
      offset: call.body?.offset ?? 0, length: 5, totalBytes: 5, eof: true,
    },
  });
  const { deps, calls } = makeDeps({}, responder);
  await windowsRead(deps, { path: "C:/x.txt" });
  assert.ok(calls[calls.length - 1]?.url.endsWith("/api/file/read"));
  await windowsRead(deps, { path: "C:/x.txt", offset: 100 });
  let call = calls[calls.length - 1];
  assert.ok(call?.url.endsWith("/api/file/read_segment"));
  assert.equal(call?.body?.length, 65536);
  await windowsRead(deps, { path: "C:/x.txt", line_start: 2, line_end: 4 });
  assert.ok(calls[calls.length - 1]?.url.endsWith("/api/file/read_lines"));
  assert.equal((await windowsRead(deps, { path: "x", offset: 1, line_start: 1 })).success, false);
  assert.equal((await windowsRead(deps, { path: "x", encoding: "utf32" })).success, false);
  await windowsWrite(deps, { path: "C:/x.txt", content: "hi", encoding: "utf-16le" });
  assert.equal(calls[calls.length - 1]?.body?.encoding, "utf16le");
  await windowsEdit(deps, { path: "C:/x.txt", old_text: "a", new_text: "b" });
  assert.equal(calls[calls.length - 1]?.body?.expected_replacements, 1);
  const list = await windowsFileList(deps, { path: "C:/dir" });
  assert.equal(list.depth, 1);
  await windowsFileReadBase64(deps, { path: "C:/x.bin", offset: 5 });
  call = calls[calls.length - 1];
  assert.ok(call?.url.endsWith("/api/file/read_base64"));
  assert.equal(call?.body?.length, undefined);
  await windowsFileWriteBase64(deps, { path: "C:/x.bin", base64: "aGk=" });
  assert.ok(calls[calls.length - 1]?.url.endsWith("/api/file/write_base64"));
});

test("manifest, metadata, and shipped PC agent agree on version and tools", () => {
  const manifest = JSON.parse(readFileSync(join(pkgRoot, "manifest.json"), "utf8")) as Record<string, unknown>;
  assert.equal(manifest.toolpkg_id, "com.operit.windows_bundle");
  assert.equal(manifest.version, PACKAGE_VERSION);
  const resources = manifest.resources as Array<Record<string, string>>;
  assert.equal(resources[0]?.key, "pc_agent_zip");
  assert.equal(resources[0]?.mime, "inode/directory");
  const agentPkg = JSON.parse(readFileSync(
    join(pkgRoot, "resources/pc_agent/operit-pc-agent/package.json"), "utf8",
  )) as Record<string, string>;
  assert.equal(agentPkg.version, PACKAGE_VERSION);
  for (const rel of [
    "resources/pc_agent/operit-pc-agent/operit_pc_agent.bat",
    "resources/pc_agent/operit-pc-agent/operit_pc_agent_stop.bat",
    "resources/pc_agent/operit-pc-agent/scripts/launch_agent.ps1",
    "resources/pc_agent/operit-pc-agent/scripts/stop_agent.ps1",
    "resources/pc_agent/operit-pc-agent/src/server.js",
    "resources/pc_agent/operit-pc-agent/public/index.html",
  ]) {
    assert.equal(existsSync(join(pkgRoot, rel)), true, rel);
  }
  const source = readFileSync(join(pkgRoot, "src/packages/windows_control.ts"), "utf8");
  const metadata = JSON.parse(source.slice(source.indexOf("{"), source.indexOf("*/"))) as {
    name: string; tools: Array<{ name: string }>;
  };
  assert.equal(metadata.name, "windows_control");
  const names = metadata.tools.map((tool) => tool.name);
  for (const expected of [
    "usage_advice", "windows_configure", "windows_get_config", "windows_test_connection",
    "windows_exec", "windows_process_start", "windows_process_read", "windows_process_write",
    "windows_process_terminate", "windows_process_list", "read", "edit", "write",
    "windows_list_presets", "windows_get_agent_config", "windows_update_agent_config",
    "windows_startup_state", "windows_apply_recommended_bind", "windows_process_resize",
    "windows_file_list", "windows_file_read_base64", "windows_file_write_base64",
    "windows_export_pc_agent",
  ]) {
    assert.ok(names.includes(expected), expected);
    if (expected !== "usage_advice") {
      assert.ok(source.includes(`exports.${expected} =`), `export ${expected}`);
    }
  }
});

test("shipped text is English only with no em dashes", () => {
  const files = [
    "manifest.json", "src/config.ts", "src/agent.ts", "src/main.ts", "src/settings.ui.ts",
    "src/packages/windows_control.ts",
    "resources/pc_agent/operit-pc-agent/public/scripts/i18n/strings.js",
    "resources/pc_agent/operit-pc-agent/public/scripts/main.js",
    "resources/pc_agent/operit-pc-agent/src/handlers/api-handler.js",
    "resources/pc_agent/operit-pc-agent/README.md",
  ];
  for (const rel of files) {
    const text = readFileSync(join(pkgRoot, rel), "utf8");
    assert.equal(/[\u4e00-\u9fff]/.test(text), false, `${rel} has Han text`);
    assert.equal(text.includes("\u2014"), false, `${rel} has an em dash`);
  }
});
