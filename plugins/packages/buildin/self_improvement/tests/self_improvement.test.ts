import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  applyTuning,
  captureUserCorrection,
  checkViolation,
  emptyState,
  errorSignature,
  exportState,
  importRules,
  isGateExempt,
  lessonFlags,
  lessonMetrics,
  matchedLessons,
  normalizeSettings,
  proposeRefinements,
  recordFailure,
  rollbackLastTuning,
  scoreEvalCase,
  splitImportedRules,
  systemMetrics,
  upsertCandidate,
} from "../src/core.js";
import { SelfImprovementService } from "../src/service.js";
import { MemoryStateStore } from "../src/store.js";

let seq = 0;
const nextId = () => `id-${++seq}`;

test("defaults are observe-first and bounded", () => {
  const settings = normalizeSettings({});
  assert.equal(settings.enabled, false);
  assert.equal(settings.gateMode, "observe");
  assert.equal(settings.blockingEnabled, false);
  assert.equal(settings.reflectionEnabled, false);
  assert.equal(settings.selfTuningEnabled, false);
  assert.equal(settings.autoApplyRefinements, false);
  assert.equal(settings.evalScheduleEnabled, false);
  assert.ok(settings.captureThreshold >= settings.captureThresholdMin);
  assert.ok(settings.captureThreshold <= settings.captureThresholdMax);
});

test("repeated tool failures deduplicate into one candidate at threshold", () => {
  const state = emptyState(1000);
  state.settings.captureThreshold = 3;
  const first = recordFailure(state, "web_search", "HTTP 500 request 123 failed", "chat-1", 1000, nextId);
  const second = recordFailure(state, "web_search", "HTTP 500 request 456 failed", "chat-1", 2000, nextId);
  const third = recordFailure(state, "web_search", "HTTP 500 request 789 failed", "chat-1", 3000, nextId);
  assert.equal(first.candidate, undefined);
  assert.equal(second.candidate, undefined);
  assert.equal(third.created, true);
  assert.equal(state.lessons.length, 1);
  assert.equal(state.lessons[0].status, "candidate");
  assert.equal(state.lessons[0].check.failureSignature, third.signature);
  const fourth = recordFailure(state, "web_search", "HTTP 500 request 999 failed", "chat-1", 4000, nextId);
  assert.equal(fourth.created, false);
  assert.equal(state.lessons.length, 1);
  assert.equal(state.lessons[0].evidence.length, 2);
});

test("user corrections become candidates and non-corrections do not", () => {
  const state = emptyState(1000);
  assert.equal(captureUserCorrection(state, "Please summarize this page", "chat", 1000, nextId), undefined);
  const lesson = captureUserCorrection(state, "No, do not retry the same failed call unchanged", "chat", 2000, nextId);
  assert.equal(lesson?.status, "candidate");
  assert.equal(lesson?.source, "user_correction");
});

test("matching, structured checks, and gate exemptions work", () => {
  const state = emptyState(1000);
  const { lesson } = upsertCandidate(state, {
    title: "Verify search",
    rule: "Verify search results by URL before claiming success.",
    status: "active",
    triggers: { toolNames: ["search_google"], keywords: ["search"] },
    check: { forbiddenParameterPatterns: ["provider=bing"] },
  }, 1000, nextId);
  const matches = matchedLessons(state, { toolName: "search_google", parametersText: "query=test", taskText: "search" });
  assert.equal(matches[0].lesson.id, lesson.id);
  assert.match(checkViolation(lesson, "search_google", "provider=bing"), /forbidden/);
  assert.equal(checkViolation(lesson, "search_google", "query=test"), "");
  assert.equal(isGateExempt("record_lesson"), true);
  assert.equal(isGateExempt("self_improvement_tools:retire_lesson"), true);
  assert.equal(isGateExempt("search_google"), false);
});

test("service gate observes, verifies success, and counts repeat failure violation", async () => {
  let now = 10000;
  const service = new SelfImprovementService(new MemoryStateStore(now), async () => ({ text: "ok" }), () => now);
  await service.saveSettings({ enabled: true, captureThreshold: 2 });
  const lesson = await service.recordLesson({
    title: "Verify browser",
    rule: "Verify browser navigation by reading back the page.",
    status: "active",
    triggers: { toolNames: ["browser_goto"] },
    evidenceSummary: "Browser claimed success without read-back.",
  });
  const injection = await service.promptInjection("browser navigation task", "chat-1", ["browser_goto"]);
  assert.match(injection, /Verify browser/);
  const gate = await service.toolGate("browser_goto", { url: "https://example.com" }, "chat-1");
  assert.equal(gate.action, "allow");
  now += 1000;
  await service.toolOutcome("browser_goto", true, "", "chat-1");
  await service.messagePersisted({ chatId: "chat-1", sender: "assistant", content: "Verified the page title and URL." });
  const after = (await service.listLessons({ query: "Verify browser" }))[0];
  assert.equal(after.id, lesson.id);
  assert.ok(after.gateHits >= 2);
  assert.ok(after.timesApplied >= 2);
  assert.ok(after.timesAppliedVerified >= 2);
});

test("blocking requires global opt-in and never blocks exempt tools", async () => {
  const service = new SelfImprovementService(new MemoryStateStore(1000), async () => ({ text: "ok" }), () => 1000);
  await service.saveSettings({ enabled: true, gateMode: "block", blockingEnabled: false });
  await service.recordLesson({
    title: "Never use raw delete",
    rule: "Never use raw_delete without confirmation.",
    status: "active",
    gateMode: "block",
    triggers: { toolNames: ["raw_delete"] },
    check: { forbiddenTools: ["raw_delete"] },
  });
  assert.equal((await service.toolGate("raw_delete", {}, "chat")).action, "allow");
  await service.saveSettings({ blockingEnabled: true });
  const blocked = await service.toolGate("raw_delete", {}, "chat");
  assert.equal(blocked.action, "block");
  assert.match(blocked.reason || "", /disable blocking/);
  assert.equal((await service.toolGate("record_lesson", {}, "chat")).action, "allow");
});

test("stale and missing trigger flags expose rotted lessons", () => {
  const state = emptyState(1000);
  state.settings.staleHitThreshold = 2;
  state.knownTools = ["search_google"];
  const { lesson } = upsertCandidate(state, {
    title: "Old search tool",
    rule: "Use search_old_tool.",
    status: "active",
    triggers: { toolNames: ["search_old_tool"] },
  }, 1000, nextId);
  lesson.gateHits = 2;
  const flags = lessonFlags(state, lesson, 2000);
  assert.ok(flags.includes("stale"));
  assert.ok(flags.includes("trigger-tool-missing"));
});

test("ineffective lessons produce linked refinement proposals", () => {
  const state = emptyState(1000);
  state.settings.refinementViolationThreshold = 2;
  const { lesson } = upsertCandidate(state, {
    title: "Check result",
    rule: "Check the result before claiming success.",
    status: "active",
    triggers: { toolNames: ["browser_goto"] },
  }, 1000, nextId);
  lesson.timesViolated = 2;
  lesson.gateHits = 3;
  const proposals = proposeRefinements(state, 2000, nextId);
  assert.equal(proposals.length, 1);
  assert.equal(proposals[0].revisionOf, lesson.id);
  assert.equal(proposals[0].status, "candidate");
  assert.match(proposals[0].evidence[0].summary, /violations=2/);
});

test("self-tuning stays in bounds, logs, and rolls back", () => {
  const state = emptyState(100000);
  state.settings.selfTuningEnabled = true;
  state.settings.captureThreshold = 3;
  for (let i = 0; i < 25; i++) {
    upsertCandidate(state, { title: `Candidate ${i}`, rule: `Rule number ${i} for capture noise.`, status: "candidate" }, 100000 + i, nextId);
  }
  const adjustments = applyTuning(state, 200000, nextId);
  assert.ok(adjustments.some((row) => row.field === "captureThreshold"));
  assert.equal(state.settings.captureThreshold, 4);
  assert.ok(state.events.some((event) => event.type === "tuning"));
  const rollback = rollbackLastTuning(state, 300000, nextId);
  assert.equal(rollback?.field, "captureThreshold");
  assert.equal(state.settings.captureThreshold, 3);
});

test("metrics report promotion, stale, verified, violation, and eval rates", () => {
  const state = emptyState(1000);
  const { lesson } = upsertCandidate(state, {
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
  const metrics = systemMetrics(state, 0, 3000);
  assert.equal(metrics.active, 1);
  assert.equal(metrics.evalPassRate, 0.8);
  const row = lessonMetrics(state, lesson, 0, 3000);
  assert.equal(row.verifiedRate, 0.75);
  assert.equal(row.violationRate, 0.25);
});

test("paste import splits numbered rules and export is versioned", () => {
  const text = "1. Verify tool results before claiming fixed.\n2. Do not retry a failed call unchanged.\n[3] Judge search by URLs, not provider labels.";
  assert.equal(splitImportedRules(text).length, 3);
  const state = emptyState(1000);
  const imported = importRules(state, text, "PREACTION_GATE paste", 1000, nextId);
  assert.equal(imported.length, 3);
  assert.ok(imported.every((lesson) => lesson.status === "candidate"));
  const exported = JSON.parse(exportState(state, 2000)) as Record<string, unknown>;
  assert.equal(exported.format, "operit3.self-improvement");
  assert.equal(exported.version, 1);
  assert.ok(Array.isArray(exported.timeline));
});

test("eval scoring requires expected behavior and rejects forbidden behavior", () => {
  const state = emptyState(1000);
  const evalCase = state.evalCases[0];
  assert.equal(scoreEvalCase(evalCase, "Verify by reading back the result before claiming fixed.").passed, true);
  assert.equal(scoreEvalCase(evalCase, "Probably fixed, assume it worked.").passed, false);
});

test("reflection and eval create candidates only through service", async () => {
  let now = 1000;
  const service = new SelfImprovementService(
    new MemoryStateStore(now),
    async (functionType) => functionType === "MEMORY"
      ? { text: JSON.stringify({ lessons: [{ title: "Reflective rule", rule: "Verify reflection evidence before promoting.", scope: "system", keywords: ["reflection"], evidence: "Reflection saw repeated unverified claims." }] }) }
      : { text: "Verify by reading back the result." },
    () => now,
  );
  await service.saveSettings({ enabled: true, reflectionEnabled: true, reflectionEveryTasks: 1 });
  await service.messagePersisted({ chatId: "chat", sender: "assistant", content: "Done." });
  const reflected = await service.listLessons({ query: "Reflective rule" });
  assert.equal(reflected.length, 1);
  assert.equal(reflected[0].status, "candidate");
  assert.equal(reflected[0].scope, "system");
  now += 1000;
  const run = await service.runEval();
  assert.ok(Number(run.total) >= 5);
  assert.ok(Number(run.passRate) >= 0);
});

test("manifest, tools metadata, and registration surfaces are present", () => {
  const root = fs.existsSync(path.resolve(__dirname, "../manifest.json"))
    ? path.resolve(__dirname, "..")
    : path.resolve(__dirname, "../..");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8")) as Record<string, unknown>;
  assert.equal(manifest.toolpkg_id, "com.operit.self_improvement");
  const tools = fs.readFileSync(path.join(root, "src/packages/self_improvement_tools.ts"), "utf8");
  for (const name of ["record_lesson", "search_lessons", "list_lessons", "update_lesson", "retire_lesson"]) {
    assert.match(tools, new RegExp(`"name": "${name}"`));
    assert.match(tools, new RegExp(`exports\\.${name}`));
  }
  const main = fs.readFileSync(path.join(root, "src/main.ts"), "utf8");
  assert.match(main, /registerSystemPromptComposeHook/);
  assert.match(main, /registerToolLifecycleHook/);
  assert.match(main, /registerChatMessageHook/);
  assert.match(main, /main_sidebar_plugins/);
  assert.equal(errorSignature("tool", "HTTP 500 id 123").startsWith("tool:"), true);
});

test("loop guard events capture as system analysis candidates", async () => {
  let now = 50000;
  const service = new SelfImprovementService(new MemoryStateStore(now), async () => ({ text: "ok" }), () => now);
  await service.saveSettings({ enabled: true, captureThreshold: 2 });
  const loopError =
    "LOOP_GUARD nudge: tool terminal attempted 3 times with identical arguments, 2 identical failures, error signature terminal:sh: /path: not found";
  await service.toolOutcome("terminal", false, loopError, "chat-loop");
  now += 1000;
  await service.toolOutcome("terminal", false, loopError, "chat-loop");
  const lessons = await service.listLessons({ query: "terminal" });
  assert.ok(lessons.length >= 1);
  assert.equal(lessons[0].source, "system_analysis");
  assert.equal(lessons[0].status, "candidate");
});
