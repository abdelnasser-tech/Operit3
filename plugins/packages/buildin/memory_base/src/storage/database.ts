import type { Storage } from "../../../../../types/v201/storage";
import type {
  GlobalMemoryPreferences,
  MemoryRecallSettings,
  MemorySettings,
  MemorySearchConfig,
  MemoryState,
  MemorySnapshot,
  Store,
  UserDocument,
  UserDocumentWrite,
} from "../model";
import type {
  MemoryChatBindings,
  MemoryRepository,
  MemoryRepositoryOwner,
} from "../canonical";
import { MemoryRepositorySession } from "../repository";
import { createMemorySpace, normalizeMemoryRecallSettings } from "./state";
import { initializeMemoryStorage } from "./initialization";
import { migrateCharacterMemoriesToGlobalLibrary } from "./migrate-global-memory";
import { migrateCharacterCardsSpace } from "./migrate-space";
import { readNextAutoSaveRun } from "./device-schedule";
import {
  clone,
  equal,
  records,
  decodeStateFromRecords,
  storedValue,
  structuredNodes,
} from "./records";
import type { StoredRecord } from "./records";
import { MemoryStorage, configurationNames, document, documents, recordPrefix } from "./preferences";
import type { ConfigurationSnapshot } from "./preferences";
import type { ObjectMutation } from "./memory";
import {
  assertBoolean,
  assertInteger,
  assertObject,
  assertString,
  normalizeMemorySettings,
  assertSearchConfig,
  requireId,
} from "../validation";
import { userDocumentPath } from "./state";
import { traceMemoryLoad } from "../diagnostics";
import type { MemoryParticipantSource } from "../participant-source";

/** Requires the original Files operation result for actual user document writes. */
function completed(result: { successful: boolean; details: string }): void {
  if (!result.successful) throw new Error(result.details);
}

/** Matches the host's per-transaction object-commit ceiling for plugin records. */
const HOST_OBJECT_COMMIT_LIMIT = 1000;

/**
 * Keeps one commit far below the host structured bridge's 1,000,000-node conversion
 * budget, which a full 1000-mutation batch of 1024-dimension embedding vectors exceeds.
 */
const HOST_COMMIT_NODE_LIMIT = 400_000;

/** Counts the envelope nodes one mutation converts beyond its value: wrapper, op, collection, key and expectedVersion. */
const HOST_MUTATION_ENVELOPE_NODES = 5;

/** Splits mutations by host mutation count and estimated bridge nodes; a single oversized record still commits alone. */
function boundedCommitBatches(mutations: ObjectMutation[]): ObjectMutation[][] {
  const batches: ObjectMutation[][] = [];
  let batch: ObjectMutation[] = [];
  let nodes = 0;
  for (const mutation of mutations) {
    const cost =
      (mutation.op === "put" ? structuredNodes(mutation.value) : 0) +
      HOST_MUTATION_ENVELOPE_NODES;
    if (
      batch.length > 0 &&
      (batch.length + 1 > HOST_OBJECT_COMMIT_LIMIT ||
        nodes + cost > HOST_COMMIT_NODE_LIMIT)
    ) {
      batches.push(batch);
      batch = [];
      nodes = 0;
    }
    batch.push(mutation);
    nodes += cost;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

/** Owns record transactions in the persistent synchronized plugin data namespace. */
export class DatabaseMemoryBaseRepository implements MemoryRepositoryOwner {
  /** The character side, when Characters is on. Null means model-only. */
  readonly participants: MemoryParticipantSource | null;
  /** Chat bindings resolve through the character side; null participants mean no bindings exist. */
  readonly chatBindings: MemoryChatBindings;

  /** Retains the host database handle and the optional character side. */
  private constructor(
    private readonly storage: MemoryStorage,
    private readonly directory: string,
    participants: MemoryParticipantSource | null,
  ) {
    this.participants = participants;
    this.chatBindings = {
      findChatBinding: (chatId: string) => this.participants?.findChatBinding(chatId) ?? Promise.resolve(null),
      chatsForMemoryOwner: (ownerKey: string) => this.participants?.chatsForMemoryOwner(ownerKey) ?? Promise.resolve(null),
      deleteChatBinding: (chatId: string) => this.participants?.deleteChatBinding(chatId) ?? Promise.resolve({ chatId, deleted: false }),
    };
  }

  /** Opens storage and initializes first-install records without retaining a synchronized domain snapshot. */
  static async open(
    participants: MemoryParticipantSource | null = null,
  ): Promise<DatabaseMemoryBaseRepository> {
    const directory = ToolPkg.getSpaceDataDir();
    if (typeof directory !== "string" || directory.trim() === "")
      throw new Error("Plugin data directory is unavailable");
    await traceMemoryLoad(1, "storage.space.migrate", () => migrateCharacterCardsSpace(directory));
    const storage = await MemoryStorage.open();
    const repository = new DatabaseMemoryBaseRepository(storage, directory, participants);
    try {
      await traceMemoryLoad(1, "storage.initialize", () => initializeMemoryStorage(storage));
      await traceMemoryLoad(1, "storage.memory.migrate-global", () => migrateCharacterMemoriesToGlobalLibrary(storage, directory));
      await traceMemoryLoad(1, "storage.metadata.read", () => repository.readMetadata());
      return repository;
    } catch (error) {
      try { await traceMemoryLoad(1, "storage.close", () => storage.close()); }
      catch (cleanupError) { throw Object.assign(new Error("Memory initialization and handle cleanup failed"), { cause: error, cleanupError }); }
      throw error;
    }
  }

  /** Combines complete JSON preferences with independently stored memory records for a domain session. */
  private async readRecords(configuration: ConfigurationSnapshot): Promise<StoredRecord[]> {
    const rows: StoredRecord[] = [];
    for (const name of configurationNames) {
      for (const [key, value] of configuration[name].entries()) {
        if (key.startsWith(recordPrefix)) rows.push({ collection: name, key: key.slice(recordPrefix.length), value: clone(value), version: null });
      }
    }
    rows.push(...(await this.storage.memory.read("owners")).map(
      /** Carries only owner metadata into the configuration edit snapshot. */ entry => ({ collection: "owners", ...entry })));
    return rows;
  }

  /** Opens a configuration edit session while memory operations access database records directly. */
  async run<T>(action: (repository: MemoryRepository) => Promise<T>): Promise<T> {
    const metadata = (await this.storage.metadata.data()).get<Storage.Value>("state");
    if (metadata === undefined) throw new Error("Memory database metadata disappeared");
    const configuration = await this.storage.data(), rows = await this.readRecords(configuration);
    assertObject(metadata, "memory metadata");
    const before = decodeStateFromRecords(metadata, rows), state = clone(before);
    const session = new MemoryRepositorySession(state, this.directory, this.participants, this.storage.memory);
    const result = await action(session), documents = session.documentWrites();
    const removed = before.owners.filter(/** Selects explicitly removed owner namespaces. */ owner => !state.owners.some(/** Matches retained owner identities. */ retained => retained.ownerKey === owner.ownerKey))
      .map(/** Resolves the removed owner's document directory. */ owner => this.directory + "/" + owner.userDocumentPath.slice(0, owner.userDocumentPath.lastIndexOf("/")));
    if (!equal(before, state) || documents.length !== 0) await this.publish(state, rows, documents, removed, metadata);
    return result;
  }

  /** Uses each native owner's immutable snapshot without retrying business callbacks. */
  private async readConsistent<T>(read: () => Promise<T>): Promise<T> {
    return read();
  }

/** Reads configuration records only; memory content and vectors remain in their own queries. */
  readConfigurationSnapshot(): Promise<MemorySnapshot> {
    return this.readConsistent(async () => {
      const [stores, metadata] = await Promise.all([
        this.storage.configuration.stores.data().then(preferences => documents<Store>(preferences)),
        this.readMetadata(),
      ]);
      const memoryOwnerKeys = (await this.storage.memory.query("SELECT key FROM plugin_objects WHERE collection='owners' ORDER BY key")).map(row => String(row.key));
      return { stores, memoryOwnerKeys, ...metadata };
    });
  }

  /** Reads complete shared-library JSON documents. */
  listStores(): Promise<Store[]> {
    return this.readConsistent(async () => documents<Store>(await this.storage.configuration.stores.data()));
  }

  /** Reads one referenced shared library without scanning unrelated stores. */
  getStore(id: string): Promise<Store> {
    requireId(id, "Shared memory library ID");
    return this.readConsistent(async () => {
      const value = document<Store>(await this.storage.configuration.stores.data(), id);
      if (value === undefined) throw new Error("Shared memory not found: " + id);
      assertObject(value, "Shared memory library");
      requireId(value.id, "Shared memory library ID");
      assertString(value.name, "Shared memory library name");
      assertInteger(value.createdAt, "Memory library created time", 0);
      assertInteger(value.updatedAt, "Memory library updated time", 0);
      return value;
    });
  }

/** Reads the canonical global preferences and recall settings. */
  private async readMetadata(): Promise<Pick<MemorySnapshot, "memoryPreferences" | "memoryRecall">> {
    const metadata = (await this.storage.metadata.data()).get<{
      memoryPreferences: GlobalMemoryPreferences;
      memoryRecall?: MemoryRecallSettings;
      migrationStatus?: string;
    }>("state");
    if (metadata === undefined) throw new Error("Memory database metadata disappeared");
    assertObject(metadata, "memory metadata");
    if (metadata.migrationStatus === "writing") throw new Error("Memory migration has not completed");
    assertObject(metadata.memoryPreferences, "global memory preferences");
    assertBoolean(metadata.memoryPreferences.userDescriptionEnabled, "user description enabled");
    assertBoolean(metadata.memoryPreferences.autoUpdateEnabled, "memory auto update enabled");
    return {
      memoryPreferences: metadata.memoryPreferences,
      memoryRecall: normalizeMemoryRecallSettings(metadata.memoryRecall === undefined ? { enabled: true } : metadata.memoryRecall),
    };
  }

  /** Reads memory settings without loading bodies, vectors or job objects. */
  readMemorySettings(ownerKey: string): Promise<MemorySettings> {
    return this.readOwnerMetadata(ownerKey, async row => {
      const settings = normalizeMemorySettings(row.settings);
      // The synchronized record carries a zero placeholder; this device reads its own cursor.
      return { ...settings, nextAutoSaveRunAtMs: await readNextAutoSaveRun(ownerKey) };
    });
  }

  /** Reads only the selected owner's search weights and mode. */
  readMemorySearchConfig(ownerKey: string): Promise<MemorySearchConfig> {
    return this.readOwnerMetadata(ownerKey, (row) => {
      const config = row.searchConfig;
      assertSearchConfig(config);
      return config;
    });
  }

  /** Reads global memory preferences without loading memory bodies. */
  async readGlobalMemoryPreferences(): Promise<GlobalMemoryPreferences> {
    return (await this.readMetadata()).memoryPreferences;
  }

/** Reads recall settings; states persisted by the released plugin predate the field. */
  async readMemoryRecallSettings(): Promise<MemoryRecallSettings> {
    return (await this.readMetadata()).memoryRecall;
  }

  /** Reads the selected owner's actual USER.md document. */
  readUser(ownerKey: string): Promise<UserDocument> {
    return this.readOwnerMetadata(ownerKey, async (row, exists) => {
      if (!exists) return { ownerKey, content: "" };
      const document = await Tools.Files.read(
        this.ownerDocumentPath(ownerKey, row),
      );
      assertString(document.content, "USER.md content");
      return { ownerKey, content: document.content };
    });
  }

  /** Resolves the canonical document path for an existing owner. */
  readUserPath(ownerKey: string): Promise<string> {
    return this.readOwnerMetadata(ownerKey, (row) =>
      this.ownerDocumentPath(ownerKey, row),
    );
  }

  /** Validates the stored document identity before exposing a filesystem path. */
  private ownerDocumentPath(
    ownerKey: string,
    row: Record<string, Storage.Value>,
  ): string {
    assertString(row.userDocumentPath, "owner document path");
    if (row.userDocumentPath !== userDocumentPath(ownerKey))
      throw new Error("Invalid owner document path");
    return this.directory + "/" + row.userDocumentPath;
  }

  /** Reads one owner directly without loading memory bodies or holding a transaction across file IO. */
  private async readOwnerMetadata<T>(
    ownerKey: string,
    action: (row: Record<string, Storage.Value>, exists: boolean) => T | Promise<T>,
  ): Promise<T> {
    requireId(ownerKey, "memory owner");
    return this.readConsistent(async () => {
      const row = await this.storage.memory.get("owners", ownerKey);
      const value = row === null ? storedValue(createMemorySpace(ownerKey)) : row.value;
      assertObject(value, "memory owner metadata");
      if (value.ownerKey !== ownerKey) throw new Error("Invalid memory owner identity");
      const separator = ownerKey.indexOf(":");
      const kind = ownerKey.slice(0, separator);
      if (kind !== "shared") throw new Error("Invalid memory owner: " + ownerKey);
      return action(value, row !== null);
    });
  }

  /** Commits only changed domain records and retains the migration provenance in the metadata guard. */
  private async publish(
    state: MemoryState,
    before: StoredRecord[],
    documents: UserDocumentWrite[],
    removed: string[],
    metadata: Record<string, Storage.Value>,
  ): Promise<void> {
    const previous = new Map(
      before.map((row) => [row.collection + "\0" + row.key, row]),
    );
    const mutations: ObjectMutation[] = [];
    for (const row of records(state)) {
      const key = row.collection + "\0" + row.key,
        existing = previous.get(key);
      if (existing === undefined || !equal(existing.value, row.value))
        mutations.push({
          op: "put",
          collection: row.collection,
          key: row.key,
          value: row.value,
          expectedVersion: existing === undefined ? null : existing.version,
        });
      previous.delete(key);
    }
    for (const row of previous.values())
      mutations.push({
        op: "delete",
        collection: row.collection,
        key: row.key,
        expectedVersion: row.version,
      });
    for (const mutation of [...mutations]) {
      if (mutation.collection !== "owners" || mutation.op !== "delete") continue;
      const children = await this.storage.memory.query("SELECT collection,key,version FROM plugin_objects WHERE collection IN ('memories','links','chunks','candidates','embeddings') AND key>=? AND key<?", [mutation.key + "/", mutation.key + "0"]);
      for (const child of children) mutations.push({ op: "delete", collection: String(child.collection), key: String(child.key), expectedVersion: String(child.version) });
    }
    const memoryMutations = mutations.filter(row => !configurationNames.some(name => name === row.collection));
    // One host object commit accepts at most 1000 mutations, and a large import exceeds that
    // on its own. The structured bridge additionally counts every converted node against a
    // 1,000,000-node budget that a full batch of embedding vectors alone exceeds. Sequential
    // size-bounded batches keep both limits; a failure after an earlier batch leaves those
    // records committed, which a repeated SKIP/UPDATE import resumes.
    const memoryBatches = boundedCommitBatches(memoryMutations);
    const stagedDocuments: { path: string; stagedPath: string }[] = [];
    for (const document of documents) {
      if (document.newDocument) {
        const existing = await Tools.Files.exists(document.path);
        if (existing.exists)
          throw new Error(
            "New owner document path is already occupied: " + document.path,
          );
        completed(
          await Tools.Files.mkdir(
            document.path.slice(0, document.path.lastIndexOf("/")),
            true,
          ),
        );
      }
      const stagedPath = document.path + ".pending";
      completed((await Tools.Files.write(stagedPath, document.content, false)).operation);
      stagedDocuments.push({ path: document.path, stagedPath });
    }
    for (const name of configurationNames) {
      const changes = mutations.filter(row => row.collection === name);
      if (changes.length === 0) continue;
      await this.storage.configuration[name].edit(preferences => {
        for (const change of changes) {
          // Validate only the record used by this business command; native edit owns publication and synchronization.
          const source = before.find(row => row.collection === name && row.key === change.key);
          const current = preferences.get(recordPrefix + change.key);
          if (source === undefined ? current !== undefined : !equal(current, source.value)) throw new Error("Memory record changed before edit: " + change.key);
          if (change.op === "put") preferences.set(recordPrefix + change.key, change.value);
          else preferences.remove(recordPrefix + change.key);
        }
      });
    }
    for (const batch of memoryBatches) await this.storage.memory.commit(batch);
    const nextMetadata = { ...metadata, version: state.version, memoryPreferences: storedValue(state.memoryPreferences), memoryRecall: storedValue(state.memoryRecall) };
    if (!equal(nextMetadata, metadata)) await this.storage.metadata.edit(preferences => {
      if (!equal(preferences.get("state"), metadata)) throw new Error("Memory metadata edit conflict");
      preferences.set("state", nextMetadata);
    });
    for (const document of stagedDocuments)
      completed(await Tools.Files.move(document.stagedPath, document.path));
    for (const path of removed) {
      // A pruned owner's document directory may never have been materialized on this device.
      if (!(await Tools.Files.exists(path)).exists) continue;
      completed(await Tools.Files.deleteFile(path, true));
    }
  }
}
