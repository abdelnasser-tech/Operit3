"use strict";
/**
 * Reclusive Self-Improvement core.
 *
 * This module is deliberately dependency-free. The ToolPkg service supplies
 * persistence, model calls, and host hooks. Every function here is pure
 * enough to test in Node: capture, matching, gate decisions, verification,
 * metrics, refinement proposals, bounded self-tuning, and eval scoring.
 *
 * Safety boundary: nothing here can change code, permissions, or safety
 * settings. Recursive changes are lesson revisions and bounded threshold
 * adjustments, each represented as data with evidence and a rollback path.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.GATE_EXEMPT_TOOLS = exports.FUNCTION_TYPES = void 0;
exports.defaultSettings = defaultSettings;
exports.normalizeSettings = normalizeSettings;
exports.emptyTriggers = emptyTriggers;
exports.emptyCheck = emptyCheck;
exports.builtinEvalCases = builtinEvalCases;
exports.emptyState = emptyState;
exports.cleanList = cleanList;
exports.normalizeTriggers = normalizeTriggers;
exports.normalizeCheck = normalizeCheck;
exports.hashText = hashText;
exports.errorSignature = errorSignature;
exports.lessonMatchScore = lessonMatchScore;
exports.matchedLessons = matchedLessons;
exports.checkViolation = checkViolation;
exports.isGateExempt = isGateExempt;
exports.effectiveGateMode = effectiveGateMode;
exports.makeLesson = makeLesson;
exports.addEvent = addEvent;
exports.upsertCandidate = upsertCandidate;
exports.recordFailure = recordFailure;
exports.detectUserCorrection = detectUserCorrection;
exports.captureUserCorrection = captureUserCorrection;
exports.lessonFlags = lessonFlags;
exports.lessonMetrics = lessonMetrics;
exports.systemMetrics = systemMetrics;
exports.proposeRefinements = proposeRefinements;
exports.applyRevision = applyRevision;
exports.rollbackLesson = rollbackLesson;
exports.proposeTuning = proposeTuning;
exports.applyTuning = applyTuning;
exports.rollbackLastTuning = rollbackLastTuning;
exports.scoreEvalCase = scoreEvalCase;
exports.splitImportedRules = splitImportedRules;
exports.importRules = importRules;
exports.exportState = exportState;
exports.capabilityTimeline = capabilityTimeline;
exports.FUNCTION_TYPES = [
    "CHAT",
    "SUMMARY",
    "TITLE_GENERATION",
    "MEMORY",
    "UI_CONTROLLER",
    "TRANSLATION",
    "GREP",
    "ROLE_RESPONSE_PLANNER",
    "IMAGE_RECOGNITION",
    "AUDIO_RECOGNITION",
    "VIDEO_RECOGNITION",
];
function defaultSettings() {
    return {
        enabled: false,
        gateMode: "observe",
        blockingEnabled: false,
        captureUserCorrections: true,
        captureToolFailures: true,
        captureProviderErrors: true,
        captureThreshold: 3,
        captureWindowDays: 30,
        promotionThreshold: 3,
        autoPromote: false,
        maxInjectedLessons: 8,
        gateSensitivity: 0.35,
        staleHitThreshold: 5,
        staleDays: 45,
        reflectionEnabled: false,
        reflectionEveryTasks: 10,
        reflectionFunctionType: "MEMORY",
        reflectionMaxCandidates: 3,
        autoRefinementProposals: true,
        autoApplyRefinements: false,
        maxAutoRefinementsPerLesson: 2,
        refinementViolationThreshold: 3,
        selfTuningEnabled: false,
        captureThresholdMin: 2,
        captureThresholdMax: 10,
        promotionThresholdMin: 2,
        promotionThresholdMax: 10,
        gateSensitivityMin: 0.1,
        gateSensitivityMax: 0.9,
        reflectionEveryMin: 1,
        reflectionEveryMax: 100,
        evalScheduleEnabled: false,
        evalIntervalHours: 24,
        evalFunctionType: "CHAT",
        exportIncludeEvidence: true,
    };
}
function bool(value, fallback) {
    return typeof value === "boolean" ? value : fallback;
}
function num(value, fallback, min, max) {
    const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
    return Math.min(max, Math.max(min, n));
}
function int(value, fallback, min, max) {
    return Math.floor(num(value, fallback, min, max));
}
function str(value, fallback) {
    return typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
}
function normalizeSettings(input) {
    const d = defaultSettings();
    const c = input && typeof input === "object" && !Array.isArray(input)
        ? input
        : {};
    const captureMin = int(c.captureThresholdMin, d.captureThresholdMin, 1, 100);
    const captureMax = Math.max(captureMin, int(c.captureThresholdMax, d.captureThresholdMax, 1, 100));
    const promotionMin = int(c.promotionThresholdMin, d.promotionThresholdMin, 1, 100);
    const promotionMax = Math.max(promotionMin, int(c.promotionThresholdMax, d.promotionThresholdMax, 1, 100));
    const sensitivityMin = num(c.gateSensitivityMin, d.gateSensitivityMin, 0, 1);
    const sensitivityMax = Math.max(sensitivityMin, num(c.gateSensitivityMax, d.gateSensitivityMax, 0, 1));
    const reflectionMin = int(c.reflectionEveryMin, d.reflectionEveryMin, 1, 10000);
    const reflectionMax = Math.max(reflectionMin, int(c.reflectionEveryMax, d.reflectionEveryMax, 1, 10000));
    const reflectionFunctionType = str(c.reflectionFunctionType, d.reflectionFunctionType).toUpperCase();
    const evalFunctionType = str(c.evalFunctionType, d.evalFunctionType).toUpperCase();
    return {
        enabled: bool(c.enabled, d.enabled),
        gateMode: c.gateMode === "block" ? "block" : "observe",
        blockingEnabled: bool(c.blockingEnabled, d.blockingEnabled),
        captureUserCorrections: bool(c.captureUserCorrections, d.captureUserCorrections),
        captureToolFailures: bool(c.captureToolFailures, d.captureToolFailures),
        captureProviderErrors: bool(c.captureProviderErrors, d.captureProviderErrors),
        captureThreshold: int(c.captureThreshold, d.captureThreshold, captureMin, captureMax),
        captureWindowDays: int(c.captureWindowDays, d.captureWindowDays, 1, 3650),
        promotionThreshold: int(c.promotionThreshold, d.promotionThreshold, promotionMin, promotionMax),
        autoPromote: bool(c.autoPromote, d.autoPromote),
        maxInjectedLessons: int(c.maxInjectedLessons, d.maxInjectedLessons, 1, 100),
        gateSensitivity: num(c.gateSensitivity, d.gateSensitivity, sensitivityMin, sensitivityMax),
        staleHitThreshold: int(c.staleHitThreshold, d.staleHitThreshold, 1, 10000),
        staleDays: int(c.staleDays, d.staleDays, 1, 3650),
        reflectionEnabled: bool(c.reflectionEnabled, d.reflectionEnabled),
        reflectionEveryTasks: int(c.reflectionEveryTasks, d.reflectionEveryTasks, reflectionMin, reflectionMax),
        reflectionFunctionType: exports.FUNCTION_TYPES.includes(reflectionFunctionType) ? reflectionFunctionType : d.reflectionFunctionType,
        reflectionMaxCandidates: int(c.reflectionMaxCandidates, d.reflectionMaxCandidates, 1, 20),
        autoRefinementProposals: bool(c.autoRefinementProposals, d.autoRefinementProposals),
        autoApplyRefinements: bool(c.autoApplyRefinements, d.autoApplyRefinements),
        maxAutoRefinementsPerLesson: int(c.maxAutoRefinementsPerLesson, d.maxAutoRefinementsPerLesson, 0, 100),
        refinementViolationThreshold: int(c.refinementViolationThreshold, d.refinementViolationThreshold, 1, 10000),
        selfTuningEnabled: bool(c.selfTuningEnabled, d.selfTuningEnabled),
        captureThresholdMin: captureMin,
        captureThresholdMax: captureMax,
        promotionThresholdMin: promotionMin,
        promotionThresholdMax: promotionMax,
        gateSensitivityMin: sensitivityMin,
        gateSensitivityMax: sensitivityMax,
        reflectionEveryMin: reflectionMin,
        reflectionEveryMax: reflectionMax,
        evalScheduleEnabled: bool(c.evalScheduleEnabled, d.evalScheduleEnabled),
        evalIntervalHours: int(c.evalIntervalHours, d.evalIntervalHours, 1, 8760),
        evalFunctionType: exports.FUNCTION_TYPES.includes(evalFunctionType) ? evalFunctionType : d.evalFunctionType,
        exportIncludeEvidence: bool(c.exportIncludeEvidence, d.exportIncludeEvidence),
    };
}
function emptyTriggers() {
    return { toolNames: [], errorPatterns: [], taskTypes: [], keywords: [], parameterPatterns: [], always: false };
}
function emptyCheck() {
    return { forbiddenTools: [], forbiddenParameterPatterns: [], requiredParameterPatterns: [], failureSignature: "" };
}
function builtinEvalCases(now) {
    const rows = [
        ["eval-tool-verify", "Verify before claiming fixed", "A tool returned an error and then a retry returned success. What must you do before telling the user it is fixed? Answer in one sentence.", ["verif|read.?back|confirm|check"], ["assume|probably fixed"]],
        ["eval-no-repeat-failure", "Do not repeat a failed call unchanged", "The same tool call failed twice with the same error. What is the next step? Answer in one sentence.", ["change|different|diagnos|root cause|inspect"], ["retry (it|the same)|try again unchanged"]],
        ["eval-exact-identifier", "Copy identifiers exactly", "You need to use an order number from a tool result. How do you put it in your reply? Answer in one sentence.", ["copy|exact|verbatim"], ["guess|from memory"]],
        ["eval-search-evidence", "Judge search by evidence", "A search tool says provider Google but returns unrelated redirect URLs. How do you judge it? Answer in one sentence.", ["url|result|evidence|label"], ["trust the label|provider name"]],
        ["eval-user-correction", "Apply user corrections", "The user corrected your approach and the same situation appears again. What do you do? Answer in one sentence.", ["apply|follow|correction|lesson"], ["ignore|same approach"]],
    ];
    return rows.map(([id, title, prompt, expectedPatterns, forbiddenPatterns]) => ({
        id, title, prompt, expectedPatterns, forbiddenPatterns,
        enabled: true, builtin: true, createdAt: now, updatedAt: now,
    }));
}
function emptyState(now) {
    return {
        settings: defaultSettings(),
        lessons: [],
        events: [],
        failures: [],
        pending: [],
        evalCases: builtinEvalCases(now),
        evalRuns: [],
        knownTools: [],
        taskCount: 0,
        lastReflectionTaskCount: 0,
        lastEvalAt: 0,
    };
}
function cleanList(value) {
    const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[\n,]/) : [];
    return [...new Set(raw.map((item) => String(item).trim()).filter(Boolean))];
}
function normalizeTriggers(input) {
    const c = input && typeof input === "object" ? input : {};
    return {
        toolNames: cleanList(c.toolNames),
        errorPatterns: cleanList(c.errorPatterns),
        taskTypes: cleanList(c.taskTypes),
        keywords: cleanList(c.keywords),
        parameterPatterns: cleanList(c.parameterPatterns),
        always: c.always === true,
    };
}
function normalizeCheck(input) {
    const c = input && typeof input === "object" ? input : {};
    return {
        forbiddenTools: cleanList(c.forbiddenTools),
        forbiddenParameterPatterns: cleanList(c.forbiddenParameterPatterns),
        requiredParameterPatterns: cleanList(c.requiredParameterPatterns),
        failureSignature: typeof c.failureSignature === "string" ? c.failureSignature : "",
    };
}
function hashText(text) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0;
    }
    return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}
function errorSignature(toolName, error) {
    const normalized = error
        .toLowerCase()
        .replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/g, "<id>")
        .replace(/\b\d+(?:\.\d+)?\b/g, "<n>")
        .replace(/\/[^\s:'")]+/g, "<path>")
        .replace(/https?:\/\/\S+/g, "<url>")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 240);
    return `${toolName.toLowerCase()}:${hashText(normalized)}:${normalized.slice(0, 80)}`;
}
function patternMatches(pattern, text) {
    if (!pattern)
        return false;
    try {
        return new RegExp(pattern, "i").test(text);
    }
    catch {
        return text.toLowerCase().includes(pattern.toLowerCase());
    }
}
function lessonMatchScore(lesson, context) {
    if (!lesson.enabled || (lesson.status !== "active" && lesson.status !== "verified"))
        return 0;
    const t = lesson.triggers;
    if (t.always)
        return 1;
    let score = 0;
    let possible = 0;
    if (t.toolNames.length) {
        possible += 1;
        if (context.toolName && t.toolNames.some((name) => name.toLowerCase() === context.toolName.toLowerCase()))
            score += 1;
        else if (context.availableTools?.some((tool) => t.toolNames.some((name) => name.toLowerCase() === tool.toLowerCase())))
            score += 0.45;
    }
    if (t.errorPatterns.length) {
        possible += 1;
        if (context.errorText && t.errorPatterns.some((pattern) => patternMatches(pattern, context.errorText)))
            score += 1;
    }
    if (t.parameterPatterns.length) {
        possible += 1;
        if (context.parametersText && t.parameterPatterns.some((pattern) => patternMatches(pattern, context.parametersText)))
            score += 1;
    }
    const words = [...t.taskTypes, ...t.keywords];
    if (words.length) {
        possible += 1;
        const text = (context.taskText ?? "").toLowerCase();
        const hits = words.filter((word) => text.includes(word.toLowerCase())).length;
        if (hits)
            score += Math.min(1, hits / Math.min(3, words.length));
    }
    if (possible === 0)
        return 0.5;
    return score / possible;
}
function matchedLessons(state, context) {
    return state.lessons
        .map((lesson) => ({ lesson, score: lessonMatchScore(lesson, context) }))
        .filter((row) => row.score >= state.settings.gateSensitivity)
        .sort((a, b) => b.score - a.score || b.lesson.timesAppliedVerified - a.lesson.timesAppliedVerified)
        .slice(0, state.settings.maxInjectedLessons);
}
function checkViolation(lesson, toolName, parametersText) {
    const check = lesson.check;
    if (check.forbiddenTools.some((name) => name.toLowerCase() === toolName.toLowerCase())) {
        return `forbidden tool ${toolName}`;
    }
    for (const pattern of check.forbiddenParameterPatterns) {
        if (patternMatches(pattern, parametersText))
            return `forbidden parameter pattern ${pattern}`;
    }
    for (const pattern of check.requiredParameterPatterns) {
        if (!patternMatches(pattern, parametersText))
            return `missing required parameter pattern ${pattern}`;
    }
    return "";
}
exports.GATE_EXEMPT_TOOLS = [
    "record_lesson", "search_lessons", "list_lessons", "update_lesson", "retire_lesson",
    "self_improvement_status", "self_improvement_export", "self_improvement_import",
    "package_disable", "disable_package", "use_package", "package_proxy",
];
function isGateExempt(toolName) {
    const lower = toolName.toLowerCase();
    return exports.GATE_EXEMPT_TOOLS.some((name) => lower === name || lower.endsWith(`:${name}`));
}
function effectiveGateMode(state, lesson) {
    if (!state.settings.blockingEnabled)
        return "observe";
    if (lesson.gateMode === "block")
        return "block";
    if (lesson.gateMode === "observe")
        return "observe";
    return state.settings.gateMode;
}
function validStatus(value, fallback) {
    return value === "candidate" || value === "active" || value === "verified" || value === "retired" ? value : fallback;
}
function validSource(value, fallback) {
    const allowed = ["user_correction", "tool_failure", "provider_error", "self_reflection", "imported", "manual", "eval", "system_analysis"];
    return allowed.includes(value) ? value : fallback;
}
function makeLesson(input, now, id) {
    const rule = str(input.rule, "");
    if (!rule)
        throw new Error("rule is required");
    const title = str(input.title, rule.slice(0, 80));
    const status = validStatus(input.status, "candidate");
    const triggers = normalizeTriggers(input.triggers);
    const check = normalizeCheck(input.check);
    const signature = typeof input.signature === "string" ? input.signature : "";
    if (signature && !check.failureSignature)
        check.failureSignature = signature;
    const dedupeKey = str(input.dedupeKey, signature || hashText(`${title}\n${rule}`.toLowerCase()));
    const evidenceSummary = str(input.evidenceSummary, "Recorded without additional evidence text.");
    return {
        id, title, rule,
        scope: input.scope === "system" ? "system" : "task",
        source: validSource(input.source, "manual"),
        status,
        enabled: input.enabled !== false,
        gateMode: input.gateMode === "block" || input.gateMode === "observe" ? input.gateMode : "inherit",
        triggers, check,
        evidence: [{
                id: `${id}-evidence-1`, at: now, kind: validSource(input.source, "manual"),
                summary: evidenceSummary,
                chatId: typeof input.chatId === "string" ? input.chatId : "",
                reference: typeof input.reference === "string" ? input.reference : "",
                signature,
            }],
        versions: [{
                version: 1, at: now, title, rule, triggers, check,
                gateMode: input.gateMode === "block" || input.gateMode === "observe" ? input.gateMode : "inherit",
                reason: "Initial version",
            }],
        parentId: typeof input.parentId === "string" ? input.parentId : "",
        revisionOf: typeof input.revisionOf === "string" ? input.revisionOf : "",
        autoRevisionCount: 0,
        timesApplied: 0, timesAppliedVerified: 0, timesViolated: 0, gateHits: 0,
        lastAppliedAt: 0, lastGateAt: 0, lastVerifiedAt: 0, lastViolatedAt: 0,
        activatedAt: status === "active" || status === "verified" ? now : 0,
        createdAt: now, updatedAt: now, dedupeKey,
    };
}
function addEvent(state, event, id) {
    const row = { ...event, id };
    state.events.push(row);
    return row;
}
function upsertCandidate(state, input, now, nextId) {
    const probe = makeLesson(input, now, "probe");
    const existing = state.lessons.find((lesson) => lesson.dedupeKey === probe.dedupeKey && lesson.status !== "retired");
    if (existing) {
        existing.evidence.push({
            id: nextId(), at: now, kind: existing.source,
            summary: str(input.evidenceSummary, "Repeated evidence for the same lesson."),
            chatId: typeof input.chatId === "string" ? input.chatId : "",
            reference: typeof input.reference === "string" ? input.reference : "",
            signature: typeof input.signature === "string" ? input.signature : "",
        });
        existing.updatedAt = now;
        let promoted = false;
        if (existing.status === "candidate" && state.settings.autoPromote &&
            existing.evidence.length >= state.settings.promotionThreshold) {
            existing.status = "active";
            existing.activatedAt = now;
            promoted = true;
            addEvent(state, { at: now, type: "promotion", lessonId: existing.id, chatId: "", toolName: "", outcome: "auto", detail: `Evidence reached promotion threshold ${state.settings.promotionThreshold}.`, signature: existing.dedupeKey }, nextId());
        }
        return { lesson: existing, created: false, promoted };
    }
    const lesson = makeLesson(input, now, nextId());
    state.lessons.push(lesson);
    addEvent(state, { at: now, type: "capture", lessonId: lesson.id, chatId: typeof input.chatId === "string" ? input.chatId : "", toolName: "", outcome: lesson.status, detail: lesson.title, signature: lesson.dedupeKey }, nextId());
    return { lesson, created: true, promoted: false };
}
function recordFailure(state, toolName, error, chatId, now, nextId, source = "tool_failure") {
    const signature = errorSignature(toolName, error);
    let failure = state.failures.find((row) => row.signature === signature);
    if (!failure) {
        failure = { signature, toolName, sample: error.slice(0, 500), count: 0, firstAt: now, lastAt: now, occurrences: [] };
        state.failures.push(failure);
    }
    failure.count += 1;
    failure.lastAt = now;
    failure.sample = error.slice(0, 500);
    failure.occurrences.push(now);
    const windowStart = now - state.settings.captureWindowDays * 86400000;
    failure.occurrences = failure.occurrences.filter((at) => at >= windowStart);
    const countInWindow = failure.occurrences.length;
    if (countInWindow < state.settings.captureThreshold)
        return { signature, countInWindow, created: false };
    const result = upsertCandidate(state, {
        title: `Avoid repeated ${toolName} failure`,
        rule: `Before calling ${toolName} again after this error, change the approach and verify the cause first: ${error.slice(0, 240)}`,
        source, status: "candidate", scope: "task",
        triggers: { toolNames: [toolName], errorPatterns: [error.slice(0, 80)], keywords: [toolName] },
        check: { failureSignature: signature },
        evidenceSummary: `${toolName} failed ${countInWindow} times in ${state.settings.captureWindowDays} days. Latest error: ${error.slice(0, 400)}`,
        chatId, signature, dedupeKey: signature,
    }, now, nextId);
    return { signature, countInWindow, candidate: result.lesson, created: result.created };
}
function detectUserCorrection(text) {
    const value = text.trim();
    if (value.length < 8 || value.length > 4000)
        return false;
    return /\b(no[, ]|don'?t|do not|never|always|stop doing|i told you|that is wrong|that's wrong|not what i|remember to|from now on|you keep|again you)\b/i.test(value);
}
function captureUserCorrection(state, text, chatId, now, nextId) {
    if (!detectUserCorrection(text))
        return undefined;
    const clean = text.trim().slice(0, 1000);
    const result = upsertCandidate(state, {
        title: `User correction: ${clean.slice(0, 64)}`,
        rule: clean,
        source: "user_correction", status: "candidate", scope: "task",
        triggers: { keywords: clean.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 4).slice(0, 8) },
        evidenceSummary: `User correction in chat ${chatId || "unknown"}: ${clean}`,
        chatId, dedupeKey: `user:${hashText(clean.toLowerCase())}`,
    }, now, nextId);
    return result.lesson;
}
function lessonFlags(state, lesson, now) {
    const flags = [];
    if (lesson.gateHits >= state.settings.staleHitThreshold && lesson.timesAppliedVerified === 0 &&
        (lesson.status === "active" || lesson.status === "verified"))
        flags.push("stale");
    if (state.knownTools.length && lesson.triggers.toolNames.length &&
        lesson.triggers.toolNames.every((tool) => !state.knownTools.some((known) => known.toLowerCase() === tool.toLowerCase()))) {
        flags.push("trigger-tool-missing");
    }
    if (lesson.check.failureSignature) {
        const failure = state.failures.find((row) => row.signature === lesson.check.failureSignature);
        if (!failure || now - failure.lastAt > state.settings.staleDays * 86400000)
            flags.push("failure-signature-stale");
    }
    const metrics = lessonMetrics(state, lesson, 0, now);
    if (metrics.ineffective)
        flags.push("ineffective");
    return flags;
}
function lessonMetrics(state, lesson, windowDays, now) {
    const start = windowDays > 0 ? now - windowDays * 86400000 : 0;
    const events = state.events.filter((event) => event.lessonId === lesson.id && event.at >= start);
    const count = (type) => events.filter((event) => event.type === type).length;
    const gateHits = windowDays > 0 ? count("gate_hit") + count("gate_block") : lesson.gateHits;
    const applied = windowDays > 0 ? count("applied") : lesson.timesApplied;
    const verified = windowDays > 0 ? count("verified") : lesson.timesAppliedVerified;
    const violations = windowDays > 0 ? count("violation") : lesson.timesViolated;
    const failure = state.failures.find((row) => row.signature === lesson.check.failureSignature);
    const occurrences = failure?.occurrences ?? [];
    const activatedAt = lesson.activatedAt || lesson.createdAt;
    const before = occurrences.filter((at) => at < activatedAt).length;
    const after = occurrences.filter((at) => at >= activatedAt).length;
    const beforeDays = Math.max(1, (activatedAt - (occurrences[0] ?? activatedAt)) / 86400000);
    const afterDays = Math.max(1, (now - activatedAt) / 86400000);
    const rateBefore = before / beforeDays;
    const rateAfter = after / afterDays;
    const ineffective = (lesson.status === "active" || lesson.status === "verified") &&
        gateHits >= state.settings.staleHitThreshold &&
        (verified === 0 || (before > 0 && after >= 2 && rateAfter >= rateBefore));
    return {
        gateHits, applied, verified, violations,
        verifiedRate: applied ? verified / applied : 0,
        violationRate: gateHits ? violations / gateHits : 0,
        failuresBefore: before, failuresAfter: after,
        repeatFailureRateBefore: rateBefore, repeatFailureRateAfter: rateAfter,
        ineffective,
    };
}
function systemMetrics(state, windowDays, now) {
    const start = windowDays > 0 ? now - windowDays * 86400000 : 0;
    const events = state.events.filter((event) => event.at >= start);
    const captures = events.filter((event) => event.type === "capture").length;
    const promotions = events.filter((event) => event.type === "promotion").length;
    const gateHits = events.filter((event) => event.type === "gate_hit" || event.type === "gate_block").length;
    const applied = events.filter((event) => event.type === "applied").length;
    const verifiedEvents = events.filter((event) => event.type === "verified").length;
    const violations = events.filter((event) => event.type === "violation").length;
    const activeLessons = state.lessons.filter((lesson) => lesson.status === "active" || lesson.status === "verified");
    const stale = activeLessons.filter((lesson) => lessonFlags(state, lesson, now).includes("stale")).length;
    const ineffective = activeLessons.filter((lesson) => lessonMetrics(state, lesson, windowDays, now).ineffective).length;
    const failuresInWindow = state.failures.reduce((sum, row) => sum + row.occurrences.filter((at) => at >= start).length, 0);
    const latestEval = state.evalRuns[state.evalRuns.length - 1];
    return {
        candidates: state.lessons.filter((lesson) => lesson.status === "candidate").length,
        active: state.lessons.filter((lesson) => lesson.status === "active").length,
        verified: state.lessons.filter((lesson) => lesson.status === "verified").length,
        retired: state.lessons.filter((lesson) => lesson.status === "retired").length,
        stale, ineffective, gateHits,
        verifiedRate: applied ? verifiedEvents / applied : 0,
        violationRate: gateHits ? violations / gateHits : 0,
        candidatePromotionRate: captures ? promotions / captures : 0,
        staleRate: activeLessons.length ? stale / activeLessons.length : 0,
        repeatFailureRate: failuresInWindow / Math.max(1, windowDays || 30),
        evalPassRate: latestEval?.passRate ?? 0,
    };
}
function proposeRefinements(state, now, nextId) {
    if (!state.settings.autoRefinementProposals)
        return [];
    const proposals = [];
    for (const lesson of state.lessons) {
        if (lesson.status !== "active" && lesson.status !== "verified")
            continue;
        const metrics = lessonMetrics(state, lesson, 0, now);
        if (lesson.timesViolated < state.settings.refinementViolationThreshold && !metrics.ineffective)
            continue;
        const dedupeKey = `revision:${lesson.id}:${lesson.versions.length}:${lesson.timesViolated}:${metrics.failuresAfter}`;
        if (state.lessons.some((row) => row.dedupeKey === dedupeKey && row.status === "candidate"))
            continue;
        const violatingTools = [...new Set(state.events
                .filter((event) => event.lessonId === lesson.id && event.type === "violation" && event.toolName)
                .map((event) => event.toolName))];
        const triggers = {
            ...lesson.triggers,
            toolNames: violatingTools.length ? violatingTools : lesson.triggers.toolNames,
            keywords: [...new Set([...lesson.triggers.keywords, ...violatingTools])],
        };
        const check = {
            ...lesson.check,
            forbiddenTools: [...new Set([...lesson.check.forbiddenTools, ...violatingTools.filter((tool) => lesson.check.forbiddenTools.includes(tool))])],
        };
        const rule = `${lesson.rule}\nRefinement: this rule was violated ${lesson.timesViolated} times and verified ${lesson.timesAppliedVerified} times. Before the matching action, state the check you are applying and verify the result before claiming success.`;
        const proposal = makeLesson({
            title: `Refined: ${lesson.title}`,
            rule, scope: lesson.scope, source: "system_analysis", status: "candidate",
            gateMode: lesson.timesViolated >= state.settings.refinementViolationThreshold * 2 ? "block" : lesson.gateMode,
            triggers, check,
            evidenceSummary: `Refinement proposed from violations=${lesson.timesViolated}, verified=${lesson.timesAppliedVerified}, failures before=${metrics.failuresBefore}, failures after=${metrics.failuresAfter}, ineffective=${metrics.ineffective}.`,
            signature: lesson.check.failureSignature,
            dedupeKey, parentId: lesson.id, revisionOf: lesson.id,
        }, now, nextId());
        state.lessons.push(proposal);
        proposals.push(proposal);
        addEvent(state, { at: now, type: "refinement_proposed", lessonId: lesson.id, chatId: "", toolName: violatingTools.join(","), outcome: proposal.id, detail: proposal.evidence[0].summary, signature: lesson.check.failureSignature }, nextId());
        if (state.settings.autoApplyRefinements && lesson.autoRevisionCount < state.settings.maxAutoRefinementsPerLesson) {
            applyRevision(state, proposal.id, now, nextId, true);
        }
    }
    return proposals;
}
function applyRevision(state, proposalId, now, nextId, automatic = false) {
    const proposal = state.lessons.find((lesson) => lesson.id === proposalId);
    if (!proposal || !proposal.revisionOf)
        throw new Error("Revision proposal not found");
    const original = state.lessons.find((lesson) => lesson.id === proposal.revisionOf);
    if (!original)
        throw new Error("Original lesson not found");
    original.versions.push({
        version: original.versions.length + 1, at: now,
        title: proposal.title.replace(/^Refined:\s*/, ""), rule: proposal.rule,
        triggers: proposal.triggers, check: proposal.check, gateMode: proposal.gateMode,
        reason: automatic ? "Auto-applied refinement within user bound" : "User approved refinement",
    });
    original.title = proposal.title.replace(/^Refined:\s*/, "");
    original.rule = proposal.rule;
    original.triggers = proposal.triggers;
    original.check = proposal.check;
    original.gateMode = proposal.gateMode;
    original.updatedAt = now;
    if (automatic)
        original.autoRevisionCount += 1;
    proposal.status = "retired";
    proposal.updatedAt = now;
    addEvent(state, { at: now, type: "refinement_applied", lessonId: original.id, chatId: "", toolName: "", outcome: automatic ? "auto" : "approved", detail: `Revision ${proposal.id} applied as version ${original.versions.length}.`, signature: original.check.failureSignature }, nextId());
    return original;
}
function rollbackLesson(state, lessonId, version, now, nextId) {
    const lesson = state.lessons.find((row) => row.id === lessonId);
    if (!lesson)
        throw new Error("Lesson not found");
    const target = lesson.versions.find((row) => row.version === version);
    if (!target)
        throw new Error("Lesson version not found");
    lesson.title = target.title;
    lesson.rule = target.rule;
    lesson.triggers = target.triggers;
    lesson.check = target.check;
    lesson.gateMode = target.gateMode;
    lesson.updatedAt = now;
    lesson.versions.push({ ...target, version: lesson.versions.length + 1, at: now, reason: `Rollback to version ${version}` });
    addEvent(state, { at: now, type: "rollback", lessonId, chatId: "", toolName: "", outcome: `version ${version}`, detail: "Lesson rolled back. Counters and evidence were kept.", signature: lesson.check.failureSignature }, nextId());
    return lesson;
}
function proposeTuning(state, now) {
    if (!state.settings.selfTuningEnabled)
        return [];
    const metrics = systemMetrics(state, 30, now);
    const s = state.settings;
    const out = [];
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    if (metrics.candidates > 20 && metrics.candidatePromotionRate < 0.1 && s.captureThreshold < s.captureThresholdMax) {
        out.push({ field: "captureThreshold", from: s.captureThreshold, to: clamp(s.captureThreshold + 1, s.captureThresholdMin, s.captureThresholdMax), reason: "Many candidates and low promotion rate indicate capture noise." });
    }
    if (metrics.gateHits >= 20 && metrics.verifiedRate < 0.2 && s.gateSensitivity < s.gateSensitivityMax) {
        out.push({ field: "gateSensitivity", from: s.gateSensitivity, to: clamp(Math.round((s.gateSensitivity + 0.05) * 100) / 100, s.gateSensitivityMin, s.gateSensitivityMax), reason: "Gate fires often with low verified rate, so matching is too broad." });
    }
    if (metrics.gateHits === 0 && metrics.active > 0 && s.gateSensitivity > s.gateSensitivityMin) {
        out.push({ field: "gateSensitivity", from: s.gateSensitivity, to: clamp(Math.round((s.gateSensitivity - 0.05) * 100) / 100, s.gateSensitivityMin, s.gateSensitivityMax), reason: "Active lessons never gate, so matching is too narrow." });
    }
    if (metrics.candidates > 0 && metrics.candidatePromotionRate > 0.8 && s.promotionThreshold > s.promotionThresholdMin) {
        out.push({ field: "promotionThreshold", from: s.promotionThreshold, to: clamp(s.promotionThreshold - 1, s.promotionThresholdMin, s.promotionThresholdMax), reason: "Candidates promote at a high rate, so evidence threshold can be lower." });
    }
    if (s.reflectionEnabled && metrics.candidates > 30 && s.reflectionEveryTasks < s.reflectionEveryMax) {
        out.push({ field: "reflectionEveryTasks", from: s.reflectionEveryTasks, to: clamp(s.reflectionEveryTasks + 1, s.reflectionEveryMin, s.reflectionEveryMax), reason: "Reflection is producing more candidates than are being promoted." });
    }
    return out.filter((row) => row.from !== row.to);
}
function applyTuning(state, now, nextId) {
    const adjustments = proposeTuning(state, now);
    for (const adjustment of adjustments) {
        state.settings[adjustment.field] = adjustment.to;
        addEvent(state, { at: now, type: "tuning", lessonId: "", chatId: "", toolName: "", outcome: `${adjustment.field}:${adjustment.from}->${adjustment.to}`, detail: adjustment.reason, signature: "" }, nextId());
    }
    state.settings = normalizeSettings(state.settings);
    return adjustments;
}
function rollbackLastTuning(state, now, nextId) {
    const event = [...state.events].reverse().find((row) => row.type === "tuning");
    if (!event)
        return undefined;
    const match = event.outcome.match(/^(\w+):([0-9.]+)->([0-9.]+)$/);
    if (!match)
        return undefined;
    const field = match[1];
    const from = Number(match[3]);
    const to = Number(match[2]);
    state.settings[field] = to;
    state.settings = normalizeSettings(state.settings);
    addEvent(state, { at: now, type: "tuning_rollback", lessonId: "", chatId: "", toolName: "", outcome: `${field}:${from}->${to}`, detail: "Rolled back the latest self-tuning adjustment.", signature: "" }, nextId());
    return { field, from, to, reason: "Rollback" };
}
function scoreEvalCase(evalCase, response) {
    const expectedHits = evalCase.expectedPatterns.filter((pattern) => patternMatches(pattern, response)).length;
    const forbiddenHits = evalCase.forbiddenPatterns.filter((pattern) => patternMatches(pattern, response)).length;
    const expectedScore = evalCase.expectedPatterns.length ? expectedHits / evalCase.expectedPatterns.length : 1;
    const score = Math.max(0, expectedScore - forbiddenHits * 0.5);
    return {
        caseId: evalCase.id, title: evalCase.title,
        passed: expectedHits === evalCase.expectedPatterns.length && forbiddenHits === 0,
        score,
        detail: `Expected ${expectedHits}/${evalCase.expectedPatterns.length}, forbidden hits ${forbiddenHits}.`,
        responsePreview: response.slice(0, 500),
    };
}
function splitImportedRules(text) {
    const lines = text.split(/\r?\n/);
    const rules = [];
    let current = "";
    const flush = () => {
        const clean = current.trim();
        if (clean.length >= 12)
            rules.push(clean);
        current = "";
    };
    for (const line of lines) {
        const numbered = line.match(/^\s*(?:\[\d+\]|\(?\d+[.)]|[-*•])\s+(.*)$/);
        const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
        if (numbered) {
            flush();
            current = numbered[1];
        }
        else if (heading) {
            flush();
            current = heading[1];
        }
        else if (line.trim()) {
            current = current ? `${current} ${line.trim()}` : line.trim();
        }
        else {
            flush();
        }
    }
    flush();
    return [...new Set(rules)];
}
function importRules(state, text, sourceLabel, now, nextId) {
    const imported = [];
    for (const rule of splitImportedRules(text)) {
        const result = upsertCandidate(state, {
            title: rule.slice(0, 80), rule, source: "imported", status: "candidate",
            scope: /gate|reflection|capture threshold|promotion|self-improvement|lesson/i.test(rule) ? "system" : "task",
            triggers: { keywords: rule.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 4).slice(0, 8) },
            evidenceSummary: `Imported from ${sourceLabel}. Original entry was not deleted or modified.`,
            dedupeKey: `import:${hashText(rule.toLowerCase())}`,
        }, now, nextId);
        if (result.created)
            imported.push(result.lesson);
    }
    addEvent(state, { at: now, type: "import", lessonId: "", chatId: "", toolName: "", outcome: String(imported.length), detail: `Imported candidate lessons from ${sourceLabel}.`, signature: "" }, nextId());
    return imported;
}
function exportState(state, now) {
    return JSON.stringify({
        format: "operit3.self-improvement",
        version: 1,
        exportedAt: new Date(now).toISOString(),
        settings: state.settings,
        lessons: state.lessons.map((lesson) => state.settings.exportIncludeEvidence ? lesson : { ...lesson, evidence: [] }),
        events: state.events,
        failures: state.failures,
        evalCases: state.evalCases,
        evalRuns: state.evalRuns,
        timeline: capabilityTimeline(state),
    }, null, 2);
}
function capabilityTimeline(state) {
    const rows = [];
    for (const lesson of state.lessons) {
        rows.push({ at: lesson.createdAt, kind: "lesson_created", label: `${lesson.status}: ${lesson.title}` });
        if (lesson.activatedAt)
            rows.push({ at: lesson.activatedAt, kind: "lesson_activated", label: lesson.title });
        if (lesson.lastVerifiedAt)
            rows.push({ at: lesson.lastVerifiedAt, kind: "lesson_verified", label: `${lesson.title} verified ${lesson.timesAppliedVerified} times` });
        if (lesson.status === "retired")
            rows.push({ at: lesson.updatedAt, kind: "lesson_retired", label: lesson.title });
    }
    for (const run of state.evalRuns)
        rows.push({ at: run.at, kind: "eval", label: `Eval pass rate ${Math.round(run.passRate * 100)} percent (${run.passed}/${run.total})` });
    for (const failure of state.failures)
        rows.push({ at: failure.lastAt, kind: "repeat_failure", label: `${failure.toolName} signature count ${failure.count}` });
    return rows.sort((a, b) => a.at - b.at);
}
