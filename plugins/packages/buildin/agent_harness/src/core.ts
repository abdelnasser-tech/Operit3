/**
 * Agent Harness core logic (com.operit.agent_harness).
 *
 * Ideas ported from the FMHY coding harness entries visited Dec 12, 2026:
 * jcode confidence stepping and hill-climbable goals, omp time-traveling
 * stream rules and hashline edits, Amp automations and Spaces, cmux and
 * Orca parallel workspaces, PR-Agent describe/review/ask, 9Router token
 * saving and fallback tiers, Langfuse tracing and ccusage token tracking.
 * Everything here is deterministic and testable. A ToolPkg cannot intercept
 * the model stream or spawn native subagents, so stream rules are a check
 * tool the agent calls on its own draft, and goals/usage are a local ledger.
 */

export type Confidence = "speculative" | "plausible" | "validated" | "verified";
export const CONFIDENCE_ORDER: Confidence[] = ["speculative", "plausible", "validated", "verified"];

export interface AgentHarnessConfig {
  /** Warn when confidence jumps more than one step at once (jcode rule). */
  enforceConfidenceStepping: boolean;
  /** Minimum hill-climbability score, 0-100, before a goal is accepted without a reframe warning. */
  minHillClimbScore: number;
  /** Max goals kept in the ledger, 1 or more, no upper limit. Oldest done goals are pruned first. */
  maxGoals: number;
  /** Max usage records kept, 1 or more, no upper limit. */
  maxUsageRecords: number;
  /** Default input price per million tokens for usage cost estimates, USD. 0 means unknown. */
  defaultInputPricePerMillion: number;
  /** Default output price per million tokens for usage cost estimates, USD. 0 means unknown. */
  defaultOutputPricePerMillion: number;
  /** Characters of tool output kept by compress_tool_output by default, 1 or more, no upper limit. */
  compressKeepChars: number;
  /** Hashline anchor length in hex chars, 1-64. */
  hashlineLength: number;
  /** Diff review: flag added lines longer than this, 1 or more, no upper limit. */
  reviewMaxLineChars: number;
}

export function defaultAgentHarnessConfig(): AgentHarnessConfig {
  return {
    enforceConfidenceStepping: true,
    minHillClimbScore: 50,
    maxGoals: 100,
    maxUsageRecords: 5000,
    defaultInputPricePerMillion: 0,
    defaultOutputPricePerMillion: 0,
    compressKeepChars: 4000,
    hashlineLength: 8,
    reviewMaxLineChars: 200,
  };
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : fallback;
  return Math.min(max, Math.max(min, n));
}
function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeAgentHarnessConfig(input: unknown): AgentHarnessConfig {
  const base = defaultAgentHarnessConfig();
  if (input === null || typeof input !== "object" || Array.isArray(input)) return base;
  const c = input as Record<string, unknown>;
  return {
    enforceConfidenceStepping: c.enforceConfidenceStepping !== false,
    minHillClimbScore: clampInt(c.minHillClimbScore, 0, 100, base.minHillClimbScore),
    maxGoals: clampInt(c.maxGoals, 1, Number.MAX_SAFE_INTEGER, base.maxGoals),
    maxUsageRecords: clampInt(c.maxUsageRecords, 1, Number.MAX_SAFE_INTEGER, base.maxUsageRecords),
    defaultInputPricePerMillion: clampNum(c.defaultInputPricePerMillion, 0, Number.MAX_SAFE_INTEGER, base.defaultInputPricePerMillion),
    defaultOutputPricePerMillion: clampNum(c.defaultOutputPricePerMillion, 0, Number.MAX_SAFE_INTEGER, base.defaultOutputPricePerMillion),
    compressKeepChars: clampInt(c.compressKeepChars, 1, Number.MAX_SAFE_INTEGER, base.compressKeepChars),
    hashlineLength: clampInt(c.hashlineLength, 1, 64, base.hashlineLength),
    reviewMaxLineChars: clampInt(c.reviewMaxLineChars, 1, Number.MAX_SAFE_INTEGER, base.reviewMaxLineChars),
  };
}

export interface FileDeps {
  configDir: string;
  files: {
    exists(path: string): Promise<{ exists: boolean }>;
    read(path: string): Promise<{ content: string } | string>;
    mkdir(path: string, recursive?: boolean): Promise<unknown>;
    write(path: string, content: string, overwrite?: boolean): Promise<unknown>;
  };
}

function pathIn(deps: FileDeps, name: string): string {
  return (deps.configDir.endsWith("/") ? deps.configDir : deps.configDir + "/") + name;
}

export async function loadJsonFile<T>(deps: FileDeps, name: string, fallback: T): Promise<T> {
  try {
    const found = await deps.files.exists(pathIn(deps, name));
    if (!found.exists) return fallback;
    const raw = await deps.files.read(pathIn(deps, name));
    const text = typeof raw === "string" ? raw : raw.content;
    if (text.trim() === "") return fallback;
    return JSON.parse(text) as T;
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(name + " is not valid JSON; nothing was overwritten.");
    return fallback;
  }
}

export async function saveJsonFile(deps: FileDeps, name: string, value: unknown): Promise<void> {
  await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
  await deps.files.write(pathIn(deps, name), JSON.stringify(value, null, 2));
}

export const CONFIG_FILE = "agent_harness.json";
export const LEDGER_FILE = "agent_harness_ledger.json";

export async function loadConfig(deps: FileDeps): Promise<AgentHarnessConfig> {
  return normalizeAgentHarnessConfig(await loadJsonFile(deps, CONFIG_FILE, null));
}
export async function saveConfig(deps: FileDeps, cfg: AgentHarnessConfig): Promise<void> {
  await saveJsonFile(deps, CONFIG_FILE, normalizeAgentHarnessConfig(cfg));
}

/* Goals with confidence stepping (jcode) */

export interface Goal {
  id: string;
  title: string;
  objective: string;
  metric: string;
  baseline: string;
  target: string;
  status: "open" | "done" | "cancelled";
  confidence: Confidence;
  hillClimbScore: number;
  history: { at: string; note: string; confidence: Confidence }[];
  createdAt: string;
  updatedAt: string;
}

export interface StreamRule {
  id: string;
  name: string;
  pattern: string;
  flags: string;
  reminder: string;
  enabled: boolean;
}

export interface UsageRecord {
  at: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  note: string;
}

export interface Ledger {
  goals: Goal[];
  rules: StreamRule[];
  usage: UsageRecord[];
}

export function emptyLedger(): Ledger {
  return { goals: [], rules: [], usage: [] };
}

export function normalizeLedger(input: unknown): Ledger {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return emptyLedger();
  const c = input as Record<string, unknown>;
  return {
    goals: Array.isArray(c.goals) ? (c.goals as Goal[]) : [],
    rules: Array.isArray(c.rules) ? (c.rules as StreamRule[]) : [],
    usage: Array.isArray(c.usage) ? (c.usage as UsageRecord[]) : [],
  };
}

export async function loadLedger(deps: FileDeps): Promise<Ledger> {
  return normalizeLedger(await loadJsonFile(deps, LEDGER_FILE, null));
}
export async function saveLedger(deps: FileDeps, ledger: Ledger): Promise<void> {
  await saveJsonFile(deps, LEDGER_FILE, ledger);
}

/**
 * Hill-climbability, 0-100 (jcode): a goal scores only when it names a
 * measurable objective. Metric, baseline, target, and a number in the
 * objective each add points. A low score means reframe before starting.
 */
export function hillClimbScore(goal: { objective: string; metric: string; baseline: string; target: string }): { score: number; missing: string[] } {
  const missing: string[] = [];
  let score = 0;
  if (goal.objective.trim().length >= 10) score += 20; else missing.push("a concrete objective (10+ chars)");
  if (/\d/.test(goal.objective)) score += 15; else missing.push("a number in the objective");
  if (goal.metric.trim() !== "") score += 25; else missing.push("the metric that will be measured");
  if (goal.baseline.trim() !== "") score += 20; else missing.push("the current baseline value");
  if (goal.target.trim() !== "") score += 20; else missing.push("the target value");
  return { score, missing };
}

export function confidenceStepWarning(from: Confidence, to: Confidence, enforce: boolean): string | null {
  if (!enforce) return null;
  const jump = CONFIDENCE_ORDER.indexOf(to) - CONFIDENCE_ORDER.indexOf(from);
  if (jump > 1) {
    return "Confidence jumped from " + from + " to " + to + ", skipping a step. jcode data: confidence should climb one step at a time as validation happens. Go back and check the work, or record the evidence that earns each step.";
  }
  return null;
}

export function makeId(prefix: string, now: Date): string {
  return prefix + "-" + now.getTime().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36);
}

/* Stream rules (omp time-traveling rules, as a check tool) */

export interface RuleHit {
  ruleId: string;
  name: string;
  reminder: string;
  match: string;
  index: number;
}

export function checkStreamRules(rules: StreamRule[], text: string): { hits: RuleHit[]; errors: string[] } {
  const hits: RuleHit[] = [];
  const errors: string[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    let re: RegExp;
    try {
      const flags = rule.flags.includes("g") ? rule.flags : rule.flags + "g";
      re = new RegExp(rule.pattern, flags);
    } catch (error) {
      errors.push("Rule " + rule.name + " has an invalid pattern: " + (error instanceof Error ? error.message : String(error)));
      continue;
    }
    let m: RegExpExecArray | null;
    let guard = 0;
    while ((m = re.exec(text)) !== null && guard < 20) {
      hits.push({ ruleId: rule.id, name: rule.name, reminder: rule.reminder, match: m[0].slice(0, 120), index: m.index });
      guard++;
      if (m[0] === "") re.lastIndex++;
    }
  }
  return { hits, errors };
}

/* Token usage ledger (ccusage / Langfuse style) */

export function usageCost(record: UsageRecord): number | null {
  if (record.inputPricePerMillion <= 0 && record.outputPricePerMillion <= 0) return null;
  const billableInput = Math.max(0, record.inputTokens - record.cachedInputTokens);
  return (billableInput * record.inputPricePerMillion + record.outputTokens * record.outputPricePerMillion) / 1e6;
}

export interface UsageSummary {
  records: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  totalTokens: number;
  costUsd: number | null;
  byModel: { model: string; records: number; totalTokens: number; costUsd: number | null }[];
  byDay: { day: string; records: number; totalTokens: number }[];
}

export function summarizeUsage(records: UsageRecord[]): UsageSummary {
  const byModel = new Map<string, { model: string; records: number; totalTokens: number; cost: number; priced: boolean }>();
  const byDay = new Map<string, { day: string; records: number; totalTokens: number }>();
  let input = 0, output = 0, cached = 0, cost = 0, priced = false;
  for (const r of records) {
    input += r.inputTokens; output += r.outputTokens; cached += r.cachedInputTokens;
    const c = usageCost(r);
    if (c !== null) { cost += c; priced = true; }
    const m = byModel.get(r.model) ?? { model: r.model, records: 0, totalTokens: 0, cost: 0, priced: false };
    m.records++; m.totalTokens += r.inputTokens + r.outputTokens;
    if (c !== null) { m.cost += c; m.priced = true; }
    byModel.set(r.model, m);
    const day = r.at.slice(0, 10);
    const d = byDay.get(day) ?? { day, records: 0, totalTokens: 0 };
    d.records++; d.totalTokens += r.inputTokens + r.outputTokens;
    byDay.set(day, d);
  }
  return {
    records: records.length,
    inputTokens: input,
    outputTokens: output,
    cachedInputTokens: cached,
    totalTokens: input + output,
    costUsd: priced ? cost : null,
    byModel: [...byModel.values()].sort((a, b) => b.totalTokens - a.totalTokens)
      .map((m) => ({ model: m.model, records: m.records, totalTokens: m.totalTokens, costUsd: m.priced ? m.cost : null })),
    byDay: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)),
  };
}

/* Tool output compression (9Router RTK style) */

export function compressToolOutput(text: string, keepChars: number): { text: string; originalChars: number; keptChars: number; savedPercent: number } {
  const originalChars = text.length;
  if (originalChars <= keepChars) return { text, originalChars, keptChars: originalChars, savedPercent: 0 };
  const head = Math.floor(keepChars * 0.6);
  const tail = keepChars - head;
  const omitted = originalChars - head - tail;
  const out = text.slice(0, head) + "\n... [" + omitted + " chars omitted by Agent Harness compression] ...\n" + text.slice(originalChars - tail);
  return { text: out, originalChars, keptChars: out.length, savedPercent: Math.round((1 - out.length / originalChars) * 100) };
}

/* Hashline anchors (omp edit by content hash) */

export function lineHash(line: string, length: number): string {
  // FNV-1a 32-bit with successive seeds, 8 hex chars per seed, any length.
  const hash = (seed: number): string => {
    let h = seed >>> 0;
    for (let i = 0; i < line.length; i++) {
      h ^= line.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  };
  const wanted = Math.max(1, Math.floor(length));
  let out = hash(0x811c9dc5) + hash(0x01000193);
  let seed = 0x01000193;
  while (out.length < wanted) { seed = (Math.imul(seed, 0x01000193) ^ 0x811c9dc5) >>> 0; out += hash(seed); }
  return out.slice(0, wanted);
}

export function hashlineAnchors(text: string, length: number): { line: number; hash: string; text: string }[] {
  return text.split("\n").map((line, i) => ({ line: i + 1, hash: lineHash(line, length), text: line }));
}

export function verifyHashline(text: string, line: number, expectedHash: string, length: number): { ok: boolean; actualHash: string | null; lineText: string | null } {
  const lines = text.split("\n");
  if (line < 1 || line > lines.length) return { ok: false, actualHash: null, lineText: null };
  const actual = lineHash(lines[line - 1], length);
  return { ok: actual === expectedHash.toLowerCase(), actualHash: actual, lineText: lines[line - 1] };
}

/* Diff review (PR-Agent describe / review / ask) */

export interface DiffFile {
  path: string;
  additions: number;
  deletions: number;
  isTest: boolean;
}

export interface DiffFinding {
  file: string;
  line: string;
  kind: string;
  detail: string;
}

const SECRET_PATTERNS: { kind: string; re: RegExp; detail: string }[] = [
  { kind: "possible_secret", re: /(api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"']{8,}["']/i, detail: "Looks like a hard-coded credential. Move it to a secret store and rotate it if it was committed." },
  { kind: "possible_secret", re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, detail: "Private key material in the diff." },
  { kind: "debug_left", re: /\b(console\.log|debugger;|printStackTrace)\b/, detail: "Debug output left in added code." },
  { kind: "todo_left", re: /\b(TODO|FIXME|XXX)\b/, detail: "TODO/FIXME added. File an issue or finish it before merge." },
  { kind: "unsafe_eval", re: /\b(eval|exec)\s*\(/, detail: "eval/exec on possibly untrusted input." },
];

export function analyzeDiff(diff: string, maxLineChars: number): { files: DiffFile[]; findings: DiffFinding[]; additions: number; deletions: number } {
  const files: DiffFile[] = [];
  const findings: DiffFinding[] = [];
  let current: DiffFile | null = null;
  let additions = 0, deletions = 0;
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("diff --git ")) {
      const m = raw.match(/ b\/(.+)$/);
      const path = m ? m[1] : raw.slice(11);
      current = { path, additions: 0, deletions: 0, isTest: /(^|\/)(tests?|__tests__|spec)(\/|$)|\.(test|spec)\./.test(path) };
      files.push(current);
      continue;
    }
    if (raw.startsWith("+++ ") || raw.startsWith("--- ")) continue;
    if (raw.startsWith("+")) {
      additions++;
      if (current) current.additions++;
      const line = raw.slice(1);
      for (const p of SECRET_PATTERNS) {
        if (p.re.test(line)) findings.push({ file: current ? current.path : "(unknown)", line: line.trim().slice(0, 160), kind: p.kind, detail: p.detail });
      }
      if (line.length > maxLineChars) {
        findings.push({ file: current ? current.path : "(unknown)", line: line.trim().slice(0, 160), kind: "long_line", detail: "Added line is " + line.length + " chars, over the " + maxLineChars + " limit." });
      }
    } else if (raw.startsWith("-")) {
      deletions++;
      if (current) current.deletions++;
    }
  }
  const codeChanged = files.some((f) => !f.isTest && (f.additions + f.deletions) > 0);
  const testsChanged = files.some((f) => f.isTest);
  if (codeChanged && !testsChanged && files.length > 0) {
    findings.push({ file: "(diff)", line: "", kind: "no_tests", detail: "Code changed but no test file changed. Add or update a test, or say why none is needed." });
  }
  return { files, findings, additions, deletions };
}

export function buildReviewPrompt(mode: "describe" | "review" | "ask", diff: string, question: string, maxChars: number): string {
  const clipped = diff.length > maxChars ? diff.slice(0, maxChars) + "\n... [diff truncated at " + maxChars + " chars]" : diff;
  if (mode === "describe") {
    return "Describe this change for a pull request: title, summary of what changed and why, files touched, and how to test it. Be specific, no marketing language.\n\n```diff\n" + clipped + "\n```";
  }
  if (mode === "ask") {
    return "Answer this question about the diff, citing file names and lines: " + question + "\n\n```diff\n" + clipped + "\n```";
  }
  return "Review this diff like a senior engineer. List findings by severity (bug, security, performance, style), each with file, line, why it matters, and a concrete fix. Say plainly if you find nothing serious. Do not invent issues.\n\n```diff\n" + clipped + "\n```";
}

/* Fallback tier planner (9Router smart 3-tier fallback) */

export interface FallbackTier {
  name: string;
  models: string[];
  note: string;
}

export function planFallbackTiers(input: { subscription: string[]; cheap: string[]; free: string[] }): { tiers: FallbackTier[]; order: string[]; warnings: string[] } {
  const tiers: FallbackTier[] = [
    { name: "subscription", models: input.subscription, note: "Use first, quota expires if unused." },
    { name: "cheap", models: input.cheap, note: "Paid API backup when subscription quota is exhausted." },
    { name: "free", models: input.free, note: "Last resort, rate limits and quality vary." },
  ];
  const warnings: string[] = [];
  if (input.subscription.length === 0) warnings.push("No subscription tier models named.");
  if (input.cheap.length === 0) warnings.push("No cheap tier: a quota wall drops straight to free models.");
  if (input.free.length === 0) warnings.push("No free tier: work stops when paid quota runs out.");
  const seen = new Set<string>();
  const order: string[] = [];
  for (const tier of tiers) {
    for (const model of tier.models) {
      if (seen.has(model)) warnings.push("Model " + model + " appears in more than one tier; kept at its first tier.");
      else { seen.add(model); order.push(model); }
    }
  }
  return { tiers, order, warnings };
}
