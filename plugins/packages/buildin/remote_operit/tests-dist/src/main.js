"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.settingsRequest = settingsRequest;
exports.registerToolPkg = registerToolPkg;
const settings_ui_js_1 = __importDefault(require("./settings.ui.js"));
const config_1 = require("./config");
const remote_1 = require("./remote");
const SETTINGS_ROUTE = "toolpkg:com.operit.remote_operit_bundle:ui:settings";
/**
 * Reads, saves, or saves and tests settings through the main runtime.
 * The test is a real peer-link catalog round trip to the paired
 * device, the same check remote_operit_test_connection runs.
 */
async function settingsRequest(request) {
    const fileDeps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
    const getEnvValue = (name) => getEnv(name);
    if (request.action === "read") {
        const config = await (0, config_1.loadRemoteOperitConfig)(fileDeps);
        return { config, effective: (0, config_1.effectiveRemoteOperitConfig)(config, getEnvValue), health: null };
    }
    if (request.action !== "save" && request.action !== "test") {
        throw new Error("Unknown remote operit settings action");
    }
    const stored = await (0, config_1.loadRemoteOperitConfig)(fileDeps);
    const config = (0, config_1.normalizeRemoteOperitConfig)({ ...stored, ...request });
    await (0, config_1.saveRemoteOperitConfig)(fileDeps, config);
    let health = null;
    if (request.action === "test") {
        try {
            health = await (0, remote_1.testConnection)({
                config,
                getEnv: getEnvValue,
                device: (nodeId, timeoutMs) => Tools.device(nodeId, { timeoutMs }),
                saveConfig: (next) => (0, config_1.saveRemoteOperitConfig)(fileDeps, next),
                schedule: (delayMs, run) => { setTimeout(run, delayMs); },
            }, {});
        }
        catch (error) {
            health = {
                success: false,
                error: error instanceof Error ? error.message : String(error),
            };
        }
    }
    return { config, effective: (0, config_1.effectiveRemoteOperitConfig)(config, getEnvValue), health };
}
ToolPkg.ipc.on("remote_operit.settings", settingsRequest);
/** Registers the setup UI route and the toolbox navigation entry. */
function registerToolPkg() {
    const title = { zh: "Remote Operit Setup", en: "Remote Operit Setup" };
    ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settings_ui_js_1.default });
    ToolPkg.registerNavigationEntry({ id: "remote-operit-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "Devices", order: 168 });
    return true;
}
