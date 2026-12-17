import { config, join, memoryPath, type Binding, type CodingSettings } from "./config";
import { generateRepoMap, hostDeps, refreshIndex, summarizeIndex } from "./repomap";

export interface CodingContext {
    content: string;
    position: "prepend" | "append";
    includeCurrentTime: boolean;
}

function scopeLines(value: string): string[] {
    return value.split("\n").map((line) => line.trim()).filter((line) => line !== "");
}

/**
 * Instruction sections for verification and file scope. These are prompt
 * instructions to the model, not a sandbox: the settings screen says so, and
 * tool permissions remain the enforcement layer.
 */
export function verificationAndScopeSections(settings: CodingSettings): string[] {
    const sections: string[] = [];
    if (settings.verificationEnabled) {
        const lines = ["Verification requirements for this project:"];
        if (settings.checkCommand.trim() !== "") {
            lines.push(`- Run this check command before reporting completion: ${settings.checkCommand.trim()}`);
            lines.push(`- Give the check up to ${settings.checkTimeoutSeconds} seconds. If it times out, report the timeout instead of claiming it passed.`);
        } else {
            lines.push("- Run the smallest relevant existing check before reporting completion and report its actual result.");
        }
        if (settings.maxFailedVerifications > 0) {
            lines.push(`- After ${settings.maxFailedVerifications} failed verification attempts on the same problem, stop, report what failed, and ask instead of retrying the same approach.`);
        }
        sections.push(lines.join("\n"));
    }
    if (settings.diffReviewEnabled) {
        sections.push("Before reporting completion, review your own diff for unrelated changes, leftover debug code, and files changed outside the requested scope. Revert anything that does not serve the task.");
    }
    const allowlist = scopeLines(settings.fileScopeAllowlist);
    if (allowlist.length > 0) {
        sections.push("File scope allowlist. Only create or modify files matching these paths or patterns, and ask before touching anything else:\n"
            + allowlist.map((line) => `- ${line}`).join("\n"));
    }
    const denylist = scopeLines(settings.fileScopeDenylist);
    if (denylist.length > 0) {
        sections.push("File scope denylist. Never create or modify files matching these paths or patterns:\n"
            + denylist.map((line) => `- ${line}`).join("\n"));
    }
    return sections;
}

/**
 * Git attribution and required check instructions. The git_commit tool
 * enforces the trailer; terminal git commands are not intercepted, and
 * this section says so instead of implying full coverage.
 */
export function gitSection(settings: CodingSettings): string {
    const lines = ["Git attribution and required checks:"];
    if (settings.gitAttributionEnabled) {
        const trailer = settings.gitAttributionTrailer.split("{agent}").join(settings.gitAttributionAgentName);
        lines.push(`- Create agent commits with the git_commit tool, not shell git commit. It appends this attribution trailer exactly once: ${trailer}`);
        lines.push(`- Merge commits via git_merge ${settings.gitAttributionIncludeMerge ? "get" : "do not get"} the trailer per settings, amend ${settings.gitAttributionIncludeAmend ? "adds" : "does not add"} it per settings. Only pass include_trailer when the user explicitly chose it for that call. Never rewrite user commits to add attribution.`);
    } else {
        lines.push("- Git attribution trailers are off in Coding Suite settings. Use git_commit and git_merge anyway so the choice stays recorded, and do not add trailers by hand or pass include_trailer unless the user explicitly chose it for that call.");
    }
    lines.push("- Shell git commands in a terminal are not intercepted, so a shell commit would miss the trailer and the check record. Prefer git_commit.");
    if (settings.requiredChecksEnabled) {
        lines.push(`- Required commit checks are on. Before reporting delivery complete, and before a subagent handoff is treated as done, run run_delivery_checks. Timeout is ${settings.requiredCheckTimeoutSeconds === 0 ? "off, checks may run without a time limit" : settings.requiredCheckTimeoutSeconds + " seconds per command"}.`);
        lines.push("- A blocked result means delivery is not complete: fix the failure and rerun. Only override when the user explicitly says to, passing user_override=true with their reason. Never claim checks passed when the result says blocked or not_configured, report the recorded state.");
    } else {
        lines.push("- Required commit checks are off in Coding Suite settings. run_delivery_checks records not_configured instead of silently skipping, report that state honestly if asked.");
    }
    return lines.join("\n");
}

/** Refreshes project context in the main runtime, including edits made since the last request. */
export async function composeContext(request: { binding: Binding }): Promise<CodingContext> {
    const settings = await config();
    const sections: string[] = [];
    const override = settings.projectPromptOverrides[request.binding.workspace ?? ""]
        ?? settings.projectPromptOverrides[request.binding.base];
    const prompt = override !== undefined && override.trim() !== "" ? override : settings.prompt;
    if (prompt.trim() !== "") sections.push(prompt);
    sections.push(...verificationAndScopeSections(settings));
    sections.push(gitSection(settings));
    if (settings.agentsMdEnabled && request.binding.workspace !== null) {
        const path = join(request.binding.workspace, settings.agentsMdPath);
        const file = await Tools.Files.exists(path);
        if (file.exists) {
            if (file.isDirectory) throw new Error(`Workspace ${settings.agentsMdPath} must be a file`);
            let content = (await Tools.Files.read(path)).content;
            if (settings.agentsMdMaxChars > 0 && content.length > settings.agentsMdMaxChars) {
                content = content.slice(0, settings.agentsMdMaxChars)
                    + `\n[Project instructions truncated at ${settings.agentsMdMaxChars} characters by Coding Suite settings. Read ${path} directly for the rest.]`;
            }
            sections.push("Project instructions (" + path + "):\n" + content);
        }
    }
    if (settings.memoryEnabled) {
        const path = memoryPath(request.binding, settings.memoryPathLeaf);
        const file = await Tools.Files.exists(path);
        if (file.exists) {
            if (file.isDirectory) throw new Error("Project timeline must be a file");
            if (settings.memoryAutoLoad) {
                const content = (await Tools.Files.read(path)).content;
                const tail = content.length > settings.memoryAutoLoadMaxChars
                    ? "[Earlier project timeline omitted by Coding Suite settings. Search the file for older entries.]\n"
                        + content.slice(-settings.memoryAutoLoadMaxChars)
                    : content;
                sections.push("Project timeline (" + path + "), most recent entries:\n" + tail
                    + "\nVerify current facts before relying on these summaries, and do not overwrite past entries.");
            } else {
                sections.push("Project timeline: " + path
                    + "\nThe background worker appends dated summaries here."
                    + " Search it with grep/rg only when historical context is relevant; read matching sections and verify current facts. Do not load the whole file by default or overwrite past entries.");
            }
        }
    }
    if (settings.repoMapEnabled && request.binding.workspace !== null) {
        sections.push(await repoMapSection(request.binding.workspace, settings));
    }
    return {
        content: sections.filter((section) => section !== "").join("\n\n"),
        position: settings.promptPosition,
        includeCurrentTime: settings.includeCurrentTime,
    };
}

/**
 * Workspace code index section. The index refreshes incrementally on every
 * prompt compose, so edits since the last request are reflected. Symbols
 * are regex-extracted declarations, not an AST, and the section says so.
 * A failure never blocks the prompt, it is reported in one line instead.
 */
async function repoMapSection(workspace: string, settings: CodingSettings): Promise<string> {
    try {
        const { index } = await refreshIndex(hostDeps(), workspace, settings);
        const summary = summarizeIndex(index);
        if (summary.files === 0) return "";
        const maxChars = settings.repoMapMaxTokens > 0 ? settings.repoMapMaxTokens * 4 : 0;
        const map = generateRepoMap(index, maxChars);
        const notes = [
            `Workspace code index (repo map) for ${workspace}: ${summary.files} files, ${summary.symbols} symbols, updated ${new Date(summary.updatedAt).toISOString()}.`,
            "Symbols are regex-extracted declarations, not a full AST. Verify a definition by reading the file before relying on it.",
            "Use the search_symbol tool for definitions, references, and approximate callers and callees instead of searching the whole tree.",
        ];
        if (summary.truncatedByLimit) {
            notes.push(`Only the first ${summary.files} of ${summary.totalFilesSeen} indexable files are indexed, the repo map max files setting in Coding Suite controls this.`);
        }
        if (summary.skippedLargeFiles > 0) {
            notes.push(`${summary.skippedLargeFiles} files were skipped for exceeding the repo map max file characters setting.`);
        }
        return notes.join("\n") + "\n\n" + map;
    } catch (error) {
        return "Workspace code index (repo map) could not be built for " + workspace + ": "
            + (error instanceof Error ? error.message : String(error))
            + ". Use grep_code and file reads for code navigation in this workspace.";
    }
}

/** Adds fresh coding instructions to the same system prompt used by character cards. */
export async function onCodingPrompt(event: ToolPkg.SystemPromptComposeHookEvent): Promise<ToolPkg.PromptHookObjectResult | null> {
    const payload = event.eventPayload;
    if (payload.stage !== "compose_system_prompt_sections" || payload.promptFunctionType !== "CHAT" || !payload.chatId) return null;
    if (typeof payload.systemPrompt !== "string") throw new Error("Coding Suite requires the composed system prompt");
    const binding = promptBinding(payload.metadata);
    const context = await ToolPkg.ipc.call<{ binding: Binding }, CodingContext>("coding.context", { binding }, { targetRuntime: "main" });
    if (context.content === "") return null;
    return {
        systemPrompt: context.position === "append"
            ? payload.systemPrompt + "\n\n" + context.content
            : context.content + "\n\n" + payload.systemPrompt
    };
}

/** Records the memory destination without changing the persisted model input. */
export async function onCodingBinding(event: ToolPkg.PromptFinalizeHookEvent): Promise<ToolPkg.PromptHookObjectResult | null> {
    const payload = event.eventPayload;
    if (payload.stage !== "before_send_to_model" || payload.promptFunctionType !== "CHAT" || !payload.chatId) return null;
    const binding = promptBinding(payload.metadata);
    await ToolPkg.ipc.call("coding.binding", { chatId: payload.chatId, binding }, { targetRuntime: "main" });
    if (!payload.processedInput) return null;
    const flags = await ToolPkg.ipc.call<Record<string, never>, { includeCurrentTime: boolean }>(
        "coding.settings.flags", {}, { targetRuntime: "main" });
    if (!flags.includeCurrentTime) return null;
    return { processedInput: `${payload.processedInput}\n\n[Supplementary information] Current time ${new Date().toISOString()}` };
}

/** Persists the executing conversation's authoritative destination in the main runtime. */
export async function recordBinding(request: { chatId: string; binding: Binding }): Promise<void> {
    const settings = await config();
    const previous = settings.bindings[request.chatId];
    if (previous?.base !== request.binding.base || previous?.workspace !== request.binding.workspace) {
        settings.bindings = { ...settings.bindings, [request.chatId]: request.binding };
        await PluginConfig.flush(settings);
    }
}

/** Resolves coding context from the same Host-owned roots used by file tools. */
function promptBinding(metadata: ToolPkg.HookMetadata | undefined): Binding {
    const workspace = metadata?.workspacePath;
    const output = metadata?.outputPath;
    if (workspace !== null && workspace !== undefined && (typeof workspace !== "string" || workspace === "")) throw new Error("Invalid workspace VFS path");
    return typeof workspace === "string" ? { base: workspace, workspace }
        : { base: requireOutputPath(output), workspace: null };
}

/** Requires the host's actual conversation output binding when no workspace is selected. */
function requireOutputPath(value: unknown): string {
    if (typeof value !== "string" || value === "") throw new Error("Coding Suite requires the host conversation output path");
    return value;
}
