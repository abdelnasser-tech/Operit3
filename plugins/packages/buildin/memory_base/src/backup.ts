import type { MemoryRepository } from "./canonical";
import type { MemorySpace } from "./model";
import { assertInteger, assertObject, assertString } from "./validation";
import { assertMemorySpace } from "./storage/state";

/** Defines a memory backup document. */
export interface MemoryBackup { version: "2.0"; exportDate: number; space: MemorySpace; userMarkdown: string }
/** Parses the plugin's explicit full-record backup format; legacy migration is not performed. */
export function decodeMemoryBackup(content: string): MemoryBackup {
  assertString(content, "memory backup"); const document: unknown = JSON.parse(content); assertObject(document, "memory backup");
  if (document.version !== "2.0") throw new Error("Unsupported memory backup version; this plugin uses full-record version 2.0");
  assertInteger(document.exportDate, "exportDate", 0); assertMemorySpace(document.space); assertString(document.userMarkdown, "USER.md backup content");
  return { version: "2.0", exportDate: document.exportDate, space: document.space, userMarkdown: document.userMarkdown };
}
/** Exports the entire memory space, never a graph or portable non-document projection. */
export async function exportMemoryBackup(ownerKey: string, repository: MemoryRepository): Promise<string> {
  const backup: MemoryBackup = { version: "2.0", exportDate: Date.now(), space: await repository.readMemorySpace(ownerKey), userMarkdown: (await repository.readUser(ownerKey)).content };
  return JSON.stringify(backup, null, 2);
}
