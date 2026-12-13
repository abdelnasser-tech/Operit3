"use strict";
/**
 * Shared Chat Export engine for com.operit.chat_export.
 *
 * One implementation for the main runtime (IPC behind the export
 * screen) and the export_core subpackage tools, replacing the two
 * drifted copies in the device-only v1.0.0. Every v1.0.0 option is
 * preserved: formats md, html, json, txt, strip_reasoning, output
 * directory, message limits, chat lookup by id, exact title or title
 * keyword, batch export with a minimum message count, and the same
 * default output directory. No Characters dependency anywhere: this
 * reads generic chats through Tools.Chat only.
 */

const DEFAULT_OUTPUT_DIR = "/sdcard/Download/Operit/chat_exports/";
const FORMATS = ["md", "html", "json", "txt"];

function normalizeFormat(format) {
    const fmt = String(format || "md").trim().toLowerCase();
    return FORMATS.indexOf(fmt) >= 0 ? fmt : "md";
}

function sanitizeFilename(title) {
    const clean = String(title || "untitled")
        .replace(/[<>:\"/\\|?*\x00-\x1f]/g, "_")
        .replace(/\s+/g, "_")
        .substring(0, 120);
    return clean || "untitled";
}

function formatTimestamp(ts) {
    if (!ts) return "";
    try {
        const d = new Date(typeof ts === "string" ? ts : (ts > 1e12 ? ts : ts * 1000));
        if (isNaN(d.getTime())) return String(ts);
        const p = (n) => String(n).padStart(2, "0");
        return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) +
            " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
    } catch (e) {
        return String(ts);
    }
}

function cleanContent(content, stripReasoning) {
    if (!content) return "";
    let c = String(content).replace(/<attachment[^>]*>[\s\S]*?<\/attachment>/gi, "[Attachment]");
    if (stripReasoning) {
        c = c.replace(/<think>[\s\S]*?<\/think>/gi, "");
    }
    return c.trim();
}

function escapeHtml(text) {
    return String(text == null ? "" : text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function roleLabel(message) {
    return message.sender === "user"
        ? (message.roleName || "User")
        : (message.roleName || "AI");
}

function formatMarkdown(title, chatId, messages, info, stripReasoning) {
    const lines = [];
    lines.push("# " + title);
    lines.push("");
    lines.push("| Property | Value |");
    lines.push("|----------|-------|");
    lines.push("| Chat ID | `" + chatId + "` |");
    lines.push("| Messages | " + messages.length + " |");
    if (info && info.createdAt) lines.push("| Created | " + info.createdAt + " |");
    if (info && info.updatedAt) lines.push("| Updated | " + info.updatedAt + " |");
    lines.push("| Exported | " + formatTimestamp(Date.now()) + " |");
    lines.push("");
    lines.push("---");
    lines.push("");
    messages.forEach((m, i) => {
        const icon = m.sender === "user" ? "\u{1F9D1}" : "\u{1F916}";
        lines.push("### " + (i + 1) + ". " + icon + " **" + roleLabel(m) + "** - *" + formatTimestamp(m.timestamp) + "*");
        lines.push("");
        lines.push(cleanContent(m.content || "", stripReasoning));
        lines.push("");
        lines.push("---");
        lines.push("");
    });
    return lines.join("\n");
}

function formatHtml(title, chatId, messages, info, stripReasoning) {
    let h = "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"UTF-8\">" +
        "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
        "<title>" + escapeHtml(title) + "</title>";
    h += "<style>body{font-family:sans-serif;background:#000;color:#fff;padding:20px;max-width:900px;margin:0 auto}" +
        ".msg{padding:16px;margin:8px 0;border:1px solid #333;border-radius:8px;line-height:1.6}" +
        ".user{border-left:3px solid #f00}.ai{border-left:3px solid #888}" +
        ".role{font-weight:bold;font-size:13px}.user .role{color:#f00}.ai .role{color:#fff}" +
        ".time{color:#999;font-size:11px}.content{white-space:pre-wrap;word-break:break-word}" +
        "h1{color:#f00}.meta{color:#999}</style></head><body>";
    h += "<h1>" + escapeHtml(title) + "</h1>";
    h += "<p class=\"meta\">" + messages.length + " messages | Chat ID: " + escapeHtml(chatId) +
        " | Exported: " + formatTimestamp(Date.now()) + "</p><hr>";
    messages.forEach((m, i) => {
        const cls = m.sender === "user" ? "user" : "ai";
        const icon = m.sender === "user" ? "\u{1F9D1}" : "\u{1F916}";
        h += "<div class=\"msg " + cls + "\"><div class=\"role\">#" + (i + 1) + " " +
            icon + " " + escapeHtml(roleLabel(m)) + "</div>";
        h += "<div class=\"time\">" + escapeHtml(formatTimestamp(m.timestamp)) + "</div>";
        h += "<div class=\"content\">" + escapeHtml(cleanContent(m.content || "", stripReasoning)) + "</div></div>";
    });
    h += "</body></html>";
    return h;
}

function formatText(title, chatId, messages, info, stripReasoning) {
    const lines = [];
    lines.push("=".repeat(50));
    lines.push("  " + title);
    lines.push("=".repeat(50));
    lines.push("Chat ID: " + chatId);
    lines.push("Messages: " + messages.length);
    lines.push("Exported: " + formatTimestamp(Date.now()));
    messages.forEach((m, i) => {
        const role = m.sender === "user" ? "[User]" : "[AI]";
        lines.push("-".repeat(40));
        lines.push("#" + (i + 1) + " " + role + " " + roleLabel(m) + " - " + formatTimestamp(m.timestamp));
        lines.push("-".repeat(40));
        lines.push(cleanContent(m.content || "", stripReasoning));
        lines.push("");
    });
    return lines.join("\n");
}

function formatJson(title, chatId, messages, info, stripReasoning) {
    const msgs = stripReasoning
        ? messages.map((m) => Object.assign({}, m, { content: cleanContent(m.content || "", true) }))
        : messages;
    return JSON.stringify({
        exportInfo: {
            exportedAt: new Date().toISOString(),
            version: "1.1",
            reasoningStripped: !!stripReasoning,
        },
        chat: {
            chatId: chatId,
            title: title,
            messages: msgs,
            createdAt: info ? (info.createdAt || null) : null,
            updatedAt: info ? (info.updatedAt || null) : null,
        },
    }, null, 2);
}

const EXPORTERS = {
    md: { fn: formatMarkdown, ext: ".md" },
    html: { fn: formatHtml, ext: ".html" },
    json: { fn: formatJson, ext: ".json" },
    txt: { fn: formatText, ext: ".txt" },
};

function positiveLimit(value, fallback) {
    const n = Number(value);
    return isNaN(n) || n <= 0 ? fallback : Math.floor(n);
}

function outputPath(outputDir, title, ext, suffix) {
    const dir = String(outputDir || DEFAULT_OUTPUT_DIR).replace(/\/$/, "");
    return dir + "/" + sanitizeFilename(title) + "_" + Date.now() + (suffix || "") + ext;
}

async function listAllChats(limit) {
    const result = await Tools.Chat.listChats({
        limit: limit || 500,
        sort_by: "updatedAt",
        sort_order: "desc",
    });
    return result && result.chats ? result.chats : [];
}

async function findChatInfo(chatId, knownChats) {
    const chats = knownChats || await listAllChats(500);
    for (const chat of chats) {
        if (chat.id === chatId) return chat;
    }
    return null;
}

async function resolveChatId(params) {
    if (params && typeof params.chat_id === "string" && params.chat_id.trim()) {
        return params.chat_id.trim();
    }
    const title = params && params.chat_title ? String(params.chat_title).trim() : "";
    const query = params && params.chat_query ? String(params.chat_query).trim() : "";
    if (!title && !query) throw new Error("chat_id, chat_title, or chat_query required");
    const needle = title || query;
    const findResult = await Tools.Chat.findChat({
        query: needle,
        match: title ? "exact" : "contains",
        index: 0,
    });
    const picked = findResult && findResult.chat ? findResult.chat : null;
    if (!picked || !picked.id) throw new Error("Chat not found: " + needle);
    return picked.id;
}

/**
 * Exports one chat to a file. Options mirror v1.0.0 exactly:
 * chat_id, chat_title, chat_query, format, output_dir,
 * message_limit, strip_reasoning. knownChats and filenameSuffix are
 * internal batch helpers and change no user option.
 */
async function exportOneChat(params, knownChats, filenameSuffix) {
    const opts = params || {};
    const chatId = await resolveChatId(opts);
    const format = normalizeFormat(opts.format);
    const outputDir = opts.output_dir ? String(opts.output_dir).trim() : DEFAULT_OUTPUT_DIR;
    const limit = positiveLimit(opts.message_limit, 1000);
    const stripReasoning = opts.strip_reasoning === true;

    const msgResult = await Tools.Chat.getMessages(chatId, { order: "asc", limit: limit });
    const messages = msgResult && msgResult.messages ? msgResult.messages : [];
    const chatInfo = await findChatInfo(chatId, knownChats);
    const title = chatInfo && chatInfo.title ? chatInfo.title : "Chat Export";

    const exporter = EXPORTERS[format];
    const output = exporter.fn(title, chatId, messages, chatInfo, stripReasoning);

    try { await Tools.Files.mkdir(outputDir, true); } catch (e) { /* write below reports the real error */ }
    const filePath = outputPath(outputDir, title, exporter.ext, filenameSuffix);
    await Tools.Files.write(filePath, output);

    return {
        chat_id: chatId,
        chat_title: title,
        file_path: filePath,
        format: format,
        message_count: messages.length,
        file_size_bytes: output.length,
        reasoning_stripped: stripReasoning,
        timestamp: Date.now(),
    };
}

/**
 * Batch export. With chat_ids it exports exactly those chats (the
 * screen selection); without, every chat at or above min_messages
 * (the export_all_chats tool). Same defaults as v1.0.0.
 */
async function exportManyChats(params) {
    const opts = params || {};
    const format = normalizeFormat(opts.format);
    const outputDir = opts.output_dir ? String(opts.output_dir).trim() : DEFAULT_OUTPUT_DIR;
    const messageLimit = positiveLimit(opts.message_limit, 500);
    const stripReasoning = opts.strip_reasoning === true;
    let minMsgs = opts.min_messages !== undefined ? Number(opts.min_messages) : 1;
    if (isNaN(minMsgs) || minMsgs < 0) minMsgs = 1;

    try { await Tools.Files.mkdir(outputDir, true); } catch (e) { /* write below reports the real error */ }

    const chats = await listAllChats(500);
    const wantedIds = Array.isArray(opts.chat_ids) && opts.chat_ids.length > 0
        ? opts.chat_ids.map(String)
        : null;

    const targets = [];
    let skipped = 0;
    if (wantedIds) {
        for (const id of wantedIds) {
            const info = chats.find((c) => c.id === id) || { id: id, title: null, messageCount: null };
            targets.push(info);
        }
    } else {
        for (const chat of chats) {
            if ((chat.messageCount || 0) < minMsgs) { skipped++; continue; }
            targets.push(chat);
        }
    }

    const exported = [];
    const errors = [];
    for (let i = 0; i < targets.length; i++) {
        const chat = targets[i];
        try {
            const record = await exportOneChat({
                chat_id: chat.id,
                format: format,
                output_dir: outputDir,
                message_limit: messageLimit,
                strip_reasoning: stripReasoning,
            }, chats, targets.length > 1 ? "_" + (i + 1) : "");
            exported.push(record);
        } catch (e) {
            errors.push({
                chat_id: chat.id,
                chat_title: chat.title || null,
                error: (e && e.message) || String(e),
            });
        }
    }

    return {
        total_chats: wantedIds ? wantedIds.length : chats.length,
        exported: exported.length,
        skipped: skipped,
        failed: errors.length,
        format: format,
        output_dir: outputDir,
        reasoning_stripped: stripReasoning,
        exported_chats: exported,
        error_details: errors,
    };
}

exports.DEFAULT_OUTPUT_DIR = DEFAULT_OUTPUT_DIR;
exports.FORMATS = FORMATS;
exports.normalizeFormat = normalizeFormat;
exports.sanitizeFilename = sanitizeFilename;
exports.formatTimestamp = formatTimestamp;
exports.cleanContent = cleanContent;
exports.escapeHtml = escapeHtml;
exports.formatMarkdown = formatMarkdown;
exports.formatHtml = formatHtml;
exports.formatText = formatText;
exports.formatJson = formatJson;
exports.resolveChatId = resolveChatId;
exports.exportOneChat = exportOneChat;
exports.exportManyChats = exportManyChats;
