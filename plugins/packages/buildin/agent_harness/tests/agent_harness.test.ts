import { test } from "node:test";
import assert from "node:assert/strict";

import {
  analyzeDiff, buildReviewPrompt, checkStreamRules, compressToolOutput, confidenceStepWarning,
  defaultAgentHarnessConfig, hashlineAnchors, hillClimbScore, normalizeAgentHarnessConfig,
  planFallbackTiers, summarizeUsage, usageCost, verifyHashline,
} from "../src/core.js";

test("config defaults and no artificial caps", () => {
  const cfg = normalizeAgentHarnessConfig({ minHillClimbScore: 999, hashlineLength: 1, maxGoals: 0 });
  assert.equal(cfg.minHillClimbScore, 100);
  assert.equal(cfg.hashlineLength, 1);
  assert.equal(cfg.maxGoals, 1);
  assert.equal(defaultAgentHarnessConfig().enforceConfidenceStepping, true);
});

test("hill climbability needs metric baseline target", () => {
  const full = hillClimbScore({ objective: "Cut p95 latency to 200ms", metric: "p95 ms", baseline: "480", target: "200" });
  assert.equal(full.score, 100);
  assert.deepEqual(full.missing, []);
  const vague = hillClimbScore({ objective: "Make it better", metric: "", baseline: "", target: "" });
  assert.ok(vague.score < 50);
  assert.ok(vague.missing.length >= 3);
});

test("confidence stepping warns on jumps only", () => {
  assert.equal(confidenceStepWarning("speculative", "plausible", true), null);
  assert.ok(confidenceStepWarning("speculative", "verified", true)?.includes("skipping a step"));
  assert.equal(confidenceStepWarning("speculative", "verified", false), null);
  assert.equal(confidenceStepWarning("verified", "plausible", true), null);
});

test("stream rules match, skip disabled, report bad patterns", () => {
  const rules = [
    { id: "1", name: "no-leak", pattern: "Box::leak", flags: "", reminder: "Do not leak.", enabled: true },
    { id: "2", name: "off", pattern: "leak", flags: "", reminder: "x", enabled: false },
    { id: "3", name: "bad", pattern: "(", flags: "", reminder: "x", enabled: true },
  ];
  const { hits, errors } = checkStreamRules(rules, "let x = Box::leak(v); Box::leak(w);");
  assert.equal(hits.length, 2);
  assert.equal(hits[0].reminder, "Do not leak.");
  assert.equal(errors.length, 1);
});

test("usage cost and summary never invent prices", () => {
  const unpriced = { at: "2026-12-12T00:00:00Z", model: "a/b", inputTokens: 1000, outputTokens: 500, cachedInputTokens: 0, inputPricePerMillion: 0, outputPricePerMillion: 0, note: "" };
  assert.equal(usageCost(unpriced), null);
  const priced = { ...unpriced, inputPricePerMillion: 3, outputPricePerMillion: 15, cachedInputTokens: 400 };
  assert.ok(Math.abs((usageCost(priced) ?? 0) - (600 * 3 + 500 * 15) / 1e6) < 1e-12);
  const summary = summarizeUsage([unpriced, priced]);
  assert.equal(summary.records, 2);
  assert.equal(summary.totalTokens, 3000);
  assert.equal(summary.byModel[0].model, "a/b");
  assert.equal(summary.byDay[0].day, "2026-12-12");
});

test("compression keeps head and tail with marker", () => {
  const text = "a".repeat(5000) + "MIDDLE" + "z".repeat(5000);
  const out = compressToolOutput(text, 1000);
  assert.ok(out.text.startsWith("a"));
  assert.ok(out.text.endsWith("z"));
  assert.ok(out.text.includes("omitted"));
  assert.ok(out.savedPercent > 80);
  assert.equal(compressToolOutput("short", 1000).text, "short");
});

test("hashline anchors verify and detect shifts", () => {
  const text = "one\ntwo\nthree";
  const anchors = hashlineAnchors(text, 8);
  assert.equal(anchors.length, 3);
  assert.equal(verifyHashline(text, 2, anchors[1].hash, 8).ok, true);
  assert.equal(verifyHashline("one\nTWO\nthree", 2, anchors[1].hash, 8).ok, false);
  assert.equal(verifyHashline(text, 99, anchors[1].hash, 8).ok, false);
});

test("diff review finds secrets, debug, and missing tests", () => {
  const diff = [
    "diff --git a/src/app.ts b/src/app.ts",
    "--- a/src/app.ts",
    "+++ b/src/app.ts",
    "+const api_key = \"sk-live-123456789\";",
    "+console.log(\"hi\");",
    "-old();",
  ].join("\n");
  const result = analyzeDiff(diff, 200);
  assert.equal(result.files.length, 1);
  assert.equal(result.additions, 2);
  assert.equal(result.deletions, 1);
  const kinds = result.findings.map((f) => f.kind);
  assert.ok(kinds.includes("possible_secret"));
  assert.ok(kinds.includes("debug_left"));
  assert.ok(kinds.includes("no_tests"));
});

test("diff prompt modes", () => {
  assert.ok(buildReviewPrompt("describe", "x", "", 1000).includes("pull request"));
  assert.ok(buildReviewPrompt("ask", "x", "Why?", 1000).includes("Why?"));
  assert.ok(buildReviewPrompt("review", "y".repeat(5000), "", 1000).includes("truncated"));
});

test("fallback tiers order and warnings", () => {
  const plan = planFallbackTiers({ subscription: ["a"], cheap: ["b", "a"], free: [] });
  assert.deepEqual(plan.order, ["a", "b"]);
  assert.ok(plan.warnings.some((w) => w.includes("free tier")));
  assert.ok(plan.warnings.some((w) => w.includes("more than one tier")));
});
