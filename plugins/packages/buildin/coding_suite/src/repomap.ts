import { config, join, type CodingSettings } from "./config";

/**
 * Workspace code index (repo map) for Coding Suite.
 *
 * Symbols are extracted with line regexes, the same approach AndroidHarness
 * uses, extended to the languages in this tree (Rust, Dart, Go, C family,
 * Ruby, PHP, Swift). There is no AST and no language server here, so
 * definitions are declarations matched by pattern and caller/callee results
 * are text approximations. Every surface that shows this data says so.
 *
 * The index is stored per workspace in the package config, keyed by
 * relative path with file size and modification time, so a refresh only
 * re-reads files that changed. Nothing is written into the workspace.
 */

export interface SymbolInfo {
    name: string;
    kind: string;
    signature: string;
    line: number;
}

export interface IndexedFile {
    size: number;
    lastModified: string;
    symbols: SymbolInfo[];
}

export interface WorkspaceIndex {
    workspace: string;
    updatedAt: number;
    files: Record<string, IndexedFile>;
    /** Indexable files seen on the last walk, before the max-files limit. */
    totalFilesSeen: number;
    /** True when the max-files limit cut the walk short. */
    truncatedByLimit: boolean;
    /** Files skipped because they exceeded the max file characters setting. */
    skippedLargeFiles: number;
}

export interface IndexSummary {
    workspace: string;
    files: number;
    symbols: number;
    bytes: number;
    updatedAt: number;
    totalFilesSeen: number;
    truncatedByLimit: boolean;
    skippedLargeFiles: number;
}

export interface RefreshResult {
    index: WorkspaceIndex;
    changedFiles: number;
    reusedFiles: number;
    removedFiles: number;
}

/** File access the indexer needs, injectable for tests. */
export interface RepoMapDeps {
    list(path: string): Promise<{ entries: { name: string; isDirectory: boolean; size: number; lastModified: string }[] }>;
    read(path: string): Promise<{ content: string }>;
    grep(path: string, pattern: string, options?: { max_results?: number; context_lines?: number }):
        Promise<{ matches: { filePath: string; lineMatches: { lineNumber: number; lineContent: string }[] }[]; totalMatches: number }>;
    loadIndexes(): Promise<Record<string, WorkspaceIndex>>;
    saveIndexes(indexes: Record<string, WorkspaceIndex>): Promise<void>;
    now(): number;
}

const INDEXABLE_EXTENSIONS = new Set([
    "kt", "kts", "java", "scala", "groovy",
    "py", "pyw",
    "js", "ts", "jsx", "tsx", "mjs", "cjs",
    "sh", "bash", "zsh",
    "rs", "dart", "go",
    "c", "h", "cpp", "hpp", "cc", "cxx", "cs",
    "rb", "php", "swift", "lua",
]);

export const DEFAULT_IGNORE_DIRS = [
    ".git", "node_modules", "dist", "tests-dist", "build", "target",
    ".dart_tool", ".gradle", "vendor", "__pycache__", ".idea", ".vscode",
].join("\n");

function extensionOf(relPath: string): string {
    const name = relPath.slice(relPath.lastIndexOf("/") + 1);
    const dot = name.lastIndexOf(".");
    return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function isIndexable(relPath: string, extraExtensions: string): boolean {
    const ext = extensionOf(relPath);
    if (INDEXABLE_EXTENSIONS.has(ext)) return true;
    return extraExtensions.split(/[\s,]+/).map((value) => value.replace(/^\./, "").toLowerCase())
        .filter((value) => value !== "").includes(ext);
}

function signatureOf(line: string): string {
    let sig = line.split("{")[0].split("=")[0].trim().replace(/;$/, "").replace(/:$/, "");
    if (sig.length > 90) sig = sig.slice(0, 87) + "...";
    return sig;
}

interface DeclPattern { pattern: RegExp; kindGroup: number; nameGroup: number; }

const KT_JAVA: DeclPattern = {
    pattern: /^(?:@\w+(?:\([^)]*\))?\s+)*(?:(?:public|private|protected|internal|abstract|final|open|sealed|data|enum|override|suspend|inline|value|const|static)\s+)*((?:data\s+)?class|(?:sealed\s+)?class|(?:enum\s+)?class|interface|object|fun|val|var|typealias)\s+([A-Za-z0-9_]+)/,
    kindGroup: 1, nameGroup: 2,
};
const PY: DeclPattern = {
    pattern: /^(class|def|async\s+def)\s+([A-Za-z0-9_]+)\s*(?:\(.*\))?\s*:/,
    kindGroup: 1, nameGroup: 2,
};
const JS_TS: DeclPattern = {
    pattern: /^(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:async\s+)?(class|interface|type|enum|function|const|let|var)\s+([A-Za-z0-9_]+)/,
    kindGroup: 1, nameGroup: 2,
};
const SH: DeclPattern = {
    pattern: /^(?:function\s+)?([A-Za-z0-9_]+)\s*\(\)\s*\{/,
    kindGroup: 0, nameGroup: 1,
};
const RS: DeclPattern = {
    pattern: /^(?:pub(?:\([^)]*\))?\s+)?(?:async\s+|unsafe\s+|const\s+)*(fn|struct|enum|trait|impl|type|mod|macro_rules!)\s+([A-Za-z0-9_]+)/,
    kindGroup: 1, nameGroup: 2,
};
const DART: DeclPattern = {
    pattern: /^(?:abstract\s+|sealed\s+|base\s+|final\s+|interface\s+|mixin\s+)*(class|enum|extension|mixin|typedef)\s+([A-Za-z0-9_]+)/,
    kindGroup: 1, nameGroup: 2,
};
const DART_FN: DeclPattern = {
    pattern: /^(?:static\s+|external\s+)?(?:Future<[^>]*>|Stream<[^>]*>|[A-Za-z_][\w<>?,\s]*?)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*\)\s*(?:async\s*)?\{/,
    kindGroup: 0, nameGroup: 1,
};
const GO: DeclPattern = {
    pattern: /^func\s+(?:\([^)]*\)\s+)?([A-Za-z0-9_]+)\s*\(|^type\s+([A-Za-z0-9_]+)\s+/,
    kindGroup: 0, nameGroup: 1,
};
const C_FAMILY: DeclPattern = {
    pattern: /^(?:class|struct|enum|interface|namespace)\s+([A-Za-z0-9_]+)/,
    kindGroup: 0, nameGroup: 1,
};
const RB: DeclPattern = {
    pattern: /^(class|module|def)\s+([A-Za-z0-9_:]+)/,
    kindGroup: 1, nameGroup: 2,
};
const PHP: DeclPattern = {
    pattern: /^(?:abstract\s+|final\s+)?(class|interface|trait|function)\s+([A-Za-z0-9_]+)/,
    kindGroup: 1, nameGroup: 2,
};
const SWIFT: DeclPattern = {
    pattern: /^(?:public\s+|private\s+|internal\s+|fileprivate\s+|open\s+|final\s+)*(class|struct|enum|protocol|extension|func)\s+([A-Za-z0-9_]+)/,
    kindGroup: 1, nameGroup: 2,
};
const LUA: DeclPattern = {
    pattern: /^(?:local\s+)?function\s+([A-Za-z0-9_.:]+)\s*\(/,
    kindGroup: 0, nameGroup: 1,
};

function patternsFor(ext: string): DeclPattern[] {
    switch (ext) {
        case "kt": case "kts": case "java": case "scala": case "groovy": return [KT_JAVA];
        case "py": case "pyw": return [PY];
        case "js": case "ts": case "jsx": case "tsx": case "mjs": case "cjs": return [JS_TS];
        case "sh": case "bash": case "zsh": return [SH];
        case "rs": return [RS];
        case "dart": return [DART, DART_FN];
        case "go": return [GO];
        case "c": case "h": case "cpp": case "hpp": case "cc": case "cxx": case "cs": return [C_FAMILY];
        case "rb": return [RB];
        case "php": return [PHP];
        case "swift": return [SWIFT];
        case "lua": return [LUA];
        default: return [JS_TS, PY, KT_JAVA];
    }
}

const COMMENT_PREFIXES = ["//", "/*", "*", "#", "--"];

/** Extracts declaration symbols from one file, capped at maxSymbols. */
export function extractSymbols(relPath: string, content: string, maxSymbols: number): SymbolInfo[] {
    const patterns = patternsFor(extensionOf(relPath));
    const result: SymbolInfo[] = [];
    const lines = content.split("\n");
    for (let index = 0; index < lines.length && result.length < maxSymbols; index++) {
        const trimmed = lines[index].trim();
        if (trimmed === "" || COMMENT_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) continue;
        if (trimmed.startsWith("package ") || trimmed.startsWith("import ") || trimmed.startsWith("use ")) continue;
        for (const decl of patterns) {
            const match = decl.pattern.exec(trimmed);
            if (!match) continue;
            const name = match[decl.nameGroup] ?? match[2] ?? "";
            if (name === "") continue;
            const kind = decl.kindGroup > 0 ? (match[decl.kindGroup] ?? "decl") : "function";
            result.push({ name, kind, signature: signatureOf(trimmed), line: index + 1 });
            break;
        }
    }
    return result;
}

/** Rough token estimate used for the injection budget, 4 characters per token. */
export function estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
}

const MAJOR_KINDS = ["class", "interface", "struct", "enum", "trait", "protocol", "object", "module", "type", "typedef", "extension", "mixin"];

/**
 * Formats the index as a compact outline inside the character budget.
 * Tier 1 full signatures, tier 2 major types and top-level functions,
 * tier 3 file paths only, then hard truncation with an explicit note.
 */
export function generateRepoMap(index: WorkspaceIndex, maxChars: number): string {
    const entries = Object.entries(index.files)
        .map(([relPath, file]) => ({ relPath, symbols: file.symbols }))
        .sort((a, b) => a.relPath.localeCompare(b.relPath));
    if (entries.length === 0) return "";
    const budget = maxChars > 0 ? maxChars : Number.MAX_SAFE_INTEGER;
    const tier1 = outline(entries, true);
    if (tier1.length <= budget) return tier1;
    const tier2 = outline(entries, false);
    if (tier2.length <= budget) return tier2;
    const tier3 = outline(entries.map((entry) => ({ relPath: entry.relPath, symbols: [] })), false);
    if (tier3.length <= budget) return tier3;
    return tier3.slice(0, Math.max(0, budget - 40)) + "\n... (more files, raise the repo map token budget in Coding Suite settings)";
}

function outline(entries: { relPath: string; symbols: SymbolInfo[] }[], allSymbols: boolean): string {
    const lines: string[] = [];
    let lastDir = "";
    for (const entry of entries) {
        const slash = entry.relPath.lastIndexOf("/");
        const dir = slash >= 0 ? entry.relPath.slice(0, slash) : "";
        const fileName = slash >= 0 ? entry.relPath.slice(slash + 1) : entry.relPath;
        if (dir !== lastDir) {
            if (lines.length > 0) lines.push("");
            if (dir !== "") lines.push(dir + "/");
            lastDir = dir;
        }
        const prefix = dir !== "" ? "  " : "";
        lines.push(prefix + fileName);
        const symbols = allSymbols ? entry.symbols
            : entry.symbols.filter((symbol) =>
                MAJOR_KINDS.some((kind) => symbol.kind.includes(kind))
                || symbol.kind === "def" || symbol.kind === "function" || symbol.kind === "fn" || symbol.kind === "func"
            ).slice(0, 10);
        for (const symbol of symbols) {
            lines.push(prefix + "  | " + symbol.signature + "  (line " + symbol.line + ")");
        }
    }
    return lines.join("\n").trimEnd();
}

function ignoreSet(settings: CodingSettings): Set<string> {
    return new Set(settings.repoMapIgnoreDirs.split("\n").map((line) => line.trim()).filter((line) => line !== ""));
}

interface Candidate { relPath: string; size: number; lastModified: string; }

async function walk(deps: RepoMapDeps, workspace: string, settings: CodingSettings): Promise<Candidate[]> {
    const ignored = ignoreSet(settings);
    const candidates: Candidate[] = [];
    const queue: string[] = [""];
    while (queue.length > 0) {
        const dir = queue.shift() as string;
        let listing;
        try {
            listing = await deps.list(dir === "" ? workspace : join(workspace, dir));
        } catch (_error) {
            continue;
        }
        const entries = [...listing.entries].sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
            const relPath = dir === "" ? entry.name : dir + "/" + entry.name;
            if (entry.isDirectory) {
                if (ignored.has(entry.name)) continue;
                if (!settings.repoMapIncludeHidden && entry.name.startsWith(".")) continue;
                queue.push(relPath);
            } else if (isIndexable(relPath, settings.repoMapExtraExtensions)) {
                if (!settings.repoMapIncludeHidden && entry.name.startsWith(".")) continue;
                candidates.push({ relPath, size: entry.size, lastModified: entry.lastModified });
            }
        }
    }
    return candidates.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

/**
 * Refreshes one workspace index incrementally: files whose size and
 * modification time match the stored entry keep their symbols without a
 * re-read, changed and new files are read, deleted files drop out.
 * force re-reads everything.
 */
export async function refreshIndex(
    deps: RepoMapDeps, workspace: string, settings: CodingSettings, force = false,
): Promise<RefreshResult> {
    const indexes = await deps.loadIndexes();
    const previous = indexes[workspace];
    const candidates = await walk(deps, workspace, settings);
    const limit = settings.repoMapMaxFiles > 0 ? settings.repoMapMaxFiles : candidates.length;
    const selected = candidates.slice(0, limit);
    const files: Record<string, IndexedFile> = {};
    let changedFiles = 0;
    let reusedFiles = 0;
    let skippedLargeFiles = 0;
    for (const candidate of selected) {
        const cached = previous?.files[candidate.relPath];
        if (!force && cached && cached.size === candidate.size && cached.lastModified === candidate.lastModified) {
            files[candidate.relPath] = cached;
            reusedFiles++;
            continue;
        }
        if (settings.repoMapMaxFileChars > 0 && candidate.size > settings.repoMapMaxFileChars) {
            skippedLargeFiles++;
            files[candidate.relPath] = { size: candidate.size, lastModified: candidate.lastModified, symbols: [] };
            changedFiles++;
            continue;
        }
        let content = "";
        try {
            content = (await deps.read(join(workspace, candidate.relPath))).content;
        } catch (_error) {
            content = "";
        }
        files[candidate.relPath] = {
            size: candidate.size,
            lastModified: candidate.lastModified,
            symbols: extractSymbols(candidate.relPath, content, settings.repoMapMaxSymbolsPerFile),
        };
        changedFiles++;
    }
    const removedFiles = previous
        ? Object.keys(previous.files).filter((relPath) => !(relPath in files)).length
        : 0;
    const index: WorkspaceIndex = {
        workspace,
        updatedAt: deps.now(),
        files,
        totalFilesSeen: candidates.length,
        truncatedByLimit: candidates.length > selected.length,
        skippedLargeFiles,
    };
    indexes[workspace] = index;
    await deps.saveIndexes(indexes);
    return { index, changedFiles, reusedFiles, removedFiles };
}

export function summarizeIndex(index: WorkspaceIndex): IndexSummary {
    const files = Object.values(index.files);
    return {
        workspace: index.workspace,
        files: files.length,
        symbols: files.reduce((sum, file) => sum + file.symbols.length, 0),
        bytes: JSON.stringify(index).length,
        updatedAt: index.updatedAt,
        totalFilesSeen: index.totalFilesSeen,
        truncatedByLimit: index.truncatedByLimit,
        skippedLargeFiles: index.skippedLargeFiles,
    };
}

export async function listIndexSummaries(deps: RepoMapDeps): Promise<IndexSummary[]> {
    const indexes = await deps.loadIndexes();
    return Object.values(indexes).map(summarizeIndex)
        .sort((a, b) => a.workspace.localeCompare(b.workspace));
}

/** Clears one workspace index, or every index when workspace is omitted. */
export async function clearIndexes(deps: RepoMapDeps, workspace?: string): Promise<number> {
    const indexes = await deps.loadIndexes();
    if (workspace !== undefined) {
        const existed = workspace in indexes ? 1 : 0;
        delete indexes[workspace];
        await deps.saveIndexes(indexes);
        return existed;
    }
    const count = Object.keys(indexes).length;
    await deps.saveIndexes({});
    return count;
}

export interface SymbolDefinition { relPath: string; symbol: SymbolInfo; match: "exact" | "prefix" | "substring"; }

export function findDefinitions(index: WorkspaceIndex, query: string, maxResults: number): SymbolDefinition[] {
    const needle = query.toLowerCase();
    const found: SymbolDefinition[] = [];
    for (const [relPath, file] of Object.entries(index.files)) {
        for (const symbol of file.symbols) {
            const name = symbol.name.toLowerCase();
            const match = name === needle ? "exact" : name.startsWith(needle) ? "prefix"
                : name.includes(needle) ? "substring" : null;
            if (match) found.push({ relPath, symbol, match });
        }
    }
    const rank = { exact: 0, prefix: 1, substring: 2 } as const;
    return found.sort((a, b) => rank[a.match] - rank[b.match]
        || a.symbol.name.localeCompare(b.symbol.name)
        || a.relPath.localeCompare(b.relPath)).slice(0, maxResults);
}

/**
 * Approximate callees: indexed symbol names mentioned in the lines between
 * a definition and the next definition in the same file. Text matching
 * only, no AST, so same-name symbols in other files can appear.
 */
export function approximateCallees(
    index: WorkspaceIndex, definition: SymbolDefinition, bodyLines: string[],
): string[] {
    const known = new Set<string>();
    for (const file of Object.values(index.files)) {
        for (const symbol of file.symbols) known.add(symbol.name);
    }
    const callees = new Set<string>();
    for (const line of bodyLines) {
        for (const match of line.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
            const name = match[1];
            if (name !== definition.symbol.name && known.has(name)) callees.add(name);
        }
    }
    return [...callees].sort();
}

/** Default dependencies backed by the host file tools and package config. */
export function hostDeps(): RepoMapDeps {
    return {
        list: (path) => Tools.Files.list(path),
        read: (path) => Tools.Files.read(path),
        grep: (path, pattern, options) => Tools.Files.grep(path, pattern, options),
        async loadIndexes() {
            const store = await PluginConfig.use("repoMap", { indexes: {} as Record<string, WorkspaceIndex> });
            return store.indexes ?? {};
        },
        async saveIndexes(indexes) {
            const store = await PluginConfig.use("repoMap", { indexes: {} as Record<string, WorkspaceIndex> });
            store.indexes = indexes;
            await PluginConfig.flush(store);
        },
        now: () => Date.now(),
    };
}

/** Resolves the workspace for a tool call: explicit path, else latest chat binding. */
export async function resolveWorkspace(explicit: unknown): Promise<string> {
    if (typeof explicit === "string" && explicit.trim() !== "") return explicit.trim();
    const settings = await config();
    const bindings = Object.values(settings.bindings ?? {});
    for (let index = bindings.length - 1; index >= 0; index--) {
        if (bindings[index].workspace) return bindings[index].workspace as string;
    }
    throw new Error("No workspace is bound to a chat yet. Pass the workspace path explicitly.");
}
