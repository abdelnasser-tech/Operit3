import type {
  ConversationGroupRecord, Group, GroupValues, Tag, TagValues,
} from "./model";

/** Requires an object before inspecting untrusted UI, import, or host data. */
export function assertObject(value: unknown, label: string): asserts value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} must be an object`);
}

/** Requires a string without converting an unrelated value into domain text. */
export function assertString(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string") throw new Error(`${label} must be a string`);
}

/** Requires an explicit boolean rather than treating truthy values as configuration. */
export function assertBoolean(value: unknown, label: string): asserts value is boolean {
  if (typeof value !== "boolean") throw new Error(`${label} must be a boolean`);
}

/** Requires a finite number inside the explicitly supplied domain interval. */
export function assertNumber(value: unknown, label: string, min: number, max: number): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error(`${label} must be between ${min} and ${max}`);
}

/** Requires an integer that can cross the JavaScript host boundary without losing precision. */
export function assertInteger(value: unknown, label: string, min: number): asserts value is number {
  assertNumber(value, label, min, Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(value)) throw new Error(`${label} must be a safe integer`);
}

/** Requires an explicit nullable string matching Rust Option<String> serde. */
export function assertNullableString(value: unknown, label: string): asserts value is string | null {
  if (value !== null) assertString(value, label);
}

/** Requires an ordered array of strings. */
export function assertStrings(value: unknown, label: string): asserts value is string[] {
  if (!Array.isArray(value)) throw new Error(`${label} must be a string array`);
  for (const item of value) assertString(item, label);
}

/** Requires a nonempty stable identity without silently modifying it. */
export function requireId(value: unknown, label: string): string {
  assertString(value, label);
  if (value.trim() === "" || value !== value.trim()) throw new Error(`${label} is invalid`);
  return value;
}

/** Requires a nonempty editable name and returns its canonical trimmed value. */
export function requireName(value: unknown, label: string): string {
  assertString(value, label);
  const name = value.trim();
  if (name === "") throw new Error(`${label} cannot be empty`);
  return name;
}

/** Requires an explicit opaque section token or the explicitly requested global scope. */
export function assertConversationGroupScope(value: unknown): asserts value is string | null {
  if (value !== null) requireId(value, "conversation group scope");
}

/** Validates every full manual-group field without synthesizing absent records or metadata. */
export function assertConversationGroup(value: unknown): asserts value is ConversationGroupRecord {
  assertObject(value, "conversation group"); requireId(value.id, "conversation group id");
  assertConversationGroupScope(value.ownerSelection);
  const name = requireName(value.name, "conversation group name");
  if (name !== value.name) throw new Error("Conversation group names must be stored in their trimmed form");
  assertBoolean(value.pinned, "conversation group pinned"); assertStrings(value.chatIds, "conversation group chats");
  for (const field of ["displayOrder", "createdAt", "updatedAt"] as const) assertInteger(value[field], field, 0);
  const chats = new Set<string>();
  for (const chatId of value.chatIds) {
    requireId(chatId, "conversation group chat id");
    if (chats.has(chatId)) throw new Error("Duplicate chat within a conversation group: " + chatId);
    chats.add(chatId);
  }
}

/** Checks full manual groups for scoped names/order and one membership across all plugin scopes. */
export function assertConversationGroups(value: unknown): asserts value is ConversationGroupRecord[] {
  if (!Array.isArray(value)) throw new Error("conversationGroups must be an array");
  const ids = new Set<string>(), names = new Set<string>(), orders = new Set<string>(), chats = new Set<string>();
  const scopeCounts = new Map<string | null, number>();
  for (const group of value) {
    assertConversationGroup(group);
    if (ids.has(group.id)) throw new Error("Duplicate conversation group id: " + group.id); ids.add(group.id);
    const nameKey = JSON.stringify([group.ownerSelection, group.name]);
    if (names.has(nameKey)) throw new Error("Conversation group name already exists in this scope: " + group.name); names.add(nameKey);
    const orderKey = JSON.stringify([group.ownerSelection, group.displayOrder]);
    if (orders.has(orderKey)) throw new Error("Duplicate conversation group order in one scope"); orders.add(orderKey);
    const count = scopeCounts.get(group.ownerSelection); scopeCounts.set(group.ownerSelection, count === undefined ? 1 : count + 1);
    for (const chatId of group.chatIds) {
      if (chats.has(chatId)) throw new Error("Chat belongs to more than one conversation group: " + chatId); chats.add(chatId);
    }
  }
  for (const group of value) {
    assertConversationGroup(group);
    const count = scopeCounts.get(group.ownerSelection);
    if (count === undefined || group.displayOrder >= count) throw new Error("Conversation group order must be a complete zero-based scoped sequence");
  }
}

/** Validates all editable group fields without inventing canonical timestamps for UI drafts. */
export function assertGroupValues(value: unknown): asserts value is GroupValues {
  assertObject(value, "Character group");
  if (value.avatarUri !== undefined && value.avatarUri !== null) requireId(value.avatarUri, "Group avatar");
  for (const field of ["id", "name", "description"] as const) assertString(value[field], field);
  assertNullableString(value.themeConfigId, "group.themeConfigId");
  if (value.themeConfigId !== null) requireId(value.themeConfigId, "Group theme config");
  if (!Array.isArray(value.members)) throw new Error("Group members must be an array");
  for (const member of value.members) {
    assertObject(member, "Group member");
    requireId(member.characterCardId, "Group character ID");
    assertInteger(member.orderIndex, "Group member order", -2147483648);
    if (member.orderIndex > 2147483647) throw new Error("Group member order exceeds the i32 range");
  }
}

/** Validates a complete plugin role group, including its own required nullable independent theme reference. */
export function assertGroup(value: unknown): asserts value is Group {
  assertObject(value, "Character group");
  const record: Record<string, unknown> = value;
  assertGroupValues(value);
  assertInteger(record.createdAt, "Group created time", 0);
  assertInteger(record.updatedAt, "Group updated time", 0);
}

/** Validates the four editable prompt tag fields using the real Rust TagType enum. */
export function assertTagValues(value: unknown): asserts value is TagValues {
  assertObject(value, "Tag");
  for (const field of ["name", "description", "promptContent"] as const) assertString(value[field], field);
  if (value.tagType !== "TONE" && value.tagType !== "CHARACTER" && value.tagType !== "FUNCTION" && value.tagType !== "CUSTOM") throw new Error("Invalid tag type");
}

/** Validates a complete canonical Rust PromptTag serde record. */
export function assertTag(value: unknown): asserts value is Tag {
  assertObject(value, "Tag");
  const record: Record<string, unknown> = value;
  assertTagValues(value);
  requireId(record.id, "Tag ID");
  assertInteger(record.createdAt, "Tag created time", 0);
  assertInteger(record.updatedAt, "Tag updated time", 0);
}

export function normalizeNames(values: string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const normalized = value.trim();
    if (normalized === "" || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}
