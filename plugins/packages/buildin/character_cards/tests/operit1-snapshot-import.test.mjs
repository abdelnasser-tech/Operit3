import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createDiskHarness } from "./disk-files.mjs";
import { loadModule } from "./runtime.mjs";

/** Exercises production repository reads against character records emitted from the supplied snapshot. Memory records now live in Memory Base. */
test("real Operit1 snapshot opens in the character plugin", { skip: !process.env.OPERIT1_DIAGNOSTIC_PLUGIN }, async t => {
  const source = process.env.OPERIT1_DIAGNOSTIC_PLUGIN;
  const disk = await createDiskHarness(t);
  let cardCount = 0;
  for (const name of ["cards", "groups", "tags", "conversationGroups", "meta", "chats"]) {
    const values = JSON.parse(await readFile(source + "/" + name + ".preferences.json", "utf8"));
    if (name === "cards") cardCount = Object.keys(values).filter(key => key.startsWith("record_")).length;
    await writeFile(disk.directory + "/" + name + ".preferences.json", JSON.stringify(Object.fromEntries(Object.entries(values).filter(([key]) => !key.startsWith("__operit_") || key === "__operit_preferences_schema_version"))));
  }
  const repository = await loadModule("src/storage/database.ts", disk.globals).DatabaseCharacterRepository.open();
  assert.equal((await repository.listCharacters()).length, cardCount);
  const state = disk.readState();
  assert.equal(state.cards.length, cardCount);
});
