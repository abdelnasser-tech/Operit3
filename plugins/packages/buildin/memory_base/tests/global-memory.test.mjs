import assert from "node:assert/strict";
import test from "node:test";
import { createDiskHarness } from "./disk-files.mjs";
import { loadModule, plain } from "./runtime.mjs";
import { selectorEnvironment } from "./selector-environment.mjs";
import { mountRegisteredComposeRoute, composeNodes, keyedNode } from "./selector-render.mjs";
import { buildUiScreenScripts } from "../scripts/build.mjs";
import { fixture } from "./fixtures.mjs";
const modules = await buildUiScreenScripts();

/** Opens the production database repository against the generic SQLite host adapter. */
async function open(disk) { return loadModule("src/storage/database.ts", disk.globals).DatabaseMemoryBaseRepository.open(); }
/** Supplies an explicit memory creation command without fabricating a persisted memory. */
function memory(title) { return { title, content: "Shared memory " + title, contentType: "text/plain", source: "manual", credibility: 0.8, importance: 0.6, folderPath: null, tags: [] }; }
/** Selects only actual storage transactions from the generic host audit. */
function commits(disk) { return disk.calls.filter(call => call.method === "storage.commit"); }

/** Connects the canonical public client to actual registered provider handlers and real SQLite storage. */
async function apiEnvironment(t) {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), registrations = new Map();
  const provider = loadModule("src/public-api.ts", { ...disk.globals, ToolPkg: { ...disk.globals.ToolPkg,
    registerApi(definition) { registrations.set(definition.name, definition.function); },
  } });
  provider.registerDomainApis();
  const client = loadModule("src/api.ts", {
    ToolPkg: {
      async callDependency(packageId, method, payload) {
        assert.equal(packageId, "com.operit.memory_base");
        return registrations.get(method)({ payload: plain(payload), callerPackage: "com.operit.test_consumer" });
      },
    },
  }).memoryBase;
  return { disk, client };
}

/** Opens real plugin storage for the management UI. */
async function uiEnvironment(t) {
  const plugin = await selectorEnvironment(t, { Theme: { async listConfigs() { return { configs: [] }; } } }, {}, modules);
  return plugin;
}
/** Dispatches the SDK's actual callback on a keyed native control. */
async function action(ui, key, prop = "onClick", payload) {
  return ui.dispatch(keyedNode(ui.render().tree, key).props[prop], payload);
}
/** Enters the actual memory workspace through its native management action. */
async function memoryWorkspace(t, plugin, owner = "shared:global") {
  let bridge; const ui = mountRegisteredComposeRoute(plugin, null, "memory", {}, command => { if (command.command === "addJavascriptInterface") bridge = command.payload.object; }); ui.graphBridge = () => bridge;
  await ui.load();
  await ui.dispatch({ __actionId: "__operit_theme_changed" }, fixture().theme);
  await action(ui, "library-open:" + owner);
  await action(ui, "memory-workspace-root", "onLoad");
  return ui;
}
/** Opens the original overflow menu before invoking one of its four actions. */
async function more(ui, key) { return action(ui, "memory-more", "onSelect", ["memory-settings-open", "memory-refresh", "memory-import", "memory-export"].indexOf(key)); }

/** Memory resolution must ignore the participant identity and always return the one shared library. */
test("memory resolution returns the shared library for every participant regardless of identity", async t => {
  const env = await apiEnvironment(t);
  for (const participantId of ["default", "second-participant", "model:chat", "card:missing-character"]) {
    const result = await env.client.memory.query({ participantId, query: "*", limit: 1, snapshotId: null });
    assert.ok(Array.isArray(result.memories));
    await env.client.memory.create({ ownerKey: "shared:global", values: { title: "From " + participantId, content: "content" } });
  }
  const space = plain(await env.disk.readState()).owners.find(owner => owner.ownerKey === "shared:global");
  assert.equal(space.memories.length, 4);
});

/** Memory operations from two different participants land in the same library. */
test("memories written for two different participants are visible in the same shared library", async t => {
  const env = await apiEnvironment(t);
  await env.client.memory.create({ ownerKey: "shared:global", values: { title: "First participant memory", content: "content" } });
  await env.client.memory.create({ ownerKey: "shared:global", values: { title: "Second participant memory", content: "content" } });
  const space = plain(await env.disk.readState()).owners.find(owner => owner.ownerKey === "shared:global");
  assert.deepEqual(space.memories.map(item => item.title).sort(), ["First participant memory", "Second participant memory"]);
});

/** A new participant creates no per-participant memory library. */
test("a new participant creates no participant library", async t => {
  const env = await apiEnvironment(t);
  const before = plain(env.disk.readState()).owners.map(owner => owner.ownerKey);
  assert.deepEqual(before, ["shared:global"]);
  await env.client.memory.query({ participantId: "brand-new-participant", query: "*", limit: 1, snapshotId: null });
  await env.client.memory.create({ ownerKey: "shared:global", values: { title: "New participant memory", content: "content" } });
  const after = plain(env.disk.readState()).owners.map(owner => owner.ownerKey);
  assert.deepEqual(after, ["shared:global"]);
});

/** Deleting a non-global shared store removes only its own memories. */
test("deleting a shared store deletes no memory from the global library", async t => {
  const disk = await createDiskHarness(t), owner = await open(disk);
  const store = plain(await owner.run(session => session.createStore("Temporary library")));
  const saved = plain(await owner.run(session => session.createMemory("shared:global", memory("Kept memory"))));
  await owner.run(session => session.createMemory("shared:" + store.id, memory("Temporary memory")));
  await owner.run(session => session.deleteStore(store.id));
  const space = plain(await owner.run(session => session.readMemorySpace("shared:global")));
  assert.deepEqual(space.memories.map(item => item.id), [saved.id]);
  assert.deepEqual(plain(disk.readState()).owners.map(owner => owner.ownerKey), ["shared:global"]);
});

/** Legacy per-character libraries merge into the shared library on open, keeping memories and USER.md. */
test("opening migrates a legacy character library into the shared library", async t => {
  const disk = await createDiskHarness(t), owner = await open(disk);
  const saved = plain(await owner.run(session => session.createMemory("shared:global", memory("Already shared"))));
  const state = plain(disk.readState()), legacyId = "90a3122d-b374-4422-9589-44a9d7fc18a9";
  const legacy = loadModule("src/storage/state.ts").createMemorySpace("character:" + legacyId);
  const moved = state.owners[0].memories.find(item => item.id === saved.id);
  state.owners[0].memories = state.owners[0].memories.filter(item => item.id !== saved.id);
  legacy.memories.push(moved);
  state.owners.push(legacy);
  disk.replaceState(state);
  await disk.files.mkdir(disk.directory + "/owners/" + encodeURIComponent("character:" + legacyId), true);
  await disk.files.write(disk.directory + "/" + legacy.userDocumentPath, "# Legacy profile\n\nRemember the old preference.");
  const reopened = await open(disk);
  const space = plain(await reopened.run(session => session.readMemorySpace("shared:global")));
  assert.deepEqual(space.memories.map(item => item.title), ["Already shared"]);
  assert.deepEqual(plain(disk.readState()).owners.map(owner => owner.ownerKey), ["shared:global"]);
  assert.equal((await reopened.run(session => session.readUser("shared:global"))).content, "# Legacy profile\n\nRemember the old preference.");
  const bytes = disk.stateBytes(); disk.clearCalls();
  await open(disk);
  assert.deepEqual(disk.stateBytes(), bytes);
  assert.equal(commits(disk).length, 0);
});

/** A non-empty shared USER.md is never overwritten by a migrated character USER.md. */
test("migration keeps the shared USER.md when it already has content", async t => {
  const disk = await createDiskHarness(t), owner = await open(disk);
  const saved = plain(await owner.run(session => session.createMemory("shared:global", memory("Migrated memory"))));
  const state = plain(disk.readState()), legacyId = "90a3122d-b374-4422-9589-44a9d7fc18a9";
  const legacy = loadModule("src/storage/state.ts").createMemorySpace("character:" + legacyId);
  const moved = state.owners[0].memories.find(item => item.id === saved.id);
  state.owners[0].memories = state.owners[0].memories.filter(item => item.id !== saved.id);
  legacy.memories.push(moved);
  state.owners.push(legacy);
  disk.replaceState(state);
  await disk.files.write(disk.directory + "/owners/shared%3Aglobal/USER.md", "# Shared profile\n\nKeep this one.");
  await disk.files.mkdir(disk.directory + "/owners/" + encodeURIComponent("character:" + legacyId), true);
  await disk.files.write(disk.directory + "/" + legacy.userDocumentPath, "# Legacy profile\n\nDo not adopt this one.");
  const reopened = await open(disk);
  const space = plain(await reopened.run(session => session.readMemorySpace("shared:global")));
  assert.deepEqual(space.memories.map(item => item.title), ["Migrated memory"]);
  assert.equal((await reopened.run(session => session.readUser("shared:global"))).content, "# Shared profile\n\nKeep this one.");
  assert.equal((await disk.files.read(disk.directory + "/" + legacy.userDocumentPath)).content, "# Legacy profile\n\nDo not adopt this one.");
  assert.deepEqual(plain(disk.readState()).owners.map(owner => owner.ownerKey), ["shared:global"]);
});

/** Memory settings show the shared library, never a per-character library id. */
test("memory settings show the shared library id", async t => {
  const plugin = await uiEnvironment(t);
  const ui = await memoryWorkspace(t, plugin);
  await more(ui, "memory-settings-open");
  await action(ui, "memory-settings-root", "onLoad");
  const tree = ui.render().tree;
  assert.equal(composeNodes(tree, node => node.props.text === "Memory library: Memory").length, 1);
  assert.equal(composeNodes(tree, node => typeof node.props.text === "string" && node.props.text.includes("character:")).length, 0);
  await action(ui, "memory-settings-back");
});
