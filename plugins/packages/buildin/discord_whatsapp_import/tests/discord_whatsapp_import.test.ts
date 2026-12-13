import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { defaultChatImportConfig, normalizeChatImportConfig, redactedConfig } from "../src/config";
import { DiscordClient } from "../src/discord";
import { runImport, type ChatHost } from "../src/importer";
import type { ImportRuntime } from "../src/main";
import {
  buildChatArchive,
  buildChunks,
  defaultImportOptions,
  filterMessages,
  fingerprint,
  freshChatId,
  importOptionsFromParams,
  type ImportConversation,
} from "../src/model";
import { parseDiscordExport, parseWhatsAppExport } from "../src/parse";
import { toolHandlers } from "../src/packages/discord_whatsapp_import_tools";
import { WHATSAPP_EXTRACTOR_PYTHON } from "../src/whatsapp_db";

class FakeFiles {
  store = new Map<string, string>();
  async exists(path: string) { return { exists: this.store.has(path) }; }
  async read(path: string) {
    if (!this.store.has(path)) throw new Error(`missing ${path}`);
    return { content: this.store.get(path) as string };
  }
  async mkdir() { return {}; }
  async write(path: string, content: string) { this.store.set(path, content); return {}; }
  async deleteFile(path: string) { this.store.delete(path); return {}; }
}

class FakeHost implements ChatHost {
  chats = new Map<string, { id: string; title: string; messages: Array<{ text: string; timestamp: number }> }>();
  counter = 0;
  failAfter = -1;
  delivered = 0;
  deleted: string[] = [];
  extensions = new Map<string, unknown>();
  groups = new Map<string, string>();
  async createNew() {
    const chatId = `new-chat-${++this.counter}`;
    this.chats.set(chatId, { id: chatId, title: "", messages: [] });
    return { chatId };
  }
  async updateTitle(chatId: string, title: string) {
    const chat = this.chats.get(chatId);
    if (chat) chat.title = title;
    return {};
  }
  async updateGroup(chatIds: string[], group: string | null) {
    for (const id of chatIds) this.groups.set(id, group ?? "");
    return {};
  }
  async updatePinned() { return {}; }
  async updateLocked() { return {}; }
  async switchTo() { return {}; }
  async deleteChat(chatId: string) {
    this.deleted.push(chatId);
    this.chats.delete(chatId);
    return {};
  }
  async listChats() {
    return { chats: [...this.chats.values()].map((c) => ({ id: c.id, title: c.title })) };
  }
  async deliverPrepared(request: { chatId: string; text: string; timestamp: number }) {
    if (this.failAfter >= 0 && this.delivered >= this.failAfter) throw new Error("host exploded");
    this.delivered++;
    const chat = this.chats.get(request.chatId);
    if (!chat) throw new Error("no such chat");
    const duplicate = chat.messages.some((m) => m.timestamp === request.timestamp);
    if (!duplicate) chat.messages.push({ text: request.text, timestamp: request.timestamp });
    return { duplicate };
  }
  async sendRecordOnly(chatId: string, text: string) {
    const chat = this.chats.get(chatId);
    if (chat) chat.messages.push({ text, timestamp: Date.now() });
    return {};
  }
  async writeExtension(chatId: string, value: Record<string, unknown>) {
    this.extensions.set(chatId, value);
    return {};
  }
}

function fakeRuntime(): { runtime: ImportRuntime; files: FakeFiles; host: FakeHost } {
  const files = new FakeFiles();
  const host = new FakeHost();
  const runtime: ImportRuntime = {
    deps: { configDir: "/config", files },
    host,
    discord: {
      async http() { return { status: 500, body: "{}" }; },
      async sleep() { return; },
    },
    terminal: {
      async run() { return { output: "", exitCode: 1 }; },
    },
    getEnv: () => undefined,
  };
  return { runtime, files, host };
}

const DISCORD_EXPORTER = JSON.stringify({
  guild: { id: "111", name: "Guild" },
  channel: { id: "222", name: "general", topic: "chat" },
  exportedAt: "2026-01-02T00:00:00.000Z",
  messages: [
    {
      id: "1", timestamp: "2026-01-01T10:00:00.000Z", content: "hello",
      author: { id: "9", name: "Me", isBot: false },
      attachments: [], embeds: [], reactions: [],
    },
    {
      id: "2", timestamp: "2026-01-01T10:01:00.000Z", content: "hi back",
      author: { id: "8", name: "Friend", isBot: false },
      attachments: [{ fileName: "pic.png", url: "https://cdn.example/pic.png", fileSizeBytes: 10 }],
      embeds: [], reactions: [{ emoji: { name: "wave" }, count: 2 }],
      reference: { messageId: "1" },
    },
  ],
});

test("DiscordChatExporter JSON parses with self, attachments, reactions, replies", () => {
  const conversation = parseDiscordExport(DISCORD_EXPORTER, "export.json", { userId: "9", authorName: "" });
  assert.equal(conversation.title, "Guild #general");
  assert.equal(conversation.messages.length, 2);
  assert.equal(conversation.messages[0].self, true);
  assert.equal(conversation.messages[1].attachments[0].name, "pic.png");
  assert.ok(conversation.messages[1].extras.some((e) => e.includes("wave")));
  assert.equal(conversation.messages[1].replyToText, "hello");
});

test("Discord CSV and API array parse", () => {
  const csv = 'AuthorID,Author,Date,Content,Attachments,Reactions\n9,Me,2026-01-01 10:00:00,"hello, world",,\n';
  const fromCsv = parseDiscordExport(csv, "chat.csv", { userId: "9", authorName: "" });
  assert.equal(fromCsv.messages[0].text, "hello, world");
  assert.equal(fromCsv.messages[0].self, true);
  const api = JSON.stringify([{
    id: "5", timestamp: "2026-01-01T10:00:00.000Z", content: "yo", type: 0,
    author: { id: "8", username: "friend", bot: false }, attachments: [], embeds: [],
  }, {
    id: "6", timestamp: "2026-01-01T10:02:00.000Z", content: "", type: 7,
    author: { id: "8", username: "friend" }, attachments: [], embeds: [],
  }]);
  const fromApi = parseDiscordExport(api, "api.json", { userId: "", authorName: "" });
  assert.equal(fromApi.messages[1].isSystem, true);
});

test("WhatsApp text export parses Android, iOS, multiline, media, deleted", () => {
  const android = [
    "31/12/2026, 23:59 - Friend: hello",
    "second line",
    "31/12/2026, 23:59 - Me: hi",
    "31/12/2026, 23:59 - Friend: <Media omitted>",
    "31/12/2026, 23:59 - Friend: This message was deleted",
    "31/12/2026, 23:59 - Messages and calls are end-to-end encrypted",
  ].join("\n");
  const parsed = parseWhatsAppExport(android, "WhatsApp Chat with Friend.txt", {
    selfName: "Me", dateOrder: "auto", timestampOffsetMinutes: 0, title: "",
  });
  assert.equal(parsed.title, "Friend");
  assert.equal(parsed.messages.length, 5);
  assert.ok(parsed.messages[0].text.includes("second line"));
  assert.equal(parsed.messages[0].timestamp, new Date(2026, 11, 31, 23, 59).getTime());
  assert.equal(parsed.messages[1].self, true);
  assert.equal(parsed.messages[2].text, "");
  assert.ok(parsed.messages[2].extras[0].includes("Media omitted"));
  assert.equal(parsed.messages[3].deleted, true);
  assert.equal(parsed.messages[4].isSystem, true);

  const ios = "[12/31/26, 11:59:01 PM] Friend: hello\n[12/31/26, 11:59:30 PM] Me: hi";
  const parsedIos = parseWhatsAppExport(ios, "chat.txt", {
    selfName: "Me", dateOrder: "auto", timestampOffsetMinutes: 0, title: "",
  });
  assert.equal(parsedIos.messages.length, 2);
  assert.equal(parsedIos.messages[0].timestamp, new Date(2026, 11, 31, 23, 59, 1).getTime());

  const ambiguous = "05/06/2026, 10:00 - Friend: hello";
  const dmy = parseWhatsAppExport(ambiguous, "chat.txt", {
    selfName: "", dateOrder: "dmy", timestampOffsetMinutes: 0, title: "",
  });
  assert.equal(dmy.messages[0].timestamp, new Date(2026, 5, 5, 10, 0).getTime());
  const auto = parseWhatsAppExport(ambiguous, "chat.txt", {
    selfName: "", dateOrder: "auto", timestampOffsetMinutes: 0, title: "",
  });
  assert.ok(auto.notes.some((n) => n.includes("ambiguous")));
});

test("filters report every drop reason", () => {
  const conversation = parseDiscordExport(DISCORD_EXPORTER, "export.json", { userId: "9", authorName: "" });
  const options = { ...defaultImportOptions(), authorExclude: ["Friend"] };
  const { messages, report } = filterMessages(conversation, options);
  assert.equal(messages.length, 1);
  assert.equal(report.droppedAuthor, 1);
  const keyword = filterMessages(conversation, { ...defaultImportOptions(), keyword: "hello" });
  assert.equal(keyword.messages.length, 1);
  assert.equal(keyword.report.droppedKeyword, 1);
});

test("chunks are ordered, bounded, and split long messages", () => {
  const conversation: ImportConversation = {
    source: "whatsapp",
    sourceId: "x",
    title: "Long",
    subtitle: "",
    notes: [],
    messages: [{
      id: "1", timestamp: 1000, authorId: "8", authorName: "Friend", self: false,
      isBot: false, isSystem: false, text: "word ".repeat(2000),
      attachments: [], extras: [], replyToId: "", replyToAuthor: "", replyToText: "",
      edited: false, pinned: false, deleted: false,
    }, {
      id: "2", timestamp: 1000, authorId: "9", authorName: "Me", self: true,
      isBot: false, isSystem: false, text: "same millisecond",
      attachments: [], extras: [], replyToId: "", replyToAuthor: "", replyToText: "",
      edited: false, pinned: false, deleted: false,
    }],
  };
  const options = { ...defaultImportOptions(), chunkMaxChars: 1000, chunkMaxMessages: 200 };
  const chunks = buildChunks(conversation, conversation.messages, options);
  assert.ok(chunks.length > 5);
  assert.ok(chunks.every((c) => c.text.length <= 1000));
  for (let i = 1; i < chunks.length; i++) assert.ok(chunks[i].timestamp > chunks[i - 1].timestamp);
  assert.ok(chunks.some((c) => c.text.includes("continued")));
});

test("archive has fresh ids, v5 shape, and sender mapping", () => {
  const conversation = parseDiscordExport(DISCORD_EXPORTER, "export.json", { userId: "9", authorName: "" });
  const options = { ...defaultImportOptions(), senderMapping: "self_user_others_ai" as const };
  const first = buildChatArchive(conversation, conversation.messages, options, "Title", freshChatId());
  const second = buildChatArchive(conversation, conversation.messages, options, "Title", freshChatId());
  const firstChat = (first.chats as any[])[0];
  const secondChat = (second.chats as any[])[0];
  assert.notEqual(firstChat.id, secondChat.id);
  assert.equal(first.archiveType, "operit_chat_archive");
  assert.equal(first.formatVersion, 5);
  const senders = firstChat.messages.map((m: any) => m.baseMessage.sender);
  assert.deepEqual(senders, ["ai", "user", "ai"]);
  const stamps = firstChat.messages.map((m: any) => m.baseMessage.timestamp);
  for (let i = 1; i < stamps.length; i++) assert.ok(stamps[i] > stamps[i - 1]);
  assert.equal(firstChat.pluginExtensions["com.operit.discord_whatsapp_import"].source, "discord");
});

test("import always creates a new chat and never touches existing ones", async () => {
  const { runtime, files, host } = fakeRuntime();
  host.chats.set("old-chat", {
    id: "old-chat",
    title: "Discord: Guild #general",
    messages: [{ text: "precious", timestamp: 1 }],
  });
  files.store.set("/exports/discord.json", DISCORD_EXPORTER);
  const first: any = await toolHandlers.discord_import(runtime, {
    path: "/exports/discord.json",
    self_user_id: "9",
  });
  assert.equal(first.success, true);
  assert.notEqual(first.import.chatId, "old-chat");
  assert.equal(host.chats.get("old-chat")?.messages.length, 1);
  assert.equal(host.chats.get("old-chat")?.messages[0].text, "precious");
  // Title collision got a suffix instead of reusing the old chat.
  assert.ok(first.import.title.endsWith("(2)"));
  const second: any = await toolHandlers.discord_import(runtime, {
    path: "/exports/discord.json",
    self_user_id: "9",
  });
  assert.notEqual(second.import.chatId, first.import.chatId);
  assert.ok(second.import.notes.some((n: string) => n.includes("imported before")));
  const skipped: any = await toolHandlers.discord_import(runtime, {
    path: "/exports/discord.json",
    self_user_id: "9",
    on_duplicate: "skip",
  });
  assert.equal(skipped.import.status, "skipped_duplicate");
  await assert.rejects(
    () => toolHandlers.discord_import(runtime, {
      path: "/exports/discord.json", self_user_id: "9", on_duplicate: "error",
    }),
    /already imported/,
  );
});

test("archive destination writes a fresh-id file and registers it", async () => {
  const { runtime, files } = fakeRuntime();
  files.store.set("/exports/discord.json", DISCORD_EXPORTER);
  const result: any = await toolHandlers.discord_import(runtime, {
    path: "/exports/discord.json",
    destination: "archive_file",
    output_path: "/out/import.operit-chat.json",
  });
  assert.equal(result.success, true);
  const archive = JSON.parse(files.store.get("/out/import.operit-chat.json") as string);
  assert.equal(archive.chats[0].id, result.import.archiveChatId);
  assert.ok(files.store.has("/config/chat_import_registry.json"));
});

test("partial failure keeps the new chat or deletes it, per on_error", async () => {
  const conversation = parseDiscordExport(DISCORD_EXPORTER, "export.json", { userId: "9", authorName: "" });
  const options = { ...defaultImportOptions(), chunkMaxMessages: 1, includeHeader: false };
  const kept = fakeRuntime();
  kept.host.failAfter = 1;
  await assert.rejects(
    () => runImport(kept.runtime.deps, kept.host, conversation, options),
    /stopped partway/,
  );
  assert.equal(kept.host.deleted.length, 0);
  assert.equal(kept.host.chats.size, 1);
  const deleted = fakeRuntime();
  deleted.host.failAfter = 1;
  await assert.rejects(
    () => runImport(deleted.runtime.deps, deleted.host, conversation, { ...options, onError: "delete_new_chat" }),
    /was deleted/,
  );
  assert.equal(deleted.host.chats.size, 0);
});

test("Discord live fetch paginates, retries rate limits, and hides the token", async () => {
  const requests: Array<{ url: string; headers: Record<string, string> }> = [];
  let messageCalls = 0;
  const page = (ids: number[]) => ids.map((id) => ({
    id: String(id),
    timestamp: new Date(1700000000000 + id * 1000).toISOString(),
    content: `message ${id}`,
    type: 0,
    author: { id: "8", username: "friend" },
    attachments: [],
    embeds: [],
  }));
  const client = new DiscordClient({
    async http(request) {
      requests.push(request);
      if (request.url.endsWith("/channels/222")) {
        return { status: 200, body: JSON.stringify({ id: "222", name: "general", guild_id: "111" }) };
      }
      if (request.url.endsWith("/guilds/111")) {
        return { status: 200, body: JSON.stringify({ id: "111", name: "Guild" }) };
      }
      messageCalls++;
      if (messageCalls === 1) return { status: 429, body: JSON.stringify({ retry_after: 0.01 }) };
      if (request.url.includes("before=101")) return { status: 200, body: JSON.stringify(page([100])) };
      return { status: 200, body: JSON.stringify(page([103, 102, 101])) };
    },
    async sleep() { return; },
  }, "https://discord.com/api/v10", "secret-token-value", "bot", 5);
  const conversation = await client.fetchConversation({
    channelId: "222", maxMessages: 0, beforeId: "", afterId: "", aroundId: "",
    pinnedOnly: false, maxRetries: 5, pageSize: 3,
  }, { userId: "9", authorName: "" });
  assert.equal(conversation.title, "#general");
  assert.deepEqual(conversation.messages.map((m) => m.id), ["100", "101", "102", "103"]);
  assert.ok(requests.every((r) => r.headers.Authorization === "Bot secret-token-value"));

  const failing = new DiscordClient({
    async http() { return { status: 401, body: JSON.stringify({ message: "401: Unauthorized" }) }; },
    async sleep() { return; },
  }, "https://discord.com/api/v10", "secret-token-value", "bot", 0);
  await assert.rejects(
    () => failing.currentUser(),
    (error: Error) => !error.message.includes("secret-token-value") && error.message.includes("401"),
  );
});

test("config redaction never exposes the token", async () => {
  const { runtime } = fakeRuntime();
  const configured: any = await toolHandlers.chat_import_configure(runtime, {
    discord_token: "secret-token-value",
    discord_auth_scheme: "user",
  });
  assert.equal(configured.config.discordTokenConfigured, true);
  assert.ok(!JSON.stringify(configured).includes("secret-token-value"));
  const status: any = await toolHandlers.chat_import_status(runtime, {});
  assert.ok(!JSON.stringify(status).includes("secret-token-value"));
  assert.equal(status.discordTokenSource, "config");
  const normalized = normalizeChatImportConfig({ discordToken: "x", defaults: { chunkMaxChars: 1000 } });
  assert.equal(normalized.defaults.chunkMaxChars, 1000);
  assert.ok(!JSON.stringify(redactedConfig(normalized)).includes('"x"'));
  assert.equal(defaultChatImportConfig().discordAuthScheme, "bot");
});

test("options from params cover every import option", () => {
  const options = importOptionsFromParams({
    destination: "both",
    delivery: "per_message",
    sender_mapping: "self_user_others_ai",
    author_labels: "others",
    timestamp_labels: "iso",
    self_label: "Me",
    include_header: false,
    include_footer: true,
    include_system: false,
    include_bots: false,
    include_attachments: false,
    include_extras: false,
    include_replies: false,
    include_edited_marker: false,
    include_deleted: false,
    author_include: "a,b",
    author_exclude: ["c"],
    keyword: "hi",
    from: "2026-01-01T00:00:00Z",
    to: 1800000000,
    offset: 2,
    limit: 3,
    reverse: true,
    chunk_max_messages: 7,
    chunk_max_chars: 900,
    title: "T",
    title_template: "{title}",
    group: "Imports",
    pinned: true,
    locked: true,
    set_as_current: true,
    notify: true,
    on_duplicate: "skip",
    on_title_collision: "keep",
    on_error: "delete_new_chat",
    archive_chat_id: "abc",
    archive_id_mode: "deterministic",
    output_path: "/out.json",
    dry_run: true,
  }, defaultImportOptions());
  assert.equal(options.destination, "both");
  assert.equal(options.authorInclude.length, 2);
  assert.equal(options.toMs, 1800000000000);
  assert.equal(options.chunkMaxMessages, 7);
  assert.equal(options.dryRun, true);
  const print = fingerprint(
    parseDiscordExport(DISCORD_EXPORTER, "e.json", { userId: "", authorName: "" }),
    parseDiscordExport(DISCORD_EXPORTER, "e.json", { userId: "", authorName: "" }).messages,
  );
  assert.ok(print.startsWith("discord-"));
});

function buildSyntheticWhatsAppDbs(dir: string): { msgstore: string; wa: string } {
  const script = join(dir, "build_dbs.py");
  writeFileSync(script, `
import sqlite3, sys
msgstore, wa = sys.argv[1], sys.argv[2]
con = sqlite3.connect(msgstore)
con.executescript("""
create table jid (_id integer primary key, user text, server text);
create table jid_map (lid_row_id integer, jid_row_id integer);
create table chat (_id integer primary key, subject text, hidden integer, archived integer, jid_row_id integer);
create table message (_id integer primary key, chat_row_id integer, timestamp integer, from_me integer, message_type integer, text_data text, sender_jid_row_id integer);
create table message_media (message_row_id integer, mime_type text, media_caption text, media_name text);
insert into jid values (1, '18202250968', 's.whatsapp.net');
insert into jid values (2, '731234567890123', 'lid');
insert into jid values (3, '120363000000000000', 'g.us');
insert into jid values (4, '15551234567', 's.whatsapp.net');
insert into jid values (5, '739876543210987', 'lid');
insert into jid_map values (2, 1);
insert into jid_map values (5, 4);
insert into chat values (10, null, 0, 0, 2);
insert into chat values (11, 'Group Name', 0, 0, 3);
insert into message values (100, 10, 1700000000000, 0, 0, 'hello from lid dm', null);
insert into message values (101, 10, 1700000060000, 1, 0, 'reply from me', null);
insert into message values (102, 10, 1700000120000, 0, 1, null, null);
insert into message_media values (102, 'image/jpeg', 'a caption', 'IMG-1.jpg');
insert into message values (103, 11, 1700000180000, 0, 0, 'group hello', 5);
insert into message values (104, 11, 1700000240000, 0, 28, null, 2);
""")
con.commit(); con.close()
wa_con = sqlite3.connect(wa)
wa_con.executescript("""
create table wa_contacts (jid text, display_name text, wa_name text, number text, is_whatsapp_user integer);
insert into wa_contacts values ('18202250968@s.whatsapp.net', 'Alaa', 'alaa wa', '18202250968', 1);
insert into wa_contacts values ('15551234567@s.whatsapp.net', 'Group Friend', '', '15551234567', 1);
""")
wa_con.commit(); wa_con.close()
`);
  const msgstore = join(dir, "msgstore.db");
  const wa = join(dir, "wa.db");
  execFileSync("python3", [script, msgstore, wa]);
  return { msgstore, wa };
}

test("WhatsApp extractor resolves a LID addressed DM by phone and by name", () => {
  const dir = mkdtempSync(join(tmpdir(), "wa-import-test-"));
  const { msgstore, wa } = buildSyntheticWhatsAppDbs(dir);
  const extractor = join(dir, "wa_import_extract.py");
  writeFileSync(extractor, WHATSAPP_EXTRACTOR_PYTHON);
  const run = (cfg: Record<string, unknown>) => {
    const configPath = join(dir, "cfg.json");
    const outputPath = join(dir, "out.json");
    writeFileSync(configPath, JSON.stringify({
      mode: "extract",
      msgstore_path: msgstore,
      wa_db_path: wa,
      output_path: outputPath,
      temp_dir: dir,
      ...cfg,
    }));
    execFileSync("python3", [extractor, configPath]);
    return JSON.parse(readFileSync(outputPath, "utf8"));
  };
  // The naive phone JID chain finds zero chats here: the DM chat row points
  // at the LID jid row. jid_map is the only bridge.
  const byPhone = run({ query: "8202250968" });
  assert.equal(byPhone.error, undefined);
  assert.equal(byPhone.title, "Alaa");
  assert.equal(byPhone.messages.length, 3);
  assert.equal(byPhone.messages[0].author, "Alaa");
  assert.equal(byPhone.messages[1].self, true);
  assert.ok(byPhone.messages[2].extras.some((e: string) => e.includes("IMG-1.jpg")));
  const byName = run({ query: "alaa" });
  assert.equal(byName.messages.length, 3);
  const byLidJid = run({ jid: "731234567890123@lid" });
  assert.equal(byLidJid.messages.length, 3);
  const group = run({ chat_row_id: 11 });
  assert.equal(group.title, "Group Name");
  assert.equal(group.messages[0].author, "Group Friend");
  assert.equal(group.messages[1].deleted, true);
  const list = run({ mode: "list", limit: 10 });
  assert.equal(list.chats.length, 2);
  assert.ok(list.chats.some((c: any) => c.resolvedName === "Alaa" && c.jid.endsWith("@lid")));
  const missing = run({ query: "nobody" });
  assert.equal(missing.error, "no_chat_found");
});

test("WhatsApp database import through tools creates a new chat", async () => {
  const dir = mkdtempSync(join(tmpdir(), "wa-import-tools-"));
  const { msgstore, wa } = buildSyntheticWhatsAppDbs(dir);
  const { runtime, files, host } = fakeRuntime();
  // Bridge the fake file store to the real temp dir for the extractor.
  const realFiles = {
    async exists(path: string) {
      try { readFileSync(path); return { exists: true }; } catch { return { exists: files.store.has(path) }; }
    },
    async read(path: string) {
      if (files.store.has(path)) return { content: files.store.get(path) as string };
      return { content: readFileSync(path, "utf8") };
    },
    async mkdir() { return {}; },
    async write(path: string, content: string) {
      if (path.startsWith(dir)) writeFileSync(path, content);
      else files.store.set(path, content);
      return {};
    },
    async deleteFile(path: string) {
      files.store.delete(path);
      return {};
    },
  };
  runtime.deps = { configDir: "/config", files: realFiles as never };
  runtime.terminal = {
    async run(command: string) {
      try {
        const output = execFileSync("sh", ["-c", command], { encoding: "utf8" });
        return { output, exitCode: 0 };
      } catch (error: any) {
        return { output: String(error.stdout ?? "") + String(error.stderr ?? ""), exitCode: 1 };
      }
    },
  };
  const listed: any = await toolHandlers.whatsapp_list_chats(runtime, {
    msgstore_path: msgstore, wa_db_path: wa, work_dir: dir,
  });
  assert.equal(listed.success, true);
  assert.equal(listed.chats.length, 2);
  const imported: any = await toolHandlers.whatsapp_import(runtime, {
    query: "8202250968",
    msgstore_path: msgstore,
    wa_db_path: wa,
    work_dir: dir,
  });
  assert.equal(imported.success, true);
  assert.equal(imported.import.keptMessages, 3);
  const chat = host.chats.get(imported.import.chatId);
  assert.ok(chat);
  assert.ok(chat.title.includes("Alaa"));
  assert.ok(chat.messages[0].text.includes("hello from lid dm"));
});
