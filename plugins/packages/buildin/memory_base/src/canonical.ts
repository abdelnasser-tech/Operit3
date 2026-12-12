import type {
  Memory,
  MemoryLink,
  MemoryLinkUpdate,
  MemoryLinkValues,
  MemorySearchConfig,
  MemorySearchOptions,
  MemorySettings,
  MemoryValues,
  MemoryAutoSaveStatus,
  MemoryRebuildProgress,
  MemorySpace,
  Store,
  UserDocument,
} from "./model";
import type { MemoryParticipantSource } from "./participant-source";
import type { ChatBinding } from "./model";

/** The chat-binding reads memory jobs need. Backed by the character side when Characters is on; every read degrades to absent data when it is off. */
export interface MemoryChatBindings {
  /** Looks up a persisted binding, allowing chats without an association. Null also means Characters is unavailable. */
  findChatBinding(chatId: string): Promise<ChatBinding | null>;
  /** Lists chats bound to one memory owner. Null means Characters is unavailable and the caller must fall back to all chats. */
  chatsForMemoryOwner(ownerKey: string): Promise<string[] | null>;
  /** Deletes an existing binding; false means there was none or Characters is unavailable. */
  deleteChatBinding(chatId: string): Promise<{ chatId: string; deleted: boolean }>;
}

/** Defines the memory plugin's local business repository, not an SDK host or global service. */
export interface MemoryRepository {
  /** The character side, when Characters is on. Null means model-only: every chat writes to the global library. */
  readonly participants: MemoryParticipantSource | null;
  /** The chat-binding reads memory jobs need, backed by the participant source. */
  readonly chatBindings: MemoryChatBindings;
  readGlobalMemoryPreferences(): Promise<
    import("./model").GlobalMemoryPreferences
  >;
  writeGlobalMemoryPreference(
    key: keyof import("./model").GlobalMemoryPreferences,
    value: boolean,
  ): Promise<import("./model").GlobalMemoryPreferences>;
  readMemoryRecallSettings(): Promise<import("./model").MemoryRecallSettings>;
  writeMemoryRecallSettings(
    settings: import("./model").MemoryRecallSettings,
  ): Promise<import("./model").MemoryRecallSettings>;
  searchMemoryDebug(
    options: MemorySearchOptions,
    config: MemorySearchConfig,
    includeBelowThreshold?: boolean,
  ): Promise<import("./model").MemorySearchDebug>;
  /** Lists complete shared memory libraries. */
  listStores(): Promise<Store[]>;
  /** Requires an existing shared memory library. */
  getStore(id: string): Promise<Store>;
  /** Creates a shared library and its complete initialized memory space. */
  createStore(name: string): Promise<Store>;
  /** Renames an existing shared library. */
  renameStore(id: string, name: string): Promise<Store>;
  /** Removes a library and its owned records in this operation. The shared library used by every character cannot be deleted. */
  deleteStore(id: string): Promise<void>;
  /** Reads the owner's persisted USER.md content. */
  readUser(ownerKey: string): Promise<UserDocument>;
  /** Stages the owner's complete USER.md content in the same authoritative file. */
  writeUser(ownerKey: string, content: string): Promise<void>;
  /** Returns the real owner USER.md path accepted by the generic Files capability. */
  readUserPath(ownerKey: string): Promise<string>;
  /** Lists initialized owners with available backing configuration for the private job scheduler. */
  listMemoryOwnerKeys(): Promise<string[]>;
  /** Tests persisted existence without initializing a missing library. */
  hasMemoryOwner(ownerKey: string): Promise<boolean>;
  /** Explicitly initializes the selected owner library while preserving existing source records. */
  createMemoryLibrary(ownerKey: string): Promise<void>;
  /** Allocates one lossless private candidate or job identity in this snapshot. */
  allocateRecordId(): Promise<string>;
  /** Reads only owner job metadata and candidates. */
  readMemoryJobState(ownerKey: string): Promise<import("./model").MemoryJobState>;
  /** Moves a legacy device cursor out of the synchronized owner record before the next job pass. */
  adoptLegacyScheduleCursor(ownerKey: string): Promise<boolean>;
  /** Writes job changes under their original exact record versions. */
  writeMemoryJobState(ownerKey: string, state: import("./model").MemoryJobState): Promise<void>;
  /** Retries failures on the selected producer, or clears them when explicitly passed null. */
  recoverFailedCandidates(ownerKey: string, producerNodeId: string | null): Promise<number>;
  /** Rebuilds source vectors through bounded durable database pages. */
  rebuildMemoryEmbeddings(ownerKey: string): Promise<number>;
  /** Ranks original document chunks without constructing source vectors during queries. */
  searchMemoryChunks(ownerKey: string, memoryId: string, query: string, count: number, start?: number): Promise<{ total: number; chunks: import("./model").DocumentChunk[] }>;
  /** Writes a complete validated owner space without replacing the separate USER.md file. */
  writeMemorySpace(ownerKey: string, space: MemorySpace): Promise<void>;
  /** Reads the complete memory space for full-record exports. */
  readMemorySpace(ownerKey: string): Promise<MemorySpace>;
  /** Imports a complete validated memory space in the same operation. */
  importMemorySpace(
    ownerKey: string,
    space: MemorySpace,
    strategy: "SKIP" | "UPDATE" | "CREATE_NEW",
  ): Promise<import("./model").MemoryImportResult>;
  /** Reads a bounded database page with filters applied before hydration. */
  readMemoryPage(ownerKey: string, options: import("./model").MemoryPageOptions): Promise<import("./model").MemoryPage>;
  /** Reads exact titles in the selected owner without scanning the corpus in TypeScript. */
  readMemoriesByTitles(ownerKey: string, titles: string[]): Promise<Memory[]>;
  /** Requires one unambiguous exact title. */
  readMemoryByTitle(ownerKey: string, title: string): Promise<Memory>;
  /** Lists stored folders without graph projection. */
  listMemoryFolders(ownerKey: string): Promise<string[]>;
  /** Returns a bounded database page and the exact snapshot exclusion count. */
  searchMemoryPage(options: MemorySearchOptions): Promise<import("./api").DomainOutput<"memory.searchWithOptions">>;
  /** Searches full records using the plugin's explicit scoring algorithm. */
  searchMemories(options: MemorySearchOptions): Promise<Memory[]>;
  /** Creates an intentional new memory with complete identity and metadata. */
  createMemory(ownerKey: string, values: MemoryValues): Promise<Memory>;
  /** Stores every field of a memory, allocating identity only for an explicit new draft. */
  saveMemory(ownerKey: string, memory: Memory): Promise<Memory>;
  /** Updates editable memory fields while preserving document records. */
  updateMemory(
    ownerKey: string,
    id: string,
    values: MemoryValues,
  ): Promise<Memory>;
  /** Combines all exact source-title matches into a new textual record and redirects their relationships. */
  mergeMemories(ownerKey: string, sourceTitles: string[], values: MemoryValues): Promise<Memory>;
  /** Deletes a memory together with its chunks and links. */
  deleteMemory(ownerKey: string, id: string): Promise<void>;
  /** Moves selected memories in the same operation. */
  moveMemories(
    ownerKey: string,
    ids: string[],
    folderPath: string,
  ): Promise<void>;
  /** Lists complete relationships, including their descriptions. */
  readMemoryLinks(ownerKey: string, filter: import("./model").MemoryLinkFilter): Promise<import("./model").MemoryLinkView[]>;
  /** Requires one stored relationship. */
  readMemoryLink(ownerKey: string, id: string): Promise<MemoryLink>;
  /** Creates a relationship whose endpoints exist in this memory space. */
  createLink(ownerKey: string, values: MemoryLinkValues): Promise<MemoryLink>;
  /** Updates all editable relationship fields. */
  updateLink(
    ownerKey: string,
    id: string,
    values: MemoryLinkUpdate,
  ): Promise<MemoryLink>;
  /** Removes one exact relationship. */
  deleteLink(ownerKey: string, id: string): Promise<void>;
  /** Reads the complete owner settings. */
  readMemorySettings(ownerKey: string): Promise<MemorySettings>;
  /** Writes the complete owner settings. */
  writeMemorySettings(
    ownerKey: string,
    settings: MemorySettings,
  ): Promise<void>;
  /** Saves settings and search weights in one owner transaction while retaining scheduler timing. */
  writeMemoryOwnerSettings(ownerKey: string, settings: MemorySettings, config: MemorySearchConfig): Promise<{ settings: MemorySettings; config: MemorySearchConfig }>;
  /** Reads all search weights and scoring mode. */
  readMemorySearchConfig(ownerKey: string): Promise<MemorySearchConfig>;
  /** Writes all search weights and scoring mode. */
  writeMemorySearchConfig(
    ownerKey: string,
    config: MemorySearchConfig,
  ): Promise<void>;
  /** Reads actual candidate counts from this owner snapshot. */
  readMemoryAutoSaveStatus(ownerKey: string): Promise<MemoryAutoSaveStatus>;
  /** Reads the persisted rebuild progress record. */
  readMemoryRebuildProgress(ownerKey: string): Promise<MemoryRebuildProgress>;
  /** Cancels a real active rebuild by recording its cancelled state. */
  cancelMemoryRebuild(ownerKey: string): Promise<void>;
}

/** Separates indexed reads from full-state editing transactions. */
export interface MemoryRepositoryOwner extends Pick<
  MemoryRepository,
  | "participants"
  | "chatBindings"
  | "readGlobalMemoryPreferences"
  | "readMemoryRecallSettings"
  | "listStores"
  | "getStore"
  | "readMemorySettings"
  | "readMemorySearchConfig"
  | "readUser"
  | "readUserPath"
> {
  /** Reads the memory directory without loading memory bodies or job relations. */
  readConfigurationSnapshot(): Promise<import("./model").MemorySnapshot>;
  /** Executes domain edits against a private snapshot and publishes it once on success. */
  run<T>(action: (repository: MemoryRepository) => Promise<T>): Promise<T>;
}
