import { config, normalizeSettings, type CodingSettings } from "./config";
import {
    applyOverride, buildCommitPlan, buildMergePlan, commandsForWorkspace, formatTrailer,
    handoffAllowed, hostExec, hostRunShell, runRequiredChecks, trailerWouldApply,
    type CheckRun, type CommitRequest, type MergeRequest, type TrailerOptions,
} from "./git_checks";

/** Trailer options from the current Coding Suite settings. */
export function trailerOptions(settings: CodingSettings): TrailerOptions {
    return {
        enabled: settings.gitAttributionEnabled,
        format: settings.gitAttributionTrailer,
        agentName: settings.gitAttributionAgentName,
        includeMerge: settings.gitAttributionIncludeMerge,
        includeAmend: settings.gitAttributionIncludeAmend,
    };
}

/** Persists the latest check run per workspace with the settings store. */
async function recordRun(run: CheckRun): Promise<CheckRun> {
    const settings = await config();
    const runs = (settings.checkRuns ?? {}) as Record<string, CheckRun>;
    settings.checkRuns = { ...runs, [run.workspace]: run };
    await PluginConfig.flush(settings);
    return run;
}

/** Returns the last recorded check run for a workspace, if any. */
export async function lastCheckRun(workspace: string): Promise<CheckRun | null> {
    const settings = await config();
    const runs = (settings.checkRuns ?? {}) as Record<string, CheckRun>;
    return runs[workspace] ?? null;
}

/**
 * Runs the required checks for one workspace and records the result.
 * When required checks are off, or no commands are configured, the run is
 * recorded as not_configured with the reason, never silently skipped.
 * An explicit user override with a reason turns a blocked run into an
 * overridden run; the failure record stays attached.
 */
export async function runChecksForWorkspace(
    workspace: string, source: string,
    override?: { userOverride: boolean; reason: string },
): Promise<CheckRun> {
    const settings = normalizeSettings(await config());
    if (!settings.requiredChecksEnabled) {
        return recordRun({
            workspace, status: "not_configured", commands: [], results: [],
            timeoutSeconds: settings.requiredCheckTimeoutSeconds,
            startedAt: Date.now(), finishedAt: Date.now(),
            reason: "Required commit checks are turned off in Coding Suite settings, so no checks ran. This is recorded, not silently skipped.",
            overrideReason: null, source,
        });
    }
    const commands = commandsForWorkspace(
        settings.requiredChecksPerWorkspace, settings.requiredChecksDefault, workspace);
    let run = await runRequiredChecks(
        hostRunShell, workspace, commands, settings.requiredCheckTimeoutSeconds, source);
    if (override !== undefined && run.status === "blocked") {
        run = applyOverride(run, override.userOverride, override.reason);
    }
    return recordRun(run);
}

/**
 * Subagent handoff check entry point, called over IPC by the subagents
 * package before a completed subagent result is handed to its parent.
 * The workspace comes from the chat binding recorded for the parent or
 * the child chat. No bound workspace is recorded as not_configured with
 * the reason, so the handoff note can state it plainly.
 */
export async function handoffCheck(request: {
    parentChatId?: string; agentChatId?: string;
}): Promise<{ status: string; detail: string; run: CheckRun | null }> {
    const settings = await config();
    const bindings = settings.bindings ?? {};
    const binding = (request.parentChatId ? bindings[request.parentChatId] : undefined)
        ?? (request.agentChatId ? bindings[request.agentChatId] : undefined);
    const workspace = binding?.workspace ?? null;
    if (workspace === null) {
        return {
            status: "not_configured",
            detail: "No workspace is bound to the parent or subagent chat, so required checks could not run. Recorded, not silently skipped.",
            run: null,
        };
    }
    const run = await runChecksForWorkspace(workspace, "subagent handoff");
    return {
        status: run.status,
        detail: run.status === "passed"
            ? `Required checks passed for ${workspace}: ${run.commands.join("; ")}`
            : run.reason,
        run,
    };
}

/** Runs one git argv command in a workspace and throws with diagnostics. */
async function git(workspace: string, args: string[]): Promise<string> {
    const result = await hostExec(workspace, "git", args);
    if (result.exitCode !== 0) {
        throw new Error(`git ${args[0]} exited with status ${result.exitCode}: ${(result.stderr || result.stdout).trim()}`);
    }
    return result.stdout;
}

/** Working tree status for the agent, plain porcelain plus branch. */
export async function gitStatus(workspace: string): Promise<{ branch: string; status: string; clean: boolean }> {
    const branch = (await git(workspace, ["rev-parse", "--abbrev-ref", "HEAD"])).trim();
    const status = await git(workspace, ["status", "--porcelain=v1", "-uall"]);
    return { branch, status, clean: status.trim() === "" };
}

/**
 * Creates one agent commit through git argv calls, applying the
 * attribution trailer per settings. Never rewrites existing commits:
 * amend is the only history-touching mode, it keeps the original author,
 * and it only adds the trailer when explicitly chosen. Returns the new
 * commit id read back from HEAD and the exact final message.
 */
export async function gitCommit(workspace: string, request: CommitRequest): Promise<{
    commit: string; message: string; trailerApplied: boolean; trailer: string | null;
}> {
    const settings = normalizeSettings(await config());
    const options = trailerOptions(settings);
    const needsExisting = request.amend === true && request.message.trim() === ""
        && trailerWouldApply("amend", options, request.includeTrailer);
    const existingMessage = needsExisting
        ? await git(workspace, ["log", "-1", "--format=%B", "HEAD"]) : undefined;
    const plan = buildCommitPlan({ ...request, existingMessage }, options);
    if (plan.addArgs !== null) await git(workspace, plan.addArgs);
    await git(workspace, plan.commitArgs);
    const commit = (await git(workspace, ["rev-parse", "HEAD"])).trim();
    const message = await git(workspace, ["log", "-1", "--format=%B", "HEAD"]);
    return {
        commit, message: message.replace(/\s+$/, ""),
        trailerApplied: plan.trailerApplied,
        trailer: plan.trailerApplied ? formatTrailer(options.format, options.agentName) : null,
    };
}

/**
 * Merges one ref into HEAD through git argv calls. The attribution
 * trailer is added only when the merge setting or the explicit per-call
 * choice says so, and then a merge commit is forced so the trailer has
 * a commit to live on. A conflict throws with git diagnostics and
 * leaves the merge in progress, stated in the error. Returns the new
 * HEAD read back and its exact message.
 */
export async function gitMerge(workspace: string, request: MergeRequest): Promise<{
    commit: string; message: string; trailerApplied: boolean; trailer: string | null;
    noFastForward: boolean;
}> {
    const settings = normalizeSettings(await config());
    const options = trailerOptions(settings);
    const plan = buildMergePlan(request, options);
    try {
        await git(workspace, plan.mergeArgs);
    } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(detail + " The merge may be left in progress with conflicts to resolve, check git_status before retrying.");
    }
    const commit = (await git(workspace, ["rev-parse", "HEAD"])).trim();
    const message = await git(workspace, ["log", "-1", "--format=%B", "HEAD"]);
    return {
        commit, message: message.replace(/\s+$/, ""),
        trailerApplied: plan.trailerApplied,
        trailer: plan.trailerApplied ? formatTrailer(options.format, options.agentName) : null,
        noFastForward: plan.noFastForward,
    };
}

export { handoffAllowed };
