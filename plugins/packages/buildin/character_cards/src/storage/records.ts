import type { Storage } from "../../../../../types/v201/storage";
import type { CharacterState } from "../model";

import { readCharacter } from "../drafts";
import { assertObject } from "../validation";

export const collections = [
  "cards",
  "groups",
  "tags",
  "conversationGroups",
] as const;
export interface StoredRecord {
  collection: string;
  key: string;
  value: Storage.Value;
  version: string | null;
}

/** Copies supported structured domain values without using JSON text codecs. */
export function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clone) as T;
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, clone(item)]),
    ) as T;
  return value;
}

/**
 * Counts the nodes one value occupies on the host structured bridge, where every
 * object, array and leaf converts as one node and arrays dominate vector records.
 */

/** Compares structured records without serializing the full character and memory state. */
export function equal(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (
    left === null ||
    right === null ||
    typeof left !== "object" ||
    typeof right !== "object"
  )
    return false;
  const keys = Object.keys(left),
    other = Object.keys(right);
  return (
    Array.isArray(left) === Array.isArray(right) &&
    keys.length === other.length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(right, key) &&
        equal(
          (left as Record<string, unknown>)[key],
          (right as Record<string, unknown>)[key],
        ),
    )
  );
}


/** Marks a domain record for the host JSON codec without splitting nested configuration into SQL tables. */
export function storedValue<T extends object>(record: T): Storage.Value {
  return record as Storage.Value;
}

/** Projects individual domain records for the complete JSON documents and independently addressable memory objects. */
export function records(state: CharacterState): StoredRecord[] {
  const result: StoredRecord[] = [];
  for (const collection of [
    "cards",
    "groups",
    "tags",
    "conversationGroups",
  ] as const) {
    for (const record of state[collection])
      result.push({
        collection,
        key: record.id,
        value: storedValue(record),
        version: null,
      });
  }
  return result;
}

/** Assembles stored records so migrations can repair released references before business validation. */
export function decodeStateFromRecords(
  metadata: Storage.Value,
  rows: StoredRecord[],
): CharacterState {
  assertObject(metadata, "character database metadata");
  if (metadata.version !== 1) throw new Error("Unsupported character database version");
  if (metadata.migrationStatus === "writing" || metadata.legacyImportPending === true)
    throw new Error("Character migration has not completed");
  const state = {
    version: metadata.version,
    active: metadata.active === null ? { Model: { id: "chat" } } : metadata.active,
    cards: [] as Storage.Value[],
    groups: [] as Storage.Value[],
    tags: [] as Storage.Value[],
    conversationGroups: [] as Storage.Value[],
  };
  for (const row of rows) {
    switch (row.collection) {
      case "cards":
        state.cards.push(readCharacter(row.value, row.key) as unknown as Storage.Value);
        break;
      case "groups":
      case "tags":
      case "conversationGroups":
        state[row.collection].push(row.value);
        break;
    }
  }
  return state as unknown as CharacterState;
}
