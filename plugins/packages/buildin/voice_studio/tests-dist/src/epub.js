"use strict";
/**
 * Ebook parsing for Voice Studio audiobooks (ebook2audiobook / Audiblez style:
 * a book becomes audio chapter by chapter).
 *
 * Supported, honestly:
 * - EPUB: a ZIP archive. Entries are read with the pure-TS raw-DEFLATE
 *   decoder in inflate.ts (method 0 stored, method 8 deflated). The OPF
 *   spine order defines the chapters; XHTML is stripped to plain text.
 * - .md: chapters split on level-1/2 ATX headings; Markdown markup and
 *   fenced code blocks are cleaned out before speech.
 * - .txt: chapters split on paragraph boundaries up to chapterChars.
 * NOT supported:
 * - PDF: Operit 3 has no PDF text extraction for ToolPkgs (docs_editor
 *   renders PDFs in a webview with pdf.js and exposes no text API), so a
 *   PDF must first be exported to .txt/.md/.epub text. The tools refuse
 *   .pdf with this explanation instead of pretending.
 * - DRM-protected EPUBs: encrypted entries cannot be decoded.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.ZipArchive = exports.AUDIOBOOK_LIMITS = exports.PDF_LIMIT = void 0;
exports.xhtmlToText = xhtmlToText;
exports.parseEpub = parseEpub;
exports.markdownToSpeechText = markdownToSpeechText;
exports.splitMarkdownChapters = splitMarkdownChapters;
exports.splitTextChapters = splitTextChapters;
exports.chunkTextForSpeech = chunkTextForSpeech;
exports.kindForPath = kindForPath;
exports.planAudiobook = planAudiobook;
const inflate_1 = require("./inflate");
const bytes_1 = require("./bytes");
exports.PDF_LIMIT = "PDF files are not supported: Operit 3 has no PDF text extraction for ToolPkgs. Export the PDF text to .txt, .md, or .epub first, then convert that file.";
exports.AUDIOBOOK_LIMITS = "Audiobooks convert chapter by chapter with the configured TTS provider; each chapter is split into requests of at most chunkChars characters. PDF is not supported (see the PDF note). DRM-protected EPUBs cannot be read.";
function readU16LE(data, offset) {
    return data[offset] | (data[offset + 1] << 8);
}
function readU32LE(data, offset) {
    return (data[offset] |
        (data[offset + 1] << 8) |
        (data[offset + 2] << 16) |
        (data[offset + 3] << 24)) >>> 0;
}
/** Minimal ZIP reader: central directory + on-demand entry decoding. */
class ZipArchive {
    constructor(data) {
        this.data = data;
        this.entries = [];
        this.names = new Set();
        const eocd = this.findEndOfCentralDirectory();
        if (eocd === -1)
            throw new Error("Not a ZIP archive: end-of-central-directory record not found.");
        const totalEntries = readU16LE(data, eocd + 10);
        const cdOffset = readU32LE(data, eocd + 16);
        let offset = cdOffset;
        for (let i = 0; i < totalEntries; i++) {
            if (offset + 46 > data.length || readU32LE(data, offset) !== 0x02014b50) {
                throw new Error("ZIP central directory is malformed.");
            }
            const method = readU16LE(data, offset + 10);
            const compressedSize = readU32LE(data, offset + 20);
            const nameLen = readU16LE(data, offset + 28);
            const extraLen = readU16LE(data, offset + 30);
            const commentLen = readU16LE(data, offset + 32);
            const localHeaderOffset = readU32LE(data, offset + 42);
            const name = (0, bytes_1.utf8Decode)(data.slice(offset + 46, offset + 46 + nameLen));
            this.entries.push({ name, method, compressedSize, localHeaderOffset });
            this.names.add(name);
            offset += 46 + nameLen + extraLen + commentLen;
        }
    }
    findEndOfCentralDirectory() {
        const min = Math.max(0, this.data.length - 65557);
        for (let i = this.data.length - 22; i >= min; i--) {
            if (readU32LE(this.data, i) === 0x06054b50)
                return i;
        }
        return -1;
    }
    list() {
        return this.entries.map((e) => e.name);
    }
    has(name) {
        return this.names.has(name);
    }
    /** Returns the decoded bytes of one entry, or null when it is absent. */
    get(name) {
        const entry = this.entries.find((e) => e.name === name);
        if (!entry)
            return null;
        if (entry.method !== 0 && entry.method !== 8) {
            throw new Error(`ZIP entry "${name}" uses compression method ${entry.method}, which is not supported (only stored and deflated).`);
        }
        const local = entry.localHeaderOffset;
        if (local + 30 > this.data.length || readU32LE(this.data, local) !== 0x04034b50) {
            throw new Error(`ZIP local header for "${name}" is malformed.`);
        }
        const nameLen = readU16LE(this.data, local + 26);
        const extraLen = readU16LE(this.data, local + 28);
        const dataStart = local + 30 + nameLen + extraLen;
        const compressed = this.data.slice(dataStart, dataStart + entry.compressedSize);
        if (entry.method === 0)
            return compressed;
        return (0, inflate_1.inflateRaw)(compressed);
    }
    getText(name) {
        const bytes = this.get(name);
        return bytes === null ? null : (0, bytes_1.utf8Decode)(bytes);
    }
}
exports.ZipArchive = ZipArchive;
function decodeEntities(text) {
    return text
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(parseInt(code, 10)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_m, code) => String.fromCharCode(parseInt(code, 16)));
}
function attrValue(tag, name) {
    const match = new RegExp(`${name}\\s*=\\s*"([^"]*)"`).exec(tag) || new RegExp(`${name}\\s*=\\s*'([^']*)'`).exec(tag);
    return match ? match[1] : null;
}
function resolveHref(baseDir, href) {
    const clean = href.split("#")[0].split("?")[0];
    if (clean.startsWith("/"))
        return clean.replace(/^\/+/, "");
    const parts = (baseDir === "" ? [] : baseDir.split("/")).concat(clean.split("/"));
    const out = [];
    for (const part of parts) {
        if (part === "" || part === ".")
            continue;
        if (part === "..")
            out.pop();
        else
            out.push(part);
    }
    return out.join("/");
}
/** Strips XHTML to plain readable text, keeping paragraph breaks. */
function xhtmlToText(xhtml) {
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(xhtml);
    let title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]*>/g, "")).trim() : "";
    if (title === "") {
        const h = /<h[12][^>]*>([\s\S]*?)<\/h[12]>/i.exec(xhtml);
        if (h)
            title = decodeEntities(h[1].replace(/<[^>]*>/g, "")).trim();
    }
    let body = xhtml.replace(/<head[\s\S]*?<\/head>/gi, " ");
    body = body.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ");
    body = body.replace(/<\/(p|div|section|article|h[1-6]|li|tr|blockquote)>/gi, "\n\n");
    body = body.replace(/<br\s*\/?>/gi, "\n");
    body = body.replace(/<[^>]*>/g, " ");
    const text = decodeEntities(body).replace(/[ \t\r]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
    return { title, text };
}
function parseOpf(opfText) {
    const titleMatch = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opfText);
    const title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]*>/g, "")).trim() : "";
    const manifest = new Map();
    const itemRe = /<item\b[^>]*>/gi;
    let match;
    while ((match = itemRe.exec(opfText)) !== null) {
        const id = attrValue(match[0], "id");
        const href = attrValue(match[0], "href");
        const mediaType = attrValue(match[0], "media-type") ?? "";
        if (id && href)
            manifest.set(id, { href, mediaType });
    }
    const spineHrefs = [];
    const refRe = /<itemref\b[^>]*>/gi;
    while ((match = refRe.exec(opfText)) !== null) {
        const idref = attrValue(match[0], "idref");
        if (!idref)
            continue;
        const item = manifest.get(idref);
        if (item)
            spineHrefs.push(item.href);
    }
    return { title, spineHrefs };
}
/** Parses an EPUB (as bytes) into ordered chapters. */
function parseEpub(bytes) {
    const zip = new ZipArchive(bytes);
    const container = zip.getText("META-INF/container.xml");
    let opfPath = "OEBPS/content.opf";
    if (container !== null) {
        const fullPath = /full-path\s*=\s*"([^"]+)"/.exec(container);
        if (fullPath)
            opfPath = fullPath[1];
    }
    const opfText = zip.getText(opfPath);
    if (opfText === null)
        throw new Error(`EPUB has no package file at "${opfPath}".`);
    const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/")) : "";
    const { title: bookTitle, spineHrefs } = parseOpf(opfText);
    const hrefs = spineHrefs.length > 0
        ? spineHrefs
        : zip.list().filter((n) => /\.(xhtml|html|htm)$/i.test(n));
    const chapters = [];
    let index = 0;
    for (const href of hrefs) {
        const path = resolveHref(opfDir, href);
        const xhtml = zip.getText(path);
        if (xhtml === null)
            continue;
        const { title, text } = xhtmlToText(xhtml);
        if (text === "")
            continue;
        index++;
        chapters.push({ index, title: title !== "" ? title : `Chapter ${index}`, text, chars: text.length });
    }
    if (chapters.length === 0)
        throw new Error("EPUB parsed but no readable chapters were found (it may be DRM-protected or image-only).");
    return { title: bookTitle !== "" ? bookTitle : "Untitled book", chapters };
}
/** Removes Markdown markup for speech: code blocks are dropped (reading code aloud is noise). */
function markdownToSpeechText(markdown) {
    let text = markdown.replace(/```[\s\S]*?```/g, " ").replace(/~~~[\s\S]*?~~~/g, " ");
    text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
    text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
    text = text.replace(/`([^`]*)`/g, "$1");
    text = text.replace(/^#{1,6}\s+/gm, "");
    text = text.replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, "$1");
    text = text.replace(/^\s*[-*+]\s+/gm, "");
    text = text.replace(/^\s*\d+\.\s+/gm, "");
    text = text.replace(/<[^>]*>/g, " ");
    text = text.replace(/https?:\/\/\S+/g, " ");
    return text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
/** Splits Markdown into chapters on level-1/2 headings. No headings means one chapter. */
function splitMarkdownChapters(file, content) {
    const lines = content.split("\n");
    const sections = [];
    let currentTitle = file.split("/").pop() || file;
    let current = [];
    const flush = () => {
        const body = markdownToSpeechText(current.join("\n"));
        if (body !== "") {
            sections.push({ title: currentTitle, lines: [body] });
        }
        current = [];
    };
    for (const line of lines) {
        const heading = /^(#{1,2})\s+(.+?)\s*$/.exec(line);
        if (heading) {
            flush();
            currentTitle = heading[2].trim();
        }
        else {
            current.push(line);
        }
    }
    flush();
    return sections.map((s, i) => ({
        index: i + 1,
        title: s.title,
        text: s.lines[0],
        chars: s.lines[0].length,
    }));
}
/** Splits plain text into chapters of at most maxChars at paragraph boundaries. */
function splitTextChapters(content, maxChars) {
    const cleaned = content.replace(/\r\n/g, "\n").trim();
    if (cleaned === "")
        return [];
    const paragraphs = cleaned.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter((p) => p !== "");
    const chapters = [];
    let current = "";
    const flush = () => {
        if (current.trim() === "")
            return;
        chapters.push({ index: chapters.length + 1, title: `Part ${chapters.length + 1}`, text: current.trim(), chars: current.trim().length });
        current = "";
    };
    for (const paragraph of paragraphs) {
        const candidate = current === "" ? paragraph : `${current}\n\n${paragraph}`;
        if (candidate.length <= maxChars) {
            current = candidate;
            continue;
        }
        if (current !== "")
            flush();
        if (paragraph.length <= maxChars) {
            current = paragraph;
        }
        else {
            // One paragraph longer than a chapter: hard-split at word boundaries.
            let rest = paragraph;
            while (rest.length > maxChars) {
                let cut = rest.lastIndexOf(" ", maxChars);
                if (cut <= 0)
                    cut = maxChars;
                chapters.push({ index: chapters.length + 1, title: `Part ${chapters.length + 1}`, text: rest.slice(0, cut).trim(), chars: rest.slice(0, cut).trim().length });
                rest = rest.slice(cut).trimStart();
            }
            current = rest;
        }
    }
    flush();
    return chapters;
}
/**
 * Splits text into TTS requests of at most maxChars, breaking at paragraph,
 * then sentence, then word boundaries. Never splits mid-word unless a single
 * word exceeds the limit.
 */
function chunkTextForSpeech(text, maxChars) {
    if (text === "")
        return [];
    if (text.length <= maxChars)
        return [text];
    const chunks = [];
    let rest = text;
    while (rest.length > maxChars) {
        let cut = -1;
        const para = rest.lastIndexOf("\n\n", maxChars);
        if (para > maxChars / 3)
            cut = para + 2;
        if (cut === -1) {
            const sentence = Math.max(rest.lastIndexOf(". ", maxChars), rest.lastIndexOf("! ", maxChars), rest.lastIndexOf("? ", maxChars), rest.lastIndexOf("\n", maxChars));
            if (sentence > maxChars / 3)
                cut = sentence + 1;
        }
        if (cut === -1) {
            const space = rest.lastIndexOf(" ", maxChars);
            if (space > maxChars / 3)
                cut = space + 1;
        }
        if (cut === -1)
            cut = maxChars;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trimStart();
    }
    if (rest !== "")
        chunks.push(rest);
    return chunks.filter((c) => c !== "");
}
function kindForPath(path) {
    const lower = path.toLowerCase();
    if (lower.endsWith(".epub"))
        return "epub";
    if (lower.endsWith(".pdf"))
        return "pdf";
    if (lower.endsWith(".md") || lower.endsWith(".markdown"))
        return "md";
    if (lower.endsWith(".txt"))
        return "txt";
    return "other";
}
/** Builds the chapter plan for a book file's text/bytes without synthesizing anything. */
function planAudiobook(path, textContent, epubBytes, chunkChars, chapterChars) {
    const kind = kindForPath(path);
    if (kind === "pdf")
        throw new Error(exports.PDF_LIMIT);
    if (kind === "other") {
        throw new Error(`Unsupported file type for audiobooks: only .epub, .md, and .txt are supported (got "${path}").`);
    }
    let title = path.split("/").pop() || path;
    let chapters = [];
    if (kind === "epub") {
        if (epubBytes === null)
            throw new Error("EPUB bytes are required to parse an EPUB.");
        const parsed = parseEpub(epubBytes);
        title = parsed.title;
        chapters = parsed.chapters;
    }
    else if (kind === "md") {
        if (textContent === null)
            throw new Error("Text content is required to parse a Markdown file.");
        chapters = splitMarkdownChapters(path, textContent);
        // The book title is the first level-1 heading when the document has one.
        const h1 = /^#\s+(.+?)\s*$/m.exec(textContent);
        if (h1)
            title = h1[1].trim();
    }
    else {
        if (textContent === null)
            throw new Error("Text content is required to parse a text file.");
        title = title.replace(/\.txt$/i, "");
        chapters = splitTextChapters(textContent, chapterChars);
    }
    if (chapters.length === 0)
        throw new Error(`No readable text found in "${path}".`);
    const totalChars = chapters.reduce((sum, c) => sum + c.chars, 0);
    const totalChunks = chapters.reduce((sum, c) => sum + chunkTextForSpeech(c.text, chunkChars).length, 0);
    return { title, sourceKind: kind, chapters, totalChars, totalChunks, limits: exports.AUDIOBOOK_LIMITS };
}
