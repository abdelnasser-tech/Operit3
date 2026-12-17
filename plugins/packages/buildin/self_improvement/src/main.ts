import selfImprovementScreen from "./settings.ui.js";
import { service } from "./service.js";

export const SELF_IMPROVEMENT_ROUTE = "toolpkg:com.operit.self_improvement:ui:settings";

function availableToolNames(payload: Record<string, unknown>): string[] {
  const rows = Array.isArray(payload.availableTools) ? payload.availableTools : [];
  return rows
    .map((row) => {
      if (typeof row === "string") return row;
      if (row && typeof row === "object") {
        const record = row as Record<string, unknown>;
        return typeof record.name === "string" ? record.name : "";
      }
      return "";
    })
    .filter(Boolean);
}

async function systemPromptHook(event: ToolPkg.SystemPromptComposeHookEvent) {
  try {
    const stage = event.eventName || event.event;
    if (stage !== "after_compose_system_prompt") return null;
    const payload = event.eventPayload as unknown as Record<string, unknown>;
    const taskText = [
      typeof payload.rawInput === "string" ? payload.rawInput : "",
      typeof payload.processedInput === "string" ? payload.processedInput : "",
    ].join("\n");
    const injection = await service.promptInjection(
      taskText,
      typeof payload.chatId === "string" ? payload.chatId : "",
      availableToolNames(payload),
    );
    if (!injection) return null;
    const current = typeof payload.systemPrompt === "string" ? payload.systemPrompt : "";
    return { systemPrompt: current ? `${current}\n\n${injection}` : injection };
  } catch {
    return null;
  }
}

async function toolLifecycleHook(event: ToolPkg.ToolLifecycleHookEvent) {
  try {
    const payload = event.eventPayload as unknown as Record<string, unknown>;
    const toolName = typeof payload.toolName === "string" ? payload.toolName : "";
    const runtimeContext = payload.runtimeContext && typeof payload.runtimeContext === "object"
      ? payload.runtimeContext as Record<string, unknown>
      : {};
    const chatId = typeof runtimeContext.chatId === "string" ? runtimeContext.chatId : "";
    if (event.eventName === "tool_call_intercept") {
      const parameters = payload.parameters && typeof payload.parameters === "object" && !Array.isArray(payload.parameters)
        ? payload.parameters as Record<string, unknown>
        : {};
      return service.toolGate(toolName, parameters, chatId);
    }
    if (event.eventName === "tool_execution_result") {
      await service.toolOutcome(
        toolName,
        payload.success === true,
        typeof payload.errorMessage === "string" ? payload.errorMessage : "",
        chatId,
      );
    } else if (event.eventName === "tool_execution_error") {
      await service.toolOutcome(
        toolName,
        false,
        typeof payload.errorMessage === "string" ? payload.errorMessage : "tool execution error",
        chatId,
      );
    }
    return { action: "allow" as const };
  } catch {
    return { action: "allow" as const };
  }
}

async function chatMessageHook(event: ToolPkg.ChatMessageHookEvent) {
  try {
    const payload = event.eventPayload as unknown as Record<string, unknown>;
    await service.messagePersisted({
      chatId: typeof payload.chatId === "string" ? payload.chatId : "",
      sender: typeof payload.sender === "string" ? payload.sender : "",
      content: typeof payload.content === "string" ? payload.content : "",
      provider: typeof payload.provider === "string" ? payload.provider : "",
      modelName: typeof payload.modelName === "string" ? payload.modelName : "",
    });
  } catch {
    // Capture must never break chat persistence.
  }
}

async function intervalHook() {
  try {
    await service.maybeRunScheduledEval();
  } catch {
    // Scheduled eval failures are recorded by runEval when a run starts.
  }
}

async function importWorldBook(): Promise<Record<string, unknown>> {
  const candidates = [
    `${ToolPkg.getConfigDir("com.operit.worldbook")}/entries.json`,
    `${ToolPkg.getConfigDir()}/../com.operit.worldbook/entries.json`,
  ];
  let lastError = "";
  for (const path of candidates) {
    try {
      const exists = await Tools.Files.exists(path);
      if (!exists?.exists) continue;
      const file = await Tools.Files.read(path);
      const parsed = JSON.parse(String(file?.content || "[]")) as unknown;
      if (!Array.isArray(parsed)) throw new Error("Worldbook entries file is not a JSON array");
      const selected = parsed.filter((row) => {
        if (!row || typeof row !== "object") return false;
        const record = row as Record<string, unknown>;
        const name = String(record.name || "");
        return /PREACTION|MISTAKE|SEARCH_OPTIMIZATION|SELF.?IMPROV|LESSON/i.test(name);
      }) as Array<Record<string, unknown>>;
      let imported = 0;
      for (const entry of selected) {
        const rows = await service.importText(
          String(entry.content || ""),
          `worldbook entry ${String(entry.name || entry.id || "unnamed")}`,
        );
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
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
  }
  return {
    success: false,
    imported: 0,
    message: `Worldbook entries were not readable from this package${lastError ? `: ${lastError}` : ""}. Use paste import. Original entries were not touched.`,
  };
}

interface UiPayload {
  action?: string;
  windowDays?: number;
  settings?: Record<string, unknown>;
  id?: string;
  patch?: Record<string, unknown>;
  input?: Record<string, unknown>;
  text?: string;
  sourceLabel?: string;
  version?: number;
}

async function handleUi(payload: UiPayload): Promise<Record<string, unknown>> {
  const action = payload.action || "read";
  try {
    let result: unknown;
    switch (action) {
      case "read": result = await service.snapshot(payload.windowDays ?? 30); break;
      case "saveSettings": result = await service.saveSettings(payload.settings ?? {}); break;
      case "create": result = await service.createManual(payload.input ?? {}); break;
      case "update": result = await service.updateLesson(String(payload.id || ""), payload.patch ?? {}); break;
      case "delete": result = { deleted: await service.deleteLesson(String(payload.id || "")) }; break;
      case "importText": result = { imported: (await service.importText(String(payload.text || ""), payload.sourceLabel || "paste import")).length }; break;
      case "importJson": result = await service.importJson(String(payload.text || "")); break;
      case "importWorldBook": result = await importWorldBook(); break;
      case "export": result = { text: await service.exportJson() }; break;
      case "runEval": result = await service.runEval(); break;
      case "addEval": result = await service.addEvalCase(payload.input ?? {}); break;
      case "deleteEval": result = { deleted: await service.deleteEvalCase(String(payload.id || "")) }; break;
      case "analyze": result = await service.analyze(); break;
      case "approveRevision": result = await service.approveRevision(String(payload.id || "")); break;
      case "rejectRevision": result = await service.rejectRevision(String(payload.id || "")); break;
      case "rollback": result = await service.rollback(String(payload.id || ""), Number(payload.version || 1)); break;
      case "rollbackTuning": result = await service.rollbackTuning(); break;
      default: throw new Error(`Unknown Self-Improvement action: ${action}`);
    }
    return {
      success: true,
      result,
      snapshot: await service.snapshot(payload.windowDays ?? 30),
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : String(error),
      snapshot: await service.snapshot(payload.windowDays ?? 30).catch(() => null),
    };
  }
}

ToolPkg.ipc.on("self_improvement.ui", handleUi);

export function registerToolPkg(): boolean {
  ToolPkg.registerUiRoute({
    id: "settings",
    route: SELF_IMPROVEMENT_ROUTE,
    screen: selfImprovementScreen,
    runtime: "compose_dsl",
    keepAlive: false,
    title: { zh: "Self-Improvement", en: "Self-Improvement" },
  });
  ToolPkg.registerNavigationEntry({
    id: "self-improvement-settings",
    route: SELF_IMPROVEMENT_ROUTE,
    surface: "main_sidebar_plugins",
    title: { zh: "Self-Improvement", en: "Self-Improvement" },
    icon: "psychology",
    order: 152,
  });
  ToolPkg.registerNavigationEntry({
    id: "self-improvement-toolbox",
    route: SELF_IMPROVEMENT_ROUTE,
    surface: "toolbox",
    title: { zh: "Self-Improvement", en: "Self-Improvement" },
    icon: "psychology",
    order: 152,
  });
  ToolPkg.registerSystemPromptComposeHook({ id: "reclusive-self-improvement-prompt", function: systemPromptHook });
  ToolPkg.registerToolLifecycleHook({ id: "reclusive-self-improvement-gate", function: toolLifecycleHook });
  ToolPkg.registerChatMessageHook({ id: "reclusive-self-improvement-capture", function: chatMessageHook });
  ToolPkg.registerHostEventHook<ToolPkg.JsonObject>({
    id: "reclusive-self-improvement-eval-interval",
    source: "interval",
    trigger: { kind: "interval", intervalMs: 3600000 },
    function: intervalHook,
  });
  return true;
}
