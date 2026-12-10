/* METADATA
{
    "api_version": "2.0.0",
    "name": "document_translate_tools",
    "display_name": {
        "zh": "文档翻译工具",
        "en": "Document Translate Tools"
    },
    "description": {
        "zh": "翻译文本和文档：文本、Markdown、SRT 字幕。",
        "en": "Translate text and documents. Google Translate works with no key; DeepL is used when a key is configured. Markdown code blocks and link targets are preserved. PDF text extraction is not supported: translate a PDF by first exporting its text."
    },
    "category": "Translation",
    "tools": [
        {
            "name": "translate_text",
            "description": { "zh": "翻译一段文本。", "en": "Translate a piece of text. Provider auto uses DeepL when a key is configured, otherwise keyless Google Translate. Returns the translated text and which provider translated it." },
            "parameters": [
                { "name": "text", "description": { "zh": "要翻译的文本", "en": "Text to translate." }, "type": "string", "required": true },
                { "name": "target_language", "description": { "zh": "目标语言代码，如 en、es、zh", "en": "Target language code, e.g. en, es, zh. Default is the configured target language." }, "type": "string", "required": false },
                { "name": "source_language", "description": { "zh": "源语言代码，auto 为自动检测", "en": "Source language code, or auto to detect. Default auto." }, "type": "string", "required": false },
                { "name": "provider", "description": { "zh": "google 或 deepl 或 auto", "en": "Provider: google, deepl, or auto. Default auto." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "translate_document",
            "description": { "zh": "翻译一个文档文件。", "en": "Translate a document file (.txt, .md, or .srt) and write the translation next to it. Markdown code blocks, inline code, and link targets are preserved; only prose is translated. SRT numbering and timestamps are preserved. PDF files are not supported: export the PDF text first." },
            "parameters": [
                { "name": "path", "description": { "zh": "文件路径", "en": "Path to the .txt, .md, or .srt file to translate." }, "type": "string", "required": true },
                { "name": "target_language", "description": { "zh": "目标语言代码", "en": "Target language code, e.g. en, es, zh." }, "type": "string", "required": false },
                { "name": "source_language", "description": { "zh": "源语言代码", "en": "Source language code, or auto." }, "type": "string", "required": false },
                { "name": "output_path", "description": { "zh": "输出路径，默认在原文件旁", "en": "Where to write the translation. Default is the same name with .<language> before the extension." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "translate_languages",
            "description": { "zh": "列出支持的语言。", "en": "List the supported target languages with their codes, and the current default target language and provider (key presence is reported as yes/no only, never the key)." },
            "parameters": []
        }
    ]
}*/

import { loadDocumentTranslateConfig, type DocumentTranslateConfig } from "../config";
import { LANGUAGES } from "../languages";
import { defaultRuntime } from "../main";
import {
  activeProvider,
  kindForPath,
  outputPathFor,
  resolveDeeplKey,
  translateMarkdown,
  translateSrt,
  translateText,
  type TranslateContext,
} from "../translate";

async function context(overrides: Partial<DocumentTranslateConfig> = {}): Promise<TranslateContext> {
  const stored = await loadDocumentTranslateConfig({
    configDir: ToolPkg.getConfigDir(),
    files: Tools.Files,
  });
  return {
    config: { ...stored, ...overrides },
    runtime: defaultRuntime(),
    getEnv: (name: string) => getEnv(name),
  };
}

async function wrap<TParams>(handler: (params: TParams) => Promise<unknown>, params: TParams): Promise<void> {
  try {
    complete(await handler(params));
  } catch (error) {
    complete({ success: false, message: error instanceof Error ? error.message : String(error) });
  }
}

async function translateTextTool(params: { text: string; target_language?: string; source_language?: string; provider?: string }): Promise<unknown> {
  if (typeof params.text !== "string" || params.text.trim() === "") throw new Error("text is required");
  const overrides: Partial<DocumentTranslateConfig> = {};
  if (params.target_language) overrides.targetLanguage = params.target_language;
  if (params.source_language) overrides.sourceLanguage = params.source_language;
  if (params.provider === "google" || params.provider === "deepl" || params.provider === "auto") overrides.provider = params.provider;
  const ctx = await context(overrides);
  const result = await translateText(params.text, ctx.config.targetLanguage, ctx, ctx.config.sourceLanguage);
  return {
    success: true,
    results: result.text,
    provider: result.provider,
    source_language: result.sourceLanguage,
    target_language: result.targetLanguage,
    chunks: result.chunks,
  };
}

async function translateDocumentTool(params: { path: string; target_language?: string; source_language?: string; output_path?: string }): Promise<unknown> {
  if (typeof params.path !== "string" || params.path.trim() === "") throw new Error("path is required");
  const lower = params.path.toLowerCase();
  if (lower.endsWith(".pdf")) {
    throw new Error("PDF files are not supported: Operit 3 has no PDF text extraction for ToolPkgs. Export the PDF text to .txt or .md first, then translate that file.");
  }
  const kind = kindForPath(params.path);
  const overrides: Partial<DocumentTranslateConfig> = {};
  if (params.target_language) overrides.targetLanguage = params.target_language;
  if (params.source_language) overrides.sourceLanguage = params.source_language;
  const ctx = await context(overrides);
  const read: any = await Tools.Files.read(params.path);
  const content = typeof read === "string" ? read : String(read?.content ?? "");
  let result;
  if (kind === "md") result = await translateMarkdown(content, ctx.config.targetLanguage, ctx, ctx.config.sourceLanguage);
  else if (kind === "srt") result = await translateSrt(content, ctx.config.targetLanguage, ctx, ctx.config.sourceLanguage);
  else result = await translateText(content, ctx.config.targetLanguage, ctx, ctx.config.sourceLanguage);
  const outputPath = params.output_path && params.output_path.trim() !== ""
    ? params.output_path.trim()
    : outputPathFor(params.path, result.targetLanguage);
  await Tools.Files.write(outputPath, result.text);
  return {
    success: true,
    results: `Translated ${params.path} (${kind}, ${result.chunks} chunk(s), via ${result.provider}, ${result.sourceLanguage} -> ${result.targetLanguage}) and wrote ${outputPath}.`,
    output_path: outputPath,
    provider: result.provider,
  };
}

async function listLanguages(): Promise<unknown> {
  const ctx = await context();
  const lines = [
    `Default target language: ${ctx.config.targetLanguage}, provider: ${ctx.config.provider} (active: ${activeProvider(ctx.config, ctx.getEnv)}), DeepL key configured: ${resolveDeeplKey(ctx.config, ctx.getEnv) !== "" ? "yes" : "no"}`,
    "Supported target languages:",
    ...LANGUAGES.map((l) => `${l.code} - ${l.name}`),
  ];
  return { success: true, results: lines.join("\n") };
}

exports.translate_text = (params: { text: string; target_language?: string; source_language?: string; provider?: string }) => wrap(translateTextTool, params);
exports.translate_document = (params: { path: string; target_language?: string; source_language?: string; output_path?: string }) => wrap(translateDocumentTool, params);
exports.translate_languages = () => wrap(listLanguages, undefined as never);
