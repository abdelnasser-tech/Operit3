import type { CharacterStorage } from "./preferences";
import { recordPrefix } from "./preferences";
import { storedValue } from "./records";
import { DatabaseMemoryRepository } from "./memory-repository";
import { createMemorySpace, userDocumentPath } from "./state";
import { GLOBAL_MEMORY_OWNER_KEY, GLOBAL_MEMORY_STORE_ID, GLOBAL_MEMORY_STORE_NAME } from "../model";
import type { MemorySpace } from "../model";

export interface GlobalMemoryMigrationReport {
  migratedOwners: string[];
  newMemories: number;
  skippedMemories: number;
  newLinks: number;
  adoptedUserDocuments: string[];
  skippedUserDocuments: string[];
}

/** Reads one owner USER.md file, returning an empty document when it was never materialized. */
async function readUserDocument(directory: string, ownerKey: string): Promise<string> {
  const path = directory + "/" + userDocumentPath(ownerKey);
  if (!(await Tools.Files.exists(path)).exists) return "";
  const document = await Tools.Files.read(path);
  if (typeof document.content !== "string") throw new Error("USER.md content is not text: " + ownerKey);
  return document.content;
}

/** Writes one owner USER.md file, creating its directory first. */
async function writeUserDocument(directory: string, ownerKey: string, content: string): Promise<void> {
  const path = directory + "/" + userDocumentPath(ownerKey);
  const created = await Tools.Files.mkdir(path.slice(0, path.lastIndexOf("/")), true);
  if (!created.successful) throw new Error(created.details);
  const { operation } = await Tools.Files.write(path, content, false);
  if (!operation.successful) throw new Error(operation.details);
}

/**
 * Moves every per-character memory library into the one shared library, then
 * removes the emptied character owner rows. A second run is a no-op: merged
 * memories are skipped by UUID, and removed owners are not found again. Source
 * USER.md files are adopted only into an empty shared document; otherwise the
 * source file is left on disk untouched and reported as skipped.
 */
export async function migrateCharacterMemoriesToGlobalLibrary(storage: CharacterStorage, directory: string): Promise<GlobalMemoryMigrationReport> {
  const report: GlobalMemoryMigrationReport = { migratedOwners: [], newMemories: 0, skippedMemories: 0, newLinks: 0, adoptedUserDocuments: [], skippedUserDocuments: [] };
  const now = Date.now();
  const stores = await storage.configuration.stores.data();
  if (!stores.entries().some(([key]) => key === recordPrefix + GLOBAL_MEMORY_STORE_ID)) {
    await storage.configuration.stores.edit(preferences => {
      preferences.set(recordPrefix + GLOBAL_MEMORY_STORE_ID, storedValue({ id: GLOBAL_MEMORY_STORE_ID, name: GLOBAL_MEMORY_STORE_NAME, createdAt: now, updatedAt: now }));
    });
  }
  const repository = new DatabaseMemoryRepository(storage.memory);
  // Existence only: a plain record read avoids the settings normalization in
  // findOwner, which would open the device-local schedule store as a side effect.
  if ((await storage.memory.get("owners", GLOBAL_MEMORY_OWNER_KEY)) === null) {
    const { memories, links, chunks, candidates, embeddings: _retiredCache, ...owner } = createMemorySpace(GLOBAL_MEMORY_OWNER_KEY);
    await storage.memory.commit([{ op: "put", collection: "owners", key: GLOBAL_MEMORY_OWNER_KEY, value: storedValue(owner), expectedVersion: null }]);
  }
  if ((await readUserDocument(directory, GLOBAL_MEMORY_OWNER_KEY)) === "") {
    const existing = await Tools.Files.exists(directory + "/" + userDocumentPath(GLOBAL_MEMORY_OWNER_KEY));
    if (!existing.exists) await writeUserDocument(directory, GLOBAL_MEMORY_OWNER_KEY, "");
  }
  const owners = await storage.memory.read("owners");
  const characterOwners = owners.map(entry => entry.key).filter(key => key.startsWith("character:")).sort();
  for (const ownerKey of characterOwners) {
    const space: MemorySpace = await repository.readMemorySpace(ownerKey);
    const merged = await repository.mergeMemorySpace(GLOBAL_MEMORY_OWNER_KEY, space);
    report.newMemories += merged.newMemories;
    report.skippedMemories += merged.skippedMemories;
    report.newLinks += merged.newLinks;
    const sourceDocument = await readUserDocument(directory, ownerKey);
    if (sourceDocument.trim() !== "") {
      const targetDocument = await readUserDocument(directory, GLOBAL_MEMORY_OWNER_KEY);
      if (targetDocument.trim() === "") {
        await writeUserDocument(directory, GLOBAL_MEMORY_OWNER_KEY, sourceDocument);
        report.adoptedUserDocuments.push(ownerKey);
      } else if (targetDocument !== sourceDocument) {
        report.skippedUserDocuments.push(ownerKey);
      }
    }
    const rows = await storage.memory.query(
      "SELECT collection,key,version FROM plugin_objects WHERE collection IN ('memories','links','chunks','candidates','embeddings') AND key>=? AND key<?",
      [ownerKey + "/", ownerKey + "0"],
    );
    const ownerRow = await storage.memory.get("owners", ownerKey);
    const deletions = rows.map(row => ({ op: "delete" as const, collection: String(row.collection), key: String(row.key), expectedVersion: String(row.version) }));
    if (ownerRow !== null) deletions.push({ op: "delete" as const, collection: "owners", key: ownerKey, expectedVersion: ownerRow.version });
    if (deletions.length !== 0) await storage.memory.commit(deletions);
    report.migratedOwners.push(ownerKey);
  }
  return report;
}
