import assert from "node:assert/strict";
import test from "node:test";
import { createDiskHarness } from "./disk-files.mjs";
import { loadModule, plain } from "./runtime.mjs";

/** Installs an explicit in-test Memory Base: the global library, created libraries, per-owner USER.md text, settings and live global preferences. */
function installMemoryBase(disk) {
  const stores = [{ id: "global", name: "Memory", createdAt: 0, updatedAt: 0 }];
  const users = new Map([["shared:global", ""]]);
  const preferences = { userDescriptionEnabled: true, autoUpdateEnabled: true };
  const settings = { autoSaveIntervalMinutes: 5, nextAutoSaveRunAtMs: 0, memoryExtractionCustomRules: "", profileAutoUpdateEnabled: true, profileAutoUpdateLocked: false, cloudEmbeddingEnabled: false, cloudEmbeddingEndpoint: "", cloudEmbeddingApiKey: "", cloudEmbeddingModel: "", cloudEmbeddingBatchSize: 20, rebuildWindowMessageCount: 32 };
  const searchConfig = { scoreMode: "BALANCED", keywordWeight: 10, tagWeight: 0, vectorWeight: 0, edgeWeight: 0.4 };
  let created = 0;
  disk.setDependencyHandler("com.operit.memory_base", (operation, payload) => {
    switch (operation) {
      case "snapshot": return { memoryOwnerKeys: stores.map(store => "shared:" + store.id), stores: stores.map(store => ({ ...store })), memoryPreferences: { ...preferences }, memoryRecall: { enabled: true, limit: 3, allowRepeated: false } };
      case "memory.shared.list": return stores.map(store => ({ ...store }));
      case "memory.shared.create": { const store = { id: "store-" + (++created), name: payload.name, createdAt: 0, updatedAt: 0 }; stores.push(store); users.set("shared:" + store.id, ""); return { ...store }; }
      case "memory.user.read": return { ownerKey: payload.ownerKey, content: users.get(payload.ownerKey) ?? "" };
      case "memory.user.write": users.set(payload.ownerKey, payload.content); return { ownerKey: payload.ownerKey, contentLength: payload.content.length, updated: true };
      case "memory.user.path": return { ownerKey: payload.ownerKey, path: "memory/" + encodeURIComponent(payload.ownerKey) + "/USER.md" };
      case "memory.settings.read": return { ...settings };
      case "memory.searchConfig.read": return { ...searchConfig };
      default: throw new Error("Test Memory Base has no handler for " + operation);
    }
  });
  return { stores, users, preferences, settings, searchConfig };
}

/** Supplies Core metadata only; plugin binding and snapshot behavior runs against real disk preferences. */
async function environment(t, count = 3) {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" }), chats = new Map(), messages = new Map(), calls = [];
  installMemoryBase(disk);
  for (let index = 0; index < count; index++) {
    const id = "chat-" + index;
    chats.set(id, { id, title: id, messageCount: 0, createdAt: "1700000000000", updatedAt: String(1700000000000 + index), isCurrent: false, inputTokens: 0, outputTokens: 0 });
  }
  const chat = {
    /** Validates an explicitly existing Core identity for binding submissions. */
    async findChat(options) {
      calls.push({ method: "findChat", options: plain(options) });
      const record = chats.get(options.query);
      if (record === undefined) throw new Error("Core chat missing");
      return { matchedCount: 1, chat: plain(record) };
    },
    async listAll() {
      calls.push({ method: "listAll" });
      return { totalCount: chats.size, currentChatId: null, chats: [...chats.values()].map(plain) };
    },
    /** Returns exactly the requested bounded batch without any plugin-owned business data. */
    async listChats(options) {
      calls.push({ method: "listChats", options: plain(options) });
      assert.ok(options.chat_ids.length <= 200);
      const found = options.chat_ids.filter(id => chats.has(id)).map(id => plain(chats.get(id)));
      return { totalCount: found.length, currentChatId: null, chats: found };
    },
    /** Serves the stored inclusive range so orphan checks can match real message revisions. */
    async getMessagesRange(chatId, options) {
      calls.push({ method: "getMessagesRange", options: plain(options) });
      const list = messages.get(chatId) ?? [];
      return { chatId, order: "asc", start: options.start, end: options.end, limit: options.end - options.start + 1, messages: list.slice(options.start, options.end + 1).map(plain) };
    },
  };
  const globals = { ...disk.globals, Tools: { Files: disk.files, Storage: disk.storage, Chat: chat } };
  const repository = await loadModule("src/storage/database.ts", globals).DatabaseCharacterRepository.open();
  const service = loadModule("src/service-runtime.ts", globals).createCharacterCardsService(repository);
  const storage = repository.chatBindings;
  return { disk, chats, messages, calls, repository, service, storage };
}

/** Binding CRUD persists in preferences independently of character configuration. */
test("binding CRUD persists in preferences", async t => {
  const h = await environment(t);
  const role = await h.service.dispatchDomain("character.create", { values: { name: "Bound role" } });
  const binding = { chatId: "chat-0", selection: "card:" + role.id };
  assert.deepEqual(plain(await h.service.dispatchDomain("chat.configuration.binding.write", binding)), binding);
  assert.deepEqual(plain(await h.storage.readChatBinding("chat-0")), binding);
  assert.deepEqual(plain(await h.storage.deleteChatBinding("chat-0")), { chatId: "chat-0", deleted: true });
  assert.equal(await h.storage.findChatBinding("chat-0"), null);
  assert.deepEqual(plain(await h.service.dispatchDomain("character.delete", { id: role.id })), { id: role.id, deleted: true });
  h.disk.storage.inspectPreferences("chats", values => assert.equal(Object.keys(values).filter(key => key.startsWith("binding_")).length, 0));
});

test("425 bound chats are read from one preference snapshot through bindingsForChats", async t => {
  const h = await environment(t, 425), database = await h.disk.storage.dataStore.open({ path: h.disk.directory + "/chats.preferences.json" });
  await database.edit(preferences => { for (const key of h.chats.keys()) preferences.set("binding_" + key, { version: 1, selection: "card:default" }); });
  t.after(() => database.close());
  h.disk.clearCalls();
  const bindings = await h.storage.bindingsForChats([...h.chats.keys()]);
  assert.equal(bindings.size, 425);
  assert.equal(bindings.get("chat-424"), "card:default");
  assert.equal(bindings.get("chat-0"), "card:default");
  assert.equal((await h.storage.listChatBindings()).length, 425);
  h.chats.delete("chat-0");
  assert.equal((await h.storage.bindingsForChats(["chat-0"])).size, 1, "A binding persists in character storage even when its host chat is gone; listing missing chats is Memory Base work");
});

test("deleting a dangling binding keeps the rest", async t => {
  const h = await environment(t, 3), database = await h.disk.storage.dataStore.open({ path: h.disk.directory + "/chats.preferences.json" });
  t.after(() => database.close());
  await database.edit(preferences => {
    for (const key of h.chats.keys()) preferences.set("binding_" + key, { version: 1, selection: "card:default" });
  });
  h.chats.delete("chat-1");
  assert.deepEqual(plain(await h.storage.deleteChatBinding("chat-1")), { chatId: "chat-1", deleted: true });
  assert.equal(await h.storage.findChatBinding("chat-1"), null);
  assert.deepEqual(plain(await h.storage.findChatBinding("chat-0")), { chatId: "chat-0", selection: "card:default" });
  assert.deepEqual(plain(await h.storage.deleteChatBinding("chat-1")), { chatId: "chat-1", deleted: false });
});

test("group and writable mount ownership is filtered through relation tables", async t => {
  const h = await environment(t);
  const store = await h.service.dispatchDomain("memory.shared.create", { name: "Shared" });
  const role = await h.service.dispatchDomain("character.create", { values: { name: "Mounted role", sharedMemoryMounts: [{ sharedMemoryId: store.id, readable: true, writable: false }] } });
  const group = await h.service.dispatchDomain("group.create", { values: { name: "Group", members: [{ characterCardId: role.id, orderIndex: 0 }] } });
  await h.storage.writeChatBinding({ chatId: "chat-1", selection: "group:" + group.id });
  assert.deepEqual(plain(await h.storage.chatsForMemoryOwner("shared:" + store.id)), []);
  await h.service.dispatchDomain("character.update", { id: role.id, changes: { sharedMemoryMounts: [{ sharedMemoryId: store.id, readable: true, writable: true }] } });
  assert.deepEqual(plain(await h.storage.chatsForMemoryOwner("shared:" + store.id)), ["chat-1"]);
  assert.deepEqual(plain(await h.storage.chatsForMemoryOwner("shared:global")), ["chat-1"]);
});

test("message author reads have no configuration storage and never write SQL", async t => {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" });
  let extension = { participantId: "default" };
  const storage = loadModule("src/chat-storage.ts", { ...disk.globals, Tools: { ...disk.globals.Tools, Chat: { async readExtension() { return { extension }; } } } });
  assert.equal(await storage.readMessageAuthor("chat-1", 10, 0), "default");
  assert.equal(disk.calls.length, 0);
  assert.equal(storage.storeSnapshot, undefined); assert.equal(storage.readStoredSnapshot, undefined);
  extension = { participantId: "default", profile: { introPrompt: "forbidden" } };
  await assert.rejects(() => storage.readMessageAuthor("chat-1", 10, 0), /Invalid message author identity/);
  extension = null;
  assert.equal(await storage.readMessageAuthor("chat-1", 10, 0), null);
});

test("draft commit is atomic and a stale edit publishes neither the new draft nor the deletion", async t => {
  const h = await environment(t), binding = { chatId: "chat-0", selection: "card:default" };
  await h.storage.prepareChatBinding(binding);
  assert.equal(await h.storage.findChatBinding(binding.chatId), null);
  await h.storage.commitDraftBinding(binding.chatId);
  assert.deepEqual(plain(await h.storage.readChatBinding(binding.chatId)), binding);
  const database = await h.disk.storage.dataStore.open({ path: h.disk.directory + "/chats.preferences.json" });
  t.after(() => database.close());
  let entered, release;
  const ready = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { release = resolve; });
  const pending = database.edit(async preferences => {
    preferences.set("draft_other", { version: 1, selection: binding.selection });
    entered(); await gate;
    preferences.remove("binding_" + binding.chatId);
  });
  await ready;
  const other = await h.disk.storage.dataStore.open({ path: h.disk.directory + "/chats.preferences.json" });
  await other.edit(preferences => { preferences.set("binding_" + binding.chatId, { version: 1, selection: "model:chat" }); });
  release(); await assert.rejects(pending, /edit conflict/); await other.close();
  assert.equal((await database.data()).get("draft_other"), undefined);
  await h.storage.prepareChatBinding({ ...binding, chatId: "aborted" });
  await h.storage.abortDraftBinding("aborted");
  assert.equal((await database.data()).get("draft_aborted"), undefined);
});

test("memory settings and USER reads are forwarded to Memory Base and never query character disk bodies", async t => {
  const h = await environment(t);
  h.disk.clearCalls();
  assert.deepEqual(plain(await h.service.dispatchDomain("memory.settings.read", { ownerKey: "shared:global" })), { autoSaveIntervalMinutes: 5, nextAutoSaveRunAtMs: 0, memoryExtractionCustomRules: "", profileAutoUpdateEnabled: true, profileAutoUpdateLocked: false, cloudEmbeddingEnabled: false, cloudEmbeddingEndpoint: "", cloudEmbeddingApiKey: "", cloudEmbeddingModel: "", cloudEmbeddingBatchSize: 20, rebuildWindowMessageCount: 32 });
  assert.deepEqual(plain(await h.service.dispatchDomain("memory.searchConfig.read", { ownerKey: "shared:global" })), { scoreMode: "BALANCED", keywordWeight: 10, tagWeight: 0, vectorWeight: 0, edgeWeight: 0.4 });
  assert.deepEqual(plain(await h.service.dispatchDomain("memory.user.read", { ownerKey: "shared:global" })), { ownerKey: "shared:global", content: "" });
  assert.deepEqual(plain(await h.service.dispatchDomain("memory.user.path", { ownerKey: "shared:global" })), { ownerKey: "shared:global", path: "memory/shared%3Aglobal/USER.md" });
  const queries = h.disk.calls.filter(call => call.method === "storage.get");
  assert.equal(queries.length, 0);
  assert.equal(queries.some(call => ["memories", "embeddings", "candidates"].includes(call.args[0])), false);
  h.disk.clearCalls();
  assert.deepEqual(plain(await h.service.readMemoryPreferences()), { userDescriptionEnabled: true, autoUpdateEnabled: true });
  const flagQueries = h.disk.calls.filter(call => call.method === "storage.preferences.data");
  assert.equal(flagQueries.length, 0, "Global memory preferences now come from the Memory Base snapshot, not character disk");
});


test("batch binding catalog includes every bound and unbound host conversation using one preference snapshot", async t => {
  const h = await environment(t, 525);
  await h.storage.writeChatBinding({ chatId: "chat-1", selection: "card:default" });
  await h.storage.writeChatBinding({ chatId: "chat-2", selection: "model:chat" });
  h.disk.clearCalls();
  const rows = plain(await h.service.dispatch({ action: "listBindableChats" }));
  assert.equal(rows.length, 525);
  assert.equal(rows.find(chat => chat.id === "chat-0").selection, null);
  assert.equal(rows.find(chat => chat.id === "chat-1").selection, "card:default");
  assert.equal(rows.find(chat => chat.id === "chat-2").selection, "model:chat");
  assert.equal(rows[0].id, "chat-524");
  assert.deepEqual(h.calls.map(call => call.method), ["listAll"]);
  const reads = h.disk.calls.filter(call => call.method === "storage.preferences.data" && call.args[0].endsWith("/chats.preferences.json"));
  assert.equal(reads.length, 1);
  assert.equal(h.disk.calls.some(call => call.method === "storage.query"), false);
  assert.equal(h.disk.calls.filter(call => call.method === "storage.transaction").length, 0);
});


test("batch picker rejects duplicate histories and binds through the existing validated service", async t => {
  const h = await environment(t);
  const role = await h.service.dispatchDomain("character.create", { values: { name: "Batch target role" } });
  for (const chatId of ["chat-0", "chat-1"]) {
    assert.deepEqual(plain(await h.service.dispatch({ action: "writeChatBinding", chatId, selection: "card:" + role.id })), { chatId, selection: "card:" + role.id });
  }
  await assert.rejects(h.service.dispatch({ action: "writeChatBinding", chatId: "missing-chat", selection: "card:" + role.id }), /missing/);
  const rows = plain(await h.service.dispatch({ action: "listBindableChats" }));
  assert.equal(rows.filter(row => row.selection === "card:" + role.id).length, 2);
  assert.equal(rows.find(row => row.id === "chat-2").selection, null);
  h.chats.set("chat-2", h.chats.get("chat-0"));
  await assert.rejects(h.service.dispatch({ action: "listBindableChats" }), /Chat list contains duplicate records/);
});
