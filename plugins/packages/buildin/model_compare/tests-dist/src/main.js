"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.settingsRequest = settingsRequest;
exports.registerToolPkg = registerToolPkg;
const settings_ui_js_1 = __importDefault(require("./settings.ui.js"));
const config_1 = require("./config");
const SETTINGS_ROUTE = "toolpkg:com.operit.model_compare:ui:settings";
/** Reads or saves settings through the plugin's main runtime. */
async function settingsRequest(request) {
    const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
    if (request.action === "save") {
        const stored = await (0, config_1.loadModelCompareConfig)(deps);
        const next = (0, config_1.normalizeModelCompareConfig)({ ...stored, ...request });
        await (0, config_1.saveModelCompareConfig)(deps, next);
        return next;
    }
    if (request.action !== "read")
        throw new Error("Unknown model compare settings action");
    return (0, config_1.loadModelCompareConfig)(deps);
}
ToolPkg.ipc.on("model_compare.settings", settingsRequest);
/** Registers the settings UI route and the toolbox navigation entry. */
function registerToolPkg() {
    const title = { zh: "模型对比", en: "Model Compare" };
    ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settings_ui_js_1.default });
    ToolPkg.registerNavigationEntry({ id: "model-compare-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "CompareArrows", order: 190 });
    return true;
}
