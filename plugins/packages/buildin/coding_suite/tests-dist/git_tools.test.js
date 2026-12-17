"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
let stored = null;
globalThis.PluginConfig = {
    async use(_name, defaults) {
        if (stored === null)
            stored = { ...defaults };
        return stored;
    },
    async flush(_config) { },
};
globalThis.ToolPkg = {
    ipc: { on(_channel, _handler) { }, async call() { throw new Error("unexpected ipc"); } },
};
globalThis.Tools = { Files: {}, SoftwareSettings: { async exec() { throw new Error("no host in test"); } } };
const git = require("../dist/git_checks.js");
const configModule = require("../dist/config.js");
const promptModule = require("../dist/prompt.js");
const options = {
    enabled: true,
    format: "Co-Authored-By: {agent} <agent@operit.local>",
    agentName: "Operit 3 Agent",
    includeMerge: false,
    includeAmend: false,
};
(0, node_test_1.test)("trailer formatting expands agent and rejects bad formats", () => {
    strict_1.default.equal(git.formatTrailer(options.format, options.agentName), "Co-Authored-By: Operit 3 Agent <agent@operit.local>");
    strict_1.default.equal(git.formatTrailer("Generated-By: {agent}", ""), "Generated-By: Operit 3 Agent");
    strict_1.default.throws(() => git.formatTrailer("no colon here", "x"), /trailer/);
    strict_1.default.throws(() => git.formatTrailer("A: b\nC: d", "x"), /one non-empty line/);
});
(0, node_test_1.test)("trailer appends once and is idempotent", () => {
    const once = git.applyTrailer("Fix the thing", "commit", options);
    strict_1.default.equal(once, "Fix the thing\n\nCo-Authored-By: Operit 3 Agent <agent@operit.local>\n");
    strict_1.default.equal(git.applyTrailer(once, "commit", options), once);
    strict_1.default.equal(git.applyTrailer("Fix\n\nBody text.", "commit", options), "Fix\n\nBody text.\n\nCo-Authored-By: Operit 3 Agent <agent@operit.local>\n");
});
(0, node_test_1.test)("merge and amend get no trailer unless explicitly chosen", () => {
    strict_1.default.equal(git.applyTrailer("Merge branch x", "merge", options), "Merge branch x");
    strict_1.default.equal(git.applyTrailer("Fix", "amend", options), "Fix");
    strict_1.default.match(git.applyTrailer("Fix", "amend", { ...options, includeAmend: true }), /Co-Authored-By/);
    strict_1.default.equal(git.applyTrailer("Fix", "commit", { ...options, enabled: false }), "Fix");
});
(0, node_test_1.test)("commit plan stages, amends, and honors explicit trailer choice", () => {
    const plan = git.buildCommitPlan({ message: "Fix", paths: ["a.ts"] }, options);
    strict_1.default.deepEqual(plan.addArgs, ["add", "--", "a.ts"]);
    strict_1.default.equal(plan.trailerApplied, true);
    strict_1.default.equal(plan.commitArgs[0], "commit");
    const amend = git.buildCommitPlan({ message: "Fix", amend: true }, options);
    strict_1.default.equal(amend.trailerApplied, false);
    strict_1.default.ok(amend.commitArgs.includes("--amend"));
    const forced = git.buildCommitPlan({ message: "Fix", amend: true, includeTrailer: true }, options);
    strict_1.default.equal(forced.trailerApplied, true);
    const noEdit = git.buildCommitPlan({ message: "", amend: true }, options);
    strict_1.default.ok(noEdit.commitArgs.includes("--no-edit"));
    strict_1.default.throws(() => git.buildCommitPlan({ message: " " }, options), /required/);
});
(0, node_test_1.test)("merge plan adds trailer only when explicitly chosen and forces merge commit", () => {
    const plain = git.buildMergePlan({ ref: "feature" }, options);
    strict_1.default.equal(plain.trailerApplied, false);
    strict_1.default.equal(plain.noFastForward, false);
    strict_1.default.deepEqual(plain.mergeArgs, ["merge", "--no-edit", "-m", "Merge feature", "--", "feature"]);
    const chosen = git.buildMergePlan({ ref: "feature" }, { ...options, includeMerge: true });
    strict_1.default.equal(chosen.trailerApplied, true);
    strict_1.default.equal(chosen.noFastForward, true);
    strict_1.default.ok(chosen.mergeArgs.includes("--no-ff"));
    strict_1.default.match(chosen.message, /Co-Authored-By: Operit 3 Agent/);
    const perCall = git.buildMergePlan({ ref: "feature", message: "Land it", includeTrailer: true }, options);
    strict_1.default.equal(perCall.trailerApplied, true);
    strict_1.default.match(perCall.message, /^Land it/);
    const refused = git.buildMergePlan({ ref: "feature", includeTrailer: false }, { ...options, includeMerge: true });
    strict_1.default.equal(refused.trailerApplied, false);
    strict_1.default.throws(() => git.buildMergePlan({ ref: "-x" }, options), /dash/);
    strict_1.default.throws(() => git.buildMergePlan({ ref: " " }, options), /required/);
});
(0, node_test_1.test)("amend with empty message applies chosen trailer to existing message", () => {
    const plan = git.buildCommitPlan({ message: "", amend: true, includeTrailer: true, existingMessage: "Fix\n" }, options);
    strict_1.default.equal(plan.trailerApplied, true);
    strict_1.default.ok(!plan.commitArgs.includes("--no-edit"));
    strict_1.default.match(plan.message, /Co-Authored-By/);
    strict_1.default.throws(() => git.buildCommitPlan({ message: "", amend: true, includeTrailer: true }, options), /existing HEAD message/);
    const plain = git.buildCommitPlan({ message: "", amend: true, existingMessage: "Fix" }, options);
    strict_1.default.ok(plain.commitArgs.includes("--no-edit"));
});
(0, node_test_1.test)("workspace exec target resolves id, folder path, and subdir", () => {
    const list = { workspaces: [
            { id: "ws1", folders: [{ path: "/workspace/app" }] },
            { id: "ws2", folders: [{ path: "/workspace/app/nested" }] },
        ] };
    strict_1.default.deepEqual(git.resolveWorkspaceExecTarget(list, "ws1"), { workspaceId: "ws1", subdir: "" });
    strict_1.default.deepEqual(git.resolveWorkspaceExecTarget(list, "/workspace/app/"), { workspaceId: "ws1", subdir: "" });
    strict_1.default.deepEqual(git.resolveWorkspaceExecTarget(list, "/workspace/app/repo"), { workspaceId: "ws1", subdir: "repo" });
    strict_1.default.deepEqual(git.resolveWorkspaceExecTarget(list, "/workspace/app/nested/repo"), { workspaceId: "ws2", subdir: "repo" });
    strict_1.default.equal(git.resolveWorkspaceExecTarget(list, "/elsewhere"), null);
    strict_1.default.equal(git.resolveWorkspaceExecTarget(null, "/workspace/app"), null);
});
(0, node_test_1.test)("check commands resolve per workspace over default", () => {
    strict_1.default.deepEqual(git.commandsForWorkspace({ "/w/app": "npm test\n\nnpm run lint" }, "make check", "/w/app"), ["npm test", "npm run lint"]);
    strict_1.default.deepEqual(git.commandsForWorkspace({}, "make check", "/w/other"), ["make check"]);
    strict_1.default.deepEqual(git.commandsForWorkspace({ "/w/app": "" }, "make check", "/w/app"), []);
    strict_1.default.deepEqual(git.commandsForWorkspace({ "/w/app/": "npm test" }, "make check", "/w/app"), ["npm test"]);
});
(0, node_test_1.test)("required checks pass, fail, and record exact commands and statuses", async () => {
    const runner = async (_workspace, command) => command === "ok" ? { exitCode: 0, stdout: "fine", stderr: "" }
        : { exitCode: 2, stdout: "", stderr: "boom" };
    const passed = await git.runRequiredChecks(runner, "/w", ["ok"], 5, "delivery");
    strict_1.default.equal(passed.status, "passed");
    strict_1.default.equal(git.handoffAllowed(passed), true);
    strict_1.default.equal(passed.results[0].command, "ok");
    strict_1.default.equal(passed.results[0].exitCode, 0);
    const blocked = await git.runRequiredChecks(runner, "/w", ["ok", "bad"], 5, "subagent handoff");
    strict_1.default.equal(blocked.status, "blocked");
    strict_1.default.equal(git.handoffAllowed(blocked), false);
    strict_1.default.match(blocked.reason, /"bad" exited with status 2/);
    strict_1.default.equal(blocked.results.length, 2);
});
(0, node_test_1.test)("required checks timeout blocks and says the command may still run", async () => {
    const slow = () => new Promise(() => { });
    const run = await git.runRequiredChecks(slow, "/w", ["sleep 99"], 0.05, "delivery");
    strict_1.default.equal(run.status, "blocked");
    strict_1.default.equal(run.results[0].timedOut, true);
    strict_1.default.match(run.results[0].stderr, /may still be running/);
});
(0, node_test_1.test)("no commands is recorded as not_configured, never silently skipped", async () => {
    const run = await git.runRequiredChecks(async () => ({ exitCode: 0, stdout: "", stderr: "" }), "/w", [], 5, "delivery");
    strict_1.default.equal(run.status, "not_configured");
    strict_1.default.match(run.reason, /not silently skipped/);
    strict_1.default.equal(git.handoffAllowed(run), true);
});
(0, node_test_1.test)("override needs explicit flag and reason, failure record stays", async () => {
    const blocked = await git.runRequiredChecks(async () => ({ exitCode: 1, stdout: "", stderr: "no" }), "/w", ["test"], 5, "delivery");
    strict_1.default.throws(() => git.applyOverride(blocked, false, "ship it"), /explicit user override/);
    strict_1.default.throws(() => git.applyOverride(blocked, true, "  "), /reason/);
    const overridden = git.applyOverride(blocked, true, "user said ship it");
    strict_1.default.equal(overridden.status, "overridden");
    strict_1.default.equal(overridden.overrideReason, "user said ship it");
    strict_1.default.equal(overridden.results[0].exitCode, 1);
    strict_1.default.equal(git.handoffAllowed(overridden), true);
});
(0, node_test_1.test)("settings defaults state attribution on and required checks off", () => {
    const defaults = configModule.DEFAULT_SETTINGS;
    strict_1.default.equal(defaults.gitAttributionEnabled, true);
    strict_1.default.equal(defaults.gitAttributionIncludeMerge, false);
    strict_1.default.equal(defaults.gitAttributionIncludeAmend, false);
    strict_1.default.equal(defaults.requiredChecksEnabled, false);
    strict_1.default.equal(defaults.requiredCheckTimeoutSeconds, 300);
    strict_1.default.deepEqual(configModule.validateSettings({ ...defaults }), defaults);
    strict_1.default.throws(() => configModule.validateSettings({ ...defaults, gitAttributionTrailer: "bad" }), /trailer/);
    const normalized = configModule.normalizeSettings({ prompt: "old" });
    strict_1.default.equal(normalized.gitAttributionAgentName, "Operit 3 Agent");
    strict_1.default.deepEqual(normalized.requiredChecksPerWorkspace, {});
});
(0, node_test_1.test)("prompt section states trailer, shell limit, and blocking checks", () => {
    const settings = { ...configModule.DEFAULT_SETTINGS, requiredChecksEnabled: true };
    const section = promptModule.gitSection(settings);
    strict_1.default.match(section, /git_commit tool/);
    strict_1.default.match(section, /Co-Authored-By: Operit 3 Agent/);
    strict_1.default.match(section, /not intercepted/);
    strict_1.default.match(section, /run_delivery_checks/);
    strict_1.default.match(section, /user_override=true/);
});
