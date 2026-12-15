import type {
  ActivePrompt,
  Card,
  ConversationGroupRecord,
  Group,
  ModelSummary,
  Tag,
  TagValues,
  ToolCatalog,
  TtsConfig,
} from "./model";

/** Defines the plugin's local business repository, not an SDK host or global service. Memory lives in Memory Base; this repository owns only character, group, tag, active prompt, and conversation-group records. */
export interface CharacterRepository {
  readonly chatBindings: import("./chat-bindings").CharacterChatBindings;
  /** Losslessly preserves legacy folder sidecars in old backups; live folders belong to native chats. */
  readConversationGroupsForBackup(): Promise<ConversationGroupRecord[]>;
  restoreConversationGroups(groups: ConversationGroupRecord[]): Promise<void>;
  /** Lists full character records in this operation's snapshot. */
  listCharacters(): Promise<Card[]>;
  /** Assigns sequential manual display positions to the exact supplied card identities. */
  reorderCharacters(ids: string[]): Promise<Card[]>;
  /** Requires the exact existing character identity. */
  getCharacter(id: string): Promise<Card>;
  /** Allocates a plugin identity and writes all supplied character fields. */
  createCharacter(card: Card): Promise<Card>;
  /** Writes a complete existing character while retaining its immutable identity. */
  updateCharacter(card: Card): Promise<Card>;
  /** Removes the character. Its memories live in the shared library owned by Memory Base and are not deleted with the card. */
  deleteCharacter(id: string): Promise<void>;
  /** Lists complete groups. */
  listGroups(): Promise<Group[]>;
  /** Requires an existing group. */
  getGroup(id: string): Promise<Group>;
  /** Allocates and stores a complete new group. */
  createGroup(group: Group): Promise<Group>;
  /** Stores all fields of an existing group. */
  updateGroup(group: Group): Promise<Group>;
  /** Deletes a group that is not active. */
  deleteGroup(id: string): Promise<void>;
  /** Lists complete tags. */
  listTags(): Promise<Tag[]>;
  /** Requires an existing tag. */
  getTag(id: string): Promise<Tag>;
  /** Creates a tag with all editable fields. */
  createTag(values: TagValues): Promise<Tag>;
  /** Stores a complete existing tag. */
  updateTag(tag: Tag): Promise<Tag>;
  /** Deletes a tag and its character attachments in the same operation. */
  deleteTag(id: string): Promise<void>;
  /** Requires a genuinely connected external model directory. */
  listModels(): Promise<ModelSummary[]>;
  /** Requires a genuinely connected external TTS directory. */
  listTtsConfigs(): Promise<TtsConfig[]>;
  /** Requires a complete externally connected tool-source directory. */
  readToolCatalog(): Promise<ToolCatalog>;
  /** Reads the actual active selection. */
  readActive(): Promise<ActivePrompt>;
  /** Selects an existing character or group. */
  writeActive(active: ActivePrompt): Promise<void>;
  /** Allocates one lossless private identity in this snapshot. */
  allocateRecordId(): Promise<string>;
  /** Restores complete backup records through this same operation. */
  restoreCharacters(
    cards: Card[],
    tags: Tag[],
  ): Promise<import("./model").BackupImportResult>;
  /** Restores complete group records through this same operation. */
  restoreGroups(groups: Group[]): Promise<import("./model").BackupImportResult>;
}

/** Separates indexed reads from full-state editing transactions. */
export interface CharacterRepositoryOwner extends Pick<
  CharacterRepository,
  | "chatBindings"
  | "readActive"
  | "listCharacters"
  | "listGroups"
  | "getCharacter"
  | "getGroup"
  | "getTag"
  | "listModels"
  | "listTtsConfigs"
  | "listTags"
> {
  /** Reads the configuration directory without loading memory bodies or job relations. */
  readConfigurationSnapshot(): Promise<import("./model").Snapshot>;
  /** Reads role presentation records without loading unrelated memory relations. */
  readSidebarDirectory(): Promise<
    Pick<import("./model").Snapshot, "cards" | "groups">
  >;
  /** Executes domain edits against a private snapshot and publishes it once on success. */
  run<T>(action: (repository: CharacterRepository) => Promise<T>): Promise<T>;
}
