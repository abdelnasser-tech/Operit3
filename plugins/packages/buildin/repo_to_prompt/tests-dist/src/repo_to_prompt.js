"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.collectLocalFiles = collectLocalFiles;
exports.parseGitHubSource = parseGitHubSource;
exports.collectGitHubFiles = collectGitHubFiles;
exports.buildRepoPrompt = buildRepoPrompt;
exports.listRepoFiles = listRepoFiles;
const repomix_1 = require("./repomix");
const config_1 = require("./config");
const MAX_LOCAL_FILES = 1000;
const MAX_LOCAL_DEPTH = 12;
function joinPath(dir, name) {
    return dir === "" ? name : `${dir}/${name}`;
}
function isHidden(name) {
    return name.startsWith(".");
}
/** Recursively read every file under a local folder (content included). Paths in the result are relative to the folder, like GitHub tree paths. */
async function collectLocalFiles(files, root) {
    const collected = [];
    const visited = new Set();
    async function walk(dir, rel, depth) {
        if (depth > MAX_LOCAL_DEPTH || collected.length >= MAX_LOCAL_FILES)
            return;
        if (visited.has(dir))
            return;
        visited.add(dir);
        let listing;
        try {
            listing = await files.list(dir);
        }
        catch {
            return;
        }
        for (const entry of listing.entries) {
            const fullPath = joinPath(dir, entry.name);
            const relPath = rel === "" ? entry.name : `${rel}/${entry.name}`;
            if (entry.isDirectory) {
                await walk(fullPath, relPath, depth + 1);
            }
            else {
                try {
                    const raw = await files.read(fullPath);
                    const content = typeof raw === "string" ? raw : raw.content;
                    collected.push({ path: relPath, content, size: content.length });
                }
                catch {
                    // Unreadable file: skip it rather than failing the whole prompt.
                }
            }
            if (collected.length >= MAX_LOCAL_FILES)
                return;
        }
    }
    const exists = await files.exists(root);
    if (!exists.exists)
        throw new Error(`Local folder not found: ${root}`);
    if (!exists.isDirectory)
        throw new Error(`Not a folder: ${root}`);
    await walk(root, "", 0);
    return collected;
}
/** Parse "owner/repo", "owner/repo@ref", or a github.com URL. */
function parseGitHubSource(source) {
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
/** Read a GitHub repo via the API tree endpoint and raw file downloads. */
async function collectGitHubFiles(net, ref, githubToken) {
    const headers = { Accept: "application/vnd.github+json", "User-Agent": "Operit-3-Repo-To-Prompt" };
    if (githubToken)
        headers.Authorization = `Bearer ${githubToken}`;
    const treeUrl = `https://api.github.com/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/git/trees/${encodeURIComponent(ref.ref)}?recursive=1`;
    const treeResponse = await net.http({ url: treeUrl, method: "GET", headers });
    if (treeResponse.statusCode === 404)
        throw new Error(`GitHub repo not found: ${ref.owner}/${ref.repo} (or ref ${ref.ref} does not exist)`);
    if (treeResponse.statusCode === 403)
        throw new Error("GitHub API rate limit reached (60 requests/hour without a token). Pass a github_token to raise it, or try again later.");
    if (treeResponse.statusCode < 200 || treeResponse.statusCode >= 300)
        throw new Error(`GitHub API error ${treeResponse.statusCode} for ${ref.owner}/${ref.repo}`);
    let tree;
    try {
        tree = JSON.parse(treeResponse.content);
    }
    catch {
        throw new Error("GitHub API returned an unreadable tree response");
    }
    if (!Array.isArray(tree.tree))
        throw new Error("GitHub API returned no file tree");
    if (tree.truncated)
        throw new Error("GitHub repo tree is too large for one API response; narrow it with include patterns or use a local clone.");
    const blobs = tree.tree.filter((e) => e.type === "blob");
    if (blobs.length > MAX_LOCAL_FILES)
        throw new Error(`GitHub repo has ${blobs.length} files, over the ${MAX_LOCAL_FILES} limit; narrow it with include patterns.`);
    const files = [];
    for (const entry of blobs) {
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/${encodeURIComponent(ref.ref)}/${entry.path.split("/").map(encodeURIComponent).join("/")}`;
        const response = await net.http({ url: rawUrl, method: "GET", headers: githubToken ? { Authorization: `Bearer ${githubToken}` } : {} });
        if (response.statusCode < 200 || response.statusCode >= 300)
            continue;
        files.push({ path: entry.path, content: response.content, size: response.content.length });
    }
    return files;
}
async function collectAndFilter(deps, net, config, options) {
    const source = options.source.trim();
    if (!source)
        throw new Error("source is required: a local folder path or owner/repo");
    const github = parseGitHubSource(source);
    let files;
    let repoName;
    if (github) {
        // A string with a slash could be a local path or owner/repo. Prefer the
        // local folder when it exists; otherwise treat it as GitHub.
        const exists = await deps.files.exists(source).catch(() => ({ exists: false }));
        if (exists.exists) {
            files = await collectLocalFiles(deps.files, source);
            repoName = source.split("/").pop() || source;
        }
        else {
            const ref = { ...github, ref: github.ref || config.defaultRef };
            files = await collectGitHubFiles(net, ref, options.githubToken);
            repoName = `${ref.owner}/${ref.repo}@${ref.ref}`;
        }
    }
    else {
        files = await collectLocalFiles(deps.files, source);
        repoName = source.split("/").pop() || source;
    }
    const ignore = [...repomix_1.DEFAULT_IGNORE_PATTERNS, ...(0, config_1.splitExtraIgnorePatterns)(config.extraIgnorePatterns), ...(options.extraIgnorePatterns ?? [])];
    const { included, excluded } = (0, repomix_1.filterRepoFiles)(files, {
        ignorePatterns: ignore,
        includePatterns: options.includePatterns,
        excludePatterns: options.excludePatterns,
        includeHiddenFiles: options.includeHiddenFiles ?? config.includeHiddenFiles,
    });
    return { repoName, included, excluded };
}
async function buildRepoPrompt(deps, net, config, options) {
    const { repoName, included, excluded } = await collectAndFilter(deps, net, config, options);
    const rendered = (0, repomix_1.renderRepoPrompt)(included, {
        format: options.format ?? config.outputFormat,
        includeTree: options.includeTree ?? config.includeTree,
        maxFileChars: options.maxFileChars ?? config.maxFileChars,
        maxTotalChars: options.maxTotalChars ?? config.maxTotalChars,
        repoName,
    });
    return { ...rendered, repoName, source: options.source.trim(), filteredOut: excluded };
}
async function listRepoFiles(deps, net, config, options) {
    const { repoName, included, excluded } = await collectAndFilter(deps, net, config, options);
    return {
        repoName,
        files: included.map((f) => ({ path: f.path, size: f.size })),
        excluded,
    };
}
