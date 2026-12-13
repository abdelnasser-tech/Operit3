/**
 * Repo-to-prompt service: collect files from a local folder or a GitHub
 * repo, then render one prompt text (see repomix.ts).
 *
 * Local folders are walked through Tools.Files. GitHub repos are read
 * through the public GitHub API tree endpoint plus raw file downloads;
 * no token is stored or required, but unauthenticated GitHub API calls
 * are rate-limited (60/hour per IP), so large repos may hit that limit
 * and the error is reported instead of silently returning a partial
 * prompt. A per-call github_token parameter raises the limit; it is
 * never stored or logged.
 */

import { DEFAULT_IGNORE_PATTERNS, filterRepoFiles, renderRepoPrompt, type RepoFile, type RenderResult } from "./repomix";
import { splitExtraIgnorePatterns, type FileDeps, type RepoToPromptConfig } from "./config";

export interface NetCaller {
  http(options: { url: string; method?: string; headers?: Record<string, string> }): Promise<{ statusCode: number; content: string }>;
}

const MAX_LOCAL_FILES = Number.MAX_SAFE_INTEGER;
const MAX_LOCAL_DEPTH = Number.MAX_SAFE_INTEGER;

function joinPath(dir: string, name: string): string {
  return dir === "" ? name : `${dir}/${name}`;
}

function isHidden(name: string): boolean {
  return name.startsWith(".");
}

/** Recursively read every file under a local folder (content included). Paths in the result are relative to the folder, like GitHub tree paths. */
export async function collectLocalFiles(files: FileDeps["files"], root: string): Promise<RepoFile[]> {
  const collected: RepoFile[] = [];
  const visited = new Set<string>();
  async function walk(dir: string, rel: string, depth: number): Promise<void> {
    if (depth > MAX_LOCAL_DEPTH || collected.length >= MAX_LOCAL_FILES) return;
    if (visited.has(dir)) return;
    visited.add(dir);
    let listing: { entries: { name: string; isDirectory: boolean }[] };
    try {
      listing = await files.list(dir);
    } catch {
      return;
    }
    for (const entry of listing.entries) {
      const fullPath = joinPath(dir, entry.name);
      const relPath = rel === "" ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory) {
        await walk(fullPath, relPath, depth + 1);
      } else {
        try {
          const raw = await files.read(fullPath);
          const content = typeof raw === "string" ? raw : raw.content;
          collected.push({ path: relPath, content, size: content.length });
        } catch {
          // Unreadable file: skip it rather than failing the whole prompt.
        }
      }
      if (collected.length >= MAX_LOCAL_FILES) return;
    }
  }
  const exists = await files.exists(root);
  if (!exists.exists) throw new Error(`Local folder not found: ${root}`);
  if (!exists.isDirectory) throw new Error(`Not a folder: ${root}`);
  await walk(root, "", 0);
  return collected;
}

export interface GitHubRepoRef {
  owner: string;
  repo: string;
  ref: string;
}

/** Parse "owner/repo", "owner/repo@ref", or a github.com URL. */
export function parseGitHubSource(source: string): GitHubRepoRef | null {
  const trimmed = source.trim();
  const urlMatch = /^https?:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?(?:\/tree\/([^/]+))?\/?$/.exec(trimmed);
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2], ref: urlMatch[3] ?? "" };
  }
  const shortMatch = /^([^/\s]+)\/([^/\s@]+)(?:@(\S+))?$/.exec(trimmed);
  if (shortMatch) {
    return { owner: shortMatch[1], repo: shortMatch[2], ref: shortMatch[3] ?? "" };
  }
  return null;
}

interface GitHubTreeEntry {
  path: string;
  type: string;
  size?: number;
}

/** Read a GitHub repo via the API tree endpoint and raw file downloads. */
export async function collectGitHubFiles(net: NetCaller, ref: GitHubRepoRef, githubToken?: string): Promise<RepoFile[]> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "Operit-3-Repo-To-Prompt" };
  if (githubToken) headers.Authorization = `Bearer ${githubToken}`;
  const treeUrl = `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/git/trees/${encodeURIComponent(ref.ref)}?recursive=1`;
  const treeResponse = await net.http({ url: treeUrl, method: "GET", headers });
  if (treeResponse.statusCode === 404) throw new Error(`GitHub repo not found: ${ref.owner}/${ref.repo} (or ref ${ref.ref} does not exist)`);
  if (treeResponse.statusCode === 403) throw new Error("GitHub API rate limit reached (60 requests/hour without a token). Pass a github_token to raise it, or try again later.");
  if (treeResponse.statusCode < 200 || treeResponse.statusCode >= 300) throw new Error(`GitHub API error ${treeResponse.statusCode} for ${ref.owner}/${ref.repo}`);
  let tree: { tree?: GitHubTreeEntry[]; truncated?: boolean };
  try {
    tree = JSON.parse(treeResponse.content);
  } catch {
    throw new Error("GitHub API returned an unreadable tree response");
  }
  if (!Array.isArray(tree.tree)) throw new Error("GitHub API returned no file tree");
  if (tree.truncated) throw new Error("GitHub repo tree is too large for one API response; narrow it with include patterns or use a local clone.");
  const blobs = tree.tree.filter((e) => e.type === "blob");
  if (blobs.length > MAX_LOCAL_FILES) throw new Error(`GitHub repo has ${blobs.length} files, over the ${MAX_LOCAL_FILES} limit; narrow it with include patterns.`);
  const files: RepoFile[] = [];
  for (const entry of blobs) {
    const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/${encodeURIComponent(ref.ref)}/${entry.path.split("/").map(encodeURIComponent).join("/")}`;
    const response = await net.http({ url: rawUrl, method: "GET", headers: githubToken ? { Authorization: `Bearer ${githubToken}` } : {} });
    if (response.statusCode < 200 || response.statusCode >= 300) continue;
    files.push({ path: entry.path, content: response.content, size: response.content.length });
  }
  return files;
}

export interface BuildPromptOptions {
  /** Local folder path, or "owner/repo[@ref]" / github.com URL. */
  source: string;
  includePatterns?: string[];
  excludePatterns?: string[];
  format?: "markdown" | "xml";
  includeTree?: boolean;
  maxFileChars?: number;
  maxTotalChars?: number;
  includeHiddenFiles?: boolean;
  extraIgnorePatterns?: string[];
  githubToken?: string;
}

export interface BuildPromptResult extends RenderResult {
  repoName: string;
  source: string;
  filteredOut: { path: string; reason: string }[];
}

async function collectAndFilter(
  deps: FileDeps,
  net: NetCaller,
  config: RepoToPromptConfig,
  options: BuildPromptOptions,
): Promise<{ repoName: string; included: RepoFile[]; excluded: { path: string; reason: string }[] }> {
  const source = options.source.trim();
  if (!source) throw new Error("source is required: a local folder path or owner/repo");
  const github = parseGitHubSource(source);
  let files: RepoFile[];
  let repoName: string;
  if (github) {
    // A string with a slash could be a local path or owner/repo. Prefer the
    // local folder when it exists; otherwise treat it as GitHub.
    const exists = await deps.files.exists(source).catch(() => ({ exists: false }));
    if (exists.exists) {
      files = await collectLocalFiles(deps.files, source);
      repoName = source.split("/").pop() || source;
    } else {
      const ref: GitHubRepoRef = { ...github, ref: github.ref || config.defaultRef };
      files = await collectGitHubFiles(net, ref, options.githubToken);
      repoName = `${ref.owner}/${ref.repo}@${ref.ref}`;
    }
  } else {
    files = await collectLocalFiles(deps.files, source);
    repoName = source.split("/").pop() || source;
  }
  const ignore = [...DEFAULT_IGNORE_PATTERNS, ...splitExtraIgnorePatterns(config.extraIgnorePatterns), ...(options.extraIgnorePatterns ?? [])];
  const { included, excluded } = filterRepoFiles(files, {
    ignorePatterns: ignore,
    includePatterns: options.includePatterns,
    excludePatterns: options.excludePatterns,
    includeHiddenFiles: options.includeHiddenFiles ?? config.includeHiddenFiles,
  });
  return { repoName, included, excluded };
}

export async function buildRepoPrompt(
  deps: FileDeps,
  net: NetCaller,
  config: RepoToPromptConfig,
  options: BuildPromptOptions,
): Promise<BuildPromptResult> {
  const { repoName, included, excluded } = await collectAndFilter(deps, net, config, options);
  const rendered = renderRepoPrompt(included, {
    format: options.format ?? config.outputFormat,
    includeTree: options.includeTree ?? config.includeTree,
    maxFileChars: options.maxFileChars ?? config.maxFileChars,
    maxTotalChars: options.maxTotalChars ?? config.maxTotalChars,
    repoName,
  });
  return { ...rendered, repoName, source: options.source.trim(), filteredOut: excluded };
}

export async function listRepoFiles(
  deps: FileDeps,
  net: NetCaller,
  config: RepoToPromptConfig,
  options: BuildPromptOptions,
): Promise<{ repoName: string; files: { path: string; size: number }[]; excluded: { path: string; reason: string }[] }> {
  const { repoName, included, excluded } = await collectAndFilter(deps, net, config, options);
  return {
    repoName,
    files: included.map((f) => ({ path: f.path, size: f.size })),
    excluded,
  };
}
