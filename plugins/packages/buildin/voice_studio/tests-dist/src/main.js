"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultVoiceStudioConfig = exports.normalizeVoiceStudioConfig = exports.saveVoiceStudioConfig = exports.loadVoiceStudioConfig = void 0;
exports.settingsRequest = settingsRequest;
exports.registerToolPkg = registerToolPkg;
exports.defaultRuntime = defaultRuntime;
exports.defaultHostVoiceRuntime = defaultHostVoiceRuntime;
const settings_ui_js_1 = __importDefault(require("./settings.ui.js"));
const config_1 = require("./config");
const SETTINGS_ROUTE = "toolpkg:com.operit.voice_studio:ui:settings";
/** Reads or saves settings through the plugin's main runtime. */
async function settingsRequest(request) {
    const deps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
    if (request.action === "save") {
        const stored = await (0, config_1.loadVoiceStudioConfig)(deps);
        const next = (0, config_1.normalizeVoiceStudioConfig)({ ...stored, ...request });
        await (0, config_1.saveVoiceStudioConfig)(deps, next);
        return next;
    }
    if (request.action !== "read")
        throw new Error("Unknown voice studio settings action");
    return (0, config_1.loadVoiceStudioConfig)(deps);
}
ToolPkg.ipc.on("voice_studio.settings", settingsRequest);
/** Registers the settings UI route and the toolbox navigation entry. */
function registerToolPkg() {
    const title = { zh: "语音工作室", en: "Voice Studio" };
    ToolPkg.registerUiRoute({ id: "settings", route: SETTINGS_ROUTE, title, runtime: "compose_dsl", screen: settings_ui_js_1.default });
    ToolPkg.registerNavigationEntry({ id: "voice-studio-settings", route: SETTINGS_ROUTE, title, surface: "toolbox", icon: "RecordVoiceOver", order: 200 });
    return true;
}
function defaultRuntime() {
    return {
        async http(request) {
            const response = await Tools.Net.http({
                url: request.url,
                method: request.method,
                headers: request.headers,
                body: request.body,
                ...(request.responseType ? { responseType: request.responseType } : {}),
            });
            return {
                status: typeof response?.statusCode === "number" ? response.statusCode : 0,
                body: String(response?.content ?? ""),
                ok: typeof response?.statusCode === "number" && response.statusCode >= 200 && response.statusCode < 300,
                contentBase64: typeof response?.contentBase64 === "string" ? response.contentBase64 : undefined,
            };
        },
        async upload(request) {
            const response = await Tools.Net.uploadFile({
                url: request.url,
                method: request.method ?? "POST",
                headers: request.headers,
                form_data: request.formData,
                files: request.files,
            });
            return {
                status: typeof response?.statusCode === "number" ? response.statusCode : 0,
                body: String(response?.content ?? ""),
                ok: typeof response?.statusCode === "number" && response.statusCode >= 200 && response.statusCode < 300,
                contentBase64: typeof response?.contentBase64 === "string" ? response.contentBase64 : undefined,
            };
        },
    };
}
function defaultHostVoiceRuntime() {
    return {
        async listTtsConfigs() {
            const result = await Tools.Tts.listConfigs();
            const configs = Array.isArray(result?.configs) ? result.configs : [];
            return configs.map((c) => ({
                id: String(c?.id ?? ""),
                name: String(c?.name ?? ""),
                providerType: String(c?.providerType ?? ""),
                voice: String(c?.voice ?? ""),
            }));
        },
        async getCurrentTtsConfigId() {
            const result = await Tools.Tts.getCurrentConfigId();
            return String(result?.configId ?? result?.id ?? "");
        },
        async speak(request) {
            const result = await Tools.Tts.speak(request);
            return {
                providerType: String(result?.providerType ?? ""),
                started: result?.started === true,
                speed: typeof result?.speed === "number" ? result.speed : 1,
                pitch: typeof result?.pitch === "number" ? result.pitch : 1,
            };
        },
        async synthesize(request) {
            const result = await Tools.Tts.synthesize(request);
            const segments = Array.isArray(result?.segments) ? result.segments : [];
            return {
                segments: segments.map((s) => ({
                    audio: Array.isArray(s?.audio) ? s.audio : [],
                    contentType: String(s?.contentType ?? ""),
                })),
            };
        },
        async transcribe(request) {
            const result = await Tools.Stt.transcribe(request);
            return { text: String(result?.text ?? "") };
        },
    };
}
var config_2 = require("./config");
Object.defineProperty(exports, "loadVoiceStudioConfig", { enumerable: true, get: function () { return config_2.loadVoiceStudioConfig; } });
Object.defineProperty(exports, "saveVoiceStudioConfig", { enumerable: true, get: function () { return config_2.saveVoiceStudioConfig; } });
Object.defineProperty(exports, "normalizeVoiceStudioConfig", { enumerable: true, get: function () { return config_2.normalizeVoiceStudioConfig; } });
Object.defineProperty(exports, "defaultVoiceStudioConfig", { enumerable: true, get: function () { return config_2.defaultVoiceStudioConfig; } });
