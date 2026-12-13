import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const require = createRequire(import.meta.url);

const chats = [
    { id: "c1", title: "Alpha / Beta: test?", messageCount: 3, createdAt: "2026-01-01", updatedAt: "2026-01-02" },
    { id: "c2", title: "Alpha / Beta: test?", messageCount: 1, createdAt: "2026-01-03", updatedAt: "2026-01-04" },
    { id: "c3", title: "Empty", messageCount: 0, createdAt: "2026-01-05", updatedAt: "2026-01-06" },
];
const messages = {
    c1: [
        { sender: "user", content: "Hi <there> & \"you\"", timestamp: 1767225600000, roleName: "Me", variantIndex: 0 },
        { sender: "ai", content: "<think>secret plan</think>Answer <attachment id=\"1\">blob</attachment> done", timestamp: 1767225660000, roleName: "Bot", variantIndex: 0 },
    ],
    c2: [{ sender: "user", content: "Second", timestamp: 1767225600000, roleName: "Me" }],
    c3: [],
};
const written = new Map();

globalThis.Tools = {
    Chat: {
        listChats: async () => ({ chats, totalCount: chats.length, currentChatId: "c1" }),
        getMessages: async (id, opts) => ({
            chatId: id,
            order: opts.order,
            limit: opts.limit,
            messages: (messages[id] || []).slice(0, opts.limit),
        }),
        findChat: async ({ query, match }) => {
            const found = chats.find((c) => match === "exact" ? c.title === query : c.title.includes(query));
            return { chat: found || null };
        },
    },
    Files: {
        mkdir: async () => ({ success: true }),
        write: async (path, content) => { written.set(path, content); return { success: true }; },
    },
};

const engine = require("../packages/export_engine.js");

test("manifest upgrades device v1.0.0 in place, no Characters dependency", () => {
    const manifest = JSON.parse(read("manifest.json"));
    assert.equal(manifest.toolpkg_id, "com.operit.chat_export");
    assert.equal(manifest.version, "1.1.0");
    assert.equal(manifest.main, "main.js");
    assert.equal(manifest.enabled_by_default, true);
    assert.equal(manifest.subpackages.length, 1);
    assert.equal(manifest.subpackages[0].id, "export_core");
    assert.equal(manifest.subpackages[0].entry, "packages/export_core.js");
    assert.equal(manifest.subpackages[0].enabled_by_default, true);
    assert.equal(manifest.requires, undefined);
    assert.equal(manifest.optional_requires, undefined);
    assert.equal(JSON.stringify(manifest).includes("character_cards"), false);
});

test("package is English only with no em dashes", () => {
    const files = [
        "manifest.json",
        "main.js",
        "packages/export_engine.js",
        "packages/export_core.js",
        "ui/export_screen/index.ui.js",
    ];
    for (const file of files) {
        const text = read(file);
        assert.equal(/[\u4e00-\u9fff]/.test(text), false, file + " has CJK text");
        assert.equal(text.includes("\u2014"), false, file + " has an em dash");
    }
    const extended = readFileSync(new URL("../../external/extended_chat.ts", root), "utf8");
    assert.equal(/[\u4e00-\u9fff]/.test(extended), false, "extended_chat.ts has CJK text");
});

test("every v1.0.0 tool and parameter survives in export_core metadata", () => {
    const core = read("packages/export_core.js");
    for (const name of [
        "export_chat", "export_all_chats",
        "chat_id", "chat_title", "chat_query", "format", "output_dir",
        "message_limit", "strip_reasoning", "min_messages",
    ]) {
        assert.ok(core.includes("\"name\": \"" + name + "\""), name);
    }
    assert.ok(core.includes("exports.export_chat"));
    assert.ok(core.includes("exports.export_all_chats"));
});

test("formatters keep options, strip reasoning, escape HTML", () => {
    const md = engine.formatMarkdown("T", "c1", messages.c1, chats[0], true);
    assert.ok(md.includes("# T"));
    assert.ok(md.includes("secret plan") === false);
    assert.ok(md.includes("[Attachment]"));
    const mdKept = engine.formatMarkdown("T", "c1", messages.c1, chats[0], false);
    assert.ok(mdKept.includes("secret plan"));

    const html = engine.formatHtml("<b>T</b>", "c1", messages.c1, chats[0], true);
    assert.ok(html.includes("&lt;b&gt;T&lt;/b&gt;"));
    assert.ok(html.includes("Hi &lt;there&gt; &amp; &quot;you&quot;"));
    assert.ok(html.includes("background:#000"));
    assert.equal(html.includes("secret plan"), false);

    const txt = engine.formatText("T", "c1", messages.c1, chats[0], true);
    assert.ok(txt.includes("[User] Me"));
    assert.equal(txt.includes("secret plan"), false);

    const json = JSON.parse(engine.formatJson("T", "c1", messages.c1, chats[0], true));
    assert.equal(json.exportInfo.reasoningStripped, true);
    assert.equal(json.chat.createdAt, "2026-01-01");
    assert.equal(json.chat.messages[1].variantIndex, 0);
    assert.equal(json.chat.messages[1].content.includes("secret plan"), false);
});

test("exportOneChat by id, title and query, same default directory", async () => {
    written.clear();
    const byId = await engine.exportOneChat({ chat_id: "c1", format: "MD", strip_reasoning: true });
    assert.equal(byId.format, "md");
    assert.ok(byId.file_path.startsWith("/sdcard/Download/Operit/chat_exports/Alpha___Beta__test__"));
    assert.ok(byId.file_path.endsWith(".md"));
    assert.equal(byId.message_count, 2);

    const byTitle = await engine.exportOneChat({ chat_title: "Empty", format: "txt", output_dir: "/tmp/out/" });
    assert.equal(byTitle.chat_id, "c3");
    assert.ok(byTitle.file_path.startsWith("/tmp/out/Empty_"));

    const byQuery = await engine.exportOneChat({ chat_query: "Alpha", format: "bogus" });
    assert.equal(byQuery.chat_id, "c1");
    assert.equal(byQuery.format, "md");

    await assert.rejects(() => engine.exportOneChat({}), /chat_id, chat_title, or chat_query required/);
    await assert.rejects(() => engine.exportOneChat({ chat_query: "nope" }), /Chat not found/);
});

test("batch export honors min_messages and never overwrites same titles", async () => {
    written.clear();
    const all = await engine.exportManyChats({ format: "json", min_messages: 1, message_limit: 500 });
    assert.equal(all.total_chats, 3);
    assert.equal(all.exported, 2);
    assert.equal(all.skipped, 1);
    assert.equal(all.failed, 0);
    const paths = all.exported_chats.map((r) => r.file_path);
    assert.equal(new Set(paths).size, 2, "same title chats must not collide");
    assert.equal(written.size, 2);

    const selected = await engine.exportManyChats({ chat_ids: ["c2", "missing"], format: "html" });
    assert.equal(selected.total_chats, 2);
    assert.equal(selected.exported, 2);
});

test("export_core tools complete with the v1.0.0 result shape", async () => {
    const core = require("../packages/export_core.js");
    const results = [];
    globalThis.complete = (r) => results.push(r);
    await core.export_chat({ chat_id: "c1", format: "txt", strip_reasoning: true });
    assert.equal(results[0].success, true);
    assert.equal(results[0].data.chat_id, "c1");
    assert.equal(results[0].data.reasoning_stripped, true);
    await core.export_all_chats({ format: "md", min_messages: 2 });
    assert.equal(results[1].success, true);
    assert.equal(results[1].data.exported, 1);
    assert.equal(results[1].data.skipped, 2);
    await core.export_chat({});
    assert.equal(results[2].success, false);
});

test("main keeps v1.0.0 IPC names, route, history cap and defaults", async () => {
    const handlers = {};
    const routes = [];
    const nav = [];
    globalThis.ToolPkg = {
        ipc: { on: (name, fn) => { handlers[name] = fn; } },
        registerUiRoute: (def) => routes.push(def),
        registerNavigationEntry: (def) => nav.push(def),
    };
    delete require.cache[require.resolve("../main.js")];
    const main = require("../main.js");
    assert.equal(main.registerToolPkg(), true);
    assert.equal(routes[0].id, "chat_export_screen");
    assert.equal(routes[0].route, "toolpkg:com.operit.chat_export:ui:chat_export_screen");
    assert.equal(typeof routes[0].screen, "function");
    assert.deepEqual(nav.map((n) => n.id), ["chat_export_toolbox", "chat_export_sidebar"]);
    assert.equal(nav[0].order, 50);

    for (const name of ["export.get_chats", "export.get_messages", "export.do_export", "export.batch_export", "export.get_history"]) {
        assert.equal(typeof handlers[name], "function", name);
    }
    const list = await handlers["export.get_chats"]({ sort_by: "messageCount" });
    assert.equal(list.success, true);
    assert.equal(list.total, 3);

    const single = await handlers["export.do_export"]({ chat_id: "c1", format: "json", strip_reasoning: true });
    assert.equal(single.success, true);
    const batch = await handlers["export.batch_export"]({ chat_ids: ["c1", "c2"], format: "md" });
    assert.equal(batch.success, true);
    assert.equal(batch.succeeded, 2);
    const history = await handlers["export.get_history"]();
    assert.equal(history.history.length, 3, "batch exports reach history");
    assert.equal(history.history[0].chat_id, "c2", "newest first");
});

test("screen renders every v1.0.0 control themed, no hardcoded navy", () => {
    const ui = read("ui/export_screen/index.ui.js");
    for (const label of [
        "Browse", "History", "Settings", "Search chats...", "Sort: ",
        "All (", "None", "selected", "Format:", "Strip AI reasoning",
        "Export ", "Preview", "Select and Export This Chat",
        "No exports yet", "Export Settings", "Max messages per export:",
        "Output directory:", "/sdcard/Download/Operit/chat_exports/",
        "ctx.theme.colorScheme",
    ]) {
        assert.ok(ui.includes(label), label);
    }
    for (const stateKey of [
        "chats", "selectedIds", "format", "searchQuery", "loading",
        "exporting", "statusMsg", "history", "currentTab", "previewChat",
        "previewMsgs", "previewLoading", "sortBy", "messageLimit", "stripReasoning",
    ]) {
        assert.ok(ui.includes("\"" + stateKey + "\""), stateKey);
    }
    assert.equal(ui.includes("#1a1a2e"), false);
    assert.equal(ui.includes("#e94560"), false);

    const screen = require("../ui/export_screen/index.ui.js").default;
    const node = (type) => (props, children) => ({ type, props: props || {}, children: children || [] });
    const ctx = {
        theme: { colorScheme: { themeBackground: "#000000", surface: "#000000", primary: "#ff0000" } },
        useState: (key, init) => [init, () => {}],
        useEffect: () => {},
        UI: new Proxy({}, { get: (_t, prop) => node(String(prop)) }),
    };
    const tree = screen(ctx);
    const texts = [];
    (function walk(n) {
        if (!n || typeof n !== "object") return;
        if (n.props && n.props.text) texts.push(n.props.text);
        (n.children || []).forEach(walk);
    })(tree);
    assert.ok(texts.includes("Chat Export"));
    assert.ok(texts.includes("Browse"));
    assert.ok(texts.some((t) => t.startsWith("Export 0 Chat(s) as MD")));
});

test("no stray files in the package", () => {
    const entries = readdirSync(new URL(".", root)).sort();
    assert.deepEqual(entries, ["main.js", "manifest.json", "packages", "tests", "ui"]);
});
