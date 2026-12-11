import type { Storage } from "../../../../types/v201/storage";

/** Rejects non-object values before reading a host-owned extension object. */
export function markerObject(value: unknown, path: string): Record<string, Storage.Value> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} must be a JSON object`);
  return value as Record<string, Storage.Value>;
}
