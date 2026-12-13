"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const config_1 = require("../src/config");
const agent_1 = require("../src/agent");
const pkgRoot = (0, node_path_1.join)(__dirname, "..", "..");
function makeDeps(overrides = {}, responder, env = {}) {
    const calls = [];
    const saved = [];
    const config = (0, config_1.normalizeWindowsControlConfig)({
        ...(0, config_1.defaultWindowsControlConfig)(),
        baseUrl: "192.168.1.10",
        token: "secret-token",
        ...overrides,
    });
    const deps = {
        config,
        getEnv: (name) => env[name],
        http: async (options) => {
            const call = {
                url: options.url, method: options.method, headers: options.headers, body: options.body,
            };
            calls.push(call);
            if (options.url.endsWith("/api/health")) {
                return {
                    statusCode: 200,
                    content: JSON.stringify({ ok: true, version: config_1.PACKAGE_VERSION, host: "PC", port: 58321 }),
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
(0, node_test_1.test)("base URL normalization matches the Operit 1 setup screen", () => {
    strict_1.default.equal((0, config_1.normalizeBaseUrlInput)("192.168.1.10"), "http://192.168.1.10:58321");
    strict_1.default.equal((0, config_1.normalizeBaseUrlInput)("192.168.1.10:60000"), "http://192.168.1.10:60000");
    strict_1.default.equal((0, config_1.normalizeBaseUrlInput)("http://pc.local"), "http://pc.local:58321");
    strict_1.default.equal((0, config_1.normalizeBaseUrlInput)("https://pc.example.com/agent/"), "https://pc.example.com:58321/agent");
    strict_1.default.equal((0, config_1.normalizeBaseUrlInput)("[::1]"), "http://[::1]:58321");
    strict_1.default.equal((0, config_1.normalizeBaseUrlInput)("10.0.0.5", "http://10.0.0.9:59000"), "http://10.0.0.5:59000");
    strict_1.default.equal((0, config_1.normalizeBaseUrlInput)("  "), "");
});
(0, node_test_1.test)("pasted wizard config parses JSON and KEY=value, partial merges", () => {
    const json = (0, config_1.parsePastedAgentConfig)(JSON.stringify({
        WINDOWS_AGENT_BASE_URL: "http://192.168.1.10:58321",
        WINDOWS_AGENT_TOKEN: "abc",
        WINDOWS_AGENT_DEFAULT_SHELL: "pwsh",
        WINDOWS_AGENT_TIMEOUT_MS: "45000",
    }));
    strict_1.default.equal(json.baseUrl, "http://192.168.1.10:58321");
    strict_1.default.equal(json.token, "abc");
    strict_1.default.equal(json.defaultShell, "pwsh");
    strict_1.default.equal(json.timeoutMs, 45000);
    const envText = (0, config_1.parsePastedAgentConfig)("WINDOWS_AGENT_BASE_URL=192.168.1.20\nWINDOWS_AGENT_TOKEN=xyz\n");
    strict_1.default.equal(envText.baseUrl, "http://192.168.1.20:58321");
    strict_1.default.equal(envText.token, "xyz");
    strict_1.default.throws(() => (0, config_1.parsePastedAgentConfig)(""), /Paste the config/);
    strict_1.default.throws(() => (0, config_1.parsePastedAgentConfig)("{nope"), /parse failed/);
    strict_1.default.throws(() => (0, config_1.parsePastedAgentConfig)("{}"), /no WINDOWS_AGENT/);
});
(0, node_test_1.test)("config normalization clamps every option and effective view hides the token", () => {
    const config = (0, config_1.normalizeWindowsControlConfig)({
        timeoutMs: 5, defaultCols: 9999, defaultRows: 0, defaultListDepth: 99,
        authMode: "nope", defaultShell: "fish", token: "secret-token", baseUrl: "192.168.1.10",
    });
    strict_1.default.equal(config.timeoutMs, 1000);
    strict_1.default.equal(config.defaultCols, 400);
    strict_1.default.equal(config.defaultRows, 1);
    strict_1.default.equal(config.defaultListDepth, 5);
    strict_1.default.equal(config.authMode, "both");
    strict_1.default.equal(config.defaultShell, "powershell");
    const effective = (0, config_1.effectiveWindowsControlConfig)(config, () => undefined);
    strict_1.default.equal(effective.tokenConfigured, true);
    strict_1.default.equal(effective.baseUrlEffective, "http://192.168.1.10:58321");
    strict_1.default.equal(JSON.stringify(effective).includes("secret-token"), false);
});
(0, node_test_1.test)("env fallbacks apply only while stored values are empty or default", async () => {
    const { deps, calls } = makeDeps({ baseUrl: "", token: "" }, undefined, {
        WINDOWS_AGENT_BASE_URL: "http://10.0.0.7:58321",
        WINDOWS_AGENT_TOKEN: "env-token",
        WINDOWS_AGENT_DEFAULT_SHELL: "cmd",
        WINDOWS_AGENT_TIMEOUT_MS: "9000",
    });
    const result = await (0, agent_1.windowsExec)(deps, { command: "whoami" });
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(calls[0]?.url, "http://10.0.0.7:58321/api/health");
    const exec = calls[1];
    strict_1.default.equal(exec?.body?.shell, "cmd");
    strict_1.default.equal(exec?.body?.timeoutMs, 9000);
    strict_1.default.equal(exec?.headers.Authorization, "Bearer env-token");
});
(0, node_test_1.test)("unconfigured and insecure-http settings fail with setup instructions", async () => {
    const missing = makeDeps({ baseUrl: "", token: "" });
    const r1 = await (0, agent_1.windowsExec)(missing.deps, { command: "whoami" });
    strict_1.default.equal(r1.success, false);
    strict_1.default.match(String(r1.error), /Windows Quick Setup/);
    strict_1.default.equal(missing.calls.length, 0);
    const insecure = makeDeps({ allowInsecureHttp: false });
    const r2 = await (0, agent_1.windowsExec)(insecure.deps, { command: "whoami" });
    strict_1.default.equal(r2.success, false);
    strict_1.default.match(String(r2.error), /Allow insecure HTTP/);
    const loopback = makeDeps({ allowInsecureHttp: false, baseUrl: "127.0.0.1" });
    const r3 = await (0, agent_1.windowsExec)(loopback.deps, { command: "whoami" });
    strict_1.default.equal(r3.success, true);
});
(0, node_test_1.test)("auth modes send bearer, body, or both", async () => {
    for (const mode of ["both", "bearer", "body"]) {
        const { deps, calls } = makeDeps({ authMode: mode });
        await (0, agent_1.windowsExec)(deps, { command: "whoami" });
        const exec = calls[1];
        strict_1.default.equal(exec?.headers.Authorization, mode === "body" ? undefined : "Bearer secret-token", mode);
        strict_1.default.equal(exec?.body?.token, mode === "bearer" ? undefined : "secret-token", mode);
    }
});
(0, node_test_1.test)("version mismatch blocks unless verifyVersion is off", async () => {
    const responder = () => ({ statusCode: 200, data: { ok: true, stdout: "x", exitCode: 0 } });
    const strict = makeDeps({}, responder);
    strict.deps.http = async (options) => options.url.endsWith("/api/health")
        ? { statusCode: 200, content: JSON.stringify({ ok: true, version: "0.2.2" }), url: options.url }
        : { statusCode: 200, content: JSON.stringify({ ok: true, stdout: "x", exitCode: 0 }), url: options.url };
    const blocked = await (0, agent_1.windowsExec)(strict.deps, { command: "whoami" });
    strict_1.default.equal(blocked.success, false);
    strict_1.default.match(String(blocked.error), /Version mismatch: package=0.3.0, agent=0.2.2/);
    const relaxed = makeDeps({ verifyVersion: false, authMode: "body" }, responder);
    relaxed.deps.http = strict.deps.http;
    const allowed = await (0, agent_1.windowsExec)(relaxed.deps, { command: "whoami" });
    strict_1.default.equal(allowed.success, true);
    strict_1.default.equal(allowed.agentVersion, "0.2.2");
});
(0, node_test_1.test)("401 explains the token is wrong", async () => {
    const { deps } = makeDeps({}, () => ({ statusCode: 401, data: { ok: false, error: "Unauthorized" } }));
    const result = await (0, agent_1.windowsExec)(deps, { command: "whoami" });
    strict_1.default.equal(result.success, false);
    strict_1.default.match(String(result.error), /rejected the API token/);
});
(0, node_test_1.test)("connection test runs the configured preset inside the budget", async () => {
    const { deps, calls } = makeDeps({ connectionTestPreset: "hostname" }, () => ({
        statusCode: 200,
        data: { ok: true, shell: "cmd", stdout: "DESKTOP-1", stderr: "", exitCode: 0, durationMs: 12 },
    }));
    const result = await (0, agent_1.windowsTestConnection)(deps, {});
    strict_1.default.equal(result.success, true);
    strict_1.default.equal(result.command, "preset:hostname");
    strict_1.default.equal(calls[1]?.body?.preset, "hostname");
    strict_1.default.ok(Number(calls[1]?.body?.timeoutMs) <= 5000);
    strict_1.default.ok(result.health);
    const noHealth = await (0, agent_1.windowsTestConnection)(deps, { include_health: false, preset: "whoami" });
    strict_1.default.equal(noHealth.health, undefined);
});
(0, node_test_1.test)("exec preset and command are mutually exclusive, shell validated", async () => {
    const { deps, calls } = makeDeps();
    strict_1.default.equal((await (0, agent_1.windowsExec)(deps, {})).success, false);
    strict_1.default.equal((await (0, agent_1.windowsExec)(deps, { command: "x", preset: "whoami" })).success, false);
    strict_1.default.equal((await (0, agent_1.windowsExec)(deps, { command: "x", shell: "fish" })).success, false);
    const preset = await (0, agent_1.windowsExec)(deps, { preset: "list_processes" });
    strict_1.default.equal(preset.success, true);
    strict_1.default.equal(calls[calls.length - 1]?.body?.preset, "list_processes");
});
(0, node_test_1.test)("large output modes save, inline, and truncate", async () => {
    const big = "x".repeat(20000);
    const responder = () => ({ statusCode: 200, data: { ok: true, stdout: big, stderr: "", exitCode: 0 } });
    const save = makeDeps({}, responder);
    const savedResult = await (0, agent_1.windowsExec)(save.deps, { command: "big" });
    strict_1.default.equal(savedResult.output, "(saved_to_file)");
    strict_1.default.match(String(savedResult.outputSavedTo), /windows_exec_output_/);
    strict_1.default.equal(save.saved[0]?.content.includes(big), true);
    const inline = makeDeps({ largeOutputMode: "inline" }, responder);
    strict_1.default.equal((await (0, agent_1.windowsExec)(inline.deps, { command: "big" })).output, big);
    const truncate = makeDeps({ largeOutputMode: "truncate", maxInlineOutputChars: 100 }, responder);
    const truncated = await (0, agent_1.windowsExec)(truncate.deps, { command: "big" });
    strict_1.default.equal(String(truncated.output).length, 100);
    strict_1.default.equal(truncated.outputTruncated, true);
});
(0, node_test_1.test)("presets, agent config, startup endpoints hit the right routes and strip token", async () => {
    const { deps, calls } = makeDeps({}, (call) => {
        if (call.url.endsWith("/api/presets")) {
            return { statusCode: 200, data: { items: [{ name: "whoami", shell: "cmd", description: "Show current user", allowed: true }] } };
        }
        if (call.url.endsWith("/api/config") && call.method === "GET") {
            return { statusCode: 200, data: { bindAddress: "192.168.1.10", port: 58321, maxCommandMs: 30000, allowedPresets: ["whoami"], apiToken: "leak-me-not", apiTokenConfigured: true, version: config_1.PACKAGE_VERSION } };
        }
        if (call.url.endsWith("/api/config")) {
            return { statusCode: 200, data: { ok: true, restartRequired: true, config: { bindAddress: "10.0.0.5", port: 58321, apiToken: "leak-me-not" } } };
        }
        if (call.url.endsWith("/api/startup/state")) {
            return { statusCode: 200, data: { ok: true, issue: { issueType: "bindAddressUnavailable" } } };
        }
        return { statusCode: 200, data: { ok: true, restartScheduled: true, bindAddress: "192.168.1.11" } };
    });
    const presets = await (0, agent_1.windowsListPresets)(deps, {});
    strict_1.default.equal(presets.items.length, 1);
    const agentConfig = await (0, agent_1.windowsGetAgentConfig)(deps, {});
    strict_1.default.equal(JSON.stringify(agentConfig).includes("leak-me-not"), false);
    const updated = await (0, agent_1.windowsUpdateAgentConfig)(deps, {
        bind_address: "10.0.0.5", max_command_ms: 60000, allowed_presets: ["whoami", "hostname"],
    });
    strict_1.default.equal(updated.restartRequired, true);
    strict_1.default.equal(JSON.stringify(updated).includes("leak-me-not"), false);
    const updateCall = calls.find((c) => c.url.endsWith("/api/config") && c.method === "POST");
    strict_1.default.equal(updateCall?.body?.bindAddress, "10.0.0.5");
    strict_1.default.deepEqual(updateCall?.body?.allowedPresets, ["whoami", "hostname"]);
    strict_1.default.equal((await (0, agent_1.windowsUpdateAgentConfig)(deps, {})).success, false);
    const startup = await (0, agent_1.windowsStartupState)(deps, {});
    strict_1.default.equal(startup.issue.issueType, "bindAddressUnavailable");
    const applied = await (0, agent_1.windowsApplyRecommendedBind)(deps, {});
    strict_1.default.equal(applied.bindAddress, "192.168.1.11");
});
(0, node_test_1.test)("process tools send every option with configured defaults", async () => {
    const responder = (call) => ({
        statusCode: 200,
        data: {
            ok: true, sessionId: "s1", shell: "powershell", status: "running", pid: 42,
            stdout: "screen text", stderr: "", viewMode: call.body?.view_mode ?? "screen",
            cols: call.body?.cols, rows: call.body?.rows, items: [{ sessionId: "s1" }],
            acceptedChars: 3, wasRunning: true, signalSent: true, removed: false, hasMore: false,
        },
    });
    const { deps, calls } = makeDeps({ defaultMaxRuntimeMs: 60000 }, responder);
    const started = await (0, agent_1.windowsProcessStart)(deps, { command: "codex" });
    strict_1.default.equal(started.sessionId, "s1");
    let call = calls[calls.length - 1];
    strict_1.default.equal(call?.body?.cols, 120);
    strict_1.default.equal(call?.body?.rows, 30);
    strict_1.default.equal(call?.body?.max_runtime_ms, 60000);
    await (0, agent_1.windowsProcessStart)(deps, { cols: 200, rows: 50, max_runtime_ms: 1000 });
    call = calls[calls.length - 1];
    strict_1.default.equal(call?.body?.cols, 200);
    strict_1.default.equal(call?.body?.max_runtime_ms, 1000);
    const read = await (0, agent_1.windowsProcessRead)(deps, { session_id: "s1", view_mode: "stream", stdout_offset: 10 });
    strict_1.default.equal(read.viewMode, "stream");
    call = calls[calls.length - 1];
    strict_1.default.equal(call?.body?.max_chars, 16384);
    strict_1.default.equal(call?.body?.stdout_offset, 10);
    strict_1.default.equal((await (0, agent_1.windowsProcessRead)(deps, { session_id: "s1", view_mode: "bogus" })).success, false);
    await (0, agent_1.windowsProcessWrite)(deps, { session_id: "s1", control: "ctrl", input: "c", repeat: 2 });
    call = calls[calls.length - 1];
    strict_1.default.equal(call?.body?.control, "ctrl");
    strict_1.default.equal(call?.body?.repeat, 2);
    strict_1.default.equal((await (0, agent_1.windowsProcessWrite)(deps, { session_id: "s1" })).success, false);
    const resized = await (0, agent_1.windowsProcessResize)(deps, { session_id: "s1", cols: 100, rows: 40 });
    strict_1.default.equal(resized.cols, 100);
    await (0, agent_1.windowsProcessTerminate)(deps, { session_id: "s1" });
    strict_1.default.equal(calls[calls.length - 1]?.body?.remove, false);
    await (0, agent_1.windowsProcessList)(deps, {});
    strict_1.default.equal(calls[calls.length - 1]?.body?.include_exited, true);
});
(0, node_test_1.test)("file tools route full, segment, lines, list, base64 with defaults", async () => {
    const responder = (call) => ({
        statusCode: 200,
        data: {
            ok: true, path: call.body?.path, encoding: call.body?.encoding ?? "utf8",
            content: "hello", base64: "aGVsbG8=", sizeBytes: 5, replacements: 1,
            expectedReplacements: 1, depth: call.body?.depth, items: [{ name: "a.txt" }],
            offset: call.body?.offset ?? 0, length: 5, totalBytes: 5, eof: true,
        },
    });
    const { deps, calls } = makeDeps({}, responder);
    await (0, agent_1.windowsRead)(deps, { path: "C:/x.txt" });
    strict_1.default.ok(calls[calls.length - 1]?.url.endsWith("/api/file/read"));
    await (0, agent_1.windowsRead)(deps, { path: "C:/x.txt", offset: 100 });
    let call = calls[calls.length - 1];
    strict_1.default.ok(call?.url.endsWith("/api/file/read_segment"));
    strict_1.default.equal(call?.body?.length, 65536);
    await (0, agent_1.windowsRead)(deps, { path: "C:/x.txt", line_start: 2, line_end: 4 });
    strict_1.default.ok(calls[calls.length - 1]?.url.endsWith("/api/file/read_lines"));
    strict_1.default.equal((await (0, agent_1.windowsRead)(deps, { path: "x", offset: 1, line_start: 1 })).success, false);
    strict_1.default.equal((await (0, agent_1.windowsRead)(deps, { path: "x", encoding: "utf32" })).success, false);
    await (0, agent_1.windowsWrite)(deps, { path: "C:/x.txt", content: "hi", encoding: "utf-16le" });
    strict_1.default.equal(calls[calls.length - 1]?.body?.encoding, "utf16le");
    await (0, agent_1.windowsEdit)(deps, { path: "C:/x.txt", old_text: "a", new_text: "b" });
    strict_1.default.equal(calls[calls.length - 1]?.body?.expected_replacements, 1);
    const list = await (0, agent_1.windowsFileList)(deps, { path: "C:/dir" });
    strict_1.default.equal(list.depth, 1);
    await (0, agent_1.windowsFileReadBase64)(deps, { path: "C:/x.bin", offset: 5 });
    call = calls[calls.length - 1];
    strict_1.default.ok(call?.url.endsWith("/api/file/read_base64"));
    strict_1.default.equal(call?.body?.length, undefined);
    await (0, agent_1.windowsFileWriteBase64)(deps, { path: "C:/x.bin", base64: "aGk=" });
    strict_1.default.ok(calls[calls.length - 1]?.url.endsWith("/api/file/write_base64"));
});
(0, node_test_1.test)("manifest, metadata, and shipped PC agent agree on version and tools", () => {
    const manifest = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(pkgRoot, "manifest.json"), "utf8"));
    strict_1.default.equal(manifest.toolpkg_id, "com.operit.windows_bundle");
    strict_1.default.equal(manifest.version, config_1.PACKAGE_VERSION);
    const resources = manifest.resources;
    strict_1.default.equal(resources[0]?.key, "pc_agent_zip");
    strict_1.default.equal(resources[0]?.mime, "inode/directory");
    const agentPkg = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(pkgRoot, "resources/pc_agent/operit-pc-agent/package.json"), "utf8"));
    strict_1.default.equal(agentPkg.version, config_1.PACKAGE_VERSION);
    for (const rel of [
        "resources/pc_agent/operit-pc-agent/operit_pc_agent.bat",
        "resources/pc_agent/operit-pc-agent/operit_pc_agent_stop.bat",
        "resources/pc_agent/operit-pc-agent/scripts/launch_agent.ps1",
        "resources/pc_agent/operit-pc-agent/scripts/stop_agent.ps1",
        "resources/pc_agent/operit-pc-agent/src/server.js",
        "resources/pc_agent/operit-pc-agent/public/index.html",
    ]) {
        strict_1.default.equal((0, node_fs_1.existsSync)((0, node_path_1.join)(pkgRoot, rel)), true, rel);
    }
    const source = (0, node_fs_1.readFileSync)((0, node_path_1.join)(pkgRoot, "src/packages/windows_control.ts"), "utf8");
    const metadata = JSON.parse(source.slice(source.indexOf("{"), source.indexOf("*/")));
    strict_1.default.equal(metadata.name, "windows_control");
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
        strict_1.default.ok(names.includes(expected), expected);
        if (expected !== "usage_advice") {
            strict_1.default.ok(source.includes(`exports.${expected} =`), `export ${expected}`);
        }
    }
});
(0, node_test_1.test)("shipped text is English only with no em dashes", () => {
    const files = [
        "manifest.json", "src/config.ts", "src/agent.ts", "src/main.ts", "src/settings.ui.ts",
        "src/packages/windows_control.ts",
        "resources/pc_agent/operit-pc-agent/public/scripts/i18n/strings.js",
        "resources/pc_agent/operit-pc-agent/public/scripts/main.js",
        "resources/pc_agent/operit-pc-agent/src/handlers/api-handler.js",
        "resources/pc_agent/operit-pc-agent/README.md",
    ];
    for (const rel of files) {
        const text = (0, node_fs_1.readFileSync)((0, node_path_1.join)(pkgRoot, rel), "utf8");
        strict_1.default.equal(/[\u4e00-\u9fff]/.test(text), false, `${rel} has Han text`);
        strict_1.default.equal(text.includes("\u2014"), false, `${rel} has an em dash`);
    }
});
