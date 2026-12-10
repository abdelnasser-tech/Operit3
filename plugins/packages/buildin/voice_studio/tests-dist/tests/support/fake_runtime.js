"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FakeMedia = exports.FakeHostVoice = exports.FakeNet = exports.FakeFiles = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
/** Node-fs-backed stand-in for Tools.Files plus the package config dir. */
class FakeFiles {
    constructor() {
        this.root = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), "voice_studio_test_"));
        this.configDir = node_path_1.default.join(this.root, ".config");
        node_fs_1.default.mkdirSync(this.configDir, { recursive: true });
    }
    resolve(p) {
        if (p.startsWith(this.root))
            return p;
        const clean = p.replace(/^\/+/, "");
        return node_path_1.default.join(this.root, clean);
    }
    writeFile(p, content) {
        const full = this.resolve(p);
        node_fs_1.default.mkdirSync(node_path_1.default.dirname(full), { recursive: true });
        node_fs_1.default.writeFileSync(full, content, "utf8");
    }
    writeBinaryFile(p, base64) {
        const full = this.resolve(p);
        node_fs_1.default.mkdirSync(node_path_1.default.dirname(full), { recursive: true });
        node_fs_1.default.writeFileSync(full, Buffer.from(base64, "base64"));
    }
    readFile(p) {
        return node_fs_1.default.readFileSync(this.resolve(p), "utf8");
    }
    readBinaryFile(p) {
        return node_fs_1.default.readFileSync(this.resolve(p));
    }
    get files() {
        const self = this;
        return {
            async exists(targetPath) {
                const full = self.resolve(targetPath);
                if (!node_fs_1.default.existsSync(full))
                    return { exists: false, isDirectory: false };
                return { exists: true, isDirectory: node_fs_1.default.statSync(full).isDirectory() };
            },
            async read(targetPath) {
                return { content: node_fs_1.default.readFileSync(self.resolve(targetPath), "utf8") };
            },
            async readBinary(targetPath) {
                const buf = node_fs_1.default.readFileSync(self.resolve(targetPath));
                return { path: targetPath, contentBase64: buf.toString("base64"), size: buf.length };
            },
            async list(targetPath) {
                const full = self.resolve(targetPath);
                const entries = node_fs_1.default.readdirSync(full, { withFileTypes: true }).map((e) => ({
                    name: e.name,
                    isDirectory: e.isDirectory(),
                }));
                return { entries };
            },
            async mkdir(targetPath) {
                node_fs_1.default.mkdirSync(self.resolve(targetPath), { recursive: true });
                return { success: true };
            },
            async write(targetPath, content) {
                const full = self.resolve(targetPath);
                node_fs_1.default.mkdirSync(node_path_1.default.dirname(full), { recursive: true });
                node_fs_1.default.writeFileSync(full, content, "utf8");
                return { success: true };
            },
            async writeBinary(targetPath, base64Content) {
                const full = self.resolve(targetPath);
                node_fs_1.default.mkdirSync(node_path_1.default.dirname(full), { recursive: true });
                node_fs_1.default.writeFileSync(full, Buffer.from(base64Content, "base64"));
                return { success: true };
            },
        };
    }
    get deps() {
        return { configDir: this.configDir, files: this.files };
    }
    cleanup() {
        node_fs_1.default.rmSync(this.root, { recursive: true, force: true });
    }
}
exports.FakeFiles = FakeFiles;
/** Fake Tools.Net: canned responses matched by URL substring, every request recorded. */
class FakeNet {
    constructor() {
        this.requests = [];
        this.handlers = [];
    }
    on(match, status, body, contentBase64) {
        this.handlers.push({ match, status, body, contentBase64 });
    }
    respond(url) {
        // Last registered handler wins, so a later test can override an earlier stub.
        const handler = [...this.handlers].reverse().find((h) => url.includes(h.match));
        if (!handler)
            return { statusCode: 404, content: JSON.stringify({ error: `no fake handler for ${url}` }) };
        return { statusCode: handler.status, content: handler.body, contentBase64: handler.contentBase64 };
    }
    get net() {
        const self = this;
        return {
            async http(options) {
                self.requests.push({ url: options.url, method: options.method, headers: options.headers, body: options.body });
                return self.respond(options.url);
            },
            async uploadFile(options) {
                self.requests.push({ url: options.url, method: options.method, headers: options.headers, formData: options.form_data, files: options.files });
                return self.respond(options.url);
            },
        };
    }
}
exports.FakeNet = FakeNet;
/** Fake host speech: one Kokoro config, canned audio bytes, canned transcript. */
class FakeHostVoice {
    constructor() {
        this.speakCalls = [];
        this.synthesizeCalls = [];
        this.audioText = "FAKEAUDIO";
    }
    get tts() {
        const self = this;
        return {
            async listConfigs() {
                return {
                    configs: [
                        { id: "kokoro-1", name: "Kokoro", providerType: "KOKORO_TTS", voice: "af_heart", endpoint: "", model: "", responseFormat: "", speed: 1, httpMethod: "", requestBody: "", contentType: "", headers: [], responsePipeline: [], createdAt: 0, updatedAt: 0 },
                        { id: "sys-1", name: "System", providerType: "SYSTEM_TTS", voice: "", endpoint: "", model: "", responseFormat: "", speed: 1, httpMethod: "", requestBody: "", contentType: "", headers: [], responsePipeline: [], createdAt: 0, updatedAt: 0 },
                    ],
                };
            },
            async getCurrentConfigId() {
                return { configId: "sys-1" };
            },
            async speak(request) {
                self.speakCalls.push({ text: request.text, speed: request.speed, pitch: request.pitch, configId: request.configId });
                return { providerType: "KOKORO_TTS", started: true, interrupt: true, speed: request.speed ?? 1, pitch: request.pitch ?? 1 };
            },
            async synthesize(request) {
                self.synthesizeCalls.push({ text: request.text, configId: request.configId });
                const audio = Array.from(Buffer.from(self.audioText, "utf8"));
                return { segments: [{ audio, contentType: "audio/mpeg" }] };
            },
        };
    }
    get stt() {
        return {
            async transcribe(_request) {
                return { text: "hello world" };
            },
        };
    }
}
exports.FakeHostVoice = FakeHostVoice;
class FakeMedia {
    constructor() {
        this.registered = [];
    }
    get media() {
        const self = this;
        return {
            async registerFromPath(options) {
                self.registered.push({ type: options.type, path: options.path });
                return { id: "media-1", mimeType: "audio/mpeg", link: `media://audio/${encodeURIComponent(options.path)}` };
            },
        };
    }
}
exports.FakeMedia = FakeMedia;
