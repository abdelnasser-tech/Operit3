"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = SelfImprovementScreen;
const FUNCTION_TYPES = [
    "CHAT", "SUMMARY", "TITLE_GENERATION", "MEMORY", "UI_CONTROLLER",
    "TRANSLATION", "GREP", "ROLE_RESPONSE_PLANNER", "IMAGE_RECOGNITION",
    "AUDIO_RECOGNITION", "VIDEO_RECOGNITION",
];
function pct(value) {
    return `${Math.round(Number(value || 0) * 100)}%`;
}
function dateText(value) {
    const millis = Number(value || 0);
    return millis ? new Date(millis).toLocaleString() : "never";
}
function SelfImprovementScreen(ctx) {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [snapshot, setSnapshot] = ctx.useState("snapshot", null);
    const [settings, setSettings] = ctx.useState("settings", {});
    const [busy, setBusy] = ctx.useState("busy", false);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [error, setError] = ctx.useState("error", "");
    const [windowDays, setWindowDays] = ctx.useState("window-days", 30);
    const [search, setSearch] = ctx.useState("search", "");
    const [statusFilter, setStatusFilter] = ctx.useState("status-filter", "all");
    const [scopeFilter, setScopeFilter] = ctx.useState("scope-filter", "all");
    const [selectedId, setSelectedId] = ctx.useState("selected-id", "");
    const [editTitle, setEditTitle] = ctx.useState("edit-title", "");
    const [editRule, setEditRule] = ctx.useState("edit-rule", "");
    const [newTitle, setNewTitle] = ctx.useState("new-title", "");
    const [newRule, setNewRule] = ctx.useState("new-rule", "");
    const [newTools, setNewTools] = ctx.useState("new-tools", "");
    const [newKeywords, setNewKeywords] = ctx.useState("new-keywords", "");
    const [newScope, setNewScope] = ctx.useState("new-scope", "task");
    const [importText, setImportText] = ctx.useState("import-text", "");
    const [exportText, setExportText] = ctx.useState("export-text", "");
    const [evalTitle, setEvalTitle] = ctx.useState("eval-title", "");
    const [evalPrompt, setEvalPrompt] = ctx.useState("eval-prompt", "");
    const [evalExpected, setEvalExpected] = ctx.useState("eval-expected", "");
    const [evalForbidden, setEvalForbidden] = ctx.useState("eval-forbidden", "");
    async function request(payload) {
        if (busy)
            return undefined;
        setBusy(true);
        setError("");
        try {
            const response = await ToolPkg.ipc.call("self_improvement.ui", { windowDays, ...payload }, { targetRuntime: "main" });
            if (response.snapshot) {
                setSnapshot(response.snapshot);
                if (response.snapshot.settings)
                    setSettings(response.snapshot.settings);
            }
            if (!response.success)
                setError(response.message || "Self-Improvement action failed.");
            return response;
        }
        catch (caught) {
            setError(caught instanceof Error ? caught.message : String(caught));
            return undefined;
        }
        finally {
            setBusy(false);
        }
    }
    ctx.useEffect("load", () => {
        void request({ action: "read" });
        return () => { };
    }, []);
    function section(title, children) {
        return UI.Card({
            fillMaxWidth: true,
            containerColor: colors.surfaceContainerLow,
            shape: { cornerRadius: 14 },
            border: { color: colors.outlineVariant, width: 1 },
            elevation: 0,
        }, UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, [
            UI.Text({ text: title, style: "titleLarge", color: colors.onSurface }),
            ...children,
        ]));
    }
    function text(value, style = "bodyMedium", color = colors.onSurfaceVariant) {
        return UI.Text({ text: value, style, color });
    }
    function field(label, value, onChange, multiline = false) {
        return UI.Column({ fillMaxWidth: true, spacing: 4 }, [
            UI.Text({ text: label, style: "titleSmall", color: colors.onSurface }),
            UI.TextField({
                fillMaxWidth: true,
                value,
                onValueChange: onChange,
                singleLine: !multiline,
                minLines: multiline ? 4 : 1,
                maxLines: multiline ? 12 : 1,
                decoration: {
                    filled: true,
                    fillColor: colors.surfaceContainerLowest,
                    cornerRadius: 10,
                    borderColor: colors.outlineVariant,
                    focusedBorderColor: colors.primary,
                    contentPadding: { horizontal: 14, vertical: 12 },
                },
            }),
        ]);
    }
    function toggle(key, title, help) {
        return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
            UI.Column({ weight: 1, spacing: 4 }, [
                UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
                UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            ]),
            UI.Switch({
                checked: settings[key] === true,
                onCheckedChange: (value) => setSettings({ ...settings, [key]: value }),
            }),
        ]);
    }
    function numberField(key, label, help) {
        return UI.Column({ fillMaxWidth: true, spacing: 4 }, [
            field(label, String(settings[key] ?? ""), (value) => {
                const parsed = Number(value);
                setSettings({ ...settings, [key]: Number.isFinite(parsed) ? parsed : value });
            }),
            text(help, "bodySmall"),
        ]);
    }
    function choice(key, title, help, options) {
        return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            text(help, "bodySmall"),
            UI.Row({ fillMaxWidth: true, spacing: 8 }, options.map((option) => option === settings[key]
                ? UI.Button({ onClick: () => setSettings({ ...settings, [key]: option }) }, UI.Text({ text: option, color: colors.onPrimary }))
                : UI.OutlinedButton({ onClick: () => setSettings({ ...settings, [key]: option }) }, UI.Text({ text: option, inheritStyle: true })))),
        ]);
    }
    function actionButton(label, payload, successMessage, primary = false) {
        const onClick = () => {
            void request(payload).then((response) => {
                if (response?.success)
                    setNotice(successMessage);
                if (payload.action === "export" && response?.result?.text)
                    setExportText(String(response.result.text));
            });
        };
        return primary
            ? UI.Button({ enabled: !busy, onClick }, UI.Text({ text: label, color: colors.onPrimary }))
            : UI.OutlinedButton({ enabled: !busy, onClick }, UI.Text({ text: label, inheritStyle: true }));
    }
    const content = [
        UI.Text({ text: "Reclusive Self-Improvement", style: "headlineMedium", color: colors.onSurface }),
        text("Structured lessons, a real pre-action gate, observed verification, reflection, RSI metrics, refinement proposals, bounded self-tuning, and evals. Observe-only by default. This system never modifies code, permissions, or safety settings."),
    ];
    if (!snapshot) {
        content.push(text(busy ? "Loading lesson ledger..." : "Lesson ledger has not loaded yet."));
        content.push(actionButton("Load", { action: "read" }, "Loaded.", true));
    }
    else {
        const metrics = snapshot.metrics || {};
        const lessons = Array.isArray(snapshot.lessons) ? snapshot.lessons : [];
        const filtered = lessons.filter((lesson) => {
            const query = search.trim().toLowerCase();
            return (statusFilter === "all" || lesson.status === statusFilter) &&
                (scopeFilter === "all" || lesson.scope === scopeFilter) &&
                (!query || `${lesson.title}\n${lesson.rule}\n${(lesson.triggers?.toolNames || []).join(" ")}`.toLowerCase().includes(query));
        });
        const selected = lessons.find((lesson) => lesson.id === selectedId);
        content.push(section("Counts and effectiveness", [
            UI.Row({ fillMaxWidth: true, spacing: 8 }, [7, 30, 0].map((days) => days === windowDays
                ? UI.Button({ onClick: () => { setWindowDays(days); void request({ action: "read", windowDays: days }); } }, UI.Text({ text: days === 0 ? "All time" : `${days} days`, color: colors.onPrimary }))
                : UI.OutlinedButton({ onClick: () => { setWindowDays(days); void request({ action: "read", windowDays: days }); } }, UI.Text({ text: days === 0 ? "All time" : `${days} days`, inheritStyle: true })))),
            text(`Candidates ${metrics.candidates ?? 0}, active ${metrics.active ?? 0}, verified ${metrics.verified ?? 0}, retired ${metrics.retired ?? 0}, stale ${metrics.stale ?? 0}, ineffective ${metrics.ineffective ?? 0}.`, "bodyLarge", colors.onSurface),
            text(`Gate hits ${metrics.gateHits ?? 0}. Verified application rate ${pct(metrics.verifiedRate)}. Violation rate ${pct(metrics.violationRate)}. Candidate promotion rate ${pct(metrics.candidatePromotionRate)}. Stale rate ${pct(metrics.staleRate)}.`),
            text(`Repeat failures per day ${Number(metrics.repeatFailureRate || 0).toFixed(2)}. Latest eval pass rate ${pct(metrics.evalPassRate)}. Tasks observed ${snapshot.taskCount ?? 0}.`),
            UI.Row({ fillMaxWidth: true, spacing: 8 }, [
                actionButton("Run RSI analysis", { action: "analyze" }, "RSI analysis complete. Check candidate revisions and tuning events."),
                actionButton("Rollback last tuning", { action: "rollbackTuning" }, "Latest tuning adjustment rolled back if one existed."),
            ]),
        ]));
        content.push(section("Gate, capture, and promotion", [
            toggle("enabled", "Enable Self-Improvement", "Master opt-in. Off means no capture, no prompt injection, no tool gate, no reflection, and no scheduled eval."),
            choice("gateMode", "Global gate mode", "Observe logs and injects rules. Block only works when blocking is also enabled below.", ["observe", "block"]),
            toggle("blockingEnabled", "Allow blocking", "Off by default. Lesson and package-disable tools are always exempt, so blocking cannot deadlock the disable path."),
            toggle("captureUserCorrections", "Capture user corrections", "Correction-shaped user messages become candidate lessons, never active lessons automatically."),
            toggle("captureToolFailures", "Capture repeated tool failures", "Identical normalized error signatures are deduplicated."),
            toggle("captureProviderErrors", "Capture provider errors", "Provider error messages become failure signatures and candidates at threshold."),
            numberField("captureThreshold", "Capture threshold", "Repeated identical failures needed before a candidate is created."),
            numberField("captureWindowDays", "Capture window days", "Only failures inside this window count toward capture."),
            numberField("promotionThreshold", "Promotion evidence threshold", "Evidence count required for auto-promotion when auto-promotion is enabled."),
            toggle("autoPromote", "Auto-promote candidates", "Off by default. When on, candidates promote only at the evidence threshold."),
            numberField("maxInjectedLessons", "Maximum injected lessons", "Prompt injection cap. The ledger itself has no truncation ceiling."),
            numberField("gateSensitivity", "Gate sensitivity", "Minimum match score from 0 to 1. Lower is broader, higher is narrower."),
            numberField("staleHitThreshold", "Stale hit threshold", "Gate hits with zero verified applications before a lesson is flagged stale."),
            numberField("staleDays", "Stale days", "Failure signature age before it is flagged for review."),
        ]));
        content.push(section("Reflection", [
            text("Reflection costs one model call through the selected Functional Config function each time it runs. It proposes candidate lessons only."),
            toggle("reflectionEnabled", "Enable reflection", "Off by default and never hidden."),
            numberField("reflectionEveryTasks", "Reflect every N assistant tasks", "Task count between reflection runs."),
            choice("reflectionFunctionType", "Reflection Functional Config", "Uses the model bound to this function in Functional Config.", FUNCTION_TYPES),
            numberField("reflectionMaxCandidates", "Maximum reflection candidates", "Candidate lessons proposed per reflection run."),
        ]));
        content.push(section("Recursive self-improvement bounds", [
            toggle("autoRefinementProposals", "Propose refinements automatically", "Repeatedly violated or ineffective lessons produce candidate revisions linked to the original."),
            toggle("autoApplyRefinements", "Auto-apply refinements", "Off by default. When on, only up to the per-lesson bound below. Version history and rollback remain available."),
            numberField("maxAutoRefinementsPerLesson", "Maximum auto refinements per lesson", "Hard bound for automatic revision application."),
            numberField("refinementViolationThreshold", "Refinement violation threshold", "Violations needed before a refinement is proposed."),
            toggle("selfTuningEnabled", "Enable bounded self-tuning", "Off by default. Adjustments stay inside the bounds below, are logged with reasons, and can be rolled back."),
            numberField("captureThresholdMin", "Capture threshold minimum", "Self-tuning lower bound."),
            numberField("captureThresholdMax", "Capture threshold maximum", "Self-tuning upper bound."),
            numberField("promotionThresholdMin", "Promotion threshold minimum", "Self-tuning lower bound."),
            numberField("promotionThresholdMax", "Promotion threshold maximum", "Self-tuning upper bound."),
            numberField("gateSensitivityMin", "Gate sensitivity minimum", "Self-tuning lower bound."),
            numberField("gateSensitivityMax", "Gate sensitivity maximum", "Self-tuning upper bound."),
            numberField("reflectionEveryMin", "Reflection interval minimum", "Self-tuning lower bound."),
            numberField("reflectionEveryMax", "Reflection interval maximum", "Self-tuning upper bound."),
        ]));
        content.push(section("Eval schedule and export", [
            text("Eval runs cost one model call per enabled eval case through the selected Functional Config function. Eval failures create candidate lessons, never direct lesson changes."),
            toggle("evalScheduleEnabled", "Schedule evals", "Checked hourly by the host interval hook. Off by default."),
            numberField("evalIntervalHours", "Eval interval hours", "Minimum hours between scheduled eval runs."),
            choice("evalFunctionType", "Eval Functional Config", "Uses the model bound to this function in Functional Config.", FUNCTION_TYPES),
            toggle("exportIncludeEvidence", "Include evidence in export", "Turn off for a smaller export without evidence summaries."),
            UI.Button({
                modifier: M.fillMaxWidth(), enabled: !busy,
                onClick: () => void request({ action: "saveSettings", settings }).then((response) => {
                    if (response?.success)
                        setNotice("Self-Improvement settings saved.");
                }),
            }, UI.Text({ text: busy ? "Saving..." : "Save all settings", color: colors.onPrimary })),
        ]));
        content.push(section("Lesson ledger", [
            field("Search lessons", search, setSearch),
            UI.Row({ fillMaxWidth: true, spacing: 8 }, ["all", "candidate", "active", "verified", "retired"].map((status) => status === statusFilter
                ? UI.Button({ onClick: () => setStatusFilter(status) }, UI.Text({ text: status, color: colors.onPrimary }))
                : UI.OutlinedButton({ onClick: () => setStatusFilter(status) }, UI.Text({ text: status, inheritStyle: true })))),
            UI.Row({ fillMaxWidth: true, spacing: 8 }, ["all", "task", "system"].map((scope) => scope === scopeFilter
                ? UI.Button({ onClick: () => setScopeFilter(scope) }, UI.Text({ text: scope, color: colors.onPrimary }))
                : UI.OutlinedButton({ onClick: () => setScopeFilter(scope) }, UI.Text({ text: scope, inheritStyle: true })))),
            text(`${filtered.length} of ${lessons.length} lessons shown.`),
            ...filtered.slice(0, 100).map((lesson) => UI.Card({
                fillMaxWidth: true,
                containerColor: colors.surfaceContainer,
                shape: { cornerRadius: 12 },
                border: { color: colors.outlineVariant, width: 1 },
                elevation: 0,
            }, UI.Column({ fillMaxWidth: true, modifier: M.padding(12), spacing: 6 }, [
                UI.Text({ text: lesson.title, style: "titleMedium", color: colors.onSurface }),
                text(lesson.rule),
                text(`${lesson.status}, ${lesson.scope}, ${lesson.source}, enabled ${lesson.enabled ? "yes" : "no"}, gate ${lesson.gateMode}.`),
                text(`Gate hits ${lesson.gateHits}, applied ${lesson.timesApplied}, verified ${lesson.timesAppliedVerified}, violated ${lesson.timesViolated}. Last applied ${dateText(lesson.lastAppliedAt)}.`),
                text(`Verified rate ${pct(lesson.metrics?.verifiedRate)}, violation rate ${pct(lesson.metrics?.violationRate)}, failures before ${lesson.metrics?.failuresBefore ?? 0}, after ${lesson.metrics?.failuresAfter ?? 0}. Flags: ${(lesson.flags || []).join(", ") || "none"}.`),
                text(`Triggers: tools ${(lesson.triggers?.toolNames || []).join(", ") || "none"}; keywords ${(lesson.triggers?.keywords || []).join(", ") || "none"}; always ${lesson.triggers?.always ? "yes" : "no"}.`),
                UI.Row({ fillMaxWidth: true, spacing: 8 }, [
                    UI.OutlinedButton({ onClick: () => { setSelectedId(lesson.id); setEditTitle(lesson.title); setEditRule(lesson.rule); } }, UI.Text({ text: "Evidence and edit", inheritStyle: true })),
                    lesson.status === "candidate"
                        ? actionButton("Promote", { action: "update", id: lesson.id, patch: { status: "active", reason: "Promoted in Self-Improvement UI" } }, "Candidate promoted.")
                        : actionButton("Retire", { action: "update", id: lesson.id, patch: { status: "retired", reason: "Retired in Self-Improvement UI" } }, "Lesson retired."),
                    actionButton(lesson.enabled ? "Disable" : "Enable", { action: "update", id: lesson.id, patch: { enabled: !lesson.enabled, reason: "Enabled state changed in UI" } }, "Lesson enabled state changed."),
                ]),
                ...(lesson.revisionOf ? [UI.Row({ fillMaxWidth: true, spacing: 8 }, [
                        actionButton("Approve revision", { action: "approveRevision", id: lesson.id }, "Revision approved and applied to the original lesson.", true),
                        actionButton("Reject revision", { action: "rejectRevision", id: lesson.id }, "Revision rejected."),
                    ])] : []),
            ]))),
        ]));
        if (selected) {
            content.push(section("Selected lesson evidence and edit", [
                text(`ID ${selected.id}. Created ${dateText(selected.createdAt)}. Updated ${dateText(selected.updatedAt)}. Versions ${(selected.versions || []).length}.`),
                field("Title", editTitle, setEditTitle),
                field("Rule", editRule, setEditRule, true),
                UI.Row({ fillMaxWidth: true, spacing: 8 }, [
                    UI.Button({
                        enabled: !busy,
                        onClick: () => void request({ action: "update", id: selected.id, patch: { title: editTitle, rule: editRule, reason: "Edited in Self-Improvement UI" } })
                            .then((response) => { if (response?.success)
                            setNotice("Lesson saved as a new version."); }),
                    }, UI.Text({ text: "Save edit", color: colors.onPrimary })),
                    actionButton("Delete", { action: "delete", id: selected.id }, "Lesson deleted."),
                    actionButton("Rollback to version 1", { action: "rollback", id: selected.id, version: 1 }, "Lesson rolled back to version 1."),
                ]),
                UI.Text({ text: "Evidence", style: "titleMedium", color: colors.onSurface }),
                ...(selected.evidence || []).map((row) => text(`${dateText(row.at)} ${row.kind}: ${row.summary}`)),
                UI.Text({ text: "Version history", style: "titleMedium", color: colors.onSurface }),
                ...(selected.versions || []).map((row) => text(`Version ${row.version}, ${dateText(row.at)}: ${row.reason}`)),
            ]));
        }
        content.push(section("Create lesson", [
            field("Title", newTitle, setNewTitle),
            field("Rule", newRule, setNewRule, true),
            field("Trigger tools, comma-separated", newTools, setNewTools),
            field("Trigger keywords, comma-separated", newKeywords, setNewKeywords),
            UI.Row({ fillMaxWidth: true, spacing: 8 }, ["task", "system"].map((scope) => scope === newScope
                ? UI.Button({ onClick: () => setNewScope(scope) }, UI.Text({ text: scope, color: colors.onPrimary }))
                : UI.OutlinedButton({ onClick: () => setNewScope(scope) }, UI.Text({ text: scope, inheritStyle: true })))),
            UI.Button({
                enabled: !busy,
                onClick: () => void request({
                    action: "create",
                    input: {
                        title: newTitle, rule: newRule, scope: newScope, source: "manual", status: "candidate",
                        triggers: {
                            toolNames: newTools.split(",").map((row) => row.trim()).filter(Boolean),
                            keywords: newKeywords.split(",").map((row) => row.trim()).filter(Boolean),
                        },
                        evidenceSummary: "Created manually in Self-Improvement UI.",
                    },
                }).then((response) => { if (response?.success)
                    setNotice("Candidate lesson created."); }),
            }, UI.Text({ text: "Create candidate", color: colors.onPrimary })),
        ]));
        content.push(section("Migration, import, and export", [
            text("Paste numbered PREACTION_GATE or MISTAKE_LEARNING rules, or paste a Self-Improvement JSON export. Imported lessons start as candidates. Original worldbook entries are never deleted or modified."),
            field("Import text", importText, setImportText, true),
            UI.Row({ fillMaxWidth: true, spacing: 8 }, [
                UI.Button({
                    enabled: !busy,
                    onClick: () => void request(importText.trim().startsWith("{")
                        ? { action: "importJson", text: importText }
                        : { action: "importText", text: importText, sourceLabel: "paste import" })
                        .then((response) => { if (response?.success)
                        setNotice("Import complete. Review candidates before promoting."); }),
                }, UI.Text({ text: "Import", color: colors.onPrimary })),
                actionButton("Import worldbook gate entries", { action: "importWorldBook" }, "Worldbook import attempted. Read the result in the ledger and notice area."),
                actionButton("Export JSON", { action: "export" }, "Export generated below."),
            ]),
            field("Export JSON", exportText, setExportText, true),
        ]));
        const evalCases = Array.isArray(snapshot.evalCases) ? snapshot.evalCases : [];
        const evalRuns = Array.isArray(snapshot.evalRuns) ? snapshot.evalRuns : [];
        content.push(section("Eval set and pass rate over time", [
            text("Built-in cases can be extended. Runs store model identity or Functional Config identity, config hash, score, and response preview."),
            actionButton("Run eval now", { action: "runEval" }, "Eval run complete.", true),
            ...evalCases.map((row) => UI.Column({ fillMaxWidth: true, spacing: 4 }, [
                UI.Text({ text: `${row.title}${row.builtin ? " (built-in)" : ""}`, style: "titleMedium", color: colors.onSurface }),
                text(row.prompt),
                text(`Expected: ${(row.expectedPatterns || []).join(", ")}. Forbidden: ${(row.forbiddenPatterns || []).join(", ")}.`),
                ...(row.builtin ? [] : [actionButton("Delete eval case", { action: "deleteEval", id: row.id }, "Eval case deleted.")]),
            ])),
            field("New eval title", evalTitle, setEvalTitle),
            field("New eval prompt", evalPrompt, setEvalPrompt, true),
            field("Expected patterns, comma-separated", evalExpected, setEvalExpected),
            field("Forbidden patterns, comma-separated", evalForbidden, setEvalForbidden),
            UI.Button({
                enabled: !busy,
                onClick: () => void request({
                    action: "addEval",
                    input: {
                        title: evalTitle, prompt: evalPrompt,
                        expectedPatterns: evalExpected.split(",").map((row) => row.trim()).filter(Boolean),
                        forbiddenPatterns: evalForbidden.split(",").map((row) => row.trim()).filter(Boolean),
                    },
                }).then((response) => { if (response?.success)
                    setNotice("Eval case added."); }),
            }, UI.Text({ text: "Add eval case", color: colors.onPrimary })),
            UI.Text({ text: "Pass rate history", style: "titleMedium", color: colors.onSurface }),
            ...(evalRuns.length ? evalRuns.map((run) => text(`${dateText(run.at)} ${pct(run.passRate)} (${run.passed}/${run.total}) ${"#".repeat(Math.round(Number(run.passRate || 0) * 20))} ${run.modelIdentity}`)) : [text("No eval runs yet.")]),
        ]));
        const timeline = Array.isArray(snapshot.timeline) ? snapshot.timeline : [];
        const events = Array.isArray(snapshot.events) ? snapshot.events : [];
        content.push(section("Capability growth timeline", [
            ...(timeline.length ? timeline.slice(0, 100).map((row) => text(`${dateText(row.at)} ${row.kind}: ${row.label}`)) : [text("No verified growth recorded yet. Capture and promote a lesson, then verify it in use.")]),
            UI.Text({ text: "Recent gate and RSI events", style: "titleMedium", color: colors.onSurface }),
            ...(events.length ? events.slice(0, 100).map((row) => text(`${dateText(row.at)} ${row.type} ${row.toolName || ""} ${row.outcome}: ${row.detail}`)) : [text("No gate events yet.")]),
        ]));
    }
    if (notice)
        content.push(UI.Text({ text: notice, style: "bodyMedium", color: colors.primary }));
    if (error)
        content.push(UI.Text({ text: error, style: "bodyMedium", color: colors.error }));
    return UI.ScrollArea({ key: "self-improvement-page", modifier: M.fillMaxSize(), thumbVisibility: true }, UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 32) }, UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
