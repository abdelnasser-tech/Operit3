/* METADATA
{
    "api_version": "2.0.0",
    "name": "repo_to_prompt_tools",
    "display_name": {
        "en": "Repo to Prompt Tools"
    },
    "description": {
        "en": "Turn a codebase into one prompt (Repomix / Gitingest / Code2Prompt style): local folder or GitHub repo, file tree plus file contents, gitignore-style ignore rules, per-file include/exclude, and size caps. Binary files are skipped with a note, never silently."
    },
    "category": "Developer",
    "tools": [
        {
            "name": "build_repo_prompt",
            "description": { "en": "Build one prompt text from a local folder or a GitHub repo (owner/repo, owner/repo@ref, or github.com URL). Returns the file tree and every included file's contents, plus counts of included and skipped files. GitHub without a token is limited to 60 API requests/hour." },
            "parameters": [
                { "name": "source", "description": { "en": "Local folder path, or owner/repo, owner/repo@branch, or a github.com URL." }, "type": "string", "required": true },
                { "name": "include_patterns", "description": { "en": "Only include files matching these gitignore-style patterns, e.g. src/**. Empty means all non-ignored files." }, "type": "array", "required": false },
                { "name": "exclude_patterns", "description": { "en": "Also exclude files matching these gitignore-style patterns." }, "type": "array", "required": false },
                { "name": "format", "description": { "en": "markdown (fenced code blocks) or xml (Repomix-style tags). Default is the configured format." }, "type": "string", "required": false },
                { "name": "include_tree", "description": { "en": "Include the ASCII file tree at the top. Default is the configured value." }, "type": "boolean", "required": false },
                { "name": "max_file_chars", "description": { "en": "Max characters per file; longer files are skipped with a note. Default is the configured value (20000)." }, "type": "number", "required": false },
                { "name": "max_total_chars", "description": { "en": "Max characters across all files. Default is the configured value (100000)." }, "type": "number", "required": false },
                { "name": "include_hidden_files", "description": { "en": "Include dot-files and dot-directories. Default is the configured value." }, "type": "boolean", "required": false },
                { "name": "github_token", "description": { "en": "Optional GitHub personal access token to raise the API rate limit. Never stored or logged." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "list_repo_files",
            "description": { "en": "Preview which files a repo prompt would include: file tree paths and sizes, plus what the ignore rules filtered out. No contents are fetched for the preview beyond the file list." },
            "parameters": [
                { "name": "source", "description": { "en": "Local folder path, or owner/repo, owner/repo@branch, or a github.com URL." }, "type": "string", "required": true },
                { "name": "include_patterns", "description": { "en": "Only include files matching these gitignore-style patterns." }, "type": "array", "required": false },
                { "name": "exclude_patterns", "description": { "en": "Also exclude files matching these gitignore-style patterns." }, "type": "array", "required": false },
                { "name": "include_hidden_files", "description": { "en": "Include dot-files and dot-directories." }, "type": "boolean", "required": false },
                { "name": "github_token", "description": { "en": "Optional GitHub personal access token. Never stored or logged." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "get_repo_to_prompt_settings",
            "description": { "en": "Show the repo-to-prompt settings: output format, file tree, per-file and total caps, hidden files, extra ignore patterns, default GitHub ref." },
            "parameters": []
        },
        {
            "name": "update_repo_to_prompt_settings",
            "description": { "en": "Change repo-to-prompt settings. Only the fields given are changed; every option is exposed, none is hidden." },
            "parameters": [
                { "name": "output_format", "description": { "en": "markdown or xml." }, "type": "string", "required": false },
                { "name": "include_tree", "description": { "en": "Include the ASCII file tree at the top." }, "type": "boolean", "required": false },
                { "name": "max_file_chars", "description": { "en": "Max characters per file, 100-200000." }, "type": "number", "required": false },
                { "name": "max_total_chars", "description": { "en": "Max characters across all files, 1000-1000000." }, "type": "number", "required": false },
                { "name": "include_hidden_files", "description": { "en": "Include dot-files and dot-directories." }, "type": "boolean", "required": false },
                { "name": "extra_ignore_patterns", "description": { "en": "Extra ignore patterns, one per line, gitignore-style, on top of the built-in defaults." }, "type": "string", "required": false },
                { "name": "default_ref", "description": { "en": "Default GitHub ref (branch, tag, or commit) when none is given." }, "type": "string", "required": false }
            ]
        }
    ]
}*/

import { loadRepoToPromptConfig, normalizeRepoToPromptConfig, saveRepoToPromptConfig, type FileDeps, type RepoToPromptConfig } from "../config";
import { buildRepoPrompt, listRepoFiles, type BuildPromptOptions } from "../repo_to_prompt";
import { renderFileTree } from "../repomix";

function deps(): FileDeps {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

async function config(): Promise<RepoToPromptConfig> {
  return loadRepoToPromptConfig(deps());
}

function net(): { http(options: { url: string; method?: string; headers?: Record<string, string> }): Promise<{ statusCode: number; content: string }> } {
  return {
    async http(options: { url: string; method?: string; headers?: Record<string, string> }) {
      const response: any = await Tools.Net.http({
        url: options.url,
        method: "GET",
        headers: options.headers,
      });
      return {
        statusCode: typeof response?.statusCode === "number" ? response.statusCode : 0,
        content: String(response?.content ?? ""),
      };
    },
  };
}

async function wrap<TParams>(handler: (params: TParams) => Promise<unknown>, params: TParams): Promise<void> {
  try {
    complete(await handler(params));
  } catch (error) {
    complete({ success: false, message: error instanceof Error ? error.message : String(error) });
  }
}

function stringArray(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("Patterns must be an array of strings");
  return value.map((v) => String(v));
}

function optionsFrom(params: Record<string, unknown>): BuildPromptOptions {
  if (typeof params.source !== "string" || params.source.trim() === "") throw new Error("source is required");
  const options: BuildPromptOptions = { source: params.source };
  const include = stringArray(params.include_patterns);
  if (include) options.includePatterns = include;
  const exclude = stringArray(params.exclude_patterns);
  if (exclude) options.excludePatterns = exclude;
  if (params.format === "markdown" || params.format === "xml") options.format = params.format;
  if (typeof params.include_tree === "boolean") options.includeTree = params.include_tree;
  if (typeof params.max_file_chars === "number") options.maxFileChars = params.max_file_chars;
  if (typeof params.max_total_chars === "number") options.maxTotalChars = params.max_total_chars;
  if (typeof params.include_hidden_files === "boolean") options.includeHiddenFiles = params.include_hidden_files;
  if (typeof params.github_token === "string" && params.github_token.trim() !== "") options.githubToken = params.github_token.trim();
  return options;
}

async function buildTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const result = await buildRepoPrompt(deps(), net(), cfg, optionsFrom(params));
  return {
    success: true,
    results: result.prompt,
    repo: result.repoName,
    included_files: result.includedFiles,
    skipped_files: result.skippedFiles,
    filtered_out: result.filteredOut.length,
    total_chars: result.totalChars,
    truncated: result.truncated,
  };
}

async function listTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await config();
  const result = await listRepoFiles(deps(), net(), cfg, optionsFrom(params));
  const tree = renderFileTree(result.files.map((f) => f.path));
  const lines = [
    `Repository: ${result.repoName}`,
    `Files that would be included (${result.files.length}):`,
    tree,
    result.excluded.length > 0 ? `Filtered out (${result.excluded.length}):\n${result.excluded.map((e) => `- ${e.path}: ${e.reason}`).join("\n")}` : "Nothing filtered out.",
  ];
  return { success: true, results: lines.join("\n\n"), ...result };
}

async function getSettings(): Promise<unknown> {
  const cfg = await config();
  return { success: true, results: JSON.stringify(cfg, null, 2), ...cfg };
}

async function updateSettings(params: Record<string, unknown>): Promise<unknown> {
  const d = deps();
  const cfg = await config();
  const overrides: Record<string, unknown> = {};
  if (params.output_format !== undefined) overrides.outputFormat = params.output_format;
  if (params.include_tree !== undefined) overrides.includeTree = params.include_tree;
  if (params.max_file_chars !== undefined) overrides.maxFileChars = params.max_file_chars;
  if (params.max_total_chars !== undefined) overrides.maxTotalChars = params.max_total_chars;
  if (params.include_hidden_files !== undefined) overrides.includeHiddenFiles = params.include_hidden_files;
  if (params.extra_ignore_patterns !== undefined) overrides.extraIgnorePatterns = params.extra_ignore_patterns;
  if (params.default_ref !== undefined) overrides.defaultRef = params.default_ref;
  const next = normalizeRepoToPromptConfig({ ...cfg, ...overrides });
  await saveRepoToPromptConfig(d, next);
  return { success: true, results: "Repo-to-prompt settings saved.", ...next };
}

exports.build_repo_prompt = (params: Record<string, unknown>) => wrap(buildTool, params);
exports.list_repo_files = (params: Record<string, unknown>) => wrap(listTool, params);
exports.get_repo_to_prompt_settings = () => wrap(getSettings, undefined as never);
exports.update_repo_to_prompt_settings = (params: Record<string, unknown>) => wrap(updateSettings, params);
