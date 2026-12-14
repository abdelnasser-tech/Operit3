/** Migration of existing memory data from the character_cards space directory. */
import { traceMemoryLoad } from "../diagnostics";

const CHARACTER_CARDS_SPACE = "com.operit.character_cards";
const MEMORY_BASE_SPACE = "com.operit.memory_base";
/**
 * Files copied from the old space directory, companion files first and the
 * database last, so an interrupted copy never leaves a database whose stores,
 * metadata, or USER.md files are still only in the old space. The owners
 * directory holds per-owner USER.md files and is merged separately.
 */
const MIGRATED_FILES = ["stores.preferences.json", "meta.preferences.json", "memory.sqlite"];

/** Derives the character_cards space directory from the memory_base directory. Returns null when the layout is unexpected. */
function characterCardsSpaceDir(directory: string): string | null {
  const separator = directory.lastIndexOf("/");
  if (separator === -1) return null;
  if (directory.slice(separator + 1) !== MEMORY_BASE_SPACE) return null;
  return directory.slice(0, separator + 1) + CHARACTER_CARDS_SPACE;
}

/** Copies one missing file and verifies the copy landed. Existing targets are never overwritten. */
async function copyMissingFile(sourcePath: string, targetPath: string, name: string): Promise<boolean> {
  if ((await Tools.Files.exists(targetPath)).exists) {
    // An empty/default JSON target created by opening Memory before this
    // migration must not strand the pre-split stores/meta identity.
    if (!name.endsWith(".json")) return false;
    try {
      const read: any = await Tools.Files.read(targetPath);
      const text = String(read?.content ?? "").trim();
      if (text !== "" && text !== "{}" && text !== "[]" && text !== "null") return false;
    } catch { return false; }
    if (!(await Tools.Files.exists(sourcePath)).exists) return false;
    const replaced = await Tools.Files.copy(sourcePath, targetPath, true);
    if (!replaced.successful) throw new Error("Memory migration failed replacing empty " + name + ": " + replaced.details);
    return true;
  }
  if (!(await Tools.Files.exists(sourcePath)).exists) return false;
  const result = await Tools.Files.copy(sourcePath, targetPath, false);
  if (!result.successful) throw new Error("Memory migration failed copying " + name + ": " + result.details);
  if (!(await Tools.Files.exists(targetPath)).exists) throw new Error("Memory migration did not produce " + name);
  return true;
}

/** Merges the owners directory file by file, copying only files the target does not have yet. */
async function mergeOwnersDirectory(sourcePath: string, targetPath: string): Promise<boolean> {
  const source = await Tools.Files.exists(sourcePath);
  if (!source.exists || !source.isDirectory) return false;
  let copied = false;
  const target = await Tools.Files.exists(targetPath);
  if (!target.exists) {
    const created = await Tools.Files.mkdir(targetPath, true);
    if (!created.successful) throw new Error("Memory migration failed creating owners: " + created.details);
    copied = true;
  }
  for (const entry of (await Tools.Files.list(sourcePath)).entries) {
    const childSource = sourcePath + "/" + entry.name;
    const childTarget = targetPath + "/" + entry.name;
    if (entry.isDirectory) {
      if (await mergeOwnersDirectory(childSource, childTarget)) copied = true;
    } else if (await copyMissingFile(childSource, childTarget, "owners/" + entry.name)) {
      copied = true;
    }
  }
  return copied;
}

/**
 * Copies existing memory data from the character_cards space directory into
 * the memory_base space directory. The copy is resumable and missing-only:
 * an interrupted earlier copy, or a target database created by an import or
 * a peer before this migration ran, still receives every companion file it
 * lacks, and no existing target file is ever overwritten. Source files are
 * never deleted, so the pre-split data stays recoverable in place.
 */
export async function migrateCharacterCardsSpace(directory: string): Promise<void> {
  const source = characterCardsSpaceDir(directory);
  if (source === null) return;
  if (!(await Tools.Files.exists(source + "/memory.sqlite")).exists) return;
  let copied = await mergeOwnersDirectory(source + "/owners", directory + "/owners");
  for (const name of MIGRATED_FILES) {
    if (await copyMissingFile(source + "/" + name, directory + "/" + name, name)) copied = true;
  }
  if (copied) await traceMemoryLoad(1, "storage.space.migrated", async () => undefined);
}
