"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEDGER_FILE = exports.CONFIG_FILE = exports.CONFIDENCE_ORDER = void 0;
exports.defaultAgentHarnessConfig = defaultAgentHarnessConfig;
exports.normalizeAgentHarnessConfig = normalizeAgentHarnessConfig;
exports.loadJsonFile = loadJsonFile;
exports.saveJsonFile = saveJsonFile;
exports.loadConfig = loadConfig;
exports.saveConfig = saveConfig;
exports.emptyLedger = emptyLedger;
exports.normalizeLedger = normalizeLedger;
exports.loadLedger = loadLedger;
exports.saveLedger = saveLedger;
exports.hillClimbScore = hillClimbScore;
exports.confidenceStepWarning = confidenceStepWarning;
exports.makeId = makeId;
exports.checkStreamRules = checkStreamRules;
exports.usageCost = usageCost;
exports.summarizeUsage = summarizeUsage;
exports.compressToolOutput = compressToolOutput;
exports.lineHash = lineHash;
exports.hashlineAnchors = hashlineAnchors;
exports.verifyHashline = verifyHashline;
exports.analyzeDiff = analyzeDiff;
exports.buildReviewPrompt = buildReviewPrompt;
exports.planFallbackTiers = planFallbackTiers;
exports.CONFIDENCE_ORDER = ["speculative", "plausible", "validated", "verified"];
function defaultAgentHarnessConfig() {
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
function clampInt(v, min, max, fallback) {
    const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : fallback;
    return Math.min(max, Math.max(min, n));
}
function clampNum(v, min, max, fallback) {
    const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
    return Math.min(max, Math.max(min, n));
}
function normalizeAgentHarnessConfig(input) {
    const base = defaultAgentHarnessConfig();
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return base;
    const c = input;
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
function pathIn(deps, name) {
    return (deps.configDir.endsWith("/") ? deps.configDir : deps.configDir + "/") + name;
}
async function loadJsonFile(deps, name, fallback) {
    try {
        const found = await deps.files.exists(pathIn(deps, name));
        if (!found.exists)
            return fallback;
        const raw = await deps.files.read(pathIn(deps, name));
        const text = typeof raw === "string" ? raw : raw.content;
        if (text.trim() === "")
            return fallback;
        return JSON.parse(text);
    }
    catch (error) {
        if (error instanceof SyntaxError)
            throw new Error(name + " is not valid JSON; nothing was overwritten.");
        return fallback;
    }
}
async function saveJsonFile(deps, name, value) {
    await deps.files.mkdir(deps.configDir, true).catch(() => undefined);
    await deps.files.write(pathIn(deps, name), JSON.stringify(value, null, 2));
}
exports.CONFIG_FILE = "agent_harness.json";
exports.LEDGER_FILE = "agent_harness_ledger.json";
async function loadConfig(deps) {
    return normalizeAgentHarnessConfig(await loadJsonFile(deps, exports.CONFIG_FILE, null));
}
async function saveConfig(deps, cfg) {
    await saveJsonFile(deps, exports.CONFIG_FILE, normalizeAgentHarnessConfig(cfg));
}
function emptyLedger() {
    return { goals: [], rules: [], usage: [] };
}
function normalizeLedger(input) {
    if (input === null || typeof input !== "object" || Array.isArray(input))
        return emptyLedger();
    const c = input;
    return {
        goals: Array.isArray(c.goals) ? c.goals : [],
        rules: Array.isArray(c.rules) ? c.rules : [],
        usage: Array.isArray(c.usage) ? c.usage : [],
    };
}
async function loadLedger(deps) {
    return normalizeLedger(await loadJsonFile(deps, exports.LEDGER_FILE, null));
}
async function saveLedger(deps, ledger) {
    await saveJsonFile(deps, exports.LEDGER_FILE, ledger);
}
/**
 * Hill-climbability, 0-100 (jcode): a goal scores only when it names a
 * measurable objective. Metric, baseline, target, and a number in the
 * objective each add points. A low score means reframe before starting.
 */
function hillClimbScore(goal) {
    const missing = [];
    let score = 0;
    if (goal.objective.trim().length >= 10)
        score += 20;
    else
        missing.push("a concrete objective (10+ chars)");
    if (/\d/.test(goal.objective))
        score += 15;
    else
        missing.push("a number in the objective");
    if (goal.metric.trim() !== "")
        score += 25;
    else
        missing.push("the metric that will be measured");
    if (goal.baseline.trim() !== "")
        score += 20;
    else
        missing.push("the current baseline value");
    if (goal.target.trim() !== "")
        score += 20;
    else
        missing.push("the target value");
    return { score, missing };
}
function confidenceStepWarning(from, to, enforce) {
    if (!enforce)
        return null;
    const jump = exports.CONFIDENCE_ORDER.indexOf(to) - exports.CONFIDENCE_ORDER.indexOf(from);
    if (jump > 1) {
        return "Confidence jumped from " + from + " to " + to + ", skipping a step. jcode data: confidence should climb one step at a time as validation happens. Go back and check the work, or record the evidence that earns each step.";
    }
    return null;
}
function makeId(prefix, now) {
    return prefix + "-" + now.getTime().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36);
}
function checkStreamRules(rules, text) {
    const hits = [];
    const errors = [];
    for (const rule of rules) {
        if (!rule.enabled)
            continue;
        let re;
        try {
            const flags = rule.flags.includes("g") ? rule.flags : rule.flags + "g";
            re = new RegExp(rule.pattern, flags);
        }
        catch (error) {
            errors.push("Rule " + rule.name + " has an invalid pattern: " + (error instanceof Error ? error.message : String(error)));
            continue;
        }
        let m;
        let guard = 0;
        while ((m = re.exec(text)) !== null && guard < 20) {
            hits.push({ ruleId: rule.id, name: rule.name, reminder: rule.reminder, match: m[0].slice(0, 120), index: m.index });
            guard++;
            if (m[0] === "")
                re.lastIndex++;
        }
    }
    return { hits, errors };
}
/* Token usage ledger (ccusage / Langfuse style) */
function usageCost(record) {
    if (record.inputPricePerMillion <= 0 && record.outputPricePerMillion <= 0)
        return null;
    const billableInput = Math.max(0, record.inputTokens - record.cachedInputTokens);
    return (billableInput * record.inputPricePerMillion + record.outputTokens * record.outputPricePerMillion) / 1e6;
}
function summarizeUsage(records) {
    const byModel = new Map();
    const byDay = new Map();
    let input = 0, output = 0, cached = 0, cost = 0, priced = false;
    for (const r of records) {
        input += r.inputTokens;
        output += r.outputTokens;
        cached += r.cachedInputTokens;
        const c = usageCost(r);
        if (c !== null) {
            cost += c;
            priced = true;
        }
        const m = byModel.get(r.model) ?? { model: r.model, records: 0, totalTokens: 0, cost: 0, priced: false };
        m.records++;
        m.totalTokens += r.inputTokens + r.outputTokens;
        if (c !== null) {
            m.cost += c;
            m.priced = true;
        }
        byModel.set(r.model, m);
        const day = r.at.slice(0, 10);
        const d = byDay.get(day) ?? { day, records: 0, totalTokens: 0 };
        d.records++;
        d.totalTokens += r.inputTokens + r.outputTokens;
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
function compressToolOutput(text, keepChars) {
    const originalChars = text.length;
    if (originalChars <= keepChars)
        return { text, originalChars, keptChars: originalChars, savedPercent: 0 };
    const head = Math.floor(keepChars * 0.6);
    const tail = keepChars - head;
    const omitted = originalChars - head - tail;
    const out = text.slice(0, head) + "\n... [" + omitted + " chars omitted by Agent Harness compression] ...\n" + text.slice(originalChars - tail);
    return { text: out, originalChars, keptChars: out.length, savedPercent: Math.round((1 - out.length / originalChars) * 100) };
}
/* Hashline anchors (omp edit by content hash) */
function lineHash(line, length) {
    // FNV-1a 32-bit with successive seeds, 8 hex chars per seed, any length.
    const hash = (seed) => {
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
    while (out.length < wanted) {
        seed = (Math.imul(seed, 0x01000193) ^ 0x811c9dc5) >>> 0;
        out += hash(seed);
    }
    return out.slice(0, wanted);
}
function hashlineAnchors(text, length) {
    return text.split("\n").map((line, i) => ({ line: i + 1, hash: lineHash(line, length), text: line }));
}
function verifyHashline(text, line, expectedHash, length) {
    const lines = text.split("\n");
    if (line < 1 || line > lines.length)
        return { ok: false, actualHash: null, lineText: null };
    const actual = lineHash(lines[line - 1], length);
    return { ok: actual === expectedHash.toLowerCase(), actualHash: actual, lineText: lines[line - 1] };
}
const SECRET_PATTERNS = [
    { kind: "possible_secret", re: /(api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"']{8,}["']/i, detail: "Looks like a hard-coded credential. Move it to a secret store and rotate it if it was committed." },
    { kind: "possible_secret", re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, detail: "Private key material in the diff." },
    { kind: "debug_left", re: /\b(console\.log|debugger;|printStackTrace)\b/, detail: "Debug output left in added code." },
    { kind: "todo_left", re: /\b(TODO|FIXME|XXX)\b/, detail: "TODO/FIXME added. File an issue or finish it before merge." },
    { kind: "unsafe_eval", re: /\b(eval|exec)\s*\(/, detail: "eval/exec on possibly untrusted input." },
];
function analyzeDiff(diff, maxLineChars) {
    const files = [];
    const findings = [];
    let current = null;
    let additions = 0, deletions = 0;
    for (const raw of diff.split("\n")) {
        if (raw.startsWith("diff --git ")) {
            const m = raw.match(/ b\/(.+)$/);
            const path = m ? m[1] : raw.slice(11);
            current = { path, additions: 0, deletions: 0, isTest: /(^|\/)(tests?|__tests__|spec)(\/|$)|\.(test|spec)\./.test(path) };
            files.push(current);
            continue;
        }
        if (raw.startsWith("+++ ") || raw.startsWith("--- "))
            continue;
        if (raw.startsWith("+")) {
            additions++;
            if (current)
                current.additions++;
            const line = raw.slice(1);
            for (const p of SECRET_PATTERNS) {
                if (p.re.test(line))
                    findings.push({ file: current ? current.path : "(unknown)", line: line.trim().slice(0, 160), kind: p.kind, detail: p.detail });
            }
            if (line.length > maxLineChars) {
                findings.push({ file: current ? current.path : "(unknown)", line: line.trim().slice(0, 160), kind: "long_line", detail: "Added line is " + line.length + " chars, over the " + maxLineChars + " limit." });
            }
        }
        else if (raw.startsWith("-")) {
            deletions++;
            if (current)
                current.deletions++;
        }
    }
    const codeChanged = files.some((f) => !f.isTest && (f.additions + f.deletions) > 0);
    const testsChanged = files.some((f) => f.isTest);
    if (codeChanged && !testsChanged && files.length > 0) {
        findings.push({ file: "(diff)", line: "", kind: "no_tests", detail: "Code changed but no test file changed. Add or update a test, or say why none is needed." });
    }
    return { files, findings, additions, deletions };
}
function buildReviewPrompt(mode, diff, question, maxChars) {
    const clipped = diff.length > maxChars ? diff.slice(0, maxChars) + "\n... [diff truncated at " + maxChars + " chars]" : diff;
    if (mode === "describe") {
        return "Describe this change for a pull request: title, summary of what changed and why, files touched, and how to test it. Be specific, no marketing language.\n\n```diff\n" + clipped + "\n```";
    }
    if (mode === "ask") {
        return "Answer this question about the diff, citing file names and lines: " + question + "\n\n```diff\n" + clipped + "\n```";
    }
    return "Review this diff like a senior engineer. List findings by severity (bug, security, performance, style), each with file, line, why it matters, and a concrete fix. Say plainly if you find nothing serious. Do not invent issues.\n\n```diff\n" + clipped + "\n```";
}
function planFallbackTiers(input) {
    const tiers = [
        { name: "subscription", models: input.subscription, note: "Use first, quota expires if unused." },
        { name: "cheap", models: input.cheap, note: "Paid API backup when subscription quota is exhausted." },
        { name: "free", models: input.free, note: "Last resort, rate limits and quality vary." },
    ];
    const warnings = [];
    if (input.subscription.length === 0)
        warnings.push("No subscription tier models named.");
    if (input.cheap.length === 0)
        warnings.push("No cheap tier: a quota wall drops straight to free models.");
    if (input.free.length === 0)
        warnings.push("No free tier: work stops when paid quota runs out.");
    const seen = new Set();
    const order = [];
    for (const tier of tiers) {
        for (const model of tier.models) {
            if (seen.has(model))
                warnings.push("Model " + model + " appears in more than one tier; kept at its first tier.");
            else {
                seen.add(model);
                order.push(model);
            }
        }
    }
    return { tiers, order, warnings };
}
