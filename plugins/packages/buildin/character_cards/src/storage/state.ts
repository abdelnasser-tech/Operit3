import type { CharacterState, Card } from "../model";
import { uuid } from "../identity";
import { operitDefaultContent } from "../default-character";
import { createCharacterDraft } from "../drafts";

/** Creates an ordinary installation card with its own UUID and editable template content. */
export function createInstalledCharacter(now: number): Card {
  return { ...createCharacterDraft(), ...operitDefaultContent, id: uuid(), createdAt: now, updatedAt: now };
}
/** Creates first-install domain state. Memory lives in Memory Base; this state holds only character records. */
export function createInitialState(now: number): CharacterState {
  const card = createInstalledCharacter(now);
  return { version: 1, conversationGroups: [], cards: [card], groups: [], tags: [], active: { CharacterCard: { id: card.id } } };
}
