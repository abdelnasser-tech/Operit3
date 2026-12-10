"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.settingsRequest = settingsRequest;
exports.registerToolPkg = registerToolPkg;
const index_ui_js_1 = __importDefault(require("./ui/web_search_settings/index.ui.js"));
const config_1 = require("./config");
const search_1 = require("./search");
async function configFiles() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
function readinessOf(config) {
    const out = {};
    for (const p of config_1.WEB_SEARCH_PROVIDERS)
        out[p.id] = (0, config_1.providerReadiness)(config, p.id, (name) => getEnv(name));
    return out;
}
function searchContext(config) {
    return { config, runtime: (0, search_1.defaultSearchRuntime)(), getEnv: (name) => getEnv(name) };
}
/** Reads, saves, or tests the Web Search settings. Keys are stored locally in the plugin config dir, never logged. */
async function settingsRequest(request) {
    const deps = await configFiles();
    if (request.action === "test") {
        if (!request.provider || typeof request.provider !== "string")
            throw new Error("Choose a provider to test");
        const stored = await (0, config_1.loadWebSearchConfig)(deps);
        // Test the draft config from the screen when given, so a key can be
        // tested before it is saved (Harness: a bad paste never becomes the
        // stored credential). Fall back to the stored config.
        const draft = request.config && typeof request.config === "object"
            ? (0, config_1.normalizeWebSearchConfig)({ ...stored, ...request.config })
            : stored;
        const result = await (0, search_1.testSearchProvider)(request.provider.trim().toLowerCase(), searchContext(draft));
        return { config: draft, providers: config_1.WEB_SEARCH_PROVIDERS, readiness: readinessOf(draft), test: result };
    }
    if (request.action === "save") {
        if (!request.config || typeof request.config !== "object")
            throw new Error("Invalid web search settings");
        const current = await (0, config_1.loadWebSearchConfig)(deps);
        const merged = (0, config_1.normalizeWebSearchConfig)({ ...current, ...request.config });
        // Harness save-and-check: only keys that are new or changed cost a check
        // request, and a key that fails is not stored. The rest of the settings
        // still save, and the status says exactly which key was rejected and why.
        const keyWarnings = [];
        const keysToStore = { ...merged.keys };
        for (const [id, key] of Object.entries(merged.keys)) {
            if (merged.disabledProviders.includes(id))
                continue;
            if (current.keys[id] === key)
                continue;
            const result = await (0, search_1.testSearchProvider)(id, searchContext({ ...merged, keys: { ...merged.keys, [id]: key } }));
            if (!result.ok) {
                keyWarnings.push(`${result.label}: not saved. ${result.error ?? "Key check failed."}`);
                if (current.keys[id])
                    keysToStore[id] = current.keys[id];
                else
                    delete keysToStore[id];
            }
        }
        const toSave = { ...merged, keys: keysToStore };
        await (0, config_1.saveWebSearchConfig)(deps, toSave);
        const message = keyWarnings.length > 0
            ? `Web search settings saved, except ${keyWarnings.length} key${keyWarnings.length === 1 ? "" : "s"}.`
            : "Web search settings saved.";
        return { config: toSave, providers: config_1.WEB_SEARCH_PROVIDERS, readiness: readinessOf(toSave), saveStatus: { saved: true, message, keyWarnings } };
    }
    if (request.action !== "read")
        throw new Error("Unknown web search settings action");
    const config = await (0, config_1.loadWebSearchConfig)(deps);
    return { config, providers: config_1.WEB_SEARCH_PROVIDERS, readiness: readinessOf(config) };
}
ToolPkg.ipc.on("web_search.settings", settingsRequest);
const WEB_SEARCH_ROUTE = "toolpkg:com.operit.web_search:ui:settings";
/** Registers the Web Search settings screen. Search tools live in the web_search_tools subpackage. */
function registerToolPkg() {
    const title = { zh: "网络搜索", en: "Web Search" };
    ToolPkg.registerUiRoute({ id: "settings", route: WEB_SEARCH_ROUTE, title, runtime: "compose_dsl", screen: index_ui_js_1.default });
    ToolPkg.registerNavigationEntry({ id: "web-search-settings", route: WEB_SEARCH_ROUTE, title, surface: "toolbox", icon: "Search", order: 200 });
    ToolPkg.registerNavigationEntry({ id: "web-search-settings-sidebar", route: WEB_SEARCH_ROUTE, title, surface: "main_sidebar_plugins", icon: "Search", order: 200 });
    return true;
}
