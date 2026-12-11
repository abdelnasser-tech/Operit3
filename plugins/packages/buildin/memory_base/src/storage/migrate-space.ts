/** One-time migration of existing memory data from the character_cards space directory. */
import { traceMemoryLoad } from "../diagnostics";

const CHARACTER_CARDS_SPACE = "com.operit.character_cards";
const MEMORY_BASE_SPACE = "com.operit.memory_base";
/** Files and directories copied from the old space directory. The owners directory holds per-owner USER.md files. */
const MIGRATED_ENTRIES: { name: string; recursive: boolean }[] = [
  { name: "memory.sqlite", recursive: false },
  { name: "stores.preferences.json", recursive: false },
  { name: "meta.preferences.json", recursive: false },
  { name: "owners", recursive: true },
];

/** Derives the character_cards space directory from the memory_base directory. Returns null when the layout is unexpected. */
function characterCardsSpaceDir(directory: string): string | null {
  const separator = directory.lastIndexOf("/");
  if (separator === -1) return null;
  if (directory.slice(separator + 1) !== MEMORY_BASE_SPACE) return null;
  return directory.slice(0, separator + 1) + CHARACTER_CARDS_SPACE;
}

/** Copies existing memory data from the character_cards space directory into the memory_base space directory, once. Never deletes source files. */
export async function migrateCharacterCardsSpace(directory: string): Promise<void> {
  const source = characterCardsSpaceDir(directory);
  if (source === null) return;
  const targetSqlite = directory + "/memory.sqlite";
  if ((await Tools.Files.exists(targetSqlite)).exists) return;
  const sourceSqlite = source + "/memory.sqlite";
  if (!(await Tools.Files.exists(sourceSqlite)).exists) return;
  for (const entry of MIGRATED_ENTRIES) {
    const sourcePath = source + "/" + entry.name;
    const targetPath = directory + "/" + entry.name;
    if (!(await Tools.Files.exists(sourcePath)).exists) continue;
    const result = await Tools.Files.copy(sourcePath, targetPath, entry.recursive);
    if (!result.successful) throw new Error("Memory migration failed copying " + entry.name + ": " + result.details);
    if (!(await Tools.Files.exists(targetPath)).exists) throw new Error("Memory migration did not produce " + entry.name);
  }
  await traceMemoryLoad(1, "storage.space.migrated", async () => undefined);
}
