import { uuid } from "./identity";
import type { MemoryChatBindings, MemoryRepository } from "./canonical";
import type { MemorySpace, MemoryState, Store, UserDocument, UserDocumentWrite } from "./model";
import { GLOBAL_MEMORY_STORE_ID } from "./model";
import { assertBoolean, assertString, requireId, requireName } from "./validation";
import { clone } from "./storage/records";
import { createMemorySpace, normalizeMemoryRecallSettings } from "./storage/state";
import { DatabaseMemoryRepository } from "./storage/memory-repository";
import type { CharacterMemoryDatabase } from "./storage/memory";
import type { MemoryParticipantSource } from "./participant-source";

/** Copies structured domain records so consumers cannot mutate the in-flight snapshot outside this repository. */
function copy<T>(value: T): T { return clone(value); }
/** Requires one exact record and never selects an arbitrary duplicate or manufactures an absent object. */
function get<T extends { id: string }>(records: T[], id: string, label: string): T {
  requireId(id, label + " id");
  const recordsWithId = records.filter(
    /** Resolves the exact identity rather than guessing names. */
    record => record.id === id,
  );
  if (recordsWithId.length !== 1) throw new Error(label + " does not identify exactly one record: " + id);
  return recordsWithId[0];
}
/** Rejects duplicate names when explicitly creating or renaming a domain entity. */
function uniqueName(records: { id: string; name: string }[], name: string, id: string): void {
  for (const record of records) if (record.id !== id && record.name === name) throw new Error("Name already exists: " + name);
}
/** Edits configuration snapshots and delegates memory operations to the shared database repository. */
export class MemoryRepositorySession extends DatabaseMemoryRepository implements MemoryRepository {
  readonly chatBindings: MemoryChatBindings;
  private readonly documents = new Map<string, UserDocumentWrite>();

  /** Receives the operation snapshot and the optional character side. Null participants mean model-only. */
  constructor(private readonly state: MemoryState, private readonly directory: string, readonly participants: MemoryParticipantSource | null, memory: CharacterMemoryDatabase) {
    super(memory);
    this.chatBindings = {
      findChatBinding: (chatId: string) => this.participants?.findChatBinding(chatId) ?? Promise.resolve(null),
      chatsForMemoryOwner: (ownerKey: string) => this.participants?.chatsForMemoryOwner(ownerKey) ?? Promise.resolve(null),
      deleteChatBinding: (chatId: string) => this.participants?.deleteChatBinding(chatId) ?? Promise.resolve({ chatId, deleted: false }),
    };
  }
  async readGlobalMemoryPreferences(): Promise<import("./model").GlobalMemoryPreferences> { return copy(this.state.memoryPreferences); }
  async writeGlobalMemoryPreference(key: keyof import("./model").GlobalMemoryPreferences, value: boolean): Promise<import("./model").GlobalMemoryPreferences> {
    if (key !== "userDescriptionEnabled" && key !== "autoUpdateEnabled") throw new Error("Unknown global memory preference");
    assertBoolean(value, key); this.state.memoryPreferences[key] = value; return this.readGlobalMemoryPreferences();
  }
  async readMemoryRecallSettings(): Promise<import("./model").MemoryRecallSettings> { return copy(this.state.memoryRecall); }
  async writeMemoryRecallSettings(settings: import("./model").MemoryRecallSettings): Promise<import("./model").MemoryRecallSettings> {
    this.state.memoryRecall = normalizeMemoryRecallSettings(settings); return this.readMemoryRecallSettings();
  }
  /** Exposes staged owner documents to the sole file publisher without creating another persistent copy. */
  documentWrites(): UserDocumentWrite[] { return [...this.documents.values()].map(
    /** Copies the exact staged write envelope. */
    document => ({ ...document }),
  ); }
  /** Initializes a real owner document only during explicit owner creation. */
  private addSpace(ownerKey: string): void {
    const space = createMemorySpace(ownerKey); this.state.owners.push(space);
    this.documents.set(ownerKey, { ownerKey, path: this.directory + "/" + space.userDocumentPath, content: "", newDocument: true });
  }
  /** Requires an actual owner and its existing complete space. Memory owners are shared libraries only. */
  private space(ownerKey: string): MemorySpace {
    const parts = ownerKey.split(":");
    if (parts.length !== 2) throw new Error("Invalid memory owner namespace");
    if (parts[0] !== "shared") throw new Error("Invalid memory owner namespace");
    get(this.state.stores, parts[1], "shared store");
    const spaces = this.state.owners.filter(
      /** Selects the persisted exact owner key. */
      space => space.ownerKey === ownerKey,
    );
    if (spaces.length !== 1) throw new Error("Missing or duplicate memory space: " + ownerKey);
    return spaces[0];
  }
  /** Initializes a missing library only after the user's explicit request. */
  async createMemoryLibrary(ownerKey: string): Promise<void> {
    const [kind, id, extra] = ownerKey.split(":");
    if (extra !== undefined || kind !== "shared") throw new Error("Invalid memory owner namespace");
    get(this.state.stores, id, "memory owner");
    if (await this.hasMemoryOwner(ownerKey)) return;
    const space = createMemorySpace(ownerKey);
    if ((await Tools.Files.exists(this.directory + "/" + space.userDocumentPath)).exists) {
      this.state.owners.push(space);
    } else this.addSpace(ownerKey);
  }
  /** Lists real shared libraries. */
  async listStores(): Promise<Store[]> { return copy(this.state.stores); }
  /** Reads one exact shared library. */
  async getStore(id: string): Promise<Store> { return copy(get(this.state.stores, id, "shared store")); }
  /** Creates the shared library and all of its real initial settings. */
  async createStore(name: string): Promise<Store> {
    name = requireName(name, "library name"); uniqueName(this.state.stores, name, ""); const now = Date.now();
    const store = { id: uuid(), name, createdAt: now, updatedAt: now };
    this.state.stores.push(store); this.addSpace("shared:" + store.id); return copy(store);
  }
  /** Renames one stored shared library. */
  async renameStore(id: string, name: string): Promise<Store> {
    const store = get(this.state.stores, id, "shared store"); name = requireName(name, "library name"); uniqueName(this.state.stores, name, id);
    store.name = name; store.updatedAt = Date.now(); return copy(store);
  }
  /** Deletes the library and its owned records. The shared library used by every chat cannot be deleted. Character mounts are detached by the caller when Characters is on. */
  async deleteStore(id: string): Promise<void> {
    if (id === GLOBAL_MEMORY_STORE_ID) throw new Error("The shared memory library used by every chat cannot be deleted");
    const store = get(this.state.stores, id, "shared store"); this.state.stores.splice(this.state.stores.indexOf(store), 1); this.documents.delete("shared:" + id);
    this.state.owners = this.state.owners.filter(
      /** Removes the deleted library's owned data, not another namespace. */
      space => space.ownerKey !== "shared:" + id,
    );
  }
  /** Reads the actual owner USER.md file or the edit staged within this same operation. */
  async readUser(ownerKey: string): Promise<UserDocument> {
    if (!(await this.hasMemoryOwner(ownerKey))) return { ownerKey, content: "" };
    const path = await this.readUserPath(ownerKey), document = this.documents.get(ownerKey);
    if (document !== undefined) return { ownerKey, content: document.content };
    const result = await Tools.Files.read(path); assertString(result.content, "USER.md content");
    return { ownerKey, content: result.content };
  }
  /** Requires the existing document before staging a save; missing files are never repaired. */
  async writeUser(ownerKey: string, content: string): Promise<void> {
    assertString(content, "USER.md"); await this.readUser(ownerKey);
    const document = this.documents.get(ownerKey);
    this.documents.set(ownerKey, { ownerKey, path: await this.readUserPath(ownerKey), content, newDocument: document !== undefined && document.newDocument });
  }
  /** Returns a genuine file path accepted by Tools.Files.read/write. */
  async readUserPath(ownerKey: string): Promise<string> { return this.directory + "/" + this.space(ownerKey).userDocumentPath; }
  /** Schedules initialized owners only after their independently synchronized configuration arrives. */
  async listMemoryOwnerKeys(): Promise<string[]> {
    const configured = new Set([
      ...this.state.stores.map(store => "shared:" + store.id),
    ]);
    // Missing configuration can be temporary during sync; only explicit deletion may remove memory.
    return this.state.owners.filter(space => configured.has(space.ownerKey)).map(space => space.ownerKey);
  }
  /** Creates one device-independent identity for a private persisted job or candidate. */
  async allocateRecordId(): Promise<string> { return uuid(); }

}
