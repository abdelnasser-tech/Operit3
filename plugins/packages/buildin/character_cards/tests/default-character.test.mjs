import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { loadModule, plain } from "./runtime.mjs";
const state = loadModule("src/storage/state.ts");

test("the installation card retains the Operit template and exact packaged avatar", async () => {
  const card = state.createInstalledCharacter(123);
  assert.match(card.id, /^[0-9a-f-]{36}$/); assert.equal(card.name, "Operit");
  assert.equal(Object.hasOwn(card, "isDefault"), false);
  assert.equal(card.description, "System default character card");
  assert.equal(card.characterSetting, "You are Operit, a versatile AI assistant built to handle any task the user brings.");
  assert.equal(card.otherContentChat, "Keep a helpful tone and communicate limits clearly.");
  assert.match(card.otherContentVoice, /^1\. Identity anchor\n/);
  assert.match(card.otherContentVoice, /Outputting a long monologue in one go \(stop or interact after more than three sentences\)$/);
  assert.equal(card.openingStatement, ""); assert.equal(card.avatarUri, null);
  assert.deepEqual(plain(card.attachedTagIds), []);
  const resource = await readFile(new URL("../resources/operit-avatar.png", import.meta.url));
  assert.equal(createHash("sha256").update(resource).digest("hex"), "29d737505e8322e75fdda1bf24b15377208019dd5a7dd60623cecc0b0056fda9");
});

test("initial state installs the template card as an ordinary card", () => {
  const initial = state.createInitialState(123);
  assert.equal(initial.cards[0].name, "Operit");
  assert.deepEqual(plain(initial.active), { CharacterCard: { id: initial.cards[0].id } });
  assert.equal(Object.hasOwn(initial, "owners"), false);
  assert.equal(state.decodeCharacterState, undefined);
});

test("avatar import validates picker bytes without accessing the source file or terminal", async () => {
  const source = loadModule("src/image-source.ts");
  const image = await readFile(new URL("../resources/operit-avatar.png", import.meta.url));
  const file = { size: image.length, contentBase64: image.toString("base64") };
  assert.equal(source.readAvatarImport(file), file.contentBase64);
  assert.equal(source.readAvatarImport(file), file.contentBase64);
  assert.throws(() => source.readAvatarImport({ size: 5 }), /Picker did not return avatar image content/);
  assert.throws(() => source.readAvatarImport({ ...file, size: file.size + 1 }), /Avatar image content is incomplete/);
  assert.throws(() => source.readAvatarImport({ ...file, size: 8 * 1024 * 1024 + 1 }), /Avatar image cannot exceed 8 MB/);
  assert.throws(() => source.readAvatarImport({ size: 4, contentBase64: "dGV4dA==" }), /Please select a PNG, JPEG, GIF, WebP, or BMP image/);
});
