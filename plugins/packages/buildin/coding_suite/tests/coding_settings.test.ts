import { test } from "node:test";
import assert from "node:assert/strict";

// Mock the plugin runtime before loading compiled modules. main.ts registers
// IPC handlers at import time, and config.ts reads through PluginConfig.
let stored: any = null;
const files = new Map<string, string>();
(globalThis as any).PluginConfig = {
  async use(_name: string, defaults: any) {
    if (stored === null) stored = { ...defaults };
    return stored;
  },
  async flush(_config: any) {},
};
(globalThis as any).ToolPkg = {
  ipc: {
    on(_channel: string, _handler: any) {},
    async call(_channel: string, _payload: any, _options: any) {
      throw new Error("unexpected ipc call in test");
    },
  },
};
(globalThis as any).Tools = {
  Files: {
    async exists(path: string) {
      return { exists: files.has(path), isDirectory: false };
    },
    async read(path: string) {
      return { content: files.get(path) ?? "" };
    },
    async mkdir(_path: string, _createParents?: boolean) {
      return { successful: true, details: "" };
    },
    async write(path: string, content: string, append?: boolean) {
      files.set(path, append ? (files.get(path) ?? "") + content : content);
      return { operation: { successful: true, details: "" } };
    },
  },
};

const configModule = require("../dist/config.js");
const promptModule = require("../dist/prompt.js");
const mainModule = require("../dist/main.js");
const instructionsModule = require("../dist/project_instructions.js");
const {
  DEFAULT_SETTINGS,
  normalizeSettings,
  validateSettings,
  isValidRelativePath,
  memoryPath,
  pruneMemoryContent,
} = configModule;

test("normalize fills defaults for old stored config and keeps unlimited ranges", () => {
  const normalized = normalizeSettings({ prompt: "old prompt", memoryEnabled: false });
  assert.equal(normalized.prompt, "old prompt");
  assert.equal(normalized.memoryEnabled, false);
  assert.equal(normalized.promptPosition, "prepend");
  assert.equal(normalized.agentsMdPath, "AGENTS.md");
  assert.equal(normalized.memorySummaryMaxWords, 250);
  assert.equal(normalized.memoryHistoryLimit, 12);

  const clamped = normalizeSettings({
    checkTimeoutSeconds: 99999,
    memoryHistoryLimit: 0,
    agentsMdPath: "../escape.md",
    memoryPathLeaf: "/absolute.md",
    promptPosition: "sideways",
  });
  assert.equal(clamped.checkTimeoutSeconds, 99999);
  assert.equal(clamped.memoryHistoryLimit, 1);
  assert.equal(clamped.agentsMdPath, "AGENTS.md");
  assert.equal(clamped.memoryPathLeaf, ".operit/coding-memory.md");
  assert.equal(clamped.promptPosition, "prepend");
});

test("validate rejects bad paths, ranges, positions, and overrides", () => {
  assert.deepEqual(validateSettings({ ...DEFAULT_SETTINGS }), DEFAULT_SETTINGS);
  assert.equal(isValidRelativePath("docs/AGENTS.md"), true);
  assert.equal(isValidRelativePath("../AGENTS.md"), false);
  assert.equal(isValidRelativePath("/AGENTS.md"), false);
  assert.equal(isValidRelativePath("a//b.md"), false);
  assert.throws(
    () => validateSettings({ ...DEFAULT_SETTINGS, agentsMdPath: "../x.md" }),
    /agentsMdPath/
  );
  assert.throws(
    () => validateSettings({ ...DEFAULT_SETTINGS, checkTimeoutSeconds: 0 }),
    /checkTimeoutSeconds/
  );
  assert.throws(
    () => validateSettings({ ...DEFAULT_SETTINGS, memoryHistoryLimit: 2.5 }),
    /memoryHistoryLimit/
  );
  assert.throws(
    () => validateSettings({ ...DEFAULT_SETTINGS, promptPosition: "middle" }),
    /promptPosition/
  );
  const manyOverrides: Record<string, string> = {};
  for (let index = 0; index < 51; index += 1) manyOverrides[`/ws/${index}`] = "prompt";
  assert.equal(Object.keys(validateSettings({ ...DEFAULT_SETTINGS, projectPromptOverrides: manyOverrides }).projectPromptOverrides).length, 51);
});

test("memoryPath uses the configured leaf and falls back on invalid leaves", () => {
  const binding = { base: "/ws", workspace: "/ws" };
  assert.equal(memoryPath(binding), "/ws/.operit/coding-memory.md");
  assert.equal(memoryPath(binding, "notes/timeline.md"), "/ws/notes/timeline.md");
  assert.equal(memoryPath(binding, "../escape.md"), "/ws/.operit/coding-memory.md");
});

test("prune keeps preamble and newest entry while enforcing limits", () => {
  const content = "intro\n## one\nfirst\n## two\nsecond\n## three\nthird\n";
  assert.equal(pruneMemoryContent(content, 0, 0), content);
  assert.equal(
    pruneMemoryContent(content, 2, 0),
    "intro\n## two\nsecond\n## three\nthird\n"
  );
  const byChars = pruneMemoryContent(content, 0, 30);
  assert.match(byChars, /## three/);
  assert.doesNotMatch(byChars, /## one/);
  const single = "## only\n" + "x".repeat(500);
  assert.equal(pruneMemoryContent(single, 1, 10), single);
});

test("verification and scope sections carry command, timeout, limits, and patterns", () => {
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
  assert.match(text, /npm test/);
  assert.match(text, /120 seconds/);
  assert.match(text, /After 2 failed verification attempts/);
  assert.match(text, /review your own diff/);
  assert.match(text, /- src\/\*\*/);
  assert.match(text, /- tests\/\*\*/);
  assert.match(text, /- dist\/\*\*/);
  assert.deepEqual(promptModule.verificationAndScopeSections(DEFAULT_SETTINGS), []);
});

test("settings save, old-shape save, and reset preserve bindings and jobs", async () => {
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
  assert.equal(saved.prompt, "custom prompt");
  assert.equal(saved.promptPosition, "append");
  assert.equal(saved.pending, 1);
  assert.deepEqual(saved.errors, ["boom"]);

  const oldShape = await mainModule.settingsRequest({
    action: "save",
    prompt: "older screen prompt",
    memoryEnabled: false,
  });
  assert.equal(oldShape.prompt, "older screen prompt");
  assert.equal(oldShape.memoryEnabled, false);
  assert.equal(oldShape.promptPosition, "append");
  assert.equal(oldShape.checkCommand, "npm test");

  const reset = await mainModule.settingsRequest({ action: "reset" });
  assert.equal(reset.prompt, DEFAULT_SETTINGS.prompt);
  assert.equal(reset.promptPosition, "prepend");
  assert.equal(reset.pending, 1);
  assert.deepEqual(stored.bindings, { chat_1: { base: "/ws", workspace: "/ws" } });
  assert.equal(stored.jobs.length, 1);
});

test("composeContext applies override, truncation, auto-load, and position", async () => {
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
  assert.equal(context.position, "append");
  assert.equal(context.includeCurrentTime, false);
  assert.match(context.content, /project prompt/);
  assert.doesNotMatch(context.content, /global prompt/);
  assert.match(context.content, /npm test/);
  assert.match(context.content, /truncated at 10 characters/);
  assert.match(context.content, /newest entry/);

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
  assert.ok(minimal.content.startsWith(DEFAULT_SETTINGS.prompt));
  assert.match(minimal.content, /Git attribution and required checks/);
  assert.equal(minimal.position, "prepend");
});

test("project instructions list, read, create, and truncation state", async () => {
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
  assert.deepEqual(listed.workspaces, ["/other", "/ws"]);
  assert.equal(listed.workspace, "/other");
  assert.equal(listed.exists, false);
  assert.equal(listed.path, "/other/AGENTS.md");
  assert.equal(listed.revision, null);

  const created = await instructionsModule.projectInstructionsRequest({
    action: "save",
    workspace: "/ws",
    content: "A".repeat(25),
    expectedRevision: null,
  });
  assert.equal(created.exists, true);
  assert.equal(created.charCount, 25);
  assert.equal(created.maxChars, 10);
  assert.equal(created.truncated, true);
  assert.equal(created.injectedCharCount, 10);
  assert.equal(files.get("/ws/AGENTS.md"), "A".repeat(25));

  const read = await instructionsModule.projectInstructionsRequest({
    action: "read",
    workspace: "/ws",
  });
  assert.equal(read.content, "A".repeat(25));
  assert.equal(read.revision, created.revision);
});

test("project instructions save refuses disk changes unless forced", async () => {
  files.clear();
  files.set("/ws/AGENTS.md", "original");
  stored = { ...DEFAULT_SETTINGS, bindings: {}, jobs: [] };

  const loaded = await instructionsModule.projectInstructionsRequest({
    action: "read",
    workspace: "/ws",
  });
  files.set("/ws/AGENTS.md", "changed on disk");

  await assert.rejects(
    instructionsModule.projectInstructionsRequest({
      action: "save",
      workspace: "/ws",
      content: "my edit",
      expectedRevision: loaded.revision,
    }),
    /changed on disk since they were loaded/
  );
  assert.equal(files.get("/ws/AGENTS.md"), "changed on disk");

  const forced = await instructionsModule.projectInstructionsRequest({
    action: "save",
    workspace: "/ws",
    content: "my edit",
    expectedRevision: loaded.revision,
    force: true,
  });
  assert.equal(forced.content, "my edit");
  assert.equal(files.get("/ws/AGENTS.md"), "my edit");

  await assert.rejects(
    instructionsModule.projectInstructionsRequest({ action: "read", workspace: "  " }),
    /workspace path/
  );
});

test("project instructions dependency action shares the same handler", async () => {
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
  assert.equal(result.path, "/ws/docs/AGENTS.md");
  assert.equal(result.content, "nested rules");
  assert.equal(result.truncated, false);

  await assert.rejects(
    instructionsModule.projectInstructionsApi({ payload: null, callerPackage: "x" }),
    /list, read, or save/
  );
});
