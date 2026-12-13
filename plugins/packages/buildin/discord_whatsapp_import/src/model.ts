/**
 * Normalized conversation model shared by the Discord and WhatsApp importers.
 *
 * One rule governs every destination in this package: an import always makes
 * a brand new Operit chat (or a brand new archive chat id). It never appends
 * to, overwrites, or reuses the id of an existing chat, so importing an old
 * conversation cannot conflict with anything already on the device.
 */

export type ImportSource = "discord" | "whatsapp";

export interface ImportAttachment {
  name: string;
  url: string;
  mimeType?: string;
  sizeBytes?: number;
}

export interface ImportMessage {
  /** Source message id, when the source has one. Never reused as a chat id. */
  id: string;
  /** Unix milliseconds. */
  timestamp: number;
  authorId: string;
  authorName: string;
  /** True when the account owner sent this message. */
  self: boolean;
  isBot: boolean;
  isSystem: boolean;
  text: string;
  attachments: ImportAttachment[];
  /** Extra rendered lines: embeds, stickers, reactions, media placeholders. */
  extras: string[];
  replyToId: string;
  replyToAuthor: string;
  replyToText: string;
  edited: boolean;
  pinned: boolean;
  deleted: boolean;
}

export interface ImportConversation {
  source: ImportSource;
  /** Channel id, chat row id, JID, or file name. Provenance only. */
  sourceId: string;
  title: string;
  subtitle: string;
  messages: ImportMessage[];
  /** Parser notes worth surfacing, e.g. an assumed date order. */
  notes: string[];
}

export type DestinationMode = "new_chat" | "archive_file" | "both";
export type DeliveryMode = "chunked" | "per_message";
export type SenderMapping = "self_user_others_ai" | "all_ai" | "all_user";
export type AuthorLabelMode = "always" | "others" | "never";
export type TimestampLabelMode = "none" | "date_time" | "date" | "time" | "iso";
export type DuplicateMode = "new_copy" | "skip" | "error";
export type TitleCollisionMode = "suffix" | "keep" | "error";
export type ErrorMode = "keep_partial" | "delete_new_chat";

export interface ImportOptions {
  destination: DestinationMode;
  delivery: DeliveryMode;
  senderMapping: SenderMapping;
  authorLabels: AuthorLabelMode;
  timestampLabels: TimestampLabelMode;
  selfLabel: string;
  includeHeader: boolean;
  includeFooter: boolean;
  includeSystem: boolean;
  includeBots: boolean;
  includeAttachments: boolean;
  includeExtras: boolean;
  includeReplies: boolean;
  includeEditedMarker: boolean;
  includeDeleted: boolean;
  /** Keep only messages from these author ids or names. Empty keeps all. */
  authorInclude: string[];
  authorExclude: string[];
  keyword: string;
  /** Unix ms bounds, 0 means unbounded. */
  fromMs: number;
  toMs: number;
  /** Skip this many matching messages, then keep at most limit (0 = all). */
  offset: number;
  limit: number;
  /** Reverse chronological import order. Default keeps source order. */
  reverse: boolean;
  chunkMaxMessages: number;
  chunkMaxChars: number;
  titleOverride: string;
  titleTemplate: string;
  group: string;
  pinned: boolean;
  locked: boolean;
  setAsCurrent: boolean;
  notify: boolean;
  onDuplicate: DuplicateMode;
  onTitleCollision: TitleCollisionMode;
  onError: ErrorMode;
  /** Archive destination only. Empty picks a fresh id every run. */
  archiveChatId: string;
  archiveIdMode: "fresh" | "deterministic";
  outputPath: string;
  dryRun: boolean;
}

export function defaultImportOptions(): ImportOptions {
  return {
    destination: "new_chat",
    delivery: "chunked",
    senderMapping: "all_ai",
    authorLabels: "always",
    timestampLabels: "date_time",
    selfLabel: "You",
    includeHeader: true,
    includeFooter: false,
    includeSystem: true,
    includeBots: true,
    includeAttachments: true,
    includeExtras: true,
    includeReplies: true,
    includeEditedMarker: true,
    includeDeleted: true,
    authorInclude: [],
    authorExclude: [],
    keyword: "",
    fromMs: 0,
    toMs: 0,
    offset: 0,
    limit: 0,
    reverse: false,
    chunkMaxMessages: 200,
    chunkMaxChars: 24000,
    titleOverride: "",
    titleTemplate: "",
    group: "",
    pinned: false,
    locked: false,
    setAsCurrent: false,
    notify: false,
    onDuplicate: "new_copy",
    onTitleCollision: "suffix",
    onError: "keep_partial",
    archiveChatId: "",
    archiveIdMode: "fresh",
    outputPath: "",
    dryRun: false,
  };
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "true" || lower === "1" || lower === "yes") return true;
    if (lower === "false" || lower === "0" || lower === "no") return false;
  }
  return fallback;
}

function asInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === "string") return value.split(",").map((v) => v.trim()).filter(Boolean);
  return [];
}

function asEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/** Accepts unix ms, unix seconds, or an ISO date string. 0 means unbounded. */
export function parseTimeBound(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value < 100000000000 ? Math.floor(value * 1000) : Math.floor(value);
  }
  if (typeof value === "string" && value.trim() !== "") {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) return parseTimeBound(numeric);
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

/**
 * Reads snake_case tool parameters over the configured defaults. Every field
 * of ImportOptions is reachable from a tool parameter of the same name in
 * snake_case; nothing is a hidden default.
 */
export function importOptionsFromParams(
  params: Record<string, unknown>,
  base: ImportOptions,
): ImportOptions {
  const p = params ?? {};
  return {
    destination: asEnum(p.destination, ["new_chat", "archive_file", "both"] as const, base.destination),
    delivery: asEnum(p.delivery, ["chunked", "per_message"] as const, base.delivery),
    senderMapping: asEnum(p.sender_mapping, ["self_user_others_ai", "all_ai", "all_user"] as const, base.senderMapping),
    authorLabels: asEnum(p.author_labels, ["always", "others", "never"] as const, base.authorLabels),
    timestampLabels: asEnum(p.timestamp_labels, ["none", "date_time", "date", "time", "iso"] as const, base.timestampLabels),
    selfLabel: asString(p.self_label, base.selfLabel) || "You",
    includeHeader: asBool(p.include_header, base.includeHeader),
    includeFooter: asBool(p.include_footer, base.includeFooter),
    includeSystem: asBool(p.include_system, base.includeSystem),
    includeBots: asBool(p.include_bots, base.includeBots),
    includeAttachments: asBool(p.include_attachments, base.includeAttachments),
    includeExtras: asBool(p.include_extras, base.includeExtras),
    includeReplies: asBool(p.include_replies, base.includeReplies),
    includeEditedMarker: asBool(p.include_edited_marker, base.includeEditedMarker),
    includeDeleted: asBool(p.include_deleted, base.includeDeleted),
    authorInclude: p.author_include === undefined ? base.authorInclude : asStringList(p.author_include),
    authorExclude: p.author_exclude === undefined ? base.authorExclude : asStringList(p.author_exclude),
    keyword: asString(p.keyword, base.keyword),
    fromMs: p.from === undefined ? base.fromMs : parseTimeBound(p.from),
    toMs: p.to === undefined ? base.toMs : parseTimeBound(p.to),
    offset: asInt(p.offset, base.offset, 0, 10000000),
    limit: asInt(p.limit, base.limit, 0, 10000000),
    reverse: asBool(p.reverse, base.reverse),
    chunkMaxMessages: asInt(p.chunk_max_messages, base.chunkMaxMessages, 1, 100000),
    // Prepared delivery caps one message at 65536 bytes; stay well under it.
    chunkMaxChars: asInt(p.chunk_max_chars, base.chunkMaxChars, 500, 60000),
    titleOverride: asString(p.title, base.titleOverride),
    titleTemplate: asString(p.title_template, base.titleTemplate),
    group: p.group === undefined ? base.group : asString(p.group),
    pinned: asBool(p.pinned, base.pinned),
    locked: asBool(p.locked, base.locked),
    setAsCurrent: asBool(p.set_as_current, base.setAsCurrent),
    notify: asBool(p.notify, base.notify),
    onDuplicate: asEnum(p.on_duplicate, ["new_copy", "skip", "error"] as const, base.onDuplicate),
    onTitleCollision: asEnum(p.on_title_collision, ["suffix", "keep", "error"] as const, base.onTitleCollision),
    onError: asEnum(p.on_error, ["keep_partial", "delete_new_chat"] as const, base.onError),
    archiveChatId: asString(p.archive_chat_id, base.archiveChatId),
    archiveIdMode: asEnum(p.archive_id_mode, ["fresh", "deterministic"] as const, base.archiveIdMode),
    outputPath: asString(p.output_path, base.outputPath),
    dryRun: asBool(p.dry_run, base.dryRun),
  };
}

export interface FilterReport {
  total: number;
  kept: number;
  droppedSystem: number;
  droppedBots: number;
  droppedAuthor: number;
  droppedKeyword: number;
  droppedDate: number;
  droppedDeleted: number;
  droppedEmpty: number;
  droppedOffsetLimit: number;
}

export function filterMessages(
  conversation: ImportConversation,
  options: ImportOptions,
): { messages: ImportMessage[]; report: FilterReport } {
  const report: FilterReport = {
    total: conversation.messages.length,
    kept: 0,
    droppedSystem: 0,
    droppedBots: 0,
    droppedAuthor: 0,
    droppedKeyword: 0,
    droppedDate: 0,
    droppedDeleted: 0,
    droppedEmpty: 0,
    droppedOffsetLimit: 0,
  };
  const include = options.authorInclude.map((v) => v.toLowerCase());
  const exclude = options.authorExclude.map((v) => v.toLowerCase());
  const keyword = options.keyword.trim().toLowerCase();
  const sorted = [...conversation.messages].sort((a, b) => a.timestamp - b.timestamp);
  let kept: ImportMessage[] = [];
  for (const message of sorted) {
    if (message.isSystem && !options.includeSystem) { report.droppedSystem++; continue; }
    if (message.isBot && !options.includeBots) { report.droppedBots++; continue; }
    if (message.deleted && !options.includeDeleted) { report.droppedDeleted++; continue; }
    const authorKeys = [message.authorId.toLowerCase(), message.authorName.toLowerCase()];
    if (include.length > 0 && !authorKeys.some((k) => include.includes(k))) { report.droppedAuthor++; continue; }
    if (exclude.length > 0 && authorKeys.some((k) => exclude.includes(k))) { report.droppedAuthor++; continue; }
    if (options.fromMs > 0 && message.timestamp < options.fromMs) { report.droppedDate++; continue; }
    if (options.toMs > 0 && message.timestamp > options.toMs) { report.droppedDate++; continue; }
    if (keyword !== "" && !message.text.toLowerCase().includes(keyword)) { report.droppedKeyword++; continue; }
    if (message.text.trim() === "" && message.attachments.length === 0 && message.extras.length === 0) {
      report.droppedEmpty++;
      continue;
    }
    kept.push(message);
  }
  const beforeWindow = kept.length;
  if (options.offset > 0) kept = kept.slice(options.offset);
  if (options.limit > 0) kept = kept.slice(0, options.limit);
  report.droppedOffsetLimit = beforeWindow - kept.length;
  if (options.reverse) kept = [...kept].reverse();
  report.kept = kept.length;
  return { messages: kept, report };
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

export function formatTimestampLabel(ms: number, mode: TimestampLabelMode): string {
  if (mode === "none" || !(ms > 0)) return "";
  const date = new Date(ms);
  if (mode === "iso") return date.toISOString();
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (mode === "date") return day;
  if (mode === "time") return time;
  return `${day} ${time}`;
}

/** Local datetime string the Operit chat archive format expects. */
export function archiveDateTime(ms: number): string {
  const date = new Date(ms > 0 ? ms : Date.now());
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

export function renderMessage(message: ImportMessage, options: ImportOptions): string {
  const lines: string[] = [];
  if (options.includeReplies && (message.replyToText !== "" || message.replyToAuthor !== "")) {
    const who = message.replyToAuthor !== "" ? `${message.replyToAuthor}: ` : "";
    const snippet = message.replyToText.replace(/\s+/g, " ").slice(0, 200);
    lines.push(`> reply to ${who}${snippet}`.trimEnd());
  }
  let body = message.deleted && message.text.trim() === "" ? "[deleted message]" : message.text;
  if (options.includeEditedMarker && message.edited && body.trim() !== "") body = `${body} (edited)`;
  if (options.includeAttachments) {
    for (const attachment of message.attachments) {
      const label = attachment.name !== "" ? attachment.name : "attachment";
      lines.push(attachment.url !== "" ? `[${label}](${attachment.url})` : `[attachment: ${label}]`);
    }
  }
  if (options.includeExtras) lines.push(...message.extras);
  const text = [body, ...lines].filter((part) => part.trim() !== "").join("\n");
  const showAuthor = options.authorLabels === "always" ||
    (options.authorLabels === "others" && !message.self);
  const author = message.self ? options.selfLabel : (message.authorName || "Unknown");
  const stamp = formatTimestampLabel(message.timestamp, options.timestampLabels);
  const prefix = [stamp !== "" ? `[${stamp}]` : "", showAuthor ? `${author}:` : ""]
    .filter(Boolean)
    .join(" ");
  return prefix !== "" ? `${prefix} ${text}` : text;
}

export function importHeader(conversation: ImportConversation, kept: number, options: ImportOptions): string {
  const sourceName = conversation.source === "discord" ? "Discord" : "WhatsApp";
  const lines = [
    `Imported from ${sourceName}: ${conversation.title}`,
    conversation.subtitle !== "" ? conversation.subtitle : "",
    `${kept} message(s) imported as a new chat. Original author and time labels are kept in the text; nothing existing was overwritten.`,
  ].filter(Boolean);
  void options;
  return lines.join("\n");
}

export function importFooter(conversation: ImportConversation, kept: number): string {
  const sourceName = conversation.source === "discord" ? "Discord" : "WhatsApp";
  return `End of imported ${sourceName} conversation "${conversation.title}" (${kept} message(s)).`;
}

export interface DeliveryChunk {
  text: string;
  /** Timestamp the prepared message is committed at: last message in chunk. */
  timestamp: number;
  messageCount: number;
}

/** UTF-8 byte length without relying on TextEncoder being present. */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) { bytes += 4; i++; }
    else bytes += 3;
  }
  return bytes;
}

/**
 * Groups rendered messages into prepared-delivery chunks. A single message
 * longer than the cap is split with a continuation marker so no chunk ever
 * exceeds the host limit. Chunk timestamps are strictly increasing, which
 * keeps order and makes each delivery idempotent by chat id plus timestamp.
 */
export function buildChunks(
  conversation: ImportConversation,
  messages: ImportMessage[],
  options: ImportOptions,
): DeliveryChunk[] {
  const rendered: Array<{ text: string; timestamp: number }> = [];
  if (options.includeHeader) {
    rendered.push({
      text: importHeader(conversation, messages.length, options),
      timestamp: messages.length > 0 ? messages[0].timestamp : Date.now(),
    });
  }
  for (const message of messages) {
    rendered.push({ text: renderMessage(message, options), timestamp: message.timestamp });
  }
  if (options.includeFooter) {
    rendered.push({
      text: importFooter(conversation, messages.length),
      timestamp: messages.length > 0 ? messages[messages.length - 1].timestamp : Date.now(),
    });
  }
  const maxChars = options.delivery === "per_message" ? options.chunkMaxChars : options.chunkMaxChars;
  const maxMessages = options.delivery === "per_message" ? 1 : options.chunkMaxMessages;
  const pieces: Array<{ text: string; timestamp: number }> = [];
  for (const item of rendered) {
    if (item.text.length <= maxChars) {
      pieces.push(item);
      continue;
    }
    let rest = item.text;
    let part = 1;
    while (rest.length > maxChars) {
      const marker = `\n[continued in next message, part ${part}]`;
      const room = Math.max(100, maxChars - marker.length);
      let cut = rest.lastIndexOf("\n", room);
      if (cut < room * 0.5) cut = rest.lastIndexOf(" ", room);
      if (cut < room * 0.5) cut = room;
      pieces.push({ text: rest.slice(0, cut) + marker, timestamp: item.timestamp });
      rest = rest.slice(cut).replace(/^\s+/, "");
      part++;
    }
    if (rest !== "") pieces.push({ text: `[continued, part ${part}] ${rest}`, timestamp: item.timestamp });
  }
  const chunks: DeliveryChunk[] = [];
  let current: string[] = [];
  let currentChars = 0;
  let currentTimestamp = 0;
  const flush = () => {
    if (current.length === 0) return;
    chunks.push({ text: current.join("\n\n"), timestamp: currentTimestamp, messageCount: current.length });
    current = [];
    currentChars = 0;
  };
  for (const piece of pieces) {
    const added = piece.text.length + (current.length > 0 ? 2 : 0);
    if (current.length > 0 && (current.length >= maxMessages || currentChars + added > maxChars)) flush();
    current.push(piece.text);
    currentChars += piece.text.length + (current.length > 1 ? 2 : 0);
    currentTimestamp = Math.max(currentTimestamp, piece.timestamp);
  }
  flush();
  // Strictly increasing, already due timestamps.
  const now = Date.now();
  let previous = 0;
  for (const chunk of chunks) {
    let ts = chunk.timestamp > 0 ? chunk.timestamp : now;
    if (ts > now) ts = now;
    if (ts <= previous) ts = previous + 1;
    if (ts > now) ts = now;
    chunk.timestamp = ts;
    previous = ts;
  }
  return chunks;
}

/** Small stable hash for duplicate detection. Not a security primitive. */
export function fingerprint(conversation: ImportConversation, messages: ImportMessage[]): string {
  const seed = [
    conversation.source,
    conversation.sourceId,
    conversation.title,
    String(messages.length),
    messages.length > 0 ? messages[0].id || String(messages[0].timestamp) : "",
    messages.length > 0 ? messages[messages.length - 1].id || String(messages[messages.length - 1].timestamp) : "",
  ].join("|");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < seed.length; i++) {
    const code = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 + code, 0x85ebca6b) >>> 0;
  }
  return `${conversation.source}-${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

let uuidCounter = 0;

/** Fresh chat id. Random every call, so an import can never land on an old chat. */
export function freshChatId(): string {
  uuidCounter++;
  const bytes: number[] = [];
  const cryptoObject: any = (globalThis as any).crypto;
  if (cryptoObject && typeof cryptoObject.getRandomValues === "function") {
    const array = new Uint8Array(16);
    cryptoObject.getRandomValues(array);
    for (const value of array) bytes.push(value);
  } else {
    let seed = Date.now() ^ Math.imul(uuidCounter, 0x9e3779b9);
    for (let i = 0; i < 16; i++) {
      seed = Math.imul(seed ^ (seed >>> 15), 0x85ebca6b) >>> 0;
      bytes.push((seed >>> 24) & 0xff);
    }
    for (let i = 0; i < 16; i++) bytes[i] = (bytes[i] + Math.floor(Math.random() * 256)) & 0xff;
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function resolveTitle(
  conversation: ImportConversation,
  messages: ImportMessage[],
  options: ImportOptions,
): string {
  if (options.titleOverride.trim() !== "") return options.titleOverride.trim().slice(0, 200);
  const sourceName = conversation.source === "discord" ? "Discord" : "WhatsApp";
  if (options.titleTemplate.trim() !== "") {
    const first = messages.length > 0 ? formatTimestampLabel(messages[0].timestamp, "date") : "";
    const last = messages.length > 0 ? formatTimestampLabel(messages[messages.length - 1].timestamp, "date") : "";
    return options.titleTemplate
      .replace(/\{source\}/g, sourceName)
      .replace(/\{title\}/g, conversation.title)
      .replace(/\{count\}/g, String(messages.length))
      .replace(/\{first_date\}/g, first)
      .replace(/\{last_date\}/g, last)
      .trim()
      .slice(0, 200);
  }
  return `${sourceName}: ${conversation.title}`.slice(0, 200);
}

export function slugify(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return (slug === "" ? "chat" : slug).slice(0, 60);
}

export const PLUGIN_EXTENSION_KEY = "com.operit.discord_whatsapp_import";

/**
 * Builds an Operit chat archive (formatVersion 5) holding exactly one new
 * chat. The chat id is fresh unless the caller explicitly asks for a
 * deterministic or explicit id, so importing the file creates a new chat
 * instead of updating an existing one.
 */
export function buildChatArchive(
  conversation: ImportConversation,
  messages: ImportMessage[],
  options: ImportOptions,
  title: string,
  chatId: string,
): Record<string, unknown> {
  const now = Date.now();
  const firstMs = messages.length > 0 ? messages[0].timestamp : now;
  const lastMs = messages.length > 0 ? messages[messages.length - 1].timestamp : now;
  const archivedMessages: Array<Record<string, unknown>> = [];
  let previous = 0;
  const pushMessage = (sender: string, text: string, timestamp: number, extra: Record<string, unknown>) => {
    let ts = timestamp > 0 ? timestamp : now;
    if (ts <= previous) ts = previous + 1;
    previous = ts;
    archivedMessages.push({
      baseMessage: {
        sender,
        parts: [{ partId: "part-0", sequence: 0, kind: "markdown", content: text, toolCallId: null, toolName: null, attributes: {} }],
        timestamp: ts,
        roleName: typeof extra.authorName === "string" ? extra.authorName : "",
        pluginExtensions: { [PLUGIN_EXTENSION_KEY]: extra },
        selectedVariantIndex: 0,
        variantCount: 1,
        provider: "",
        modelName: "",
        inputTokens: 0,
        outputTokens: 0,
        cachedInputTokens: 0,
        sentAt: ts,
        outputDurationMs: 0,
        waitDurationMs: 0,
        completedAt: ts,
        displayMode: "NORMAL",
        isFavorite: false,
        references: [],
        contentStream: null,
      },
      variants: [],
    });
  };
  if (options.includeHeader) {
    pushMessage("ai", importHeader(conversation, messages.length, options), firstMs, {
      source: conversation.source, sourceId: conversation.sourceId, header: true,
    });
  }
  for (const message of messages) {
    const sender = options.senderMapping === "all_user"
      ? "user"
      : options.senderMapping === "self_user_others_ai" && message.self
        ? "user"
        : "ai";
    pushMessage(sender, renderMessage(message, options), message.timestamp, {
      source: conversation.source,
      sourceId: conversation.sourceId,
      sourceMessageId: message.id,
      authorId: message.authorId,
      authorName: message.authorName,
      self: message.self,
      originalTimestamp: message.timestamp,
    });
  }
  if (options.includeFooter) {
    pushMessage("ai", importFooter(conversation, messages.length), lastMs, {
      source: conversation.source, sourceId: conversation.sourceId, footer: true,
    });
  }
  return {
    archiveType: "operit_chat_archive",
    formatVersion: 5,
    exportedAt: now,
    workspaces: [],
    chats: [{
      id: chatId,
      title,
      group: options.group !== "" ? options.group : null,
      pluginExtensions: {
        [PLUGIN_EXTENSION_KEY]: {
          source: conversation.source,
          sourceId: conversation.sourceId,
          sourceTitle: conversation.title,
          fingerprint: fingerprint(conversation, messages),
          messageCount: messages.length,
          importedAt: now,
        },
      },
      messages: archivedMessages,
      createdAt: archiveDateTime(firstMs),
      updatedAt: archiveDateTime(lastMs),
      inputTokens: 0,
      outputTokens: 0,
      currentWindowSize: 0,
      displayOrder: now,
      workspaceId: null,
      parentChatId: null,
      locked: options.locked,
      pinned: options.pinned,
    }],
  };
}
