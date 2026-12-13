/**
 * Document Chat settings (com.operit.document_chat).
 *
 * Every retrieval option is stored here and exposed on the settings
 * screen: chunk size and overlap, how many chunks an answer may use, the
 * workspace root that is ingested, which extensions count as documents,
 * and whether hidden files are included. No hidden defaults.
 */

export interface DocumentChatConfig {
  /** Workspace-relative root to ingest; empty means the workspace root. */
  workspaceRoot: string;
  /** Max characters per chunk, 1 or more, no upper limit. */
  chunkChars: number;
  /** Characters carried over between consecutive chunks, 0 or more, no upper limit. */
  chunkOverlap: number;
  /** Chunks retrieved per question, 1 or more, no upper limit. */
  topK: number;
  /** Max characters of retrieved context sent to the model per answer. */
  maxAnswerChars: number;
  /** Comma-separated extensions treated as documents, e.g. ".md,.txt". */
  extensions: string;
  /** Include dot-files and dot-directories when ingesting. */
  includeHiddenFiles: boolean;
}

export const DOCUMENT_CHAT_CONFIG_FILE = "document_chat.json";
export const DOCUMENT_CHAT_INDEX_FILE = "document_chat_index.json";

export function defaultDocumentChatConfig(): DocumentChatConfig {
  return {
    workspaceRoot: "",
    chunkChars: 2000,
    chunkOverlap: 200,
    topK: 5,
    maxAnswerChars: 8000,
    extensions: ".md,.txt",
    includeHiddenFiles: false,
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeDocumentChatConfig(input: unknown): DocumentChatConfig {
  const base = defaultDocumentChatConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const extensions = typeof c.extensions === "string" && c.extensions.trim() !== "" ? c.extensions : base.extensions;
  return {
    workspaceRoot: typeof c.workspaceRoot === "string" ? c.workspaceRoot.trim() : "",
    chunkChars: clampInt(c.chunkChars, 1, Number.MAX_SAFE_INTEGER, base.chunkChars),
    chunkOverlap: clampInt(c.chunkOverlap, 0, Number.MAX_SAFE_INTEGER, base.chunkOverlap),
    topK: clampInt(c.topK, 1, Number.MAX_SAFE_INTEGER, base.topK),
    maxAnswerChars: clampInt(c.maxAnswerChars, 1, Number.MAX_SAFE_INTEGER, base.maxAnswerChars),
    extensions,
    includeHiddenFiles: c.includeHiddenFiles === true,
  };
}

export function parseExtensions(extensions: string): string[] {
  return extensions.split(",").map((e) => e.trim().toLowerCase()).filter((e) => e.startsWith(".") && e.length > 1);
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean; isDirectory?: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    list(path: string): Promise<{ entries: { name: string; isDirectory: boolean }[] }>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

function configFilePath(deps: FileDeps, fileName: string): string {
  const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
  return `${dir}${fileName}`;
}

export async function loadDocumentChatConfig(deps: FileDeps): Promise<DocumentChatConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configFilePath(deps, DOCUMENT_CHAT_CONFIG_FILE));
  } catch {
    return defaultDocumentChatConfig();
  }
  if (!found.exists) return defaultDocumentChatConfig();
  const raw = await deps.files.read(configFilePath(deps, DOCUMENT_CHAT_CONFIG_FILE));
  const text = typeof raw === "string" ? raw : raw.content;
  if (text.trim() === "") return defaultDocumentChatConfig();
  try {
    return normalizeDocumentChatConfig(JSON.parse(text));
  } catch {
    throw new Error("Document Chat settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveDocumentChatConfig(deps: FileDeps, config: DocumentChatConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configFilePath(deps, DOCUMENT_CHAT_CONFIG_FILE), JSON.stringify(normalizeDocumentChatConfig(config), null, 2));
}

export function indexFilePath(deps: FileDeps): string {
  return configFilePath(deps, DOCUMENT_CHAT_INDEX_FILE);
}
