// Dependency client copied by this package; keep this file self-contained.
// It calls only the public character_cards API, never its sources.

/** The complete stored character record, as published by character_cards. */
export interface CharacterRecord {
  id: string; name: string; description: string; characterSetting: string; openingStatement: string;
  otherContentChat: string; otherContentVoice: string; avatarUri: string | null; attachedTagIds: string[];
  advancedCustomPrompt: string; marks: string; chatModelBindingMode: string; chatModelId: string | null; chatProviderId: string | null;
  ttsConfigId: string | null; themeConfigId: string | null; memoryBindingMode: string; sharedMemoryId: string | null;
  sharedMemoryMounts: { sharedMemoryId: string; readable: boolean; writable: boolean }[];
  toolAccessConfig: { enabled: boolean; allowedBuiltinTools: string[]; allowedPackages: string[]; allowedSkills: string[]; allowedMcpServers: string[] };
  createdAt: number; updatedAt: number;
}
/** The complete stored group record, as published by character_cards. */
export interface GroupRecord { id: string; name: string; description: string; avatarUri?: string | null; themeConfigId: string | null; members: { characterCardId: string; orderIndex: number }[]; createdAt: number; updatedAt: number }
/** The persisted chat selection record, as published by character_cards. */
export interface ChatBindingRecord { chatId: string; selection: string }

/** Calls an explicitly registered method on the character package's dependency boundary. */
function call<I, O>(operation: string, payload: I): Promise<O> {
  return ToolPkg.callDependency<I, O>("com.operit.character_cards", operation, payload);
}

/** Exposes the character_cards methods memory jobs need, nothing more. */
export const characterCards = {
  characters: {
    /** Reads a character. */
    get: (payload: { id: string }): Promise<CharacterRecord> => call("character.get", payload),
    /** Lists complete characters. */
    list: (): Promise<CharacterRecord[]> => call("character.list", {}),
    /** Applies a character patch. */
    update: (payload: { id: string; changes: Partial<Omit<CharacterRecord, "id">> }): Promise<CharacterRecord> => call("character.update", payload),
  },
  groups: {
    /** Reads a group. */
    get: (payload: { id: string }): Promise<GroupRecord> => call("group.get", payload),
  },
  chat: {
    binding: {
      /** Looks up a persisted binding, allowing chats without an association. */
      find: (payload: { chatId: string }): Promise<ChatBindingRecord | null> => call("chat.configuration.binding.find", payload),
      /** Lists chats bound to one memory owner. */
      chatsForOwner: (payload: { ownerKey: string }): Promise<string[]> => call("chat.configuration.binding.chatsForOwner", payload),
      /** Deletes an existing binding. */
      delete: (payload: { chatId: string }): Promise<{ chatId: string; deleted: boolean }> => call("chat.configuration.binding.delete", payload),
    },
  },
};
