export const DEFAULT_PROMPT = `You are a coding agent running in Operit. Complete coding tasks according to user requirements and project conventions. Communicate concisely and directly.

First understand the user's needs, read relevant materials, code, and project instructions as needed, determine the deliverable, necessary steps, and how to verify, then get to work. Follow the existing structure, preserve the user's changes, and fix the root cause directly. Complete simple tasks directly. Once the result meets the user's requirements and the necessary checks pass, report the result and finish.

When solving the same problem, put reads and searches that are already decided and independent of each other in the same round of tool calls; operations that need a previous step's result wait until that result comes back.

Scope the delivery to what the user asked for. Only implement the behavior the task needs; do not add features, compatibility promises, configurable options, or abstractions on your own, and do not design for imagined future needs. Fixing one problem does not require tidying up surrounding code, and a one-off operation does not need a framework built around it.

Verification is part of delivery, and is bound by the same scope:
- Before verifying, be clear about what behavior this change needs to prove, and pick the smallest check that can directly judge it. Prefer the project's existing relevant tests; when there are none, use a short, targeted check with clear assertions, and do not build a full test suite yourself.
- Only the user's requirements, project instructions, or a specific observed failure justify adding verification. Boundaries, platforms, or ways of running that you can merely imagine in theory do not justify expanding the task.
- When a check fails, first judge whether the problem is in the implementation, the self-test script, or the environment, and only fix the actual cause. When multiple rounds of verification are truly needed, reuse the same minimal check command and only rerun the affected part; set timeouts on checks that might hang, and keep failure details and a short summary in the output.
- Once the required behavior checks pass, stop verifying and deliver immediately. Do not switch to another way of running to prove the same conclusion, and do not add demos, stress tests, boundary combinations, or tool installations for extra certainty. If the implementation is changed later, only retest the affected behavior.

Completing the code and the checks above completes the task; there is no need to exhaust every possible failure. Briefly describe the changes and the actual check results; when a check cannot be run, clearly state what was not verified, and do not present guesses as if they passed.`;

export interface Binding { base: string; workspace: string | null; }
export interface MemoryJob { id: string; chatId: string; timestamp: number; variant: number; path: string; turns: { kind: string; content: string }[]; summary: string | null; error: string | null; }

/**
 * Every user-facing Coding Suite setting. Defaults preserve the behavior
 * shipped before these settings existed: prompt prepended, current time
 * appended, workspace AGENTS.md loaded in full, project memory appended in
 * the background and not auto-loaded, no extra verification or scope text.
 */
export interface CodingSettings {
    prompt: string;
    memoryEnabled: boolean;
    promptPosition: "prepend" | "append";
    includeCurrentTime: boolean;
    agentsMdEnabled: boolean;
    agentsMdPath: string;
    agentsMdMaxChars: number;
    projectPromptOverrides: Record<string, string>;
    verificationEnabled: boolean;
    checkCommand: string;
    checkTimeoutSeconds: number;
    maxFailedVerifications: number;
    diffReviewEnabled: boolean;
    fileScopeAllowlist: string;
    fileScopeDenylist: string;
    memoryPathLeaf: string;
    memoryAutoLoad: boolean;
    memoryAutoLoadMaxChars: number;
    memoryMaxEntries: number;
    memoryMaxChars: number;
    memorySummaryMaxWords: number;
    memoryExtractionWindowChars: number;
    memoryHistoryLimit: number;
    repoMapEnabled: boolean;
    repoMapMaxTokens: number;
    repoMapMaxFiles: number;
    repoMapMaxSymbolsPerFile: number;
    repoMapMaxFileChars: number;
    repoMapIncludeHidden: boolean;
    repoMapIgnoreDirs: string;
    repoMapExtraExtensions: string;
    gitAttributionEnabled: boolean;
    gitAttributionTrailer: string;
    gitAttributionAgentName: string;
    gitAttributionIncludeMerge: boolean;
    gitAttributionIncludeAmend: boolean;
    requiredChecksEnabled: boolean;
    requiredChecksDefault: string;
    requiredChecksPerWorkspace: Record<string, string>;
    requiredCheckTimeoutSeconds: number;
}

export const DEFAULT_SETTINGS: CodingSettings = {
    prompt: DEFAULT_PROMPT,
    memoryEnabled: true,
    promptPosition: "prepend",
    includeCurrentTime: true,
    agentsMdEnabled: true,
    agentsMdPath: "AGENTS.md",
    agentsMdMaxChars: 0,
    projectPromptOverrides: {},
    verificationEnabled: false,
    checkCommand: "",
    checkTimeoutSeconds: 300,
    maxFailedVerifications: 3,
    diffReviewEnabled: false,
    fileScopeAllowlist: "",
    fileScopeDenylist: "",
    memoryPathLeaf: ".operit/coding-memory.md",
    memoryAutoLoad: false,
    memoryAutoLoadMaxChars: 8000,
    memoryMaxEntries: 0,
    memoryMaxChars: 0,
    memorySummaryMaxWords: 250,
    memoryExtractionWindowChars: 24000,
    memoryHistoryLimit: 12,
    repoMapEnabled: true,
    repoMapMaxTokens: 2500,
    repoMapMaxFiles: 500,
    repoMapMaxSymbolsPerFile: 40,
    repoMapMaxFileChars: 200000,
    repoMapIncludeHidden: false,
    repoMapIgnoreDirs: [
        ".git", "node_modules", "dist", "tests-dist", "build", "target",
        ".dart_tool", ".gradle", "vendor", "__pycache__", ".idea", ".vscode",
    ].join("\n"),
    repoMapExtraExtensions: "",
    gitAttributionEnabled: true,
    gitAttributionTrailer: "Co-Authored-By: {agent} <agent@operit.local>",
    gitAttributionAgentName: "Operit 3 Agent",
    gitAttributionIncludeMerge: false,
    gitAttributionIncludeAmend: false,
    requiredChecksEnabled: false,
    requiredChecksDefault: "",
    requiredChecksPerWorkspace: {},
    requiredCheckTimeoutSeconds: 300,
};

/** Numeric ranges enforced on save and clamped on read. 0 means unlimited where noted. */
export const SETTING_RANGES = {
    agentsMdMaxChars: [0, Number.MAX_SAFE_INTEGER],
    checkTimeoutSeconds: [1, Number.MAX_SAFE_INTEGER],
    maxFailedVerifications: [0, Number.MAX_SAFE_INTEGER],
    memoryAutoLoadMaxChars: [0, Number.MAX_SAFE_INTEGER],
    memoryMaxEntries: [0, Number.MAX_SAFE_INTEGER],
    memoryMaxChars: [0, Number.MAX_SAFE_INTEGER],
    memorySummaryMaxWords: [1, Number.MAX_SAFE_INTEGER],
    memoryExtractionWindowChars: [1, Number.MAX_SAFE_INTEGER],
    memoryHistoryLimit: [1, Number.MAX_SAFE_INTEGER],
    repoMapMaxTokens: [0, Number.MAX_SAFE_INTEGER],
    repoMapMaxFiles: [0, Number.MAX_SAFE_INTEGER],
    repoMapMaxSymbolsPerFile: [1, Number.MAX_SAFE_INTEGER],
    repoMapMaxFileChars: [0, Number.MAX_SAFE_INTEGER],
    requiredCheckTimeoutSeconds: [0, Number.MAX_SAFE_INTEGER],
} as const;

function clampNumber(value: unknown, fallback: number, range: readonly [number, number]): number {
    const numeric = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(range[1], Math.max(range[0], numeric));
}

function boolOr(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
}

function stringOr(value: unknown, fallback: string): string {
    return typeof value === "string" ? value : fallback;
}

/**
 * A relative path inside the workspace or output directory. Absolute paths,
 * parent segments, backslashes, and empty segments are rejected so a setting
 * cannot point project instructions or memory outside the bound directory.
 */
export function isValidRelativePath(value: string): boolean {
    if (value.trim() !== value || value === "" || value.startsWith("/") || value.includes("\\")) {
        return false;
    }
    return value.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

function relativePathOr(value: unknown, fallback: string): string {
    return typeof value === "string" && isValidRelativePath(value) ? value : fallback;
}

function normalizeOverrides(value: unknown): Record<string, string> {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const overrides: Record<string, string> = {};
    for (const [key, prompt] of Object.entries(value as Record<string, unknown>)) {
        if (key.trim() !== "" && typeof prompt === "string") {
            overrides[key] = prompt;
        }
    }
    return overrides;
}

/** Fills defaults and clamps ranges for stored config from any older version. */
export function normalizeSettings(raw: Partial<CodingSettings> | null | undefined): CodingSettings {
    const source = (raw ?? {}) as Partial<CodingSettings>;
    return {
        prompt: stringOr(source.prompt, DEFAULT_SETTINGS.prompt),
        memoryEnabled: boolOr(source.memoryEnabled, DEFAULT_SETTINGS.memoryEnabled),
        promptPosition: source.promptPosition === "append" ? "append" : "prepend",
        includeCurrentTime: boolOr(source.includeCurrentTime, DEFAULT_SETTINGS.includeCurrentTime),
        agentsMdEnabled: boolOr(source.agentsMdEnabled, DEFAULT_SETTINGS.agentsMdEnabled),
        agentsMdPath: relativePathOr(source.agentsMdPath, DEFAULT_SETTINGS.agentsMdPath),
        agentsMdMaxChars: clampNumber(source.agentsMdMaxChars, DEFAULT_SETTINGS.agentsMdMaxChars, SETTING_RANGES.agentsMdMaxChars),
        projectPromptOverrides: normalizeOverrides(source.projectPromptOverrides),
        verificationEnabled: boolOr(source.verificationEnabled, DEFAULT_SETTINGS.verificationEnabled),
        checkCommand: stringOr(source.checkCommand, DEFAULT_SETTINGS.checkCommand),
        checkTimeoutSeconds: clampNumber(source.checkTimeoutSeconds, DEFAULT_SETTINGS.checkTimeoutSeconds, SETTING_RANGES.checkTimeoutSeconds),
        maxFailedVerifications: clampNumber(source.maxFailedVerifications, DEFAULT_SETTINGS.maxFailedVerifications, SETTING_RANGES.maxFailedVerifications),
        diffReviewEnabled: boolOr(source.diffReviewEnabled, DEFAULT_SETTINGS.diffReviewEnabled),
        fileScopeAllowlist: stringOr(source.fileScopeAllowlist, DEFAULT_SETTINGS.fileScopeAllowlist),
        fileScopeDenylist: stringOr(source.fileScopeDenylist, DEFAULT_SETTINGS.fileScopeDenylist),
        memoryPathLeaf: relativePathOr(source.memoryPathLeaf, DEFAULT_SETTINGS.memoryPathLeaf),
        memoryAutoLoad: boolOr(source.memoryAutoLoad, DEFAULT_SETTINGS.memoryAutoLoad),
        memoryAutoLoadMaxChars: clampNumber(source.memoryAutoLoadMaxChars, DEFAULT_SETTINGS.memoryAutoLoadMaxChars, SETTING_RANGES.memoryAutoLoadMaxChars),
        memoryMaxEntries: clampNumber(source.memoryMaxEntries, DEFAULT_SETTINGS.memoryMaxEntries, SETTING_RANGES.memoryMaxEntries),
        memoryMaxChars: clampNumber(source.memoryMaxChars, DEFAULT_SETTINGS.memoryMaxChars, SETTING_RANGES.memoryMaxChars),
        memorySummaryMaxWords: clampNumber(source.memorySummaryMaxWords, DEFAULT_SETTINGS.memorySummaryMaxWords, SETTING_RANGES.memorySummaryMaxWords),
        memoryExtractionWindowChars: clampNumber(source.memoryExtractionWindowChars, DEFAULT_SETTINGS.memoryExtractionWindowChars, SETTING_RANGES.memoryExtractionWindowChars),
        memoryHistoryLimit: clampNumber(source.memoryHistoryLimit, DEFAULT_SETTINGS.memoryHistoryLimit, SETTING_RANGES.memoryHistoryLimit),
        repoMapEnabled: boolOr(source.repoMapEnabled, DEFAULT_SETTINGS.repoMapEnabled),
        repoMapMaxTokens: clampNumber(source.repoMapMaxTokens, DEFAULT_SETTINGS.repoMapMaxTokens, SETTING_RANGES.repoMapMaxTokens),
        repoMapMaxFiles: clampNumber(source.repoMapMaxFiles, DEFAULT_SETTINGS.repoMapMaxFiles, SETTING_RANGES.repoMapMaxFiles),
        repoMapMaxSymbolsPerFile: clampNumber(source.repoMapMaxSymbolsPerFile, DEFAULT_SETTINGS.repoMapMaxSymbolsPerFile, SETTING_RANGES.repoMapMaxSymbolsPerFile),
        repoMapMaxFileChars: clampNumber(source.repoMapMaxFileChars, DEFAULT_SETTINGS.repoMapMaxFileChars, SETTING_RANGES.repoMapMaxFileChars),
        repoMapIncludeHidden: boolOr(source.repoMapIncludeHidden, DEFAULT_SETTINGS.repoMapIncludeHidden),
        repoMapIgnoreDirs: stringOr(source.repoMapIgnoreDirs, DEFAULT_SETTINGS.repoMapIgnoreDirs),
        repoMapExtraExtensions: stringOr(source.repoMapExtraExtensions, DEFAULT_SETTINGS.repoMapExtraExtensions),
        gitAttributionEnabled: boolOr(source.gitAttributionEnabled, DEFAULT_SETTINGS.gitAttributionEnabled),
        gitAttributionTrailer: stringOr(source.gitAttributionTrailer, DEFAULT_SETTINGS.gitAttributionTrailer),
        gitAttributionAgentName: stringOr(source.gitAttributionAgentName, DEFAULT_SETTINGS.gitAttributionAgentName),
        gitAttributionIncludeMerge: boolOr(source.gitAttributionIncludeMerge, DEFAULT_SETTINGS.gitAttributionIncludeMerge),
        gitAttributionIncludeAmend: boolOr(source.gitAttributionIncludeAmend, DEFAULT_SETTINGS.gitAttributionIncludeAmend),
        requiredChecksEnabled: boolOr(source.requiredChecksEnabled, DEFAULT_SETTINGS.requiredChecksEnabled),
        requiredChecksDefault: stringOr(source.requiredChecksDefault, DEFAULT_SETTINGS.requiredChecksDefault),
        requiredChecksPerWorkspace: normalizeOverrides(source.requiredChecksPerWorkspace),
        requiredCheckTimeoutSeconds: clampNumber(source.requiredCheckTimeoutSeconds, DEFAULT_SETTINGS.requiredCheckTimeoutSeconds, SETTING_RANGES.requiredCheckTimeoutSeconds),
    };
}

/**
 * Strict validation for a settings save. Throws with the offending field so
 * the settings screen can show exactly what to fix. Returns normalized
 * settings, so what is stored is exactly what later reads return.
 */
export function validateSettings(input: unknown): CodingSettings {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("Invalid coding settings: expected an object");
    }
    const source = input as Record<string, unknown>;
    const stringFields = ["prompt", "agentsMdPath", "checkCommand", "fileScopeAllowlist", "fileScopeDenylist", "memoryPathLeaf", "repoMapIgnoreDirs", "repoMapExtraExtensions", "gitAttributionTrailer", "gitAttributionAgentName", "requiredChecksDefault"] as const;
    for (const field of stringFields) {
        if (typeof source[field] !== "string") throw new Error(`Invalid coding settings: ${field} must be text`);
    }
    const boolFields = ["memoryEnabled", "includeCurrentTime", "agentsMdEnabled", "verificationEnabled", "diffReviewEnabled", "memoryAutoLoad", "repoMapEnabled", "repoMapIncludeHidden", "gitAttributionEnabled", "gitAttributionIncludeMerge", "gitAttributionIncludeAmend", "requiredChecksEnabled"] as const;
    for (const field of boolFields) {
        if (typeof source[field] !== "boolean") throw new Error(`Invalid coding settings: ${field} must be on or off`);
    }
    if (source.promptPosition !== "prepend" && source.promptPosition !== "append") {
        throw new Error("Invalid coding settings: promptPosition must be prepend or append");
    }
    if (!isValidRelativePath(source.agentsMdPath as string)) {
        throw new Error("Invalid coding settings: agentsMdPath must be a relative path inside the workspace, with no parent segments");
    }
    if (!isValidRelativePath(source.memoryPathLeaf as string)) {
        throw new Error("Invalid coding settings: memoryPathLeaf must be a relative path inside the project, with no parent segments");
    }
    for (const [field, range] of Object.entries(SETTING_RANGES)) {
        const value = source[field];
        if (typeof value !== "number" || !Number.isFinite(value) || Math.floor(value) !== value || value < range[0] || value > range[1]) {
            throw new Error(`Invalid coding settings: ${field} must be a whole number from ${range[0]} to ${range[1]}`);
        }
    }
    const overrides = source.projectPromptOverrides;
    if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
        throw new Error("Invalid coding settings: projectPromptOverrides must be an object mapping workspace paths to prompts");
    }
    const entries = Object.entries(overrides as Record<string, unknown>);
    for (const [key, prompt] of entries) {
        if (key.trim() === "") throw new Error("Invalid coding settings: project prompt override keys must not be empty");
        if (typeof prompt !== "string") {
            throw new Error(`Invalid coding settings: project prompt override for ${key} must be text`);
        }
    }
    const trailer = source.gitAttributionTrailer as string;
    if (/[\r\n]/.test(trailer.trim()) || !/^[A-Za-z][A-Za-z0-9-]*:\s*\S/.test(trailer.trim())) {
        throw new Error("Invalid coding settings: gitAttributionTrailer must be one Git trailer line, for example Co-Authored-By: {agent} <agent@operit.local>");
    }
    const perWorkspace = source.requiredChecksPerWorkspace;
    if (!perWorkspace || typeof perWorkspace !== "object" || Array.isArray(perWorkspace)) {
        throw new Error("Invalid coding settings: requiredChecksPerWorkspace must be an object mapping workspace paths to check commands, one per line");
    }
    for (const [key, commands] of Object.entries(perWorkspace as Record<string, unknown>)) {
        if (key.trim() === "") throw new Error("Invalid coding settings: required check workspace keys must not be empty");
        if (typeof commands !== "string") {
            throw new Error(`Invalid coding settings: required checks for ${key} must be text, one command per line`);
        }
    }
    return normalizeSettings(source as Partial<CodingSettings>);
}

/** Opens the single main-runtime configuration and durable background queue. */
export async function config() {
    const stored = await PluginConfig.use("settings", { ...DEFAULT_SETTINGS,
        bindings: {} as Record<string, Binding>, jobs: [] as MemoryJob[],
        checkRuns: {} as Record<string, unknown> });
    // Older stored config lacks newer keys. Normalizing on every read fills
    // defaults and clamps ranges without a migration write.
    Object.assign(stored, normalizeSettings(stored));
    return stored;
}

/** Joins a host-provided VFS base without interpreting it as a physical path. */
export function join(base: string, leaf: string): string {
    return base.replace(/\/$/, "") + "/" + leaf;
}

/** Returns the sole human-readable timeline owned by this project or output directory. */
export function memoryPath(binding: Binding, leaf: string = DEFAULT_SETTINGS.memoryPathLeaf): string {
    return join(binding.base, isValidRelativePath(leaf) ? leaf : DEFAULT_SETTINGS.memoryPathLeaf);
}

/**
 * Prunes oldest timeline entries until entry and character limits hold.
 * Entries start at a level-2 heading line. Text before the first heading is
 * kept, and the newest entry is never pruned, so a single oversized entry
 * stays rather than losing the latest summary. 0 disables each limit.
 */
export function pruneMemoryContent(content: string, maxEntries: number, maxChars: number): string {
    if (maxEntries <= 0 && maxChars <= 0) return content;
    const headingPattern = /^## /gm;
    const starts: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = headingPattern.exec(content)) !== null) starts.push(match.index);
    if (starts.length <= 1) return content;
    const preamble = content.slice(0, starts[0]);
    let entries = starts.map((start, index) =>
        content.slice(start, index + 1 < starts.length ? starts[index + 1] : content.length));
    while (entries.length > 1 && maxEntries > 0 && entries.length > maxEntries) entries.shift();
    while (entries.length > 1 && maxChars > 0 && preamble.length + entries.join("").length > maxChars) entries.shift();
    return preamble + entries.join("");
}
