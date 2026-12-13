/* METADATA
{
    "api_version": "2.0.0",
    "name": "agent_harness_tools",
    "display_name": { "en": "Agent Harness Tools" },
    "description": {
        "en": "Coding harness discipline from jcode, omp, Amp, cmux, Orca, PR-Agent, 9Router, Langfuse and ccusage: goals with confidence stepping and hill-climbability scoring, stream rules checked against a draft, a token usage and cost ledger, tool output compression, hashline edit anchors, deterministic diff review plus describe/review/ask prompts, and a subscription/cheap/free fallback tier planner. A ToolPkg cannot intercept the model stream or spawn native subagents, so rules are checked by calling check_stream_rules on a draft, and goals and usage live in a local ledger in the package config dir."
    },
    "category": "AI",
    "tools": [
        { "name": "goal_create", "description": { "en": "Create a goal with jcode hill-climbability scoring. Name a metric, baseline and target or the goal scores low and you get a reframe warning. Confidence starts speculative unless given." }, "parameters": [
            { "name": "title", "description": { "en": "Short goal title." }, "type": "string", "required": true },
            { "name": "objective", "description": { "en": "Concrete objective, ideally with a number." }, "type": "string", "required": true },
            { "name": "metric", "description": { "en": "What will be measured." }, "type": "string", "required": false },
            { "name": "baseline", "description": { "en": "Current value of the metric." }, "type": "string", "required": false },
            { "name": "target", "description": { "en": "Target value of the metric." }, "type": "string", "required": false },
            { "name": "confidence", "description": { "en": "speculative, plausible, validated, or verified. Default speculative." }, "type": "string", "required": false }
        ] },
        { "name": "goal_update", "description": { "en": "Update a goal: status, confidence, or a progress note. Confidence should climb one step at a time (speculative, plausible, validated, verified); a bigger jump returns a warning when enforcement is on. Marking done below validated also warns." }, "parameters": [
            { "name": "id", "description": { "en": "Goal id from goal_create or goal_list." }, "type": "string", "required": true },
            { "name": "status", "description": { "en": "open, done, or cancelled." }, "type": "string", "required": false },
            { "name": "confidence", "description": { "en": "speculative, plausible, validated, or verified." }, "type": "string", "required": false },
            { "name": "note", "description": { "en": "Progress or evidence note, stored in the goal history." }, "type": "string", "required": false }
        ] },
        { "name": "goal_list", "description": { "en": "List goals, optionally filtered by status, with confidence and hill-climbability." }, "parameters": [
            { "name": "status", "description": { "en": "open, done, cancelled, or all. Default all." }, "type": "string", "required": false }
        ] },
        { "name": "stream_rule_add", "description": { "en": "Add an omp-style stream rule: a regex plus the reminder to inject when it matches. Rules are checked with check_stream_rules; a ToolPkg cannot intercept the live model stream." }, "parameters": [
            { "name": "name", "description": { "en": "Rule name." }, "type": "string", "required": true },
            { "name": "pattern", "description": { "en": "Regular expression to watch for." }, "type": "string", "required": true },
            { "name": "reminder", "description": { "en": "Reminder text returned on a match." }, "type": "string", "required": true },
            { "name": "flags", "description": { "en": "Regex flags, e.g. i. Default empty; g is added automatically." }, "type": "string", "required": false },
            { "name": "enabled", "description": { "en": "Default true." }, "type": "boolean", "required": false }
        ] },
        { "name": "stream_rule_list", "description": { "en": "List stream rules." }, "parameters": [] },
        { "name": "stream_rule_remove", "description": { "en": "Remove a stream rule by id or name." }, "parameters": [
            { "name": "id_or_name", "description": { "en": "Rule id or exact name." }, "type": "string", "required": true }
        ] },
        { "name": "check_stream_rules", "description": { "en": "Check draft text against every enabled stream rule. Returns each match with its reminder, so the agent can course-correct before sending or committing." }, "parameters": [
            { "name": "text", "description": { "en": "Draft text to check." }, "type": "string", "required": true }
        ] },
        { "name": "usage_log", "description": { "en": "Log one model call in the token usage ledger (ccusage/Langfuse style). Prices default to the configured per-million rates; 0 means cost unknown, never invented." }, "parameters": [
            { "name": "model", "description": { "en": "Model id, e.g. anthropic/claude-sonnet-5." }, "type": "string", "required": true },
            { "name": "input_tokens", "description": { "en": "Input tokens." }, "type": "number", "required": true },
            { "name": "output_tokens", "description": { "en": "Output tokens." }, "type": "number", "required": true },
            { "name": "cached_input_tokens", "description": { "en": "Cached subset of input tokens. Default 0." }, "type": "number", "required": false },
            { "name": "input_price_per_million", "description": { "en": "USD per million input tokens. Default is the configured rate." }, "type": "number", "required": false },
            { "name": "output_price_per_million", "description": { "en": "USD per million output tokens. Default is the configured rate." }, "type": "number", "required": false },
            { "name": "note", "description": { "en": "What the call was for." }, "type": "string", "required": false }
        ] },
        { "name": "usage_summary", "description": { "en": "Summarize the usage ledger: totals, cost when prices are known, per-model and per-day breakdowns. Optionally only the last N days." }, "parameters": [
            { "name": "days", "description": { "en": "Only records from the last N days. Default all." }, "type": "number", "required": false }
        ] },
        { "name": "compress_tool_output", "description": { "en": "Compress long tool output (9Router RTK style): keep the head and tail, replace the middle with an omission marker, and report tokens saved as a percent of characters." }, "parameters": [
            { "name": "text", "description": { "en": "Tool output to compress." }, "type": "string", "required": true },
            { "name": "keep_chars", "description": { "en": "Characters to keep, 1 or more, no upper limit. Default is the configured value (4000)." }, "type": "number", "required": false }
        ] },
        { "name": "hashline_anchors", "description": { "en": "omp hashline: a content hash anchor per line, so an edit can prove the line it targets has not shifted. Returns line number, hash, and text." }, "parameters": [
            { "name": "text", "description": { "en": "File text to anchor." }, "type": "string", "required": true },
            { "name": "max_lines", "description": { "en": "Max lines returned, 1-2000. Default 500." }, "type": "number", "required": false }
        ] },
        { "name": "hashline_verify", "description": { "en": "Verify a hashline anchor still matches the current text at that line before editing." }, "parameters": [
            { "name": "text", "description": { "en": "Current file text." }, "type": "string", "required": true },
            { "name": "line", "description": { "en": "1-based line number." }, "type": "number", "required": true },
            { "name": "hash", "description": { "en": "Expected anchor hash from hashline_anchors." }, "type": "string", "required": true }
        ] },
        { "name": "diff_review", "description": { "en": "Deterministic diff review (PR-Agent style): files, additions, deletions, and findings for possible secrets, debug output, TODOs, eval/exec, over-long lines, and code changes with no test change. No model call, nothing invented." }, "parameters": [
            { "name": "diff", "description": { "en": "Unified diff text, e.g. git diff output." }, "type": "string", "required": true }
        ] },
        { "name": "diff_prompt", "description": { "en": "Build a PR-Agent style prompt for a diff: describe, review, or ask a question. Returns the prompt to send to a model; this tool does not call one." }, "parameters": [
            { "name": "diff", "description": { "en": "Unified diff text." }, "type": "string", "required": true },
            { "name": "mode", "description": { "en": "describe, review, or ask. Default review." }, "type": "string", "required": false },
            { "name": "question", "description": { "en": "Question for ask mode." }, "type": "string", "required": false },
            { "name": "max_chars", "description": { "en": "Max diff characters in the prompt, 1000-200000. Default 60000." }, "type": "number", "required": false }
        ] },
        { "name": "fallback_plan", "description": { "en": "9Router style 3-tier fallback plan: subscription models first, then cheap API, then free. Returns the ordered model list and warnings for missing tiers or duplicates." }, "parameters": [
            { "name": "subscription", "description": { "en": "Subscription tier model ids." }, "type": "array", "required": false },
            { "name": "cheap", "description": { "en": "Cheap API tier model ids." }, "type": "array", "required": false },
            { "name": "free", "description": { "en": "Free tier model ids." }, "type": "array", "required": false }
        ] },
        { "name": "get_agent_harness_settings", "description": { "en": "Show Agent Harness settings. Every option is exposed, none is hidden." }, "parameters": [] },
        { "name": "update_agent_harness_settings", "description": { "en": "Change Agent Harness settings. Only the fields given are changed." }, "parameters": [
            { "name": "enforce_confidence_stepping", "description": { "en": "Warn on confidence jumps over one step." }, "type": "boolean", "required": false },
            { "name": "min_hill_climb_score", "description": { "en": "Minimum hill-climbability before a reframe warning, 0-100." }, "type": "number", "required": false },
            { "name": "max_goals", "description": { "en": "Max goals kept, 1 or more, no upper limit." }, "type": "number", "required": false },
            { "name": "max_usage_records", "description": { "en": "Max usage records kept, 1 or more, no upper limit." }, "type": "number", "required": false },
            { "name": "default_input_price_per_million", "description": { "en": "Default USD per million input tokens. 0 means unknown." }, "type": "number", "required": false },
            { "name": "default_output_price_per_million", "description": { "en": "Default USD per million output tokens. 0 means unknown." }, "type": "number", "required": false },
            { "name": "compress_keep_chars", "description": { "en": "Default characters kept by compress_tool_output, 1 or more, no upper limit." }, "type": "number", "required": false },
            { "name": "hashline_length", "description": { "en": "Hashline anchor length in hex chars, 1-64." }, "type": "number", "required": false },
            { "name": "review_max_line_chars", "description": { "en": "Diff review long-line limit, 1 or more, no upper limit." }, "type": "number", "required": false }
        ] }
    ]
}*/

import {
  analyzeDiff, buildReviewPrompt, checkStreamRules, compressToolOutput, confidenceStepWarning,
  CONFIDENCE_ORDER, hashlineAnchors, hillClimbScore, loadConfig, loadLedger, makeId,
  normalizeAgentHarnessConfig, planFallbackTiers, saveConfig, saveLedger, summarizeUsage,
  usageCost, verifyHashline,
  type Confidence, type FileDeps, type Goal,
} from "../core.js";

function deps(): FileDeps {
  return { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
}

function wrap<T>(handler: (params: T) => Promise<unknown>, params: T): Promise<void> {
  return handler(params).then(
    (result) => { complete(result); },
    (error) => { complete({ success: false, message: error instanceof Error ? error.message : String(error) }); },
  );
}

function requireText(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new Error(name + " is required");
  return value.trim();
}
function optText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
function optNum(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
function asConfidence(value: unknown, fallback: Confidence): Confidence {
  return CONFIDENCE_ORDER.includes(value as Confidence) ? (value as Confidence) : fallback;
}
function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "").map((v) => v.trim()) : [];
}

async function goalCreate(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const ledger = await loadLedger(deps());
  const now = new Date();
  const fields = {
    objective: requireText(params.objective, "objective"),
    metric: optText(params.metric),
    baseline: optText(params.baseline),
    target: optText(params.target),
  };
  const { score, missing } = hillClimbScore(fields);
  const goal: Goal = {
    id: makeId("goal", now),
    title: requireText(params.title, "title"),
    ...fields,
    status: "open",
    confidence: asConfidence(params.confidence, "speculative"),
    hillClimbScore: score,
    history: [{ at: now.toISOString(), note: "Created.", confidence: asConfidence(params.confidence, "speculative") }],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  ledger.goals.push(goal);
  while (ledger.goals.length > cfg.maxGoals) {
    const idx = ledger.goals.findIndex((g) => g.status !== "open");
    ledger.goals.splice(idx >= 0 ? idx : 0, 1);
  }
  await saveLedger(deps(), ledger);
  const warning = score < cfg.minHillClimbScore
    ? "Hill-climbability " + score + "/100 is below the configured minimum " + cfg.minHillClimbScore + ". Missing: " + missing.join(", ") + ". Reframe into a verifiable objective before starting."
    : null;
  return { success: true, results: "Goal " + goal.id + " created, hill-climbability " + score + "/100." + (warning ? " " + warning : ""), goal, warning, missing };
}

async function goalUpdate(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const ledger = await loadLedger(deps());
  const id = requireText(params.id, "id");
  const goal = ledger.goals.find((g) => g.id === id);
  if (!goal) throw new Error("No goal with id " + id + ". Use goal_list to see goal ids.");
  const warnings: string[] = [];
  if (params.confidence !== undefined) {
    const next = asConfidence(params.confidence, goal.confidence);
    const warning = confidenceStepWarning(goal.confidence, next, cfg.enforceConfidenceStepping);
    if (warning) warnings.push(warning);
    goal.confidence = next;
  }
  if (params.status === "open" || params.status === "done" || params.status === "cancelled") {
    goal.status = params.status;
    if (params.status === "done" && CONFIDENCE_ORDER.indexOf(goal.confidence) < CONFIDENCE_ORDER.indexOf("validated")) {
      warnings.push("Marked done at " + goal.confidence + " confidence. jcode data: items started speculative are cancelled 30x as often as verified ones, and a jump to done is not evidence. Record the validation that earns validated or verified.");
    }
  }
  const note = optText(params.note);
  goal.updatedAt = new Date().toISOString();
  goal.history.push({ at: goal.updatedAt, note: note || "Updated to " + goal.status + " / " + goal.confidence + ".", confidence: goal.confidence });
  await saveLedger(deps(), ledger);
  return { success: true, results: "Goal " + goal.id + " is now " + goal.status + " at " + goal.confidence + " confidence." + (warnings.length ? " " + warnings.join(" ") : ""), goal, warnings };
}

async function goalList(params: Record<string, unknown>): Promise<unknown> {
  const ledger = await loadLedger(deps());
  const status = optText(params.status) || "all";
  const goals = ledger.goals.filter((g) => status === "all" || g.status === status);
  const lines = goals.map((g) => g.id + " [" + g.status + "/" + g.confidence + ", hill-climb " + g.hillClimbScore + "] " + g.title + " - " + g.objective);
  return { success: true, results: lines.length ? lines.join("\n") : "No goals.", goals };
}

async function ruleAdd(params: Record<string, unknown>): Promise<unknown> {
  const ledger = await loadLedger(deps());
  const pattern = requireText(params.pattern, "pattern");
  const flags = optText(params.flags);
  try { new RegExp(pattern, flags); } catch (error) {
    throw new Error("Invalid regex pattern: " + (error instanceof Error ? error.message : String(error)));
  }
  const rule = {
    id: makeId("rule", new Date()),
    name: requireText(params.name, "name"),
    pattern,
    flags,
    reminder: requireText(params.reminder, "reminder"),
    enabled: params.enabled !== false,
  };
  ledger.rules.push(rule);
  await saveLedger(deps(), ledger);
  return { success: true, results: "Stream rule " + rule.name + " added (" + rule.id + ").", rule };
}

async function ruleList(): Promise<unknown> {
  const ledger = await loadLedger(deps());
  const lines = ledger.rules.map((r) => r.id + " [" + (r.enabled ? "on" : "off") + "] " + r.name + ": /" + r.pattern + "/" + r.flags + " -> " + r.reminder);
  return { success: true, results: lines.length ? lines.join("\n") : "No stream rules.", rules: ledger.rules };
}

async function ruleRemove(params: Record<string, unknown>): Promise<unknown> {
  const ledger = await loadLedger(deps());
  const key = requireText(params.id_or_name, "id_or_name");
  const before = ledger.rules.length;
  ledger.rules = ledger.rules.filter((r) => r.id !== key && r.name !== key);
  if (ledger.rules.length === before) throw new Error("No stream rule with id or name " + key + ".");
  await saveLedger(deps(), ledger);
  return { success: true, results: "Removed stream rule " + key + "." };
}

async function checkRules(params: Record<string, unknown>): Promise<unknown> {
  const ledger = await loadLedger(deps());
  const text = typeof params.text === "string" ? params.text : "";
  if (text === "") throw new Error("text is required");
  const { hits, errors } = checkStreamRules(ledger.rules, text);
  const lines = hits.map((h) => "Rule " + h.name + " matched \"" + h.match + "\" at " + h.index + ". Reminder: " + h.reminder);
  return {
    success: true,
    results: (lines.length ? lines.join("\n") : "No stream rule matched.") + (errors.length ? "\n" + errors.join("\n") : ""),
    hits, errors, clean: hits.length === 0,
  };
}

async function usageLog(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const ledger = await loadLedger(deps());
  const record = {
    at: new Date().toISOString(),
    model: requireText(params.model, "model"),
    inputTokens: Math.max(0, Math.floor(optNum(params.input_tokens, 0))),
    outputTokens: Math.max(0, Math.floor(optNum(params.output_tokens, 0))),
    cachedInputTokens: Math.max(0, Math.floor(optNum(params.cached_input_tokens, 0))),
    inputPricePerMillion: optNum(params.input_price_per_million, cfg.defaultInputPricePerMillion),
    outputPricePerMillion: optNum(params.output_price_per_million, cfg.defaultOutputPricePerMillion),
    note: optText(params.note),
  };
  ledger.usage.push(record);
  while (ledger.usage.length > cfg.maxUsageRecords) ledger.usage.shift();
  await saveLedger(deps(), ledger);
  const cost = usageCost(record);
  return {
    success: true,
    results: "Logged " + (record.inputTokens + record.outputTokens) + " tokens on " + record.model + (cost === null ? ". Cost unknown: no price configured." : ", cost $" + cost.toFixed(6) + "."),
    record, cost_usd: cost,
  };
}

async function usageSummaryTool(params: Record<string, unknown>): Promise<unknown> {
  const ledger = await loadLedger(deps());
  const days = optNum(params.days, 0);
  const cutoff = days > 0 ? Date.now() - days * 86400000 : 0;
  const records = ledger.usage.filter((r) => Date.parse(r.at) >= cutoff);
  const summary = summarizeUsage(records);
  const lines = [
    summary.records + " calls, " + summary.totalTokens + " tokens (" + summary.inputTokens + " in, " + summary.outputTokens + " out, " + summary.cachedInputTokens + " cached).",
    summary.costUsd === null ? "Cost unknown: no prices configured on the records." : "Cost $" + summary.costUsd.toFixed(4) + ".",
    ...summary.byModel.map((m) => m.model + ": " + m.records + " calls, " + m.totalTokens + " tokens" + (m.costUsd === null ? "" : ", $" + m.costUsd.toFixed(4))),
  ];
  return { success: true, results: lines.join("\n"), summary };
}

async function compressTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const text = typeof params.text === "string" ? params.text : "";
  if (text === "") throw new Error("text is required");
  const keep = Math.max(1, Math.floor(optNum(params.keep_chars, cfg.compressKeepChars)));
  const result = compressToolOutput(text, keep);
  return { success: true, results: result.text, ...result };
}

async function anchorsTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const text = typeof params.text === "string" ? params.text : "";
  const maxLines = Math.max(1, Math.floor(optNum(params.max_lines, 500)));
  const anchors = hashlineAnchors(text, cfg.hashlineLength).slice(0, maxLines);
  return { success: true, results: anchors.map((a) => a.line + ":" + a.hash + " " + a.text).join("\n"), anchors };
}

async function verifyTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const text = typeof params.text === "string" ? params.text : "";
  const line = Math.floor(optNum(params.line, 0));
  const hash = requireText(params.hash, "hash");
  const result = verifyHashline(text, line, hash, cfg.hashlineLength);
  return {
    success: true,
    results: result.ok
      ? "Anchor matches line " + line + ": " + result.lineText
      : "Anchor does not match line " + line + (result.actualHash ? ". Current hash is " + result.actualHash + " for: " + result.lineText : ". Line is out of range."),
    ...result,
  };
}

async function diffReviewTool(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const diff = typeof params.diff === "string" ? params.diff : "";
  if (diff.trim() === "") throw new Error("diff is required");
  const result = analyzeDiff(diff, cfg.reviewMaxLineChars);
  const lines = [
    result.files.length + " files, +" + result.additions + " -" + result.deletions + ".",
    ...result.files.map((f) => f.path + " +" + f.additions + " -" + f.deletions + (f.isTest ? " (test)" : "")),
    result.findings.length ? "Findings:" : "No deterministic findings.",
    ...result.findings.map((f) => "[" + f.kind + "] " + f.file + ": " + f.detail + (f.line ? " Line: " + f.line : "")),
  ];
  return { success: true, results: lines.join("\n"), ...result };
}

async function diffPromptTool(params: Record<string, unknown>): Promise<unknown> {
  const diff = typeof params.diff === "string" ? params.diff : "";
  if (diff.trim() === "") throw new Error("diff is required");
  const mode = params.mode === "describe" || params.mode === "ask" ? params.mode : "review";
  const maxChars = Math.max(1, Math.floor(optNum(params.max_chars, 60000)));
  const prompt = buildReviewPrompt(mode, diff, optText(params.question), maxChars);
  return { success: true, results: prompt, mode, prompt };
}

async function fallbackTool(params: Record<string, unknown>): Promise<unknown> {
  const plan = planFallbackTiers({
    subscription: stringArray(params.subscription),
    cheap: stringArray(params.cheap),
    free: stringArray(params.free),
  });
  const lines = [
    "Fallback order: " + (plan.order.join(" -> ") || "(none)"),
    ...plan.tiers.map((t) => t.name + ": " + (t.models.join(", ") || "(empty)") + ". " + t.note),
    ...plan.warnings,
  ];
  return { success: true, results: lines.join("\n"), ...plan };
}

async function getSettings(): Promise<unknown> {
  const cfg = await loadConfig(deps());
  return { success: true, results: JSON.stringify(cfg, null, 2), ...cfg };
}

async function updateSettings(params: Record<string, unknown>): Promise<unknown> {
  const cfg = await loadConfig(deps());
  const map: Record<string, string> = {
    enforce_confidence_stepping: "enforceConfidenceStepping",
    min_hill_climb_score: "minHillClimbScore",
    max_goals: "maxGoals",
    max_usage_records: "maxUsageRecords",
    default_input_price_per_million: "defaultInputPricePerMillion",
    default_output_price_per_million: "defaultOutputPricePerMillion",
    compress_keep_chars: "compressKeepChars",
    hashline_length: "hashlineLength",
    review_max_line_chars: "reviewMaxLineChars",
  };
  const overrides: Record<string, unknown> = {};
  for (const [from, to] of Object.entries(map)) {
    if (params[from] !== undefined) overrides[to] = params[from];
  }
  const next = normalizeAgentHarnessConfig({ ...cfg, ...overrides });
  await saveConfig(deps(), next);
  return { success: true, results: "Agent Harness settings saved.", ...next };
}

exports.goal_create = (params: Record<string, unknown>) => wrap(goalCreate, params);
exports.goal_update = (params: Record<string, unknown>) => wrap(goalUpdate, params);
exports.goal_list = (params: Record<string, unknown>) => wrap(goalList, params);
exports.stream_rule_add = (params: Record<string, unknown>) => wrap(ruleAdd, params);
exports.stream_rule_list = () => wrap(ruleList, undefined as never);
exports.stream_rule_remove = (params: Record<string, unknown>) => wrap(ruleRemove, params);
exports.check_stream_rules = (params: Record<string, unknown>) => wrap(checkRules, params);
exports.usage_log = (params: Record<string, unknown>) => wrap(usageLog, params);
exports.usage_summary = (params: Record<string, unknown>) => wrap(usageSummaryTool, params);
exports.compress_tool_output = (params: Record<string, unknown>) => wrap(compressTool, params);
exports.hashline_anchors = (params: Record<string, unknown>) => wrap(anchorsTool, params);
exports.hashline_verify = (params: Record<string, unknown>) => wrap(verifyTool, params);
exports.diff_review = (params: Record<string, unknown>) => wrap(diffReviewTool, params);
exports.diff_prompt = (params: Record<string, unknown>) => wrap(diffPromptTool, params);
exports.fallback_plan = (params: Record<string, unknown>) => wrap(fallbackTool, params);
exports.get_agent_harness_settings = () => wrap(getSettings, undefined as never);
exports.update_agent_harness_settings = (params: Record<string, unknown>) => wrap(updateSettings, params);
