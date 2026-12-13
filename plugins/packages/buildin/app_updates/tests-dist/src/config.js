"use strict";
/**
 * App Updates settings for Operit 3 (com.operit.app_updates).
 *
 * Stored in the plugin config dir, never in the Core generic preference
 * store (see notification_triggers config for why). No GitHub token is
 * stored: release and commit checks use the unauthenticated GitHub API
 * (60 requests/hour), which is enough for a daily check. If GitHub ever
 * rate-limits, the check reports that plainly instead of failing silently.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.APP_UPDATE_CONFIG_FILE = void 0;
exports.defaultAppUpdateConfig = defaultAppUpdateConfig;
exports.normalizeRepo = normalizeRepo;
exports.normalizeAppUpdateConfig = normalizeAppUpdateConfig;
exports.loadAppUpdateConfig = loadAppUpdateConfig;
exports.saveAppUpdateConfig = saveAppUpdateConfig;
exports.APP_UPDATE_CONFIG_FILE = "app_updates.json";
function defaultAppUpdateConfig() {
    return {
        repo: "abdelnasser-tech/Operit3",
        installedTag: "",
        downloadDir: "",
        autoCheck: true,
        autoInstall: false,
        checkIntervalHours: 24,
    };
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
function normalizeRepo(repo, fallback) {
    if (typeof repo !== "string")
        return fallback;
    const clean = repo.trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean))
        return fallback;
    return clean;
}
function normalizeAppUpdateConfig(input) {
    const base = defaultAppUpdateConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    return {
        repo: normalizeRepo(c.repo, base.repo),
        installedTag: typeof c.installedTag === "string" ? c.installedTag.trim() : "",
        downloadDir: typeof c.downloadDir === "string" ? c.downloadDir.trim() : "",
        autoCheck: c.autoCheck === undefined ? true : c.autoCheck === true,
        autoInstall: c.autoInstall === true,
        checkIntervalHours: clampInt(c.checkIntervalHours, 1, Number.MAX_SAFE_INTEGER, base.checkIntervalHours),
    };
}
function configPath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.APP_UPDATE_CONFIG_FILE}`;
}
async function loadAppUpdateConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configPath(deps));
    }
    catch {
        return defaultAppUpdateConfig();
    }
    if (!found.exists)
        return defaultAppUpdateConfig();
    const raw = await deps.files.read(configPath(deps));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "")
        return defaultAppUpdateConfig();
    try {
        return normalizeAppUpdateConfig(JSON.parse(text));
    }
    catch {
        throw new Error("App Updates settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveAppUpdateConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeAppUpdateConfig(config), null, 2));
}
