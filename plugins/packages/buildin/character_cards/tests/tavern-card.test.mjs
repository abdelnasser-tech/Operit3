import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./fixtures.mjs";
import { loadModule, plain } from "./runtime.mjs";

const png = loadModule("src/tavern-png.ts");
const serialization = loadModule("src/serialization.ts");

/** Builds one PNG chunk with a zero CRC, as several card editors emit. */
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  return out;
}

function textChunk(keyword, text) {
  return chunk("tEXt", Buffer.concat([Buffer.from(keyword, "latin1"), Buffer.from([0]), Buffer.from(text, "latin1")]));
}

function makePng(chunks) {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", Buffer.alloc(13)),
    ...chunks,
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function cardJson(name) {
  return JSON.stringify({
    spec: "chara_card_v2", spec_version: "2.0",
    data: { name, description: "d", personality: "", first_mes: "hi", avatar: "", mes_example: "", scenario: "", creator_notes: "", system_prompt: "", post_history_instructions: "", alternate_greetings: [], tags: [], creator: "", character_version: "", character_book: null, extensions: {} },
  });
}

test("Tavern PNG tEXt chara chunk extracts base64 UTF-8 card JSON", () => {
  const json = cardJson("旅行者");
  const bytes = makePng([textChunk("chara", Buffer.from(json, "utf8").toString("base64"))]);
  assert.equal(png.extractTavernCardJson(new Uint8Array(bytes)), json);
  assert.equal(png.isPngBytes(new Uint8Array(bytes)), true);
});

test("Tavern PNG ccv3 chunk wins over chara, plain JSON payload also works", () => {
  const v2 = cardJson("V2");
  const v3 = cardJson("V3");
  const bytes = makePng([
    textChunk("chara", Buffer.from(v2, "utf8").toString("base64")),
    textChunk("ccv3", v3),
  ]);
  assert.equal(png.extractTavernCardJson(new Uint8Array(bytes)), v3);
});

test("Tavern PNG uncompressed iTXt chunk extracts card JSON", () => {
  const json = cardJson("ITXT");
  const data = Buffer.concat([
    Buffer.from("chara", "latin1"), Buffer.from([0, 0, 0]),
    Buffer.from("en", "latin1"), Buffer.from([0]),
    Buffer.from("chara", "latin1"), Buffer.from([0]),
    Buffer.from(Buffer.from(json, "utf8").toString("base64"), "latin1"),
  ]);
  assert.equal(png.extractTavernCardJson(new Uint8Array(makePng([chunk("iTXt", data)]))), json);
});

test("Tavern PNG errors name the exact problem", () => {
  assert.throws(() => png.extractTavernCardJson(new Uint8Array(Buffer.from("not a png"))), /Not a PNG/);
  assert.throws(() => png.extractTavernCardJson(new Uint8Array(makePng([]))), /no Tavern character card chunk/);
  const compressed = makePng([chunk("zTXt", Buffer.concat([Buffer.from("chara", "latin1"), Buffer.from([0, 0, 1, 2, 3])]))]);
  assert.throws(() => png.extractTavernCardJson(new Uint8Array(compressed)), /compressed/);
});

test("Tavern import accepts PNG as data URL and raw base64", () => {
  const json = cardJson("Png Import");
  const bytes = makePng([textChunk("chara", Buffer.from(json, "utf8").toString("base64"))]);
  const base64 = bytes.toString("base64");
  assert.ok(base64.startsWith("iVBORw0KGgo"));
  for (const content of [base64, `data:image/png;base64,${base64}`]) {
    const plan = serialization.decodeCharacterImport(content, "tavern", []);
    assert.equal(plan.card.name, "Png Import");
    assert.equal(plan.card.openingStatement, "hi");
  }
  // JSON imports are untouched by PNG detection.
  assert.equal(serialization.decodeCharacterImport(json, "tavern", []).card.name, "Png Import");
});

test("Tavern export writes attached tags as character_book entries, not null", () => {
  const data = fixture();
  const card = data.snapshot.cards[1];
  const exported = JSON.parse(serialization.encodeCharacterExport(card, "tavern", data.snapshot.tags));
  assert.equal(exported.data.character_book.name, `${card.name} lorebook`);
  assert.equal(exported.data.character_book.entries.length, 2);
  const [first, second] = exported.data.character_book.entries;
  assert.deepEqual(first.keys, ["友好"]);
  assert.equal(first.content, "使用友好的语言。");
  assert.equal(first.constant, true);
  assert.equal(first.enabled, true);
  assert.equal(first.insertion_order, 0);
  assert.equal(first.extensions.operit_tag_id, "tag-persona");
  assert.equal(second.content, "帮助规划旅行。");
  assert.equal(second.insertion_order, 1);
});

test("Tavern export character_book is null only with no tag content", () => {
  const data = fixture();
  const card = { ...data.snapshot.cards[0], attachedTagIds: [] };
  const exported = JSON.parse(serialization.encodeCharacterExport(card, "tavern", data.snapshot.tags));
  assert.equal(exported.data.character_book, null);
});

test("Reimporting a Tavern export does not duplicate tags through character_book", () => {
  const data = fixture();
  const card = data.snapshot.cards[1];
  const exported = serialization.encodeCharacterExport(card, "tavern", data.snapshot.tags);
  const plan = serialization.decodeCharacterImport(exported, "tavern", []);
  const stagedContents = plain(plan.tagChanges.created).map(draft => draft.values.promptContent);
  assert.deepEqual(stagedContents.sort(), ["使用友好的语言。", "帮助规划旅行。"].sort());
  assert.equal(plan.card.attachedTagIds.length, 2);
});
