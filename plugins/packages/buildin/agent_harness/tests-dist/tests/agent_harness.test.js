"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = require("node:test");
const strict_1 = __importDefault(require("node:assert/strict"));
const core_js_1 = require("../src/core.js");
(0, node_test_1.test)("config defaults and no artificial caps", () => {
    const cfg = (0, core_js_1.normalizeAgentHarnessConfig)({ minHillClimbScore: 999, hashlineLength: 1, maxGoals: 0 });
    strict_1.default.equal(cfg.minHillClimbScore, 100);
    strict_1.default.equal(cfg.hashlineLength, 1);
    strict_1.default.equal(cfg.maxGoals, 1);
    strict_1.default.equal((0, core_js_1.defaultAgentHarnessConfig)().enforceConfidenceStepping, true);
});
(0, node_test_1.test)("hill climbability needs metric baseline target", () => {
    const full = (0, core_js_1.hillClimbScore)({ objective: "Cut p95 latency to 200ms", metric: "p95 ms", baseline: "480", target: "200" });
    strict_1.default.equal(full.score, 100);
    strict_1.default.deepEqual(full.missing, []);
    const vague = (0, core_js_1.hillClimbScore)({ objective: "Make it better", metric: "", baseline: "", target: "" });
    strict_1.default.ok(vague.score < 50);
    strict_1.default.ok(vague.missing.length >= 3);
});
(0, node_test_1.test)("confidence stepping warns on jumps only", () => {
    strict_1.default.equal((0, core_js_1.confidenceStepWarning)("speculative", "plausible", true), null);
    strict_1.default.ok((0, core_js_1.confidenceStepWarning)("speculative", "verified", true)?.includes("skipping a step"));
    strict_1.default.equal((0, core_js_1.confidenceStepWarning)("speculative", "verified", false), null);
    strict_1.default.equal((0, core_js_1.confidenceStepWarning)("verified", "plausible", true), null);
});
(0, node_test_1.test)("stream rules match, skip disabled, report bad patterns", () => {
    const rules = [
        { id: "1", name: "no-leak", pattern: "Box::leak", flags: "", reminder: "Do not leak.", enabled: true },
        { id: "2", name: "off", pattern: "leak", flags: "", reminder: "x", enabled: false },
        { id: "3", name: "bad", pattern: "(", flags: "", reminder: "x", enabled: true },
    ];
    const { hits, errors } = (0, core_js_1.checkStreamRules)(rules, "let x = Box::leak(v); Box::leak(w);");
    strict_1.default.equal(hits.length, 2);
    strict_1.default.equal(hits[0].reminder, "Do not leak.");
    strict_1.default.equal(errors.length, 1);
});
(0, node_test_1.test)("usage cost and summary never invent prices", () => {
    const unpriced = { at: "2026-12-12T00:00:00Z", model: "a/b", inputTokens: 1000, outputTokens: 500, cachedInputTokens: 0, inputPricePerMillion: 0, outputPricePerMillion: 0, note: "" };
    strict_1.default.equal((0, core_js_1.usageCost)(unpriced), null);
    const priced = { ...unpriced, inputPricePerMillion: 3, outputPricePerMillion: 15, cachedInputTokens: 400 };
    strict_1.default.ok(Math.abs(((0, core_js_1.usageCost)(priced) ?? 0) - (600 * 3 + 500 * 15) / 1e6) < 1e-12);
    const summary = (0, core_js_1.summarizeUsage)([unpriced, priced]);
    strict_1.default.equal(summary.records, 2);
    strict_1.default.equal(summary.totalTokens, 3000);
    strict_1.default.equal(summary.byModel[0].model, "a/b");
    strict_1.default.equal(summary.byDay[0].day, "2026-12-12");
});
(0, node_test_1.test)("compression keeps head and tail with marker", () => {
    const text = "a".repeat(5000) + "MIDDLE" + "z".repeat(5000);
    const out = (0, core_js_1.compressToolOutput)(text, 1000);
    strict_1.default.ok(out.text.startsWith("a"));
    strict_1.default.ok(out.text.endsWith("z"));
    strict_1.default.ok(out.text.includes("omitted"));
    strict_1.default.ok(out.savedPercent > 80);
    strict_1.default.equal((0, core_js_1.compressToolOutput)("short", 1000).text, "short");
});
(0, node_test_1.test)("hashline anchors verify and detect shifts", () => {
    const text = "one\ntwo\nthree";
    const anchors = (0, core_js_1.hashlineAnchors)(text, 8);
    strict_1.default.equal(anchors.length, 3);
    strict_1.default.equal((0, core_js_1.verifyHashline)(text, 2, anchors[1].hash, 8).ok, true);
    strict_1.default.equal((0, core_js_1.verifyHashline)("one\nTWO\nthree", 2, anchors[1].hash, 8).ok, false);
    strict_1.default.equal((0, core_js_1.verifyHashline)(text, 99, anchors[1].hash, 8).ok, false);
});
(0, node_test_1.test)("diff review finds secrets, debug, and missing tests", () => {
    const diff = [
        "diff --git a/src/app.ts b/src/app.ts",
        "--- a/src/app.ts",
        "+++ b/src/app.ts",
        "+const api_key = \"sk-live-123456789\";",
        "+console.log(\"hi\");",
        "-old();",
    ].join("\n");
    const result = (0, core_js_1.analyzeDiff)(diff, 200);
    strict_1.default.equal(result.files.length, 1);
    strict_1.default.equal(result.additions, 2);
    strict_1.default.equal(result.deletions, 1);
    const kinds = result.findings.map((f) => f.kind);
    strict_1.default.ok(kinds.includes("possible_secret"));
    strict_1.default.ok(kinds.includes("debug_left"));
    strict_1.default.ok(kinds.includes("no_tests"));
});
(0, node_test_1.test)("diff prompt modes", () => {
    strict_1.default.ok((0, core_js_1.buildReviewPrompt)("describe", "x", "", 1000).includes("pull request"));
    strict_1.default.ok((0, core_js_1.buildReviewPrompt)("ask", "x", "Why?", 1000).includes("Why?"));
    strict_1.default.ok((0, core_js_1.buildReviewPrompt)("review", "y".repeat(5000), "", 1000).includes("truncated"));
});
(0, node_test_1.test)("fallback tiers order and warnings", () => {
    const plan = (0, core_js_1.planFallbackTiers)({ subscription: ["a"], cheap: ["b", "a"], free: [] });
    strict_1.default.deepEqual(plan.order, ["a", "b"]);
    strict_1.default.ok(plan.warnings.some((w) => w.includes("free tier")));
    strict_1.default.ok(plan.warnings.some((w) => w.includes("more than one tier")));
});
