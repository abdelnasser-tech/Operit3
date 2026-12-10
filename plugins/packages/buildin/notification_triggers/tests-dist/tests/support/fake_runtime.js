"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FakeNotificationRuntime = void 0;
exports.tempDir = tempDir;
exports.makeFileDeps = makeFileDeps;
const node_fs_1 = __importDefault(require("node:fs"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
class FakeNotificationRuntime {
    constructor() {
        this.entries = [];
        this.notifications = [];
        this.startedApps = [];
        this.commands = [];
        this.chats = [];
        this.clock = 1000000;
        this.commandExitCode = 0;
        this.commandOutput = "";
        this.failGet = false;
    }
    async getNotifications(limit, _includeOngoing) {
        if (this.failGet)
            throw new Error("host notifications unavailable");
        return this.entries.slice(0, limit);
    }
    async sendNotification(message, title) {
        this.notifications.push({ message, title });
        return {};
    }
    async startApp(packageName) {
        this.startedApps.push(packageName);
        return {};
    }
    async terminalRun(command, waitMs) {
        this.commands.push({ command, waitMs });
        return { output: this.commandOutput, exitCode: this.commandExitCode };
    }
    async postToChat(chatId, message) {
        this.chats.push({ chatId, message });
        return {};
    }
    now() {
        return this.clock;
    }
}
exports.FakeNotificationRuntime = FakeNotificationRuntime;
function tempDir(prefix = "notif_triggers_test_") {
    return node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), prefix));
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
