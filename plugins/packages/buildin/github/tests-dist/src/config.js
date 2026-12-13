"use strict";
/**
 * GitHub settings (com.operit.github).
 *
 * Operit 1 parity: examples/github read GITHUB_TOKEN and
 * GITHUB_API_BASE_URL from env and required the token. Here every option
 * has a stored default in the GitHub settings screen, none is hidden,
 * and the token is optional: public read tools work without one, write
 * tools say exactly what is missing. A stored token wins over the
 * GITHUB_TOKEN env value, a stored base URL wins over
 * GITHUB_API_BASE_URL, so Operit 1 setups keep working.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_API_BASE_URL = exports.GITHUB_CONFIG_FILE = void 0;
exports.defaultGithubConfig = defaultGithubConfig;
exports.normalizeGithubConfig = normalizeGithubConfig;
exports.resolveToken = resolveToken;
exports.resolveApiBaseUrl = resolveApiBaseUrl;
exports.maskedGithubConfig = maskedGithubConfig;
exports.loadGithubConfig = loadGithubConfig;
exports.saveGithubConfig = saveGithubConfig;
exports.GITHUB_CONFIG_FILE = "github.json";
exports.DEFAULT_API_BASE_URL = "https://api.github.com";
function defaultGithubConfig() {
    return {
        token: "",
        apiBaseUrl: "",
        userAgent: "Operit-3-GitHub",
        apiVersion: "2022-11-28",
        timeoutMs: 30000,
        defaultPerPage: 30,
        defaultOwner: "",
        defaultRepo: "",
        includePullRequests: false,
        mergeMethod: "merge",
        pullRequestDraft: false,
        terminalSessionName: "github_tools_session",
        terminalTimeoutMs: 120000,
        localEnvironment: "android",
    };
}
function clampInt(value, min, max, fallback) {
    const n = typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
    return Math.min(max, Math.max(min, n));
}
function oneOf(value, allowed, fallback) {
    return typeof value === "string" && allowed.includes(value)
        ? value
        : fallback;
}
function text(value, fallback, maxLength) {
    return typeof value === "string" ? value.slice(0, maxLength) : fallback;
}
function normalizeGithubConfig(input) {
    const base = defaultGithubConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
    return {
        token: text(c.token, base.token, 4096).trim(),
        apiBaseUrl: text(c.apiBaseUrl, base.apiBaseUrl, 2048).trim().replace(/\/+$/, ""),
        userAgent: text(c.userAgent, base.userAgent, 512).trim() || base.userAgent,
        apiVersion: text(c.apiVersion, base.apiVersion, 64).trim() || base.apiVersion,
        timeoutMs: clampInt(c.timeoutMs, 1000, 300000, base.timeoutMs),
        defaultPerPage: clampInt(c.defaultPerPage, 1, 100, base.defaultPerPage),
        defaultOwner: text(c.defaultOwner, base.defaultOwner, 256).trim(),
        defaultRepo: text(c.defaultRepo, base.defaultRepo, 256).trim(),
        includePullRequests: c.includePullRequests === true,
        mergeMethod: oneOf(c.mergeMethod, ["merge", "squash", "rebase"], base.mergeMethod),
        pullRequestDraft: c.pullRequestDraft === true,
        terminalSessionName: text(c.terminalSessionName, base.terminalSessionName, 256).trim() || base.terminalSessionName,
        terminalTimeoutMs: clampInt(c.terminalTimeoutMs, 1000, 3600000, base.terminalTimeoutMs),
        localEnvironment: oneOf(c.localEnvironment, ["android", "linux"], base.localEnvironment),
    };
}
/** Stored value wins, then env, then the built-in default. */
function resolveToken(config, getEnv) {
    if (config.token)
        return config.token;
    return (getEnv("GITHUB_TOKEN") ?? "").trim();
}
function resolveApiBaseUrl(config, getEnv) {
    if (config.apiBaseUrl)
        return config.apiBaseUrl;
    const fromEnv = (getEnv("GITHUB_API_BASE_URL") ?? "").trim().replace(/\/+$/, "");
    return fromEnv || exports.DEFAULT_API_BASE_URL;
}
/** Settings view for tools: the token itself is never echoed to the model. */
function maskedGithubConfig(config, getEnv) {
    const token = resolveToken(config, getEnv);
    return {
        ...config,
        token: "",
        has_token: token !== "",
        token_source: config.token ? "settings" : token ? "GITHUB_TOKEN env" : "none",
        token_hint: token ? "ends with " + token.slice(-4) : "",
        api_base_url_effective: resolveApiBaseUrl(config, getEnv),
    };
}
function configPath(deps) {
    const dir = deps.configDir.endsWith("/") ? deps.configDir : `${deps.configDir}/`;
    return `${dir}${exports.GITHUB_CONFIG_FILE}`;
}
async function loadGithubConfig(deps) {
    let found;
    try {
        found = await deps.files.exists(configPath(deps));
    }
    catch {
        return defaultGithubConfig();
    }
    if (!found.exists)
        return defaultGithubConfig();
    const raw = await deps.files.read(configPath(deps));
    const textValue = typeof raw === "string" ? raw : raw.content;
    if (textValue.trim() === "")
        return defaultGithubConfig();
    try {
        return normalizeGithubConfig(JSON.parse(textValue));
    }
    catch {
        throw new Error("GitHub settings file is not valid JSON; nothing was overwritten.");
    }
}
async function saveGithubConfig(deps, config) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(configPath(deps), JSON.stringify(normalizeGithubConfig(config), null, 2));
}
