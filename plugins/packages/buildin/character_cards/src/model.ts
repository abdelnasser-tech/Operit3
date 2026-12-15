import type { ComposeDslContext, ComposeNode, ComposeThemeSnapshot } from "../../../../types/v201/compose-dsl";

/** Identifies the one shared memory library every character reads and writes. Memory is global, never per character. */
export const GLOBAL_MEMORY_STORE_ID = "global";
/** The single memory owner key used by every character, regardless of any card binding. */
export const GLOBAL_MEMORY_OWNER_KEY = "shared:" + GLOBAL_MEMORY_STORE_ID;
/** Display name of the one shared memory library. */
export const GLOBAL_MEMORY_STORE_NAME = "Memory";

export interface Definition { id: string; title: string; icon: string; order: number }

/** Defines the complete plugin-owned character record with single-direction references to independent configurations. */
export interface Card {
  id: string;
  name: string;
  description: string;
  characterSetting: string;
  openingStatement: string;
  otherContentChat: string;
  otherContentVoice: string;
  avatarUri: string | null;
  attachedTagIds: string[];
  advancedCustomPrompt: string;
  marks: string;
  chatModelBindingMode: string;
  chatModelId: string | null; chatProviderId: string | null;
  ttsConfigId: string | null;
  themeConfigId: string | null;
  memoryBindingMode: string;
  sharedMemoryId: string | null;
  sharedMemoryMounts: SharedMemoryMount[];
  toolAccessConfig: ToolAccessConfig;
  /** Explicit manual display position; lower values render first. Persisted so role order survives storage key sorting. */
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface SharedMemoryMount { sharedMemoryId: string; readable: boolean; writable: boolean }
export interface ToolAccessConfig {
  enabled: boolean;
  allowedBuiltinTools: string[];
  allowedPackages: string[];
  allowedSkills: string[];
  allowedMcpServers: string[];
}

/** Defines a plugin-owned role-composition group with its own independent theme reference. */
export interface Group {
  id: string;
  name: string;
  description: string;
  /** Stores an explicit custom portrait; released records without this field use member portraits. */
  avatarUri?: string | null;
  members: GroupMember[];
  themeConfigId: string | null;
  createdAt: number;
  updatedAt: number;
}
export interface GroupMember { characterCardId: string; orderIndex: number }

/** Stores a manual conversation group independently from role-composition groups or Core chat fields. */
export interface ConversationGroupRecord {
  id: string;
  ownerSelection: string | null;
  name: string;
  chatIds: string[];
  displayOrder: number;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}
/** Requires an explicit scope and pin state when creating a genuinely new empty manual group. */
/** Restricts manual group edits to their independent editable metadata. */
/** Reports explicit membership without inventing an ungrouped record. */
/** Releases all manual memberships without deleting any host chats. */

export type GroupValues = Pick<Group, "id" | "name" | "description" | "avatarUri" | "members" | "themeConfigId">;

/** Matches the complete serde record in operit_model::Memory::SharedMemoryStore. */
export interface Store { id: string; name: string; createdAt: number; updatedAt: number }
export type StoreValues = Pick<Store, "id" | "name">;

/** Matches the complete serde record in operit_model::PromptTag. */
export interface Tag {
  id: string;
  name: string;
  description: string;
  promptContent: string;
  tagType: "TONE" | "CHARACTER" | "FUNCTION" | "CUSTOM";
  createdAt: number;
  updatedAt: number;
}
export type TagValues = Pick<Tag, "name" | "description" | "promptContent" | "tagType">;
export type TagEdit = TagValues & { id: string };
export interface TagChanges {
  created: { draftId: string; values: TagValues }[];
  updated: TagEdit[];
  deleted: string[];
}

/** Matches the externally tagged serde enum in operit_model::ActivePrompt. */
export type ActivePrompt = { CharacterCard: { id: string } } | { CharacterGroup: { id: string } } | { Model: { id: "chat" } };

/** Matches ProviderModelSummary without inventing the absent modelName field. */
export interface ModelSummary {
  providerId: string;
  providerName: string;
  providerTypeId: string;
  endpoint: string;
  modelId: string;
  capabilities: { directImage: boolean; directAudio: boolean; directVideo: boolean; toolCall: boolean };
  pricing: ModelPricing | null;
}
export interface ModelPricing {
  billingMode: "TOKEN" | "COUNT";
  inputPricePerMillion: number;
  cachedInputPricePerMillion: number | null;
  cacheWritePricePerMillion: number | null;
  outputPricePerMillion: number;
  pricePerRequest: number;
  currency: "CNY" | "USD";
}

/** Matches the complete serde record in operit_model::TtsConfig. */
export interface TtsConfig {
  id: string;
  name: string;
  providerType: string;
  endpoint: string;
  apiKey: string;
  model: string;
  voice: string;
  responseFormat: string;
  speed: number;
  httpMethod: string;
  requestBody: string;
  contentType: string;
  headers: { name: string; value: string }[];
  responsePipeline: { stepType: string; path: string; headers: { name: string; value: string }[] }[];
  createdAt: number;
  updatedAt: number;
}

/** Exposes selectable source identities from the actual host tool registries. */
export interface ToolCatalogEntry { name: string; displayName: string; description: string }
export interface ToolCatalog {
  builtinTools: ToolCatalogEntry[];
  packages: ToolCatalogEntry[];
  skills: ToolCatalogEntry[];
  mcpServers: ToolCatalogEntry[];
}



/** Aggregates independent canonical reads only after every requested read succeeds. */
export interface GlobalMemoryPreferences { userDescriptionEnabled: boolean; autoUpdateEnabled: boolean }

export interface Snapshot {
  cards: Card[];
  groups: Group[];
  stores: Store[];
  tags: Tag[];
  models: ModelSummary[];
  ttsConfigs: TtsConfig[];
  toolCatalog: ToolCatalog;
  active: ActivePrompt;
}

/** Keeps UI and registered domain commands on one finite, plugin-owned request contract. */
export type Request =
  | { action: "snapshot" }
  | { action: "listThemeChoices" }
  | { action: "listCharacters" }
  | { action: "getCharacter"; id: string }
  | { action: "saveCharacter"; card: Card; create: boolean; tagChanges: TagChanges }
  | { action: "deleteCharacter"; id: string }
  | { action: "activate"; type: "card" | "group"; id: string }
  | { action: "readActive" }
  | { action: "listBindableChats" }
  | { action: "readChatBinding"; chatId: string }
  | { action: "writeChatBinding"; chatId: string; selection: string }
  | { action: "deleteChatBinding"; chatId: string }
  | { action: "listGroups" }
  | { action: "getGroup"; id: string }
  | { action: "saveGroup"; group: GroupValues; create: boolean }
  | { action: "deleteGroup"; id: string }
  | { action: "listTags" }
  | { action: "saveTag"; tag: TagEdit; create: boolean }
  | { action: "deleteTag"; id: string }
  | { action: "listStores" }
  | { action: "listModels" }
  | { action: "listTtsConfigs" }
  | { action: "readToolCatalog" }
  | { action: "resolveMemoryOwner"; characterId: string }
  | { action: "combinePrompts"; characterId: string; additionalTagIds: string[]; promptFunctionType: "CHAT" | "VOICE" }
  | ({ action: "importCharacter" } & import("./api").DomainInput<"character.import">)
  | { action: "exportCharacter"; id: string; format: "operit" | "tavern" }
  | { action: "importGroup"; content: string }
  | { action: "exportGroup"; id: string };


/** Carries the exact generic chat directory summary, without fabricating absent ChatHistory fields. */
export interface MemoryChat {
  id: string; title: string; messageCount: number; createdAt: string; updatedAt: string;
  isCurrent: boolean; inputTokens: number; outputTokens: number;
}

/** Reports surviving bound chats alongside bindings whose Core conversation no longer exists. */
export interface MemoryChatListing { chats: MemoryChat[]; missingChatIds: string[] }


/** Reports actual committed domain operations for a manual or background extraction. */
export interface MemoryExtractionResult { ownerKey: string; created: number; updated: number; merged: number; links: number; profileUpdated: boolean; skipped: number }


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

/** Owns the file schema for this plugin only; no runtime-wide storage schema is imposed. */
export interface CharacterState {
  version: 1;
  cards: Card[];
  groups: Group[];
  tags: Tag[];
  active: ActivePrompt;
  conversationGroups: ConversationGroupRecord[];
}
/** Reports the result of a validated identity-preserving character or group backup import. */
export interface BackupImportResult { new: number; updated: number; skipped: number; total: number }
/** Reports actual memory and relationship changes performed by a portable import. */
export interface MemoryImportResult { newMemories: number; updatedMemories: number; skippedMemories: number; newLinks: number }
/** Supplies external directories explicitly; the file repository never impersonates their owner. */
export interface CharacterDirectories {
  /** Reads complete model summaries from their real configured source. */
  listModels(): Promise<ModelSummary[]>;
  /** Reads complete TTS configurations from their real configured source. */
  listTtsConfigs(): Promise<TtsConfig[]>;
  /** Reads the real builtin, package, skill and MCP source directories. */
  readToolCatalog(): Promise<ToolCatalog>;
}

/** Projects an explicit record-extension selection; this DTO is never stored in plugin files. */
export interface ChatBinding { chatId: string; selection: string }

/** Supplies history and its explicit nullable role binding to the batch picker. */
export interface BindableChat {
  id: string; title: string; updatedAt: string; messageCount: number;
  isCurrent: boolean; selection: string | null;
}


/** Maps every finite editor action to the exact result returned by its service branch. */
export interface RequestResults {
  snapshot: Snapshot;
  listThemeChoices: import("./selection-application").ThemeChoice[];
  listCharacters: Card[];
  getCharacter: Card;
  saveCharacter: Snapshot;
  deleteCharacter: Snapshot;
  activate: Snapshot;
  readActive: ActivePrompt;
  listBindableChats: BindableChat[];
  readChatBinding: import("./api").ChatBindingRecord;
  writeChatBinding: import("./api").ChatBindingRecord;
  deleteChatBinding: { chatId: string; deleted: boolean; };
  listGroups: Group[];
  getGroup: Group;
  saveGroup: Snapshot;
  deleteGroup: Snapshot;
  listTags: Tag[];
  saveTag: Tag;
  deleteTag: Snapshot;
  listStores: Store[];
  listModels: ModelSummary[];
  listTtsConfigs: TtsConfig[];
  readToolCatalog: ToolCatalog;
  resolveMemoryOwner: string;
  combinePrompts: string;
  importCharacter: Snapshot;
  exportCharacter: string;
  importGroup: Snapshot;
  exportGroup: string;
}

/** Preserves the response type selected by the request action across service and IPC calls. */
export type RequestOutput<R extends Request = Request> = RequestResults[R["action"]];
