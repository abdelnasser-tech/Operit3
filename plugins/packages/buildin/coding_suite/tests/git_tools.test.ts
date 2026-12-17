import { test } from "node:test";
import assert from "node:assert/strict";

let stored: any = null;
(globalThis as any).PluginConfig = {
  async use(_name: string, defaults: any) {
    if (stored === null) stored = { ...defaults };
    return stored;
  },
  async flush(_config: any) {},
};
(globalThis as any).ToolPkg = {
  ipc: { on(_channel: string, _handler: any) {}, async call() { throw new Error("unexpected ipc"); } },
};
(globalThis as any).Tools = { Files: {}, SoftwareSettings: { async exec() { throw new Error("no host in test"); } } };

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

test("trailer formatting expands agent and rejects bad formats", () => {
  assert.equal(git.formatTrailer(options.format, options.agentName),
    "Co-Authored-By: Operit 3 Agent <agent@operit.local>");
  assert.equal(git.formatTrailer("Generated-By: {agent}", ""), "Generated-By: Operit 3 Agent");
  assert.throws(() => git.formatTrailer("no colon here", "x"), /trailer/);
  assert.throws(() => git.formatTrailer("A: b\nC: d", "x"), /one non-empty line/);
});

test("trailer appends once and is idempotent", () => {
  const once = git.applyTrailer("Fix the thing", "commit", options);
  assert.equal(once, "Fix the thing\n\nCo-Authored-By: Operit 3 Agent <agent@operit.local>\n");
  assert.equal(git.applyTrailer(once, "commit", options), once);
  assert.equal(git.applyTrailer("Fix\n\nBody text.", "commit", options),
    "Fix\n\nBody text.\n\nCo-Authored-By: Operit 3 Agent <agent@operit.local>\n");
});

test("merge and amend get no trailer unless explicitly chosen", () => {
  assert.equal(git.applyTrailer("Merge branch x", "merge", options), "Merge branch x");
  assert.equal(git.applyTrailer("Fix", "amend", options), "Fix");
  assert.match(git.applyTrailer("Fix", "amend", { ...options, includeAmend: true }), /Co-Authored-By/);
  assert.equal(git.applyTrailer("Fix", "commit", { ...options, enabled: false }), "Fix");
});

test("commit plan stages, amends, and honors explicit trailer choice", () => {
  const plan = git.buildCommitPlan({ message: "Fix", paths: ["a.ts"] }, options);
  assert.deepEqual(plan.addArgs, ["add", "--", "a.ts"]);
  assert.equal(plan.trailerApplied, true);
  assert.equal(plan.commitArgs[0], "commit");
  const amend = git.buildCommitPlan({ message: "Fix", amend: true }, options);
  assert.equal(amend.trailerApplied, false);
  assert.ok(amend.commitArgs.includes("--amend"));
  const forced = git.buildCommitPlan({ message: "Fix", amend: true, includeTrailer: true }, options);
  assert.equal(forced.trailerApplied, true);
  const noEdit = git.buildCommitPlan({ message: "", amend: true }, options);
  assert.ok(noEdit.commitArgs.includes("--no-edit"));
  assert.throws(() => git.buildCommitPlan({ message: " " }, options), /required/);
});

test("merge plan adds trailer only when explicitly chosen and forces merge commit", () => {
  const plain = git.buildMergePlan({ ref: "feature" }, options);
  assert.equal(plain.trailerApplied, false);
  assert.equal(plain.noFastForward, false);
  assert.deepEqual(plain.mergeArgs, ["merge", "--no-edit", "-m", "Merge feature", "--", "feature"]);
  const chosen = git.buildMergePlan({ ref: "feature" }, { ...options, includeMerge: true });
  assert.equal(chosen.trailerApplied, true);
  assert.equal(chosen.noFastForward, true);
  assert.ok(chosen.mergeArgs.includes("--no-ff"));
  assert.match(chosen.message, /Co-Authored-By: Operit 3 Agent/);
  const perCall = git.buildMergePlan({ ref: "feature", message: "Land it", includeTrailer: true }, options);
  assert.equal(perCall.trailerApplied, true);
  assert.match(perCall.message, /^Land it/);
  const refused = git.buildMergePlan({ ref: "feature", includeTrailer: false }, { ...options, includeMerge: true });
  assert.equal(refused.trailerApplied, false);
  assert.throws(() => git.buildMergePlan({ ref: "-x" }, options), /dash/);
  assert.throws(() => git.buildMergePlan({ ref: " " }, options), /required/);
});

test("amend with empty message applies chosen trailer to existing message", () => {
  const plan = git.buildCommitPlan(
    { message: "", amend: true, includeTrailer: true, existingMessage: "Fix\n" }, options);
  assert.equal(plan.trailerApplied, true);
  assert.ok(!plan.commitArgs.includes("--no-edit"));
  assert.match(plan.message, /Co-Authored-By/);
  assert.throws(() => git.buildCommitPlan(
    { message: "", amend: true, includeTrailer: true }, options), /existing HEAD message/);
  const plain = git.buildCommitPlan({ message: "", amend: true, existingMessage: "Fix" }, options);
  assert.ok(plain.commitArgs.includes("--no-edit"));
});

test("workspace exec target resolves id, folder path, and subdir", () => {
  const list = { workspaces: [
    { id: "ws1", folders: [{ path: "/workspace/app" }] },
    { id: "ws2", folders: [{ path: "/workspace/app/nested" }] },
  ] };
  assert.deepEqual(git.resolveWorkspaceExecTarget(list, "ws1"), { workspaceId: "ws1", subdir: "" });
  assert.deepEqual(git.resolveWorkspaceExecTarget(list, "/workspace/app/"), { workspaceId: "ws1", subdir: "" });
  assert.deepEqual(git.resolveWorkspaceExecTarget(list, "/workspace/app/repo"),
    { workspaceId: "ws1", subdir: "repo" });
  assert.deepEqual(git.resolveWorkspaceExecTarget(list, "/workspace/app/nested/repo"),
    { workspaceId: "ws2", subdir: "repo" });
  assert.equal(git.resolveWorkspaceExecTarget(list, "/elsewhere"), null);
  assert.equal(git.resolveWorkspaceExecTarget(null, "/workspace/app"), null);
});

test("check commands resolve per workspace over default", () => {
  assert.deepEqual(git.commandsForWorkspace({ "/w/app": "npm test\n\nnpm run lint" }, "make check", "/w/app"),
    ["npm test", "npm run lint"]);
  assert.deepEqual(git.commandsForWorkspace({}, "make check", "/w/other"), ["make check"]);
  assert.deepEqual(git.commandsForWorkspace({ "/w/app": "" }, "make check", "/w/app"), []);
  assert.deepEqual(git.commandsForWorkspace({ "/w/app/": "npm test" }, "make check", "/w/app"), ["npm test"]);
});

test("required checks pass, fail, and record exact commands and statuses", async () => {
  const runner = async (_workspace: string, command: string) =>
    command === "ok" ? { exitCode: 0, stdout: "fine", stderr: "" }
      : { exitCode: 2, stdout: "", stderr: "boom" };
  const passed = await git.runRequiredChecks(runner, "/w", ["ok"], 5, "delivery");
  assert.equal(passed.status, "passed");
  assert.equal(git.handoffAllowed(passed), true);
  assert.equal(passed.results[0].command, "ok");
  assert.equal(passed.results[0].exitCode, 0);

  const blocked = await git.runRequiredChecks(runner, "/w", ["ok", "bad"], 5, "subagent handoff");
  assert.equal(blocked.status, "blocked");
  assert.equal(git.handoffAllowed(blocked), false);
  assert.match(blocked.reason, /"bad" exited with status 2/);
  assert.equal(blocked.results.length, 2);
});

test("required checks timeout blocks and says the command may still run", async () => {
  const slow = () => new Promise(() => {});
  const run = await git.runRequiredChecks(slow, "/w", ["sleep 99"], 0.05, "delivery");
  assert.equal(run.status, "blocked");
  assert.equal(run.results[0].timedOut, true);
  assert.match(run.results[0].stderr, /may still be running/);
});

test("no commands is recorded as not_configured, never silently skipped", async () => {
  const run = await git.runRequiredChecks(async () => ({ exitCode: 0, stdout: "", stderr: "" }), "/w", [], 5, "delivery");
  assert.equal(run.status, "not_configured");
  assert.match(run.reason, /not silently skipped/);
  assert.equal(git.handoffAllowed(run), true);
});

test("override needs explicit flag and reason, failure record stays", async () => {
  const blocked = await git.runRequiredChecks(
    async () => ({ exitCode: 1, stdout: "", stderr: "no" }), "/w", ["test"], 5, "delivery");
  assert.throws(() => git.applyOverride(blocked, false, "ship it"), /explicit user override/);
  assert.throws(() => git.applyOverride(blocked, true, "  "), /reason/);
  const overridden = git.applyOverride(blocked, true, "user said ship it");
  assert.equal(overridden.status, "overridden");
  assert.equal(overridden.overrideReason, "user said ship it");
  assert.equal(overridden.results[0].exitCode, 1);
  assert.equal(git.handoffAllowed(overridden), true);
});

test("settings defaults state attribution on and required checks off", () => {
  const defaults = configModule.DEFAULT_SETTINGS;
  assert.equal(defaults.gitAttributionEnabled, true);
  assert.equal(defaults.gitAttributionIncludeMerge, false);
  assert.equal(defaults.gitAttributionIncludeAmend, false);
  assert.equal(defaults.requiredChecksEnabled, false);
  assert.equal(defaults.requiredCheckTimeoutSeconds, 300);
  assert.deepEqual(configModule.validateSettings({ ...defaults }), defaults);
  assert.throws(() => configModule.validateSettings({ ...defaults, gitAttributionTrailer: "bad" }), /trailer/);
  const normalized = configModule.normalizeSettings({ prompt: "old" });
  assert.equal(normalized.gitAttributionAgentName, "Operit 3 Agent");
  assert.deepEqual(normalized.requiredChecksPerWorkspace, {});
});

test("prompt section states trailer, shell limit, and blocking checks", () => {
  const settings = { ...configModule.DEFAULT_SETTINGS, requiredChecksEnabled: true };
  const section = promptModule.gitSection(settings);
  assert.match(section, /git_commit tool/);
  assert.match(section, /Co-Authored-By: Operit 3 Agent/);
  assert.match(section, /not intercepted/);
  assert.match(section, /run_delivery_checks/);
  assert.match(section, /user_override=true/);
});
