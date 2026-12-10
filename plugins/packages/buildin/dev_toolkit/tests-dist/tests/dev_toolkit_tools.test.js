"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const completed = [];
const configDir = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), "dev_toolkit_tools_test_"));
function nodeFiles() {
    return {
        async exists(targetPath) {
            return { exists: node_fs_1.default.existsSync(targetPath), isDirectory: node_fs_1.default.existsSync(targetPath) && node_fs_1.default.statSync(targetPath).isDirectory() };
        },
        async read(targetPath) {
            return { content: node_fs_1.default.readFileSync(targetPath, "utf8") };
        },
        async mkdir(targetPath) {
            node_fs_1.default.mkdirSync(targetPath, { recursive: true });
            return { success: true };
        },
        async write(targetPath, content) {
            node_fs_1.default.mkdirSync(node_path_1.default.dirname(targetPath), { recursive: true });
            node_fs_1.default.writeFileSync(targetPath, content, "utf8");
            return { success: true };
        },
    };
}
function installGlobals() {
    const g = globalThis;
    g.Tools = { Files: nodeFiles() };
    g.ToolPkg = {
        getConfigDir: () => configDir,
        registerUiRoute: (def) => { installGlobals.routes.push(def); },
        registerNavigationEntry: (def) => { installGlobals.entries.push(def); },
        ipc: { on: () => undefined },
    };
    g.complete = (result) => { completed.push(result); };
    installGlobals.routes = [];
    installGlobals.entries = [];
}
// Globals first: dist/main.js calls ToolPkg.ipc.on at load time.
// The tool wrappers run against the compiled dist output, like worldbook's
// tests do, with the ToolPkg runtime globals faked.
installGlobals();
const tools = require("../../dist/packages/dev_toolkit_tools.js");
const main = require("../../dist/main.js");
async function call(name, params) {
    completed.length = 0;
    await tools[name](params);
    strict_1.default.equal(completed.length, 1, `${name} must complete exactly once`);
    return completed[0];
}
(0, node_test_1.test)("registerToolPkg registers the settings route and a toolbox entry", () => {
    installGlobals();
    strict_1.default.equal(main.registerToolPkg(), true);
    const routes = installGlobals.routes;
    const entries = installGlobals.entries;
    strict_1.default.equal(routes.length, 1);
    strict_1.default.equal(routes[0].route, "toolpkg:com.operit.dev_toolkit:ui:settings");
    strict_1.default.equal(entries.length, 1);
    strict_1.default.equal(entries[0].surface, "toolbox");
});
(0, node_test_1.test)("every dev toolkit tool computes through its wrapper", async () => {
    installGlobals();
    const formatted = await call("json_format", { text: '{"b":1,"a":2}', sort_keys: true });
    strict_1.default.equal(formatted.success, true);
    strict_1.default.equal(formatted.results, '{\n  "a": 2,\n  "b": 1\n}');
    const valid = await call("json_validate", { text: '{"a":}' });
    strict_1.default.equal(valid.success, true);
    strict_1.default.equal(valid.valid, false);
    const encoded = await call("base64_encode", { text: "hello" });
    strict_1.default.equal(encoded.results, "aGVsbG8=");
    const decoded = await call("base64_decode", { text: "aGVsbG8=" });
    strict_1.default.equal(decoded.results, "hello");
    const uuid = await call("uuid_generate", { version: "v4", count: 2 });
    strict_1.default.equal(uuid.uuids.length, 2);
    strict_1.default.match(uuid.uuids[0], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const urlEncoded = await call("url_encode", { text: "a b&c" });
    strict_1.default.equal(urlEncoded.results, "a%20b%26c");
    const urlDecoded = await call("url_decode", { text: "https://example.com/a?x=1#frag" });
    strict_1.default.equal(urlDecoded.results, "https://example.com/a?x=1#frag");
    strict_1.default.equal(urlDecoded.parsed.host, "example.com");
    const hashed = await call("hash_text", { text: "hello", algorithm: "both" });
    strict_1.default.equal(hashed.sha256, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    strict_1.default.equal(hashed.md5, "5d41402abc4b2a76b9719d911017c592");
    const regex = await call("regex_test", { pattern: "\\d+", text: "a1 b22" });
    strict_1.default.equal(regex.count, 2);
    const cron = await call("cron_explain", { expression: "0 9 * * MON-FRI" });
    strict_1.default.match(String(cron.results), /Runs at minute 0, hour 9/);
    const ts = await call("timestamp_convert", { input: "1796913600", unit: "s" });
    strict_1.default.equal(ts.iso, "2026-12-10T14:40:00.000Z");
    const header = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ sub: "x" })).toString("base64url");
    const jwt = await call("jwt_decode", { token: `${header}.${payload}.` });
    strict_1.default.equal(jwt.payload.sub, "x");
    strict_1.default.equal(jwt.signatureVerified, false);
    const color = await call("color_convert", { color: "#ff0000" });
    strict_1.default.equal(color.hex, "#ff0000");
    strict_1.default.deepEqual(color.rgb, { r: 255, g: 0, b: 0 });
    // Errors are reported, not thrown out of the wrapper.
    const bad = await call("base64_decode", { text: "!!!" });
    strict_1.default.equal(bad.success, false);
    strict_1.default.match(String(bad.message), /Invalid Base64/);
    const badJson = await call("json_format", { text: "{nope" });
    strict_1.default.equal(badJson.success, false);
});
(0, node_test_1.test)("dev toolkit settings tools round-trip through the config file", async () => {
    installGlobals();
    const before = await call("get_dev_toolkit_settings");
    strict_1.default.equal(before.defaultHashAlgorithm, "sha256");
    const updated = await call("update_dev_toolkit_settings", { default_hash_algorithm: "md5", json_indent: 4 });
    strict_1.default.equal(updated.defaultHashAlgorithm, "md5");
    strict_1.default.equal(updated.jsonIndent, 4);
    strict_1.default.equal(updated.defaultUuidVersion, "v4");
    const after = await call("get_dev_toolkit_settings");
    strict_1.default.equal(after.defaultHashAlgorithm, "md5");
    strict_1.default.equal(after.jsonIndent, 4);
    const hashed = await call("hash_text", { text: "hello" });
    strict_1.default.equal(hashed.algorithm, "md5");
    strict_1.default.equal(hashed.results, "5d41402abc4b2a76b9719d911017c592");
    const stored = JSON.parse(node_fs_1.default.readFileSync(node_path_1.default.join(configDir, "dev_toolkit.json"), "utf8"));
    strict_1.default.equal(stored.defaultHashAlgorithm, "md5");
});
