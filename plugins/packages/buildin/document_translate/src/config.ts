/**
 * Document Translate settings for Operit 3 (com.operit.document_translate).
 *
 * Stored in the plugin config dir, never in the Core generic preference
 * store (see notification_triggers config for why). The DeepL key is never
 * logged and never returned by any tool; translate_languages and status
 * report only whether a key is configured.
 */

import { normalizeLanguageCode } from "./languages";

export type TranslateProvider = "auto" | "google" | "deepl";

export interface DocumentTranslateConfig {
  /** Target language code, e.g. "en". */
  targetLanguage: string;
  /** Source language code, or "auto" to detect. */
  sourceLanguage: string;
  /** "auto" = DeepL when a key is configured, otherwise Google keyless. */
  provider: TranslateProvider;
  /** DeepL API key (free or pro). Empty means Google keyless only. */
  deeplApiKey: string;
  /** Max characters per provider request, 500..4500. Google rejects ~5000+. */
  chunkChars: number;
  /** Translate prose but leave fenced code blocks, inline code, and link URLs untouched. */
  preserveMarkdown: boolean;
}

export const TRANSLATE_CONFIG_FILE = "document_translate.json";

export function defaultDocumentTranslateConfig(): DocumentTranslateConfig {
  return {
    targetLanguage: "en",
    sourceLanguage: "auto",
    provider: "auto",
    deeplApiKey: "",
    chunkChars: 4000,
    preserveMarkdown: true,
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeDocumentTranslateConfig(input: unknown): DocumentTranslateConfig {
  const base = defaultDocumentTranslateConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  const provider = c.provider;
  return {
    targetLanguage: normalizeLanguageCode(c.targetLanguage, base.targetLanguage),
    sourceLanguage: c.sourceLanguage === "auto" || c.sourceLanguage === undefined
      ? "auto"
      : normalizeLanguageCode(c.sourceLanguage, "auto"),
    provider: provider === "google" || provider === "deepl" ? provider : "auto",
    deeplApiKey: typeof c.deeplApiKey === "string" ? c.deeplApiKey.trim() : "",
    chunkChars: clampInt(c.chunkChars, 1, Number.MAX_SAFE_INTEGER, base.chunkChars),
    preserveMarkdown: c.preserveMarkdown === undefined ? true : c.preserveMarkdown === true,
  };
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

function configPath(deps: FileDeps): string {
  const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
  return `${dir}${TRANSLATE_CONFIG_FILE}`;
}

export async function loadDocumentTranslateConfig(deps: FileDeps): Promise<DocumentTranslateConfig> {
  let found: { exists: boolean };
  try {
    found = await deps.files.exists(configPath(deps));
  } catch {
    return defaultDocumentTranslateConfig();
  }
  if (!found.exists) return defaultDocumentTranslateConfig();
  const raw = await deps.files.read(configPath(deps));
  const text = typeof raw === "string" ? raw : raw.content;
  if (text.trim() === "") return defaultDocumentTranslateConfig();
  try {
    return normalizeDocumentTranslateConfig(JSON.parse(text));
  } catch {
    throw new Error("Document Translate settings file is not valid JSON; nothing was overwritten.");
  }
}

export async function saveDocumentTranslateConfig(deps: FileDeps, config: DocumentTranslateConfig): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(configPath(deps), JSON.stringify(normalizeDocumentTranslateConfig(config), null, 2));
}
