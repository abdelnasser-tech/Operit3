"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SELF_IMPROVEMENT_ROUTE = void 0;
exports.registerToolPkg = registerToolPkg;
const settings_ui_js_1 = __importDefault(require("./settings.ui.js"));
const service_js_1 = require("./service.js");
exports.SELF_IMPROVEMENT_ROUTE = "toolpkg:com.operit.self_improvement:ui:settings";
function availableToolNames(payload) {
    const rows = Array.isArray(payload.availableTools) ? payload.availableTools : [];
    return rows
        .map((row) => {
        if (typeof row === "string")
            return row;
        if (row && typeof row === "object") {
            const record = row;
            return typeof record.name === "string" ? record.name : "";
        }
        return "";
    })
        .filter(Boolean);
}
async function systemPromptHook(event) {
    try {
        const stage = event.eventName || event.event;
        if (stage !== "after_compose_system_prompt")
            return null;
        const payload = event.eventPayload;
        const taskText = [
            typeof payload.rawInput === "string" ? payload.rawInput : "",
            typeof payload.processedInput === "string" ? payload.processedInput : "",
        ].join("\n");
        const injection = await service_js_1.service.promptInjection(taskText, typeof payload.chatId === "string" ? payload.chatId : "", availableToolNames(payload));
        if (!injection)
            return null;
        const current = typeof payload.systemPrompt === "string" ? payload.systemPrompt : "";
        return { systemPrompt: current ? `${current}\n\n${injection}` : injection };
    }
    catch {
        return null;
    }
}
async function toolLifecycleHook(event) {
    try {
        const payload = event.eventPayload;
        const toolName = typeof payload.toolName === "string" ? payload.toolName : "";
        const runtimeContext = payload.runtimeContext && typeof payload.runtimeContext === "object"
            ? payload.runtimeContext
            : {};
        const chatId = typeof runtimeContext.chatId === "string" ? runtimeContext.chatId : "";
        if (event.eventName === "tool_call_intercept") {
            const parameters = payload.parameters && typeof payload.parameters === "object" && !Array.isArray(payload.parameters)
                ? payload.parameters
                : {};
            return service_js_1.service.toolGate(toolName, parameters, chatId);
        }
        if (event.eventName === "tool_execution_result") {
            await service_js_1.service.toolOutcome(toolName, payload.success === true, typeof payload.errorMessage === "string" ? payload.errorMessage : "", chatId);
        }
        else if (event.eventName === "tool_execution_error") {
            await service_js_1.service.toolOutcome(toolName, false, typeof payload.errorMessage === "string" ? payload.errorMessage : "tool execution error", chatId);
        }
        return { action: "allow" };
    }
    catch {
        return { action: "allow" };
    }
}
async function chatMessageHook(event) {
    try {
        const payload = event.eventPayload;
        await service_js_1.service.messagePersisted({
            chatId: typeof payload.chatId === "string" ? payload.chatId : "",
            sender: typeof payload.sender === "string" ? payload.sender : "",
            content: typeof payload.content === "string" ? payload.content : "",
            provider: typeof payload.provider === "string" ? payload.provider : "",
            modelName: typeof payload.modelName === "string" ? payload.modelName : "",
        });
    }
    catch {
        // Capture must never break chat persistence.
    }
}
async function intervalHook() {
    try {
        await service_js_1.service.maybeRunScheduledEval();
    }
    catch {
        // Scheduled eval failures are recorded by runEval when a run starts.
    }
}
async function importWorldBook() {
    const candidates = [
        `${ToolPkg.getConfigDir("com.operit.worldbook")}/entries.json`,
        `${ToolPkg.getConfigDir()}/../com.operit.worldbook/entries.json`,
    ];
    let lastError = "";
    for (const path of candidates) {
        try {
            const exists = await Tools.Files.exists(path);
            if (!exists?.exists)
                continue;
            const file = await Tools.Files.read(path);
            const parsed = JSON.parse(String(file?.content || "[]"));
            if (!Array.isArray(parsed))
                throw new Error("Worldbook entries file is not a JSON array");
            const selected = parsed.filter((row) => {
                if (!row || typeof row !== "object")
                    return false;
                const record = row;
                const name = String(record.name || "");
                return /PREACTION|MISTAKE|SEARCH_OPTIMIZATION|SELF.?IMPROV|LESSON/i.test(name);
            });
            let imported = 0;
            for (const entry of selected) {
                const rows = await service_js_1.service.importText(String(entry.content || ""), `worldbook entry ${String(entry.name || entry.id || "unnamed")}`);
                imported += rows.length;
            }
            return {
                success: true,
                imported,
                entriesRead: selected.length,
                message: selected.length
                    ? `Imported ${imported} candidate lessons from ${selected.length} worldbook entries. Original entries were not deleted or modified.`
                    : "Worldbook entries file was readable, but no PREACTION, MISTAKE, SEARCH_OPTIMIZATION, lesson, or self-improvement entries were found. Use paste import.",
            };
        }
        catch (error) {
            lastError = error instanceof Error ? error.message : String(error);
        }
    }
    return {
        success: false,
        imported: 0,
        message: `Worldbook entries were not readable from this package${lastError ? `: ${lastError}` : ""}. Use paste import. Original entries were not touched.`,
    };
}
async function handleUi(payload) {
    const action = payload.action || "read";
    try {
        let result;
        switch (action) {
            case "read":
                result = await service_js_1.service.snapshot(payload.windowDays ?? 30);
                break;
            case "saveSettings":
                result = await service_js_1.service.saveSettings(payload.settings ?? {});
                break;
            case "create":
                result = await service_js_1.service.createManual(payload.input ?? {});
                break;
            case "update":
                result = await service_js_1.service.updateLesson(String(payload.id || ""), payload.patch ?? {});
                break;
            case "delete":
                result = { deleted: await service_js_1.service.deleteLesson(String(payload.id || "")) };
                break;
            case "importText":
                result = { imported: (await service_js_1.service.importText(String(payload.text || ""), payload.sourceLabel || "paste import")).length };
                break;
            case "importJson":
                result = await service_js_1.service.importJson(String(payload.text || ""));
                break;
            case "importWorldBook":
                result = await importWorldBook();
                break;
            case "export":
                result = { text: await service_js_1.service.exportJson() };
                break;
            case "runEval":
                result = await service_js_1.service.runEval();
                break;
            case "addEval":
                result = await service_js_1.service.addEvalCase(payload.input ?? {});
                break;
            case "deleteEval":
                result = { deleted: await service_js_1.service.deleteEvalCase(String(payload.id || "")) };
                break;
            case "analyze":
                result = await service_js_1.service.analyze();
                break;
            case "approveRevision":
                result = await service_js_1.service.approveRevision(String(payload.id || ""));
                break;
            case "rejectRevision":
                result = await service_js_1.service.rejectRevision(String(payload.id || ""));
                break;
            case "rollback":
                result = await service_js_1.service.rollback(String(payload.id || ""), Number(payload.version || 1));
                break;
            case "rollbackTuning":
                result = await service_js_1.service.rollbackTuning();
                break;
            default: throw new Error(`Unknown Self-Improvement action: ${action}`);
        }
        return {
            success: true,
            result,
            snapshot: await service_js_1.service.snapshot(payload.windowDays ?? 30),
        };
    }
    catch (error) {
        return {
            success: false,
            message: error instanceof Error ? error.message : String(error),
            snapshot: await service_js_1.service.snapshot(payload.windowDays ?? 30).catch(() => null),
        };
    }
}
ToolPkg.ipc.on("self_improvement.ui", handleUi);
function registerToolPkg() {
    ToolPkg.registerUiRoute({
        id: "settings",
        route: exports.SELF_IMPROVEMENT_ROUTE,
        screen: settings_ui_js_1.default,
        runtime: "compose_dsl",
        keepAlive: false,
        title: { zh: "Self-Improvement", en: "Self-Improvement" },
    });
    ToolPkg.registerNavigationEntry({
        id: "self-improvement-settings",
        route: exports.SELF_IMPROVEMENT_ROUTE,
        surface: "main_sidebar_plugins",
        title: { zh: "Self-Improvement", en: "Self-Improvement" },
        icon: "psychology",
        order: 152,
    });
    ToolPkg.registerNavigationEntry({
        id: "self-improvement-toolbox",
        route: exports.SELF_IMPROVEMENT_ROUTE,
        surface: "toolbox",
        title: { zh: "Self-Improvement", en: "Self-Improvement" },
        icon: "psychology",
        order: 152,
    });
    ToolPkg.registerSystemPromptComposeHook({ id: "reclusive-self-improvement-prompt", function: systemPromptHook });
    ToolPkg.registerToolLifecycleHook({ id: "reclusive-self-improvement-gate", function: toolLifecycleHook });
    ToolPkg.registerChatMessageHook({ id: "reclusive-self-improvement-capture", function: chatMessageHook });
    ToolPkg.registerHostEventHook({
        id: "reclusive-self-improvement-eval-interval",
        source: "interval",
        trigger: { kind: "interval", intervalMs: 3600000 },
        function: intervalHook,
    });
    return true;
}
