// Public client copied by dependency packages; keep this file self-contained.

/** Preserves the host JSON object contract without an external type import. */
export type JsonObject = Record<string, unknown>;
/** Describes transferable JSON values for public result validation. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };


/** Publishes the complete MemoryChat contract in the standalone dependency client. */
export interface MemoryChat {
  id: string; title: string; messageCount: number; createdAt: string; updatedAt: string;
  isCurrent: boolean; inputTokens: number; outputTokens: number;
}

/** Publishes the listing contract: surviving bound chats plus bindings whose Core conversation disappeared. */
export interface MemoryChatListing { chats: MemoryChat[]; missingChatIds: string[] }
/** Defines one owner route with its read and write permissions. */
export interface ChatResourceRoute { key: string; readable: boolean; writable: boolean }

/** Publishes the complete MemoryExtractionResult contract in the standalone dependency client. */
export interface MemoryExtractionResult { ownerKey: string; created: number; updated: number; merged: number; links: number; profileUpdated: boolean; skipped: number }

/** Publishes the complete MemoryRebuild contract in the standalone dependency client. */
export interface MemoryRebuild {
  chatIds: string[];
  windowMessageCount: number;
  fromInclusive: number | null;
  toInclusive: number | null;
}

/** Publishes the complete MemoryRebuildProgress contract in the standalone dependency client. */
export interface MemoryRebuildProgress {
  status: string;
  totalChats: number;
  completedChats: number;
  totalWindows: number;
  completedWindows: number;
  totalSourceMessages: number;
  processedSourceMessages: number;
  failedWindows: number;
  currentChatTitle: string;
  lastError: string;
}

/** Publishes the complete MemorySearchOptions contract in the standalone dependency client. */
export interface MemorySearchOptions {
  limit?: number;
  excludeIds?: string[];
  ownerKey: string;
  query: string;
  folderPath: string | null;
  relevanceThreshold: number;
  createdAtStartMs: number | null;
  createdAtEndMs: number | null;
}

/** Defines a shared memory library. */
export interface StoreRecord { id: string; name: string; createdAt: number; updatedAt: number }
/** Defines a complete stored memory item. */
export interface MemoryRecord {
  id: string; uuid: string; title: string; content: string; contentType: string; source: string; credibility: number; importance: number;
  documentPath: string | null; isDocumentNode: boolean; chunkIndexFilePath: string | null; folderPath: string | null;
  createdAt: number; updatedAt: number; lastAccessedAt: number;
  tags: { id: string; name: string }[]; properties: { id: string; key: string; value: string }[];
}
/** Defines a complete new memory record. */
export type MemoryCreate = Pick<MemoryRecord, "title" | "content"> & Partial<Omit<MemoryRecord, "title" | "content" | "tags">> & { tags?: string[] };
/** Defines a partial memory record update. */
export type MemoryChanges = Partial<Omit<MemoryRecord, "id" | "tags">> & { tags?: string[] };
/** Defines a stored graph and its cross-folder edges. */
export interface MemoryGraphRecord {
  nodes: { id: string; label: string; color: number; metadata: Record<string, string> }[];
  edges: { id: string; sourceId: string; targetId: string; label: string | null; weight: number; metadata: Record<string, string>; isCrossFolderLink: boolean }[];
}
/** Defines a stored relationship between memory items. */
export interface LinkRecord { id: string; sourceMemoryId: string; targetMemoryId: string; type_: string; weight: number; description: string }
/** Filters and paginates a memory library. */
export interface MemoryPageOptions {
  after?: string;
  offset?: number;
  limit?: number;
  folderPath?: string | null;
  ids?: string[];
  titles?: string[];
}
/** Includes both endpoint titles in a memory relationship. */
export interface MemoryLinkView extends LinkRecord {
  sourceTitle: string;
  targetTitle: string;
}
/** Defines an owner-scoped memory configuration. */
export interface MemorySettingsRecord {
  autoSaveIntervalMinutes: number; nextAutoSaveRunAtMs: number; memoryExtractionCustomRules: string;
  profileAutoUpdateEnabled: boolean; profileAutoUpdateLocked: boolean; cloudEmbeddingEnabled: boolean;
  cloudEmbeddingEndpoint: string; cloudEmbeddingApiKey: string; cloudEmbeddingModel: string;
  cloudEmbeddingBatchSize: number; rebuildWindowMessageCount: number;
}
/** Defines the repository's search scoring configuration. */
export interface MemorySearchConfigRecord { scoreMode: "BALANCED" | "KEYWORD_FIRST" | "SEMANTIC_FIRST"; keywordWeight: number; tagWeight: number; vectorWeight: number; edgeWeight: number }
/** Defines the repository's memory import strategies. */
export type MemoryImportStrategy = "SKIP" | "UPDATE" | "CREATE_NEW";
/** Defines the global memory preferences record. */
export interface MemoryPreferencesRecord { userDescriptionEnabled: boolean; autoUpdateEnabled: boolean }
/** Defines the memory recall settings record. */
export interface MemoryRecallRecord { enabled: boolean; limit: number; allowRepeated: boolean }
/** Defines the memory directory snapshot: shared libraries, owners, and global settings. */
export interface SnapshotRecord {
  memoryOwnerKeys: string[];
  stores: StoreRecord[];
  memoryPreferences: MemoryPreferencesRecord;
  memoryRecall: MemoryRecallRecord;
}
/** Defines a repository memory import report. */
export interface MemoryImportResult { newMemories: number; updatedMemories: number; skippedMemories: number; newLinks: number }
/** Defines an explicitly supplied memory owner. */
export interface OwnerParams { ownerKey: string }
/** Defines stable identifier parameters. */
export interface IdParams { id: string }
/** Defines empty parameters for methods without inputs. */
export type EmptyParams = Record<string, never>;
/** Selects one participant's memory query and an explicit optional deduplication snapshot. */
export interface MemoryQueryRequest { participantId: string; query: string; limit: number; snapshotId: string | null }
/** Publishes a complete query match, including selected document chunks. */
export interface MemoryQueryMatch { ownerKey: string; title: string; content: string; source: string; tags: string[]; createdAt: string; chunkInfo: string | null; chunkIndices: number[] | null }
/** Reports query matches and owner-scoped deduplication state from the provider runtime. */
export interface MemoryQueryResult { memories: MemoryQueryMatch[]; snapshotId: string | null; snapshotCreated: boolean; excludedBySnapshotCount: number }
/** Maps every published domain method to its exact input and output contract. */
export interface DomainOperations {
  "memory.searchWithOptions": { input: MemorySearchOptions; output: { ownerKey: string; items: MemoryRecord[]; documents: ({ memoryId: string } & DomainOperations["memory.chunks"]["output"])[]; excludedBySnapshotCount: number } };
  "memory.chunks": { input: OwnerParams & { memoryId: string; query: string; count: number; start?: number }; output: { total: number; chunks: { id: string; memoryUuid: string; chunkIndex: number; content: string }[] } };
  "memory.chat.list": { input: { ownerKey: string }; output: MemoryChatListing };
  "memory.chat.pruneMissing": { input: { ownerKey: string }; output: { removedChatIds: string[]; removedCandidateIds: string[] } };
  "memory.chat.update": { input: { ownerKey: string; chatId: string }; output: MemoryExtractionResult };
  "memory.categorize": { input: { ownerKey: string }; output: number };
  "memory.rebuild.start": { input: { ownerKey: string; rebuild: MemoryRebuild }; output: MemoryRebuildProgress };
  "memory.rebuild.progress": { input: { ownerKey: string }; output: MemoryRebuildProgress };
  "memory.rebuild.cancel": { input: { ownerKey: string }; output: MemoryRebuildProgress };
  "memory.embeddings.rebuild": { input: { ownerKey: string }; output: number };
  "memory.candidate.enqueue": { input: { chatId: string; timestamp: number; variantIndex: number; sourceType: "reply_finalized_auto" | "selected_user_message"; ownerKey: string | null }; output: { owners: string[]; candidateIds: string[] } };
  "memory.candidates.retryFailed": { input: { ownerKey: string }; output: { retried: number } };
  "memory.candidates.clearFailed": { input: { ownerKey: string }; output: { cleared: number } };
  snapshot: { input: EmptyParams; output: SnapshotRecord };
  "memory.shared.list": { input: EmptyParams; output: StoreRecord[] };
  "memory.shared.create": { input: { name: string }; output: StoreRecord };
  "memory.shared.rename": { input: { id: string; name: string }; output: StoreRecord };
  "memory.shared.delete": { input: IdParams; output: { sharedId: string; deleted: boolean } };
  "memory.user.read": { input: OwnerParams; output: { ownerKey: string; content: string } };
  "memory.user.write": { input: OwnerParams & { content: string }; output: { ownerKey: string; contentLength: number; updated: boolean } };
  "memory.user.path": { input: OwnerParams; output: { ownerKey: string; path: string } };
  "memory.settings.read": { input: OwnerParams; output: MemorySettingsRecord };
  "memory.settings.write": { input: OwnerParams & { settings: MemorySettingsRecord }; output: MemorySettingsRecord };
  "memory.searchConfig.read": { input: OwnerParams; output: MemorySearchConfigRecord };
  "memory.searchConfig.write": { input: OwnerParams & { config: MemorySearchConfigRecord }; output: MemorySearchConfigRecord };
  "memory.graph": { input: OwnerParams & MemoryPageOptions; output: { ownerKey: string; graph: MemoryGraphRecord; total: number; items: MemoryRecord[] } };
  "memory.list": { input: OwnerParams & MemoryPageOptions; output: { ownerKey: string; items: MemoryRecord[]; total: number } };
  "memory.links": { input: OwnerParams & { linkId?: string; sourceTitle?: string; targetTitle?: string; linkType?: string; limit: number }; output: { links: MemoryLinkView[] } };
  "memory.search": { input: OwnerParams & { query: string }; output: { ownerKey: string; query: string; items: MemoryRecord[] } };
  "memory.get": { input: OwnerParams & { title: string }; output: { ownerKey: string; item: MemoryRecord } };
  "memory.create": { input: OwnerParams & { values: MemoryCreate }; output: { ownerKey: string; item: MemoryRecord; created: boolean } };
  "memory.update": { input: OwnerParams & { originalTitle: string; expectedId?: string; changes: MemoryChanges }; output: { ownerKey: string; item: MemoryRecord; updated: boolean } };
  "memory.delete": { input: OwnerParams & { id: string }; output: { ownerKey: string; id: string; deleted: boolean } };
  "memory.move": { input: OwnerParams & { ids: string[]; folderPath: string }; output: { ownerKey: string; ids: string[]; folder: string; moved: number } };
  "memory.link.create": { input: OwnerParams & { sourceTitle: string; targetTitle: string; linkType: string; weight: number; description: string }; output: { ownerKey: string; link: LinkRecord } };
  "memory.link.update": { input: OwnerParams & { linkId: string; changes: { linkType?: string; weight?: number; description?: string } }; output: { ownerKey: string; link: LinkRecord } };
  "memory.link.delete": { input: OwnerParams & { linkId: string }; output: { ownerKey: string; linkId: string; deleted: boolean } };
  "memory.export": { input: OwnerParams; output: { ownerKey: string; content: string } };
  "memory.import": { input: OwnerParams & { content: string; strategy: MemoryImportStrategy }; output: { ownerKey: string; result: MemoryImportResult } };
  "memory.participant.mounts": { input: { participantId: string }; output: { participantId: string; mounts: { sharedMemoryId: string; readable: boolean; writable: boolean }[] } };
}
/** Selects a concrete public domain method. */
export type DomainOperation = keyof DomainOperations;
/** Selects the input type of one domain method. */
export type DomainInput<K extends DomainOperation> = DomainOperations[K]["input"];
/** Selects the result type of one domain method. */
export type DomainOutput<K extends DomainOperation> = DomainOperations[K]["output"];

/** Calls an explicitly registered method on the memory package's dependency boundary. */
function call<K extends DomainOperation>(operation: K, payload: DomainInput<K>): Promise<DomainOutput<K>> {
  return ToolPkg.callDependency<DomainInput<K>, DomainOutput<K>>("com.operit.memory_base", operation, payload);
}
/** Exposes typed domain methods to packages declaring a dependency on memory base. */
export const memoryBase = {
  /** Reads the memory directory. */
  snapshot: (): Promise<SnapshotRecord> => call("snapshot", {}),
  memory: {
    /** Queries participant-bound memories using provider-owned snapshots and document matching. */
    query: (payload: MemoryQueryRequest): Promise<MemoryQueryResult> => ToolPkg.callDependency<MemoryQueryRequest, MemoryQueryResult>("com.operit.memory_base", "memory.query", payload),
    chats: {
      /** Lists actual generic chat summaries selected by persisted plugin bindings, including missing-binding ids. */
      list: (payload: OwnerParams): Promise<MemoryChatListing> => call("memory.chat.list", payload),
      /** Deletes bindings whose Core conversation no longer exists. */
      pruneMissing: (payload: OwnerParams): Promise<{ removedChatIds: string[]; removedCandidateIds: string[] }> => call("memory.chat.pruneMissing", payload),
      /** Applies genuine functional MEMORY extraction to the selected real chat. */
      update: (payload: DomainInput<"memory.chat.update">): Promise<MemoryExtractionResult> => call("memory.chat.update", payload),
    },
    /** Categorizes full root memories using the configured functional MEMORY model. */
    categorize: (payload: OwnerParams): Promise<number> => call("memory.categorize", payload),
    rebuild: {
      /** Persists a real rebuild plan for interval execution. */
      start: (payload: DomainInput<"memory.rebuild.start">): Promise<MemoryRebuildProgress> => call("memory.rebuild.start", payload),
      /** Reads actual durable progress counters. */
      progress: (payload: OwnerParams): Promise<MemoryRebuildProgress> => call("memory.rebuild.progress", payload),
      /** Cancels a genuine active plan before another source window. */
      cancel: (payload: OwnerParams): Promise<MemoryRebuildProgress> => call("memory.rebuild.cancel", payload),
    },
    embeddings: {
      /** Recomputes real provider vectors over every complete node and chunk. */
      rebuild: (payload: OwnerParams): Promise<number> => call("memory.embeddings.rebuild", payload),
    },
    candidates: {
      /** Enqueues an actual finalized reply or explicit selected-user message. */
      enqueue: (payload: DomainInput<"memory.candidate.enqueue">): Promise<DomainOutput<"memory.candidate.enqueue">> => call("memory.candidate.enqueue", payload),
      /** Returns terminal failed records to the pending queue for a genuine interval retry. */
      retryFailed: (payload: OwnerParams): Promise<DomainOutput<"memory.candidates.retryFailed">> => call("memory.candidates.retryFailed", payload),
      /** Deletes terminal failed records instead of leaving them in the queue permanently. */
      clearFailed: (payload: OwnerParams): Promise<DomainOutput<"memory.candidates.clearFailed">> => call("memory.candidates.clearFailed", payload),
    },
    shared: {
      /** Lists shared memory libraries. */
      list: (): Promise<StoreRecord[]> => call("memory.shared.list", {}),
      /** Creates a shared memory library. */
      create: (payload: { name: string }): Promise<StoreRecord> => call("memory.shared.create", payload),
      /** Renames a shared memory library. */
      rename: (payload: DomainInput<"memory.shared.rename">): Promise<StoreRecord> => call("memory.shared.rename", payload),
      /** Deletes a library. Character mounts are detached best-effort by the caller when Characters is on. */
      delete: (payload: IdParams): Promise<DomainOutput<"memory.shared.delete">> => call("memory.shared.delete", payload),
    },
    participant: {
      /** Reads one participant's shared-library mounts for tool permission checks. */
      mounts: (payload: DomainInput<"memory.participant.mounts">): Promise<DomainOutput<"memory.participant.mounts">> => call("memory.participant.mounts", payload),
    },
    user: {
      /** Reads the owner's USER.md. */
      read: (payload: OwnerParams): Promise<DomainOutput<"memory.user.read">> => call("memory.user.read", payload),
      /** Writes the owner's USER.md. */
      write: (payload: DomainInput<"memory.user.write">): Promise<DomainOutput<"memory.user.write">> => call("memory.user.write", payload),
      /** Reads the real plugin-owned USER.md path accepted by Files. */
      path: (payload: OwnerParams): Promise<DomainOutput<"memory.user.path">> => call("memory.user.path", payload),
    },
    settings: {
      /** Reads owner-scoped memory settings. */
      read: (payload: OwnerParams): Promise<MemorySettingsRecord> => call("memory.settings.read", payload),
      /** Writes owner-scoped memory settings. */
      write: (payload: DomainInput<"memory.settings.write">): Promise<MemorySettingsRecord> => call("memory.settings.write", payload),
    },
    searchConfig: {
      /** Reads the search scoring configuration. */
      read: (payload: OwnerParams): Promise<MemorySearchConfigRecord> => call("memory.searchConfig.read", payload),
      /** Writes the search scoring configuration. */
      write: (payload: DomainInput<"memory.searchConfig.write">): Promise<MemorySearchConfigRecord> => call("memory.searchConfig.write", payload),
    },
    /** Reads a memory graph. */
    graph: (payload: DomainInput<"memory.graph">): Promise<DomainOutput<"memory.graph">> => call("memory.graph", payload),
    /** Lists memory records. */
    list: (payload: DomainInput<"memory.list">): Promise<DomainOutput<"memory.list">> => call("memory.list", payload),
    /** Searches bounded source and document hits using one ephemeral query vector. */
    searchWithOptions: (payload: MemorySearchOptions): Promise<DomainOutput<"memory.searchWithOptions">> => call("memory.searchWithOptions", payload),
    /** Searches memory records. */
    search: (payload: DomainInput<"memory.search">): Promise<DomainOutput<"memory.search">> => call("memory.search", payload),
    /** Reads a memory record by title. */
    get: (payload: DomainInput<"memory.get">): Promise<DomainOutput<"memory.get">> => call("memory.get", payload),
    /** Creates a memory record. */
    create: (payload: DomainInput<"memory.create">): Promise<DomainOutput<"memory.create">> => call("memory.create", payload),
    /** Applies a memory record patch. */
    update: (payload: DomainInput<"memory.update">): Promise<DomainOutput<"memory.update">> => call("memory.update", payload),
    /** Deletes a memory record by its stable string ID. */
    delete: (payload: DomainInput<"memory.delete">): Promise<DomainOutput<"memory.delete">> => call("memory.delete", payload),
    /** Moves memory records to a folder. */
    move: (payload: DomainInput<"memory.move">): Promise<DomainOutput<"memory.move">> => call("memory.move", payload),
    links: {
      /** Reads only relationships matching explicit filters and a bounded limit. */
      query: (payload: DomainInput<"memory.links">): Promise<DomainOutput<"memory.links">> => call("memory.links", payload),
      /** Creates a memory relationship. */
      create: (payload: DomainInput<"memory.link.create">): Promise<DomainOutput<"memory.link.create">> => call("memory.link.create", payload),
      /** Applies a memory relationship patch. */
      update: (payload: DomainInput<"memory.link.update">): Promise<DomainOutput<"memory.link.update">> => call("memory.link.update", payload),
      /** Deletes a memory relationship. */
      delete: (payload: DomainInput<"memory.link.delete">): Promise<DomainOutput<"memory.link.delete">> => call("memory.link.delete", payload),
    },
    /** Exports a repository memory backup. */
    export: (payload: OwnerParams): Promise<DomainOutput<"memory.export">> => call("memory.export", payload),
    /** Imports a backup using the explicitly selected strategy. */
    import: (payload: DomainInput<"memory.import">): Promise<DomainOutput<"memory.import">> => call("memory.import", payload),
  },
};
