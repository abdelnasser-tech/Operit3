import screen from "./settings.ui.js";
import { config, DEFAULT_PROMPT, DEFAULT_SETTINGS, normalizeSettings, validateSettings, type CodingSettings } from "./config";
import { composeContext, recordBinding, onCodingPrompt, onCodingBinding } from "./prompt";
import { enqueueMemory, runMemoryJob, retryMemoryJobs } from "./memory";
import { clearIndexes, hostDeps, listIndexSummaries, refreshIndex, type IndexSummary } from "./repomap";
import { projectInstructionsApi, projectInstructionsRequest } from "./project_instructions";
import { handoffCheck } from "./git_service";

export { onCodingPrompt, onCodingBinding } from "./prompt";

ToolPkg.ipc.on("coding.context", composeContext);
ToolPkg.ipc.on("coding.binding", recordBinding);
ToolPkg.ipc.on("coding.memory.enqueue", enqueueMemory);
ToolPkg.ipc.on("coding.memory.tick", runMemoryJob);
ToolPkg.ipc.on("coding.settings", settingsRequest);
ToolPkg.ipc.on("coding.settings.flags", settingsFlags);
ToolPkg.ipc.on("coding.project_instructions", projectInstructionsRequest);
ToolPkg.ipc.on("coding.required_checks", handoffCheck);

export interface CodingSettingsSnapshot extends CodingSettings {
    pending: number;
    errors: (string | null)[];
    defaultPrompt: string;
    repoMapIndexes: IndexSummary[];
}

/** Small flags read on the send path without loading the whole snapshot. */
export async function settingsFlags(): Promise<{ includeCurrentTime: boolean }> {
    const settings = await config();
    return { includeCurrentTime: settings.includeCurrentTime };
}

/**
 * Reads and edits Coding Suite settings independently from character-card
 * configuration. Save validates every field and range before writing.
 * Reset restores defaults while preserving chat bindings and the durable
 * memory queue, so no queued summary is lost.
 */
export async function settingsRequest(request: {
    action: "read" | "save" | "retry" | "reset" | "repoMapRebuild" | "repoMapClear";
    settings?: CodingSettings;
    prompt?: string;
    memoryEnabled?: boolean;
    workspace?: string;
}): Promise<CodingSettingsSnapshot> {
    const settings = await config();
    if (request.action === "save") {
        // Older settings screens sent only prompt and memoryEnabled. Accept
        // that shape by merging over current settings, never resetting the
        // newer fields they do not know about.
        const candidate = request.settings ?? {
            ...normalizeSettings(settings),
            prompt: request.prompt,
            memoryEnabled: request.memoryEnabled,
        };
        Object.assign(settings, validateSettings(candidate));
        await PluginConfig.flush(settings);
    } else if (request.action === "reset") {
        Object.assign(settings, { ...DEFAULT_SETTINGS, projectPromptOverrides: {} });
        await PluginConfig.flush(settings);
    } else if (request.action === "retry") await retryMemoryJobs();
    else if (request.action === "repoMapRebuild") {
        const deps = hostDeps();
        const known = new Set<string>();
        if (request.workspace) known.add(request.workspace);
        for (const summary of await listIndexSummaries(deps)) known.add(summary.workspace);
        for (const binding of Object.values(settings.bindings ?? {})) {
            if (binding.workspace) known.add(binding.workspace);
        }
        for (const workspace of known) {
            await refreshIndex(deps, workspace, normalizeSettings(settings), true);
        }
    } else if (request.action === "repoMapClear") {
        await clearIndexes(hostDeps(), request.workspace);
    }
    else if (request.action !== "read") throw new Error("Unknown coding settings action");
    const fresh = await config();
    return { ...normalizeSettings(fresh), pending: fresh.jobs.length,
        errors: fresh.jobs.filter(job => job.error !== null).map(job => job.error),
        defaultPrompt: DEFAULT_PROMPT,
        repoMapIndexes: await listIndexSummaries(hostDeps()) };
}

/** Enqueues persisted assistant replies through the single main-runtime storage owner. */
export async function onCodingMessage(event: ToolPkg.ChatMessageHookEvent): Promise<void> {
    if (event.eventName !== "message_persisted") return;
    await ToolPkg.ipc.call("coding.memory.enqueue", event.eventPayload, { targetRuntime: "main" });
}

/** Runs the background worker through the same single owner used by prompt and UI requests. */
export async function onCodingClock(): Promise<void> {
    await ToolPkg.ipc.call("coding.memory.tick", {}, { targetRuntime: "main" });
}

/** Registers a coding environment that runs alongside character cards. */
export function registerToolPkg(): boolean {
    // Dependency action: dependent packages list, read, and save project
    // instructions through the same conflict-checked path as settings.
    ToolPkg.registerApi({ name: "project.instructions", function: projectInstructionsApi });
    ToolPkg.registerSystemPromptComposeHook({ id: "coding-prompt", function: onCodingPrompt });
    ToolPkg.registerPromptFinalizeHook({ id: "coding-binding", function: onCodingBinding });
    ToolPkg.registerChatMessageHook({ id: "coding-memory-enqueue", function: onCodingMessage });
    ToolPkg.registerHostEventHook({ id: "coding-memory-worker", source: "interval", trigger: { kind: "interval", intervalMs: 60000 }, function: onCodingClock });
    const route = "toolpkg:com.operit.coding_suite:ui:settings";
    const title = { zh: "Coding Suite", en: "Coding Suite" };
    ToolPkg.registerUiRoute({ id: "settings", route, title, runtime: "compose_dsl", screen });
    ToolPkg.registerNavigationEntry({ id: "coding-settings", route, title, surface: "toolbox", icon: "Code", order: 160 });
    ToolPkg.registerNavigationEntry({ id: "coding-settings-sidebar", route, title, surface: "main_sidebar_plugins", icon: "Code", order: 160 });
    return true;
}
