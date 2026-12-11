import type { DomainInput, DomainOperation, DomainOutput } from "./api";
import { parseDomainPayload } from "./domain";
import { enqueueCandidate, startMemoryRebuild } from "./memory-jobs/scheduler";
import { memoryJobProducer } from "./memory-jobs/producer";
import { listMemoryChats, pruneMissingMemoryChats } from "./memory-jobs/chat";
import type { MemoryRepository } from "./canonical";
import type { Memory, MemoryOwner, MemorySearchOptions, MemorySettings, MemorySearchConfig, Request, RequestOutput, MemorySnapshot, Store, StoreValues, MemoryLink } from "./model";
import { GLOBAL_MEMORY_OWNER_KEY } from "./model";
import { assertBoolean, assertMemory, assertMemorySettings, assertObject, assertSearchConfig, assertSearchOptions, assertString, assertStrings, normalizeNames, requireId, requireName, assertNumber } from "./validation";
import { uuid } from "./identity";
import { autoCategorizeMemory, updateChatMemory } from "./memory-jobs/analysis";
import { rebuildMemoryEmbeddings } from "./memory-jobs/embeddings";
import { MEMORY_SEARCH_THRESHOLD } from "./memory-search";
import { decodeMemoryBackup, exportMemoryBackup } from "./backup";

/** Builds the editor aggregate exclusively from independent real canonical reads. */
export async function snapshot(host: MemoryRepository): Promise<MemorySnapshot> {
  const [stores, memoryPreferences, memoryRecall, memoryOwnerKeys] = await Promise.all([
    host.listStores(),
    host.readGlobalMemoryPreferences(),
    host.readMemoryRecallSettings(),
    host.listMemoryOwnerKeys(),
  ]);
  return { memoryOwnerKeys, stores, memoryPreferences, memoryRecall };
}

/** Requires exactly one canonical record instead of silently choosing an ambiguous identity. */
function findRecord<T extends { id: string }>(
  values: T[],
  id: string,
  label: string,
): T {
  let found: T | undefined;
  for (const value of values) {
    if (value.id !== id) continue;
    if (found !== undefined) throw new Error(`${label} ID already exists: ${id}`);
    found = value;
  }
  if (found === undefined) throw new Error(`${label} does not exist: ${id}`);
  return found;
}

/** Creates or renames an authoritative shared store without copying its metadata into plugin config. */
export async function saveStore(
  store: StoreValues,
  create: boolean,
  host: MemoryRepository,
): Promise<Store> {
  assertObject(store, "Shared memory library");
  assertBoolean(create, "Memory library creation flag");
  const name = requireName(store.name, "Shared memory library name");
  let saved: Store;
  if (create) saved = await host.createStore(name);
  else {
    const id = requireId(store.id, "Shared memory library ID");
    findRecord(
      await host.listStores(),
      id,
      "Shared memory library",
    );
    saved = await host.renameStore(id, name);
  }
  return saved;
}

/** Parses the exact shared memory namespace without guessing strings. */
export function parseOwner(ownerKey: string): MemoryOwner {
  assertString(ownerKey, "Memory library ID");
  const parts = ownerKey.split(":");
  if (parts.length !== 2 || parts[0] !== "shared" || !/^[^:\s]+$/.test(parts[1]))
    throw new Error("Invalid memory library ID format");
  return { kind: "SHARED", id: parts[1] };
}

/** Resolves the chat's memory owner: every chat, model-only or character-bound, uses the one shared library. */
async function menuMemoryOwner(chatId: string, _host: MemoryRepository): Promise<string> {
  requireId(chatId, "memory menu chat id");
  return GLOBAL_MEMORY_OWNER_KEY;
}

/** Requires the selected owner to exist in the canonical shared store registry. */
export async function requireOwner(
  ownerKey: string,
  host: Pick<MemoryRepository, "listStores">,
): Promise<MemoryOwner> {
  const owner = parseOwner(ownerKey);
  findRecord(
    await host.listStores(),
    owner.id,
    "Shared memory library",
  );
  return owner;
}

/** Builds the graph exclusively from one database page and its bounded internal relationships. */
export async function graph(ownerKey: string, host: MemoryRepository, options: import("./model").MemoryPageOptions = {}): Promise<import("./model").MemoryGraphPage> {
  await requireOwner(ownerKey, host);
  const page = await host.readMemoryPage(ownerKey, options), byId = new Map(page.items.map(item => [item.id, item]));
  const links = page.items.length ? await host.readMemoryLinks(ownerKey, { memoryIds: [...byId.keys()], limit: 1000 }) : [];
  return { ...page, graph: {
    nodes: page.items.map(item => ({ id: item.uuid, label: item.title, color: item.isDocumentNode ? 0xFF9575CD : 0xFFD3D3D3, metadata: { memoryId: item.id } })),
    edges: links.map(link => { const source = byId.get(link.sourceMemoryId)!, target = byId.get(link.targetMemoryId)!; return { id: link.id, sourceId: source.uuid, targetId: target.uuid, label: link.type_, weight: link.weight, metadata: { description: link.description }, isCrossFolderLink: source.folderPath !== target.folderPath }; }),
  } };
}

/** Normalizes a user-selected folder using the canonical slash-delimited repository contract. */
function normalizeFolderPath(value: string | null): string | null {
  if (value === null) return null;
  const parts: string[] = [];
  for (const part of value.replace(/\\/g, "/").split("/")) {
    const name = part.trim();
    if (name !== "") parts.push(name);
  }
  return parts.length === 0 ? null : parts.join("/");
}

/** Performs full-record canonical search with explicit owner scope and explicit filters. */
export async function searchMemories(
  options: MemorySearchOptions,
  host: MemoryRepository,
): Promise<Memory[]> {
  assertSearchOptions(options);
  await requireOwner(options.ownerKey, host);
  return await host.searchMemories({
      ...options,
      folderPath: normalizeFolderPath(options.folderPath),
    });
}

/** Saves full settings through the owner service rather than writing preference files. */
export async function writeMemorySettings(
  ownerKey: string,
  settings: MemorySettings,
  host: MemoryRepository,
): Promise<MemorySettings> {
  assertMemorySettings(settings);
  await requireOwner(ownerKey, host);
  await host.writeMemorySettings(ownerKey, { ...settings });
  return host.readMemorySettings(ownerKey);
}

/** Saves all search configuration fields through the canonical owner service. */
export async function writeMemorySearchConfig(
  ownerKey: string,
  config: MemorySearchConfig,
  host: MemoryRepository,
): Promise<MemorySearchConfig> {
  assertSearchConfig(config);
  await requireOwner(ownerKey, host);
  await host.writeMemorySearchConfig(ownerKey, { ...config });
  return host.readMemorySearchConfig(ownerKey);
}

/** Dispatches plugin-owned domain operations against the explicitly supplied plugin-local repository. */
export function dispatch<R extends Request>(
  request: R,
  host: MemoryRepository,
): Promise<RequestOutput<R>>;

/** Executes the complete discriminated editor protocol against one canonical repository. */
export async function dispatch(
  request: Request,
  host: MemoryRepository,
): Promise<RequestOutput> {
  assertObject(request, "Memory request");
  switch (request.action) {
    case "snapshot":
      return snapshot(host);
    case "readGlobalMemoryPreferences":
      return host.readGlobalMemoryPreferences();
    case "readChatMemoryAutoSaveStatus":
      return host.readMemoryAutoSaveStatus(
        await menuMemoryOwner(request.chatId, host),
      );
    case "updateCurrentChatMemory":
      return executeDomain(
        "memory.chat.update",
        {
          ownerKey: await menuMemoryOwner(request.chatId, host),
          chatId: request.chatId,
        },
        host,
      );
    case "retryFailedCandidates":
    case "clearFailedCandidates":
      return executeDomain(
        request.action === "retryFailedCandidates" ? "memory.candidates.retryFailed" : "memory.candidates.clearFailed",
        { ownerKey: "ownerKey" in request ? request.ownerKey : await menuMemoryOwner(request.chatId, host) },
        host,
      );
    case "writeGlobalMemoryPreference":
      return host.writeGlobalMemoryPreference(request.key, request.value);
    case "readMemoryRecallSettings":
      return host.readMemoryRecallSettings();
    case "writeMemoryRecallSettings":
      return host.writeMemoryRecallSettings(request.settings);
    case "previewMemorySearch": {
      await requireOwner(request.ownerKey, host);
      const [config, recall] = await Promise.all([host.readMemorySearchConfig(request.ownerKey), host.readMemoryRecallSettings()]);
      const result = await host.searchMemoryDebug({ ownerKey: request.ownerKey, query: request.query,
        folderPath: request.folderPath, relevanceThreshold: MEMORY_SEARCH_THRESHOLD,
        createdAtStartMs: null, createdAtEndMs: null, limit: recall.limit }, config, false);
      return { ...result, candidates: result.candidates.filter(hit => hit.passedThreshold) };
    }
    case "searchMemoryDebug": {
      await requireOwner(request.ownerKey, host);
      assertSearchConfig(request.config);
      return host.searchMemoryDebug(
        {
          ownerKey: request.ownerKey,
          query: request.query,
          folderPath: null,
          relevanceThreshold: request.relevanceThreshold,
          createdAtStartMs: null,
          createdAtEndMs: null,
        },
        request.config,
      );
    }
    case "readMemoryLink":
      await requireOwner(request.ownerKey, host);
      return host.readMemoryLink(request.ownerKey, request.linkId);
    case "createMemoryLibrary":
      await host.createMemoryLibrary(request.ownerKey);
      return snapshot(host);
    case "listStores":
      return host.listStores();
    case "saveStore":
      await saveStore(request.store, request.create, host);
      return snapshot(host);
    case "deleteStore":
      await host.deleteStore(requireId(request.id, "Shared memory library ID"));
      return snapshot(host);
    case "readUser":
      return executeDomain("memory.user.read", { ownerKey: request.ownerKey }, host);
    case "writeUser":
      await executeDomain("memory.user.write", { ownerKey: request.ownerKey, content: request.content }, host);
      return { saved: true };
    case "graph":
      return graph(request.ownerKey, host, request);
    case "memoryPage":
      await requireOwner(request.ownerKey, host);
      return host.readMemoryPage(request.ownerKey, request);
    case "searchMemory":
      return searchMemories(
        {
          ownerKey: request.ownerKey,
          query: request.query,
          folderPath: null,
          relevanceThreshold: 0,
          createdAtStartMs: null,
          createdAtEndMs: null,
        },
        host,
      );
    case "searchMemories":
      return searchMemories(request.options, host);
    case "saveMemory": {
      const values = {
        title: request.title,
        content: request.content,
        contentType: request.contentType.trim(),
        source: request.source.trim(),
        credibility: request.credibility,
        importance: request.importance,
        folderPath: request.folderPath,
        tags: normalizeNames(request.tags.split(",")),
      };
      if (request.originalTitle === null) await executeDomain("memory.create", { ownerKey: request.ownerKey, values }, host);
      else await executeDomain("memory.update", { ownerKey: request.ownerKey, originalTitle: request.originalTitle, changes: values }, host);
      return { saved: true };
    }
    case "deleteMemory": {
      const { item } = await executeDomain("memory.get", { ownerKey: request.ownerKey, title: request.title }, host);
      await executeDomain("memory.delete", { ownerKey: request.ownerKey, id: item.id }, host);
      return { saved: true };
    }
    case "createLink":
      await executeDomain("memory.link.create", { ownerKey: request.ownerKey, sourceTitle: request.sourceTitle, targetTitle: request.targetTitle, linkType: request.linkType, weight: request.weight, description: request.description }, host);
      return { saved: true };
    case "deleteLink":
      await executeDomain("memory.link.delete", { ownerKey: request.ownerKey, linkId: request.linkId }, host);
      return { saved: true };
    case "updateLink":
      await executeDomain("memory.link.update", { ownerKey: request.ownerKey, linkId: request.linkId, changes: { linkType: request.linkType, weight: request.weight, description: request.description } }, host);
      return { saved: true };
    case "readMemorySettings": {
      await requireOwner(request.ownerKey, host);
      const settings = await host.readMemorySettings(request.ownerKey);
      assertMemorySettings(settings);
      return settings;
    }
    case "writeMemorySettings":
      return writeMemorySettings(request.ownerKey, request.settings, host);
    case "readMemorySearchConfig": {
      await requireOwner(request.ownerKey, host);
      const config = await host.readMemorySearchConfig(request.ownerKey);
      assertSearchConfig(config);
      return config;
    }
    case "writeMemorySearchConfig":
      return writeMemorySearchConfig(request.ownerKey, request.config, host);
    case "writeMemoryOwnerSettings": {
      // Validate both drafts before mutation; the repository owner publishes this entire request atomically.
      assertMemorySettings(request.settings);
      assertSearchConfig(request.config);
      await requireOwner(request.ownerKey, host);
      return host.writeMemoryOwnerSettings(request.ownerKey, request.settings, request.config);
    }
    case "listMemoryFolders":
      await requireOwner(request.ownerKey, host);
      return host.listMemoryFolders(request.ownerKey);
    case "readMemoryAutoSaveStatus":
      await requireOwner(request.ownerKey, host);
      return host.readMemoryAutoSaveStatus(request.ownerKey);
    case "listMemoryChats":
      return executeDomain(
        "memory.chat.list",
        { ownerKey: request.ownerKey },
        host,
      );
    case "pruneMissingChatBindings":
      return executeDomain(
        "memory.chat.pruneMissing",
        { ownerKey: request.ownerKey },
        host,
      );
    case "updateChatMemory":
      return executeDomain(
        "memory.chat.update",
        { ownerKey: request.ownerKey, chatId: request.chatId },
        host,
      );
    case "autoCategorizeMemory":
      return executeDomain(
        "memory.categorize",
        { ownerKey: request.ownerKey },
        host,
      );
    case "startMemoryRebuild":
      return executeDomain(
        "memory.rebuild.start",
        { ownerKey: request.ownerKey, rebuild: request.rebuild },
        host,
      );
    case "readMemoryRebuildProgress":
      return executeDomain(
        "memory.rebuild.progress",
        { ownerKey: request.ownerKey },
        host,
      );
    case "cancelMemoryRebuild":
      return executeDomain(
        "memory.rebuild.cancel",
        { ownerKey: request.ownerKey },
        host,
      );
    case "rebuildMemoryEmbeddings":
      return executeDomain(
        "memory.embeddings.rebuild",
        { ownerKey: request.ownerKey },
        host,
      );
    case "exportMemory":
      return executeDomain("memory.export", { ownerKey: request.ownerKey }, host);
    case "importMemory":
      return executeDomain("memory.import", { ownerKey: request.ownerKey, content: request.content, strategy: request.strategy }, host);
    default: {
      const action: never = request;
      throw new Error(`Unknown memory request: ${JSON.stringify(action)}`);
    }
  }
}

type DomainHandlers = { [K in DomainOperation]: (input: DomainInput<K>, host: MemoryRepository) => Promise<DomainOutput<K>> };

/** Applies a complete relationship edit to its existing canonical scope and identity. */
async function updateLink(input: DomainInput<"memory.link.update">, host: MemoryRepository): Promise<{ ownerKey: string; link: MemoryLink }> {
  await requireOwner(input.ownerKey, host);
  const original = await host.readMemoryLink(input.ownerKey, input.linkId);
  const changes: { type_?: string; weight?: number; description?: string } = {};
  if (Object.prototype.hasOwnProperty.call(input.changes, "linkType")) changes.type_ = requireName(input.changes.linkType, "Link type");
  if (Object.prototype.hasOwnProperty.call(input.changes, "weight")) { assertNumber(input.changes.weight, "Link strength", 0, 1); changes.weight = input.changes.weight; }
  if (Object.prototype.hasOwnProperty.call(input.changes, "description")) changes.description = input.changes.description;
  const value = { ...original, ...changes };
  const link = await host.updateLink(input.ownerKey, original.id, { type_: value.type_, weight: value.weight, description: value.description });
  return { ownerKey: input.ownerKey, link };
}

/** Implements repository-owned domain operations through the editor's actual business service. */
const handlers: DomainHandlers = {
  /** Reads the complete real editor aggregate. */
  snapshot: (_input, host) => snapshot(host),
  /** Ranks persisted document source vectors without writing during retrieval. */
  "memory.chunks": (input, repository) => repository.searchMemoryChunks(input.ownerKey, input.memoryId, input.query, input.count, input.start),
  /** Searches bounded records and document chunks with one operation-scoped query vector. */
  "memory.searchWithOptions": async (input, repository) => {
    await requireOwner(input.ownerKey, repository);
    return repository.searchMemoryPage({ ...input, folderPath: normalizeFolderPath(input.folderPath) });
  },
  /** Lists actual owner-bound generic chat summaries. */
  "memory.chat.list": (input, repository) => listMemoryChats(input.ownerKey, repository),
  "memory.chat.pruneMissing": (input, repository) => pruneMissingMemoryChats(input.ownerKey, repository),
  /** Extracts real chat messages through the configured functional MEMORY model. */
  "memory.chat.update": (input, repository) => updateChatMemory(input.ownerKey, input.chatId, repository),
  /** Performs genuine ten-record functional categorization in the same operation. */
  "memory.categorize": (input, repository) => autoCategorizeMemory(input.ownerKey, repository),
  /** Stores a complete requested rebuild plan for real interval execution. */
  "memory.rebuild.start": (input, repository) => startMemoryRebuild(input.ownerKey, input.rebuild, repository),
  /** Reads the real durable job counters. */
  "memory.rebuild.progress": (input, repository) => repository.readMemoryRebuildProgress(input.ownerKey),
  /** Records an explicit cancellation before another source window may be processed. */
  "memory.rebuild.cancel": async (input, repository) => { await repository.cancelMemoryRebuild(input.ownerKey); return repository.readMemoryRebuildProgress(input.ownerKey); },
  /** Rebuilds actual configured provider embeddings using generic HTTP. */
  "memory.embeddings.rebuild": (input, repository) => rebuildMemoryEmbeddings(input.ownerKey, repository),
  /** Enqueues only actual persisted message sources and genuine bound owners. */
  "memory.candidate.enqueue": (input, repository) => enqueueCandidate(input, repository),
  /** Returns genuine terminal failures to the pending queue for one later interval retry. */
  "memory.candidates.retryFailed": async (input, repository) => ({ retried: await repository.recoverFailedCandidates(input.ownerKey, await memoryJobProducer()) }),
  /** Removes genuine terminal failures from the owner queue. */
  "memory.candidates.clearFailed": async (input, repository) => ({ cleared: await repository.recoverFailedCandidates(input.ownerKey, null) }),
  "memory.shared.list": (_input, host) => host.listStores(),
  /** Creates the canonical shared store. */
  "memory.shared.create": (input, host) => saveStore({ id: "", name: input.name }, true, host),
  /** Renames the selected canonical shared store. */
  "memory.shared.rename": (input, host) => saveStore({ id: input.id, name: input.name }, false, host),
  /** Removes the shared store. Character mounts are detached best-effort when Characters is on; with Characters off there is nothing to detach. */
  "memory.shared.delete": async (input, host) => {
    await host.deleteStore(input.id);
    try {
      await ToolPkg.callDependency<{ sharedId: string }, { sharedId: string; detached: number }>("com.operit.character_cards", "memory.shared.detach", { sharedId: input.id });
    } catch {
      // Characters off, paused, or suspended: no mounts exist to detach.
    }
    return { sharedId: input.id, deleted: true };
  },
  "memory.user.read": async (input, host) => { await requireOwner(input.ownerKey, host); return host.readUser(input.ownerKey); },
  /** Writes owner-scoped USER.md without touching preference files. */
  "memory.user.write": async (input, host) => { await requireOwner(input.ownerKey, host); await host.writeUser(input.ownerKey, input.content); return { ownerKey: input.ownerKey, contentLength: input.content.length, updated: true }; },
  /** Reads the real plugin-owned USER.md path accepted by Files. */
  "memory.user.path": async (input, host) => { await requireOwner(input.ownerKey, host); return { ownerKey: input.ownerKey, path: await host.readUserPath(input.ownerKey) }; },
  "memory.settings.read": async (input, host) => { await requireOwner(input.ownerKey, host); return host.readMemorySettings(input.ownerKey); },
  /** Writes complete canonical owner settings. */
  "memory.settings.write": (input, host) => writeMemorySettings(input.ownerKey, input.settings, host),
  /** Reads the complete persisted search configuration. */
  "memory.searchConfig.read": async (input, host) => { await requireOwner(input.ownerKey, host); return host.readMemorySearchConfig(input.ownerKey); },
  /** Writes every persisted search configuration field. */
  "memory.searchConfig.write": (input, host) => writeMemorySearchConfig(input.ownerKey, input.config, host),
  /** Reads the actual repository graph with canonical UUID nodes. */
  "memory.graph": async (input, host) => ({ ownerKey: input.ownerKey, ...await graph(input.ownerKey, host, input) }),
  /** Reads one bounded filtered page in the selected owner scope. */
  "memory.list": async (input, host) => { await requireOwner(input.ownerKey, host); return { ownerKey: input.ownerKey, ...await host.readMemoryPage(input.ownerKey, input) }; },
  /** Resolves exact endpoint filters before querying bounded relationships. */
  "memory.links": async (input, host) => { await requireOwner(input.ownerKey, host); const source = input.sourceTitle === undefined ? undefined : (await host.readMemoryByTitle(input.ownerKey, input.sourceTitle)).id, target = input.targetTitle === undefined ? undefined : (await host.readMemoryByTitle(input.ownerKey, input.targetTitle)).id; return { links: await host.readMemoryLinks(input.ownerKey, { ...input, sourceMemoryId: source, targetMemoryId: target }) }; },
  /** Searches complete repository records with the original explicit editor search filters. */
  "memory.search": async (input, host) => ({ ownerKey: input.ownerKey, query: input.query, items: await searchMemories({ ...input, folderPath: null, relevanceThreshold: 0, createdAtStartMs: null, createdAtEndMs: null }, host) }),
  /** Resolves an exact title to one complete canonical memory. */
  "memory.get": async (input, host) => ({ ownerKey: input.ownerKey, item: await host.readMemoryByTitle(input.ownerKey, input.title) }),
  /** Initializes an intentional full new record and writes all memory metadata in the plugin snapshot. */
  "memory.create": async (input, host) => {
    await requireOwner(input.ownerKey, host);
    const values = { id: "", uuid: "", contentType: "text", source: "", credibility: 0.5, importance: 0.5,
      documentPath: null, isDocumentNode: false, chunkIndexFilePath: null, folderPath: null, createdAt: 0, updatedAt: 0,
      lastAccessedAt: 0, tags: [] as string[], properties: [], ...input.values };
    assertStrings(values.tags, "Memory tags");
    const tags = []; for (const name of normalizeNames(values.tags)) tags.push({ id: uuid(), name });
    const memory = { ...values, id: "", uuid: "", title: requireName(values.title, "Memory title"), tags };
    const item = await host.saveMemory(input.ownerKey, memory); assertMemory(item);
    return { ownerKey: input.ownerKey, item, created: true };
  },
  /** Merges every supplied memory field into its full canonical record while preserving untouched metadata. */
  "memory.update": async (input, host) => {
    const original = await host.readMemoryByTitle(input.ownerKey, input.originalTitle);
    if (input.expectedId !== undefined && input.expectedId !== original.id) throw new Error("Memory identity changed since editing began");
    const changes = { ...input.changes };
    const tags = [];
    if (Object.prototype.hasOwnProperty.call(changes, "tags")) { assertStrings(changes.tags, "Memory tags"); for (const name of normalizeNames(changes.tags)) tags.push({ id: uuid(), name }); }
    else for (const tag of original.tags) tags.push(tag);
    const memory = { ...original, ...changes, id: original.id, tags };
    assertMemory(memory);
    const item = await host.saveMemory(input.ownerKey, memory); assertMemory(item);
    return { ownerKey: input.ownerKey, item, updated: true };
  },
  /** Deletes the exact owner-scoped canonical memory id. */
  "memory.delete": async (input, host) => { await requireOwner(input.ownerKey, host); await host.deleteMemory(input.ownerKey, input.id); return { ownerKey: input.ownerKey, id: input.id, deleted: true }; },
  /** Moves the explicitly selected ids using the canonical repository's bulk operation. */
  "memory.move": async (input, host) => {
    await requireOwner(input.ownerKey, host);
    const selected = new Set(input.ids);
    await host.moveMemories(input.ownerKey, [...selected], input.folderPath);
    return { ownerKey: input.ownerKey, ids: [...selected], folder: input.folderPath, moved: selected.size };
  },
  /** Resolves exact source and target records before creating a canonical relationship. */
  "memory.link.create": async (input, host) => {
    await requireOwner(input.ownerKey, host);
    const source = await host.readMemoryByTitle(input.ownerKey, input.sourceTitle), target = await host.readMemoryByTitle(input.ownerKey, input.targetTitle);
    if (source.id === target.id) throw new Error("Cannot create a link from a memory to itself");
    const link = await host.createLink(input.ownerKey, { sourceMemoryId: source.id, targetMemoryId: target.id, type_: requireName(input.linkType, "Link type"), weight: input.weight, description: input.description });
    return { ownerKey: input.ownerKey, link };
  },
  /** Applies a full canonical relationship edit to the selected id. */
  "memory.link.update": (input, host) => updateLink(input, host),
  /** Deletes the exact owner-scoped canonical relationship id. */
  "memory.link.delete": async (input, host) => { await requireOwner(input.ownerKey, host); await host.deleteLink(input.ownerKey, input.linkId); return { ownerKey: input.ownerKey, linkId: input.linkId, deleted: true }; },
  /** Serializes the repository's portable backup format in the plugin. */
  "memory.export": async (input, host) => { await requireOwner(input.ownerKey, host); return { ownerKey: input.ownerKey, content: await exportMemoryBackup(input.ownerKey, host) }; },
  /** Reads one participant's shared-library mounts for runtime tool permission checks. Model-only callers and unresolvable participants have no mounts; the shared global library stays available to them. */
  "memory.participant.mounts": async (input, host) => {
    if (input.participantId === "model:chat") return { participantId: input.participantId, mounts: [] };
    const source = host.participants;
    if (source === null) return { participantId: input.participantId, mounts: [] };
    const participant = await source.getParticipant(input.participantId);
    if (participant === null) return { participantId: input.participantId, mounts: [] };
    return { participantId: participant.id, mounts: [...participant.sharedMemoryMounts] };
  },
  /** Validates the complete portable backup before notification-preserving canonical restoration. */
  "memory.import": async (input, host) => { await requireOwner(input.ownerKey, host); const document = decodeMemoryBackup(input.content); const result = await host.importMemorySpace(input.ownerKey, document.space, input.strategy); await host.writeUser(input.ownerKey, document.userMarkdown); return { ownerKey: input.ownerKey, result }; },
};

/** Validates and invokes one exact typed handler without a CLI, tool alias, or alternate dispatch transport. */
export function executeDomain<K extends DomainOperation>(operation: K, input: DomainInput<K>, host: MemoryRepository): Promise<DomainOutput<K>> {
  return handlers[operation](parseDomainPayload(operation, input), host);
}
