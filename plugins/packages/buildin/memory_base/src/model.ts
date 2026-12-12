import type { ComposeDslContext, ComposeNode, ComposeThemeSnapshot } from "../../../../types/v201/compose-dsl";

/** Identifies the one shared memory library every character reads and writes. Memory is global, never per character. */
export const GLOBAL_MEMORY_STORE_ID = "global";
/** The single memory owner key used by every character, regardless of any card binding. */
export const GLOBAL_MEMORY_OWNER_KEY = "shared:" + GLOBAL_MEMORY_STORE_ID;
/** Display name of the one shared memory library. */
export const GLOBAL_MEMORY_STORE_NAME = "Memory";

export interface Definition { id: string; title: string; icon: string; order: number }

/** Matches the complete serde record in operit_model::Memory::SharedMemoryStore. */
export interface Store { id: string; name: string; createdAt: number; updatedAt: number }
export type StoreValues = Pick<Store, "id" | "name">;

/** A participant's mount of one shared memory library, with explicit read and write permission. */
export interface SharedMemoryMount { sharedMemoryId: string; readable: boolean; writable: boolean }

/** The only character data memory jobs need: identity plus memory mounts. Full cards stay in character_cards. */
export interface MemoryParticipant { id: string; sharedMemoryMounts: SharedMemoryMount[] }

/** Matches the complete serde record in operit_model::Memory::Memory. */
export interface Memory {
  id: string;
  uuid: string;
  title: string;
  content: string;
  contentType: string;
  source: string;
  credibility: number;
  importance: number;
  documentPath: string | null;
  isDocumentNode: boolean;
  chunkIndexFilePath: string | null;
  folderPath: string | null;
  createdAt: number;
  updatedAt: number;
  lastAccessedAt: number;
  tags: { id: string; name: string }[];
  properties: { id: string; key: string; value: string }[];
}
/** Preserves a complete document chunk with a plugin-owned UUID identity. */
export interface DocumentChunk { id: string; memoryUuid: string; chunkIndex: number; content: string }
/** Persists one exact owner-scoped message revision candidate and its durable execution metadata. */
export interface MemoryCandidate {
  /** Identifies the device that produced this request; released unassigned tasks require explicit retry. */
  producerNodeId?: string;
  id: string; chatId: string; triggerMessageTimestamp: number; triggerVariantIndex: number; createdAt: number; updatedAt: number;
  status: string; attemptCount: number; lastError: string; sourceType: string;
}
export interface MemoryValues {
  title: string;
  content: string;
  contentType: string;
  source: string;
  credibility: number;
  importance: number;
  folderPath: string | null;
  tags: string[];
}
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
export interface MemoryLink {
  id: string;
  sourceMemoryId: string;
  targetMemoryId: string;
  type_: string;
  weight: number;
  description: string;
}
export type MemoryLinkValues = Omit<MemoryLink, "id">;
export type MemoryLinkUpdate = Pick<MemoryLink, "type_" | "weight" | "description">;
export interface MemoryGraph {
  nodes: { id: string; label: string; color: number; metadata: Record<string, string> }[];
  edges: { id: string; sourceId: string; targetId: string; label: string | null; weight: number; metadata: Record<string, string>; isCrossFolderLink: boolean }[];
}
export interface MemoryGraphResult { graph: MemoryGraph; items: Memory[] }
export type MemoryPageOptions = { after?: string; offset?: number; limit?: number; folderPath?: string | null; ids?: string[]; titles?: string[] }
export interface MemoryPage { items: Memory[]; total: number }
export interface MemoryGraphPage extends MemoryGraphResult { total: number }
export interface MemoryLinkFilter { linkId?: string; sourceMemoryId?: string; targetMemoryId?: string; linkType?: string; memoryIds?: string[]; limit: number }
export interface MemoryLinkView extends MemoryLink { sourceTitle: string; targetTitle: string }
export interface UserDocument { ownerKey: string; content: string }
export interface MemoryOwner { kind: "CHARACTER" | "SHARED"; id: string }

/** Stores settings for one character or shared memory library. */
export type MemorySettings = import("./api").MemorySettingsRecord;
export interface MemorySearchConfig {
  scoreMode: "BALANCED" | "KEYWORD_FIRST" | "SEMANTIC_FIRST";
  keywordWeight: number;
  tagWeight: number;
  vectorWeight: number;
  edgeWeight: number;
}

/** Aggregates independent canonical reads only after every requested read succeeds. */
export interface GlobalMemoryPreferences { userDescriptionEnabled: boolean; autoUpdateEnabled: boolean }
/** Controls the built-in per-turn recall that injects matched memories into the model request. */
export interface MemoryRecallSettings { enabled: boolean; limit: number; allowRepeated: boolean }
export interface MemorySearchHit { memory: Memory; score: number; keywordScore: number; tagScore: number; vectorScore: number; edgeScore: number; passedThreshold: boolean }
export interface MemorySearchDebug { excludedBySnapshotCount: number; query: string; config: MemorySearchConfig; relevanceThreshold: number; memoriesInScopeCount: number; candidates: MemorySearchHit[] }

/** Matches every field of operit_model::MemoryAutoSaveStatus. */
export interface MemoryAutoSaveStatus {
  ownerKey: string;
  pendingCandidates: number;
  pendingChats: number;
  processingCandidates: number;
  failedCandidates: number;
  nextRunAtMs: number;
  minutesUntilNextRun: number;
  lastError: string;
}

/** Carries the exact generic chat directory summary, without fabricating absent ChatHistory fields. */
export interface MemoryChat {
  id: string; title: string; messageCount: number; createdAt: string; updatedAt: string;
  isCurrent: boolean; inputTokens: number; outputTokens: number;
}

/** Reports surviving bound chats alongside bindings whose Core conversation no longer exists. */
export interface MemoryChatListing { chats: MemoryChat[]; missingChatIds: string[] }

/** Uses only message fields actually supplied by the generic chat message reader. */
export interface MemoryChatMessage {
  sender: string; content: string; timestamp: number; variantIndex: number; variantCount: number; provider: string; modelName: string;
}

/** Persists one planned extraction window, including the original source-message count. */
export interface MemoryJobWindow { chatId: string; chatTitle: string; messages: MemoryChatMessage[]; sourceMessageCount: number }
/** Persists the private rebuild cursor in the same authoritative owner snapshot. */
export interface MemoryRebuildTask {
  /** Identifies the device on which this rebuild was requested. */
  producerNodeId?: string;
  id: string; windows: MemoryJobWindow[]; nextWindow: number;
}
/** Stores a real provider embedding, keyed by exact configured source and input text. */
export interface MemoryEmbedding { id: string; endpoint: string; model: string; text: string; vector: number[]; updatedAt: number }
/** Reports actual committed domain operations for a manual or background extraction. */
export interface MemoryExtractionResult { ownerKey: string; created: number; updated: number; merged: number; links: number; profileUpdated: boolean; skipped: number }

/** Matches the complete MessagePart serde record used by extraction windows. */
export interface MemoryMessagePart {
  partId: string;
  sequence: number;
  kind: "markdown" | "thinking" | "tool_call" | "tool_result" | "status";
  content: string;
  toolCallId: string | null;
  toolName: string | null;
  attributes: Record<string, string>;
}

/** Describes an opaque JSON value without inventing the transport's stream implementation. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** Matches the explicit arguments of MemoryManagementService::startRebuild. */
export interface MemoryRebuild {
  chatIds: string[];
  windowMessageCount: number;
  fromInclusive: number | null;
  toInclusive: number | null;
}

/** Matches every field of operit_model::MemoryRebuildProgress. */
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

export type Screen = (ctx: ComposeDslContext) => ComposeNode;
export type Theme = ComposeThemeSnapshot;
/** Holds the complete plugin-owned memory space in the same durable snapshot as its owner. */
export interface MemorySpace {
  ownerKey: string;
  memories: Memory[];
  links: MemoryLink[];
  chunks: DocumentChunk[];
  candidates: MemoryCandidate[];
  settings: MemorySettings;
  searchConfig: MemorySearchConfig;
  userDocumentPath: string;
  rebuildProgress: MemoryRebuildProgress;
  rebuildTask: MemoryRebuildTask | null;
  embeddings: MemoryEmbedding[];
}
/** Keeps scheduler state independent of searchable memory sources and vectors. */
export type MemoryJobState = Omit<MemorySpace, "memories" | "links" | "chunks" | "embeddings">;

/** Owns the file schema for this plugin only; no runtime-wide storage schema is imposed. */
export interface MemoryState {
  version: 1;
  memoryPreferences: GlobalMemoryPreferences;
  memoryRecall: MemoryRecallSettings;
  stores: Store[];
  owners: MemorySpace[];
}
/** Reports actual memory and relationship changes performed by a portable import. */
export interface MemoryImportResult { newMemories: number; updatedMemories: number; skippedMemories: number; newLinks: number }

/** Projects an explicit record-extension selection; this DTO is never stored in plugin files. */
export interface ChatBinding { chatId: string; selection: string }

/** Stages an owner document edit for the same serialized service operation. */
export interface UserDocumentWrite { ownerKey: string; path: string; content: string; newDocument: boolean }

/** The memory editor's directory snapshot: libraries, owners, and global preferences only. */
export interface MemorySnapshot {
  memoryOwnerKeys: string[];
  memoryPreferences: GlobalMemoryPreferences;
  memoryRecall: MemoryRecallSettings;
  stores: Store[];
}

/** Keeps UI and registered domain commands on one finite, plugin-owned request contract. */
export type Request =
  | { action: "snapshot" }
  | { action: "createMemoryLibrary"; ownerKey: string }
  | { action: "readGlobalMemoryPreferences" }
  | { action: "readChatMemoryAutoSaveStatus"; chatId: string }
  | { action: "updateCurrentChatMemory"; chatId: string }
  | { action: "retryFailedCandidates"; chatId: string }
  | { action: "clearFailedCandidates"; chatId: string }
  | { action: "retryFailedCandidates"; ownerKey: string }
  | { action: "clearFailedCandidates"; ownerKey: string }
  | { action: "writeGlobalMemoryPreference"; key: keyof GlobalMemoryPreferences; value: boolean }
  | { action: "readMemoryRecallSettings" }
  | { action: "writeMemoryRecallSettings"; settings: MemoryRecallSettings }
  | { action: "searchMemoryDebug"; ownerKey: string; query: string; config: MemorySearchConfig; relevanceThreshold: number }
  | { action: "previewMemorySearch"; ownerKey: string; query: string; folderPath: string | null }
  | { action: "readMemoryLink"; ownerKey: string; linkId: string }
  | { action: "readUser"; ownerKey: string }
  | { action: "writeUser"; ownerKey: string; content: string }
  | ({ action: "graph"; ownerKey: string } & MemoryPageOptions)
  | ({ action: "memoryPage"; ownerKey: string } & MemoryPageOptions)
  | { action: "searchMemory"; ownerKey: string; query: string }
  | { action: "searchMemories"; options: MemorySearchOptions }
  | { action: "saveMemory"; ownerKey: string; title: string; originalTitle: string | null; content: string; folderPath: string; tags: string; contentType: string; source: string; credibility: number; importance: number }
  | { action: "deleteMemory"; ownerKey: string; title: string }
  | { action: "createLink"; ownerKey: string; sourceTitle: string; targetTitle: string; linkType: string; weight: number; description: string }
  | { action: "deleteLink"; ownerKey: string; linkId: string }
  | { action: "updateLink"; ownerKey: string; linkId: string; linkType: string; weight: number; description: string }
  | { action: "readMemorySettings"; ownerKey: string }
  | { action: "writeMemorySettings"; ownerKey: string; settings: MemorySettings }
  | { action: "readMemorySearchConfig"; ownerKey: string }
  | { action: "writeMemorySearchConfig"; ownerKey: string; config: MemorySearchConfig }
  | { action: "writeMemoryOwnerSettings"; ownerKey: string; settings: MemorySettings; config: MemorySearchConfig }
  | { action: "listStores" }
  | { action: "saveStore"; store: StoreValues; create: boolean }
  | { action: "deleteStore"; id: string }
  | { action: "listMemoryFolders"; ownerKey: string }
  | { action: "readMemoryAutoSaveStatus"; ownerKey: string }
  | { action: "listMemoryChats"; ownerKey: string }
  | { action: "pruneMissingChatBindings"; ownerKey: string }
  | { action: "updateChatMemory"; ownerKey: string; chatId: string }
  | { action: "autoCategorizeMemory"; ownerKey: string }
  | { action: "startMemoryRebuild"; ownerKey: string; rebuild: MemoryRebuild }
  | { action: "readMemoryRebuildProgress"; ownerKey: string }
  | { action: "cancelMemoryRebuild"; ownerKey: string }
  | { action: "rebuildMemoryEmbeddings"; ownerKey: string }
  | { action: "exportMemory"; ownerKey: string }
  | { action: "importMemory"; ownerKey: string; content: string; strategy: "SKIP" | "UPDATE" | "CREATE_NEW" };

/** Maps every finite editor action to the exact result returned by its service branch. */
export interface RequestResults {
  snapshot: MemorySnapshot;
  createMemoryLibrary: MemorySnapshot;
  readGlobalMemoryPreferences: GlobalMemoryPreferences;
  readChatMemoryAutoSaveStatus: MemoryAutoSaveStatus;
  updateCurrentChatMemory: MemoryExtractionResult;
  retryFailedCandidates: { retried: number };
  clearFailedCandidates: { cleared: number };
  writeGlobalMemoryPreference: GlobalMemoryPreferences;
  readMemoryRecallSettings: MemoryRecallSettings;
  writeMemoryRecallSettings: MemoryRecallSettings;
  searchMemoryDebug: MemorySearchDebug;
  previewMemorySearch: MemorySearchDebug;
  readMemoryLink: MemoryLink;
  readUser: UserDocument;
  writeUser: { saved: boolean; };
  graph: MemoryGraphPage;
  memoryPage: MemoryPage;
  searchMemory: Memory[];
  searchMemories: Memory[];
  saveMemory: { saved: true };
  deleteMemory: { saved: true };
  createLink: { saved: true };
  deleteLink: { saved: true };
  updateLink: { saved: true };
  readMemorySettings: MemorySettings;
  writeMemorySettings: MemorySettings;
  readMemorySearchConfig: MemorySearchConfig;
  writeMemorySearchConfig: MemorySearchConfig;
  writeMemoryOwnerSettings: { settings: MemorySettings; config: MemorySearchConfig };
  listStores: Store[];
  saveStore: MemorySnapshot;
  deleteStore: MemorySnapshot;
  listMemoryFolders: string[];
  readMemoryAutoSaveStatus: MemoryAutoSaveStatus;
  listMemoryChats: MemoryChatListing;
  pruneMissingChatBindings: { removedChatIds: string[]; removedCandidateIds: string[] };
  updateChatMemory: MemoryExtractionResult;
  autoCategorizeMemory: number;
  startMemoryRebuild: MemoryRebuildProgress;
  readMemoryRebuildProgress: MemoryRebuildProgress;
  cancelMemoryRebuild: MemoryRebuildProgress;
  rebuildMemoryEmbeddings: number;
  exportMemory: { ownerKey: string; content: string; };
  importMemory: { ownerKey: string; result: MemoryImportResult; };
}

/** Preserves the response type selected by the request action across service and IPC calls. */
export type RequestOutput<R extends Request = Request> = RequestResults[R["action"]];
