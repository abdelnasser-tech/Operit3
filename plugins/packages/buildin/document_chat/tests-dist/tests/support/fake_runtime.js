"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FakeChat = exports.FakeFiles = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
/** Node-fs-backed stand-in for Tools.Files plus the package config dir. */
class FakeFiles {
    constructor() {
        this.calls = [];
        this.root = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), "document_chat_test_"));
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
    readFile(p) {
        return node_fs_1.default.readFileSync(this.resolve(p), "utf8");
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
/** Fake chat model: echoes the retrieved context so tests can assert grounding. */
class FakeChat {
    constructor() {
        this.lastCall = null;
        this.failNext = null;
    }
    get chat() {
        const self = this;
        return {
            async call(options) {
                self.lastCall = { functionType: options.functionType, turns: options.turns };
                if (self.failNext)
                    throw new Error(self.failNext);
                const userTurn = options.turns.find((t) => t.kind === "USER");
                const context = userTurn ? userTurn.content : "";
                const cited = [...context.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
                return { text: `Based on the passages: ${cited.join("; ")}` };
            },
        };
    }
}
exports.FakeChat = FakeChat;
