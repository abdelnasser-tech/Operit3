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
async function open(disk) { return loadModule("src/storage/database.ts", disk.globals).DatabaseCharacterRepository.open(); }
/** Creates complete editable values using the plugin's actual new-character form. */
function card(name) { return { ...plain(loadModule("src/drafts.ts").createCharacterDraft()), name, characterSetting: "Shared memory character" }; }
/** Supplies an explicit memory creation command without fabricating a persisted memory. */
function memory(title) { return { title, content: "Shared memory " + title, contentType: "text/plain", source: "manual", credibility: 0.8, importance: 0.6, folderPath: null, tags: [] }; }
/** Selects only actual storage transactions from the generic host audit. */
function commits(disk) { return disk.calls.filter(call => call.method === "storage.commit"); }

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

/** Memory resolution must ignore the card binding and always return the one shared library. */
test("memory resolution returns the shared library for every character regardless of binding", async t => {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), owner = await open(disk);
  const operations = loadModule("src/operations.ts");
  const first = plain(await owner.run(session => session.createCharacter(card("First character"))));
  const store = plain(await owner.run(session => session.createStore("Bound library")));
  const second = plain(await owner.run(session => session.createCharacter({ ...card("Second character"), memoryBindingMode: "SHARED", sharedMemoryId: store.id })));
  assert.equal(await operations.resolveMemoryOwner(first.id, owner), "shared:global");
  assert.equal(await operations.resolveMemoryOwner(second.id, owner), "shared:global");
  assert.equal(await operations.resolveMemoryOwner("default", owner), "shared:global");
});

/** Memory operations from two different characters land in the same library. */
test("memories written for two different characters are visible in the same shared library", async t => {
  const disk = await createDiskHarness(t), owner = await open(disk);
  const first = plain(await owner.run(session => session.createCharacter(card("First character"))));
  const second = plain(await owner.run(session => session.createCharacter(card("Second character"))));
  await owner.run(session => session.createMemory("shared:global", memory("First character memory")));
  await owner.run(session => session.createMemory("shared:global", memory("Second character memory")));
  const space = plain(await owner.run(session => session.readMemorySpace("shared:global")));
  assert.deepEqual(space.memories.map(item => item.title).sort(), ["First character memory", "Second character memory"]);
  assert.equal(first.id === second.id, false);
});

/** Creating a card must not create a per-character memory library. */
test("creating a card creates no character library", async t => {
  const disk = await createDiskHarness(t), owner = await open(disk);
  const before = plain(disk.readState()).owners.map(owner => owner.ownerKey);
  assert.deepEqual(before, ["shared:global"]);
  const created = plain(await owner.run(session => session.createCharacter(card("New character"))));
  const after = plain(disk.readState()).owners.map(owner => owner.ownerKey);
  assert.deepEqual(after, ["shared:global"]);
  assert.equal(after.some(ownerKey => ownerKey === "character:" + created.id), false);
});

/** Deleting a card must not delete any memory. */
test("deleting a card deletes no memory", async t => {
  const disk = await createDiskHarness(t), owner = await open(disk);
  const created = plain(await owner.run(session => session.createCharacter(card("Temporary character"))));
  const saved = plain(await owner.run(session => session.createMemory("shared:global", memory("Kept memory"))));
  await owner.run(session => session.deleteCharacter(created.id));
  const space = plain(await owner.run(session => session.readMemorySpace("shared:global")));
  assert.deepEqual(space.memories.map(item => item.id), [saved.id]);
  assert.deepEqual(plain(disk.readState()).owners.map(owner => owner.ownerKey), ["shared:global"]);
});

/** Legacy per-character libraries merge into the shared library on open, keeping memories and USER.md. */
test("opening migrates a legacy character library into the shared library", async t => {
  const disk = await createDiskHarness(t), owner = await open(disk);
  const saved = plain(await owner.run(session => session.createMemory("shared:global", memory("Already shared"))));
  const state = plain(disk.readState()), cardId = state.cards[0].id;
  const legacy = loadModule("src/storage/state.ts").createMemorySpace("character:" + cardId);
  const moved = state.owners[0].memories.find(item => item.id === saved.id);
  state.owners[0].memories = state.owners[0].memories.filter(item => item.id !== saved.id);
  legacy.memories.push(moved);
  state.owners.push(legacy);
  disk.replaceState(state);
  await disk.files.mkdir(disk.directory + "/owners/" + encodeURIComponent("character:" + cardId), true);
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
  const state = plain(disk.readState()), cardId = state.cards[0].id;
  const legacy = loadModule("src/storage/state.ts").createMemorySpace("character:" + cardId);
  const moved = state.owners[0].memories.find(item => item.id === saved.id);
  state.owners[0].memories = state.owners[0].memories.filter(item => item.id !== saved.id);
  legacy.memories.push(moved);
  state.owners.push(legacy);
  disk.replaceState(state);
  await disk.files.write(disk.directory + "/owners/shared%3Aglobal/USER.md", "# Shared profile\n\nKeep this one.");
  await disk.files.mkdir(disk.directory + "/owners/" + encodeURIComponent("character:" + cardId), true);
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
