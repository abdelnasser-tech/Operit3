import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./fixtures.mjs";
import { loadModule, plain } from "./runtime.mjs";

const domain = loadModule("src/domain.ts");
const serialization = loadModule("src/serialization.ts");

/** Verifies full-record input retains every binding field rather than CLI-editable projections. */
test("complete character provider input retains TTS mounts tool policy and timestamps", () => {
  const values = fixture().snapshot.cards[1];
  Object.assign(values, { avatarUri: "vfs:/avatar.png", ttsConfigId: "tts-one", chatModelBindingMode: "FIXED_MODEL", chatModelId: "qwen-plus", chatProviderId: "provider-one", otherContentVoice: "语音内容", advancedCustomPrompt: "完整 prompt", marks: "完整备注" });
  values.sharedMemoryMounts = [{ sharedMemoryId: "shared-main", readable: true, writable: false }];
  values.toolAccessConfig = { enabled: true, allowedBuiltinTools: ["builtin"], allowedPackages: ["package"], allowedSkills: ["skill"], allowedMcpServers: ["mcp"] };
  const payload = { values };
  assert.deepEqual(plain(domain.parseDomainPayload("character.create", payload)), payload);
  const { id, ...changes } = values;
  assert.deepEqual(plain(domain.parseDomainPayload("character.update", { id, changes })), { id, changes });
});

/** Verifies an incomplete character record completes its tool policy from the draft defaults. */
test("incomplete character records complete tool policy from the draft defaults", () => {
  const incompleteCard = fixture().snapshot.cards[1]; delete incompleteCard.toolAccessConfig;
  const completedCard = loadModule("src/drafts.ts").readCharacter(incompleteCard);
  assert.deepEqual(plain(completedCard.toolAccessConfig), plain(loadModule("src/drafts.ts").createCharacterDraft().toolAccessConfig));
});

/** Verifies native export/import preserves the complete plugin record while resetting only new identity. */
test("Operit import and export are pure domain operations with complete binding records", () => {
  const data = fixture(), record = data.snapshot.cards[1];
  record.ttsConfigId = "tts-one";
  record.sharedMemoryMounts = [{ sharedMemoryId: "shared-main", readable: true, writable: true }];
  record.toolAccessConfig.allowedPackages = ["fixture-package"];
  const exported = serialization.encodeCharacterExport(record, "operit", data.snapshot.tags);
  assert.deepEqual(JSON.parse(exported), record);
  const plan = serialization.decodeCharacterImport(exported, "operit", data.snapshot.tags);
  assert.deepEqual(plain(plan.card), { ...record, id: "", createdAt: 0, updatedAt: 0 });
  assert.deepEqual(plain(plan.tagChanges), { created: [], updated: [], deleted: [] });
  assert.throws(() => serialization.decodeCharacterImport("{", "operit", data.snapshot.tags), { name: "SyntaxError" });
});

/** Verifies imported tag edits remain staged data and never publish mutations during decode. */
test("Tavern tag import produces staged changes without a host or command executor", () => {
  const data = fixture();
  const content = JSON.stringify({ spec: "chara_card_v2", spec_version: "2.0", data: { name: "新角色", description: "描述", personality: "性格", first_mes: "你好", system_prompt: "设定", post_history_instructions: "提示", scenario: "场景", mes_example: "示例", creator_notes: "备注", avatar: "", alternate_greetings: [], tags: [], character_book: { entries: [{ keys: ["旅行"], content: "测试世界书内容", enabled: true, insertion_order: 0 }] }, extensions: {} } });
  const result = serialization.decodeCharacterImport(content, "tavern", data.snapshot.tags);
  assert.ok(result.tagChanges.created.length > 0);
  const stagedIds = result.tagChanges.created.map(
    /** Collects only identities generated for unsaved tag drafts. */
    draft => draft.draftId,
  );
  for (const id of result.card.attachedTagIds) assert.ok(stagedIds.indexOf(id) >= 0);
  assert.deepEqual(plain(data.snapshot.tags), fixture().snapshot.tags);
});

/** Verifies invalid payloads never coerce values or return empty successful results. */
test("domain validation rejects malformed scores owners and unsupported input fields", () => {
  assert.throws(() => domain.parseDomainPayload("memory.link.create", { ownerKey: "shared:shared-main", sourceTitle: "A", targetTitle: "B", linkType: "related", weight: 2, description: "" }), /between 0 and 1/);
  assert.throws(() => domain.parseDomainPayload("memory.searchWithOptions", { ownerKey: "shared:global", query: " ", folderPath: null, relevanceThreshold: 0, createdAtStartMs: null, createdAtEndMs: null }), /must not be blank/);
  assert.throws(() => domain.parseDomainPayload("memory.chunks", { ownerKey: "shared:global", memoryId: "memory-id", query: "", count: 5 }), /must not be blank/);
  assert.throws(() => domain.parseDomainPayload("memory.chunks", { ownerKey: "shared:global", memoryId: "memory-id", query: "word", count: -1 }), /must not be negative/);
  assert.throws(() => domain.parseDomainPayload("memory.settings.write", { ownerKey: "shared:shared-main", settings: { ...fixture().settings, profileAutoUpdateEnabled: "true" } }), /boolean/);
  assert.throws(() => domain.parseDomainPayload("character.list", { unexpected: true }), /unexpected|unknown|unsupported/i);
  assert.throws(() => domain.jsonValue({ result: undefined }), /JSON object/);
});

/** Injects only a rejected dependency; it supplies no successful host, record, or production adapter. */
test("service dependency failures propagate unchanged instead of becoming empty snapshots", async () => {
  const api = loadModule("src/operations.ts"), failure = new Error("PERSISTENCE_NOT_CONNECTED_TEST"), reads = [];
  const rejected = new Proxy({}, {
    /** Rejects every explicitly requested catalog read with the same original failure. */
    get(_target, method) {
      return async () => { reads.push(String(method)); throw failure; };
    },
  });
  await assert.rejects(api.snapshot(rejected),
    /** Requires error identity preservation, not a new success-shaped wrapper. */
    error => error === failure,
  );
  assert.ok(reads.length > 0);
});
