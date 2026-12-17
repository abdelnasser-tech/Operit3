"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
// Mock the plugin runtime before loading compiled modules. main.ts registers
// IPC handlers at import time, and config.ts reads through PluginConfig.
let stored = null;
const files = new Map();
globalThis.PluginConfig = {
    async use(_name, defaults) {
        if (stored === null)
            stored = { ...defaults };
        return stored;
    },
    async flush(_config) { },
};
globalThis.ToolPkg = {
    ipc: {
        on(_channel, _handler) { },
        async call(_channel, _payload, _options) {
            throw new Error("unexpected ipc call in test");
        },
    },
};
globalThis.Tools = {
    Files: {
        async exists(path) {
            return { exists: files.has(path), isDirectory: false };
        },
        async read(path) {
            return { content: files.get(path) ?? "" };
        },
        async mkdir(_path, _createParents) {
            return { successful: true, details: "" };
        },
        async write(path, content, append) {
            files.set(path, append ? (files.get(path) ?? "") + content : content);
            return { operation: { successful: true, details: "" } };
        },
    },
};
const configModule = require("../dist/config.js");
const promptModule = require("../dist/prompt.js");
const mainModule = require("../dist/main.js");
const instructionsModule = require("../dist/project_instructions.js");
const { DEFAULT_SETTINGS, normalizeSettings, validateSettings, isValidRelativePath, memoryPath, pruneMemoryContent, } = configModule;
(0, node_test_1.test)("normalize fills defaults for old stored config and keeps unlimited ranges", () => {
    const normalized = normalizeSettings({ prompt: "old prompt", memoryEnabled: false });
    strict_1.default.equal(normalized.prompt, "old prompt");
    strict_1.default.equal(normalized.memoryEnabled, false);
    strict_1.default.equal(normalized.promptPosition, "prepend");
    strict_1.default.equal(normalized.agentsMdPath, "AGENTS.md");
    strict_1.default.equal(normalized.memorySummaryMaxWords, 250);
    strict_1.default.equal(normalized.memoryHistoryLimit, 12);
    const clamped = normalizeSettings({
        checkTimeoutSeconds: 99999,
        memoryHistoryLimit: 0,
        agentsMdPath: "../escape.md",
        memoryPathLeaf: "/absolute.md",
        promptPosition: "sideways",
    });
    strict_1.default.equal(clamped.checkTimeoutSeconds, 99999);
    strict_1.default.equal(clamped.memoryHistoryLimit, 1);
    strict_1.default.equal(clamped.agentsMdPath, "AGENTS.md");
    strict_1.default.equal(clamped.memoryPathLeaf, ".operit/coding-memory.md");
    strict_1.default.equal(clamped.promptPosition, "prepend");
});
(0, node_test_1.test)("validate rejects bad paths, ranges, positions, and overrides", () => {
    strict_1.default.deepEqual(validateSettings({ ...DEFAULT_SETTINGS }), DEFAULT_SETTINGS);
    strict_1.default.equal(isValidRelativePath("docs/AGENTS.md"), true);
    strict_1.default.equal(isValidRelativePath("../AGENTS.md"), false);
    strict_1.default.equal(isValidRelativePath("/AGENTS.md"), false);
    strict_1.default.equal(isValidRelativePath("a//b.md"), false);
    strict_1.default.throws(() => validateSettings({ ...DEFAULT_SETTINGS, agentsMdPath: "../x.md" }), /agentsMdPath/);
    strict_1.default.throws(() => validateSettings({ ...DEFAULT_SETTINGS, checkTimeoutSeconds: 0 }), /checkTimeoutSeconds/);
    strict_1.default.throws(() => validateSettings({ ...DEFAULT_SETTINGS, memoryHistoryLimit: 2.5 }), /memoryHistoryLimit/);
    strict_1.default.throws(() => validateSettings({ ...DEFAULT_SETTINGS, promptPosition: "middle" }), /promptPosition/);
    const manyOverrides = {};
    for (let index = 0; index < 51; index += 1)
        manyOverrides[`/ws/${index}`] = "prompt";
    strict_1.default.equal(Object.keys(validateSettings({ ...DEFAULT_SETTINGS, projectPromptOverrides: manyOverrides }).projectPromptOverrides).length, 51);
});
(0, node_test_1.test)("memoryPath uses the configured leaf and falls back on invalid leaves", () => {
    const binding = { base: "/ws", workspace: "/ws" };
    strict_1.default.equal(memoryPath(binding), "/ws/.operit/coding-memory.md");
    strict_1.default.equal(memoryPath(binding, "notes/timeline.md"), "/ws/notes/timeline.md");
    strict_1.default.equal(memoryPath(binding, "../escape.md"), "/ws/.operit/coding-memory.md");
});
(0, node_test_1.test)("prune keeps preamble and newest entry while enforcing limits", () => {
    const content = "intro\n## one\nfirst\n## two\nsecond\n## three\nthird\n";
    strict_1.default.equal(pruneMemoryContent(content, 0, 0), content);
    strict_1.default.equal(pruneMemoryContent(content, 2, 0), "intro\n## two\nsecond\n## three\nthird\n");
    const byChars = pruneMemoryContent(content, 0, 30);
    strict_1.default.match(byChars, /## three/);
    strict_1.default.doesNotMatch(byChars, /## one/);
    const single = "## only\n" + "x".repeat(500);
    strict_1.default.equal(pruneMemoryContent(single, 1, 10), single);
});
(0, node_test_1.test)("verification and scope sections carry command, timeout, limits, and patterns", () => {
    const sections = promptModule.verificationAndScopeSections({
        ...DEFAULT_SETTINGS,
        verificationEnabled: true,
        checkCommand: "npm test",
        checkTimeoutSeconds: 120,
        maxFailedVerifications: 2,
        diffReviewEnabled: true,
        fileScopeAllowlist: "src/**\n tests/** ",
        fileScopeDenylist: "dist/**",
    });
    const text = sections.join("\n");
    strict_1.default.match(text, /npm test/);
    strict_1.default.match(text, /120 seconds/);
    strict_1.default.match(text, /After 2 failed verification attempts/);
    strict_1.default.match(text, /review your own diff/);
    strict_1.default.match(text, /- src\/\*\*/);
    strict_1.default.match(text, /- tests\/\*\*/);
    strict_1.default.match(text, /- dist\/\*\*/);
    strict_1.default.deepEqual(promptModule.verificationAndScopeSections(DEFAULT_SETTINGS), []);
});
(0, node_test_1.test)("settings save, old-shape save, and reset preserve bindings and jobs", async () => {
    stored = {
        ...DEFAULT_SETTINGS,
        bindings: { chat_1: { base: "/ws", workspace: "/ws" } },
        jobs: [{ id: "job1", chatId: "chat_1", timestamp: 1, variant: 0, path: "/ws/.operit/coding-memory.md", turns: [], summary: null, error: "boom" }],
    };
    const saved = await mainModule.settingsRequest({
        action: "save",
        settings: {
            ...DEFAULT_SETTINGS,
            prompt: "custom prompt",
            promptPosition: "append",
            checkCommand: "npm test",
            verificationEnabled: true,
        },
    });
    strict_1.default.equal(saved.prompt, "custom prompt");
    strict_1.default.equal(saved.promptPosition, "append");
    strict_1.default.equal(saved.pending, 1);
    strict_1.default.deepEqual(saved.errors, ["boom"]);
    const oldShape = await mainModule.settingsRequest({
        action: "save",
        prompt: "older screen prompt",
        memoryEnabled: false,
    });
    strict_1.default.equal(oldShape.prompt, "older screen prompt");
    strict_1.default.equal(oldShape.memoryEnabled, false);
    strict_1.default.equal(oldShape.promptPosition, "append");
    strict_1.default.equal(oldShape.checkCommand, "npm test");
    const reset = await mainModule.settingsRequest({ action: "reset" });
    strict_1.default.equal(reset.prompt, DEFAULT_SETTINGS.prompt);
    strict_1.default.equal(reset.promptPosition, "prepend");
    strict_1.default.equal(reset.pending, 1);
    strict_1.default.deepEqual(stored.bindings, { chat_1: { base: "/ws", workspace: "/ws" } });
    strict_1.default.equal(stored.jobs.length, 1);
});
(0, node_test_1.test)("composeContext applies override, truncation, auto-load, and position", async () => {
    files.clear();
    files.set("/ws/AGENTS.md", "A".repeat(50));
    files.set("/ws/.operit/coding-memory.md", "old entry\n" + "M".repeat(50) + "\nnewest entry");
    stored = {
        ...DEFAULT_SETTINGS,
        prompt: "global prompt",
        promptPosition: "append",
        includeCurrentTime: false,
        agentsMdMaxChars: 10,
        projectPromptOverrides: { "/ws": "project prompt" },
        verificationEnabled: true,
        checkCommand: "npm test",
        memoryAutoLoad: true,
        memoryAutoLoadMaxChars: 100,
        bindings: {},
        jobs: [],
    };
    const context = await promptModule.composeContext({
        binding: { base: "/ws", workspace: "/ws" },
    });
    strict_1.default.equal(context.position, "append");
    strict_1.default.equal(context.includeCurrentTime, false);
    strict_1.default.match(context.content, /project prompt/);
    strict_1.default.doesNotMatch(context.content, /global prompt/);
    strict_1.default.match(context.content, /npm test/);
    strict_1.default.match(context.content, /truncated at 10 characters/);
    strict_1.default.match(context.content, /newest entry/);
    stored = {
        ...DEFAULT_SETTINGS,
        agentsMdEnabled: false,
        memoryEnabled: false,
        bindings: {},
        jobs: [],
    };
    const minimal = await promptModule.composeContext({
        binding: { base: "/ws", workspace: "/ws" },
    });
    strict_1.default.ok(minimal.content.startsWith(DEFAULT_SETTINGS.prompt));
    strict_1.default.match(minimal.content, /Git attribution and required checks/);
    strict_1.default.equal(minimal.position, "prepend");
});
(0, node_test_1.test)("project instructions list, read, create, and truncation state", async () => {
    files.clear();
    stored = {
        ...DEFAULT_SETTINGS,
        agentsMdMaxChars: 10,
        projectPromptOverrides: { "/other": "prompt" },
        bindings: {
            chat_1: { base: "/ws", workspace: "/ws" },
            chat_2: { base: "/out", workspace: null },
        },
        jobs: [],
    };
    const listed = await instructionsModule.projectInstructionsRequest({ action: "list" });
    strict_1.default.deepEqual(listed.workspaces, ["/other", "/ws"]);
    strict_1.default.equal(listed.workspace, "/other");
    strict_1.default.equal(listed.exists, false);
    strict_1.default.equal(listed.path, "/other/AGENTS.md");
    strict_1.default.equal(listed.revision, null);
    const created = await instructionsModule.projectInstructionsRequest({
        action: "save",
        workspace: "/ws",
        content: "A".repeat(25),
        expectedRevision: null,
    });
    strict_1.default.equal(created.exists, true);
    strict_1.default.equal(created.charCount, 25);
    strict_1.default.equal(created.maxChars, 10);
    strict_1.default.equal(created.truncated, true);
    strict_1.default.equal(created.injectedCharCount, 10);
    strict_1.default.equal(files.get("/ws/AGENTS.md"), "A".repeat(25));
    const read = await instructionsModule.projectInstructionsRequest({
        action: "read",
        workspace: "/ws",
    });
    strict_1.default.equal(read.content, "A".repeat(25));
    strict_1.default.equal(read.revision, created.revision);
});
(0, node_test_1.test)("project instructions save refuses disk changes unless forced", async () => {
    files.clear();
    files.set("/ws/AGENTS.md", "original");
    stored = { ...DEFAULT_SETTINGS, bindings: {}, jobs: [] };
    const loaded = await instructionsModule.projectInstructionsRequest({
        action: "read",
        workspace: "/ws",
    });
    files.set("/ws/AGENTS.md", "changed on disk");
    await strict_1.default.rejects(instructionsModule.projectInstructionsRequest({
        action: "save",
        workspace: "/ws",
        content: "my edit",
        expectedRevision: loaded.revision,
    }), /changed on disk since they were loaded/);
    strict_1.default.equal(files.get("/ws/AGENTS.md"), "changed on disk");
    const forced = await instructionsModule.projectInstructionsRequest({
        action: "save",
        workspace: "/ws",
        content: "my edit",
        expectedRevision: loaded.revision,
        force: true,
    });
    strict_1.default.equal(forced.content, "my edit");
    strict_1.default.equal(files.get("/ws/AGENTS.md"), "my edit");
    await strict_1.default.rejects(instructionsModule.projectInstructionsRequest({ action: "read", workspace: "  " }), /workspace path/);
});
(0, node_test_1.test)("project instructions dependency action shares the same handler", async () => {
    files.clear();
    files.set("/ws/docs/AGENTS.md", "nested rules");
    stored = {
        ...DEFAULT_SETTINGS,
        agentsMdPath: "docs/AGENTS.md",
        bindings: { chat_1: { base: "/ws", workspace: "/ws" } },
        jobs: [],
    };
    const result = await instructionsModule.projectInstructionsApi({
        payload: { action: "read", workspace: "/ws" },
        callerPackage: "com.example.dependent",
    });
    strict_1.default.equal(result.path, "/ws/docs/AGENTS.md");
    strict_1.default.equal(result.content, "nested rules");
    strict_1.default.equal(result.truncated, false);
    await strict_1.default.rejects(instructionsModule.projectInstructionsApi({ payload: null, callerPackage: "x" }), /list, read, or save/);
});
