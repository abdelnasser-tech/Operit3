"use strict";
/**
 * Document translation engine for Operit 3.
 *
 * Copied from Verdroid in timschneeb/awesome-shizuku#ai-agents ("ebook/PDF
 * translation"). Operit 3 had message-level translation (the Translate menu
 * item) but no way to translate a whole document: no file translation, no
 * structure preservation, no subtitle support. PDF text extraction is NOT
 * attempted here: docs_editor renders PDFs in a webview with pdf.js and
 * exposes no text-extraction API to ToolPkgs, so claiming PDF support would
 * be a lie. What this does, honestly: .txt, .md, and .srt files, plus raw
 * text. A PDF can be translated by first exporting its text; that limit is
 * stated in the tool description.
 *
 * Providers, Harness-style (keyed first, keyless fallback):
 * - DeepL, when a key is configured (free api-free.deepl.com or pro
 *   api.deepl.com; the free endpoint is tried first, pro on a 401/403
 *   that mentions the free endpoint is wrong for the key... in practice
 *   the key type is detected by the host: keys ending in ":fx" are free).
 * - Google Translate keyless endpoint (translate.googleapis.com), no key.
 * Provider "auto" uses DeepL when a key is set, otherwise Google. A
 * failed DeepL call falls back to Google instead of failing the whole
 * translation, and the result says which provider actually translated.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEEPL_PRO_URL = exports.DEEPL_FREE_URL = exports.GOOGLE_TRANSLATE_URL = void 0;
exports.resolveDeeplKey = resolveDeeplKey;
exports.activeProvider = activeProvider;
exports.chunkText = chunkText;
exports.splitMarkdown = splitMarkdown;
exports.maskInlineCode = maskInlineCode;
exports.unmaskInlineCode = unmaskInlineCode;
exports.parseSrt = parseSrt;
exports.renderSrt = renderSrt;
exports.parseGoogleResponse = parseGoogleResponse;
exports.parseDeeplResponse = parseDeeplResponse;
exports.translateText = translateText;
exports.translateMarkdown = translateMarkdown;
exports.translateSrt = translateSrt;
exports.outputPathFor = outputPathFor;
exports.kindForPath = kindForPath;
const languages_1 = require("./languages");
exports.GOOGLE_TRANSLATE_URL = "https://translate.googleapis.com/translate_a/single";
exports.DEEPL_FREE_URL = "https://api-free.deepl.com/v2/translate";
exports.DEEPL_PRO_URL = "https://api.deepl.com/v2/translate";
function resolveDeeplKey(config, getEnv) {
    if (config.deeplApiKey !== "")
        return config.deeplApiKey;
    return (getEnv("DEEPL_API_KEY") ?? "").trim();
}
function activeProvider(config, getEnv) {
    if (config.provider === "google")
        return "google";
    if (config.provider === "deepl")
        return "deepl";
    return resolveDeeplKey(config, getEnv) !== "" ? "deepl" : "google";
}
/** Splits text into chunks of at most maxChars, breaking at paragraph, then sentence, then word boundaries. Never splits mid-word unless a single word exceeds the limit. */
function chunkText(text, maxChars) {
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
        chunks.push(rest.slice(0, cut));
        rest = rest.slice(cut);
    }
    if (rest !== "")
        chunks.push(rest);
    return chunks;
}
/**
 * Splits Markdown into code segments (fenced code blocks, left untouched)
 * and text segments (everything else, translated). Inline code spans are
 * kept inside text segments but masked before translation and restored
 * after, so `code` never gets translated.
 */
function splitMarkdown(text) {
    const segments = [];
    const fence = /(```[\s\S]*?```|~~~[\s\S]*?~~~)/g;
    let last = 0;
    let match;
    while ((match = fence.exec(text)) !== null) {
        if (match.index > last)
            segments.push({ type: "text", text: text.slice(last, match.index) });
        segments.push({ type: "code", text: match[0] });
        last = match.index + match[0].length;
    }
    if (last < text.length)
        segments.push({ type: "text", text: text.slice(last) });
    return segments;
}
/** Masks inline `code` spans and [link](url) targets so translation cannot rewrite them. Returns the masked text and the masks in order. */
function maskInlineCode(text) {
    const masks = [];
    const masked = text.replace(/(`[^`\n]+`)|(\[[^\]\n]+\]\([^)\n]+\))/g, (m) => {
        masks.push(m);
        return `\u0000${masks.length - 1}\u0000`;
    });
    return { masked, masks };
}
function unmaskInlineCode(text, masks) {
    return text.replace(/\u0000(\d+)\u0000/g, (_m, n) => masks[Number(n)] ?? "");
}
/** Parses an SRT file into blocks; throws on content that is not SRT-shaped. */
function parseSrt(text) {
    const blocks = [];
    const normalized = text.replace(/\r\n/g, "\n").trim();
    if (normalized === "")
        return [];
    for (const chunk of normalized.split("\n\n")) {
        const lines = chunk.split("\n").filter((l) => l !== "");
        if (lines.length < 2)
            throw new Error("Not a valid SRT file: a block must have an index, a timestamp line, and subtitle text.");
        if (!/^\d+$/.test(lines[0].trim()))
            throw new Error(`Not a valid SRT file: expected a number, got "${lines[0].trim()}".`);
        if (!lines[1].includes("-->"))
            throw new Error(`Not a valid SRT file: expected a timestamp line with -->, got "${lines[1]}".`);
        blocks.push({ index: lines[0].trim(), time: lines[1].trim(), lines: lines.slice(2) });
    }
    return blocks;
}
function renderSrt(blocks) {
    return blocks.map((b) => `${b.index}\n${b.time}\n${b.lines.join("\n")}`).join("\n\n") + (blocks.length > 0 ? "\n" : "");
}
/** Parses the Google Translate keyless response: [[["translated","original",...],...],...]. Throws on unexpected shapes. */
function parseGoogleResponse(body) {
    let parsed;
    try {
        parsed = JSON.parse(body);
    }
    catch {
        throw new Error("Google Translate returned a response that is not JSON.");
    }
    if (!Array.isArray(parsed) || !Array.isArray(parsed[0])) {
        throw new Error("Google Translate returned an unexpected response shape.");
    }
    const parts = [];
    for (const seg of parsed[0]) {
        if (Array.isArray(seg) && typeof seg[0] === "string")
            parts.push(seg[0]);
    }
    const sourceLanguage = typeof parsed[2] === "string" ? parsed[2] : "auto";
    return { text: parts.join(""), sourceLanguage };
}
function parseDeeplResponse(body) {
    let parsed;
    try {
        parsed = JSON.parse(body);
    }
    catch {
        throw new Error("DeepL returned a response that is not JSON.");
    }
    const translations = parsed.translations;
    if (!Array.isArray(translations) || translations.length === 0) {
        throw new Error("DeepL returned no translations.");
    }
    const first = translations[0];
    if (typeof first.text !== "string")
        throw new Error("DeepL returned a translation without text.");
    return {
        text: first.text,
        sourceLanguage: typeof first.detected_source_language === "string" ? first.detected_source_language.toLowerCase() : "auto",
    };
}
function encodeFormEntries(entries) {
    return entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&");
}
async function translateGoogleChunk(chunk, source, target, runtime) {
    const params = encodeFormEntries([
        ["client", "gtx"],
        ["sl", source === "auto" ? "auto" : source],
        ["tl", target],
        ["dt", "t"],
        ["q", chunk],
    ]);
    const response = await runtime.http({ url: `${exports.GOOGLE_TRANSLATE_URL}?${params}`, method: "GET" });
    if (!response.ok)
        throw new Error(`Google Translate failed with HTTP ${response.status}.`);
    return parseGoogleResponse(response.body);
}
async function translateDeeplChunk(chunk, source, target, key, runtime) {
    const isFreeKey = key.endsWith(":fx");
    const url = isFreeKey ? exports.DEEPL_FREE_URL : exports.DEEPL_PRO_URL;
    const formEntries = [["text", chunk], ["target_lang", (0, languages_1.deeplTargetCode)(target)]];
    if (source !== "auto")
        formEntries.push(["source_lang", source.toUpperCase()]);
    const body = encodeFormEntries(formEntries);
    const response = await runtime.http({
        url,
        method: "POST",
        headers: { Authorization: `DeepL-Auth-Key ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
    });
    if (!response.ok) {
        const detail = response.body.slice(0, 200);
        throw new Error(`DeepL failed with HTTP ${response.status}${detail !== "" ? `: ${detail}` : ""}.`);
    }
    return parseDeeplResponse(response.body);
}
async function translateChunk(chunk, source, target, provider, key, runtime) {
    if (provider === "deepl") {
        try {
            const result = await translateDeeplChunk(chunk, source, target, key, runtime);
            return { ...result, provider: "deepl" };
        }
        catch (error) {
            // Harness-style fallback: a failed keyed call falls back to keyless Google instead of failing the document.
            const fallback = await translateGoogleChunk(chunk, source, target, runtime);
            return { ...fallback, provider: "google" };
        }
    }
    const result = await translateGoogleChunk(chunk, source, target, runtime);
    return { ...result, provider: "google" };
}
/** Translates plain text, chunked. Returns the translated text and which provider actually translated it. */
async function translateText(text, target, ctx, source = "auto") {
    const targetLanguage = (0, languages_1.normalizeLanguageCode)(target, ctx.config.targetLanguage);
    const sourceLanguage = source === "auto" ? "auto" : (0, languages_1.normalizeLanguageCode)(source, "auto");
    if (text.trim() === "")
        return { text: "", provider: "google", sourceLanguage, targetLanguage, chunks: 0 };
    const provider = activeProvider(ctx.config, ctx.getEnv);
    const key = resolveDeeplKey(ctx.config, ctx.getEnv);
    const chunks = chunkText(text, ctx.config.chunkChars);
    const translated = [];
    let usedProvider = provider;
    let detected = sourceLanguage;
    for (const chunk of chunks) {
        const result = await translateChunk(chunk, sourceLanguage, targetLanguage, provider, key, ctx.runtime);
        translated.push(result.text);
        usedProvider = result.provider;
        if (result.sourceLanguage !== "auto")
            detected = result.sourceLanguage;
    }
    return { text: translated.join(""), provider: usedProvider, sourceLanguage: detected, targetLanguage, chunks: chunks.length };
}
/** Translates Markdown: code fences stay byte-identical, inline code and link targets are masked, prose is translated. */
async function translateMarkdown(text, target, ctx, source = "auto") {
    if (!ctx.config.preserveMarkdown)
        return translateText(text, target, ctx, source);
    const segments = splitMarkdown(text);
    const out = [];
    let usedProvider = activeProvider(ctx.config, ctx.getEnv);
    let detected = source;
    let chunks = 0;
    for (const segment of segments) {
        if (segment.type === "code") {
            out.push(segment.text);
            continue;
        }
        const { masked, masks } = maskInlineCode(segment.text);
        const result = await translateText(masked, target, ctx, source);
        out.push(unmaskInlineCode(result.text, masks));
        usedProvider = result.provider;
        detected = result.sourceLanguage;
        chunks += result.chunks;
    }
    return {
        text: out.join(""),
        provider: usedProvider,
        sourceLanguage: detected,
        targetLanguage: (0, languages_1.normalizeLanguageCode)(target, ctx.config.targetLanguage),
        chunks,
    };
}
/** Translates SRT subtitles: numbering and timestamps are preserved exactly, only the text lines are translated. */
async function translateSrt(text, target, ctx, source = "auto") {
    const blocks = parseSrt(text);
    let usedProvider = activeProvider(ctx.config, ctx.getEnv);
    let detected = source;
    let chunks = 0;
    for (const block of blocks) {
        const joined = block.lines.join("\n");
        const result = await translateText(joined, target, ctx, source);
        block.lines = result.text.split("\n");
        usedProvider = result.provider;
        detected = result.sourceLanguage;
        chunks += result.chunks;
    }
    return {
        text: renderSrt(blocks),
        provider: usedProvider,
        sourceLanguage: detected,
        targetLanguage: (0, languages_1.normalizeLanguageCode)(target, ctx.config.targetLanguage),
        chunks,
    };
}
function outputPathFor(inputPath, targetLanguage) {
    const dot = inputPath.lastIndexOf(".");
    if (dot === -1)
        return `${inputPath}.${targetLanguage}`;
    return `${inputPath.slice(0, dot)}.${targetLanguage}${inputPath.slice(dot)}`;
}
function kindForPath(inputPath) {
    const lower = inputPath.toLowerCase();
    if (lower.endsWith(".md") || lower.endsWith(".markdown"))
        return "md";
    if (lower.endsWith(".srt"))
        return "srt";
    return "txt";
}
