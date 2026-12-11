import type { ChatBinding, MemoryParticipant } from "./model";
import { characterCards } from "./character-cards-client";
import { parseChatSelection } from "./chat-selection";

/**
 * The only character data memory jobs need. When Characters is off, paused, or
 * suspended, the source is absent and every chat is model-only: it reads and
 * writes the one global library directly. Nothing here duplicates the memory
 * store, and no character data is ever copied into memory_base storage.
 */
export interface MemoryParticipantSource {
  /** Looks up a persisted binding, allowing chats without an association. Null also means Characters is unavailable. */
  findChatBinding(chatId: string): Promise<ChatBinding | null>;
  /** Lists chats bound to one memory owner. Null means Characters is unavailable and the caller must fall back to all chats. */
  chatsForMemoryOwner(ownerKey: string): Promise<string[] | null>;
  /** Deletes an existing binding; false means there was none or Characters is unavailable. */
  deleteChatBinding(chatId: string): Promise<{ chatId: string; deleted: boolean }>;
  /** Reads one character participant. Null means the character cannot be read, including when Characters is off; callers degrade to model-only instead of failing. */
  getParticipant(id: string): Promise<MemoryParticipant | null>;
  /** Reads one group's participants in stored order. Null means the group cannot be read, including when Characters is off; callers degrade to model-only instead of failing. */
  getGroupParticipants(id: string): Promise<MemoryParticipant[] | null>;
}

/** Parses the exact plugin selection format without guessing or selecting a default. */
export function parseSelection(selection: string): { kind: "card" | "group" | "model"; id: string } {
  return parseChatSelection(selection);
}

let current: MemoryParticipantSource | null = null;

/** Connects the character side once, before any memory job runs. */
export function connectParticipantSource(source: MemoryParticipantSource): void {
  current = source;
}

/** Returns the connected character side, or null when Characters is off or never connected. */
export function participantSource(): MemoryParticipantSource | null {
  return current;
}

/** Builds the character_cards-backed source. Each call tolerates Characters being off, paused, or suspended. */
export function createCharacterCardsParticipantSource(): MemoryParticipantSource {
  /** Treats an unavailable character package as absent data, while preserving real storage failures as errors. */
  async function unavailable<T>(work: () => Promise<T>, fallback: T): Promise<T> {
    try { return await work(); }
    catch (error) {
      console.verbose(1, "[memory_base] character_cards unavailable, using fallback: " + String(error));
      return fallback;
    }
  }
  return {
    findChatBinding: (chatId: string) => unavailable(() => characterCards.chat.binding.find({ chatId }), null),
    chatsForMemoryOwner: (ownerKey: string) => unavailable(() => characterCards.chat.binding.chatsForOwner({ ownerKey }), null),
    deleteChatBinding: (chatId: string) => unavailable(() => characterCards.chat.binding.delete({ chatId }), { chatId, deleted: false }),
    getParticipant: (id: string) => unavailable(async () => {
      const card = await characterCards.characters.get({ id });
      return { id: card.id, sharedMemoryMounts: card.sharedMemoryMounts };
    }, null),
    getGroupParticipants: (id: string) => unavailable(async () => {
      const group = await characterCards.groups.get({ id });
      if (group.members.length === 0) throw new Error("Selected chat group has no participants: " + group.id);
      const members = [...group.members].sort((left, right) => left.orderIndex - right.orderIndex);
      const result: MemoryParticipant[] = [];
      for (const member of members) result.push(await characterCards.characters.get({ id: member.characterCardId }).then(card => ({ id: card.id, sharedMemoryMounts: card.sharedMemoryMounts })));
      return result;
    }, null),
  };
}
