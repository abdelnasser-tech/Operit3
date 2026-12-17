"use strict";
/* METADATA
{
    "api_version": "2.0.0",
    "name": "self_improvement_tools",
    "display_name": { "en": "Self-Improvement Tools" },
    "description": { "en": "Reclusive recursive self-improvement ledger: record, search, list, update, and retire structured lessons; read RSI metrics; export and import the ledger. Observe-only by default. Never changes code, permissions, or safety settings." },
    "category": "Agent",
    "tools": [
        {
            "name": "record_lesson",
            "description": { "en": "Record a structured lesson candidate or active lesson with triggers, evidence, scope, and optional machine-checkable gate checks. Use after a user correction, repeated failure, reflection, or eval failure." },
            "parameters": [
                { "name": "title", "description": { "en": "Short lesson title. Defaults to the first part of the rule." }, "type": "string", "required": false },
                { "name": "rule", "description": { "en": "Concrete rule to apply next time." }, "type": "string", "required": true },
                { "name": "scope", "description": { "en": "task for normal work, system for lessons about the improvement process itself. Default task." }, "type": "string", "required": false },
                { "name": "source", "description": { "en": "user_correction, tool_failure, provider_error, self_reflection, imported, manual, eval, or system_analysis. Default manual." }, "type": "string", "required": false },
                { "name": "status", "description": { "en": "candidate, active, verified, or retired. Default candidate." }, "type": "string", "required": false },
                { "name": "tool_names", "description": { "en": "Comma-separated tool names that trigger this lesson." }, "type": "string", "required": false },
                { "name": "error_patterns", "description": { "en": "Comma-separated error substrings or regex patterns that trigger this lesson." }, "type": "string", "required": false },
                { "name": "task_types", "description": { "en": "Comma-separated task types that trigger this lesson." }, "type": "string", "required": false },
                { "name": "keywords", "description": { "en": "Comma-separated task keywords that trigger this lesson." }, "type": "string", "required": false },
                { "name": "parameter_patterns", "description": { "en": "Comma-separated parameter substrings or regex patterns that trigger this lesson." }, "type": "string", "required": false },
                { "name": "always", "description": { "en": "Trigger on every task when active. Default false." }, "type": "boolean", "required": false },
                { "name": "forbidden_tools", "description": { "en": "Comma-separated tools whose use violates this lesson." }, "type": "string", "required": false },
                { "name": "forbidden_parameter_patterns", "description": { "en": "Comma-separated parameter patterns whose presence violates this lesson." }, "type": "string", "required": false },
                { "name": "required_parameter_patterns", "description": { "en": "Comma-separated parameter patterns that must be present for a matched call." }, "type": "string", "required": false },
                { "name": "evidence", "description": { "en": "What happened, with chat or task reference when available." }, "type": "string", "required": false },
                { "name": "chat_id", "description": { "en": "Chat id evidence reference." }, "type": "string", "required": false },
                { "name": "gate_mode", "description": { "en": "inherit, observe, or block. Blocking still requires the global blocking setting. Default inherit." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "search_lessons",
            "description": { "en": "Search lessons by title, rule, trigger tool, status, and scope. Returns counters, flags, evidence count, and metrics." },
            "parameters": [
                { "name": "query", "description": { "en": "Search text." }, "type": "string", "required": true },
                { "name": "status", "description": { "en": "candidate, active, verified, or retired." }, "type": "string", "required": false },
                { "name": "scope", "description": { "en": "task or system." }, "type": "string", "required": false },
                { "name": "limit", "description": { "en": "Maximum lessons, 1 to 500. Default 50." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "list_lessons",
            "description": { "en": "List lessons, newest updated first, optionally filtered by status and scope." },
            "parameters": [
                { "name": "status", "description": { "en": "candidate, active, verified, or retired." }, "type": "string", "required": false },
                { "name": "scope", "description": { "en": "task or system." }, "type": "string", "required": false },
                { "name": "limit", "description": { "en": "Maximum lessons, 1 to 500. Default 100." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "update_lesson",
            "description": { "en": "Update a lesson, promote a candidate, change triggers or checks, enable or disable it, or set its gate mode. Every edit adds a version for rollback." },
            "parameters": [
                { "name": "id", "description": { "en": "Lesson id." }, "type": "string", "required": true },
                { "name": "title", "description": { "en": "New title." }, "type": "string", "required": false },
                { "name": "rule", "description": { "en": "New rule text." }, "type": "string", "required": false },
                { "name": "status", "description": { "en": "candidate, active, verified, or retired." }, "type": "string", "required": false },
                { "name": "scope", "description": { "en": "task or system." }, "type": "string", "required": false },
                { "name": "enabled", "description": { "en": "Whether the lesson can gate or inject." }, "type": "boolean", "required": false },
                { "name": "gate_mode", "description": { "en": "inherit, observe, or block." }, "type": "string", "required": false },
                { "name": "tool_names", "description": { "en": "Replacement comma-separated trigger tools." }, "type": "string", "required": false },
                { "name": "keywords", "description": { "en": "Replacement comma-separated trigger keywords." }, "type": "string", "required": false },
                { "name": "reason", "description": { "en": "Reason recorded in version history." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "retire_lesson",
            "description": { "en": "Retire a lesson so it no longer gates or injects. Evidence, counters, and version history are kept." },
            "parameters": [
                { "name": "id", "description": { "en": "Lesson id." }, "type": "string", "required": true },
                { "name": "reason", "description": { "en": "Reason recorded in version history." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "self_improvement_status",
            "description": { "en": "Show Self-Improvement settings, counts, gate hit rate, verified rate, violation rate, promotion rate, stale rate, repeat-failure rate, latest eval pass rate, and capability timeline." },
            "parameters": [
                { "name": "window_days", "description": { "en": "Metrics window in days. 0 means all time. Default 30." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "self_improvement_export",
            "description": { "en": "Export the full lesson ledger, events, failures, eval cases, eval runs, settings, and capability timeline as versioned JSON." },
            "parameters": []
        },
        {
            "name": "self_improvement_import",
            "description": { "en": "Import a Self-Improvement JSON export, or paste numbered rules to split into candidate lessons. Original worldbook entries are never deleted." },
            "parameters": [
                { "name": "text", "description": { "en": "JSON export or numbered rule text." }, "type": "string", "required": true },
                { "name": "source_label", "description": { "en": "Source label recorded as evidence for paste import." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "self_improvement_analyze",
            "description": { "en": "Run RSI analysis now: propose refinements for repeatedly violated or ineffective lessons and apply bounded self-tuning only if the user enabled it." },
            "parameters": []
        },
        {
            "name": "self_improvement_run_eval",
            "description": { "en": "Run the built-in and user eval set now through the configured Functional Config model. Stores pass rate and creates candidate lessons from failures. Costs one model call per enabled eval case." },
            "parameters": []
        }
    ]
}
*/
Object.defineProperty(exports, "__esModule", { value: true });
const core_js_1 = require("../core.js");
const service_js_1 = require("../service.js");
async function wrap(handler) {
    try {
        complete(await handler());
    }
    catch (error) {
        complete({ success: false, message: error instanceof Error ? error.message : String(error) });
    }
}
function lessonSummary(lesson) {
    return {
        id: lesson.id, title: lesson.title, rule: lesson.rule, scope: lesson.scope,
        source: lesson.source, status: lesson.status, enabled: lesson.enabled,
        gateMode: lesson.gateMode, triggers: lesson.triggers, check: lesson.check,
        evidenceCount: Array.isArray(lesson.evidence) ? lesson.evidence.length : 0,
        timesApplied: lesson.timesApplied,
        timesAppliedVerified: lesson.timesAppliedVerified,
        timesViolated: lesson.timesViolated,
        gateHits: lesson.gateHits,
        lastAppliedAt: lesson.lastAppliedAt,
        createdAt: lesson.createdAt, updatedAt: lesson.updatedAt,
    };
}
exports.record_lesson = (params) => wrap(async () => {
    const lesson = await service_js_1.service.recordLesson({
        title: params.title, rule: params.rule, scope: params.scope, source: params.source,
        status: params.status, gateMode: params.gate_mode,
        triggers: {
            toolNames: (0, core_js_1.cleanList)(params.tool_names),
            errorPatterns: (0, core_js_1.cleanList)(params.error_patterns),
            taskTypes: (0, core_js_1.cleanList)(params.task_types),
            keywords: (0, core_js_1.cleanList)(params.keywords),
            parameterPatterns: (0, core_js_1.cleanList)(params.parameter_patterns),
            always: params.always === true,
        },
        check: {
            forbiddenTools: (0, core_js_1.cleanList)(params.forbidden_tools),
            forbiddenParameterPatterns: (0, core_js_1.cleanList)(params.forbidden_parameter_patterns),
            requiredParameterPatterns: (0, core_js_1.cleanList)(params.required_parameter_patterns),
        },
        evidenceSummary: params.evidence,
        chatId: params.chat_id,
    });
    return { success: true, results: `Recorded lesson ${lesson.id} (${lesson.status}): ${lesson.title}`, lesson: lessonSummary(lesson) };
});
exports.search_lessons = (params) => wrap(async () => {
    const lessons = await service_js_1.service.listLessons({
        query: String(params.query || ""), status: String(params.status || "") || undefined,
        scope: String(params.scope || "") || undefined, limit: Number(params.limit || 50),
    });
    return { success: true, results: `${lessons.length} lesson(s) found.`, lessons: lessons.map((row) => lessonSummary(row)) };
});
exports.list_lessons = (params) => wrap(async () => {
    const lessons = await service_js_1.service.listLessons({
        status: String(params.status || "") || undefined,
        scope: String(params.scope || "") || undefined,
        limit: Number(params.limit || 100),
    });
    return { success: true, results: `${lessons.length} lesson(s) listed.`, lessons: lessons.map((row) => lessonSummary(row)) };
});
exports.update_lesson = (params) => wrap(async () => {
    const patch = {
        title: params.title, rule: params.rule, status: params.status, scope: params.scope,
        enabled: params.enabled, gateMode: params.gate_mode, reason: params.reason,
    };
    if (params.tool_names !== undefined || params.keywords !== undefined) {
        const current = (await service_js_1.service.listLessons({ limit: 500 })).find((row) => row.id === params.id);
        patch.triggers = {
            ...(current?.triggers ?? {}),
            toolNames: params.tool_names === undefined ? current?.triggers.toolNames : (0, core_js_1.cleanList)(params.tool_names),
            keywords: params.keywords === undefined ? current?.triggers.keywords : (0, core_js_1.cleanList)(params.keywords),
        };
    }
    const lesson = await service_js_1.service.updateLesson(String(params.id || ""), patch);
    return { success: true, results: `Updated lesson ${lesson.id} (${lesson.status}).`, lesson: lessonSummary(lesson) };
});
exports.retire_lesson = (params) => wrap(async () => {
    const lesson = await service_js_1.service.updateLesson(String(params.id || ""), {
        status: "retired", reason: params.reason || "Retired through retire_lesson",
    });
    return { success: true, results: `Retired lesson ${lesson.id}. Evidence and counters were kept.`, lesson: lessonSummary(lesson) };
});
exports.self_improvement_status = (params) => wrap(async () => {
    const snapshot = await service_js_1.service.snapshot(Number(params.window_days ?? 30));
    return {
        success: true,
        results: JSON.stringify({ settings: snapshot.settings, metrics: snapshot.metrics }, null, 2),
        settings: snapshot.settings, metrics: snapshot.metrics,
        metrics7: snapshot.metrics7, metrics30: snapshot.metrics30, metricsAll: snapshot.metricsAll,
        timeline: snapshot.timeline,
    };
});
exports.self_improvement_export = () => wrap(async () => {
    const text = await service_js_1.service.exportJson();
    return { success: true, results: text, export: text };
});
exports.self_improvement_import = (params) => wrap(async () => {
    const text = String(params.text || "");
    if (text.trim().startsWith("{")) {
        const result = await service_js_1.service.importJson(text);
        return { success: true, results: `Imported ${result.lessons} candidate lessons and ${result.evalCases} eval cases.`, ...result };
    }
    const lessons = await service_js_1.service.importText(text, String(params.source_label || "paste import"));
    return { success: true, results: `Imported ${lessons.length} candidate lessons from numbered rules.`, imported: lessons.length };
});
exports.self_improvement_analyze = () => wrap(async () => {
    const result = await service_js_1.service.analyze();
    return { success: true, results: JSON.stringify(result, null, 2), ...result };
});
exports.self_improvement_run_eval = () => wrap(async () => {
    const result = await service_js_1.service.runEval();
    return { success: true, results: `Eval passed ${String(result.passed)}/${String(result.total)} (${Math.round(Number(result.passRate) * 100)} percent).`, run: result };
});
