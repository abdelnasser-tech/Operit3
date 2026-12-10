"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FakeRuntime = void 0;
exports.fakeContext = fakeContext;
exports.tempDir = tempDir;
exports.makeFileDeps = makeFileDeps;
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const config_1 = require("../../src/config");
class FakeRuntime {
    constructor() {
        this.routes = [];
        this.requests = [];
        this.visitHandler = null;
        this.visits = [];
        this.clock = 1000000;
    }
    onHttp(match, respond) {
        this.routes.push({ match, respond });
        return this;
    }
    onHttpUrl(substring, body, status = 200) {
        return this.onHttp((r) => r.url.includes(substring), () => ({ status, body, ok: status >= 200 && status < 300 }));
    }
    async http(request) {
        this.requests.push(request);
        for (const route of this.routes) {
            if (route.match(request))
                return route.respond(request);
        }
        throw new Error(`FakeRuntime: no route for ${request.method} ${request.url}`);
    }
    async visit(url, includeImageLinks) {
        this.visits.push(url);
        if (this.visitHandler)
            return this.visitHandler(url, includeImageLinks);
        throw new Error(`FakeRuntime: no visit handler for ${url}`);
    }
    now() {
        return this.clock;
    }
}
exports.FakeRuntime = FakeRuntime;
function fakeContext(configOverrides = {}, runtime, env = {}) {
    const rt = runtime ?? new FakeRuntime();
    const ctx = {
        config: { ...(0, config_1.defaultWebSearchConfig)(), ...configOverrides },
        runtime: rt,
        getEnv: (name) => env[name],
    };
    return { ctx, runtime: rt };
}
function tempDir(prefix = "websearch_test_") {
    const dir = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), prefix));
    return dir;
}
function makeFileDeps(dir) {
    return {
        configDir: dir,
        files: {
            async exists(p) { return { exists: node_fs_1.default.existsSync(p) }; },
            async read(p) { return { content: node_fs_1.default.readFileSync(p, "utf8") }; },
            async mkdir(p) { node_fs_1.default.mkdirSync(p, { recursive: true }); return {}; },
            async write(p, content) { node_fs_1.default.mkdirSync(node_path_1.default.dirname(p), { recursive: true }); node_fs_1.default.writeFileSync(p, content, "utf8"); return {}; },
        },
    };
}
