"use strict";
/**
 * Parsers for exported Discord and WhatsApp conversations.
 *
 * Discord: DiscordChatExporter JSON and CSV, raw Discord API message arrays,
 * and a normalized {title, messages} JSON shape.
 * WhatsApp: the in-app "Export chat" text file (Android and iOS layouts,
 * either date order), normalized JSON, and the JSON the bundled database
 * extractor emits.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.discordMessageFromApi = discordMessageFromApi;
exports.parseCsv = parseCsv;
exports.parseDiscordExport = parseDiscordExport;
exports.parseWhatsAppText = parseWhatsAppText;
exports.parseWhatsAppExport = parseWhatsAppExport;
exports.parseExport = parseExport;
function blankMessage() {
    return {
        id: "",
        timestamp: 0,
        authorId: "",
        authorName: "",
        self: false,
        isBot: false,
        isSystem: false,
        text: "",
        attachments: [],
        extras: [],
        replyToId: "",
        replyToAuthor: "",
        replyToText: "",
        edited: false,
        pinned: false,
        deleted: false,
    };
}
function str(value) {
    return typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
}
function parseTimestamp(value) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        return value < 100000000000 ? Math.floor(value * 1000) : Math.floor(value);
    }
    if (typeof value === "string" && value.trim() !== "") {
        const numeric = Number(value);
        if (Number.isFinite(numeric) && numeric > 0)
            return parseTimestamp(numeric);
        const parsed = Date.parse(value);
        if (Number.isFinite(parsed))
            return parsed;
    }
    return 0;
}
function markSelf(message, self) {
    if (self.userId !== "" && message.authorId === self.userId)
        message.self = true;
    if (self.authorName !== "" && message.authorName.toLowerCase() === self.authorName.toLowerCase()) {
        message.self = true;
    }
}
/** Discord message type 0 is a normal message, 19 is a reply. Others are system. */
const DISCORD_NORMAL_TYPES = new Set([0, 19, 20, 21, 22, 23]);
function discordMessageFromApi(raw, self) {
    const message = blankMessage();
    message.id = str(raw?.id);
    message.timestamp = parseTimestamp(raw?.timestamp);
    const author = raw?.author ?? {};
    message.authorId = str(author.id);
    message.authorName = str(author.global_name || author.username || author.name || "Unknown");
    message.isBot = author.bot === true || author.isBot === true;
    const type = typeof raw?.type === "number" ? raw.type : 0;
    message.isSystem = !DISCORD_NORMAL_TYPES.has(type);
    message.text = str(raw?.content);
    message.edited = Boolean(raw?.edited_timestamp || raw?.timestampEdited);
    message.pinned = raw?.pinned === true || raw?.isPinned === true;
    for (const attachment of Array.isArray(raw?.attachments) ? raw.attachments : []) {
        message.attachments.push({
            name: str(attachment.fileName || attachment.filename || attachment.name),
            url: str(attachment.url),
            mimeType: str(attachment.content_type || attachment.contentType) || undefined,
            sizeBytes: typeof attachment.fileSizeBytes === "number"
                ? attachment.fileSizeBytes
                : typeof attachment.size === "number" ? attachment.size : undefined,
        });
    }
    for (const embed of Array.isArray(raw?.embeds) ? raw.embeds : []) {
        const parts = [str(embed.title), str(embed.description), str(embed.url)].filter(Boolean);
        if (parts.length > 0)
            message.extras.push(`[embed] ${parts.join(" - ")}`);
        for (const field of Array.isArray(embed.fields) ? embed.fields : []) {
            message.extras.push(`[embed] ${str(field.name)}: ${str(field.value)}`);
        }
    }
    for (const sticker of Array.isArray(raw?.sticker_items ?? raw?.stickers) ? (raw.sticker_items ?? raw.stickers) : []) {
        message.extras.push(`[sticker: ${str(sticker.name) || "sticker"}]`);
    }
    for (const reaction of Array.isArray(raw?.reactions) ? raw.reactions : []) {
        const emoji = str(reaction.emoji?.name || reaction.emoji?.id || reaction.emoji);
        const count = typeof reaction.count === "number" ? reaction.count : 1;
        if (emoji !== "")
            message.extras.push(`[reaction: ${emoji} x${count}]`);
    }
    const referenced = raw?.referenced_message;
    if (referenced) {
        message.replyToId = str(referenced.id);
        message.replyToAuthor = str(referenced.author?.global_name || referenced.author?.username || "");
        message.replyToText = str(referenced.content);
    }
    else if (raw?.reference?.messageId || raw?.message_reference?.message_id) {
        message.replyToId = str(raw.reference?.messageId || raw.message_reference?.message_id);
    }
    if (message.isSystem && message.text === "") {
        message.text = `[system message, Discord type ${type}]`;
    }
    markSelf(message, self);
    return message;
}
function discordExporterMessage(raw, self) {
    const message = blankMessage();
    message.id = str(raw?.id);
    message.timestamp = parseTimestamp(raw?.timestamp);
    const author = raw?.author ?? {};
    message.authorId = str(author.id);
    message.authorName = str(author.nickname || author.name || "Unknown");
    message.isBot = author.isBot === true;
    message.text = str(raw?.content);
    message.edited = Boolean(raw?.timestampEdited);
    message.pinned = raw?.isPinned === true;
    for (const attachment of Array.isArray(raw?.attachments) ? raw.attachments : []) {
        message.attachments.push({
            name: str(attachment.fileName),
            url: str(attachment.url),
            sizeBytes: typeof attachment.fileSizeBytes === "number" ? attachment.fileSizeBytes : undefined,
        });
    }
    for (const embed of Array.isArray(raw?.embeds) ? raw.embeds : []) {
        const parts = [str(embed.title), str(embed.description), str(embed.url)].filter(Boolean);
        if (parts.length > 0)
            message.extras.push(`[embed] ${parts.join(" - ")}`);
        for (const field of Array.isArray(embed.fields) ? embed.fields : []) {
            message.extras.push(`[embed] ${str(field.name)}: ${str(field.value)}`);
        }
    }
    for (const sticker of Array.isArray(raw?.stickers) ? raw.stickers : []) {
        message.extras.push(`[sticker: ${str(sticker.name) || "sticker"}]`);
    }
    for (const reaction of Array.isArray(raw?.reactions) ? raw.reactions : []) {
        const emoji = str(reaction.emoji?.name || reaction.emoji?.id || reaction.emoji);
        const count = typeof reaction.count === "number" ? reaction.count : 1;
        if (emoji !== "")
            message.extras.push(`[reaction: ${emoji} x${count}]`);
    }
    if (raw?.reference?.messageId)
        message.replyToId = str(raw.reference.messageId);
    markSelf(message, self);
    return message;
}
/** Minimal RFC 4180 CSV reader: quoted fields, embedded commas and newlines. */
function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                }
                else
                    quoted = false;
            }
            else
                field += ch;
        }
        else if (ch === '"') {
            quoted = true;
        }
        else if (ch === ",") {
            row.push(field);
            field = "";
        }
        else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && text[i + 1] === "\n")
                i++;
            row.push(field);
            field = "";
            if (row.length > 1 || row[0] !== "")
                rows.push(row);
            row = [];
        }
        else
            field += ch;
    }
    row.push(field);
    if (row.length > 1 || row[0] !== "")
        rows.push(row);
    return rows;
}
function parseDiscordCsv(text, fileName, self) {
    const rows = parseCsv(text);
    if (rows.length < 2)
        throw new Error("Discord CSV export has no message rows.");
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const column = (names) => header.findIndex((h) => names.includes(h));
    const authorIdCol = column(["authorid", "author id"]);
    const authorCol = column(["author", "authorname"]);
    const dateCol = column(["date", "timestamp"]);
    const contentCol = column(["content", "message"]);
    const attachmentsCol = column(["attachments"]);
    const reactionsCol = column(["reactions"]);
    if (contentCol < 0 || dateCol < 0) {
        throw new Error("Discord CSV export needs Date and Content columns (DiscordChatExporter layout).");
    }
    const messages = [];
    for (const row of rows.slice(1)) {
        const message = blankMessage();
        message.authorId = authorIdCol >= 0 ? str(row[authorIdCol]).trim() : "";
        message.authorName = authorCol >= 0 ? str(row[authorCol]).trim() || "Unknown" : "Unknown";
        message.timestamp = parseTimestamp(str(row[dateCol]).trim());
        message.text = str(row[contentCol]);
        if (attachmentsCol >= 0 && str(row[attachmentsCol]).trim() !== "") {
            for (const url of str(row[attachmentsCol]).split(/\s+/).filter(Boolean)) {
                message.attachments.push({ name: url.split("/").pop() ?? "attachment", url });
            }
        }
        if (reactionsCol >= 0 && str(row[reactionsCol]).trim() !== "") {
            message.extras.push(`[reactions: ${str(row[reactionsCol]).trim()}]`);
        }
        markSelf(message, self);
        messages.push(message);
    }
    return {
        source: "discord",
        sourceId: fileName,
        title: fileName.replace(/\.[^.]+$/, ""),
        subtitle: "Discord CSV export",
        messages,
        notes: [],
    };
}
function normalizedMessage(raw, self) {
    const message = blankMessage();
    message.id = str(raw?.id ?? raw?.message_id);
    message.timestamp = parseTimestamp(raw?.timestamp ?? raw?.time ?? raw?.date);
    message.authorId = str(raw?.author_id ?? raw?.authorId ?? raw?.sender_id ?? raw?.jid ?? "");
    message.authorName = str(raw?.author ?? raw?.author_name ?? raw?.authorName ?? raw?.sender ?? "Unknown");
    message.self = raw?.self === true || raw?.from_me === true || raw?.fromMe === true;
    message.isBot = raw?.is_bot === true || raw?.isBot === true;
    message.isSystem = raw?.is_system === true || raw?.isSystem === true || raw?.system === true;
    message.text = str(raw?.text ?? raw?.content ?? raw?.body ?? "");
    message.edited = raw?.edited === true;
    message.deleted = raw?.deleted === true || raw?.revoked === true;
    message.replyToId = str(raw?.reply_to_id ?? raw?.replyToId ?? "");
    message.replyToAuthor = str(raw?.reply_to_author ?? raw?.replyToAuthor ?? "");
    message.replyToText = str(raw?.reply_to_text ?? raw?.replyToText ?? "");
    for (const attachment of Array.isArray(raw?.attachments) ? raw.attachments : []) {
        if (typeof attachment === "string")
            message.attachments.push({ name: attachment, url: "" });
        else
            message.attachments.push({ name: str(attachment.name), url: str(attachment.url), mimeType: str(attachment.mime_type || attachment.mimeType) || undefined });
    }
    for (const extra of Array.isArray(raw?.extras) ? raw.extras : [])
        message.extras.push(str(extra));
    if (raw?.media_caption)
        message.extras.push(str(raw.media_caption));
    markSelf(message, self);
    return message;
}
function parseDiscordExport(text, fileName, self) {
    const trimmed = text.trim();
    if (trimmed === "")
        throw new Error("Discord export file is empty.");
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
        return parseDiscordCsv(text, fileName, self);
    }
    let parsed;
    try {
        parsed = JSON.parse(trimmed);
    }
    catch {
        throw new Error("Discord export is not valid JSON or CSV.");
    }
    if (Array.isArray(parsed)) {
        return {
            source: "discord",
            sourceId: fileName,
            title: fileName.replace(/\.[^.]+$/, ""),
            subtitle: "Discord API message array",
            messages: parsed.map((raw) => discordMessageFromApi(raw, self)),
            notes: [],
        };
    }
    const rawMessages = Array.isArray(parsed.messages) ? parsed.messages : null;
    if (rawMessages === null) {
        throw new Error("Discord JSON export has no messages array. Expected DiscordChatExporter JSON, an API message array, or {title, messages}.");
    }
    const isExporter = Boolean(parsed.channel || parsed.guild || parsed.exportedAt);
    const channel = parsed.channel ?? {};
    const guild = parsed.guild ?? {};
    const title = str(parsed.title) ||
        [str(guild.name), str(channel.name) ? `#${str(channel.name)}` : ""].filter(Boolean).join(" ") ||
        fileName.replace(/\.[^.]+$/, "");
    const messages = rawMessages.map((raw) => {
        if (isExporter)
            return discordExporterMessage(raw, self);
        if (raw && typeof raw === "object" && "author" in raw && typeof raw.author === "object") {
            return discordMessageFromApi(raw, self);
        }
        return normalizedMessage(raw, self);
    });
    // Resolve reply snippets from messages in the same export.
    const byId = new Map(messages.map((m) => [m.id, m]));
    for (const message of messages) {
        if (message.replyToId !== "" && message.replyToText === "") {
            const target = byId.get(message.replyToId);
            if (target) {
                message.replyToAuthor = target.authorName;
                message.replyToText = target.text;
            }
        }
    }
    return {
        source: "discord",
        sourceId: str(channel.id || parsed.source_id || fileName),
        title,
        subtitle: [str(guild.name), str(channel.topic)].filter(Boolean).join(" - "),
        messages,
        notes: [],
    };
}
const MEDIA_PLACEHOLDERS = [
    "<media omitted>", "media omitted", "image omitted", "video omitted",
    "audio omitted", "sticker omitted", "gif omitted", "document omitted",
    "contact card omitted", "<attached:",
];
function classifyWhatsAppBody(message) {
    const lower = message.text.trim().toLowerCase();
    if (MEDIA_PLACEHOLDERS.some((p) => lower.startsWith(p))) {
        message.extras.push(`[${message.text.trim().replace(/^<|>$/g, "")}]`);
        message.text = "";
        return;
    }
    if (lower === "this message was deleted" || lower === "you deleted this message" ||
        lower === "this message was deleted.") {
        message.deleted = true;
    }
    if (lower.endsWith("<this message was edited>")) {
        message.edited = true;
        message.text = message.text.replace(/\s*<This message was edited>\s*$/i, "");
    }
}
const WHATSAPP_LINE_PATTERNS = [
    // iOS: [31/12/26, 23:59:01] Name: text  /  [12/31/26, 11:59:01 PM] Name: text
    /^\[(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?\]\s?(.*)$/,
    // Android: 31/12/2026, 23:59 - Name: text  /  12/31/26, 11:59 PM - Name: text
    /^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?\s+-\s+(.*)$/,
];
function matchWhatsAppLine(line) {
    for (const pattern of WHATSAPP_LINE_PATTERNS) {
        const match = pattern.exec(line);
        if (match) {
            return {
                first: Number(match[1]),
                second: Number(match[2]),
                year: Number(match[3]),
                hour: Number(match[4]),
                minute: Number(match[5]),
                secondOfMinute: match[6] ? Number(match[6]) : 0,
                ampm: (match[7] ?? "").toLowerCase(),
                rest: match[8] ?? "",
            };
        }
    }
    return null;
}
function parseWhatsAppText(text, fileName, options) {
    const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    const matches = lines.map(matchWhatsAppLine);
    if (!matches.some(Boolean)) {
        throw new Error("No WhatsApp export lines recognized. Expected the in-app Export chat text layout, or normalized JSON.");
    }
    let order = options.dateOrder;
    let ambiguous = 0;
    if (order === "auto") {
        let sawDmy = false;
        let sawMdy = false;
        for (const match of matches) {
            if (!match)
                continue;
            if (match.first > 12 && match.second <= 12)
                sawDmy = true;
            else if (match.second > 12 && match.first <= 12)
                sawMdy = true;
            else
                ambiguous++;
        }
        order = sawDmy && !sawMdy ? "dmy" : "mdy";
    }
    const notes = [];
    if (options.dateOrder === "auto" && ambiguous > 0) {
        notes.push(`Date order assumed ${order === "dmy" ? "day/month/year" : "month/day/year"}; ${ambiguous} line(s) were ambiguous. Pass date_order to override.`);
    }
    const messages = [];
    let current = null;
    for (let i = 0; i < lines.length; i++) {
        const match = matches[i];
        if (!match) {
            if (current)
                current.text += `\n${lines[i]}`;
            continue;
        }
        const day = order === "dmy" ? match.first : match.second;
        const month = order === "dmy" ? match.second : match.first;
        const year = match.year < 100 ? 2000 + match.year : match.year;
        let hour = match.hour;
        if (match.ampm === "pm" && hour < 12)
            hour += 12;
        if (match.ampm === "am" && hour === 12)
            hour = 0;
        const timestamp = new Date(year, month - 1, day, hour, match.minute, match.secondOfMinute).getTime() +
            options.timestampOffsetMinutes * 60000;
        const rest = match.rest;
        const colon = rest.indexOf(": ");
        const message = blankMessage();
        message.timestamp = timestamp;
        if (colon > 0 && colon <= 80) {
            message.authorName = rest.slice(0, colon).trim();
            message.text = rest.slice(colon + 2);
        }
        else {
            message.authorName = "WhatsApp";
            message.isSystem = true;
            message.text = rest;
        }
        if (options.selfName !== "" && message.authorName.toLowerCase() === options.selfName.toLowerCase()) {
            message.self = true;
        }
        messages.push(message);
        current = message;
    }
    for (const message of messages)
        classifyWhatsAppBody(message);
    const title = options.title !== "" ? options.title : fileName.replace(/\.[^.]+$/, "").replace(/^WhatsApp Chat with\s+/i, "");
    return {
        source: "whatsapp",
        sourceId: fileName,
        title,
        subtitle: "WhatsApp chat export",
        messages,
        notes,
    };
}
function parseWhatsAppExport(text, fileName, options) {
    const trimmed = text.trim();
    if (trimmed === "")
        throw new Error("WhatsApp export file is empty.");
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        let parsed;
        try {
            parsed = JSON.parse(trimmed);
        }
        catch {
            // iOS text exports start with a bracketed date, which is not JSON.
            return parseWhatsAppText(text, fileName, options);
        }
        const rawMessages = Array.isArray(parsed) ? parsed : parsed.messages;
        if (!Array.isArray(rawMessages)) {
            throw new Error("WhatsApp JSON export has no messages array. Expected {title, messages} or a message array.");
        }
        const self = { userId: "", authorName: options.selfName };
        return {
            source: "whatsapp",
            sourceId: str(parsed.source_id || parsed.jid || parsed.chat_id || fileName),
            title: options.title || str(parsed.title) || fileName.replace(/\.[^.]+$/, ""),
            subtitle: str(parsed.subtitle || "WhatsApp JSON export"),
            messages: rawMessages.map((raw) => normalizedMessage(raw, self)),
            notes: Array.isArray(parsed.notes) ? parsed.notes.map(str) : [],
        };
    }
    return parseWhatsAppText(text, fileName, options);
}
function parseExport(source, text, fileName, self, whatsapp) {
    return source === "discord"
        ? parseDiscordExport(text, fileName, self)
        : parseWhatsAppExport(text, fileName, whatsapp);
}
