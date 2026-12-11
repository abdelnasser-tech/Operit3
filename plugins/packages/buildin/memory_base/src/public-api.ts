import type { MemoryQueryRequest, MemoryQueryResult, DomainInput, DomainOutput } from "./api";
import { parseDomainPayload, parseMemoryQueryRequest } from "./domain";
import { MemoryTools } from "./runtime-tools/memory";
import { dispatchDomain } from "./service-runtime";
export { onMemoryMessagePersisted, onMemoryInterval, registerMemoryJobHooks } from "./memory-jobs/hooks";

const memoryQueries = new MemoryTools(dispatchDomain);

/** Executes participant-bound memory queries through the provider's shared repository and query state. */
export async function memoryQueryApi(event: ToolPkg.PublicApiEvent<MemoryQueryRequest>): Promise<MemoryQueryResult> {
  const input = parseMemoryQueryRequest(event.payload);
  return memoryQueries.execute("query_memory", {
    query: input.query,
    limit: input.limit,
    ...(input.snapshotId === null ? {} : { snapshot_id: input.snapshotId }),
  }, { chatId: null, participantId: input.participantId, callerName: event.callerPackage });
}

/** Executes one built-in recall query through the same participant-bound snapshot state. */
export async function memoryRecallQuery(participantId: string, query: string, limit: number, snapshotId: string | null): Promise<MemoryQueryResult> {
  return memoryQueries.execute("query_memory", {
    query,
    limit,
    ...(snapshotId === null ? {} : { snapshot_id: snapshotId }),
  }, { chatId: null, participantId, callerName: null });
}

/** Executes memory.chat.list through the sole private database-backed service. */
export async function memoryChatListApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.chat.list">>): Promise<DomainOutput<"memory.chat.list">> {
  return dispatchDomain("memory.chat.list", parseDomainPayload("memory.chat.list", event.payload));
}

/** Executes memory.chat.update through the sole private database-backed service. */
export async function memoryChatUpdateApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.chat.update">>): Promise<DomainOutput<"memory.chat.update">> {
  return dispatchDomain("memory.chat.update", parseDomainPayload("memory.chat.update", event.payload));
}

/** Executes memory.chat.pruneMissing through the sole private database-backed service. */
export async function memoryChatPruneMissingApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.chat.pruneMissing">>): Promise<DomainOutput<"memory.chat.pruneMissing">> {
  return dispatchDomain("memory.chat.pruneMissing", parseDomainPayload("memory.chat.pruneMissing", event.payload));
}

/** Executes memory.categorize through the sole private database-backed service. */
export async function memoryCategorizeApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.categorize">>): Promise<DomainOutput<"memory.categorize">> {
  return dispatchDomain("memory.categorize", parseDomainPayload("memory.categorize", event.payload));
}

/** Executes memory.rebuild.start through the sole private database-backed service. */
export async function memoryRebuildStartApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.rebuild.start">>): Promise<DomainOutput<"memory.rebuild.start">> {
  return dispatchDomain("memory.rebuild.start", parseDomainPayload("memory.rebuild.start", event.payload));
}

/** Executes memory.rebuild.progress through the sole private database-backed service. */
export async function memoryRebuildProgressApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.rebuild.progress">>): Promise<DomainOutput<"memory.rebuild.progress">> {
  return dispatchDomain("memory.rebuild.progress", parseDomainPayload("memory.rebuild.progress", event.payload));
}

/** Executes memory.candidates.retryFailed through the sole private database-backed service. */
export async function memoryCandidatesRetryFailedApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.candidates.retryFailed">>): Promise<DomainOutput<"memory.candidates.retryFailed">> {
  return dispatchDomain("memory.candidates.retryFailed", parseDomainPayload("memory.candidates.retryFailed", event.payload));
}

/** Executes memory.candidates.clearFailed through the sole private database-backed service. */
export async function memoryCandidatesClearFailedApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.candidates.clearFailed">>): Promise<DomainOutput<"memory.candidates.clearFailed">> {
  return dispatchDomain("memory.candidates.clearFailed", parseDomainPayload("memory.candidates.clearFailed", event.payload));
}

/** Executes memory.rebuild.cancel through the sole private database-backed service. */
export async function memoryRebuildCancelApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.rebuild.cancel">>): Promise<DomainOutput<"memory.rebuild.cancel">> {
  return dispatchDomain("memory.rebuild.cancel", parseDomainPayload("memory.rebuild.cancel", event.payload));
}

/** Executes memory.embeddings.rebuild through the sole private database-backed service. */
export async function memoryEmbeddingsRebuildApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.embeddings.rebuild">>): Promise<DomainOutput<"memory.embeddings.rebuild">> {
  return dispatchDomain("memory.embeddings.rebuild", parseDomainPayload("memory.embeddings.rebuild", event.payload));
}

/** Executes memory.candidate.enqueue through the sole private database-backed service. */
export async function memoryCandidateEnqueueApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.candidate.enqueue">>): Promise<DomainOutput<"memory.candidate.enqueue">> {
  return dispatchDomain("memory.candidate.enqueue", parseDomainPayload("memory.candidate.enqueue", event.payload));
}

/** Queries document chunks through the same persisted repository and scoring implementation. */
export async function memoryChunksApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.chunks">>): Promise<DomainOutput<"memory.chunks">> {
  return dispatchDomain("memory.chunks", parseDomainPayload("memory.chunks", event.payload));
}

/** Executes full-filter search through the sole file service and its real embedding cache. */
export async function memorySearchWithOptionsApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.searchWithOptions">>): Promise<DomainOutput<"memory.searchWithOptions">> {
  return dispatchDomain("memory.searchWithOptions", parseDomainPayload("memory.searchWithOptions", event.payload));
}

/** Validates and executes the snapshot public domain method. */
export async function snapshotApi(event: ToolPkg.PublicApiEvent<DomainInput<"snapshot">>): Promise<DomainOutput<"snapshot">> {
  return dispatchDomain("snapshot", parseDomainPayload("snapshot", event.payload));
}

/** Validates and executes the memory.shared.list public domain method. */
export async function memorySharedListApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.shared.list">>): Promise<DomainOutput<"memory.shared.list">> {
  return dispatchDomain("memory.shared.list", parseDomainPayload("memory.shared.list", event.payload));
}

/** Validates and executes the memory.shared.create public domain method. */
export async function memorySharedCreateApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.shared.create">>): Promise<DomainOutput<"memory.shared.create">> {
  return dispatchDomain("memory.shared.create", parseDomainPayload("memory.shared.create", event.payload));
}

/** Validates and executes the memory.shared.rename public domain method. */
export async function memorySharedRenameApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.shared.rename">>): Promise<DomainOutput<"memory.shared.rename">> {
  return dispatchDomain("memory.shared.rename", parseDomainPayload("memory.shared.rename", event.payload));
}

/** Validates and executes the memory.shared.delete public domain method. */
export async function memorySharedDeleteApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.shared.delete">>): Promise<DomainOutput<"memory.shared.delete">> {
  return dispatchDomain("memory.shared.delete", parseDomainPayload("memory.shared.delete", event.payload));
}

/** Validates and executes the memory.user.read public domain method. */
export async function memoryUserReadApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.user.read">>): Promise<DomainOutput<"memory.user.read">> {
  return dispatchDomain("memory.user.read", parseDomainPayload("memory.user.read", event.payload));
}

/** Validates and executes the memory.user.write public domain method. */
export async function memoryUserWriteApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.user.write">>): Promise<DomainOutput<"memory.user.write">> {
  return dispatchDomain("memory.user.write", parseDomainPayload("memory.user.write", event.payload));
}

/** Validates and executes the memory.user.path public domain method. */
export async function memoryUserPathApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.user.path">>): Promise<DomainOutput<"memory.user.path">> {
  return dispatchDomain("memory.user.path", parseDomainPayload("memory.user.path", event.payload));
}

/** Validates and executes the memory.settings.read public domain method. */
export async function memorySettingsReadApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.settings.read">>): Promise<DomainOutput<"memory.settings.read">> {
  return dispatchDomain("memory.settings.read", parseDomainPayload("memory.settings.read", event.payload));
}

/** Validates and executes the memory.settings.write public domain method. */
export async function memorySettingsWriteApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.settings.write">>): Promise<DomainOutput<"memory.settings.write">> {
  return dispatchDomain("memory.settings.write", parseDomainPayload("memory.settings.write", event.payload));
}

/** Validates and executes the memory.searchConfig.read public domain method. */
export async function memorySearchConfigReadApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.searchConfig.read">>): Promise<DomainOutput<"memory.searchConfig.read">> {
  return dispatchDomain("memory.searchConfig.read", parseDomainPayload("memory.searchConfig.read", event.payload));
}

/** Validates and executes the memory.searchConfig.write public domain method. */
export async function memorySearchConfigWriteApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.searchConfig.write">>): Promise<DomainOutput<"memory.searchConfig.write">> {
  return dispatchDomain("memory.searchConfig.write", parseDomainPayload("memory.searchConfig.write", event.payload));
}

/** Validates and executes the memory.graph public domain method. */
export async function memoryGraphApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.graph">>): Promise<DomainOutput<"memory.graph">> {
  return dispatchDomain("memory.graph", parseDomainPayload("memory.graph", event.payload));
}

/** Executes a bounded relationship query through a durable exported callback. */
export async function memoryLinksApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.links">>): Promise<DomainOutput<"memory.links">> {
  return dispatchDomain("memory.links", parseDomainPayload("memory.links", event.payload));
}

/** Validates and executes the memory.list public domain method. */
export async function memoryListApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.list">>): Promise<DomainOutput<"memory.list">> {
  return dispatchDomain("memory.list", parseDomainPayload("memory.list", event.payload));
}

/** Validates and executes the memory.search public domain method. */
export async function memorySearchApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.search">>): Promise<DomainOutput<"memory.search">> {
  return dispatchDomain("memory.search", parseDomainPayload("memory.search", event.payload));
}

/** Validates and executes the memory.get public domain method. */
export async function memoryGetApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.get">>): Promise<DomainOutput<"memory.get">> {
  return dispatchDomain("memory.get", parseDomainPayload("memory.get", event.payload));
}

/** Validates and executes the memory.create public domain method. */
export async function memoryCreateApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.create">>): Promise<DomainOutput<"memory.create">> {
  return dispatchDomain("memory.create", parseDomainPayload("memory.create", event.payload));
}

/** Validates and executes the memory.update public domain method. */
export async function memoryUpdateApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.update">>): Promise<DomainOutput<"memory.update">> {
  return dispatchDomain("memory.update", parseDomainPayload("memory.update", event.payload));
}

/** Validates and deletes the exact string-addressed memory record through the shared service. */
export async function memoryDeleteApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.delete">>): Promise<DomainOutput<"memory.delete">> {
  return dispatchDomain("memory.delete", parseDomainPayload("memory.delete", event.payload));
}

/** Validates and moves string-addressed memory records through the shared service. */
export async function memoryMoveApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.move">>): Promise<DomainOutput<"memory.move">> {
  return dispatchDomain("memory.move", parseDomainPayload("memory.move", event.payload));
}

/** Validates and executes the memory.link.create public domain method. */
export async function memoryLinkCreateApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.link.create">>): Promise<DomainOutput<"memory.link.create">> {
  return dispatchDomain("memory.link.create", parseDomainPayload("memory.link.create", event.payload));
}

/** Validates and updates the exact string-addressed relationship through the shared service. */
export async function memoryLinkUpdateApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.link.update">>): Promise<DomainOutput<"memory.link.update">> {
  return dispatchDomain("memory.link.update", parseDomainPayload("memory.link.update", event.payload));
}

/** Validates and deletes the exact string-addressed relationship through the shared service. */
export async function memoryLinkDeleteApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.link.delete">>): Promise<DomainOutput<"memory.link.delete">> {
  return dispatchDomain("memory.link.delete", parseDomainPayload("memory.link.delete", event.payload));
}

/** Validates and executes the memory.export public domain method. */
export async function memoryExportApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.export">>): Promise<DomainOutput<"memory.export">> {
  return dispatchDomain("memory.export", parseDomainPayload("memory.export", event.payload));
}

/** Validates and executes the memory.import public domain method. */
export async function memoryImportApi(event: ToolPkg.PublicApiEvent<DomainInput<"memory.import">>): Promise<DomainOutput<"memory.import">> {
  return dispatchDomain("memory.import", parseDomainPayload("memory.import", event.payload));
}

/** Registers the memory public APIs. */
export function registerDomainApis(): void {
  ToolPkg.registerApi<MemoryQueryRequest, MemoryQueryResult>({ name: "memory.query", function: memoryQueryApi });
  ToolPkg.registerApi<DomainInput<"memory.searchWithOptions">, DomainOutput<"memory.searchWithOptions">>({ name: "memory.searchWithOptions", function: memorySearchWithOptionsApi });
  ToolPkg.registerApi<DomainInput<"memory.chunks">, DomainOutput<"memory.chunks">>({ name: "memory.chunks", function: memoryChunksApi });
  ToolPkg.registerApi<DomainInput<"memory.candidate.enqueue">, DomainOutput<"memory.candidate.enqueue">>({ name: "memory.candidate.enqueue", function: memoryCandidateEnqueueApi });
  ToolPkg.registerApi<DomainInput<"memory.embeddings.rebuild">, DomainOutput<"memory.embeddings.rebuild">>({ name: "memory.embeddings.rebuild", function: memoryEmbeddingsRebuildApi });
  ToolPkg.registerApi<DomainInput<"memory.rebuild.cancel">, DomainOutput<"memory.rebuild.cancel">>({ name: "memory.rebuild.cancel", function: memoryRebuildCancelApi });
  ToolPkg.registerApi<DomainInput<"memory.rebuild.progress">, DomainOutput<"memory.rebuild.progress">>({ name: "memory.rebuild.progress", function: memoryRebuildProgressApi });
  ToolPkg.registerApi<DomainInput<"memory.candidates.retryFailed">, DomainOutput<"memory.candidates.retryFailed">>({ name: "memory.candidates.retryFailed", function: memoryCandidatesRetryFailedApi });
  ToolPkg.registerApi<DomainInput<"memory.candidates.clearFailed">, DomainOutput<"memory.candidates.clearFailed">>({ name: "memory.candidates.clearFailed", function: memoryCandidatesClearFailedApi });
  ToolPkg.registerApi<DomainInput<"memory.rebuild.start">, DomainOutput<"memory.rebuild.start">>({ name: "memory.rebuild.start", function: memoryRebuildStartApi });
  ToolPkg.registerApi<DomainInput<"memory.categorize">, DomainOutput<"memory.categorize">>({ name: "memory.categorize", function: memoryCategorizeApi });
  ToolPkg.registerApi<DomainInput<"memory.chat.update">, DomainOutput<"memory.chat.update">>({ name: "memory.chat.update", function: memoryChatUpdateApi });
  ToolPkg.registerApi<DomainInput<"memory.chat.pruneMissing">, DomainOutput<"memory.chat.pruneMissing">>({ name: "memory.chat.pruneMissing", function: memoryChatPruneMissingApi });
  ToolPkg.registerApi<DomainInput<"memory.chat.list">, DomainOutput<"memory.chat.list">>({ name: "memory.chat.list", function: memoryChatListApi });
  ToolPkg.registerApi<DomainInput<"snapshot">, DomainOutput<"snapshot">>({ name: "snapshot", function: snapshotApi });
  ToolPkg.registerApi<DomainInput<"memory.shared.list">, DomainOutput<"memory.shared.list">>({ name: "memory.shared.list", function: memorySharedListApi });
  ToolPkg.registerApi<DomainInput<"memory.shared.create">, DomainOutput<"memory.shared.create">>({ name: "memory.shared.create", function: memorySharedCreateApi });
  ToolPkg.registerApi<DomainInput<"memory.shared.rename">, DomainOutput<"memory.shared.rename">>({ name: "memory.shared.rename", function: memorySharedRenameApi });
  ToolPkg.registerApi<DomainInput<"memory.shared.delete">, DomainOutput<"memory.shared.delete">>({ name: "memory.shared.delete", function: memorySharedDeleteApi });
  ToolPkg.registerApi<DomainInput<"memory.user.read">, DomainOutput<"memory.user.read">>({ name: "memory.user.read", function: memoryUserReadApi });
  ToolPkg.registerApi<DomainInput<"memory.user.write">, DomainOutput<"memory.user.write">>({ name: "memory.user.write", function: memoryUserWriteApi });
  ToolPkg.registerApi<DomainInput<"memory.user.path">, DomainOutput<"memory.user.path">>({ name: "memory.user.path", function: memoryUserPathApi });
  ToolPkg.registerApi<DomainInput<"memory.settings.read">, DomainOutput<"memory.settings.read">>({ name: "memory.settings.read", function: memorySettingsReadApi });
  ToolPkg.registerApi<DomainInput<"memory.settings.write">, DomainOutput<"memory.settings.write">>({ name: "memory.settings.write", function: memorySettingsWriteApi });
  ToolPkg.registerApi<DomainInput<"memory.searchConfig.read">, DomainOutput<"memory.searchConfig.read">>({ name: "memory.searchConfig.read", function: memorySearchConfigReadApi });
  ToolPkg.registerApi<DomainInput<"memory.searchConfig.write">, DomainOutput<"memory.searchConfig.write">>({ name: "memory.searchConfig.write", function: memorySearchConfigWriteApi });
  ToolPkg.registerApi<DomainInput<"memory.graph">, DomainOutput<"memory.graph">>({ name: "memory.graph", function: memoryGraphApi });
  ToolPkg.registerApi<DomainInput<"memory.links">, DomainOutput<"memory.links">>({ name: "memory.links", function: memoryLinksApi });
  ToolPkg.registerApi<DomainInput<"memory.list">, DomainOutput<"memory.list">>({ name: "memory.list", function: memoryListApi });
  ToolPkg.registerApi<DomainInput<"memory.search">, DomainOutput<"memory.search">>({ name: "memory.search", function: memorySearchApi });
  ToolPkg.registerApi<DomainInput<"memory.get">, DomainOutput<"memory.get">>({ name: "memory.get", function: memoryGetApi });
  ToolPkg.registerApi<DomainInput<"memory.create">, DomainOutput<"memory.create">>({ name: "memory.create", function: memoryCreateApi });
  ToolPkg.registerApi<DomainInput<"memory.update">, DomainOutput<"memory.update">>({ name: "memory.update", function: memoryUpdateApi });
  ToolPkg.registerApi<DomainInput<"memory.delete">, DomainOutput<"memory.delete">>({ name: "memory.delete", function: memoryDeleteApi });
  ToolPkg.registerApi<DomainInput<"memory.move">, DomainOutput<"memory.move">>({ name: "memory.move", function: memoryMoveApi });
  ToolPkg.registerApi<DomainInput<"memory.link.create">, DomainOutput<"memory.link.create">>({ name: "memory.link.create", function: memoryLinkCreateApi });
  ToolPkg.registerApi<DomainInput<"memory.link.update">, DomainOutput<"memory.link.update">>({ name: "memory.link.update", function: memoryLinkUpdateApi });
  ToolPkg.registerApi<DomainInput<"memory.link.delete">, DomainOutput<"memory.link.delete">>({ name: "memory.link.delete", function: memoryLinkDeleteApi });
  ToolPkg.registerApi<DomainInput<"memory.export">, DomainOutput<"memory.export">>({ name: "memory.export", function: memoryExportApi });
  ToolPkg.registerApi<DomainInput<"memory.import">, DomainOutput<"memory.import">>({ name: "memory.import", function: memoryImportApi });
}
