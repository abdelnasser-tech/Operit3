import { test } from "node:test";
import assert from "node:assert/strict";

const {
  applyEvidenceGate,
  buildJudgePrompt,
  defaultGoalJudgeSettings,
  estimateGoalCostUsd,
  extractToolEvidence,
  goalBudgetPause,
  heartbeatDue,
  parseCriteria,
  parseGoalFile,
  parseGoalJudgeSettings,
  parseJudgeVerdict,
  renderGoalFile,
  stripToolMarkup,
} = await import("../dist/shared/goal_mode_judge.js");

const settings = defaultGoalJudgeSettings();
const evidence = extractToolEvidence(
  "Done, trust me. <tool_result_terminal>exit code 0, 42 tests passed</tool_result_terminal>",
);

test("defaults: judge inherits CHAT, evidence required, heartbeat off, limits off", () => {
  assert.equal(settings.judgeFunctionType, "CHAT");
  assert.equal(settings.requireEvidence, true);
  assert.equal(settings.heartbeatEnabled, false);
  assert.equal(settings.heartbeatIntervalHours, 1);
  assert.equal(settings.maxRounds, 0);
  assert.equal(settings.tokenBudget, 0);
  assert.equal(settings.costBudgetUsd, 0);
  assert.equal(settings.minuteBudget, 0);
  assert.equal(settings.goalFileEnabled, true);
});

test("settings validation falls back per field and rejects unknown judge types", () => {
  const parsed = parseGoalJudgeSettings({
    judgeFunctionType: "NOT_A_TYPE",
    requireEvidence: false,
    maxRounds: 7.9,
    tokenBudget: -5,
    heartbeatIntervalHours: 0,
  });
  assert.equal(parsed.judgeFunctionType, "CHAT");
  assert.equal(parsed.requireEvidence, false);
  assert.equal(parsed.maxRounds, 7);
  assert.equal(parsed.tokenBudget, 0);
  assert.equal(parsed.heartbeatIntervalHours, 1);
  assert.equal(parseGoalJudgeSettings(null).judgeFunctionType, "CHAT");
  assert.equal(parseGoalJudgeSettings({ judgeFunctionType: "MEMORY" }).judgeFunctionType, "MEMORY");
});

test("criteria parse strips list markers", () => {
  assert.deepEqual(parseCriteria("- build green\n2. tests pass\n\n* APK signed"), [
    "build green",
    "tests pass",
    "APK signed",
  ]);
  assert.deepEqual(parseCriteria(""), []);
});

test("evidence extraction separates tool results from the assertion", () => {
  assert.equal(evidence.length, 1);
  assert.equal(evidence[0].source, "terminal");
  assert.match(evidence[0].text, /42 tests passed/);
  assert.equal(stripToolMarkup("Done. <tool_result>x</tool_result>"), "Done.");
});

test("completed on assertion alone is downgraded to insufficient", () => {
  const verdict = parseJudgeVerdict(JSON.stringify({
    decision: "completed", reason: "Worker says done", missing: "", evidence: [], criteria: [],
  }));
  const gated = applyEvidenceGate(verdict, [], evidence, true);
  assert.equal(gated.decision, "insufficient");
  assert.match(gated.downgradedFromCompleted, /not evidence/);
  const noTools = applyEvidenceGate(verdict, [], [], true);
  assert.equal(noTools.decision, "insufficient");
  assert.match(noTools.downgradedFromCompleted, /no tool results/);
});

test("completed with a real evidence quote stands, fabricated quote does not", () => {
  const real = parseJudgeVerdict(JSON.stringify({
    decision: "completed", reason: "Tests pass", missing: "",
    evidence: ["42 tests passed"], criteria: [],
  }));
  assert.equal(applyEvidenceGate(real, [], evidence, true).decision, "completed");
  const fake = parseJudgeVerdict(JSON.stringify({
    decision: "completed", reason: "Tests pass", missing: "",
    evidence: ["all 9000 tests passed"], criteria: [],
  }));
  assert.equal(applyEvidenceGate(fake, [], evidence, true).decision, "insufficient");
  assert.equal(applyEvidenceGate(fake, [], evidence, false).decision, "completed");
});

test("every criterion must be met with evidence", () => {
  const criteria = ["build green", "tests pass"];
  const partial = parseJudgeVerdict(JSON.stringify({
    decision: "completed", reason: "Mostly", missing: "", evidence: [],
    criteria: [
      { criterion: "build green", met: true, evidence: "exit code 0" },
      { criterion: "tests pass", met: false, evidence: "" },
    ],
  }));
  const gated = applyEvidenceGate(partial, criteria, evidence, true);
  assert.equal(gated.decision, "incomplete");
  assert.match(gated.missing, /tests pass/);
  const unjudged = parseJudgeVerdict(JSON.stringify({
    decision: "completed", reason: "Done", missing: "", evidence: ["exit code 0"],
    criteria: [{ criterion: "build green", met: true, evidence: "exit code 0" }],
  }));
  assert.equal(applyEvidenceGate(unjudged, criteria, evidence, true).decision, "incomplete");
  const full = parseJudgeVerdict(JSON.stringify({
    decision: "completed", reason: "Done", missing: "", evidence: [],
    criteria: [
      { criterion: "build green", met: true, evidence: "exit code 0" },
      { criterion: "tests pass", met: true, evidence: "42 tests passed" },
    ],
  }));
  assert.equal(applyEvidenceGate(full, criteria, evidence, true).decision, "completed");
});

test("judge prompt states the evidence rule and carries criteria", () => {
  const prompt = buildJudgePrompt("Ship it", ["tests pass"], "Done", evidence, settings);
  assert.match(prompt, /assertion, not evidence/);
  assert.match(prompt, /- tests pass/);
  assert.match(prompt, /42 tests passed/);
});

test("budgets pause with exact numbers, cost needs known prices", () => {
  const usage = { rounds: 3, inputTokens: 900, outputTokens: 200, activeMs: 30 * 60000 };
  assert.equal(goalBudgetPause(usage, settings), null);
  assert.match(goalBudgetPause(usage, { ...settings, maxRounds: 3 }), /3 of 3 judged rounds/);
  assert.match(goalBudgetPause(usage, { ...settings, tokenBudget: 1000 }), /1100 of 1000 tokens/);
  assert.match(goalBudgetPause(usage, { ...settings, minuteBudget: 30 }), /30\.0 of 30 active minutes/);
  assert.equal(estimateGoalCostUsd(usage, settings), null);
  assert.equal(goalBudgetPause(usage, { ...settings, costBudgetUsd: 0.01 }), null);
  const priced = { ...settings, inputPricePerMillionUsd: 1000, outputPricePerMillionUsd: 1000, costBudgetUsd: 1 };
  assert.ok(Math.abs(estimateGoalCostUsd(usage, priced) - 1.1) < 1e-9);
  assert.match(goalBudgetPause(usage, priced), /cost budget/);
});

test("heartbeat only when enabled, active, and idle past the interval", () => {
  const now = 10 * 3600000;
  const goal = { status: "active", updatedAt: now - 2 * 3600000, lastActivityAt: now - 2 * 3600000 };
  assert.equal(heartbeatDue(goal, settings, now), false);
  const on = { ...settings, heartbeatEnabled: true };
  assert.equal(heartbeatDue(goal, on, now), true);
  assert.equal(heartbeatDue({ ...goal, status: "paused" }, on, now), false);
  assert.equal(heartbeatDue({ ...goal, lastActivityAt: now - 1000 }, on, now), false);
  assert.equal(heartbeatDue({ ...goal, heartbeatLastAt: now - 1000 }, on, now), false);
});

test("goal file round trips objective and criteria for re-reading", () => {
  const rendered = renderGoalFile(
    { objective: "Ship the build", criteria: "tests pass\nAPK signed", status: "active" },
    { rounds: 2, inputTokens: 10, outputTokens: 5, activeMs: 0 },
    null,
  );
  assert.deepEqual(parseGoalFile(rendered), {
    objective: "Ship the build",
    criteria: "tests pass\nAPK signed",
  });
  const edited = rendered.replace("Ship the build", "Ship the build and verify install");
  assert.equal(parseGoalFile(edited).objective, "Ship the build and verify install");
  assert.equal(parseGoalFile("no sections here"), null);
  const none = renderGoalFile(
    { objective: "X", criteria: "", status: "active" },
    { rounds: 0, inputTokens: 0, outputTokens: 0, activeMs: 0 },
    null,
  );
  assert.equal(parseGoalFile(none).criteria, "");
});
