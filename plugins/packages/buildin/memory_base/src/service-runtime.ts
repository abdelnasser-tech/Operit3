import type { DomainInput, DomainOperation, DomainOutput } from "./api";
import { executeDomain, dispatch as executeRequest } from "./operations";
import { parseDomainPayload } from "./domain";
import { MemoryJobRunner } from "./memory-jobs/scheduler";
import { listMemoryChats, pruneMissingMemoryChats } from "./memory-jobs/chat";
import type { MemoryRepositoryOwner } from "./canonical";
import type { Request, RequestOutput, MemorySnapshot } from "./model";
import { getRepository, recoverRepository } from "./repository-runtime";
import { traceMemoryLoad } from "./diagnostics";

export interface MemoryBaseService {
  readGlobalMemoryPreferences(): Promise<
    import("./model").GlobalMemoryPreferences
  >;
  /** Advances genuine persisted jobs using this service's same repository owner. */
  runMemoryJobs(): Promise<{
    owners: number;
    rebuildWindows: number;
    candidateBatches: number;
  }>;
  /** Dispatches an editor or registered domain command through the supplied canonical port. */
  dispatch<R extends Request>(request: R): Promise<RequestOutput<R>>;
  /** Reads configuration records without loading memory data. */
  snapshot(): Promise<MemorySnapshot>;
  /** Reads only one referenced shared memory library. */
  getStore(id: string): Promise<import("./model").Store>;
  /** Pins exact USER.md bytes for this runtime's conversation and owner; unbound reads stay current. */
  readConversationUserPreferences(chatId: string | null, participantId: string | null, ownerKey: string): Promise<string>;
  /** Executes an exact typed domain method on the same service dependency. */
  dispatchDomain<K extends DomainOperation>(
    operation: K,
    input: DomainInput<K>,
  ): Promise<DomainOutput<K>>;
}

/** Shares indexed readers and editing transactions across plugin entry points. */
export function createMemoryBaseService(
  owner: MemoryRepositoryOwner,
): MemoryBaseService {
  const jobs = new MemoryJobRunner(owner);
  const conversationUserPreferences = new Map<string, Promise<string>>();
  /** Executes the discriminated editor request while preserving its complete result union. */
  function dispatchRequest<R extends Request>(
    request: R,
  ): Promise<RequestOutput<R>>;
  /** Executes the discriminated editor request while preserving its complete result union. */
  function dispatchRequest(request: Request): Promise<RequestOutput> {
    switch (request.action) {
      case "snapshot":
        return owner.readConfigurationSnapshot();
      case "listMemoryChats":
        return listMemoryChats(request.ownerKey, owner);
      case "pruneMissingChatBindings":
        return owner.run((repository) => pruneMissingMemoryChats(request.ownerKey, repository));
      case "readGlobalMemoryPreferences":
        return owner.readGlobalMemoryPreferences();
      case "readMemoryRecallSettings":
        return owner.readMemoryRecallSettings();
      case "readMemorySettings":
        return owner.readMemorySettings(request.ownerKey);
      case "readMemorySearchConfig":
        return owner.readMemorySearchConfig(request.ownerKey);
      case "readUser":
        return owner.readUser(request.ownerKey);
    }
    return owner.run(
      /** Executes ordinary editor operations against this same serialized snapshot. */
      (repository) => executeRequest(request, repository),
    );
  }
  const service: MemoryBaseService = {
    /** Runs the private job scheduler without constructing another store or business service. */
    runMemoryJobs: () => jobs.tick(),
    /** Reads only the metadata flags needed by prompt composition. */
    readGlobalMemoryPreferences: () => owner.readGlobalMemoryPreferences(),
    /** Pins exact USER.md bytes for this runtime's conversation, role and owner; unbound reads stay current. */
    readConversationUserPreferences(chatId, participantId, ownerKey) {
      if (chatId === null) return service.dispatchDomain("memory.user.read", { ownerKey }).then(
        /** Returns current document bytes when there is no conversation identity to retain. */
        document => document.content,
      );
      const key = JSON.stringify([chatId, participantId, ownerKey]);
      const existing = conversationUserPreferences.get(key);
      if (existing !== undefined) return existing;
      const pending = service.dispatchDomain("memory.user.read", { ownerKey }).then(
        /** Retains empty profiles as well as populated documents without normalizing their bytes. */
        document => document.content,
      ).catch(
        /** Removes an unsuccessful read while propagating its original error to all waiting callers. */
        error => { conversationUserPreferences.delete(key); throw error; },
      );
      conversationUserPreferences.set(key, pending);
      return pending;
    },
    /** Reads only one referenced shared memory library. */
    getStore: (id) => owner.getStore(id),
    /** Preserves action-specific results through the shared service dispatcher. */
    dispatch: dispatchRequest,
    /** Reads configuration records without loading memory data. */
    snapshot: () => owner.readConfigurationSnapshot(),
    /** Routes reads directly and keeps mutations in the editing transaction. */
    dispatchDomain<K extends DomainOperation>(
      operation: K,
      input: DomainInput<K>,
    ): Promise<DomainOutput<K>> {
      switch (operation) {
        case "snapshot":
          return owner.readConfigurationSnapshot() as Promise<DomainOutput<K>>;
        case "memory.shared.list":
          return owner.listStores() as Promise<DomainOutput<K>>;
        case "memory.chat.list":
          return listMemoryChats(
            parseDomainPayload("memory.chat.list", input).ownerKey,
            owner,
          ) as Promise<DomainOutput<K>>;
        case "memory.chat.pruneMissing":
          return owner.run((repository) =>
            pruneMissingMemoryChats(
              parseDomainPayload("memory.chat.pruneMissing", input).ownerKey,
              repository,
            )) as Promise<DomainOutput<K>>;
        case "memory.settings.read":
          return owner.readMemorySettings(
            parseDomainPayload("memory.settings.read", input).ownerKey,
          ) as Promise<DomainOutput<K>>;
        case "memory.searchConfig.read":
          return owner.readMemorySearchConfig(
            parseDomainPayload("memory.searchConfig.read", input).ownerKey,
          ) as Promise<DomainOutput<K>>;
        case "memory.user.read":
          return owner.readUser(
            parseDomainPayload("memory.user.read", input).ownerKey,
          ) as Promise<DomainOutput<K>>;
        case "memory.user.path": {
          const { ownerKey } = parseDomainPayload("memory.user.path", input);
          return owner
            .readUserPath(ownerKey)
            .then((path) => ({ ownerKey, path })) as Promise<DomainOutput<K>>;
        }
      }
      return owner.run(
        /** Runs non-selection APIs without touching independent current configurations. */
        (repository) => executeDomain(operation, input, repository),
      );
    },
  };
  return service;
}

let service: Promise<MemoryBaseService> | undefined;

/** Opens the shared main-runtime service only on first use. */
export function getService(): Promise<MemoryBaseService> {
  return service ??= getRepository().then(owner => createMemoryBaseService(owner));
}

/** Initializes the same service used by first calls when the application lifecycle is dispatched. */
export async function initializeService(): Promise<void> {
  await getService();
}

/** Replaces the failed service promise only for explicit repair. */
export async function recoverService(): Promise<void> {
  const owner = await recoverRepository();
  service = Promise.resolve(createMemoryBaseService(owner));
}

/** Dispatches a UI operation only after the retained initialization has succeeded. */
export async function dispatch<R extends Request>(request: R): Promise<RequestOutput<R>> {
  return traceMemoryLoad(3, "main.request." + request.action, async () => (await getService()).dispatch(request));
}

/** Executes a typed domain method on the same initialized business service. */
export async function dispatchDomain<K extends DomainOperation>(operation: K, input: DomainInput<K>): Promise<DomainOutput<K>> {
  return traceMemoryLoad(3, "main.domain." + operation, async () => (await getService()).dispatchDomain(operation, input));
}

/** Advances genuine memory jobs through the one retained main-runtime business service. */
export async function runMemoryJobs(): Promise<{ owners: number; rebuildWindows: number; candidateBatches: number }> {
  return (await getService()).runMemoryJobs();
}
