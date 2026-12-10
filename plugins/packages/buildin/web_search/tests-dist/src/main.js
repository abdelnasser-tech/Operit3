"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.settingsRequest = settingsRequest;
exports.registerToolPkg = registerToolPkg;
const index_ui_js_1 = __importDefault(require("./ui/web_search_settings/index.ui.js"));
const config_1 = require("./config");
async function configFiles() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
/** Reads or saves the Web Search settings. Keys are stored locally in the plugin config dir, never logged. */
async function settingsRequest(request) {
    const deps = await configFiles();
    if (request.action === "save") {
        if (!request.config || typeof request.config !== "object")
            throw new Error("Invalid web search settings");
        const current = await (0, config_1.loadWebSearchConfig)(deps);
        const merged = (0, config_1.normalizeWebSearchConfig)({ ...current, ...request.config });
        await (0, config_1.saveWebSearchConfig)(deps, merged);
        return { config: merged, providers: config_1.WEB_SEARCH_PROVIDERS };
    }
    if (request.action !== "read")
        throw new Error("Unknown web search settings action");
    const config = await (0, config_1.loadWebSearchConfig)(deps);
    return { config, providers: config_1.WEB_SEARCH_PROVIDERS };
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
