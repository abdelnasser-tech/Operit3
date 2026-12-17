/* METADATA
{
    "api_version": "2.0.0",
    "name": "git_tools",
    "display_name": { "en": "Git Tools" },
    "description": {
        "en": "Attributed Git tools and required commit checks. git_commit creates agent commits with the Coding Suite attribution trailer setting applied, never rewriting user commits. git_merge merges a ref and adds the trailer only when the merge setting or an explicit per-call choice says so. run_delivery_checks runs the required check commands configured per workspace in Coding Suite settings and records every command and exit status; a failure blocks delivery until the checks pass or the user explicitly overrides with a reason. Shell git commands in a terminal are not intercepted by these tools."
    },
    "category": "Developer",
    "tools": [
        {
            "name": "git_status",
            "description": { "en": "Show the current branch and porcelain working tree status of a workspace repository." },
            "parameters": [
                { "name": "workspace", "description": { "en": "Workspace path. Defaults to the workspace bound to the most recent chat." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "git_commit",
            "description": { "en": "Create one agent commit. The Coding Suite attribution trailer (default on, format editable in settings) is appended to the message exactly once. Existing user commits are never rewritten. Amend keeps the original author and only adds the trailer when the settings or include_trailer explicitly choose it, including amend with an empty message. Use git_merge for merges. Stage paths first with paths, or all=true for git add -A, or commit what is already staged when neither is given. Only commit when the user asked for a commit or the task requires delivery by commit." },
            "parameters": [
                { "name": "message", "description": { "en": "Commit message. May be empty only with amend=true to keep the existing message." }, "type": "string", "required": true },
                { "name": "workspace", "description": { "en": "Workspace path. Defaults to the workspace bound to the most recent chat." }, "type": "string", "required": false },
                { "name": "paths", "description": { "en": "Paths to stage before committing, relative to the workspace." }, "type": "array", "required": false },
                { "name": "all", "description": { "en": "Stage every tracked and untracked change before committing. Default false." }, "type": "boolean", "required": false },
                { "name": "amend", "description": { "en": "Amend HEAD instead of creating a new commit. Default false." }, "type": "boolean", "required": false },
                { "name": "include_trailer", "description": { "en": "Explicit per-call trailer choice overriding the settings for this commit only. Omit to use the settings." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "git_merge",
            "description": { "en": "Merge a branch, tag, or commit into HEAD. The attribution trailer is added only when the Coding Suite merge setting (default off) or include_trailer explicitly chooses it; when the trailer applies a merge commit is forced with --no-ff so the trailer has a commit to live on, otherwise fast-forward is allowed unless no_fast_forward=true. Empty message uses Merge <ref>. A conflict fails with git diagnostics and leaves the merge in progress to resolve, check git_status before retrying. Only merge when the user asked for a merge or the task requires it." },
            "parameters": [
                { "name": "ref", "description": { "en": "Branch, tag, or commit to merge into HEAD." }, "type": "string", "required": true },
                { "name": "workspace", "description": { "en": "Workspace path. Defaults to the workspace bound to the most recent chat." }, "type": "string", "required": false },
                { "name": "message", "description": { "en": "Merge message. Empty uses Merge <ref>." }, "type": "string", "required": false },
                { "name": "no_fast_forward", "description": { "en": "Always create a merge commit. Default false, forced true when the trailer applies." }, "type": "boolean", "required": false },
                { "name": "include_trailer", "description": { "en": "Explicit per-call trailer choice overriding the merge setting for this merge only. Omit to use the settings." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "run_delivery_checks",
            "description": { "en": "Run the required check commands configured for this workspace in Coding Suite settings, before reporting delivery complete. Every command and exit status is recorded. When required checks are off or none are configured, the result says not_configured with the reason, it is never silently skipped. A failure or timeout returns blocked: fix the failure and rerun, or ask the user. Only pass user_override=true with the user reason when the user explicitly told you to override; the failure record stays attached." },
            "parameters": [
                { "name": "workspace", "description": { "en": "Workspace path. Defaults to the workspace bound to the most recent chat." }, "type": "string", "required": false },
                { "name": "user_override", "description": { "en": "True only when the user explicitly said to override failing required checks." }, "type": "boolean", "required": false },
                { "name": "override_reason", "description": { "en": "The user reason for overriding, recorded with the run. Required with user_override." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "required_checks_status",
            "description": { "en": "Show the last recorded required check run for a workspace: exact commands, exit statuses, timeouts, and any user override." },
            "parameters": [
                { "name": "workspace", "description": { "en": "Workspace path. Defaults to the workspace bound to the most recent chat." }, "type": "string", "required": false }
            ]
        }
    ]
}*/

import { gitCommit, gitMerge, gitStatus, lastCheckRun, runChecksForWorkspace } from "../git_service";
import { handoffAllowed } from "../git_checks";
import { resolveWorkspace } from "../repomap";

async function wrap<TParams>(handler: (params: TParams) => Promise<unknown>, params: TParams): Promise<void> {
    try {
        complete(await handler(params));
    } catch (error) {
        complete({ success: false, message: error instanceof Error ? error.message : String(error) });
    }
}

async function status(params: Record<string, unknown>): Promise<unknown> {
    const workspace = await resolveWorkspace(params.workspace);
    const result = await gitStatus(workspace);
    return {
        success: true, workspace, ...result,
        results: `Branch ${result.branch} in ${workspace}: ${result.clean ? "working tree clean" : "changes:\n" + result.status}`,
    };
}

async function commit(params: Record<string, unknown>): Promise<unknown> {
    const workspace = await resolveWorkspace(params.workspace);
    const paths = Array.isArray(params.paths)
        ? params.paths.filter((path): path is string => typeof path === "string" && path.trim() !== "")
        : undefined;
    const result = await gitCommit(workspace, {
        message: typeof params.message === "string" ? params.message : "",
        paths,
        all: params.all === true,
        amend: params.amend === true,
        includeTrailer: typeof params.include_trailer === "boolean" ? params.include_trailer : undefined,
    });
    return {
        success: true, workspace, ...result,
        results: `Committed ${result.commit} in ${workspace}.`
            + (result.trailerApplied ? ` Attribution trailer applied: ${result.trailer}` : " No attribution trailer applied, per settings or explicit choice.")
            + `\nFinal message:\n${result.message}`,
    };
}

async function merge(params: Record<string, unknown>): Promise<unknown> {
    const workspace = await resolveWorkspace(params.workspace);
    const result = await gitMerge(workspace, {
        ref: typeof params.ref === "string" ? params.ref : "",
        message: typeof params.message === "string" ? params.message : undefined,
        noFastForward: params.no_fast_forward === true,
        includeTrailer: typeof params.include_trailer === "boolean" ? params.include_trailer : undefined,
    });
    return {
        success: true, workspace, ...result,
        results: `Merged into ${result.commit} in ${workspace}.`
            + (result.trailerApplied ? ` Attribution trailer applied: ${result.trailer}` : " No attribution trailer applied, per settings or explicit choice.")
            + `\nFinal message:\n${result.message}`,
    };
}

async function deliveryChecks(params: Record<string, unknown>): Promise<unknown> {
    const workspace = await resolveWorkspace(params.workspace);
    const override = params.user_override === true || typeof params.override_reason === "string"
        ? { userOverride: params.user_override === true,
            reason: typeof params.override_reason === "string" ? params.override_reason : "" }
        : undefined;
    const run = await runChecksForWorkspace(workspace, "delivery", override);
    const allowed = handoffAllowed(run);
    const lines = run.results.map((result) =>
        `- ${result.command}: ${result.timedOut ? `timed out after ${run.timeoutSeconds} seconds` : `exit status ${result.exitCode}`} (${result.durationMs} ms)`);
    return {
        success: allowed, workspace, run, deliveryAllowed: allowed,
        results: `Required checks for ${workspace}: ${run.status}.`
            + (lines.length > 0 ? "\n" + lines.join("\n") : "")
            + (run.reason !== "" ? "\n" + run.reason : "")
            + (allowed ? "" : "\nDelivery is blocked. Fix the failure and rerun run_delivery_checks, or ask the user whether to override."),
    };
}

async function checksStatus(params: Record<string, unknown>): Promise<unknown> {
    const workspace = await resolveWorkspace(params.workspace);
    const run = await lastCheckRun(workspace);
    if (run === null) {
        return { success: true, workspace, run: null,
            results: `No required check run has been recorded for ${workspace} yet. Run run_delivery_checks to run and record them.` };
    }
    return { success: true, workspace, run,
        results: `Last required check run for ${workspace}: ${run.status} via ${run.source}, `
            + `${run.commands.length} command(s), timeout ${run.timeoutSeconds === 0 ? "off" : run.timeoutSeconds + " seconds"}.`
            + (run.reason !== "" ? "\n" + run.reason : "") };
}

exports.git_status = (params: Record<string, unknown>) => wrap(status, params);
exports.git_commit = (params: Record<string, unknown>) => wrap(commit, params);
exports.git_merge = (params: Record<string, unknown>) => wrap(merge, params);
exports.run_delivery_checks = (params: Record<string, unknown>) => wrap(deliveryChecks, params);
exports.required_checks_status = (params: Record<string, unknown>) => wrap(checksStatus, params);
