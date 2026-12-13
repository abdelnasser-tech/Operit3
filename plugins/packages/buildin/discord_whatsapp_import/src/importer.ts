/**
 * Import orchestration: preview, then create a brand new chat and/or write
 * an archive file. Existing chats are only ever read (title collision and
 * duplicate checks). Nothing here appends to or overwrites an old chat.
 */

import {
  loadRegistry,
  saveRegistry,
  type FileDeps,
  type RegistryEntry,
} from "./config";
import {
  buildChatArchive,
  buildChunks,
  filterMessages,
  fingerprint,
  freshChatId,
  renderMessage,
  resolveTitle,
  slugify,
  type FilterReport,
  type ImportConversation,
  type ImportMessage,
  type ImportOptions,
} from "./model";

export interface ChatHost {
  createNew(options: { setAsCurrentChat: boolean }): Promise<{ chatId: string }>;
  updateTitle(chatId: string, title: string): Promise<unknown>;
  updateGroup(chatIds: string[], group: string | null): Promise<unknown>;
  updatePinned(chatId: string, pinned: boolean): Promise<unknown>;
  updateLocked(chatId: string, locked: boolean): Promise<unknown>;
  switchTo(chatId: string): Promise<unknown>;
  deleteChat(chatId: string): Promise<unknown>;
  listChats(params: { limit: number; query?: string }): Promise<{ chats: Array<{ id: string; title: string }> }>;
  deliverPrepared(request: {
    chatId: string;
    text: string;
    timestamp: number;
    notify: boolean;
  }): Promise<{ duplicate?: boolean }>;
  sendRecordOnly(chatId: string, text: string): Promise<unknown>;
  writeExtension(chatId: string, value: Record<string, unknown>): Promise<unknown>;
}

export interface ImportPreview {
  source: string;
  sourceId: string;
  title: string;
  resolvedTitle: string;
  subtitle: string;
  totalMessages: number;
  keptMessages: number;
  authors: Array<{ name: string; id: string; count: number; self: boolean }>;
  firstTimestamp: number;
  lastTimestamp: number;
  fingerprint: string;
  alreadyImported: RegistryEntry[];
  filter: FilterReport;
  notes: string[];
  sample: string[];
}

export interface ImportResult {
  status: "complete" | "partial" | "skipped_duplicate" | "dry_run";
  title: string;
  fingerprint: string;
  keptMessages: number;
  chatId: string;
  archivePath: string;
  archiveChatId: string;
  chunksDelivered: number;
  chunksTotal: number;
  duplicateChunks: number;
  notes: string[];
  preview: ImportPreview;
}

export function buildPreview(
  conversation: ImportConversation,
  messages: ImportMessage[],
  report: FilterReport,
  options: ImportOptions,
  registry: RegistryEntry[],
  sampleCount = 5,
): ImportPreview {
  const authors = new Map<string, { name: string; id: string; count: number; self: boolean }>();
  for (const message of messages) {
    const key = `${message.authorId}|${message.authorName}`;
    const entry = authors.get(key) ?? {
      name: message.authorName,
      id: message.authorId,
      count: 0,
      self: message.self,
    };
    entry.count++;
    authors.set(key, entry);
  }
  const print = fingerprint(conversation, messages);
  return {
    source: conversation.source,
    sourceId: conversation.sourceId,
    title: conversation.title,
    resolvedTitle: resolveTitle(conversation, messages, options),
    subtitle: conversation.subtitle,
    totalMessages: conversation.messages.length,
    keptMessages: messages.length,
    authors: [...authors.values()].sort((a, b) => b.count - a.count),
    firstTimestamp: messages.length > 0 ? Math.min(...messages.map((m) => m.timestamp)) : 0,
    lastTimestamp: messages.length > 0 ? Math.max(...messages.map((m) => m.timestamp)) : 0,
    fingerprint: print,
    alreadyImported: registry.filter((entry) => entry.fingerprint === print),
    filter: report,
    notes: conversation.notes,
    sample: messages.slice(0, Math.max(0, sampleCount)).map((m) => renderMessage(m, options).slice(0, 300)),
  };
}

async function uniqueTitle(
  host: ChatHost,
  wanted: string,
  options: ImportOptions,
): Promise<string> {
  if (options.onTitleCollision === "keep") return wanted;
  let existing: string[] = [];
  try {
    const listed = await host.listChats({ limit: 200, query: wanted });
    existing = listed.chats.map((chat) => chat.title);
  } catch {
    return wanted;
  }
  if (!existing.includes(wanted)) return wanted;
  if (options.onTitleCollision === "error") {
    throw new Error(`A chat titled "${wanted}" already exists. Pass a different title or on_title_collision suffix.`);
  }
  for (let n = 2; n < 1000; n++) {
    const candidate = `${wanted} (${n})`;
    if (!existing.includes(candidate)) return candidate;
  }
  return `${wanted} (${Date.now()})`;
}

export async function runImport(
  deps: FileDeps,
  host: ChatHost,
  conversation: ImportConversation,
  options: ImportOptions,
): Promise<ImportResult> {
  const { messages, report } = filterMessages(conversation, options);
  const registry = await loadRegistry(deps);
  const preview = buildPreview(conversation, messages, report, options, registry);
  const notes = [...conversation.notes];
  if (messages.length === 0) {
    throw new Error(
      `No messages to import after filtering (${report.total} in source). ` +
      "Loosen the filters or check the source with a preview first.",
    );
  }
  if (preview.alreadyImported.length > 0) {
    if (options.onDuplicate === "skip") {
      return {
        status: "skipped_duplicate",
        title: preview.resolvedTitle,
        fingerprint: preview.fingerprint,
        keptMessages: messages.length,
        chatId: preview.alreadyImported[0].chatId,
        archivePath: preview.alreadyImported[0].archivePath,
        archiveChatId: preview.alreadyImported[0].archiveChatId,
        chunksDelivered: 0,
        chunksTotal: 0,
        duplicateChunks: 0,
        notes: [...notes, "Already imported once; skipped because on_duplicate is skip."],
        preview,
      };
    }
    if (options.onDuplicate === "error") {
      throw new Error(
        "This exact conversation was already imported. Pass on_duplicate new_copy to import another copy as a new chat.",
      );
    }
    notes.push("This conversation was imported before; importing another copy as a new chat.");
  }
  if (options.dryRun) {
    return {
      status: "dry_run",
      title: preview.resolvedTitle,
      fingerprint: preview.fingerprint,
      keptMessages: messages.length,
      chatId: "",
      archivePath: "",
      archiveChatId: "",
      chunksDelivered: 0,
      chunksTotal: buildChunks(conversation, messages, options).length,
      duplicateChunks: 0,
      notes: [...notes, "Dry run: nothing was created or written."],
      preview,
    };
  }

  const title = await uniqueTitle(host, preview.resolvedTitle, options);
  let chatId = "";
  let archivePath = "";
  let archiveChatId = "";
  let chunksDelivered = 0;
  let chunksTotal = 0;
  let duplicateChunks = 0;
  let status: ImportResult["status"] = "complete";

  if (options.destination === "new_chat" || options.destination === "both") {
    const created = await host.createNew({ setAsCurrentChat: false });
    chatId = created.chatId;
    if (!chatId) throw new Error("Host returned no chat id for the new chat.");
    try {
      await host.updateTitle(chatId, title);
      if (options.group !== "") await host.updateGroup([chatId], options.group);
      if (options.pinned) await host.updatePinned(chatId, true);
      if (options.locked) await host.updateLocked(chatId, true);
      await host.writeExtension(chatId, {
        source: conversation.source,
        sourceId: conversation.sourceId,
        sourceTitle: conversation.title,
        fingerprint: preview.fingerprint,
        messageCount: messages.length,
        importedAt: Date.now(),
      }).catch(() => undefined);
      if (options.delivery === "per_message" && options.senderMapping === "self_user_others_ai") {
        // Self messages go in as real user messages. Their timestamps are
        // the import time, not the original time; the label keeps the
        // original time visible. Chunked delivery preserves order better.
        notes.push("per_message with self_user_others_ai: self messages carry import-time timestamps; original times stay in the labels.");
        const chunks = buildChunks(conversation, messages, { ...options, delivery: "per_message" });
        chunksTotal = chunks.length;
        const headerFooter = options.includeHeader || options.includeFooter;
        void headerFooter;
        for (let i = 0; i < messages.length; i++) {
          const message = messages[i];
          const rendered = renderMessage(message, options);
          if (message.self) {
            await host.sendRecordOnly(chatId, rendered);
          } else {
            const result = await host.deliverPrepared({
              chatId,
              text: rendered.slice(0, 60000),
              timestamp: Math.min(message.timestamp > 0 ? message.timestamp : Date.now(), Date.now()),
              notify: false,
            });
            if (result?.duplicate) duplicateChunks++;
          }
          chunksDelivered++;
        }
        if (options.includeHeader) {
          notes.push("Header is included in chunked delivery; in per_message self_user_others_ai mode it is recorded in the chat extension instead.");
        }
      } else {
        const chunks = buildChunks(conversation, messages, options);
        chunksTotal = chunks.length;
        for (const chunk of chunks) {
          const result = await host.deliverPrepared({
            chatId,
            text: chunk.text,
            timestamp: chunk.timestamp,
            notify: options.notify && chunk === chunks[chunks.length - 1],
          });
          if (result?.duplicate) duplicateChunks++;
          chunksDelivered++;
        }
      }
      if (options.setAsCurrent) await host.switchTo(chatId);
    } catch (error) {
      status = "partial";
      const entry: RegistryEntry = {
        fingerprint: preview.fingerprint,
        source: conversation.source,
        sourceId: conversation.sourceId,
        title,
        destination: options.destination,
        chatId,
        archivePath,
        archiveChatId,
        messageCount: messages.length,
        importedAt: Date.now(),
        status: "partial",
      };
      await saveRegistry(deps, [...registry, entry]).catch(() => undefined);
      if (options.onError === "delete_new_chat") {
        await host.deleteChat(chatId).catch(() => undefined);
        throw new Error(
          `Import failed after creating a new chat; the new chat was deleted (on_error delete_new_chat). ` +
          `Delivered ${chunksDelivered} of ${chunksTotal} chunk(s). Cause: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      throw new Error(
        `Import stopped partway. The new chat ${chatId} ("${title}") holds ${chunksDelivered} of ${chunksTotal} chunk(s); ` +
        `no existing chat was touched. Re-run to import a fresh copy, or delete that chat. ` +
        `Cause: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  if (options.destination === "archive_file" || options.destination === "both") {
    archiveChatId = options.archiveChatId.trim() !== ""
      ? options.archiveChatId.trim()
      : options.archiveIdMode === "deterministic"
        ? `import-${preview.fingerprint}`
        : freshChatId();
    if (options.archiveChatId.trim() !== "" || options.archiveIdMode === "deterministic") {
      notes.push(
        "Archive chat id is not fresh: importing this file again updates that one imported chat instead of making another copy.",
      );
    }
    const archive = buildChatArchive(conversation, messages, options, title, archiveChatId);
    archivePath = options.outputPath.trim() !== ""
      ? options.outputPath.trim()
      : `/sdcard/Download/Operit/chat_import/${slugify(title)}-${Date.now()}.operit-chat.json`;
    const parent = archivePath.slice(0, archivePath.lastIndexOf("/"));
    if (parent !== "") await deps.files.mkdir(parent, true).catch(() => undefined);
    await deps.files.write(archivePath, JSON.stringify(archive, null, 2));
    notes.push(
      "Import the archive file from Settings, Data, Import chat JSON. It creates a new chat; it does not merge into an existing one.",
    );
  }

  const entry: RegistryEntry = {
    fingerprint: preview.fingerprint,
    source: conversation.source,
    sourceId: conversation.sourceId,
    title,
    destination: options.destination,
    chatId,
    archivePath,
    archiveChatId,
    messageCount: messages.length,
    importedAt: Date.now(),
    status,
  };
  await saveRegistry(deps, [...registry, entry]);
  return {
    status,
    title,
    fingerprint: preview.fingerprint,
    keptMessages: messages.length,
    chatId,
    archivePath,
    archiveChatId,
    chunksDelivered,
    chunksTotal,
    duplicateChunks,
    notes,
    preview,
  };
}
