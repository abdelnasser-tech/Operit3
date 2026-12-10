"use strict";
/**
 * Document Chat service: ingest, index, keyword search, and grounded answers.
 *
 * Retrieval is keyword search over chunked text (see search.ts). The answer
 * step sends the retrieved chunks, with file and section citations, to the
 * configured chat model via Tools.Chat.call (functionType DOCUMENT_CHAT)
 * and instructs it to answer only from those passages and to cite them.
 * If the model call fails, the retrieved passages are returned as-is with
 * their citations, so the user still gets grounded context instead of a
 * made-up answer.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOC_CHAT_LIMITS = void 0;
exports.emptyIndex = emptyIndex;
exports.normalizeIndex = normalizeIndex;
exports.loadIndex = loadIndex;
exports.saveIndex = saveIndex;
exports.collectDocumentFiles = collectDocumentFiles;
exports.ingestDocuments = ingestDocuments;
exports.removeDocumentFromIndex = removeDocumentFromIndex;
exports.searchDocuments = searchDocuments;
exports.buildAnswerContext = buildAnswerContext;
exports.answerDocumentQuestion = answerDocumentQuestion;
const chunking_1 = require("./chunking");
const search_1 = require("./search");
const config_1 = require("./config");
exports.DOC_CHAT_LIMITS = "Retrieval is keyword search over ingested .md/.txt chunks, not embeddings: " +
    "it cannot find paraphrases or synonyms, and it only knows documents that were ingested. " +
    "Answers are grounded in the cited passages only.";
function emptyIndex() {
    return { version: 1, documents: [], chunks: [] };
}
function normalizeIndex(input) {
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return emptyIndex();
    const raw = input;
    const documents = Array.isArray(raw.documents)
        ? raw.documents.filter((d) => d && typeof d.file === "string")
        : [];
    const chunks = Array.isArray(raw.chunks)
        ? raw.chunks.filter((c) => c && typeof c.file === "string" && typeof c.text === "string")
        : [];
    return { version: 1, documents, chunks };
}
async function loadIndex(deps) {
    try {
        const found = await deps.files.exists((0, config_1.indexFilePath)(deps));
        if (!found.exists)
            return emptyIndex();
        const raw = await deps.files.read((0, config_1.indexFilePath)(deps));
        const text = typeof raw === "string" ? raw : raw.content;
        if (text.trim() === "")
            return emptyIndex();
        return normalizeIndex(JSON.parse(text));
    }
    catch {
        return emptyIndex();
    }
}
async function saveIndex(deps, index) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write((0, config_1.indexFilePath)(deps), JSON.stringify(index));
}
const MAX_INGEST_FILES = 500;
const MAX_INGEST_CHARS = 2000000;
function joinPath(dir, name) {
    return dir === "" ? name : `${dir}/${name}`;
}
function isHidden(name) {
    return name.startsWith(".");
}
/** Recursively collect document files under root, honoring extensions and hidden-file settings. */
async function collectDocumentFiles(collector, root, extensions, includeHidden) {
    const files = [];
    let skippedDirs = 0;
    const visited = new Set();
    async function walk(dir, depth) {
        if (depth > 12 || files.length >= MAX_INGEST_FILES)
            return;
        if (visited.has(dir))
            return;
        visited.add(dir);
        let listing;
        try {
            listing = await collector.list(dir);
        }
        catch {
            return;
        }
        for (const entry of listing.entries) {
            if (!includeHidden && isHidden(entry.name)) {
                if (entry.isDirectory)
                    skippedDirs++;
                continue;
            }
            const path = joinPath(dir, entry.name);
            if (entry.isDirectory) {
                await walk(path, depth + 1);
            }
            else if (extensions.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
                files.push(path);
            }
            if (files.length >= MAX_INGEST_FILES)
                return;
        }
    }
    await walk(root, 0);
    return { files, skippedDirs };
}
async function ingestDocuments(deps, config, rootOverride) {
    const index = await loadIndex(deps);
    const extensions = (0, config_1.parseExtensions)(config.extensions);
    const root = (rootOverride !== undefined ? rootOverride : config.workspaceRoot).trim();
    const { files } = await collectDocumentFiles(deps.files, root, extensions, config.includeHiddenFiles);
    const byFile = new Map(index.documents.map((d) => [d.file, d]));
    const result = { added: 0, updated: 0, skipped: 0, totalChunks: 0, totalChars: 0, files, errors: [], limits: exports.DOC_CHAT_LIMITS };
    let totalChars = 0;
    for (const file of files) {
        if (totalChars >= MAX_INGEST_CHARS) {
            result.skipped++;
            result.errors.push(`Stopped at the ${MAX_INGEST_CHARS.toLocaleString()}-character ingest cap; ${file} and later files were skipped.`);
            continue;
        }
        let content;
        try {
            const raw = await deps.files.read(file);
            content = typeof raw === "string" ? raw : raw.content;
        }
        catch (error) {
            result.skipped++;
            result.errors.push(`Could not read ${file}: ${error instanceof Error ? error.message : String(error)}`);
            continue;
        }
        totalChars += content.length;
        const chunks = (0, chunking_1.chunkDocument)(file, content, config.chunkChars, config.chunkOverlap);
        index.chunks = index.chunks.filter((c) => c.file !== file);
        index.chunks.push(...chunks);
        const existed = byFile.has(file);
        if (existed)
            result.updated++;
        else
            result.added++;
        byFile.set(file, { file, chunks: chunks.length, chars: content.length, ingestedAt: new Date().toISOString() });
        result.totalChunks += chunks.length;
        result.totalChars += content.length;
    }
    index.documents = [...byFile.values()].sort((a, b) => a.file.localeCompare(b.file));
    await saveIndex(deps, index);
    return result;
}
function removeDocumentFromIndex(index, file) {
    const before = index.documents.length;
    index.documents = index.documents.filter((d) => d.file !== file);
    index.chunks = index.chunks.filter((c) => c.file !== file);
    return index.documents.length !== before;
}
function searchDocuments(index, query, topK) {
    return (0, search_1.searchChunks)(index.chunks, query, topK);
}
function buildAnswerContext(results, maxChars) {
    const parts = [];
    let used = 0;
    for (const result of results) {
        const block = `[${(0, search_1.citationFor)(result.chunk)}]\n${result.chunk.text}`;
        if (used + block.length > maxChars && parts.length > 0)
            break;
        parts.push(block);
        used += block.length;
    }
    return parts.join("\n\n");
}
async function answerDocumentQuestion(deps, config, chat, question, topK) {
    const index = await loadIndex(deps);
    const results = searchDocuments(index, question, topK ?? config.topK);
    if (results.length === 0) {
        return {
            answer: `No ingested document matches that question. ${exports.DOC_CHAT_LIMITS} Ingest documents first, or rephrase with words that appear in them.`,
            citations: [],
            retrieved: 0,
            modelUsed: false,
            limits: exports.DOC_CHAT_LIMITS,
        };
    }
    const context = buildAnswerContext(results, config.maxAnswerChars);
    const citations = [...new Set(results.map((r) => (0, search_1.citationFor)(r.chunk)))];
    const system = "You answer questions using ONLY the passages below. " +
        "Every factual claim in your answer must cite its passage as [file > section]. " +
        "If the passages do not cover the question, say so plainly and do not guess. " +
        "Do not use knowledge outside the passages. Keep the answer short.";
    try {
        const call = await chat.call({
            functionType: "DOCUMENT_CHAT",
            recordTokenUsage: true,
            enableThinking: false,
            turns: [
                { kind: "SYSTEM", content: system },
                { kind: "USER", content: `Passages:\n${context}\n\nQuestion: ${question}` },
            ],
        });
        const text = call.text.trim();
        if (!text)
            throw new Error("Model returned an empty answer");
        return { answer: text, citations, retrieved: results.length, modelUsed: true, limits: exports.DOC_CHAT_LIMITS };
    }
    catch (error) {
        // No model, no invented answer: hand back the grounded passages.
        return {
            answer: `The chat model could not answer (${error instanceof Error ? error.message : String(error)}). ` +
                `These are the most relevant ingested passages, with citations:\n\n${context}`,
            citations,
            retrieved: results.length,
            modelUsed: false,
            limits: exports.DOC_CHAT_LIMITS,
        };
    }
}
