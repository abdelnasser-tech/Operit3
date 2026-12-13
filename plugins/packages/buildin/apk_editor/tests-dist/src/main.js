"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.settingsRequest = settingsRequest;
exports.registerToolPkg = registerToolPkg;
const settings_ui_js_1 = __importDefault(require("./settings.ui.js"));
const config_1 = require("./config");
const SETTINGS_ROUTE = "toolpkg:com.operit.apk_editor:ui:settings";
/** Reads or saves settings through the plugin's main runtime. */
async function settingsRequest(request) {
    const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
    if (request.action === "save") {
        const stored = await (0, config_1.loadApkEditorConfig)(deps);
        const next = (0, config_1.normalizeApkEditorConfig)({ ...stored, ...request });
        await (0, config_1.saveApkEditorConfig)(deps, next);
        return next;
    }
    if (request.action !== "read")
        throw new Error("Unknown APK Editor settings action");
    return (0, config_1.loadApkEditorConfig)(deps);
}
ToolPkg.ipc.on("apk_editor.settings", settingsRequest);
/** Registers the settings UI route and the toolbox navigation entry. */
function registerToolPkg() {
    const title = { zh: "APK Editor", en: "APK Editor" };
    ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settings_ui_js_1.default });
    ToolPkg.registerNavigationEntry({ id: "apk-editor-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "Build", order: 172 });
    return true;
}
