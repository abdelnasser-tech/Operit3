import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import path from "node:path";
import vm from "node:vm";
import { buildMainScript, buildUiScreenScripts, createPackageArchive } from "../scripts/build.mjs";
import { createDiskHarness } from "./disk-files.mjs";
import { packageRuntime } from "./package-runtime.mjs";

const require = createRequire(import.meta.url);
const { unzipSync } = require("fflate");
const root = fileURLToPath(new URL("../", import.meta.url));
const repositoryRoot = fileURLToPath(new URL("../../../../../", import.meta.url));
const executeFile = promisify(execFile);

/** Builds every esbuild output in an isolated read-only child without changing the parent's working directory. */
async function buildFromWorkingDirectory(cwd) {
  const code = [
    `import { buildMainScript, buildUiScreenScripts } from ${JSON.stringify(new URL("../scripts/build.mjs", import.meta.url).href)};`,
    "/** Encodes exact artifact bytes for lossless transport from the isolated build process. */",
    "function encode(value) { return Buffer.from(value).toString('base64'); }",
    "const outputs = { main: encode(await buildMainScript()), ...Object.fromEntries(Object.entries(await buildUiScreenScripts()).map(([file, bytes]) => [file, encode(bytes)])) };",
    "process.stdout.write(JSON.stringify(outputs));",
  ].join("\n");
  const { stdout, stderr } = await executeFile(process.execPath, ["--input-type=module", "--eval", code], { cwd, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  assert.equal(stderr, "", "The isolated current-source build reported an unexpected diagnostic");
  return JSON.parse(stdout);
}

/** Requires exact bytes from both supported invocation directories without normalizing generated paths or hashes. */
test("all esbuild outputs are byte-identical from repository and plugin working directories", async () => {
  const originalDirectory = process.cwd();
  const [repositoryOutputs, pluginOutputs] = await Promise.all([buildFromWorkingDirectory(repositoryRoot), buildFromWorkingDirectory(root)]);
  const names = ["main", ...Object.keys(await buildUiScreenScripts())];
  assert.deepEqual(Object.keys(repositoryOutputs), names);
  assert.deepEqual(Object.keys(pluginOutputs), names);
  for (const name of names) {
    const repositoryBytes = Buffer.from(repositoryOutputs[name], "base64"), pluginBytes = Buffer.from(pluginOutputs[name], "base64");
    assert.ok(repositoryBytes.length > 0, "The isolated build omitted artifact bytes: " + name);
    assert.equal(Buffer.compare(repositoryBytes, pluginBytes), 0, "Working-directory-dependent artifact bytes: " + name);
  }
  assert.equal(process.cwd(), originalDirectory, "Cross-directory builds must not mutate the parent process working directory");
});

/** Rebuilding on a different day must keep the exact archive identity used by bundled update checks. */
test("package bytes do not depend on the build clock", async (t) => {
  const main = await buildMainScript(), screens = await buildUiScreenScripts();
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2025, 0, 1).getTime() });
  const before = await createPackageArchive(main, screens);
  t.mock.timers.setTime(new Date(2026, 10, 5).getTime());
  const after = await createPackageArchive(main, screens);
  assert.equal(digest(before), digest(after));
  const changedMain = Buffer.concat([main, Buffer.from("\n// Updated runtime code\n")]);
  const changed = await createPackageArchive(changedMain, screens);
  assert.notEqual(digest(before), digest(changed));
  assert.deepEqual(Buffer.from(unzipSync(changed)["dist/main.js"]), changedMain);
});

/** Computes the exact artifact identity without printing complete generated source on failure. */
function digest(bytes) { return createHash("sha256").update(bytes).digest("hex"); }

/** Independently enumerates every production module rather than using the archive owner's enumeration helper. */
async function sourcePaths(relative) {
  const files = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const file = relative + "/" + entry.name;
    if (entry.isDirectory()) files.push(...await sourcePaths(file));
    else if (entry.isFile()) files.push(file);
    else throw new Error("Unsupported package source entry in archive acceptance: " + file);
  }
  return files.sort();
}

/** Builds the production archive from current sources without relying on an installed dist artifact. */
async function packagedArchive() {
  return unzipSync(await createPackageArchive(await buildMainScript(), await buildUiScreenScripts()));
}

/** Checks the declared installed main artifact against current production TypeScript instead of a stale unconnected runtime. */
test("manifest main artifact matches current production TypeScript instead of a stale unconnected runtime", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
  assert.equal(manifest.main, "dist/main.js");
  const entries = await packagedArchive(), expected = await buildMainScript();
  assert.equal(digest(entries["dist/main.js"]), digest(expected), "dist/main.js is stale: source-bundle tests do not establish the installed production entry; Web/build owner must regenerate the artifact");
});

/** Requires the manifest to declare no memory subpackage and the archive to carry no memory tools bundle or graph document. */
test("manifest declares no memory subpackage and the archive carries no memory tools bundle", async () => {
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
  assert.equal(manifest.toolpkg_id, "com.operit.character_cards");
  assert.ok(!Array.isArray(manifest.subpackages) || manifest.subpackages.length === 0, "Memory tools live in the memory_base package, not as a character_cards subpackage");
  assert.ok(!Array.isArray(manifest.wasm_modules) || manifest.wasm_modules.length === 0, "The memory-owned usearch WASM module lives in the memory_base package");
  const entries = await packagedArchive();
  assert.equal(Object.hasOwn(entries, "dist/tools.js"), false);
  assert.equal(Object.hasOwn(entries, "resources/character-memory.html"), false);
  assert.ok(Object.hasOwn(entries, "dist/main.js"));
  for (const file of Object.keys(await buildUiScreenScripts())) assert.ok(Object.hasOwn(entries, file), "Package archive omitted executable screen: " + file);
});

/** Inspects a real in-memory archive without claiming its bundles have run in the application host. */
test("archive includes all current nested source modules with their exact bytes", async () => {
  const entries = await packagedArchive();
  const files = [...await sourcePaths("src"), ...await sourcePaths("scripts")];
  for (const file of files) {
    assert.ok(Object.hasOwn(entries, file), "Package archive omitted current source module: " + file);
    assert.equal(digest(entries[file]), digest(await readFile(path.join(root, file))), "Package archive has wrong source bytes: " + file);
  }
  for (const [file, bytes] of Object.entries(await buildUiScreenScripts())) {
    assert.ok(Object.hasOwn(entries, file), "Package archive omitted executable screen: " + file);
    assert.equal(digest(entries[file]), digest(bytes), "Stale archived screen: " + file);
    const source = Buffer.from(entries[file]).toString("utf8");
    assert.doesNotMatch(source, /^\/\/ @operit-compose-artifact /u, "Screens must ship editable source: " + file);
    assert.match(source, /\.UI\.[A-Za-z_$]/u, "Screens must preserve their UI declarations: " + file);
  }
  assert.equal(digest(entries["dist/main.js"]), digest(await buildMainScript()));
});

/** Requires the exact production archive to contain current bundles, metadata and every production source module. */
test("in-memory production archive exactly matches current source artifacts", async () => {
  const entries = await packagedArchive(), main = await buildMainScript();
  for (const [file, bytes] of Object.entries(await buildUiScreenScripts())) {
    assert.ok(Object.hasOwn(entries, file), "Package archive omitted executable screen: " + file);
    assert.equal(digest(entries[file]), digest(bytes), "Stale archived screen: " + file);
  }
  assert.equal(digest(entries["dist/main.js"]), digest(main));
  assert.equal(digest(entries["manifest.json"]), digest(await readFile(path.join(root, "manifest.json"))));
  const manifest = JSON.parse(Buffer.from(entries["manifest.json"]).toString("utf8"));
  assert.equal(manifest.public_api, "src/api.ts"); assert.ok(Object.hasOwn(entries, manifest.public_api));
  assert.ok(!Array.isArray(manifest.subpackages) || manifest.subpackages.length === 0);
  for (const resource of manifest.resources) {
    assert.ok(Object.hasOwn(entries, resource.path), "Archive omitted declared resource: " + resource.path);
    assert.equal(digest(entries[resource.path]), digest(await readFile(path.join(root, resource.path))), "Archive has stale resource: " + resource.path);
  }
  for (const file of [...await sourcePaths("src"), ...await sourcePaths("scripts")]) {
    assert.ok(Object.hasOwn(entries, file), "Production archive omitted module: " + file);
    assert.equal(digest(entries[file]), digest(await readFile(path.join(root, file))), "Production archive has stale module: " + file);
  }
  const host = Buffer.from(entries["src/host.ts"]).toString("utf8");
  assert.equal(host.includes("memory-attachment"), false, "Memory attachment registration lives in memory_base");
  const mainSource = Buffer.from(entries["src/main.ts"]).toString("utf8");
  assert.equal(mainSource.includes("registerMemoryJobHooks"), false, "Memory job hooks register in memory_base main");
});

/** Exercises rollback on the actual shipped entry without initializing character or group storage. */
test("production archives accept history truncation for an ordinary conversation without business IO", async t => {
  const disk = await createDiskHarness(t);
  const modules = await packagedArchive();
  const manifest = JSON.parse(Buffer.from(modules["manifest.json"]).toString("utf8"));
  const channels = new Map();
  const runtime = packageRuntime(modules, {
    ...disk.globals,
    ToolPkg: { ...disk.globals.ToolPkg, ipc: {
      /** Captures lazy request handlers without invoking storage or domain operations. */
      on(name, handler) { assert.equal(channels.has(name), false); channels.set(name, handler); },
    } },
  }, true);
  const main = runtime.load(manifest.main);
  const result = await main.beforeChatCreate({
    event: "before_history_truncate", eventName: "before_history_truncate",
    toolPkgId: manifest.toolpkg_id,
    eventPayload: { eventName: "before_history_truncate", chatId: "ordinary-chat", firstDeletedMessageTimestamp: 10 },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { extension: null });
  assert.equal(disk.calls.length, 0, "Ordinary rollback must not initialize plugin storage");
});

/** Guards the complete manifest contract exercised eagerly by the native JS runtime at startup. */
test("all declared resources are packaged and the obsolete sidebar browser chain is absent", async () => {
  const entries = await packagedArchive();
  const manifest = JSON.parse(Buffer.from(entries["manifest.json"]).toString("utf8"));
  for (const resource of manifest.resources) {
    assert.ok(Object.hasOwn(entries, resource.path), "Missing declared resource: " + resource.path);
    const installed = await readFile(path.join(root, resource.path));
    assert.ok(installed.length > 0);
    assert.equal(digest(entries[resource.path]), digest(installed), "Wrong resource bytes: " + resource.path);
  }
  assert.equal(Object.hasOwn(entries, "resources/character-sidebar.html"), false);
  assert.equal(Object.keys(entries).some(path => path === "web/sidebar.ts" || path.startsWith("web/features/sidebar/")), false);
  assert.equal(manifest.resources.some(resource => resource.key === "character_sidebar_html"), false);
});
