import { tavernCardJsonFromPngText } from "./tavern-png";
import { readCharacter } from "./drafts";
import type { Card, Group, Tag, TagChanges, TagValues } from "./model";
import { createCharacterDraft } from "./drafts";
import {
  assertGroup, assertObject, assertString,
  assertStrings, assertTagValues, normalizeNames, requireId, requireName,
} from "./validation";

export interface CharacterImportPlan { card: Card; tagChanges: TagChanges }
interface TavernData {
  name: string; description: string; personality: string; first_mes: string; avatar: string;
  mes_example: string; scenario: string; creator_notes: string; system_prompt: string;
  post_history_instructions: string; alternate_greetings: string[]; tags: string[];
  creator: string; character_version: string; extensions: Record<string, unknown> | null;
  character_book: Record<string, unknown> | null;
}

/** Applies the Rust TavernCharacterData serde schema's declared initial values. */
function decodeTavernData(value: unknown): TavernData {
  assertObject(value, "Tavern character data");
  const data = {
    name: "", description: "", personality: "", first_mes: "", avatar: "", mes_example: "",
    scenario: "", creator_notes: "", system_prompt: "", post_history_instructions: "",
    alternate_greetings: [], tags: [], creator: "", character_version: "",
    extensions: null, character_book: null, ...value,
  };
  for (const field of ["name", "description", "personality", "first_mes", "avatar", "mes_example", "scenario", "creator_notes", "system_prompt", "post_history_instructions", "creator", "character_version"] as const) assertString(data[field], `data.${field}`);
  assertStrings(data.alternate_greetings, "Alternate greetings");
  assertStrings(data.tags, "Tavern tags");
  if (data.extensions !== null) assertObject(data.extensions, "Tavern extension");
  if (data.character_book !== null) assertObject(data.character_book, "Tavern lorebook");
  return data as TavernData;
}

/** Renders the same trimmed labeled prompt block as the canonical Tavern conversion. */
function labeledBlock(label: string, value: string): string {
  const content = value.trim();
  return content === "" ? "" : `${label}\n${content}`;
}

/** Joins authored prompt blocks without adding separators for intentionally empty fields. */
function joinBlocks(values: string[]): string {
  const parts: string[] = [];
  for (const value of values) if (value.trim() !== "") parts.push(value.trim());
  return parts.join("\n\n");
}

/** Stages a canonical prompt tag, reusing identical content according to the original import semantics. */
function stageImportedTag(values: TagValues, tags: Tag[], changes: TagChanges): string {
  assertTagValues(values);
  const prompt = values.promptContent.trim();
  for (const tag of tags) if (tag.promptContent.trim() === prompt) return tag.id;
  for (const draft of changes.created) if (draft.values.promptContent.trim() === prompt) return draft.draftId;
  const draftId = `import-tag:${changes.created.length}`;
  changes.created.push({ draftId, values: { ...values, name: requireName(values.name, "Imported tag name") } });
  return draftId;
}

/** Requires referenced tags to exist instead of silently dropping imported prompt content. */
function canonicalTag(tags: Tag[], id: string): Tag {
  requireId(id, "Character tag ID");
  for (const tag of tags) if (tag.id === id) return tag;
  throw new Error(`Tag referenced by the imported character does not exist: ${id}`);
}

/** Converts the schema-declared Operit extension to a full, staged character record. */
function decodeOperitExtension(value: unknown, tags: Tag[], changes: TagChanges): Card {
  assertObject(value, "Operit tavern extension");
  const extension: Record<string, unknown> = { schema: "operit_character_card_v1", ...value };
  assertString(extension.schema, "Operit extension schema");
  assertObject(extension.character_card, "Operit extension character card");
  const payload: Record<string, unknown> = { ...createCharacterDraft(), attachedTags: [], ...extension.character_card };
  assertStrings(payload.attachedTagIds, "Extension character tag IDs");
  if (!Array.isArray(payload.attachedTags)) throw new Error("Extension character tags must be an array");
  const attachedIds: string[] = [];
  if (payload.attachedTags.length !== 0) {
    for (const value of payload.attachedTags) {
      assertObject(value, "Extension tag");
      const tag = { id: "", name: "", description: "", promptContent: "", tagType: "CUSTOM", ...value };
      assertTagValues(tag);
      if (tag.promptContent.trim() === "") continue;
      attachedIds.push(stageImportedTag(tag, tags, changes));
    }
  } else {
    for (const id of payload.attachedTagIds) attachedIds.push(canonicalTag(tags, id).id);
  }
  const card = { ...payload, id: "", createdAt: 0, updatedAt: 0, attachedTagIds: normalizeNames(attachedIds) };
  return readCharacter(card);
}

/** Decodes world-book content into one staged FUNCTION tag using the original labels and ordering. */
function stageWorldBook(data: TavernData, tags: Tag[], changes: TagChanges): string | null {
  if (data.character_book === null) return null;
  const book: Record<string, unknown> = { entries: [], ...data.character_book };
  if (!Array.isArray(book.entries)) throw new Error("Lorebook entries must be an array");
  // Our own Tavern export writes attached tags both in the Operit extension
  // and as character_book entries for external apps. On reimport the
  // extension already restored those tags exactly, so entries whose content
  // matches an existing or staged tag are skipped instead of duplicated.
  const known = new Set<string>();
  for (const tag of tags) known.add(tag.promptContent.trim());
  for (const draft of changes.created) known.add(draft.values.promptContent.trim());
  const parts: string[] = [];
  for (const value of book.entries) {
    assertObject(value, "Lorebook entry");
    const entry = { name: "", content: "", ...value };
    assertString(entry.name, "Lorebook entry name"); assertString(entry.content, "Lorebook entry content");
    if (entry.content.trim() !== "" && !known.has(entry.content.trim())) parts.push(`[${entry.name}]\n${entry.content}`);
  }
  const content = parts.join("\n\n").trim();
  if (content === "") return null;
  return stageImportedTag({ name: `Lorebook: ${data.name}`, description: `Lorebook auto-generated for character '${data.name}'.`, promptContent: content, tagType: "FUNCTION" }, tags, changes);
}

/** Converts standard Tavern fields using the canonical Chinese prompt and provenance labels. */
function convertStandardTavern(data: TavernData, spec: string, version: string): Card {
  const card = createCharacterDraft();
  card.name = data.name;
  if (data.tags.length !== 0) card.description = `Tags: ${data.tags.slice(0, 5).join(", ")}${data.tags.length > 5 ? `, etc. (${data.tags.length} total)` : ""}`;
  card.characterSetting = joinBlocks([
    labeledBlock("Character description: ", data.description), labeledBlock("Personality traits: ", data.personality), labeledBlock("Scenario: ", data.scenario),
  ]);
  let greetings = "";
  if (data.alternate_greetings.length !== 0) {
    greetings = "Alternate greetings:\n";
    for (let index = 0; index < data.alternate_greetings.length; index += 1) greetings += `${index + 1}. ${data.alternate_greetings[index]}\n`;
  }
  card.otherContentChat = joinBlocks([
    labeledBlock("Example dialogue: ", data.mes_example), labeledBlock("System prompt: ", data.system_prompt),
    labeledBlock("Post-history instructions: ", data.post_history_instructions), greetings,
  ]);
  if (data.extensions !== null) {
    const extensions: Record<string, unknown> = { depth_prompt: null, ...data.extensions };
    if (extensions.depth_prompt !== null) {
      assertObject(extensions.depth_prompt, "Depth prompt");
      const depth = { prompt: "", ...extensions.depth_prompt };
      assertString(depth.prompt, "Depth prompt content");
      card.advancedCustomPrompt = labeledBlock("Depth prompt: ", depth.prompt);
    }
  }
  card.openingStatement = data.first_mes;
  if (data.avatar.trim() !== "") card.avatarUri = data.avatar;
  let marks = "Source: Tavern character card\n";
  if (data.creator.trim() !== "") marks += `Author: ${data.creator}\n`;
  if (data.creator_notes.trim() !== "") marks += `Author notes:\n\n${data.creator_notes}\n\n`;
  if (data.character_version.trim() !== "") marks += `Version: ${data.character_version}\n`;
  if (data.tags.length !== 0) marks += `Original tags: ${data.tags.join(", ")}\n`;
  if (spec.trim() !== "") marks += `Format: ${spec}${version.trim() !== "" ? ` v${version}` : ""}\n`;
  card.marks = marks.trim();
  return card;
}

/** Parses the explicitly selected interchange format without switching transport or input interpretation on error. */
export function decodeCharacterImport(content: string, format: "operit" | "tavern", tags: Tag[]): CharacterImportPlan {
  assertString(content, "Character card import content");
  // Tavern cards most often travel as PNG files with the JSON embedded in a
  // chara/ccv3 text chunk. Accept that payload as a data URL or raw base64
  // here so every import entry point (UI file picker, tool, API) handles it,
  // not only the file picker.
  const json = format === "tavern" ? tavernCardJsonFromPngText(content) ?? content : content;
  const document: unknown = JSON.parse(json);
  const tagChanges: TagChanges = { created: [], updated: [], deleted: [] };
  if (format === "operit") {
    const card = readCharacter(document);
    for (const id of card.attachedTagIds) canonicalTag(tags, id);
    return { card: { ...card, id: "", createdAt: 0, updatedAt: 0 }, tagChanges };
  }
  if (format !== "tavern") throw new Error("Invalid character card import format");
  assertObject(document, "Tavern character card");
  const envelope: Record<string, unknown> = { spec: "", spec_version: "", ...document };
  assertString(envelope.spec, "Tavern spec"); assertString(envelope.spec_version, "Tavern spec_version");
  const data = decodeTavernData(envelope.data);
  requireName(data.name, "Character card name");
  let card: Card;
  if (data.extensions !== null && Object.prototype.hasOwnProperty.call(data.extensions, "operit") && data.extensions.operit !== null) card = decodeOperitExtension(data.extensions.operit, tags, tagChanges);
  else card = convertStandardTavern(data, envelope.spec, envelope.spec_version);
  const worldBookTag = stageWorldBook(data, tags, tagChanges);
  if (worldBookTag !== null) card.attachedTagIds = normalizeNames([...card.attachedTagIds, worldBookTag]);
  return { card, tagChanges };
}

/** Exports all character fields and attached tag content in the explicitly selected format. */
export function encodeCharacterExport(card: Card, format: "operit" | "tavern", tags: Tag[]): string {
  if (format === "operit") return JSON.stringify(card, null, 2);
  if (format !== "tavern") throw new Error("Invalid character card export format");
  const attachedTags: { id: string; name: string; description: string; promptContent: string; tagType: string }[] = [];
  const tagNames: string[] = [];
  for (const id of card.attachedTagIds) {
    const tag = canonicalTag(tags, id);
    attachedTags.push({ id: tag.id, name: tag.name, description: tag.description, promptContent: tag.promptContent, tagType: tag.tagType });
    tagNames.push(tag.name);
  }
  const avatar = card.avatarUri === null ? "" : card.avatarUri;
  // Attached tags are this card's lorebook. Exporting character_book: null
  // (the old behavior) silently dropped them for every external Tavern app,
  // which cannot read the Operit extension. Tags are always injected in
  // Operit, so entries are constant; the tag name is also the keyword, so
  // turning constant off in another app still gives keyword activation.
  // Null remains correct only when the card has no tag content at all.
  const bookEntries = attachedTags
    .filter(tag => tag.promptContent.trim() !== "")
    .map((tag, index) => ({
      id: index,
      keys: [tag.name],
      secondary_keys: [] as string[],
      comment: tag.name,
      content: tag.promptContent,
      constant: true,
      selective: false,
      insertion_order: index,
      enabled: true,
      position: "after_char",
      use_regex: false,
      extensions: {
        operit_tag_id: tag.id,
        operit_tag_type: tag.tagType,
        operit_tag_description: tag.description,
      },
    }));
  const characterBook = bookEntries.length === 0 ? null : {
    name: `${card.name} lorebook`,
    description: `Lorebook exported from Operit character card '${card.name}'.`,
    recursive_scanning: false,
    extensions: {},
    entries: bookEntries,
  };
  const document = {
    spec: "chara_card_v2", spec_version: "2.0",
    data: {
      name: card.name, description: card.description, personality: "", first_mes: card.openingStatement,
      avatar, mes_example: card.otherContentChat, scenario: "", creator_notes: card.marks,
      system_prompt: card.characterSetting, post_history_instructions: card.advancedCustomPrompt,
      alternate_greetings: [], tags: tagNames, creator: "", character_version: "", character_book: characterBook,
      extensions: {
        chub: null, depth_prompt: null,
        operit: {
          schema: "operit_character_card_v1",
          character_card: {
            name: card.name, description: card.description, characterSetting: card.characterSetting,
            openingStatement: card.openingStatement, otherContent: card.otherContentChat,
            otherContentChat: card.otherContentChat, otherContentVoice: card.otherContentVoice,
            avatarUri: card.avatarUri, attachedTagIds: [...card.attachedTagIds], attachedTags,
            advancedCustomPrompt: card.advancedCustomPrompt, marks: card.marks,
            chatModelBindingMode: card.chatModelBindingMode, chatModelId: card.chatModelId, chatProviderId: card.chatProviderId,
            ttsConfigId: card.ttsConfigId, themeConfigId: card.themeConfigId, memoryBindingMode: card.memoryBindingMode,
            sharedMemoryId: card.sharedMemoryId, sharedMemoryMounts: card.sharedMemoryMounts,
            toolAccessConfig: card.toolAccessConfig,
          },
        },
      },
    },
  };
  return JSON.stringify(document, null, 2);
}

/** Imports one complete canonical group record while treating its identity as a new group. */
export function decodeGroupImport(content: string): Group {
  assertString(content, "Group import content");
  const document: unknown = JSON.parse(content);
  assertGroup(document);
  return { ...document, id: "", createdAt: 0, updatedAt: 0 };
}
