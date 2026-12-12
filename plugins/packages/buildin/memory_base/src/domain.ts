import { GLOBAL_MEMORY_OWNER_KEY } from "./model";
import type { MemoryQueryRequest, JsonValue, DomainInput, DomainOperation, DomainOutput } from "./api";
export type { DomainInput, DomainOperation, DomainOutput, DomainOperations } from "./api";

type Validator = (value: unknown, path: string) => void;
interface Field { validate: Validator; required: boolean }
type Fields = Record<string, Field>;

/** Rejects non-object input before inspecting its declared fields. */
export function record(value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} must be a JSON object`);
  return value as Record<string, unknown>;
}
/** Validates text without trimming user-authored content. */
function text(value: unknown, path: string): void {
  if (typeof value !== "string") throw new Error(`${path} must be a string`);
}
/** Validates nonblank names and identifiers without changing their value. */
function nonblank(value: unknown, path: string): void {
  text(value, path);
  if ((value as string).trim() === "") throw new Error(`${path} must not be blank`);
}
/** Validates a plugin record identity as an opaque, device-independent string. */
export function parseMemoryIdentifier(value: unknown, path: string, _positive = true): string {
  if (typeof value !== "string" || value.trim() === "" || value !== value.trim() || value.length > 256) throw new Error(`${path} must be a nonblank identity`);
  return value;
}
/** Validates an existing memory or relationship identity as an unchanged string. */
function memoryIdentifier(value: unknown, path: string): void { parseMemoryIdentifier(value, path); }
/** Validates a stored tag or property identity, including its explicit zero spelling. */
function propertyIdentifier(value: unknown, path: string): void { parseMemoryIdentifier(value, path, false); }
/** Validates an explicit boolean rather than coercing strings or numbers. */
function boolean(value: unknown, path: string): void {
  if (typeof value !== "boolean") throw new Error(`${path} must be a boolean`);
}
/** Validates finite numeric input. */
function number(value: unknown, path: string): void {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${path} must be a finite number`);
}
/** Validates safe integer timestamps, counters, and member-order positions. */
function integer(value: unknown, path: string): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new Error(`${path} must be a safe integer`);
}
/** Validates bounded collection counts without accepting negative slicing offsets. */
function nonnegativeInteger(value: unknown, path: string): void { integer(value, path); nonnegative(value, path); }
/** Requires one explicit persisted message revision inside the generic host's i32 range. */
function messageVariant(value: unknown, path: string): void {
  integer(value, path);
  if (typeof value !== "number" || value < 0 || value > 2147483647) throw new Error(path + " must be a nonnegative i32 message variant index");
}
/** Validates unit-interval credibility, importance, and relationship weights. */
function score(value: unknown, path: string): void {
  number(value, path);
  if ((value as number) < 0 || (value as number) > 1) throw new Error(`${path} must be between 0 and 1`);
}
/** Validates nonnegative search weights and intervals. */
function nonnegative(value: unknown, path: string): void {
  number(value, path);
  if ((value as number) < 0) throw new Error(`${path} must not be negative`);
}
/** Validates a declared enum without spelling guesses or normalization. */
function enumeration(...values: string[]): Validator {
  const allowed = new Set(values);
  /** Checks one value against the exact declared alternatives. */
  return (value, path) => {
    if (typeof value !== "string" || !allowed.has(value)) throw new Error(`${path} must be ${values.join(" | ")}`);
  };
}
/** Permits the record's explicit null spelling. */
function nullable(validate: Validator): Validator {
  /** Validates each non-null value using the declared field type. */
  return (value, path) => { if (value !== null) validate(value, path); };
}
/** Validates every element of a declared array. */
function array(validate: Validator): Validator {
  /** Rejects non-arrays and identifies an invalid element by its index. */
  return (value, path) => {
    if (!Array.isArray(value)) throw new Error(`${path} must be an array`);
    for (let index = 0; index < value.length; index += 1) validate(value[index], `${path}[${index}]`);
  };
}
/** Marks a field as required in its input contract. */
function required(validate: Validator): Field { return { validate, required: true }; }
/** Marks a field as optional without inserting a replacement value. */
function optional(validate: Validator): Field { return { validate, required: false }; }
/** Checks all declared fields and rejects unknown keys and empty patches. */
function shape(fields: Fields, nonempty = false): Validator {
  /** Validates one JSON object against its exact schema. */
  return (value, path) => {
    const object = record(value, path);
    const keys = Object.keys(object);
    if (nonempty && keys.length === 0) throw new Error(`${path} must contain at least one field`);
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(fields, key)) throw new Error(`${path}.${key} is not a supported field`);
      fields[key].validate(object[key], `${path}.${key}`);
    }
    for (const key of Object.keys(fields)) {
      if (fields[key].required && !Object.prototype.hasOwnProperty.call(object, key)) throw new Error(`${path}.${key} is required`);
    }
  };
}
/** Validates an owner using the exact host-supported namespace grammar. Memory owners are shared libraries only. */
function owner(value: unknown, path: string): void {
  if (typeof value !== "string" || !/^shared:[^:\s]+$/.test(value)) throw new Error(`${path} must be shared:<id>`);
}

const strings = array(text);
const identifiers = array(nonblank);
const property = shape({ id: required(propertyIdentifier), key: required(text), value: required(text) });
const memoryFields: Fields = {
  uuid: optional(text), title: optional(nonblank), content: optional(text), contentType: optional(text), source: optional(text),
  credibility: optional(score), importance: optional(score), documentPath: optional(nullable(text)), isDocumentNode: optional(boolean),
  chunkIndexFilePath: optional(nullable(text)), folderPath: optional(nullable(text)), createdAt: optional(integer), updatedAt: optional(integer),
  lastAccessedAt: optional(integer), tags: optional(strings), properties: optional(array(property)),
};
const settings = shape({
  autoSaveIntervalMinutes: required(nonnegative), nextAutoSaveRunAtMs: required(integer), memoryExtractionCustomRules: required(text),
  profileAutoUpdateEnabled: required(boolean), profileAutoUpdateLocked: required(boolean), cloudEmbeddingEnabled: required(boolean),
  cloudEmbeddingEndpoint: required(text), cloudEmbeddingApiKey: required(text), cloudEmbeddingModel: required(text),
  cloudEmbeddingBatchSize: required(integer), rebuildWindowMessageCount: required(integer),
});
const searchConfig = shape({ scoreMode: required(enumeration("BALANCED", "KEYWORD_FIRST", "SEMANTIC_FIRST")), keywordWeight: required(nonnegative), tagWeight: required(nonnegative), vectorWeight: required(nonnegative), edgeWeight: required(nonnegative) });
const empty = shape({});
const id = shape({ id: required(nonblank) });
const ownerOnly = shape({ ownerKey: required(owner) });
const contentOnly = shape({ content: required(text) });
const memoryQueryRequest = shape({ participantId: required(nonblank), query: required(nonblank), limit: required(nonnegative), snapshotId: required(nullable(nonblank)) });

/** Validates the public query envelope without retaining caller-selected runtime context or private tool parameters. */
export function parseMemoryQueryRequest(payload: unknown): MemoryQueryRequest {
  memoryQueryRequest(payload, "memory.query");
  return payload as MemoryQueryRequest;
}

const validators: Record<DomainOperation, Validator> = {
  "memory.chunks": shape({ ownerKey: required(owner), memoryId: required(nonblank), query: required(nonblank), count: required(nonnegativeInteger), start: optional(nonnegativeInteger) }),
  "memory.searchWithOptions": shape({ limit: optional(integer), excludeIds: optional(strings), ownerKey: required(owner), query: required(nonblank), folderPath: required(nullable(text)), relevanceThreshold: required(nonnegative), createdAtStartMs: required(nullable(integer)), createdAtEndMs: required(nullable(integer)) }),
  "memory.chat.list": ownerOnly,
  "memory.chat.pruneMissing": ownerOnly,
  "memory.chat.update": shape({ ownerKey: required(owner), chatId: required(nonblank) }),
  "memory.categorize": ownerOnly,
  "memory.rebuild.start": shape({ ownerKey: required(owner), rebuild: required(shape({ chatIds: required(strings), windowMessageCount: required(integer), fromInclusive: required(nullable(integer)), toInclusive: required(nullable(integer)) })) }),
  "memory.rebuild.progress": ownerOnly,
  "memory.rebuild.cancel": ownerOnly,
  "memory.embeddings.rebuild": ownerOnly,
  "memory.candidate.enqueue": shape({ chatId: required(nonblank), timestamp: required(integer), variantIndex: required(messageVariant), sourceType: required(enumeration("reply_finalized_auto", "selected_user_message")), ownerKey: required(nullable(owner)) }),
  "memory.candidates.retryFailed": ownerOnly,
  "memory.candidates.clearFailed": ownerOnly,
  snapshot: empty,
  "memory.shared.list": empty,
  "memory.shared.create": shape({ name: required(nonblank) }),
  "memory.shared.rename": shape({ id: required(nonblank), name: required(nonblank) }),
  "memory.shared.delete": id,
  "memory.user.read": ownerOnly,
  "memory.user.write": shape({ ownerKey: required(owner), content: required(text) }),
  "memory.user.path": ownerOnly,
  "memory.settings.read": ownerOnly,
  "memory.settings.write": shape({ ownerKey: required(owner), settings: required(settings) }),
  "memory.searchConfig.read": ownerOnly,
  "memory.searchConfig.write": shape({ ownerKey: required(owner), config: required(searchConfig) }),
  "memory.graph": shape({ ownerKey: required(owner), after: optional(memoryIdentifier), offset: optional(number), limit: optional(number), folderPath: optional(nullable(text)), ids: optional(array(memoryIdentifier)), titles: optional(array(nonblank)) }),
  "memory.list": shape({ ownerKey: required(owner), after: optional(memoryIdentifier), offset: optional(number), limit: optional(number), folderPath: optional(nullable(text)), ids: optional(array(memoryIdentifier)), titles: optional(array(nonblank)) }),
  "memory.links": shape({ ownerKey: required(owner), linkId: optional(memoryIdentifier), sourceTitle: optional(nonblank), targetTitle: optional(nonblank), linkType: optional(nonblank), limit: required(number) }),
  "memory.search": shape({ ownerKey: required(owner), query: required(nonblank) }),
  "memory.get": shape({ ownerKey: required(owner), title: required(nonblank) }),
  "memory.create": shape({ ownerKey: required(owner), values: required(shape({ ...memoryFields, id: optional(memoryIdentifier), title: required(nonblank), content: required(text) })) }),
  "memory.update": shape({ ownerKey: required(owner), originalTitle: required(nonblank), expectedId: optional(memoryIdentifier), changes: required(shape(memoryFields, true)) }),
  "memory.delete": shape({ ownerKey: required(owner), id: required(memoryIdentifier) }),
  "memory.move": shape({ ownerKey: required(owner), ids: required(array(memoryIdentifier)), folderPath: required(text) }),
  "memory.link.create": shape({ ownerKey: required(owner), sourceTitle: required(nonblank), targetTitle: required(nonblank), linkType: required(nonblank), weight: required(score), description: required(text) }),
  "memory.link.update": shape({ ownerKey: required(owner), linkId: required(memoryIdentifier), changes: required(shape({ linkType: optional(nonblank), weight: optional(score), description: optional(text) }, true)) }),
  "memory.link.delete": shape({ ownerKey: required(owner), linkId: required(memoryIdentifier) }),
  "memory.export": ownerOnly,
  "memory.import": shape({ ownerKey: required(owner), content: required(nonblank), strategy: required(enumeration("SKIP", "UPDATE", "CREATE_NEW")) }),
  "memory.participant.mounts": shape({ participantId: required(nonblank) }),
};

/** Validates one typed public input before it reaches the shared business service. */
export function parseDomainPayload<K extends DomainOperation>(operation: K, payload: unknown): DomainInput<K> {
  if (!Object.prototype.hasOwnProperty.call(validators, operation)) throw new Error(`Unknown memory domain operation: ${String(operation)}`);
  validators[operation](payload, operation);
  return payload as DomainInput<K>;
}
/** Parses an explicit JSON object argument while preserving the original parsing error. */
export function parseJsonObject(raw: string, path: string): Record<string, unknown> {
  let value: unknown;
  try { value = JSON.parse(raw); }
  catch (error) { throw new Error(`${path}: invalid JSON: ${error instanceof Error ? error.message : String(error)}`); }
  return record(value, path);
}
/** Converts a domain result into SDK JSON without dropping unsupported values. */
export function jsonValue(value: unknown, path = "result"): JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") { number(value, path); return value; }
  if (Array.isArray(value)) {
    /** Validates each returned array element's JSON representation. */
    return value.map((item, index) => jsonValue(item, `${path}[${index}]`));
  }
  const object = record(value, path);
  const result: Record<string, JsonValue> = {};
  for (const key of Object.keys(object)) result[key] = jsonValue(object[key], `${path}.${key}`);
  return result;
}

/** Resolves the one shared memory library for every participant. A participant binding never redirects memory. */
export function resolveMemoryOwner(_participantId: string): string {
  return GLOBAL_MEMORY_OWNER_KEY;
}
