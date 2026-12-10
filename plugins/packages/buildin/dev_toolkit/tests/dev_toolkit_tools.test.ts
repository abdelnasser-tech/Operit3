import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const completed: Record<string, unknown>[] = [];
const configDir = fs.mkdtempSync(path.join(os.tmpdir(), "dev_toolkit_tools_test_"));

function nodeFiles() {
  return {
    async exists(targetPath: string) {
      return { exists: fs.existsSync(targetPath), isDirectory: fs.existsSync(targetPath) && fs.statSync(targetPath).isDirectory() };
    },
    async read(targetPath: string) {
      return { content: fs.readFileSync(targetPath, "utf8") };
    },
    async mkdir(targetPath: string) {
      fs.mkdirSync(targetPath, { recursive: true });
      return { success: true };
    },
    async write(targetPath: string, content: string) {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, content, "utf8");
      return { success: true };
    },
  };
}

function installGlobals(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  g.Tools = { Files: nodeFiles() };
  g.ToolPkg = {
    getConfigDir: () => configDir,
    registerUiRoute: (def: unknown) => { (installGlobals as unknown as { routes: unknown[] }).routes.push(def); },
    registerNavigationEntry: (def: unknown) => { (installGlobals as unknown as { entries: unknown[] }).entries.push(def); },
    ipc: { on: () => undefined },
  };
  g.complete = (result: unknown) => { completed.push(result as Record<string, unknown>); };
  (installGlobals as unknown as { routes: unknown[] }).routes = [];
  (installGlobals as unknown as { entries: unknown[] }).entries = [];
}

// Globals first: dist/main.js calls ToolPkg.ipc.on at load time.
// The tool wrappers run against the compiled dist output, like worldbook's
// tests do, with the ToolPkg runtime globals faked.
installGlobals();
const tools = require("../../dist/packages/dev_toolkit_tools.js") as Record<string, (params: any) => Promise<void>>;
const main = require("../../dist/main.js") as { registerToolPkg: () => boolean };

async function call(name: string, params?: unknown): Promise<Record<string, unknown>> {
  completed.length = 0;
  await tools[name](params);
  assert.equal(completed.length, 1, `${name} must complete exactly once`);
  return completed[0];
}

test("registerToolPkg registers the settings route and a toolbox entry", () => {
  installGlobals();
  assert.equal(main.registerToolPkg(), true);
  const routes = (installGlobals as unknown as { routes: { id: string; route: string }[] }).routes;
  const entries = (installGlobals as unknown as { entries: { id: string; surface: string }[] }).entries;
  assert.equal(routes.length, 1);
  assert.equal(routes[0].route, "toolpkg:com.operit.dev_toolkit:ui:settings");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].surface, "toolbox");
});

test("every dev toolkit tool computes through its wrapper", async () => {
  installGlobals();
  const formatted = await call("json_format", { text: '{"b":1,"a":2}', sort_keys: true });
  assert.equal(formatted.success, true);
  assert.equal(formatted.results, '{\n  "a": 2,\n  "b": 1\n}');
  const valid = await call("json_validate", { text: '{"a":}' });
  assert.equal(valid.success, true);
  assert.equal(valid.valid, false);
  const encoded = await call("base64_encode", { text: "hello" });
  assert.equal(encoded.results, "aGVsbG8=");
  const decoded = await call("base64_decode", { text: "aGVsbG8=" });
  assert.equal(decoded.results, "hello");
  const uuid = await call("uuid_generate", { version: "v4", count: 2 });
  assert.equal((uuid.uuids as string[]).length, 2);
  assert.match((uuid.uuids as string[])[0], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const urlEncoded = await call("url_encode", { text: "a b&c" });
  assert.equal(urlEncoded.results, "a%20b%26c");
  const urlDecoded = await call("url_decode", { text: "https://example.com/a?x=1#frag" });
  assert.equal(urlDecoded.results, "https://example.com/a?x=1#frag");
  assert.equal((urlDecoded.parsed as { host: string }).host, "example.com");
  const hashed = await call("hash_text", { text: "hello", algorithm: "both" });
  assert.equal((hashed as { sha256: string }).sha256, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  assert.equal((hashed as { md5: string }).md5, "5d41402abc4b2a76b9719d911017c592");
  const regex = await call("regex_test", { pattern: "\\d+", text: "a1 b22" });
  assert.equal(regex.count, 2);
  const cron = await call("cron_explain", { expression: "0 9 * * MON-FRI" });
  assert.match(String(cron.results), /Runs at minute 0, hour 9/);
  const ts = await call("timestamp_convert", { input: "1796913600", unit: "s" });
  assert.equal((ts as { iso: string }).iso, "2026-12-10T14:40:00.000Z");
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ sub: "x" })).toString("base64url");
  const jwt = await call("jwt_decode", { token: `${header}.${payload}.` });
  assert.equal((jwt.payload as { sub: string }).sub, "x");
  assert.equal(jwt.signatureVerified, false);
  const color = await call("color_convert", { color: "#ff0000" });
  assert.equal((color as { hex: string }).hex, "#ff0000");
  assert.deepEqual((color as { rgb: unknown }).rgb, { r: 255, g: 0, b: 0 });
  // Errors are reported, not thrown out of the wrapper.
  const bad = await call("base64_decode", { text: "!!!" });
  assert.equal(bad.success, false);
  assert.match(String(bad.message), /Invalid Base64/);
  const badJson = await call("json_format", { text: "{nope" });
  assert.equal(badJson.success, false);
});

test("dev toolkit settings tools round-trip through the config file", async () => {
  installGlobals();
  const before = await call("get_dev_toolkit_settings");
  assert.equal(before.defaultHashAlgorithm, "sha256");
  const updated = await call("update_dev_toolkit_settings", { default_hash_algorithm: "md5", json_indent: 4 });
  assert.equal(updated.defaultHashAlgorithm, "md5");
  assert.equal(updated.jsonIndent, 4);
  assert.equal(updated.defaultUuidVersion, "v4");
  const after = await call("get_dev_toolkit_settings");
  assert.equal(after.defaultHashAlgorithm, "md5");
  assert.equal(after.jsonIndent, 4);
  const hashed = await call("hash_text", { text: "hello" });
  assert.equal(hashed.algorithm, "md5");
  assert.equal(hashed.results, "5d41402abc4b2a76b9719d911017c592");
  const stored = JSON.parse(fs.readFileSync(path.join(configDir, "dev_toolkit.json"), "utf8"));
  assert.equal(stored.defaultHashAlgorithm, "md5");
});
