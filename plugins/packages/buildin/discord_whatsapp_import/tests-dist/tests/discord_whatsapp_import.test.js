"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const config_1 = require("../src/config");
const discord_1 = require("../src/discord");
const importer_1 = require("../src/importer");
const model_1 = require("../src/model");
const parse_1 = require("../src/parse");
const discord_whatsapp_import_tools_1 = require("../src/packages/discord_whatsapp_import_tools");
const whatsapp_db_1 = require("../src/whatsapp_db");
class FakeFiles {
    constructor() {
        this.store = new Map();
    }
    async exists(path) { return { exists: this.store.has(path) }; }
    async read(path) {
        if (!this.store.has(path))
            throw new Error(`missing ${path}`);
        return { content: this.store.get(path) };
    }
    async mkdir() { return {}; }
    async write(path, content) { this.store.set(path, content); return {}; }
    async deleteFile(path) { this.store.delete(path); return {}; }
}
class FakeHost {
    constructor() {
        this.chats = new Map();
        this.counter = 0;
        this.failAfter = -1;
        this.delivered = 0;
        this.deleted = [];
        this.extensions = new Map();
        this.groups = new Map();
    }
    async createNew() {
        const chatId = `new-chat-${++this.counter}`;
        this.chats.set(chatId, { id: chatId, title: "", messages: [] });
        return { chatId };
    }
    async updateTitle(chatId, title) {
        const chat = this.chats.get(chatId);
        if (chat)
            chat.title = title;
        return {};
    }
    async updateGroup(chatIds, group) {
        for (const id of chatIds)
            this.groups.set(id, group ?? "");
        return {};
    }
    async updatePinned() { return {}; }
    async updateLocked() { return {}; }
    async switchTo() { return {}; }
    async deleteChat(chatId) {
        this.deleted.push(chatId);
        this.chats.delete(chatId);
        return {};
    }
    async listChats() {
        return { chats: [...this.chats.values()].map((c) => ({ id: c.id, title: c.title })) };
    }
    async deliverPrepared(request) {
        if (this.failAfter >= 0 && this.delivered >= this.failAfter)
            throw new Error("host exploded");
        this.delivered++;
        const chat = this.chats.get(request.chatId);
        if (!chat)
            throw new Error("no such chat");
        const duplicate = chat.messages.some((m) => m.timestamp === request.timestamp);
        if (!duplicate)
            chat.messages.push({ text: request.text, timestamp: request.timestamp });
        return { duplicate };
    }
    async sendRecordOnly(chatId, text) {
        const chat = this.chats.get(chatId);
        if (chat)
            chat.messages.push({ text, timestamp: Date.now() });
        return {};
    }
    async writeExtension(chatId, value) {
        this.extensions.set(chatId, value);
        return {};
    }
}
function fakeRuntime() {
    const files = new FakeFiles();
    const host = new FakeHost();
    const runtime = {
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
(0, node_test_1.test)("DiscordChatExporter JSON parses with self, attachments, reactions, replies", () => {
    const conversation = (0, parse_1.parseDiscordExport)(DISCORD_EXPORTER, "export.json", { userId: "9", authorName: "" });
    strict_1.default.equal(conversation.title, "Guild #general");
    strict_1.default.equal(conversation.messages.length, 2);
    strict_1.default.equal(conversation.messages[0].self, true);
    strict_1.default.equal(conversation.messages[1].attachments[0].name, "pic.png");
    strict_1.default.ok(conversation.messages[1].extras.some((e) => e.includes("wave")));
    strict_1.default.equal(conversation.messages[1].replyToText, "hello");
});
(0, node_test_1.test)("Discord CSV and API array parse", () => {
    const csv = 'AuthorID,Author,Date,Content,Attachments,Reactions\n9,Me,2026-01-01 10:00:00,"hello, world",,\n';
    const fromCsv = (0, parse_1.parseDiscordExport)(csv, "chat.csv", { userId: "9", authorName: "" });
    strict_1.default.equal(fromCsv.messages[0].text, "hello, world");
    strict_1.default.equal(fromCsv.messages[0].self, true);
    const api = JSON.stringify([{
            id: "5", timestamp: "2026-01-01T10:00:00.000Z", content: "yo", type: 0,
            author: { id: "8", username: "friend", bot: false }, attachments: [], embeds: [],
        }, {
            id: "6", timestamp: "2026-01-01T10:02:00.000Z", content: "", type: 7,
            author: { id: "8", username: "friend" }, attachments: [], embeds: [],
        }]);
    const fromApi = (0, parse_1.parseDiscordExport)(api, "api.json", { userId: "", authorName: "" });
    strict_1.default.equal(fromApi.messages[1].isSystem, true);
});
(0, node_test_1.test)("WhatsApp text export parses Android, iOS, multiline, media, deleted", () => {
    const android = [
        "31/12/2026, 23:59 - Friend: hello",
        "second line",
        "31/12/2026, 23:59 - Me: hi",
        "31/12/2026, 23:59 - Friend: <Media omitted>",
        "31/12/2026, 23:59 - Friend: This message was deleted",
        "31/12/2026, 23:59 - Messages and calls are end-to-end encrypted",
    ].join("\n");
    const parsed = (0, parse_1.parseWhatsAppExport)(android, "WhatsApp Chat with Friend.txt", {
        selfName: "Me", dateOrder: "auto", timestampOffsetMinutes: 0, title: "",
    });
    strict_1.default.equal(parsed.title, "Friend");
    strict_1.default.equal(parsed.messages.length, 5);
    strict_1.default.ok(parsed.messages[0].text.includes("second line"));
    strict_1.default.equal(parsed.messages[0].timestamp, new Date(2026, 11, 31, 23, 59).getTime());
    strict_1.default.equal(parsed.messages[1].self, true);
    strict_1.default.equal(parsed.messages[2].text, "");
    strict_1.default.ok(parsed.messages[2].extras[0].includes("Media omitted"));
    strict_1.default.equal(parsed.messages[3].deleted, true);
    strict_1.default.equal(parsed.messages[4].isSystem, true);
    const ios = "[12/31/26, 11:59:01 PM] Friend: hello\n[12/31/26, 11:59:30 PM] Me: hi";
    const parsedIos = (0, parse_1.parseWhatsAppExport)(ios, "chat.txt", {
        selfName: "Me", dateOrder: "auto", timestampOffsetMinutes: 0, title: "",
    });
    strict_1.default.equal(parsedIos.messages.length, 2);
    strict_1.default.equal(parsedIos.messages[0].timestamp, new Date(2026, 11, 31, 23, 59, 1).getTime());
    const ambiguous = "05/06/2026, 10:00 - Friend: hello";
    const dmy = (0, parse_1.parseWhatsAppExport)(ambiguous, "chat.txt", {
        selfName: "", dateOrder: "dmy", timestampOffsetMinutes: 0, title: "",
    });
    strict_1.default.equal(dmy.messages[0].timestamp, new Date(2026, 5, 5, 10, 0).getTime());
    const auto = (0, parse_1.parseWhatsAppExport)(ambiguous, "chat.txt", {
        selfName: "", dateOrder: "auto", timestampOffsetMinutes: 0, title: "",
    });
    strict_1.default.ok(auto.notes.some((n) => n.includes("ambiguous")));
});
(0, node_test_1.test)("filters report every drop reason", () => {
    const conversation = (0, parse_1.parseDiscordExport)(DISCORD_EXPORTER, "export.json", { userId: "9", authorName: "" });
    const options = { ...(0, model_1.defaultImportOptions)(), authorExclude: ["Friend"] };
    const { messages, report } = (0, model_1.filterMessages)(conversation, options);
    strict_1.default.equal(messages.length, 1);
    strict_1.default.equal(report.droppedAuthor, 1);
    const keyword = (0, model_1.filterMessages)(conversation, { ...(0, model_1.defaultImportOptions)(), keyword: "hello" });
    strict_1.default.equal(keyword.messages.length, 1);
    strict_1.default.equal(keyword.report.droppedKeyword, 1);
});
(0, node_test_1.test)("chunks are ordered, bounded, and split long messages", () => {
    const conversation = {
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
    const options = { ...(0, model_1.defaultImportOptions)(), chunkMaxChars: 1000, chunkMaxMessages: 200 };
    const chunks = (0, model_1.buildChunks)(conversation, conversation.messages, options);
    strict_1.default.ok(chunks.length > 5);
    strict_1.default.ok(chunks.every((c) => c.text.length <= 1000));
    for (let i = 1; i < chunks.length; i++)
        strict_1.default.ok(chunks[i].timestamp > chunks[i - 1].timestamp);
    strict_1.default.ok(chunks.some((c) => c.text.includes("continued")));
});
(0, node_test_1.test)("archive has fresh ids, v5 shape, and sender mapping", () => {
    const conversation = (0, parse_1.parseDiscordExport)(DISCORD_EXPORTER, "export.json", { userId: "9", authorName: "" });
    const options = { ...(0, model_1.defaultImportOptions)(), senderMapping: "self_user_others_ai" };
    const first = (0, model_1.buildChatArchive)(conversation, conversation.messages, options, "Title", (0, model_1.freshChatId)());
    const second = (0, model_1.buildChatArchive)(conversation, conversation.messages, options, "Title", (0, model_1.freshChatId)());
    const firstChat = first.chats[0];
    const secondChat = second.chats[0];
    strict_1.default.notEqual(firstChat.id, secondChat.id);
    strict_1.default.equal(first.archiveType, "operit_chat_archive");
    strict_1.default.equal(first.formatVersion, 5);
    const senders = firstChat.messages.map((m) => m.baseMessage.sender);
    strict_1.default.deepEqual(senders, ["ai", "user", "ai"]);
    const stamps = firstChat.messages.map((m) => m.baseMessage.timestamp);
    for (let i = 1; i < stamps.length; i++)
        strict_1.default.ok(stamps[i] > stamps[i - 1]);
    strict_1.default.equal(firstChat.pluginExtensions["com.operit.discord_whatsapp_import"].source, "discord");
});
(0, node_test_1.test)("import always creates a new chat and never touches existing ones", async () => {
    const { runtime, files, host } = fakeRuntime();
    host.chats.set("old-chat", {
        id: "old-chat",
        title: "Discord: Guild #general",
        messages: [{ text: "precious", timestamp: 1 }],
    });
    files.store.set("/exports/discord.json", DISCORD_EXPORTER);
    const first = await discord_whatsapp_import_tools_1.toolHandlers.discord_import(runtime, {
        path: "/exports/discord.json",
        self_user_id: "9",
    });
    strict_1.default.equal(first.success, true);
    strict_1.default.notEqual(first.import.chatId, "old-chat");
    strict_1.default.equal(host.chats.get("old-chat")?.messages.length, 1);
    strict_1.default.equal(host.chats.get("old-chat")?.messages[0].text, "precious");
    // Title collision got a suffix instead of reusing the old chat.
    strict_1.default.ok(first.import.title.endsWith("(2)"));
    const second = await discord_whatsapp_import_tools_1.toolHandlers.discord_import(runtime, {
        path: "/exports/discord.json",
        self_user_id: "9",
    });
    strict_1.default.notEqual(second.import.chatId, first.import.chatId);
    strict_1.default.ok(second.import.notes.some((n) => n.includes("imported before")));
    const skipped = await discord_whatsapp_import_tools_1.toolHandlers.discord_import(runtime, {
        path: "/exports/discord.json",
        self_user_id: "9",
        on_duplicate: "skip",
    });
    strict_1.default.equal(skipped.import.status, "skipped_duplicate");
    await strict_1.default.rejects(() => discord_whatsapp_import_tools_1.toolHandlers.discord_import(runtime, {
        path: "/exports/discord.json", self_user_id: "9", on_duplicate: "error",
    }), /already imported/);
});
(0, node_test_1.test)("archive destination writes a fresh-id file and registers it", async () => {
    const { runtime, files } = fakeRuntime();
    files.store.set("/exports/discord.json", DISCORD_EXPORTER);
    const result = await discord_whatsapp_import_tools_1.toolHandlers.discord_import(runtime, {
        path: "/exports/discord.json",
        destination: "archive_file",
        output_path: "/out/import.operit-chat.json",
    });
    strict_1.default.equal(result.success, true);
    const archive = JSON.parse(files.store.get("/out/import.operit-chat.json"));
    strict_1.default.equal(archive.chats[0].id, result.import.archiveChatId);
    strict_1.default.ok(files.store.has("/config/chat_import_registry.json"));
});
(0, node_test_1.test)("partial failure keeps the new chat or deletes it, per on_error", async () => {
    const conversation = (0, parse_1.parseDiscordExport)(DISCORD_EXPORTER, "export.json", { userId: "9", authorName: "" });
    const options = { ...(0, model_1.defaultImportOptions)(), chunkMaxMessages: 1, includeHeader: false };
    const kept = fakeRuntime();
    kept.host.failAfter = 1;
    await strict_1.default.rejects(() => (0, importer_1.runImport)(kept.runtime.deps, kept.host, conversation, options), /stopped partway/);
    strict_1.default.equal(kept.host.deleted.length, 0);
    strict_1.default.equal(kept.host.chats.size, 1);
    const deleted = fakeRuntime();
    deleted.host.failAfter = 1;
    await strict_1.default.rejects(() => (0, importer_1.runImport)(deleted.runtime.deps, deleted.host, conversation, { ...options, onError: "delete_new_chat" }), /was deleted/);
    strict_1.default.equal(deleted.host.chats.size, 0);
});
(0, node_test_1.test)("Discord live fetch paginates, retries rate limits, and hides the token", async () => {
    const requests = [];
    let messageCalls = 0;
    const page = (ids) => ids.map((id) => ({
        id: String(id),
        timestamp: new Date(1700000000000 + id * 1000).toISOString(),
        content: `message ${id}`,
        type: 0,
        author: { id: "8", username: "friend" },
        attachments: [],
        embeds: [],
    }));
    const client = new discord_1.DiscordClient({
        async http(request) {
            requests.push(request);
            if (request.url.endsWith("/channels/222")) {
                return { status: 200, body: JSON.stringify({ id: "222", name: "general", guild_id: "111" }) };
            }
            if (request.url.endsWith("/guilds/111")) {
                return { status: 200, body: JSON.stringify({ id: "111", name: "Guild" }) };
            }
            messageCalls++;
            if (messageCalls === 1)
                return { status: 429, body: JSON.stringify({ retry_after: 0.01 }) };
            if (request.url.includes("before=101"))
                return { status: 200, body: JSON.stringify(page([100])) };
            return { status: 200, body: JSON.stringify(page([103, 102, 101])) };
        },
        async sleep() { return; },
    }, "https://discord.com/api/v10", "secret-token-value", "bot", 5);
    const conversation = await client.fetchConversation({
        channelId: "222", maxMessages: 0, beforeId: "", afterId: "", aroundId: "",
        pinnedOnly: false, maxRetries: 5, pageSize: 3,
    }, { userId: "9", authorName: "" });
    strict_1.default.equal(conversation.title, "#general");
    strict_1.default.deepEqual(conversation.messages.map((m) => m.id), ["100", "101", "102", "103"]);
    strict_1.default.ok(requests.every((r) => r.headers.Authorization === "Bot secret-token-value"));
    const failing = new discord_1.DiscordClient({
        async http() { return { status: 401, body: JSON.stringify({ message: "401: Unauthorized" }) }; },
        async sleep() { return; },
    }, "https://discord.com/api/v10", "secret-token-value", "bot", 0);
    await strict_1.default.rejects(() => failing.currentUser(), (error) => !error.message.includes("secret-token-value") && error.message.includes("401"));
});
(0, node_test_1.test)("config redaction never exposes the token", async () => {
    const { runtime } = fakeRuntime();
    const configured = await discord_whatsapp_import_tools_1.toolHandlers.chat_import_configure(runtime, {
        discord_token: "secret-token-value",
        discord_auth_scheme: "user",
    });
    strict_1.default.equal(configured.config.discordTokenConfigured, true);
    strict_1.default.ok(!JSON.stringify(configured).includes("secret-token-value"));
    const status = await discord_whatsapp_import_tools_1.toolHandlers.chat_import_status(runtime, {});
    strict_1.default.ok(!JSON.stringify(status).includes("secret-token-value"));
    strict_1.default.equal(status.discordTokenSource, "config");
    const normalized = (0, config_1.normalizeChatImportConfig)({ discordToken: "x", defaults: { chunkMaxChars: 1000 } });
    strict_1.default.equal(normalized.defaults.chunkMaxChars, 1000);
    strict_1.default.ok(!JSON.stringify((0, config_1.redactedConfig)(normalized)).includes('"x"'));
    strict_1.default.equal((0, config_1.defaultChatImportConfig)().discordAuthScheme, "bot");
});
(0, node_test_1.test)("options from params cover every import option", () => {
    const options = (0, model_1.importOptionsFromParams)({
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
    }, (0, model_1.defaultImportOptions)());
    strict_1.default.equal(options.destination, "both");
    strict_1.default.equal(options.authorInclude.length, 2);
    strict_1.default.equal(options.toMs, 1800000000000);
    strict_1.default.equal(options.chunkMaxMessages, 7);
    strict_1.default.equal(options.dryRun, true);
    const print = (0, model_1.fingerprint)((0, parse_1.parseDiscordExport)(DISCORD_EXPORTER, "e.json", { userId: "", authorName: "" }), (0, parse_1.parseDiscordExport)(DISCORD_EXPORTER, "e.json", { userId: "", authorName: "" }).messages);
    strict_1.default.ok(print.startsWith("discord-"));
});
function buildSyntheticWhatsAppDbs(dir) {
    const script = (0, node_path_1.join)(dir, "build_dbs.py");
    (0, node_fs_1.writeFileSync)(script, `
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
    const msgstore = (0, node_path_1.join)(dir, "msgstore.db");
    const wa = (0, node_path_1.join)(dir, "wa.db");
    (0, node_child_process_1.execFileSync)("python3", [script, msgstore, wa]);
    return { msgstore, wa };
}
(0, node_test_1.test)("WhatsApp extractor resolves a LID addressed DM by phone and by name", () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), "wa-import-test-"));
    const { msgstore, wa } = buildSyntheticWhatsAppDbs(dir);
    const extractor = (0, node_path_1.join)(dir, "wa_import_extract.py");
    (0, node_fs_1.writeFileSync)(extractor, whatsapp_db_1.WHATSAPP_EXTRACTOR_PYTHON);
    const run = (cfg) => {
        const configPath = (0, node_path_1.join)(dir, "cfg.json");
        const outputPath = (0, node_path_1.join)(dir, "out.json");
        (0, node_fs_1.writeFileSync)(configPath, JSON.stringify({
            mode: "extract",
            msgstore_path: msgstore,
            wa_db_path: wa,
            output_path: outputPath,
            temp_dir: dir,
            ...cfg,
        }));
        (0, node_child_process_1.execFileSync)("python3", [extractor, configPath]);
        return JSON.parse((0, node_fs_1.readFileSync)(outputPath, "utf8"));
    };
    // The naive phone JID chain finds zero chats here: the DM chat row points
    // at the LID jid row. jid_map is the only bridge.
    const byPhone = run({ query: "8202250968" });
    strict_1.default.equal(byPhone.error, undefined);
    strict_1.default.equal(byPhone.title, "Alaa");
    strict_1.default.equal(byPhone.messages.length, 3);
    strict_1.default.equal(byPhone.messages[0].author, "Alaa");
    strict_1.default.equal(byPhone.messages[1].self, true);
    strict_1.default.ok(byPhone.messages[2].extras.some((e) => e.includes("IMG-1.jpg")));
    const byName = run({ query: "alaa" });
    strict_1.default.equal(byName.messages.length, 3);
    const byLidJid = run({ jid: "731234567890123@lid" });
    strict_1.default.equal(byLidJid.messages.length, 3);
    const group = run({ chat_row_id: 11 });
    strict_1.default.equal(group.title, "Group Name");
    strict_1.default.equal(group.messages[0].author, "Group Friend");
    strict_1.default.equal(group.messages[1].deleted, true);
    const list = run({ mode: "list", limit: 10 });
    strict_1.default.equal(list.chats.length, 2);
    strict_1.default.ok(list.chats.some((c) => c.resolvedName === "Alaa" && c.jid.endsWith("@lid")));
    const missing = run({ query: "nobody" });
    strict_1.default.equal(missing.error, "no_chat_found");
});
(0, node_test_1.test)("WhatsApp database import through tools creates a new chat", async () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), "wa-import-tools-"));
    const { msgstore, wa } = buildSyntheticWhatsAppDbs(dir);
    const { runtime, files, host } = fakeRuntime();
    // Bridge the fake file store to the real temp dir for the extractor.
    const realFiles = {
        async exists(path) {
            try {
                (0, node_fs_1.readFileSync)(path);
                return { exists: true };
            }
            catch {
                return { exists: files.store.has(path) };
            }
        },
        async read(path) {
            if (files.store.has(path))
                return { content: files.store.get(path) };
            return { content: (0, node_fs_1.readFileSync)(path, "utf8") };
        },
        async mkdir() { return {}; },
        async write(path, content) {
            if (path.startsWith(dir))
                (0, node_fs_1.writeFileSync)(path, content);
            else
                files.store.set(path, content);
            return {};
        },
        async deleteFile(path) {
            files.store.delete(path);
            return {};
        },
    };
    runtime.deps = { configDir: "/config", files: realFiles };
    runtime.terminal = {
        async run(command) {
            try {
                const output = (0, node_child_process_1.execFileSync)("sh", ["-c", command], { encoding: "utf8" });
                return { output, exitCode: 0 };
            }
            catch (error) {
                return { output: String(error.stdout ?? "") + String(error.stderr ?? ""), exitCode: 1 };
            }
        },
    };
    const listed = await discord_whatsapp_import_tools_1.toolHandlers.whatsapp_list_chats(runtime, {
        msgstore_path: msgstore, wa_db_path: wa, work_dir: dir,
    });
    strict_1.default.equal(listed.success, true);
    strict_1.default.equal(listed.chats.length, 2);
    const imported = await discord_whatsapp_import_tools_1.toolHandlers.whatsapp_import(runtime, {
        query: "8202250968",
        msgstore_path: msgstore,
        wa_db_path: wa,
        work_dir: dir,
    });
    strict_1.default.equal(imported.success, true);
    strict_1.default.equal(imported.import.keptMessages, 3);
    const chat = host.chats.get(imported.import.chatId);
    strict_1.default.ok(chat);
    strict_1.default.ok(chat.title.includes("Alaa"));
    strict_1.default.ok(chat.messages[0].text.includes("hello from lid dm"));
});
