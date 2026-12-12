import { MemoryStorage } from "./preferences";
import type { MemoryState } from "../model";
import { defaultMemoryRecallSettings, normalizeMemoryRecallSettings } from "./state";
import { assertBoolean, assertInteger, assertObject, assertString, requireName } from "../validation";
import { traceMemoryLoad } from "../diagnostics";

/** Describes a checked memory installation or the fact that it still needs its first metadata marker. */
export type MemoryInitializationInspection = { status: "ready" } | { status: "repairable" };
/** Describes an initialization inspection or repair request from the recovery UI. */
export type MemoryInitializationRepairRequest = { action: "inspect" } | { action: "repair" };

/** Validates only the memory records: stores, owners, and the global library. */
export function validateRecords(state: MemoryState): void {
  assertObject(state, "memory state");
  assertInteger(state.version, "memory version", 1);
  if (!Array.isArray(state.stores)) throw new Error("Memory stores must be an array");
  if (!Array.isArray(state.owners)) throw new Error("Memory owners must be an array");
  const storeIds = new Set<string>();
  for (const store of state.stores) {
    assertObject(store, "shared memory library");
    assertString(store.id, "shared memory library id");
    requireName(store.name, "shared memory library name");
    assertInteger(store.createdAt, "memory library created time", 0);
    assertInteger(store.updatedAt, "memory library updated time", 0);
    if (storeIds.has(store.id)) throw new Error("Duplicate shared memory library id: " + store.id);
    storeIds.add(store.id);
  }
  const ownerKeys = new Set<string>();
  for (const space of state.owners) {
    assertObject(space, "memory space");
    assertString(space.ownerKey, "memory owner key");
    if (ownerKeys.has(space.ownerKey)) throw new Error("Duplicate memory owner key: " + space.ownerKey);
    ownerKeys.add(space.ownerKey);
    const parts = space.ownerKey.split(":");
    if (parts.length !== 2 || parts[0] !== "shared" || !storeIds.has(parts[1])) throw new Error("Memory owner does not identify a shared store: " + space.ownerKey);
    assertString(space.userDocumentPath, "memory user document path");
    assertObject(space.settings, "memory settings");
  }
}

/** Inspects failed initialization independently of the unavailable service without migrating records. */
export async function inspectMemoryInitialization(): Promise<MemoryInitializationInspection> {
  const storage = await MemoryStorage.openForRecovery();
  try {
    const metadata = await storage.metadata.data();
    return metadata.contains("state") ? { status: "ready" } : { status: "repairable" };
  } finally { await storage.close(); }
}

/** Records the first-install metadata marker without touching any existing record. */
export async function repairMemoryInitialization(): Promise<void> {
  const storage = await MemoryStorage.openForRecovery();
  try {
    await initializeMemoryStorage(storage);
  } finally { await storage.close(); }
}

/** Creates the first memory-only installation marker or validates the existing metadata. */
export async function initializeMemoryStorage(storage: MemoryStorage): Promise<void> {
  await traceMemoryLoad(1, "initialization.metadata", async () => {
    const metadata = await storage.metadata.data();
    if (metadata.contains("state")) {
      const state = metadata.get<{
        version?: number;
        memoryPreferences?: { userDescriptionEnabled?: boolean; autoUpdateEnabled?: boolean };
        memoryRecall?: unknown;
        migrationStatus?: string;
      }>("state");
      assertObject(state, "memory metadata");
      if (state.migrationStatus === "writing") throw new Error("Memory migration has not completed");
      assertInteger(state.version, "memory version", 1);
      if (state.version !== 1) throw new Error("Unsupported memory database version");
      assertObject(state.memoryPreferences, "global memory preferences");
      assertBoolean(state.memoryPreferences.userDescriptionEnabled, "user description enabled");
      assertBoolean(state.memoryPreferences.autoUpdateEnabled, "memory auto update enabled");
      normalizeMemoryRecallSettings(state.memoryRecall === undefined ? { enabled: true } : state.memoryRecall);
      return;
    }
    await storage.metadata.edit(preferences => {
      if (preferences.contains("state")) throw new Error("Memory initialization changed concurrently");
      preferences.set("state", {
        version: 1,
        memoryPreferences: { userDescriptionEnabled: true, autoUpdateEnabled: true },
        memoryRecall: defaultMemoryRecallSettings(),
      });
    });
  });
}
