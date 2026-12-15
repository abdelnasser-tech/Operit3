import { readCharacter, createCharacterDraft, createGroupDraft, createTagDraft } from "./drafts";
import { characterModelBindingMode, sameCharacterModelBinding } from "./model-binding";
import type { DomainInput, DomainOperation, DomainOutput } from "./api";
import { parseDomainPayload } from "./domain";
import { combineCharacterPrompt } from "./character-prompt";
import { listBindableChats } from "./chat-binding-catalog";
import { selectionForActive } from "./chat-bindings";
import { readAvatarImport, saveAvatar } from "./image-source";
import type { CharacterRepository } from "./canonical";
import type { Card, Group, GroupValues, Request, RequestOutput, Snapshot, Store, Tag, TagChanges, TagEdit, TagValues } from "./model";
import { GLOBAL_MEMORY_OWNER_KEY, GLOBAL_MEMORY_STORE_ID } from "./model";
import { assertBoolean, assertGroup, assertGroupValues, assertInteger, assertObject, assertString, assertStrings, assertTag, assertTagValues, normalizeNames, requireId, requireName } from "./validation";
import { decodeCharacterImport, decodeGroupImport, encodeCharacterExport } from "./serialization";
import { readThemeChoices } from "./selection-application";
import { independentConfigurations } from "./selection-settings";
import { decodeCharacterBackup, decodeGroupBackup, exportCharacterBackup, exportGroupBackup } from "./backup";

interface TagPlan {
  created: { draftId: string; values: TagValues }[];
  updated: Tag[];
  deleted: string[];
  attachedIds: string[];
}
/** Builds the editor aggregate exclusively from independent real canonical reads. Stores are read live from Memory Base, which owns them; an unavailable Memory Base degrades to an empty store list so character management keeps working. */
export async function snapshot(host: CharacterRepository): Promise<Snapshot> {
  const [
    cards,
    groups,
    tags,
    active,
    models,
    ttsConfigs,
    toolCatalog,
    stores,
  ] = await Promise.all([
    host.listCharacters(),
    host.listGroups(),
    host.listTags(),
    host.readActive(),
    Promise.resolve().then(() => host.listModels()),
    Promise.resolve().then(() => host.listTtsConfigs()),
    Promise.resolve().then(() => host.readToolCatalog()),
    listMemoryStores(),
  ]);
  return {
    cards,
    groups,
    stores,
    tags,
    active,
    models,
    ttsConfigs,
    toolCatalog,
  };
}

/** Reads the shared-library registry from Memory Base. A missing, paused, or suspended Memory Base degrades to an empty list so character management keeps working. */
export async function listMemoryStores(): Promise<Store[]> {
  try {
    const stores = await ToolPkg.callDependency<Record<string, never>, Store[]>("com.operit.memory_base", "memory.shared.list", {});
    return [...stores];
  } catch {
    return [];
  }
}

/** Requires one shared library to exist in Memory Base before a character binding may reference it. */
async function requireMemoryStore(sharedId: string): Promise<void> {
  findRecord(await listMemoryStores(), requireId(sharedId, "Shared memory library ID"), "Shared memory library");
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

/** Prepares every staged tag mutation and attached-id mapping before any write is issued. */
function prepareTagChanges(
  attachedIds: string[],
  changes: TagChanges,
  tags: Tag[],
): TagPlan {
  assertStrings(attachedIds, "Character tags");
  assertObject(changes, "Tag changes");
  if (!Array.isArray(changes.created) || !Array.isArray(changes.updated))
    throw new Error("Invalid tag change format");
  assertStrings(changes.deleted, "Tag ID to delete");
  const created: TagPlan["created"] = [];
  const updated: Tag[] = [];
  const deleted = new Set<string>();
  const changedIds = new Set<string>();
  const draftIds = new Set<string>();
  for (const id of changes.deleted) {
    requireId(id, "Tag ID to delete");
    findRecord(tags, id, "Tag");
    if (deleted.has(id)) throw new Error("Duplicate tag deletion item");
    deleted.add(id);
  }
  for (const draft of changes.created) {
    assertObject(draft, "New tag");
    const draftId = requireId(draft.draftId, "New tag draft ID");
    if (draftIds.has(draftId)) throw new Error("Tag draft ID already exists");
    for (const tag of tags)
      if (tag.id === draftId) throw new Error("Tag draft ID conflicts with an existing tag");
    assertTagValues(draft.values);
    const values = normalizedTagValues(draft.values);
    draftIds.add(draftId);
    created.push({ draftId, values });
  }
  for (const edit of changes.updated) {
    assertTagValues(edit);
    const id = requireId(edit.id, "Tag ID to edit");
    if (changedIds.has(id) || deleted.has(id))
      throw new Error("Conflicting changes for the same tag");
    const original = findRecord(tags, id, "Tag");
    changedIds.add(id);
    updated.push({ ...original, ...normalizedTagValues(edit) });
  }
  const projected: { id: string; name: string }[] = [];
  for (const tag of tags) {
    if (deleted.has(tag.id)) continue;
    let current = tag;
    for (const update of updated) if (update.id === tag.id) current = update;
    projected.push({ id: tag.id, name: current.name.trim() });
  }
  for (const draft of created)
    projected.push({ id: draft.draftId, name: draft.values.name });
  for (const draft of created)
    for (const tag of projected)
      if (tag.id !== draft.draftId && tag.name === draft.values.name)
        throw new Error(`Tag name already exists: ${draft.values.name}`);
  for (const update of updated) {
    const original = findRecord(tags, update.id, "Tag");
    if (original.name.trim() === update.name) continue;
    for (const tag of projected)
      if (tag.id !== update.id && tag.name === update.name)
        throw new Error(`Tag name already exists: ${update.name}`);
  }
  const attached: string[] = [];
  const attachedSet = new Set<string>();
  for (const id of attachedIds) {
    requireId(id, "Character tag ID");
    if (deleted.has(id)) continue;
    if (!draftIds.has(id)) findRecord(tags, id, "Character tags");
    if (attachedSet.has(id)) continue;
    attachedSet.add(id);
    attached.push(id);
  }
  return { created, updated, deleted: [...deleted], attachedIds: attached };
}

/** Normalizes the editable tag fields without discarding prompt content or tag type. */
function normalizedTagValues(values: TagValues): TagValues {
  return {
    name: requireName(values.name, "Tag name"),
    description: values.description.trim(),
    promptContent: values.promptContent,
    tagType: values.tagType,
  };
}

/** Commits a validated staged plan only as part of the enclosing explicit save. */
async function commitTagChanges(
  plan: TagPlan,
  host: CharacterRepository,
): Promise<string[]> {
  const resolved = new Map<string, string>();
  for (const draft of plan.created) {
    const created = await host.createTag(draft.values);
    assertTag(created);
    resolved.set(draft.draftId, created.id);
  }
  for (const tag of plan.updated) {
    const saved = await host.updateTag(tag);
    }
  for (const id of plan.deleted) await host.deleteTag(id);
  const ids: string[] = [];
  for (const id of plan.attachedIds) {
    if (resolved.has(id)) {
      const canonicalId = resolved.get(id);
      if (canonicalId === undefined)
        throw new Error("New tag did not return a canonical ID");
      ids.push(canonicalId);
    } else ids.push(id);
  }
  return normalizeNames(ids);
}

/** Validates an explicitly created or changed model binding before publishing it. */
function assertCharacterModelBinding(card: Card): void {
  const mode = characterModelBindingMode(card.chatModelBindingMode);
  if (mode !== "FOLLOW_GLOBAL" && mode !== "FIXED_MODEL")
    throw new Error("Chat model binding mode is invalid, please rebind the model");
  if (mode === "FIXED_MODEL") {
    requireId(card.chatProviderId, "Fixed chat model provider");
    requireId(card.chatModelId, "Fixed chat model");
  }
}

/** Normalizes editable content while preserving stored model and memory selections for unrelated edits. */
function normalizedCharacter(card: Card): Card {
  if (
    card.memoryBindingMode !== "CHARACTER" &&
    card.memoryBindingMode !== "SHARED"
  )
    throw new Error("Invalid memory binding mode");
  if (card.ttsConfigId !== null) requireId(card.ttsConfigId, "TTS config");
  if (card.themeConfigId !== null) requireId(card.themeConfigId, "Theme config");
  const mounts = [];
  const mountIds = new Set<string>();
  for (const mount of card.sharedMemoryMounts) {
    if (mountIds.has(mount.sharedMemoryId)) throw new Error("Duplicate shared memory mount");
    mountIds.add(mount.sharedMemoryId);
    mounts.push({
      sharedMemoryId: mount.sharedMemoryId,
      readable: mount.readable,
      writable: mount.writable,
    });
  }
  return {
    ...card,
    name: requireName(card.name, "Character card name"),
    description: card.description.trim(),
    attachedTagIds: [...card.attachedTagIds],
    sharedMemoryMounts: mounts,
    toolAccessConfig: {
      enabled: card.toolAccessConfig.enabled,
      allowedBuiltinTools: normalizeNames(
        card.toolAccessConfig.allowedBuiltinTools,
      ),
      allowedPackages: normalizeNames(card.toolAccessConfig.allowedPackages),
      allowedSkills: normalizeNames(card.toolAccessConfig.allowedSkills),
      allowedMcpServers: normalizeNames(
        card.toolAccessConfig.allowedMcpServers,
      ),
    },
  };
}

/** Saves one complete character and its staged tag edits in the enclosing plugin snapshot operation. */
export async function saveCharacter(
  card: Card,
  create: boolean,
  tagChanges: TagChanges,
  host: CharacterRepository,
): Promise<Card> {

  assertBoolean(create, "Character creation flag");
  let value = normalizedCharacter(readCharacter(card));
  let validateMemoryBinding = create;
  if (create) {
    assertCharacterModelBinding(value);
    value = { ...value, id: "", createdAt: 0, updatedAt: 0 };
  } else {
    const id = requireId(value.id, "Character card ID");
    const original = await host.getCharacter(id);

    if (!sameCharacterModelBinding(original, value)) assertCharacterModelBinding(value);
    validateMemoryBinding = original.memoryBindingMode !== value.memoryBindingMode || original.sharedMemoryId !== value.sharedMemoryId;
    value = {
      ...value,
      id: original.id,
      createdAt: original.createdAt,
    };
  }
  const [tags, stores, cards] = await Promise.all([
    host.listTags(),
    listMemoryStores(),
    host.listCharacters(),
  ]);
  let retainedName = false;
  if (!create)
    for (const existing of cards)
      if (existing.id === value.id && existing.name.trim() === value.name)
        retainedName = true;
  if (!retainedName)
    for (const existing of cards)
      if (existing.id !== value.id && existing.name.trim() === value.name)
        throw new Error(`Character card name already exists: ${value.name}`);
  if (value.ttsConfigId !== null) {
    const configs = await host.listTtsConfigs();
    findRecord(configs, value.ttsConfigId, "TTS config");
  }
  const plan = prepareTagChanges(value.attachedTagIds, tagChanges, tags);
  // A SHARED binding still has to point at a real store, so a stored dangling
  // binding is rejected at save time even though it never redirects memory.
  if (validateMemoryBinding && value.memoryBindingMode === "SHARED")
    findRecord(
      stores,
      requireId(value.sharedMemoryId, "Shared memory library ID"),
      "Shared memory library",
    );
  for (const mount of value.sharedMemoryMounts)
    findRecord(stores, mount.sharedMemoryId, "Shared memory library");
  value = { ...value, attachedTagIds: await commitTagChanges(plan, host) };
  const saved = create
    ? await host.createCharacter(value)
    : await host.updateCharacter(value);

  requireId(saved.id, "Saved character card ID");
  return saved;
}

/** Validates and saves every editable group field while retaining canonical creation metadata. */
export async function saveGroup(
  group: GroupValues,
  create: boolean,
  host: CharacterRepository,
): Promise<Group> {
  assertGroupValues(group);
  assertBoolean(create, "Group creation flag");
  const name = requireName(group.name, "Character group name");
  const cards = await host.listCharacters();
  const members = [];
  for (const member of group.members) {
    findRecord(cards, member.characterCardId, "Group character");
    members.push({
      characterCardId: member.characterCardId,
      orderIndex: member.orderIndex,
    });
  }
  let value: Group;
  if (create)
    value = {
      id: "",
      name,
      description: group.description.trim(),
      avatarUri: group.avatarUri ?? null,
      members,
      themeConfigId: group.themeConfigId,
      createdAt: 0,
      updatedAt: 0,
    };
  else {
    const original = await host.getGroup(requireId(group.id, "Group ID"));
    assertGroup(original);
    value = {
      ...original,
      name,
      description: group.description.trim(),
      avatarUri: group.avatarUri ?? null,
      members,
      themeConfigId: group.themeConfigId,
    };
  }
  const saved = create
    ? await host.createGroup(value)
    : await host.updateGroup(value);
  return saved;
}

/** Writes every editable tag field in one typed host operation. */
export async function saveTag(
  tag: TagEdit,
  create: boolean,
  host: CharacterRepository,
): Promise<Tag> {
  assertTagValues(tag);
  assertBoolean(create, "Tag creation flag");
  const values = normalizedTagValues(tag);
  let saved: Tag;
  if (create) saved = await host.createTag(values);
  else {
    const tags = await host.listTags();
    const original = findRecord(tags, requireId(tag.id, "Tag ID"), "Tag");
    saved = await host.updateTag({ ...original, ...values });
  }
  assertTag(saved);
  return saved;
}


/** Requires a real card or group before changing the canonical active prompt. */
export async function activate(
  type: "card" | "group",
  id: string,
  host: CharacterRepository,
): Promise<void> {
  requireId(id, "Current prompt ID");
  if (type === "card") {
    await host.getCharacter(id);
    await host.writeActive({ CharacterCard: { id } });
  } else if (type === "group") {
    assertGroup(await host.getGroup(id));
    await host.writeActive({ CharacterGroup: { id } });
  } else throw new Error("Invalid current prompt type");
}




/** Resolves memory to the one shared library for every character. A card binding never redirects memory. */
export async function resolveMemoryOwner(
  characterId: string,
  host: Pick<CharacterRepository, "getCharacter">,
): Promise<string> {
  await host.getCharacter(requireId(characterId, "Character card ID"));
  return GLOBAL_MEMORY_OWNER_KEY;
}


/** Combines setting, mode-specific content, staged canonical tags, and advanced prompt in source order. */
export async function combinePrompts(
  characterId: string,
  additionalTagIds: string[],
  promptFunctionType: "CHAT" | "VOICE",
  host: Pick<CharacterRepository, "getCharacter" | "getTag">,
): Promise<string> {
  const card = await host.getCharacter(requireId(characterId, "Character card ID"));
  return combineCharacterPrompt(card, additionalTagIds, promptFunctionType, host);
}



/** Dispatches plugin-owned domain operations against the explicitly supplied plugin-local repository. */
export function dispatch<R extends Request>(
  request: R,
  host: CharacterRepository,
): Promise<RequestOutput<R>>;

/** Executes the complete discriminated editor protocol against one canonical repository. */
export async function dispatch(
  request: Request,
  host: CharacterRepository,
): Promise<RequestOutput> {
  assertObject(request, "Character card request");
  switch (request.action) {
    case "snapshot":
      return snapshot(host);
    case "listThemeChoices":
      return readThemeChoices(independentConfigurations);
    case "listCharacters":
      return host.listCharacters();
    case "getCharacter":
      return host.getCharacter(requireId(request.id, "Character card ID"));
    case "saveCharacter":
      await saveCharacter(
        request.card,
        request.create,
        request.tagChanges,
        host,
      );
      return snapshot(host);
    case "deleteCharacter":
      await deleteCharacter(request.id, host);
      return snapshot(host);
    case "activate":
      await activate(request.type, request.id, host);
      return snapshot(host);
    case "readActive":
      return host.readActive();
    case "listBindableChats":
      return listBindableChats(host.chatBindings);
    case "readChatBinding":
      return executeDomain(
        "chat.configuration.binding.read",
        { chatId: request.chatId },
        host,
      );
    case "writeChatBinding":
      return executeDomain(
        "chat.configuration.binding.write",
        { chatId: request.chatId, selection: request.selection },
        host,
      );
    case "deleteChatBinding":
      return executeDomain(
        "chat.configuration.binding.delete",
        { chatId: request.chatId },
        host,
      );
    case "listGroups":
      return host.listGroups();
    case "getGroup": {
      const group = await host.getGroup(requireId(request.id, "Group ID"));
      assertGroup(group);
      return group;
    }
    case "saveGroup":
      await saveGroup(request.group, request.create, host);
      return snapshot(host);
    case "deleteGroup":
      await host.deleteGroup(requireId(request.id, "Group ID"));
      return snapshot(host);
    case "listTags":
      return host.listTags();
    case "saveTag":
      return saveTag(request.tag, request.create, host);
    case "deleteTag":
      await host.deleteTag(requireId(request.id, "Tag ID"));
      return snapshot(host);
    case "listStores":
      return executeDomain("memory.shared.list", {}, host);
    case "listModels":
      return host.listModels();
    case "listTtsConfigs":
      return host.listTtsConfigs();
    case "readToolCatalog":
      return host.readToolCatalog();
    case "resolveMemoryOwner":
      return resolveMemoryOwner(request.characterId, host);
    case "combinePrompts":
      return combinePrompts(
        request.characterId,
        request.additionalTagIds,
        request.promptFunctionType,
        host,
      );
    case "importCharacter": {
      await importCharacter(request, host);
      return snapshot(host);
    }
    case "exportCharacter": {
      const card = await host.getCharacter(requireId(request.id, "Character card ID"));
      const tags = await host.listTags();
      return encodeCharacterExport(card, request.format, tags);
    }
    case "importGroup":
      await saveGroup(decodeGroupImport(request.content), true, host);
      return snapshot(host);
    case "exportGroup": {
      const group = await host.getGroup(requireId(request.id, "Group ID"));
      assertGroup(group);
      return JSON.stringify(group, null, 2);
    }
    default: {
      const action: never = request;
      throw new Error(`Unknown character card request: ${JSON.stringify(action)}`);
    }
  }
}



/** Memory operations handled here instead of forwarded to Memory Base: mounts and store detach write character records, and owner resolution only validates the card. */
type CharacterMemoryOperation = "memory.mount" | "memory.unmount" | "memory.shared.detach" | "memory.resolveOwner";
/** Every other memory.* operation is owned by Memory Base and forwarded there by executeDomain. */
type ForwardedMemoryOperation = Exclude<Extract<DomainOperation, `memory.${string}`>, CharacterMemoryOperation>;
/** Keeps runtime-owned conversation resolution and forwarded memory operations outside repository-only operations. */
type RepositoryDomainOperation = Exclude<DomainOperation, "chat.configuration.resolve" | ForwardedMemoryOperation>;
type DomainHandlers = { [K in RepositoryDomainOperation]: (input: DomainInput<K>, host: CharacterRepository) => Promise<DomainOutput<K>> };

/** Narrows dispatch to operations whose complete dependencies belong to the repository. */
export function isRepositoryDomainOperation<K extends DomainOperation>(operation: K): operation is K & RepositoryDomainOperation {
  return operation !== "chat.configuration.resolve" && !isForwardedMemoryOperation(operation);
}

/** Reports whether a domain operation is owned by Memory Base and must be forwarded there. */
export function isForwardedMemoryOperation(operation: DomainOperation): operation is ForwardedMemoryOperation {
  return operation.startsWith("memory.") && operation !== "memory.mount" && operation !== "memory.unmount" && operation !== "memory.shared.detach" && operation !== "memory.resolveOwner";
}

/** Converts canonical deletion lifecycle completion to the public activation-independent result. */
async function deleteCharacter(id: string, host: CharacterRepository): Promise<{ id: string; deleted: boolean }> {
  await host.deleteCharacter(requireId(id, "Character card ID")); return { id, deleted: true };
}

/** Requires exact generic chat-summary fields without inventing unavailable history metadata. */
function assertChat(value: unknown): void {
  assertObject(value, "chat"); requireId(value.id, "chat id"); assertString(value.title, "chat title");
  for (const key of ["messageCount", "inputTokens", "outputTokens"] as const) assertInteger(value[key], key, 0);
  for (const key of ["createdAt", "updatedAt"] as const) assertString(value[key], key);
  assertBoolean(value.isCurrent, "current chat");
}

/** Requires an exact host identity through the existing lookup, without relying on capped title lists. */
async function requireChat(chatId: string): Promise<void> {
  requireId(chatId, "chat id");
  const result = await Tools.Chat.findChat({ query: chatId, match: "exact", index: 0 });
  assertInteger(result.matchedCount, "matched chat count", 1);
  assertChat(result.chat);
  const chat = result.chat;
  if (result.matchedCount !== 1 || chat === null || chat.id !== chatId) throw new Error("Chat lookup does not identify exactly one host record: " + chatId);
}
/** Activates only an explicitly supplied actor; persisted chat bindings use their separate typed APIs. */
async function activateForChat(input: DomainInput<"activePrompt.activateForChat">, host: CharacterRepository): Promise<DomainOutput<"activePrompt.activateForChat">> {
  if (input.characterGroupId !== null && input.characterCardName !== null) throw new Error("Chat activation cannot select both a card and a group");
  if (input.characterGroupId !== null && input.characterGroupId.trim() !== "") await activate("group", input.characterGroupId.trim(), host);
  else if (input.characterCardName !== null && input.characterCardName.trim() !== "") {
    const name = input.characterCardName.trim(), cards = await host.listCharacters();
    let target: Card | undefined;
    for (const card of cards) if (card.name === name) { if (target !== undefined) throw new Error("Chat character name is not unique"); target = card; }
    if (target === undefined) throw new Error(`Chat character does not exist: ${name}`);
    await activate("card", target.id, host);
  } else throw new Error("Chat activation requires an explicit character or group selection");
  return { characterCardName: input.characterCardName, characterGroupId: input.characterGroupId, updated: true };
}

/** Implements repository-owned domain operations through the editor's actual business service. */
const handlers: DomainHandlers = {
  "chat.configuration.binding.find": (input, repository) => repository.chatBindings.findChatBinding(input.chatId),
  /** Lists chats bound to one memory owner. Used by Memory Base to find a participant's chats. */
  "chat.configuration.binding.chatsForOwner": (input, repository) => repository.chatBindings.chatsForMemoryOwner(input.ownerKey),
  "chat.configuration.binding.read": (input, repository) => repository.chatBindings.readChatBinding(input.chatId),
  /** Stages a genuine selector submission in the shared publication. */
  "chat.configuration.binding.write": async (input, repository) => { await requireChat(input.chatId); return repository.chatBindings.writeChatBinding(input); },
  /** Applies the persisted active selection as one chat's binding, matching creation-time defaults. */
  "chat.configuration.binding.applyActive": async (input, repository) => {
    await requireChat(input.chatId);
    return repository.chatBindings.writeChatBinding({ chatId: input.chatId, selection: selectionForActive(await repository.readActive()) });
  },
  /** Deletes the requested existing binding through the same file operation. */
  "chat.configuration.binding.delete": (input, repository) => repository.chatBindings.deleteChatBinding(input.chatId),
  /** Reads the complete real editor directories. The single shared library is the only memory owner. */
  snapshot: async (_input, host) => ({ memoryOwnerKeys: [GLOBAL_MEMORY_OWNER_KEY], ...(await snapshot(host)) }),
  /** Reads complete canonical character cards. */
  "character.list": (_input, host) => host.listCharacters(),
  /** Persists the exact manual display order supplied by the caller. */
  "character.reorder": (input, host) => host.reorderCharacters(input.ids),
  /** Requires the selected canonical character. */
  "character.get": (input, host) => host.getCharacter(input.id),
  /** Initializes an explicit new form and persists all provided character fields. */
  "character.create": (input, host) => saveCharacter({ ...createCharacterDraft(), ...input.values }, true, { created: [], updated: [], deleted: [] }, host),
  /** Merges an explicit edit into the complete canonical record before one manager write. */
  "character.update": async (input, host) => { const original = await host.getCharacter(input.id); return saveCharacter({ ...original, ...input.changes, id: original.id }, false, { created: [], updated: [], deleted: [] }, host); },
  /** Deletes any existing character using the canonical lifecycle. */
  "character.delete": (input, host) => deleteCharacter(input.id, host),
  /** Activates the selected canonical character. */
  "character.setActive": async (input, host) => { await activate("card", input.id, host); return { type: "character_card", id: input.id, active: true }; },
  /** Composes the actual canonical prompt using the explicitly selected function and tags. */
  "character.combine": async (input, host) => {
    const options = { promptFunctionType: "CHAT" as const, additionalTagIds: [] as string[], ...input };
    const prompt = await combinePrompts(input.id, options.additionalTagIds, options.promptFunctionType, host);
    return { id: input.id, promptFunctionType: options.promptFunctionType, additionalTagIds: options.additionalTagIds, prompt };
  },
  /** Serializes the plugin-owned character interchange representation. */
  "character.export": async (input, host) => { const card = await host.getCharacter(input.id), tags = await host.listTags(); return { id: input.id, format: input.format, content: encodeCharacterExport(card, input.format, tags) }; },
  /** Parses and stages interchange imports in the plugin before full canonical persistence. */
  "character.import": importCharacter,
  /** Exports the actual canonical records using the original manager backup format. */
  "character.exportBackup": async (_input, host) => ({ content: await exportCharacterBackup(host) }),
  /** Validates the backup in the plugin before invoking canonical identity-preserving restore. */
  "character.importBackup": async (input, host) => { const document = decodeCharacterBackup(input.content); const result = await host.restoreCharacters(document.characterCards, document.promptTags); await host.restoreConversationGroups(document.conversationGroups); return result; },
  /** Reads complete canonical groups. */
  "group.list": async (_input, host) => { const groups = await host.listGroups(); for (const group of groups) assertGroup(group); return groups; },
  /** Requires the selected canonical group. */
  "group.get": async (input, host) => { const group = await host.getGroup(input.id); assertGroup(group); return group; },
  /** Persists every field of an explicit new group. */
  "group.create": (input, host) => saveGroup({ ...createGroupDraft(), ...input.values }, true, host),
  /** Merges an explicit edit into the full canonical group before saving. */
  "group.update": async (input, host) => { const original = await host.getGroup(input.id); return saveGroup({ ...original, ...input.changes, id: original.id }, false, host); },
  /** Deletes the group through the plugin repository lifecycle. */
  "group.delete": async (input, host) => { await host.getGroup(input.id); await host.deleteGroup(input.id); return { id: input.id, deleted: true }; },
  /** Activates the selected real group. */
  "group.setActive": async (input, host) => { await activate("group", input.id, host); return { type: "character_group", id: input.id, active: true }; },
  /** Copies the full canonical group's editable state into an intentional new group. */
  "group.duplicate": async (input, host) => { const group = await host.getGroup(input.id); const options = { newName: group.name, ...input }; return saveGroup({ ...group, id: "", name: requireName(options.newName, "New group name") }, true, host); },
  /** Exports the complete canonical group serde record. */
  "group.export": async (input, host) => { const group = await host.getGroup(input.id); assertGroup(group); return { id: input.id, content: JSON.stringify(group, null, 2) }; },
  /** Parses and validates a full imported group before canonical creation. */
  "group.import": (input, host) => saveGroup(decodeGroupImport(input.content), true, host),
  /** Exports the actual canonical group backup shape. */
  "group.exportBackup": async (_input, host) => ({ content: await exportGroupBackup(host) }),
  /** Validates the group backup before canonical identity-preserving restoration. */
  "group.importBackup": (input, host) => host.restoreGroups(decodeGroupBackup(input.content).characterGroups),
  /** Reads the canonical externally tagged active prompt. */
  "activePrompt.get": (_input, host) => host.readActive(),
  /** Selects model execution explicitly without applying any role-owned configuration. */
  "activePrompt.setModel": async (_input, host) => { await host.writeActive({ Model: { id: "chat" } }); return { type: "model", id: "chat", active: true }; },
  /** Activates the selected canonical character. */
  "activePrompt.setCard": async (input, host) => { await activate("card", input.id, host); return { type: "character_card", id: input.id, active: true }; },
  /** Activates the selected canonical group. */
  "activePrompt.setGroup": async (input, host) => { await activate("group", input.id, host); return { type: "character_group", id: input.id, active: true }; },
  /** Applies the plugin's explicit chat-binding selection logic. */
  "activePrompt.activateForChat": (input, host) => activateForChat(input, host),
  /** Resolves the real next-send actor under the canonical active card or group selection. */
  "activePrompt.resolvedCard": async (_input, host) => { const active = await host.readActive(); if (!("CharacterCard" in active)) throw new Error("An active group requires an explicit execution participant"); const card = await host.getCharacter(active.CharacterCard.id); return { id: card.id }; },
  /** Reads complete canonical tags. */
  "tag.list": async (_input, host) => { const tags = await host.listTags(); for (const tag of tags) assertTag(tag); return tags; },
  /** Requires an existing complete canonical tag. */
  "tag.get": async (input, host) => { const tag = await host.getTag(input.id); assertTag(tag); return tag; },
  /** Initializes a new tag form and writes every provided editable field. */
  "tag.create": (input, host) => saveTag({ id: "", ...createTagDraft(), ...input.values }, true, host),
  /** Writes every editable field by merging the patch into the complete canonical tag. */
  "tag.update": async (input, host) => { const original = await host.getTag(input.id); return saveTag({ ...original, ...input.changes, id: original.id }, false, host); },
  /** Deletes an existing canonical prompt tag. */
  "tag.delete": async (input, host) => { await host.getTag(input.id); await host.deleteTag(input.id); return { id: input.id, deleted: true }; },
  /** Detaches one deleted shared library from every character that referenced it. Called by Memory Base after it deletes a store, so no mount is left dangling. */
  "memory.shared.detach": async (input, host) => {
    const cards = await host.listCharacters();
    let detached = 0;
    for (const card of cards) {
      const bound = card.sharedMemoryId === input.sharedId;
      const mounted = card.sharedMemoryMounts.some(mount => mount.sharedMemoryId === input.sharedId);
      if (!bound && !mounted) continue;
      const mounts = card.sharedMemoryMounts.filter(mount => mount.sharedMemoryId !== input.sharedId);
      const sharedMemoryId = bound ? null : card.sharedMemoryId;
      const memoryBindingMode = bound && card.memoryBindingMode === "SHARED" ? "CHARACTER" : card.memoryBindingMode;
      await saveCharacter({ ...card, sharedMemoryId, sharedMemoryMounts: mounts, memoryBindingMode }, false, { created: [], updated: [], deleted: [] }, host);
      detached += 1;
    }
    return { sharedId: input.sharedId, detached };
  },
  /** Resolves the primary canonical memory binding to its real owner enum. Every character resolves to the one shared library. */
  "memory.resolveOwner": async (input, host) => {
    await host.getCharacter(requireId(input.characterId, "Character card ID"));
    return { kind: "SHARED" as const, id: GLOBAL_MEMORY_STORE_ID };
  },
  /** Saves an explicit shared-store mount through the full canonical character writer. */
  "memory.mount": async (input, host) => {
    await requireMemoryStore(input.sharedId);
    const original = await host.getCharacter(input.characterId);
    const mount = { sharedMemoryId: input.sharedId, readable: input.readable, writable: input.writable };
    const mounts = [];
    for (const value of original.sharedMemoryMounts) if (value.sharedMemoryId !== input.sharedId) mounts.push(value);
    mounts.push(mount);
    await saveCharacter({ ...original, sharedMemoryMounts: mounts }, false, { created: [], updated: [], deleted: [] }, host);
    return { characterId: input.characterId, sharedId: input.sharedId, mount, mounted: true };
  },
  /** Removes only the explicitly selected mount through a full canonical character write. */
  "memory.unmount": async (input, host) => {
    const original = await host.getCharacter(input.characterId), mounts = [];
    for (const mount of original.sharedMemoryMounts) if (mount.sharedMemoryId !== input.sharedId) mounts.push(mount);
    await saveCharacter({ ...original, sharedMemoryMounts: mounts }, false, { created: [], updated: [], deleted: [] }, host);
    return { characterId: input.characterId, sharedId: input.sharedId, unmounted: true };
  },
};

/** Validates and invokes one exact typed handler without a CLI, tool alias, or alternate dispatch transport. Memory operations are forwarded to Memory Base, which owns the memory store; character operations run against the local repository. Runtime-owned conversation resolution is never accepted here. Forwarded operations take no repository, so a null host is accepted and never read. */
export function executeDomain<K extends DomainOperation>(operation: K & (RepositoryDomainOperation | ForwardedMemoryOperation), input: DomainInput<K>, host: CharacterRepository | null): Promise<DomainOutput<K>> {
  if (isForwardedMemoryOperation(operation)) {
    return Promise.resolve().then(() => ToolPkg.callDependency<DomainInput<K>, DomainOutput<K>>("com.operit.memory_base", operation, input));
  }
  if (host === null) throw new Error("Repository-owned domain operation requires a character repository: " + operation);
  return executeRepositoryDomain(operation as RepositoryDomainOperation, input as DomainInput<RepositoryDomainOperation>, host) as Promise<DomainOutput<K>>;
}

/** Preserves the handler's input and output correlation for repository-owned operations. */
function executeRepositoryDomain<K extends RepositoryDomainOperation>(operation: K, input: DomainInput<K>, host: CharacterRepository): Promise<DomainOutput<K>> {
  return handlers[operation](parseDomainPayload(operation, input), host);
}

/** Imports through one canonical path and copies PNG bytes before publishing the avatar reference. */
async function importCharacter(input: DomainInput<"character.import">, host: CharacterRepository): Promise<Card> {
  const plan = decodeCharacterImport(input.content, input.format, await host.listTags());
  const card = await saveCharacter(plan.card, true, plan.tagChanges, host);
  if (input.avatarBase64 !== undefined) {
    const contentBase64 = input.avatarBase64, padding = contentBase64.endsWith("==") ? 2 : contentBase64.endsWith("=") ? 1 : 0;
    const avatarUri = await saveAvatar(readAvatarImport({ contentBase64, size: contentBase64.length / 4 * 3 - padding }));
    return host.updateCharacter({ ...card, avatarUri });
  }
  return card;
}
