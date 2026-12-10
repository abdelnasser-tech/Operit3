"use strict";
/**
 * Multi-model compare: validation, deterministic merge, Leader synthesis.
 *
 * Host limit, stated with every compare result (see COMPARE_LIMITS):
 * ToolPkg API 2.0.0 has no call that takes a provider/model id. The host
 * binds exactly one model per function type (CHAT, MEMORY, TRANSLATION,
 * SUMMARY, GREP, ...), and Tools.Chat.call only takes a functionType.
 * So a ToolPkg cannot address "model X" and "model Y" directly, and this
 * package never pretends it can: it never labels one model's answer as
 * another model's. Per-model answers reach the compare in one of two
 * honest ways:
 * 1. Supplied answers: the caller (the chat agent, or the user pasting
 *    answers gathered one chat per model) passes one answer per model.
 *    The tool validates the models, lays the answers side by side,
 *    merges them deterministically, and runs the Leader synthesis.
 * 2. Function-binding mode: the prompt is sent in parallel with
 *    Promise.allSettled through the distinct text function bindings
 *    (CHAT, MEMORY, TRANSLATION, SUMMARY, GREP). Each answer is labeled
 *    by its function type, and the model behind each is whatever the
 *    user bound to that function in Settings. Bind different models to
 *    different functions to compare different models; if two functions
 *    share one model the answers will agree and the merge says so.
 * The Leader synthesis always uses the configured chat model
 * (functionType CHAT). If the Leader call fails, the deterministic merge
 * (consensus lines plus each model's unique points) is returned instead,
 * so the user still gets a usable comparison and never an invented one.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_COMPARE_MODELS = exports.MIN_COMPARE_MODELS = exports.COMPARE_FUNCTION_TYPES = exports.COMPARE_LIMITS = void 0;
exports.parseModelRefs = parseModelRefs;
exports.modelKey = modelKey;
exports.validateCompareModels = validateCompareModels;
exports.checkCompareCount = checkCompareCount;
exports.buildComparePlan = buildComparePlan;
exports.formatComparePlan = formatComparePlan;
exports.normalizeSuppliedAnswers = normalizeSuppliedAnswers;
exports.mergeCompareResults = mergeCompareResults;
exports.buildLeaderPrompt = buildLeaderPrompt;
exports.synthesizeCompare = synthesizeCompare;
exports.buildDeterministicSynthesis = buildDeterministicSynthesis;
exports.formatSideBySide = formatSideBySide;
const pricing_1 = require("./pricing");
exports.COMPARE_LIMITS = "Operit 3 ToolPkgs cannot call an arbitrary configured model by id: Tools.Chat.call only takes a functionType, and the host binds one model per function. " +
    "Per-model answers are therefore supplied by the caller, or gathered in function-binding mode through the CHAT, MEMORY, TRANSLATION, SUMMARY and GREP bindings (the model behind each is whatever Settings binds there). " +
    "No answer is ever labeled as a model that did not produce it. The Leader synthesis uses the configured chat model.";
exports.COMPARE_FUNCTION_TYPES = ["CHAT", "MEMORY", "TRANSLATION", "SUMMARY", "GREP"];
exports.MIN_COMPARE_MODELS = 2;
exports.MAX_COMPARE_MODELS = 5;
/** One model slot in a compare: "provider/modelId", or a bare model id. */
function parseModelRefs(input) {
    if (typeof input === "string")
        return input.split(",").map((s) => s.trim()).filter((s) => s !== "");
    if (!Array.isArray(input))
        return [];
    const refs = [];
    for (const entry of input) {
        if (typeof entry !== "string")
            continue;
        const trimmed = entry.trim();
        if (trimmed !== "")
            refs.push(trimmed);
    }
    return refs;
}
function modelKey(provider, modelId) {
    return provider === "" ? modelId : `${provider}/${modelId}`;
}
/**
 * Resolves refs against the configured models. A bare model id matches
 * when exactly one configured model has it; when several providers
 * offer the same id it is ambiguous and must be qualified.
 */
function validateCompareModels(refs, configured) {
    const valid = [];
    const unknown = [];
    const ambiguous = [];
    const seen = new Set();
    for (const ref of refs) {
        const wanted = ref.trim();
        if (wanted === "")
            continue;
        let match;
        if (wanted.includes("/")) {
            const [provider, ...rest] = wanted.split("/");
            const modelId = rest.join("/");
            match = configured.find((c) => c.providerId.toLowerCase() === provider.toLowerCase() && c.modelId.toLowerCase() === modelId.toLowerCase());
        }
        else {
            const candidates = configured.filter((c) => c.modelId.toLowerCase() === wanted.toLowerCase());
            if (candidates.length > 1) {
                ambiguous.push({ ref: wanted, candidates: candidates.map((c) => modelKey(c.providerId, c.modelId)) });
                continue;
            }
            match = candidates[0];
        }
        if (match === undefined) {
            unknown.push(wanted);
            continue;
        }
        const key = modelKey(match.providerId, match.modelId);
        if (seen.has(key.toLowerCase()))
            continue;
        seen.add(key.toLowerCase());
        valid.push({ provider: match.providerId, modelId: match.modelId, key });
    }
    return { valid, unknown, ambiguous };
}
function checkCompareCount(count) {
    if (count < exports.MIN_COMPARE_MODELS)
        return `Compare needs at least ${exports.MIN_COMPARE_MODELS} models, got ${count}.`;
    if (count > exports.MAX_COMPARE_MODELS)
        return `Compare supports at most ${exports.MAX_COMPARE_MODELS} models, got ${count}. Drop ${count - exports.MAX_COMPARE_MODELS}.`;
    return null;
}
function buildComparePlan(models, priceRows, tokens) {
    return models.map((model) => {
        const priceRow = (0, pricing_1.findPriceRow)(priceRows, model.key) ?? (0, pricing_1.findPriceRow)(priceRows, model.modelId);
        const costEstimate = priceRow === null ? null : (0, pricing_1.estimateCost)(priceRow, tokens);
        return {
            key: model.key,
            provider: model.provider,
            modelId: model.modelId,
            priceRow,
            costEstimate,
            blendedPerMillion: priceRow === null ? null : (0, pricing_1.blendedPerMillion)(priceRow),
        };
    });
}
function formatComparePlan(rows, tokens) {
    const lines = rows.map((row) => {
        if (row.priceRow === null)
            return `${row.key}: no price found in the current price table, cost unknown.`;
        const estimate = row.costEstimate;
        const cost = estimate === null ? "cost n/a (per-request billing or no pricing)" : `${(0, pricing_1.formatUsd)(estimate.totalCost)} for ${tokens.inputTokens.toLocaleString()} in / ${tokens.outputTokens.toLocaleString()} out tokens`;
        const blended = row.blendedPerMillion === null ? "blended n/a" : `${(0, pricing_1.formatUsd)(row.blendedPerMillion)}/M blended`;
        return `${row.key}: ${cost} (${blended}, in ${row.priceRow.inputPerMillion === null ? "n/a" : (0, pricing_1.formatUsd)(row.priceRow.inputPerMillion)}/M, out ${row.priceRow.outputPerMillion === null ? "n/a" : (0, pricing_1.formatUsd)(row.priceRow.outputPerMillion)}/M, cached ${row.priceRow.cachedInputPerMillion === null ? "n/a" : (0, pricing_1.formatUsd)(row.priceRow.cachedInputPerMillion)}/M)`;
    });
    return lines.join("\n");
}
function normalizeSuppliedAnswers(input, validated) {
    const answers = [];
    const errors = [];
    if (!Array.isArray(input))
        return { answers, errors: ["answers must be an array of {model, text}"] };
    const byKey = new Map(validated.map((v) => [v.key.toLowerCase(), v]));
    const byModel = new Map(validated.map((v) => [v.modelId.toLowerCase(), v]));
    for (const entry of input) {
        if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
            errors.push("Each answer must be an object with model and text.");
            continue;
        }
        const record = entry;
        if (typeof record.model !== "string" || typeof record.text !== "string" || record.text.trim() === "") {
            errors.push("Each answer needs a non-empty model and text.");
            continue;
        }
        const wanted = record.model.trim().toLowerCase();
        const match = byKey.get(wanted) ?? byModel.get(wanted);
        if (match === undefined) {
            errors.push(`Answer for "${String(record.model)}" does not match any compared model.`);
            continue;
        }
        if (answers.some((a) => a.label.toLowerCase() === match.key.toLowerCase())) {
            errors.push(`Duplicate answer for ${match.key}.`);
            continue;
        }
        answers.push({
            label: match.key,
            provider: match.provider,
            modelId: match.modelId,
            functionType: null,
            text: record.text,
            source: "supplied",
            latencyMs: null,
            error: null,
        });
    }
    return { answers, errors };
}
function normalizeLine(line) {
    return line.trim().toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
}
function splitLines(text) {
    return text.split("\n").map((l) => l.trim()).filter((l) => l !== "");
}
function wordSet(text) {
    return new Set(text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2));
}
function jaccard(a, b) {
    if (a.size === 0 || b.size === 0)
        return 0;
    let shared = 0;
    for (const word of a)
        if (b.has(word))
            shared++;
    return shared / (a.size + b.size - shared);
}
function mergeCompareResults(prompt, answers, priceRows) {
    const successful = answers.filter((a) => a.error === null && a.text.trim() !== "");
    const perAnswer = answers.map((answer) => {
        const priceRow = (0, pricing_1.findPriceRow)(priceRows, answer.label) ?? (0, pricing_1.findPriceRow)(priceRows, answer.modelId);
        const outputTokens = (0, pricing_1.estimateTokens)(answer.text);
        const estimate = priceRow === null ? null : (0, pricing_1.estimateCost)(priceRow, { inputTokens: (0, pricing_1.estimateTokens)(prompt), outputTokens, cachedInputTokens: 0 });
        return {
            label: answer.label,
            chars: answer.text.length,
            words: answer.text.split(/\s+/).filter((w) => w !== "").length,
            estimatedOutputTokens: outputTokens,
            estimatedCost: estimate === null ? null : estimate.totalCost,
            currency: estimate === null ? null : estimate.currency,
            error: answer.error,
        };
    });
    if (successful.length === 0) {
        return { consensusLines: [], uniquePoints: [], meanAgreement: null, hasIdenticalAnswers: false, perAnswer };
    }
    const normalizedTexts = successful.map((a) => a.text.replace(/\s+/g, " ").trim().toLowerCase());
    let hasIdenticalAnswers = false;
    for (let i = 0; i < normalizedTexts.length; i++) {
        for (let j = i + 1; j < normalizedTexts.length; j++) {
            if (normalizedTexts[i] === normalizedTexts[j])
                hasIdenticalAnswers = true;
        }
    }
    const lineCounts = new Map();
    const lineOwners = new Map();
    for (const answer of successful) {
        const seenInAnswer = new Set();
        for (const line of splitLines(answer.text)) {
            const key = normalizeLine(line);
            if (key === "" || key.length < 4)
                continue;
            if (seenInAnswer.has(key))
                continue;
            seenInAnswer.add(key);
            const entry = lineCounts.get(key);
            if (entry === undefined)
                lineCounts.set(key, { display: line, count: 1 });
            else
                entry.count++;
            const owners = lineOwners.get(key) ?? new Set();
            owners.add(answer.label);
            lineOwners.set(key, owners);
        }
    }
    const threshold = Math.max(2, Math.ceil(successful.length / 2));
    const consensusLines = [...lineCounts.values()]
        .filter((entry) => entry.count >= threshold)
        .sort((a, b) => b.count - a.count)
        .slice(0, 10)
        .map((entry) => entry.display);
    const uniquePoints = successful.map((answer) => {
        const points = [];
        for (const line of splitLines(answer.text)) {
            const key = normalizeLine(line);
            if (key === "" || key.length < 4)
                continue;
            const owners = lineOwners.get(key);
            if (owners !== undefined && owners.size === 1 && owners.has(answer.label))
                points.push(line);
            if (points.length >= 5)
                break;
        }
        return { label: answer.label, points };
    });
    let meanAgreement = null;
    if (successful.length >= 2) {
        const sets = successful.map((a) => wordSet(a.text));
        let sum = 0;
        let pairs = 0;
        for (let i = 0; i < sets.length; i++) {
            for (let j = i + 1; j < sets.length; j++) {
                sum += jaccard(sets[i], sets[j]);
                pairs++;
            }
        }
        meanAgreement = pairs === 0 ? null : sum / pairs;
    }
    return { consensusLines, uniquePoints, meanAgreement, hasIdenticalAnswers, perAnswer };
}
function buildLeaderPrompt(prompt, answers, merged, maxChars) {
    const system = "You are the Leader judge merging answers from several models. " +
        "Merge the strongest parts of each answer into one best answer. " +
        "Keep only facts that appear in at least one answer below; do not add facts from your own knowledge. " +
        "Attribute each claim to the model that made it, like [model: claim]. " +
        "When answers contradict each other, name the contradiction and say which answer is better supported, or say it cannot be decided from these answers. " +
        "Drop filler and repetition. End with one line naming which model contributed the most.";
    const labeled = answers
        .filter((a) => a.error === null && a.text.trim() !== "")
        .map((a) => `--- Answer from ${a.label} ---\n${a.text}`)
        .join("\n\n");
    const consensus = merged.consensusLines.length === 0 ? "None found." : merged.consensusLines.map((l) => `- ${l}`).join("\n");
    const unique = merged.uniquePoints
        .filter((u) => u.points.length > 0)
        .map((u) => `${u.label} only:\n${u.points.map((p) => `- ${p}`).join("\n")}`)
        .join("\n");
    let user = `Original prompt:\n${prompt}\n\n${labeled}\n\nPoints most answers agree on:\n${consensus}`;
    if (unique !== "")
        user += `\n\nPoints only one answer makes:\n${unique}`;
    if (user.length > maxChars)
        user = user.slice(0, maxChars);
    return { system, user };
}
/**
 * Runs the Leader synthesis with the configured chat model. On failure,
 * or when the caller asks for no model call, returns the deterministic
 * merge as the synthesis so the compare still has a usable result.
 */
async function synthesizeCompare(chat, prompt, answers, priceRows, config, useLeader) {
    const merged = mergeCompareResults(prompt, answers, priceRows);
    const deterministic = buildDeterministicSynthesis(prompt, answers, merged);
    if (!useLeader) {
        return { synthesis: deterministic, leaderModelUsed: false, leaderNote: "Leader synthesis was turned off; this is the deterministic merge of the answers.", merged };
    }
    const successful = answers.filter((a) => a.error === null && a.text.trim() !== "");
    if (successful.length === 0) {
        return { synthesis: deterministic, leaderModelUsed: false, leaderNote: "No usable answer to synthesize; the deterministic merge is empty.", merged };
    }
    const leader = buildLeaderPrompt(prompt, successful, merged, config.synthesisMaxChars);
    try {
        const call = await chat.call({
            functionType: "CHAT",
            recordTokenUsage: true,
            enableThinking: false,
            turns: [
                { kind: "SYSTEM", content: leader.system },
                { kind: "USER", content: leader.user },
            ],
        });
        const text = call.text.trim();
        if (text === "")
            throw new Error("Leader model returned an empty synthesis");
        return { synthesis: text, leaderModelUsed: true, leaderNote: "Synthesized by the configured chat model (CHAT binding).", merged };
    }
    catch (error) {
        return {
            synthesis: deterministic,
            leaderModelUsed: false,
            leaderNote: `Leader synthesis failed (${error instanceof Error ? error.message : String(error)}). This is the deterministic merge of the answers instead; no facts were added.`,
            merged,
        };
    }
}
function buildDeterministicSynthesis(prompt, answers, merged) {
    const successful = answers.filter((a) => a.error === null && a.text.trim() !== "");
    if (successful.length === 0)
        return "No model produced an answer, so there is nothing to synthesize.";
    const lines = [`Best-of merge for: ${prompt}`];
    if (merged.consensusLines.length > 0) {
        lines.push("", "Points most answers agree on:");
        for (const line of merged.consensusLines)
            lines.push(`- ${line}`);
    }
    for (const unique of merged.uniquePoints) {
        if (unique.points.length === 0)
            continue;
        lines.push("", `Only ${unique.label} makes these points:`);
        for (const point of unique.points)
            lines.push(`- ${point}`);
    }
    if (merged.hasIdenticalAnswers) {
        lines.push("", "Note: two or more answers are identical, which usually means the same model answered through more than one binding.");
    }
    lines.push("", "Full answers are in the side-by-side results above.");
    return lines.join("\n");
}
function formatSideBySide(answers, merged) {
    const blocks = answers.map((answer) => {
        const stats = merged.perAnswer.find((p) => p.label === answer.label);
        const meta = answer.error !== null
            ? `FAILED: ${answer.error}`
            : `${stats?.chars ?? 0} chars, ${stats?.words ?? 0} words, about ${stats?.estimatedOutputTokens ?? 0} output tokens` +
                (stats?.estimatedCost !== null && stats?.estimatedCost !== undefined ? `, about ${(0, pricing_1.formatUsd)(stats.estimatedCost)} ${stats.currency ?? ""}` : "");
        const body = answer.error !== null ? "" : `\n${answer.text}`;
        return `--- ${answer.label}${answer.functionType !== null ? ` (via ${answer.functionType} binding)` : ""} — ${meta} ---${body}`;
    });
    return blocks.join("\n\n");
}
