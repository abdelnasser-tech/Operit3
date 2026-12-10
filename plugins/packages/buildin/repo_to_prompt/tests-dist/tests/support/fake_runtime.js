"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FakeNet = exports.FakeFiles = void 0;
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
/** Node-fs-backed stand-in for Tools.Files plus the package config dir. */
class FakeFiles {
    constructor() {
        this.root = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), "repo_to_prompt_test_"));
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
/** Canned HTTP responses keyed by URL, for GitHub API tests. */
class FakeNet {
    constructor() {
        this.requested = [];
        this.responses = new Map();
    }
    set(url, statusCode, content) {
        this.responses.set(url, { statusCode, content });
    }
    get net() {
        const self = this;
        return {
            async http(options) {
                self.requested.push(options.url);
                const found = self.responses.get(options.url);
                if (!found)
                    return { statusCode: 404, content: "not found" };
                return found;
            },
        };
    }
}
exports.FakeNet = FakeNet;
