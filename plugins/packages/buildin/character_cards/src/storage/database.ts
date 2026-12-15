import { CharacterChatStore } from "./chats";
import { compareCardsByOrder, readCharacter } from "../drafts";
import type { Storage } from "../../../../../types/v201/storage";
import type {
  CharacterDirectories,
  CharacterState,
  Card,
  ActivePrompt,
  Group,
  Snapshot,
  Store,
  Tag,
} from "../model";
import type {
  CharacterRepository,
  CharacterRepositoryOwner,
} from "../canonical";
import { RepositorySession } from "../repository";
import { initializeCharacterStorage } from "./initialization";
import { migrateCharacterAvatars } from "./avatars";
import {
  clone,
  equal,
  records,
  decodeStateFromRecords,
  storedValue,
} from "./records";
import type { StoredRecord } from "./records";
import { CharacterStorage, configurationNames, document, documents, recordPrefix } from "./preferences";
import type { ConfigurationSnapshot } from "./preferences";
import {
  assertGroup,
  assertObject,
  assertTag,
  requireId,
} from "../validation";
import { traceCharacterLoad } from "../diagnostics";

/** Owns record transactions in the persistent synchronized plugin data namespace. Memory lives in Memory Base; this repository owns only character, group, tag, active prompt, and conversation-group records. */
export class DatabaseCharacterRepository implements CharacterRepositoryOwner {
  readonly chatBindings: CharacterChatStore;

  /** Retains the host database handle and the explicit external directory readers. */
  private constructor(
    private readonly storage: CharacterStorage,
    private readonly directories: CharacterDirectories | null,
  ) { this.chatBindings = new CharacterChatStore(storage); }

  /** Opens storage and initializes first-install records without retaining a synchronized domain snapshot. */
  static async open(
    directories: CharacterDirectories | null = null,
  ): Promise<DatabaseCharacterRepository> {
    const storage = await CharacterStorage.open();
    const repository = new DatabaseCharacterRepository(storage, directories);
    try {
      await traceCharacterLoad(1, "storage.initialize", () => initializeCharacterStorage(storage));
      await traceCharacterLoad(1, "storage.avatars.migrate", () => migrateCharacterAvatars(storage));
      await traceCharacterLoad(1, "storage.metadata.read", () => repository.readMetadata());
      return repository;
    } catch (error) {
      try { await traceCharacterLoad(1, "storage.close", () => storage.close()); }
      catch (cleanupError) { throw Object.assign(new Error("Character initialization and handle cleanup failed"), { cause: error, cleanupError }); }
      throw error;
    }
  }

  /** Combines complete JSON preferences into a domain session. */
  private async readRecords(configuration: ConfigurationSnapshot): Promise<StoredRecord[]> {
    const rows: StoredRecord[] = [];
    for (const name of configurationNames) {
      for (const [key, value] of configuration[name].entries()) {
        if (key.startsWith(recordPrefix)) rows.push({ collection: name, key: key.slice(recordPrefix.length), value: clone(value), version: null });
      }
    }
    return rows;
  }

  /** Opens a configuration edit session. */
  async run<T>(action: (repository: CharacterRepository) => Promise<T>): Promise<T> {
    const metadata = (await this.storage.metadata.data()).get<Storage.Value>("state");
    if (metadata === undefined) throw new Error("Character database metadata disappeared");
    const configuration = await this.storage.data(), rows = await this.readRecords(configuration);
    assertObject(metadata, "character metadata");
    const before = decodeStateFromRecords(metadata, rows), state = clone(before);
    const session = new RepositorySession(state, this.chatBindings, this.directories);
    const result = await action(session);
    await this.chatBindings.deleteSelections(session.selectionsToUnbind());
    if (!equal(before, state)) await this.publish(state, rows, metadata);
    return result;
  }

  /** Uses each native owner's immutable snapshot without retrying business callbacks. */
  private async readConsistent<T>(read: () => Promise<T>): Promise<T> {
    return read();
  }

  /** Reads the role directory from native immutable preference snapshots. */
  async readSidebarDirectory(): Promise<Pick<Snapshot, "cards" | "groups">> {
    const [cards, groups] = await Promise.all([this.readCharacters(), this.readGroups()]);
    return { cards, groups };
  }

  /** Reads the explicitly stored active selection. */
  readActive(): Promise<ActivePrompt> {
    return this.readMetadata().then(metadata => metadata.active);
  }

  /** Reads the shared-library registry live from Memory Base, which owns it. An unavailable Memory Base degrades to an empty list. */
  private async listMemoryStores(): Promise<Store[]> {
    try {
      const stores = await ToolPkg.callDependency<Record<string, never>, Store[]>("com.operit.memory_base", "memory.shared.list", {});
      return [...stores];
    } catch {
      return [];
    }
  }

  /** Reads configuration records only; memory content and vectors live in Memory Base. */
  readConfigurationSnapshot(): Promise<Snapshot> {
    if (this.directories === null) throw new Error("External directory readers are unavailable");
    const directories = this.directories;
    return this.readConsistent(async () => {
      const [cards, groups, stores, tags, models, ttsConfigs, toolCatalog, metadata] = await Promise.all([
        this.readCharacters(),
        this.readGroups(),
        this.listMemoryStores(),
        this.readTags(),
        Promise.resolve().then(() => directories.listModels()),
        Promise.resolve().then(() => directories.listTtsConfigs()),
        Promise.resolve().then(() => directories.readToolCatalog()),
        this.readMetadata(),
      ]);
      return { cards, groups, stores, tags, models, ttsConfigs, toolCatalog, ...metadata };
    });
  }

  /** Reads complete character JSON documents. */
  listCharacters(): Promise<Card[]> { return this.readConsistent(() => this.readCharacters()); }
  /** Reads complete group JSON documents. */
  listGroups(): Promise<Group[]> { return this.readConsistent(() => this.readGroups()); }
  /** Reads complete prompt-tag JSON documents. */
  listTags(): Promise<Tag[]> { return this.readConsistent(() => this.readTags()); }

  /** Validates complete character documents including nested configuration, in explicit manual display order. */
  private async readCharacters(): Promise<Card[]> {
    const snapshot = await this.storage.configuration.cards.data();
    return snapshot.entries().filter(([key]) => key.startsWith(recordPrefix))
      .map(([key, value]) => readCharacter(value, key.slice(recordPrefix.length)))
      .sort(compareCardsByOrder);
  }

  /** Validates complete group documents including ordered members. */
  private async readGroups(): Promise<Group[]> {
    return documents<Group>(await this.storage.configuration.groups.data()).map(value => {
      assertGroup(value);
      return value;
    });
  }

  /** Validates complete prompt-tag documents. */
  private async readTags(): Promise<Tag[]> {
    return documents<Tag>(await this.storage.configuration.tags.data()).map(value => {
      assertTag(value);
      return value;
    });
  }

  /** Reads one character by its exact document identity. */
  getCharacter(id: string): Promise<Card> {
    requireId(id, "Character card ID");
    return this.readConsistent(async () => {
      const value = document<Card>(await this.storage.configuration.cards.data(), id);
      if (value === undefined) throw new Error("Character not found: " + id);
      return readCharacter(value, id);
    });
  }

  /** Reads one group by its exact document identity. */
  getGroup(id: string): Promise<Group> {
    requireId(id, "Group ID");
    return this.readConsistent(async () => {
      const value = document<Group>(await this.storage.configuration.groups.data(), id);
      if (value === undefined) throw new Error("Group not found: " + id);
      assertGroup(value);
      return value;
    });
  }

  /** Reads one attached prompt tag without scanning the tag directory. */
  getTag(id: string): Promise<Tag> {
    requireId(id, "Tag ID");
    return this.readConsistent(async () => {
      const value = document<Tag>(await this.storage.configuration.tags.data(), id);
      if (value === undefined) throw new Error("Tag not found: " + id);
      assertTag(value);
      return value;
    });
  }

  /** Reads the actual model directory only when model validation needs it. */
  listModels(): ReturnType<CharacterDirectories["listModels"]> {
    if (this.directories === null) throw new Error("External directory readers are unavailable");
    return this.directories.listModels();
  }

  /** Reads the actual speech directory only when speech validation needs it. */
  listTtsConfigs(): ReturnType<CharacterDirectories["listTtsConfigs"]> {
    if (this.directories === null) throw new Error("External directory readers are unavailable");
    return this.directories.listTtsConfigs();
  }

  /** Reads the canonical active selection. */
  private async readMetadata(): Promise<Pick<Snapshot, "active">> {
    const metadata = (await this.storage.metadata.data()).get<{
      active: Exclude<ActivePrompt, { Model: { id: "chat" } }> | null;
      migrationStatus?: string;
    }>("state");
    if (metadata === undefined) throw new Error("Character database metadata disappeared");
    assertObject(metadata, "character metadata");
    if (metadata.migrationStatus === "writing") throw new Error("Character migration has not completed");
    return {
      active: metadata.active ?? { Model: { id: "chat" } },
    };
  }

  /** Commits only changed domain records and retains the migration provenance in the metadata guard. */
  private async publish(
    state: CharacterState,
    before: StoredRecord[],
    metadata: Record<string, Storage.Value>,
  ): Promise<void> {
    const previous = new Map(
      before.map((row) => [row.collection + "\0" + row.key, row]),
    );
    const mutations: { op: "put" | "delete"; collection: string; key: string; value?: Storage.Value; expectedVersion: string | null }[] = [];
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
    for (const name of configurationNames) {
      const changes = mutations.filter(row => row.collection === name);
      if (changes.length === 0) continue;
      await this.storage.configuration[name].edit(preferences => {
        for (const change of changes) {
          // Validate only the record used by this business command; native edit owns publication and synchronization.
          const source = before.find(row => row.collection === name && row.key === change.key);
          const current = preferences.get(recordPrefix + change.key);
          if (source === undefined ? current !== undefined : !equal(current, source.value)) throw new Error("Character record changed before edit: " + change.key);
          if (change.op === "put") preferences.set(recordPrefix + change.key, change.value);
          else preferences.remove(recordPrefix + change.key);
        }
      });
    }
    // The stored metadata keeps its stale memoryPreferences and memoryRecall fields untouched:
    // Memory Base copies them on its first start, and this package must not delete the migration
    // source before that copy happens. This package no longer reads or writes them.
    const nextMetadata = { ...metadata, version: state.version, active: "Model" in state.active ? null : storedValue(state.active) };
    if (!equal(nextMetadata, metadata)) await this.storage.metadata.edit(preferences => {
      if (!equal(preferences.get("state"), metadata)) throw new Error("Character metadata edit conflict");
      preferences.set("state", nextMetadata);
    });
  }
}
