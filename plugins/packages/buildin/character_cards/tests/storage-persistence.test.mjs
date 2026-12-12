import assert from "node:assert/strict";
import test from "node:test";
import { createDiskHarness } from "./disk-files.mjs";
import { loadModule, plain } from "./runtime.mjs";

/** Opens the production database repository against the generic SQLite host adapter. */
async function open(disk) { return loadModule("src/storage/database.ts", disk.globals).DatabaseCharacterRepository.open(); }
/** Creates complete editable values using the plugin's actual new-character form. */
function card(name) { return { ...plain(loadModule("src/drafts.ts").createCharacterDraft()), name, characterSetting: "Persisted character" }; }
/** Selects only actual storage transactions from the generic host audit. */
function commits(disk) { return disk.calls.filter(call => call.method === "storage.commit"); }

test("new installation stores independent records and reopens without mutations", async t => {
  const disk = await createDiskHarness(t); await open(disk); const state = plain(disk.readState());
  assert.equal(state.version, 1); assert.equal(state.cards.length, 1); assert.match(state.cards[0].id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(commits(disk).length, 0);
  assert.equal((await disk.entries()).includes("state.json"), false);
  const bytes = disk.stateBytes(); disk.clearCalls();
  const reopened = await open(disk); assert.deepEqual(plain(await reopened.run(session => session.listCharacters())), state.cards);
  assert.deepEqual(disk.stateBytes(), bytes); assert.equal(commits(disk).length, 0);
  assert.equal(disk.calls.filter(call => ["write", "mkdir", "move", "deleteFile"].includes(call.method)).length, 0);
});

test("sidebar directory reuses the canonical revision and refreshes after a character write", async t => {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), owner = await open(disk);
  disk.clearCalls();
  const first = await owner.readSidebarDirectory();
  const firstRequestCount = disk.calls.filter(call => call.method.startsWith("storage.")).length;
  const second = await owner.readSidebarDirectory();
  const secondRequestCount = disk.calls.filter(call => call.method.startsWith("storage.")).length - firstRequestCount;
  assert.deepEqual(plain(second), plain(first));
  assert.equal(firstRequestCount, 2);
  assert.equal(secondRequestCount, 2);
  await owner.run(session => session.createCharacter(card("Revision refreshed")));
  const refreshed = await owner.readSidebarDirectory();
  assert.ok(refreshed.cards.some(value => value.name === "Revision refreshed"));
});

test("a fresh operation sees writes committed by another repository execution", async t => {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), first = await open(disk), second = await open(disk);
  const created = await second.run(session => session.createCharacter(card("External import")));
  assert.equal((await first.run(session => session.getCharacter(created.id))).name, "External import");
});

test("concurrent writers reject stale snapshots without overwriting an unrelated committed record", async t => {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), first = await open(disk), second = await open(disk);
  let entered, proceed;
  const ready = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { proceed = resolve; });
  const pending = first.run(async session => { entered(); await gate; return session.updateCharacter({ ...(await session.getCharacter("default")), description: "Stale write" }); });
  await ready;
  await second.run(session => session.updateCharacter({ ...card("Actual committed name"), id: "default" }));
  proceed(); await assert.rejects(pending, /changed before edit/);
  assert.equal(disk.readState().cards[0].name, "Actual committed name");
});

test("transaction failures preserve original errors and authoritative database records", async t => {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), owner = await open(disk), before = disk.stateBytes(), failure = new Error("Exact storage failure");
  disk.failNext("storage.preferences.edit", failure);
  await assert.rejects(owner.run(session => session.updateCharacter({ ...card("Rejected name"), id: "default" })), error => error === failure);
  assert.deepEqual(disk.stateBytes(), before);
  assert.equal((await owner.run(session => session.listCharacters()))[0].name, "Operit");
  const reopened = await open(disk); assert.equal((await reopened.run(session => session.getCharacter("default"))).name, "Operit");
});

test("interrupted migration metadata prevents plugin operations and is never replaced with defaults", async t => {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }); await open(disk);
  disk.storage.inspectPreferences("meta", values => { values.state.migrationStatus = "writing"; });
  const before = disk.stateBytes.bind(disk); disk.clearCalls();
  await assert.rejects(open(disk), /migration has not completed/);
  assert.equal(commits(disk).length, 0); assert.equal(typeof before, "function");
});

/** Verifies configuration reads use only character preference snapshots without scanning object collections. */
test("configuration operations read character records without scanning object collections", async t => {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), owner = await open(disk);
  disk.clearCalls();
  assert.equal((await owner.run(session => session.listCharacters()))[0].id, "default");
  assert.deepEqual(disk.calls.filter(call => call.method === "storage.list"), []);
});

/** Verifies an original read failure is neither retried nor retained on unrelated operations. */
test("failed metadata reads propagate once and do not poison the repository", async t => {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), owner = await open(disk), failure = new Error("Exact metadata read failure");
  disk.clearCalls(); disk.failNext("storage.preferences.data", failure);
  await assert.rejects(owner.run(session => session.listCharacters()), error => error === failure);
  assert.equal(disk.calls.filter(call => call.method === "storage.preferences.data").length, 1);
  assert.equal((await owner.run(session => session.listCharacters()))[0].id, "default");
});

test("installed cards with unknown or incomplete model bindings reopen and remain editable", async t => {
  for (const binding of [
    { chatModelBindingMode: "UNRECOGNIZED_MODE", chatModelId: "old-model", chatProviderId: "old-provider" },
    { chatModelBindingMode: "FIXED_CONFIG", chatModelId: "old-model", chatProviderId: null },
    { chatModelBindingMode: "FIXED_MODEL", chatModelId: null, chatProviderId: null },
    { chatModelBindingMode: "FIXED_MODEL", chatModelId: "", chatProviderId: "" },
  ]) {
    const disk = await createDiskHarness(t, { legacyIdentity: "default" });
    disk.storage.inspectPreferences("cards", values => Object.assign(values.record_default, binding));
    const before = disk.stateBytes(); disk.clearCalls();
    const owner = await open(disk);
    assert.deepEqual(disk.stateBytes(), before);
    assert.equal(disk.calls.some(call => ["storage.commit", "storage.preferences.edit"].includes(call.method)), false);
    const loaded = plain(await owner.run(session => session.getCharacter("default")));
    for (const [key, value] of Object.entries(binding)) assert.equal(loaded[key], value);
    await owner.run(session => session.createCharacter(card("Other usable card")));
    assert.equal((await owner.run(session => session.listCharacters())).length, 2);
    await owner.run(session => session.updateCharacter({ ...loaded, chatModelBindingMode: "FOLLOW_GLOBAL", chatProviderId: null, chatModelId: null }));
    const reopened = await open(disk);
    assert.equal((await reopened.run(session => session.getCharacter("default"))).chatModelBindingMode, "FOLLOW_GLOBAL");
  }
});

/** Existing Build 26 records must recover on upgrade even when no legacy migration remains pending. */
test("already migrated partial characters read with defaults without startup repair writes", async t => {
  const disk = await createDiskHarness(t), owner = await open(disk);
  const original = plain((await owner.listCharacters())[0]);
  disk.storage.inspectPreferences("cards", values => {
    const card = values["record_" + original.id];
    delete card.createdAt; card.updatedAt = -1; delete card.themeConfigId;
    delete card.description; delete card.attachedTagIds;
    card.toolAccessConfig = { allowedPackages: ["retained-package"] };
  });
  const reopened = await open(disk), card = plain(await reopened.getCharacter(original.id));
  assert.equal(card.id, original.id); assert.equal(card.name, original.name);
  assert.equal(card.characterSetting, original.characterSetting);
  assert.equal(card.createdAt, 0); assert.equal(card.updatedAt, 0);
  assert.equal(card.themeConfigId, null); assert.equal(card.description, "");
  assert.deepEqual(card.attachedTagIds, []);
  assert.equal(card.toolAccessConfig.enabled, false);
  assert.deepEqual(card.toolAccessConfig.allowedPackages, ["retained-package"]);
  assert.deepEqual(plain((await reopened.readSidebarDirectory()).cards), [card]);
  assert.equal(disk.storage.inspectPreferences("cards", values => values["record_" + original.id].createdAt), undefined);
  await reopened.run(session => session.updateCharacter({ ...card, description: "保存修改" }));
  assert.equal(disk.storage.inspectPreferences("cards", values => values["record_" + original.id].createdAt), 0);
  const before = disk.stateBytes(); disk.clearCalls(); await open(disk);
  assert.deepEqual(disk.stateBytes(), before);
  assert.equal(disk.calls.filter(call => call.method === "storage.preferences.edit").length, 0);
});
