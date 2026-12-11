import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createDiskHarness } from "./disk-files.mjs";
import { loadModule, plain } from "./runtime.mjs";

/** Opens the production memory repository against real disk files. */
function repositoryOpener(disk, storage = disk.storage) {
  return () => loadModule("src/storage/database.ts", {
    ...disk.globals, Tools: { Files: disk.files, Storage: storage },
  }).DatabaseMemoryBaseRepository.open();
}

/** Loads the memory-only initialization helpers against real disk files. */
function initialization(disk) {
  return loadModule("src/storage/initialization.ts", disk.globals);
}

test("first install creates one shared library and a metadata marker, and reopening is a no-op", async t => {
  const disk = await createDiskHarness(t);
  const before = await initialization(disk).inspectMemoryInitialization();
  assert.deepEqual(plain(before), { status: "repairable" });
  const owner = await repositoryOpener(disk)();
  const state = plain(disk.readState());
  assert.equal(state.version, 1);
  assert.deepEqual(plain(state.stores).map(store => store.name), ["Memory"]);
  assert.equal(state.stores[0].id, "global");
  assert.deepEqual(plain(state.owners).map(space => space.ownerKey), ["shared:global"]);
  assert.equal(state.owners[0].userDocumentPath, "owners/" + encodeURIComponent("shared:global") + "/USER.md");
  assert.deepEqual(plain(await initialization(disk).inspectMemoryInitialization()), { status: "ready" });
  const bytes = disk.stateBytes(); disk.clearCalls();
  const reopened = await repositoryOpener(disk)();
  assert.deepEqual(plain(await reopened.run(session => session.listStores())), plain(state.stores));
  assert.deepEqual(disk.stateBytes(), bytes);
  assert.equal(disk.calls.filter(call => call.method === "storage.commit").length, 0);
  assert.equal(disk.calls.filter(call => ["write", "mkdir", "move", "deleteFile"].includes(call.method)).length, 0);
  assert.equal((await disk.files.exists(disk.directory + "/" + state.owners[0].userDocumentPath)).exists, true);
});

test("repair creates the first-install marker on a fresh disk without touching records", async t => {
  const disk = await createDiskHarness(t);
  await initialization(disk).repairMemoryInitialization();
  assert.deepEqual(plain(await initialization(disk).inspectMemoryInitialization()), { status: "ready" });
  const owner = await repositoryOpener(disk)();
  assert.equal(plain(disk.readState()).stores.length, 1);
  assert.equal((await owner.run(session => session.listStores()))[0].name, "Memory");
});

test("an interrupted metadata write resumes with exactly one shared library", async t => {
  const disk = await createDiskHarness(t);
  const failure = new Error("Interrupted metadata write");
  disk.failNext("storage.preferences.edit", failure);
  await assert.rejects(repositoryOpener(disk)(), error => error === failure);
  const owner = await repositoryOpener(disk)();
  const state = plain(disk.readState());
  assert.equal(state.stores.length, 1); assert.equal(state.stores[0].id, "global");
  assert.equal(state.owners.length, 1); assert.equal(state.owners[0].ownerKey, "shared:global");
  assert.deepEqual(plain(await initialization(disk).inspectMemoryInitialization()), { status: "ready" });
  assert.equal((await owner.run(session => session.listStores()))[0].name, "Memory");
});

test("invalid persisted metadata fails before creating records", async t => {
  const disk = await createDiskHarness(t);
  await repositoryOpener(disk)();
  disk.storage.inspectPreferences("meta", values => { values.state.version = 99; });
  await assert.rejects(repositoryOpener(disk)(), /Unsupported memory database version/);
  disk.storage.inspectPreferences("meta", values => { values.state.version = 1; delete values.state.memoryPreferences; });
  await assert.rejects(repositoryOpener(disk)(), /global memory preferences|memory metadata/);
});

test("existing store records without a metadata marker are adopted on first open", async t => {
  const disk = await createDiskHarness(t);
  const owner = await repositoryOpener(disk)();
  const created = await owner.run(session => session.createStore("Adopted library"));
  disk.storage.inspectPreferences("meta", values => { delete values.state; });
  assert.deepEqual(plain(await initialization(disk).inspectMemoryInitialization()), { status: "repairable" });
  const reopened = await repositoryOpener(disk)();
  const stores = plain(await reopened.run(session => session.listStores()));
  assert.equal(stores.length, 2);
  assert.ok(stores.some(store => store.id === created.id && store.name === "Adopted library"));
  assert.deepEqual(plain(await initialization(disk).inspectMemoryInitialization()), { status: "ready" });
});

test("a committed USER.md survives a failed open and resumption without being rewritten", async t => {
  const disk = await createDiskHarness(t);
  const owner = await repositoryOpener(disk)();
  await owner.run(session => session.writeUser("shared:global", "# Keep this document"));
  const file = disk.directory + "/owners/" + encodeURIComponent("shared:global") + "/USER.md";
  const failure = new Error("Interrupted reopen");
  disk.failNext("storage.preferences.data", failure);
  await assert.rejects(repositoryOpener(disk)(), error => error === failure);
  disk.clearCalls();
  await repositoryOpener(disk)();
  assert.equal((await disk.files.read(file)).content, "# Keep this document");
  assert.equal(disk.calls.some(call => call.method === "write"), false);
});

test("store create, rename, and delete persist across reopen, and the global library cannot be deleted", async t => {
  const disk = await createDiskHarness(t);
  const owner = await repositoryOpener(disk)();
  const created = await owner.run(session => session.createStore("Temporary library"));
  await owner.run(session => session.renameStore(created.id, "Renamed library"));
  let reopened = await repositoryOpener(disk)();
  assert.equal((await reopened.run(session => session.getStore(created.id))).name, "Renamed library");
  await reopened.run(session => session.deleteStore(created.id));
  reopened = await repositoryOpener(disk)();
  assert.equal((await reopened.run(session => session.listStores())).length, 1);
  await assert.rejects(reopened.run(session => session.deleteStore("global")), /cannot be deleted/);
  assert.equal((await reopened.run(session => session.listStores()))[0].id, "global");
});

test("memory records persist across reopen without repair writes", async t => {
  const disk = await createDiskHarness(t);
  const owner = await repositoryOpener(disk)();
  const created = await owner.run(session => session.createMemory("shared:global", {
    title: "Persisted fact", content: "content", contentType: "text/plain", source: "manual",
    credibility: 0.8, importance: 0.6, folderPath: null, tags: [],
  }));
  const before = disk.stateBytes(); disk.clearCalls();
  const reopened = await repositoryOpener(disk)();
  assert.deepEqual(disk.stateBytes(), before);
  assert.equal(disk.calls.filter(call => call.method === "storage.commit").length, 0);
  const memories = plain(await reopened.run(session => session.readMemorySpace("shared:global").then(space => space.memories)));
  assert.equal(memories.length, 1); assert.equal(memories[0].id, created.id); assert.equal(memories[0].title, "Persisted fact");
});

test("the merge document declares only memory configuration, with no character references", () => {
  const merge = JSON.parse(readFileSync(new URL("../src/storage/merge.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(merge).sort(), ["meta", "stores"]);
  assert.deepEqual(merge.meta.references, []);
  assert.deepEqual(merge.stores.references, []);
  assert.equal(JSON.stringify(merge).includes("character"), false);
});

test("two concurrent first installs leave exactly one shared library", async t => {
  const disk = await createDiskHarness(t);
  const results = await Promise.allSettled([repositoryOpener(disk)(), repositoryOpener(disk)()]);
  const succeeded = results.filter(result => result.status === "fulfilled");
  assert.ok(succeeded.length >= 1);
  for (const result of results.filter(result => result.status === "rejected")) {
    assert.match(String(result.reason), /changed concurrently|Memory initialization|already|edit conflict/i);
  }
  const state = plain(disk.readState());
  assert.equal(state.stores.length, 1); assert.equal(state.stores[0].id, "global");
  assert.equal(state.owners.length, 1);
});
