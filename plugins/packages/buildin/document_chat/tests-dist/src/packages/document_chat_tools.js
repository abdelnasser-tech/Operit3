"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "document_chat_tools",
    "display_name": {
        "en": "Document Chat Tools"
    },
    "description": {
        "en": "Chat with your documents (NotebookLM / PrivateGPT style): ingest .md/.txt files from the workspace, chunk them, search by keyword, and answer with file and section citations using the configured chat model. Retrieval is keyword search, not embeddings, and the limits are stated with every answer."
    },
    "category": "AI",
    "tools": [
        {
            "name": "ingest_documents",
            "description": { "en": "Ingest .md/.txt documents from a workspace folder into the Document Chat index. Re-ingesting a file replaces its old chunks. Reports added, updated, and skipped files." },
            "parameters": [
                { "name": "root_path", "description": { "en": "Workspace folder to ingest. Default is the configured workspace root (empty means the workspace root)." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "list_documents",
            "description": { "en": "List the documents in the Document Chat index with their chunk counts." },
            "parameters": []
        },
        {
            "name": "search_documents",
            "description": { "en": "Keyword-search the ingested documents. Returns ranked chunks with file and section citations and snippets. This is keyword search, not semantic search: paraphrases and synonyms are not found." },
            "parameters": [
                { "name": "query", "description": { "en": "Search words, as they appear in the documents." }, "type": "string", "required": true },
                { "name": "top_k", "description": { "en": "Max chunks to return, 1-10. Default is the configured value (5)." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "answer_document_question",
            "description": { "en": "Answer a question using only the ingested documents. The configured chat model answers from the retrieved passages and cites each claim as [file > section]; if the passages do not cover the question, it says so instead of guessing." },
            "parameters": [
                { "name": "question", "description": { "en": "Question about the ingested documents." }, "type": "string", "required": true },
                { "name": "top_k", "description": { "en": "Max chunks to use, 1-10. Default is the configured value (5)." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "remove_document",
            "description": { "en": "Remove one document and all its chunks from the Document Chat index. The file itself is not deleted." },
            "parameters": [
                { "name": "file", "description": { "en": "Workspace path of the document to remove, as shown by list_documents." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "get_document_chat_settings",
            "description": { "en": "Show the Document Chat settings: workspace root, chunk size and overlap, top-k, extensions, hidden files." },
            "parameters": []
        },
        {
            "name": "update_document_chat_settings",
            "description": { "en": "Change Document Chat settings. Only the fields given are changed; every option is exposed, none is hidden. Changing chunk settings only affects documents ingested afterwards." },
            "parameters": [
                { "name": "workspace_root", "description": { "en": "Workspace folder to ingest; empty means the workspace root." }, "type": "string", "required": false },
                { "name": "chunk_chars", "description": { "en": "Max characters per chunk, 500-8000." }, "type": "number", "required": false },
                { "name": "chunk_overlap", "description": { "en": "Characters carried over between chunks, 0-1000." }, "type": "number", "required": false },
                { "name": "top_k", "description": { "en": "Chunks retrieved per question, 1-10." }, "type": "number", "required": false },
                { "name": "max_answer_chars", "description": { "en": "Max characters of retrieved context per answer, 1000-32000." }, "type": "number", "required": false },
                { "name": "extensions", "description": { "en": "Comma-separated extensions, e.g. .md,.txt." }, "type": "string", "required": false },
                { "name": "include_hidden_files", "description": { "en": "Include dot-files and dot-directories when ingesting." }, "type": "boolean", "required": false }
            ]
        }
    ]
}*/
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("../config");
const doc_chat_1 = require("../doc_chat");
const search_1 = require("../search");
function deps() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
async function config() {
    return (0, config_1.loadDocumentChatConfig)(deps());
}
async function wrap(handler, params) {
    try {
        complete(await handler(params));
    }
    catch (error) {
        complete({ success: false, message: error instanceof Error ? error.message : String(error) });
    }
}
async function ingestTool(params) {
    const cfg = await config();
    const result = await (0, doc_chat_1.ingestDocuments)(deps(), cfg, params.root_path);
    return {
        success: true,
        results: `Ingested ${result.files.length} file(s): ${result.added} added, ${result.updated} updated, ${result.skipped} skipped, ${result.totalChunks} chunks, ${result.totalChars.toLocaleString()} characters.${result.errors.length ? `\nWarnings:\n${result.errors.join("\n")}` : ""}\n${result.limits}`,
        ...result,
    };
}
async function listTool() {
    const index = await (0, doc_chat_1.loadIndex)(deps());
    if (index.documents.length === 0) {
        return { success: true, results: "No documents ingested yet. Use ingest_documents first.", documents: [] };
    }
    const lines = index.documents.map((d) => `${d.file} (${d.chunks} chunks, ${d.chars.toLocaleString()} chars, ingested ${d.ingestedAt})`);
    return { success: true, results: lines.join("\n"), documents: index.documents };
}
async function searchTool(params) {
    if (typeof params.query !== "string" || params.query.trim() === "")
        throw new Error("query is required");
    const cfg = await config();
    const index = await (0, doc_chat_1.loadIndex)(deps());
    const results = (0, doc_chat_1.searchDocuments)(index, params.query, params.top_k ?? cfg.topK);
    if (results.length === 0) {
        return { success: true, results: `No matches for "${params.query}" in the ingested documents. ${doc_chat_1.DOC_CHAT_LIMITS}`, matches: [] };
    }
    const lines = results.map((r) => `[${(0, search_1.citationFor)(r.chunk)}] (score ${r.score})\n${r.snippet}`);
    return { success: true, results: `${lines.join("\n\n")}\n\n${doc_chat_1.DOC_CHAT_LIMITS}`, matches: results };
}
async function answerTool(params) {
    if (typeof params.question !== "string" || params.question.trim() === "")
        throw new Error("question is required");
    const cfg = await config();
    const result = await (0, doc_chat_1.answerDocumentQuestion)(deps(), cfg, Tools.Chat, params.question, params.top_k);
    return { success: true, results: result.answer, ...result };
}
async function removeTool(params) {
    if (typeof params.file !== "string" || params.file.trim() === "")
        throw new Error("file is required");
    const d = deps();
    const index = await (0, doc_chat_1.loadIndex)(d);
    if (!(0, doc_chat_1.removeDocumentFromIndex)(index, params.file.trim())) {
        return { success: false, message: `No ingested document named ${params.file.trim()}.` };
    }
    await (0, doc_chat_1.saveIndex)(d, index);
    return { success: true, results: `Removed ${params.file.trim()} from the index.` };
}
async function getSettings() {
    const cfg = await config();
    return { success: true, results: JSON.stringify(cfg, null, 2), ...cfg };
}
async function updateSettings(params) {
    const d = deps();
    const cfg = await config();
    const overrides = {};
    if (params.workspace_root !== undefined)
        overrides.workspaceRoot = params.workspace_root;
    if (params.chunk_chars !== undefined)
        overrides.chunkChars = params.chunk_chars;
    if (params.chunk_overlap !== undefined)
        overrides.chunkOverlap = params.chunk_overlap;
    if (params.top_k !== undefined)
        overrides.topK = params.top_k;
    if (params.max_answer_chars !== undefined)
        overrides.maxAnswerChars = params.max_answer_chars;
    if (params.extensions !== undefined)
        overrides.extensions = params.extensions;
    if (params.include_hidden_files !== undefined)
        overrides.includeHiddenFiles = params.include_hidden_files;
    const next = (0, config_1.normalizeDocumentChatConfig)({ ...cfg, ...overrides });
    await (0, config_1.saveDocumentChatConfig)(d, next);
    return { success: true, results: "Document Chat settings saved. Changing chunk settings only affects documents ingested afterwards.", ...next };
}
exports.ingest_documents = (params) => wrap(ingestTool, params);
exports.list_documents = () => wrap(listTool, undefined);
exports.search_documents = (params) => wrap(searchTool, params);
exports.answer_document_question = (params) => wrap(answerTool, params);
exports.remove_document = (params) => wrap(removeTool, params);
exports.get_document_chat_settings = () => wrap(getSettings, undefined);
exports.update_document_chat_settings = (params) => wrap(updateSettings, params);
