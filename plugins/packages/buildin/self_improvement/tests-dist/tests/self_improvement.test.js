"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const core_js_1 = require("../src/core.js");
const service_js_1 = require("../src/service.js");
const store_js_1 = require("../src/store.js");
let seq = 0;
const nextId = () => `id-${++seq}`;
(0, node_test_1.test)("defaults are observe-first and bounded", () => {
    const settings = (0, core_js_1.normalizeSettings)({});
    strict_1.default.equal(settings.enabled, false);
    strict_1.default.equal(settings.gateMode, "observe");
    strict_1.default.equal(settings.blockingEnabled, false);
    strict_1.default.equal(settings.reflectionEnabled, false);
    strict_1.default.equal(settings.selfTuningEnabled, false);
    strict_1.default.equal(settings.autoApplyRefinements, false);
    strict_1.default.equal(settings.evalScheduleEnabled, false);
    strict_1.default.ok(settings.captureThreshold >= settings.captureThresholdMin);
    strict_1.default.ok(settings.captureThreshold <= settings.captureThresholdMax);
});
(0, node_test_1.test)("repeated tool failures deduplicate into one candidate at threshold", () => {
    const state = (0, core_js_1.emptyState)(1000);
    state.settings.captureThreshold = 3;
    const first = (0, core_js_1.recordFailure)(state, "web_search", "HTTP 500 request 123 failed", "chat-1", 1000, nextId);
    const second = (0, core_js_1.recordFailure)(state, "web_search", "HTTP 500 request 456 failed", "chat-1", 2000, nextId);
    const third = (0, core_js_1.recordFailure)(state, "web_search", "HTTP 500 request 789 failed", "chat-1", 3000, nextId);
    strict_1.default.equal(first.candidate, undefined);
    strict_1.default.equal(second.candidate, undefined);
    strict_1.default.equal(third.created, true);
    strict_1.default.equal(state.lessons.length, 1);
    strict_1.default.equal(state.lessons[0].status, "candidate");
    strict_1.default.equal(state.lessons[0].check.failureSignature, third.signature);
    const fourth = (0, core_js_1.recordFailure)(state, "web_search", "HTTP 500 request 999 failed", "chat-1", 4000, nextId);
    strict_1.default.equal(fourth.created, false);
    strict_1.default.equal(state.lessons.length, 1);
    strict_1.default.equal(state.lessons[0].evidence.length, 2);
});
(0, node_test_1.test)("user corrections become candidates and non-corrections do not", () => {
    const state = (0, core_js_1.emptyState)(1000);
    strict_1.default.equal((0, core_js_1.captureUserCorrection)(state, "Please summarize this page", "chat", 1000, nextId), undefined);
    const lesson = (0, core_js_1.captureUserCorrection)(state, "No, do not retry the same failed call unchanged", "chat", 2000, nextId);
    strict_1.default.equal(lesson?.status, "candidate");
    strict_1.default.equal(lesson?.source, "user_correction");
});
(0, node_test_1.test)("matching, structured checks, and gate exemptions work", () => {
    const state = (0, core_js_1.emptyState)(1000);
    const { lesson } = (0, core_js_1.upsertCandidate)(state, {
        title: "Verify search",
        rule: "Verify search results by URL before claiming success.",
        status: "active",
        triggers: { toolNames: ["search_google"], keywords: ["search"] },
        check: { forbiddenParameterPatterns: ["provider=bing"] },
    }, 1000, nextId);
    const matches = (0, core_js_1.matchedLessons)(state, { toolName: "search_google", parametersText: "query=test", taskText: "search" });
    strict_1.default.equal(matches[0].lesson.id, lesson.id);
    strict_1.default.match((0, core_js_1.checkViolation)(lesson, "search_google", "provider=bing"), /forbidden/);
    strict_1.default.equal((0, core_js_1.checkViolation)(lesson, "search_google", "query=test"), "");
    strict_1.default.equal((0, core_js_1.isGateExempt)("record_lesson"), true);
    strict_1.default.equal((0, core_js_1.isGateExempt)("self_improvement_tools:retire_lesson"), true);
    strict_1.default.equal((0, core_js_1.isGateExempt)("search_google"), false);
});
(0, node_test_1.test)("service gate observes, verifies success, and counts repeat failure violation", async () => {
    let now = 10000;
    const service = new service_js_1.SelfImprovementService(new store_js_1.MemoryStateStore(now), async () => ({ text: "ok" }), () => now);
    await service.saveSettings({ enabled: true, captureThreshold: 2 });
    const lesson = await service.recordLesson({
        title: "Verify browser",
        rule: "Verify browser navigation by reading back the page.",
        status: "active",
        triggers: { toolNames: ["browser_goto"] },
        evidenceSummary: "Browser claimed success without read-back.",
    });
    const injection = await service.promptInjection("browser navigation task", "chat-1", ["browser_goto"]);
    strict_1.default.match(injection, /Verify browser/);
    const gate = await service.toolGate("browser_goto", { url: "https://example.com" }, "chat-1");
    strict_1.default.equal(gate.action, "allow");
    now += 1000;
    await service.toolOutcome("browser_goto", true, "", "chat-1");
    await service.messagePersisted({ chatId: "chat-1", sender: "assistant", content: "Verified the page title and URL." });
    const after = (await service.listLessons({ query: "Verify browser" }))[0];
    strict_1.default.equal(after.id, lesson.id);
    strict_1.default.ok(after.gateHits >= 2);
    strict_1.default.ok(after.timesApplied >= 2);
    strict_1.default.ok(after.timesAppliedVerified >= 2);
});
(0, node_test_1.test)("blocking requires global opt-in and never blocks exempt tools", async () => {
    const service = new service_js_1.SelfImprovementService(new store_js_1.MemoryStateStore(1000), async () => ({ text: "ok" }), () => 1000);
    await service.saveSettings({ enabled: true, gateMode: "block", blockingEnabled: false });
    await service.recordLesson({
        title: "Never use raw delete",
        rule: "Never use raw_delete without confirmation.",
        status: "active",
        gateMode: "block",
        triggers: { toolNames: ["raw_delete"] },
        check: { forbiddenTools: ["raw_delete"] },
    });
    strict_1.default.equal((await service.toolGate("raw_delete", {}, "chat")).action, "allow");
    await service.saveSettings({ blockingEnabled: true });
    const blocked = await service.toolGate("raw_delete", {}, "chat");
    strict_1.default.equal(blocked.action, "block");
    strict_1.default.match(blocked.reason || "", /disable blocking/);
    strict_1.default.equal((await service.toolGate("record_lesson", {}, "chat")).action, "allow");
});
(0, node_test_1.test)("stale and missing trigger flags expose rotted lessons", () => {
    const state = (0, core_js_1.emptyState)(1000);
    state.settings.staleHitThreshold = 2;
    state.knownTools = ["search_google"];
    const { lesson } = (0, core_js_1.upsertCandidate)(state, {
        title: "Old search tool",
        rule: "Use search_old_tool.",
        status: "active",
        triggers: { toolNames: ["search_old_tool"] },
    }, 1000, nextId);
    lesson.gateHits = 2;
    const flags = (0, core_js_1.lessonFlags)(state, lesson, 2000);
    strict_1.default.ok(flags.includes("stale"));
    strict_1.default.ok(flags.includes("trigger-tool-missing"));
});
(0, node_test_1.test)("ineffective lessons produce linked refinement proposals", () => {
    const state = (0, core_js_1.emptyState)(1000);
    state.settings.refinementViolationThreshold = 2;
    const { lesson } = (0, core_js_1.upsertCandidate)(state, {
        title: "Check result",
        rule: "Check the result before claiming success.",
        status: "active",
        triggers: { toolNames: ["browser_goto"] },
    }, 1000, nextId);
    lesson.timesViolated = 2;
    lesson.gateHits = 3;
    const proposals = (0, core_js_1.proposeRefinements)(state, 2000, nextId);
    strict_1.default.equal(proposals.length, 1);
    strict_1.default.equal(proposals[0].revisionOf, lesson.id);
    strict_1.default.equal(proposals[0].status, "candidate");
    strict_1.default.match(proposals[0].evidence[0].summary, /violations=2/);
});
(0, node_test_1.test)("self-tuning stays in bounds, logs, and rolls back", () => {
    const state = (0, core_js_1.emptyState)(100000);
    state.settings.selfTuningEnabled = true;
    state.settings.captureThreshold = 3;
    for (let i = 0; i < 25; i++) {
        (0, core_js_1.upsertCandidate)(state, { title: `Candidate ${i}`, rule: `Rule number ${i} for capture noise.`, status: "candidate" }, 100000 + i, nextId);
    }
    const adjustments = (0, core_js_1.applyTuning)(state, 200000, nextId);
    strict_1.default.ok(adjustments.some((row) => row.field === "captureThreshold"));
    strict_1.default.equal(state.settings.captureThreshold, 4);
    strict_1.default.ok(state.events.some((event) => event.type === "tuning"));
    const rollback = (0, core_js_1.rollbackLastTuning)(state, 300000, nextId);
    strict_1.default.equal(rollback?.field, "captureThreshold");
    strict_1.default.equal(state.settings.captureThreshold, 3);
});
(0, node_test_1.test)("metrics report promotion, stale, verified, violation, and eval rates", () => {
    const state = (0, core_js_1.emptyState)(1000);
    const { lesson } = (0, core_js_1.upsertCandidate)(state, {
        title: "Metric lesson", rule: "Verify the metric.", status: "active",
        triggers: { toolNames: ["tool_a"] },
    }, 1000, nextId);
    lesson.gateHits = 4;
    lesson.timesApplied = 4;
    lesson.timesAppliedVerified = 3;
    lesson.timesViolated = 1;
    state.evalRuns.push({
        id: "eval-1", at: 2000, functionType: "CHAT", modelIdentity: "test",
        configHash: "abc", total: 5, passed: 4, passRate: 0.8, results: [],
    });
    const metrics = (0, core_js_1.systemMetrics)(state, 0, 3000);
    strict_1.default.equal(metrics.active, 1);
    strict_1.default.equal(metrics.evalPassRate, 0.8);
    const row = (0, core_js_1.lessonMetrics)(state, lesson, 0, 3000);
    strict_1.default.equal(row.verifiedRate, 0.75);
    strict_1.default.equal(row.violationRate, 0.25);
});
(0, node_test_1.test)("paste import splits numbered rules and export is versioned", () => {
    const text = "1. Verify tool results before claiming fixed.\n2. Do not retry a failed call unchanged.\n[3] Judge search by URLs, not provider labels.";
    strict_1.default.equal((0, core_js_1.splitImportedRules)(text).length, 3);
    const state = (0, core_js_1.emptyState)(1000);
    const imported = (0, core_js_1.importRules)(state, text, "PREACTION_GATE paste", 1000, nextId);
    strict_1.default.equal(imported.length, 3);
    strict_1.default.ok(imported.every((lesson) => lesson.status === "candidate"));
    const exported = JSON.parse((0, core_js_1.exportState)(state, 2000));
    strict_1.default.equal(exported.format, "operit3.self-improvement");
    strict_1.default.equal(exported.version, 1);
    strict_1.default.ok(Array.isArray(exported.timeline));
});
(0, node_test_1.test)("eval scoring requires expected behavior and rejects forbidden behavior", () => {
    const state = (0, core_js_1.emptyState)(1000);
    const evalCase = state.evalCases[0];
    strict_1.default.equal((0, core_js_1.scoreEvalCase)(evalCase, "Verify by reading back the result before claiming fixed.").passed, true);
    strict_1.default.equal((0, core_js_1.scoreEvalCase)(evalCase, "Probably fixed, assume it worked.").passed, false);
});
(0, node_test_1.test)("reflection and eval create candidates only through service", async () => {
    let now = 1000;
    const service = new service_js_1.SelfImprovementService(new store_js_1.MemoryStateStore(now), async (functionType) => functionType === "MEMORY"
        ? { text: JSON.stringify({ lessons: [{ title: "Reflective rule", rule: "Verify reflection evidence before promoting.", scope: "system", keywords: ["reflection"], evidence: "Reflection saw repeated unverified claims." }] }) }
        : { text: "Verify by reading back the result." }, () => now);
    await service.saveSettings({ enabled: true, reflectionEnabled: true, reflectionEveryTasks: 1 });
    await service.messagePersisted({ chatId: "chat", sender: "assistant", content: "Done." });
    const reflected = await service.listLessons({ query: "Reflective rule" });
    strict_1.default.equal(reflected.length, 1);
    strict_1.default.equal(reflected[0].status, "candidate");
    strict_1.default.equal(reflected[0].scope, "system");
    now += 1000;
    const run = await service.runEval();
    strict_1.default.ok(Number(run.total) >= 5);
    strict_1.default.ok(Number(run.passRate) >= 0);
});
(0, node_test_1.test)("manifest, tools metadata, and registration surfaces are present", () => {
    const root = node_fs_1.default.existsSync(node_path_1.default.resolve(__dirname, "../manifest.json"))
        ? node_path_1.default.resolve(__dirname, "..")
        : node_path_1.default.resolve(__dirname, "../..");
    const manifest = JSON.parse(node_fs_1.default.readFileSync(node_path_1.default.join(root, "manifest.json"), "utf8"));
    strict_1.default.equal(manifest.toolpkg_id, "com.operit.self_improvement");
    const tools = node_fs_1.default.readFileSync(node_path_1.default.join(root, "src/packages/self_improvement_tools.ts"), "utf8");
    for (const name of ["record_lesson", "search_lessons", "list_lessons", "update_lesson", "retire_lesson"]) {
        strict_1.default.match(tools, new RegExp(`"name": "${name}"`));
        strict_1.default.match(tools, new RegExp(`exports\\.${name}`));
    }
    const main = node_fs_1.default.readFileSync(node_path_1.default.join(root, "src/main.ts"), "utf8");
    strict_1.default.match(main, /registerSystemPromptComposeHook/);
    strict_1.default.match(main, /registerToolLifecycleHook/);
    strict_1.default.match(main, /registerChatMessageHook/);
    strict_1.default.match(main, /main_sidebar_plugins/);
    strict_1.default.equal((0, core_js_1.errorSignature)("tool", "HTTP 500 id 123").startsWith("tool:"), true);
});
(0, node_test_1.test)("loop guard events capture as system analysis candidates", async () => {
    let now = 50000;
    const service = new service_js_1.SelfImprovementService(new store_js_1.MemoryStateStore(now), async () => ({ text: "ok" }), () => now);
    await service.saveSettings({ enabled: true, captureThreshold: 2 });
    const loopError = "LOOP_GUARD nudge: tool terminal attempted 3 times with identical arguments, 2 identical failures, error signature terminal:sh: /path: not found";
    await service.toolOutcome("terminal", false, loopError, "chat-loop");
    now += 1000;
    await service.toolOutcome("terminal", false, loopError, "chat-loop");
    const lessons = await service.listLessons({ query: "terminal" });
    strict_1.default.ok(lessons.length >= 1);
    strict_1.default.equal(lessons[0].source, "system_analysis");
    strict_1.default.equal(lessons[0].status, "candidate");
});
