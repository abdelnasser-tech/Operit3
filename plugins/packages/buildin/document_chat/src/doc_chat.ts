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

import { chunkDocument, type DocChunk } from "./chunking";
import { citationFor, searchChunks, type ScoredChunk } from "./search";
import { indexFilePath, parseExtensions, type DocumentChatConfig, type FileDeps } from "./config";

export interface DocChatDocument {
  file: string;
  chunks: number;
  chars: number;
  ingestedAt: string;
}

export interface DocChatIndex {
  version: 1;
  documents: DocChatDocument[];
  chunks: DocChunk[];
}

export const DOC_CHAT_LIMITS =
  "Retrieval is keyword search over ingested .md/.txt chunks, not embeddings: " +
  "it cannot find paraphrases or synonyms, and it only knows documents that were ingested. " +
  "Answers are grounded in the cited passages only.";

export function emptyIndex(): DocChatIndex {
  return { version: 1, documents: [], chunks: [] };
}

export function normalizeIndex(input: unknown): DocChatIndex {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return emptyIndex();
  const raw = input as { documents?: unknown; chunks?: unknown };
  const documents = Array.isArray(raw.documents)
    ? (raw.documents as DocChatDocument[]).filter((d) => d && typeof d.file === "string")
    : [];
  const chunks = Array.isArray(raw.chunks)
    ? (raw.chunks as DocChunk[]).filter((c) => c && typeof c.file === "string" && typeof c.text === "string")
    : [];
  return { version: 1, documents, chunks };
}

export async function loadIndex(deps: FileDeps): Promise<DocChatIndex> {
  try {
    const found = await deps.files.exists(indexFilePath(deps));
    if (!found.exists) return emptyIndex();
    const raw = await deps.files.read(indexFilePath(deps));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "") return emptyIndex();
    return normalizeIndex(JSON.parse(text));
  } catch {
    return emptyIndex();
  }
}

export async function saveIndex(deps: FileDeps, index: DocChatIndex): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(indexFilePath(deps), JSON.stringify(index));
}

export interface FileCollector {
  list(path: string): Promise<{ entries: { name: string; isDirectory: boolean }[] }>;
  read(path: string): Promise<{ content: string } | string>;
}

const MAX_INGEST_FILES = Number.MAX_SAFE_INTEGER;
const MAX_INGEST_CHARS = Number.MAX_SAFE_INTEGER;

function joinPath(dir: string, name: string): string {
  return dir === "" ? name : `${dir}/${name}`;
}

function isHidden(name: string): boolean {
  return name.startsWith(".");
}

/** Recursively collect document files under root, honoring extensions and hidden-file settings. */
export async function collectDocumentFiles(
  collector: FileCollector,
  root: string,
  extensions: string[],
  includeHidden: boolean,
): Promise<{ files: string[]; skippedDirs: number }> {
  const files: string[] = [];
  let skippedDirs = 0;
  const visited = new Set<string>();
  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 12 || files.length >= MAX_INGEST_FILES) return;
    if (visited.has(dir)) return;
    visited.add(dir);
    let listing: { entries: { name: string; isDirectory: boolean }[] };
    try {
      listing = await collector.list(dir);
    } catch {
      return;
    }
    for (const entry of listing.entries) {
      if (!includeHidden && isHidden(entry.name)) {
        if (entry.isDirectory) skippedDirs++;
        continue;
      }
      const path = joinPath(dir, entry.name);
      if (entry.isDirectory) {
        await walk(path, depth + 1);
      } else if (extensions.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
        files.push(path);
      }
      if (files.length >= MAX_INGEST_FILES) return;
    }
  }
  await walk(root, 0);
  return { files, skippedDirs };
}

export interface IngestResult {
  added: number;
  updated: number;
  skipped: number;
  totalChunks: number;
  totalChars: number;
  files: string[];
  errors: string[];
  limits: string;
}

export async function ingestDocuments(deps: FileDeps, config: DocumentChatConfig, rootOverride?: string): Promise<IngestResult> {
  const index = await loadIndex(deps);
  const extensions = parseExtensions(config.extensions);
  const root = (rootOverride !== undefined ? rootOverride : config.workspaceRoot).trim();
  const { files } = await collectDocumentFiles(deps.files, root, extensions, config.includeHiddenFiles);
  const byFile = new Map(index.documents.map((d) => [d.file, d]));
  const result: IngestResult = { added: 0, updated: 0, skipped: 0, totalChunks: 0, totalChars: 0, files, errors: [], limits: DOC_CHAT_LIMITS };
  let totalChars = 0;
  for (const file of files) {
    if (totalChars >= MAX_INGEST_CHARS) {
      result.skipped++;
      result.errors.push(`Stopped at the ${MAX_INGEST_CHARS.toLocaleString()}-character ingest cap; ${file} and later files were skipped.`);
      continue;
    }
    let content: string;
    try {
      const raw = await deps.files.read(file);
      content = typeof raw === "string" ? raw : raw.content;
    } catch (error) {
      result.skipped++;
      result.errors.push(`Could not read ${file}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    totalChars += content.length;
    const chunks = chunkDocument(file, content, config.chunkChars, config.chunkOverlap);
    index.chunks = index.chunks.filter((c) => c.file !== file);
    index.chunks.push(...chunks);
    const existed = byFile.has(file);
    if (existed) result.updated++;
    else result.added++;
    byFile.set(file, { file, chunks: chunks.length, chars: content.length, ingestedAt: new Date().toISOString() });
    result.totalChunks += chunks.length;
    result.totalChars += content.length;
  }
  index.documents = [...byFile.values()].sort((a, b) => a.file.localeCompare(b.file));
  await saveIndex(deps, index);
  return result;
}

export function removeDocumentFromIndex(index: DocChatIndex, file: string): boolean {
  const before = index.documents.length;
  index.documents = index.documents.filter((d) => d.file !== file);
  index.chunks = index.chunks.filter((c) => c.file !== file);
  return index.documents.length !== before;
}

export function searchDocuments(index: DocChatIndex, query: string, topK: number): ScoredChunk[] {
  return searchChunks(index.chunks, query, topK);
}

export function buildAnswerContext(results: ScoredChunk[], maxChars: number): string {
  const parts: string[] = [];
  let used = 0;
  for (const result of results) {
    const block = `[${citationFor(result.chunk)}]\n${result.chunk.text}`;
    if (used + block.length > maxChars && parts.length > 0) break;
    parts.push(block);
    used += block.length;
  }
  return parts.join("\n\n");
}

export interface ChatCaller {
  call(options: { functionType: string; recordTokenUsage?: boolean; enableThinking?: boolean; turns: { kind: string; content: string }[] }): Promise<{ text: string }>;
}

export interface AnswerResult {
  answer: string;
  citations: string[];
  retrieved: number;
  modelUsed: boolean;
  limits: string;
}

export async function answerDocumentQuestion(
  deps: FileDeps,
  config: DocumentChatConfig,
  chat: ChatCaller,
  question: string,
  topK?: number,
): Promise<AnswerResult> {
  const index = await loadIndex(deps);
  const results = searchDocuments(index, question, topK ?? config.topK);
  if (results.length === 0) {
    return {
      answer: `No ingested document matches that question. ${DOC_CHAT_LIMITS} Ingest documents first, or rephrase with words that appear in them.`,
      citations: [],
      retrieved: 0,
      modelUsed: false,
      limits: DOC_CHAT_LIMITS,
    };
  }
  const context = buildAnswerContext(results, config.maxAnswerChars);
  const citations = [...new Set(results.map((r) => citationFor(r.chunk)))];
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
    if (!text) throw new Error("Model returned an empty answer");
    return { answer: text, citations, retrieved: results.length, modelUsed: true, limits: DOC_CHAT_LIMITS };
  } catch (error) {
    // No model, no invented answer: hand back the grounded passages.
    return {
      answer: `The chat model could not answer (${error instanceof Error ? error.message : String(error)}). ` +
        `These are the most relevant ingested passages, with citations:\n\n${context}`,
      citations,
      retrieved: results.length,
      modelUsed: false,
      limits: DOC_CHAT_LIMITS,
    };
  }
}
