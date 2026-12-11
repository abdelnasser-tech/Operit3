import { readCharacter } from "./drafts";
import type { CharacterRepository } from "./canonical";
import type { Card, ConversationGroupRecord, Group, Tag } from "./model";
import { assertConversationGroups, assertGroup, assertObject, assertString, assertTag } from "./validation";

/** Requires complete character and tag backups without manufacturing absent arrays. */
export function decodeCharacterBackup(content: string): { version: 2; characterCards: Card[]; promptTags: Tag[]; conversationGroups: ConversationGroupRecord[] } {
  assertString(content, "character backup"); const document: unknown = JSON.parse(content); assertObject(document, "character backup");
  if (document.version !== 2) throw new Error("Unsupported plugin character backup version");
  assertConversationGroups(document.conversationGroups);
  if (!Array.isArray(document.characterCards) || !Array.isArray(document.promptTags)) throw new Error("Character backup requires complete characterCards and promptTags arrays");
  const characterCards = document.characterCards.map(card => readCharacter(card));
  for (const tag of document.promptTags) assertTag(tag);
  return { version: 2, characterCards, promptTags: document.promptTags, conversationGroups: document.conversationGroups };
}
/** Requires complete group backups rather than defaulting missing groups to an empty library. */
export function decodeGroupBackup(content: string): { characterGroups: Group[] } {
  assertString(content, "group backup"); const document: unknown = JSON.parse(content); assertObject(document, "group backup");
  if (!Array.isArray(document.characterGroups)) throw new Error("Group backup requires complete characterGroups records");
  for (const group of document.characterGroups) assertGroup(group);
  return { characterGroups: document.characterGroups };
}
/** Exports all full character and tag records from the same operation snapshot. */
export async function exportCharacterBackup(repository: CharacterRepository): Promise<string> {
  const characterCards = await repository.listCharacters(), promptTags = await repository.listTags(), conversationGroups = await repository.readConversationGroupsForBackup();
  assertConversationGroups(conversationGroups);
  return JSON.stringify({ version: 2, characterCards, promptTags, conversationGroups }, null, 2);
}
/** Exports full group records from the same operation snapshot. */
export async function exportGroupBackup(repository: CharacterRepository): Promise<string> {
  return JSON.stringify({ characterGroups: await repository.listGroups() }, null, 2);
}
