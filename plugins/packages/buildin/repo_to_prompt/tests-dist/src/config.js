"use strict";
/**
 * Repo-to-prompt settings (com.operit.repo_to_prompt).
 *
 * Every prompt option is stored here and exposed on the settings screen:
 * output format, whether the file tree is included, per-file and total
 * character caps, hidden files, and the extra ignore patterns added on top
 * of the built-in defaults. No hidden defaults.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.REPO_TO_PROMPT_CONFIG_FILE = void 0;
exports.defaultRepoToPromptConfig = defaultRepoToPromptConfig;
exports.normalizeRepoToPromptConfig = normalizeRepoToPromptConfig;
exports.splitExtraIgnorePatterns = splitExtraIgnorePatterns;
exports.loadRepoToPromptConfig = loadRepoToPromptConfig;
exports.saveRepoToPromptConfig = saveRepoToPromptConfig;
exports.REPO_TO_PROMPT_CONFIG_FILE = "repo_to_prompt.json";
function defaultRepoToPromptConfig() {
    return {
        outputFormat: "markdown",
        includeTree: true,
        maxFileChars: 20000,
        maxTotalChars: 100000,
        includeHiddenFiles: false,
        extraIgnorePatterns: "",
        defaultRef: "HEAD",
    };
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
function normalizeRepoToPromptConfig(input) {
    const base = defaultRepoToPromptConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    return {
        outputFormat: c.outputFormat === "xml" ? "xml" : "markdown",
        includeTree: c.includeTree !== false,
        maxFileChars: clampInt(c.maxFileChars, 100, 200000, base.maxFileChars),
        maxTotalChars: clampInt(c.maxTotalChars, 1000, 1000000, base.maxTotalChars),
        includeHiddenFiles: c.includeHiddenFiles === true,
        extraIgnorePatterns: typeof c.extraIgnorePatterns === "string" ? c.extraIgnorePatterns : "",
        defaultRef: typeof c.defaultRef === "string" && c.defaultRef.trim() !== "" ? c.defaultRef.trim() : base.defaultRef,
    };
}
function splitExtraIgnorePatterns(extra) {
    return extra.split(/[\n,]+/).map((p) => p.trim()).filter((p) => p !== "" && !p.startsWith("#"));
}
function configPath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.REPO_TO_PROMPT_CONFIG_FILE}`;
}
async function loadRepoToPromptConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configPath(deps));
    }
    catch {
        return defaultRepoToPromptConfig();
    }
    if (!found.exists)
        return defaultRepoToPromptConfig();
    const raw = await deps.files.read(configPath(deps));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "")
        return defaultRepoToPromptConfig();
    try {
        return normalizeRepoToPromptConfig(JSON.parse(text));
    }
    catch {
        throw new Error("Repo-to-prompt settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveRepoToPromptConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeRepoToPromptConfig(config), null, 2));
}
