import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadModule } from "./runtime.mjs";

/** Real disk Files boundary for the space migration, mirroring the host result shapes. */
function files() {
  return {
    async exists(file) {
      try {
        const entry = await stat(file);
        return { path: file, exists: true, isDirectory: entry.isDirectory(), size: entry.size };
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        return { path: file, exists: false, isDirectory: false, size: 0 };
      }
    },
    async list(directory) {
      const entries = await readdir(directory, { withFileTypes: true });
      return { path: directory, entries: entries.map(entry => ({ name: entry.name, isDirectory: entry.isDirectory() })) };
    },
    async mkdir(directory, createParents = false) {
      await mkdir(directory, { recursive: createParents });
      return { operation: "mkdir", path: directory, successful: true, details: "created" };
    },
    async copy(source, destination, recursive = false) {
      if (recursive) throw new Error("migration must copy files explicitly");
      await writeFile(destination, await readFile(source));
      return { operation: "copy", path: destination, successful: true, details: "copied" };
    },
  };
}

/** Builds the two space directories with pre-split memory data in character_cards. */
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "memory-migrate-space-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = path.join(root, "com.operit.character_cards");
  const target = path.join(root, "com.operit.memory_base");
  await mkdir(path.join(source, "owners", "shared%3Aglobal"), { recursive: true });
  await mkdir(target, { recursive: true });
  await writeFile(path.join(source, "memory.sqlite"), "pre-split database");
  await writeFile(path.join(source, "stores.preferences.json"), "pre-split stores");
  await writeFile(path.join(source, "meta.preferences.json"), "pre-split meta");
  await writeFile(path.join(source, "owners", "shared%3Aglobal", "USER.md"), "remember this user");
  const migrate = loadModule("src/storage/migrate-space.ts", { Tools: { Files: files() } })
    .migrateCharacterCardsSpace;
  return { source, target, migrate: () => migrate(target.replaceAll("\\", "/")) };
}

test("a complete pre-split space copies database, stores, meta, and USER.md, leaving the source intact", async t => {
  const { source, target, migrate } = await fixture(t);
  await migrate();
  assert.equal(await readFile(path.join(target, "memory.sqlite"), "utf8"), "pre-split database");
  assert.equal(await readFile(path.join(target, "stores.preferences.json"), "utf8"), "pre-split stores");
  assert.equal(await readFile(path.join(target, "meta.preferences.json"), "utf8"), "pre-split meta");
  assert.equal(await readFile(path.join(target, "owners", "shared%3Aglobal", "USER.md"), "utf8"), "remember this user");
  assert.equal(await readFile(path.join(source, "memory.sqlite"), "utf8"), "pre-split database");
  assert.equal(await readFile(path.join(source, "owners", "shared%3Aglobal", "USER.md"), "utf8"), "remember this user");
});

test("an interrupted copy that only landed the database still receives stores, meta, and USER.md", async t => {
  const { target, migrate } = await fixture(t);
  await writeFile(path.join(target, "memory.sqlite"), "copied database");
  await migrate();
  assert.equal(await readFile(path.join(target, "memory.sqlite"), "utf8"), "copied database");
  assert.equal(await readFile(path.join(target, "stores.preferences.json"), "utf8"), "pre-split stores");
  assert.equal(await readFile(path.join(target, "meta.preferences.json"), "utf8"), "pre-split meta");
  assert.equal(await readFile(path.join(target, "owners", "shared%3Aglobal", "USER.md"), "utf8"), "remember this user");
});

test("a partial owners copy merges missing USER.md files without overwriting existing ones", async t => {
  const { source, target, migrate } = await fixture(t);
  await mkdir(path.join(source, "owners", "shared%3Aother"), { recursive: true });
  await writeFile(path.join(source, "owners", "shared%3Aother", "USER.md"), "other user");
  await mkdir(path.join(target, "owners", "shared%3Aglobal"), { recursive: true });
  await writeFile(path.join(target, "owners", "shared%3Aglobal", "USER.md"), "edited after migration");
  await writeFile(path.join(target, "memory.sqlite"), "copied database");
  await writeFile(path.join(target, "stores.preferences.json"), "current stores");
  await writeFile(path.join(target, "meta.preferences.json"), "current meta");
  await migrate();
  assert.equal(await readFile(path.join(target, "owners", "shared%3Aglobal", "USER.md"), "utf8"), "edited after migration");
  assert.equal(await readFile(path.join(target, "owners", "shared%3Aother", "USER.md"), "utf8"), "other user");
  assert.equal(await readFile(path.join(target, "stores.preferences.json"), "utf8"), "current stores");
});

test("no pre-split database means no copy and no error", async t => {
  const { source, target, migrate } = await fixture(t);
  await rm(path.join(source, "memory.sqlite"));
  await migrate();
  assert.deepEqual(await readdir(target), []);
});
