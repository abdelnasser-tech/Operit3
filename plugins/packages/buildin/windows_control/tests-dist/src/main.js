"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.agentDeps = agentDeps;
exports.settingsRequest = settingsRequest;
exports.registerToolPkg = registerToolPkg;
const settings_ui_js_1 = __importDefault(require("./settings.ui.js"));
const config_1 = require("./config");
const agent_1 = require("./agent");
const SETTINGS_ROUTE = "toolpkg:com.operit.windows_bundle:ui:settings";
function fileDeps() {
    return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}
function agentDeps(config) {
    return {
        config,
        getEnv: (name) => getEnv(name),
        http: async (options) => {
            const response = await Tools.Net.http(options);
            return { statusCode: response.statusCode, content: response.content, url: response.url };
        },
        saveLargeOutput: async (fileName, content) => {
            await Tools.Files.mkdir(OPERIT_CLEAN_ON_EXIT_DIR, true);
            const filePath = `${OPERIT_CLEAN_ON_EXIT_DIR}/${fileName}`;
            await Tools.Files.write(filePath, content, false);
            return filePath;
        },
    };
}
function replyConfig(config) {
    const { token, ...rest } = config;
    return { ...rest, tokenConfigured: token !== "" };
}
/**
 * Setup screen backend. Actions: read stored settings, save them,
 * save and run the real connection test, apply the pasted wizard
 * config and test, or export and share the PC agent ZIP resource.
 * The stored token is never sent back to the screen; an empty token
 * field on save keeps the stored token, and clearToken wipes it.
 */
async function settingsRequest(request) {
    const deps = fileDeps();
    const getEnvValue = (name) => getEnv(name);
    const stored = await (0, config_1.loadWindowsControlConfig)(deps);
    if (request.action === "read") {
        return {
            config: replyConfig(stored),
            effective: (0, config_1.effectiveWindowsControlConfig)(stored, getEnvValue),
            health: null,
            exportedPath: "",
        };
    }
    if (request.action === "export") {
        const path = await ToolPkg.readResource(config_1.PC_AGENT_RESOURCE_KEY, "operit-pc-agent.zip");
        if (!path)
            throw new Error("Installer resource not found in the Windows Control package.");
        if (request.share !== false) {
            await Tools.Files.share(path, "Operit PC Agent");
        }
        return {
            config: replyConfig(stored),
            effective: (0, config_1.effectiveWindowsControlConfig)(stored, getEnvValue),
            health: null,
            exportedPath: path,
        };
    }
    if (request.action !== "save" && request.action !== "test" && request.action !== "paste") {
        throw new Error("Unknown windows control settings action");
    }
    const { action: _action, pastedConfig, clearToken, share: _share, ...fields } = request;
    const pasted = request.action === "paste" ? (0, config_1.parsePastedAgentConfig)(pastedConfig ?? "") : {};
    const merged = (0, config_1.normalizeWindowsControlConfig)({ ...stored, ...fields, ...pasted });
    if (clearToken === true) {
        merged.token = "";
    }
    else if (!merged.token && stored.token && request.action !== "paste") {
        merged.token = stored.token;
    }
    await (0, config_1.saveWindowsControlConfig)(deps, merged);
    let health = null;
    if (request.action === "test" || request.action === "paste") {
        health = await (0, agent_1.windowsTestConnection)(agentDeps(merged), {});
    }
    return {
        config: replyConfig(merged),
        effective: (0, config_1.effectiveWindowsControlConfig)(merged, getEnvValue),
        health,
        exportedPath: "",
    };
}
ToolPkg.ipc.on("windows_control.settings", settingsRequest);
/** Registers the Windows Quick Setup UI route and toolbox entry. */
function registerToolPkg() {
    const title = { zh: "Windows Quick Setup", en: "Windows Quick Setup" };
    ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settings_ui_js_1.default });
    ToolPkg.registerNavigationEntry({ id: "windows-control-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "DesktopWindows", order: 169 });
    return true;
}
