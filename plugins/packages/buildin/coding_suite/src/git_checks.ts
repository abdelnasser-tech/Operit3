/**
 * Attributed Git commits and required commit checks.
 *
 * Attribution: agent-created commits made through the git_commit tool carry
 * one editable trailer line. User commits are never rewritten, and merge
 * commits (git_merge tool) or amend commits only receive the trailer when
 * the user explicitly turns that on in settings or per call. Shell git
 * commands typed in a terminal are outside these tools and are not
 * intercepted; the prompt section says so plainly.
 *
 * Required checks: user-configured commands per workspace that run before
 * delivery (run_delivery_checks tool) and before a subagent handoff
 * completes. Every run is recorded with the exact command and exit status.
 * A failure or timeout blocks the handoff until the user explicitly
 * overrides it with a reason. Checks are never silently skipped: when none
 * are configured the recorded state says not_configured.
 */

export const DEFAULT_TRAILER = "Co-Authored-By: Operit 3 Agent <agent@operit.local>";
export const DEFAULT_AGENT_NAME = "Operit 3 Agent";

export type CommitKind = "commit" | "merge" | "amend";

export interface TrailerOptions {
    enabled: boolean;
    /** Editable trailer format. {agent} expands to the agent name setting. */
    format: string;
    agentName: string;
    includeMerge: boolean;
    includeAmend: boolean;
}

/** Expands placeholders and rejects formats that are not one trailer line. */
export function formatTrailer(format: string, agentName: string): string {
    const line = format.split("{agent}").join(agentName.trim() === "" ? DEFAULT_AGENT_NAME : agentName.trim()).trim();
    if (line === "" || /[\r\n]/.test(line)) {
        throw new Error("Attribution trailer must be one non-empty line");
    }
    if (!/^[A-Za-z][A-Za-z0-9-]*:\s*\S/.test(line)) {
        throw new Error("Attribution trailer must look like a Git trailer, for example: Co-Authored-By: Operit 3 Agent <agent@operit.local>");
    }
    return line;
}

/**
 * Appends the attribution trailer to a commit message. Idempotent: a
 * message that already contains the exact trailer line is returned
 * unchanged, so retrying a commit never stacks duplicate trailers.
 */
export function applyTrailer(message: string, kind: CommitKind, options: TrailerOptions): string {
    if (!options.enabled) return message;
    if (kind === "merge" && !options.includeMerge) return message;
    if (kind === "amend" && !options.includeAmend) return message;
    const trailer = formatTrailer(options.format, options.agentName);
    const body = message.replace(/\s+$/, "");
    if (body.split("\n").some((line) => line.trim() === trailer)) return body + "\n";
    if (body === "") return trailer + "\n";
    // Git trailers live in their own final paragraph.
    return body + "\n\n" + trailer + "\n";
}

/** Per-call explicit choice overrides every trailer setting for one call. */
export function effectiveTrailerOptions(options: TrailerOptions, includeTrailer?: boolean): TrailerOptions {
    return includeTrailer === undefined ? options
        : { ...options, enabled: includeTrailer, includeAmend: includeTrailer, includeMerge: includeTrailer };
}

/** True when a commit of this kind would receive the trailer. */
export function trailerWouldApply(kind: CommitKind, options: TrailerOptions, includeTrailer?: boolean): boolean {
    const effective = effectiveTrailerOptions(options, includeTrailer);
    if (!effective.enabled) return false;
    if (kind === "merge") return effective.includeMerge;
    if (kind === "amend") return effective.includeAmend;
    return true;
}

export interface CommitRequest {
    message: string;
    /** Stage these paths before committing. Empty means commit what is staged. */
    paths?: string[];
    /** Stage every tracked and untracked change (git add -A). */
    all?: boolean;
    amend?: boolean;
    /** Explicit per-call choice overriding the merge/amend settings. */
    includeTrailer?: boolean;
    /** Current HEAD message, read by the service for amend with no message. */
    existingMessage?: string;
}

/**
 * Builds the argument vectors for an agent commit. Amend only adds the
 * trailer when the setting or the explicit per-call choice says so, and
 * the original author is never changed. Amend with an empty message and
 * the trailer chosen applies the trailer to the existing HEAD message
 * instead of silently keeping it trailer-free with --no-edit.
 */
export function buildCommitPlan(request: CommitRequest, options: TrailerOptions): { addArgs: string[] | null; commitArgs: string[]; message: string; trailerApplied: boolean } {
    let message = request.message.trim();
    if (message === "" && request.amend !== true) throw new Error("Commit message is required");
    const kind: CommitKind = request.amend === true ? "amend" : "commit";
    const effective = effectiveTrailerOptions(options, request.includeTrailer);
    if (message === "" && trailerWouldApply(kind, options, request.includeTrailer)) {
        message = (request.existingMessage ?? "").trim();
        if (message === "") throw new Error("Amend needs the existing HEAD message to apply the attribution trailer");
    }
    const finalMessage = message === "" ? "" : applyTrailer(message, kind, effective);
    const addArgs = request.all === true ? ["add", "-A", "--"]
        : request.paths !== undefined && request.paths.length > 0 ? ["add", "--", ...request.paths]
        : null;
    const commitArgs = ["commit", ...(request.amend === true ? ["--amend"] : []),
        ...(finalMessage === "" ? ["--no-edit"] : ["-m", finalMessage])];
    return { addArgs, commitArgs, message: finalMessage, trailerApplied: finalMessage !== message && finalMessage !== "" };
}

export interface MergeRequest {
    /** Branch, tag, or commit to merge into HEAD. */
    ref: string;
    /** Merge message. Empty uses the git default merge message. */
    message?: string;
    /** Always create a merge commit, never fast-forward. Default false. */
    noFastForward?: boolean;
    /** Explicit per-call choice overriding the merge trailer setting. */
    includeTrailer?: boolean;
}

/**
 * Builds the argument vector for an agent merge. The trailer is added
 * only when the merge setting or the explicit per-call choice says so.
 * When the trailer applies, --no-ff is forced so a merge commit exists
 * to carry it, instead of a fast-forward silently dropping the choice.
 * A conflict exits nonzero and leaves the merge in progress for the
 * user or agent to resolve, the service surfaces that state.
 */
export function buildMergePlan(request: MergeRequest, options: TrailerOptions): { mergeArgs: string[]; message: string; trailerApplied: boolean; noFastForward: boolean } {
    const ref = request.ref.trim();
    if (ref === "" || ref.startsWith("-")) throw new Error("Merge ref is required and must not start with a dash");
    const trailer = trailerWouldApply("merge", options, request.includeTrailer);
    const base = (request.message ?? "").trim() === "" ? `Merge ${ref}` : (request.message as string).trim();
    const finalMessage = trailer
        ? applyTrailer(base, "merge", effectiveTrailerOptions(options, request.includeTrailer))
        : base;
    const noFastForward = request.noFastForward === true || trailer;
    const mergeArgs = ["merge", "--no-edit",
        ...(noFastForward ? ["--no-ff"] : []),
        "-m", finalMessage, "--", ref];
    return { mergeArgs, message: finalMessage, trailerApplied: trailer && finalMessage !== base, noFastForward };
}

/** One recorded check command result. Output is stored in full, no cap. */
export interface CheckResult {
    command: string;
    exitCode: number | null;
    timedOut: boolean;
    durationMs: number;
    stdout: string;
    stderr: string;
}

export type CheckRunStatus = "passed" | "blocked" | "not_configured" | "overridden" | "unavailable";

export interface CheckRun {
    workspace: string;
    status: CheckRunStatus;
    /** Exact commands configured for this run, in order. */
    commands: string[];
    results: CheckResult[];
    timeoutSeconds: number;
    startedAt: number;
    finishedAt: number;
    /** Why the handoff is blocked, or why no checks ran. Empty when passed. */
    reason: string;
    overrideReason: string | null;
    /** Who asked for this run: delivery tool or subagent handoff. */
    source: string;
}

export interface CommandOutput { exitCode: number | null; stdout: string; stderr: string }
export type RunShell = (workspace: string, command: string) => Promise<CommandOutput>;

/** Splits a one-command-per-line setting, dropping blank lines only. */
export function parseCheckCommands(text: string): string[] {
    return text.split("\n").map((line) => line.trim()).filter((line) => line !== "");
}

function normalizeWorkspaceKey(value: string): string {
    const trimmed = value.trim();
    return trimmed.length > 1 ? trimmed.replace(/\/+$/, "") : trimmed;
}

/**
 * Resolves the check commands for a workspace: the exact-workspace entry
 * wins, otherwise the default list applies. Only surrounding whitespace
 * and trailing slashes are normalized, no fuzzy matching.
 */
export function commandsForWorkspace(
    perWorkspace: Record<string, string>, defaultText: string, workspace: string,
): string[] {
    const key = normalizeWorkspaceKey(workspace);
    for (const [candidate, commands] of Object.entries(perWorkspace)) {
        if (normalizeWorkspaceKey(candidate) === key) return parseCheckCommands(commands);
    }
    return parseCheckCommands(defaultText);
}

/**
 * Runs every configured check in order and records each result. A failing
 * check does not stop later checks, so the record shows the whole picture.
 * Timeout is enforced here by racing the runner; the host workspace exec
 * has no kill switch, so a timed out command may keep running on the
 * device. The record says timedOut instead of pretending it was killed.
 * A timeout of 0 seconds means no timeout, stated in settings.
 */
export async function runRequiredChecks(
    run: RunShell, workspace: string, commands: string[], timeoutSeconds: number,
    source: string, now: () => number = Date.now,
): Promise<CheckRun> {
    const startedAt = now();
    if (commands.length === 0) {
        return {
            workspace, status: "not_configured", commands: [], results: [],
            timeoutSeconds, startedAt, finishedAt: now(),
            reason: "No required check commands are configured for this workspace, so no checks ran. This is recorded, not silently skipped.",
            overrideReason: null, source,
        };
    }
    const results: CheckResult[] = [];
    for (const command of commands) {
        const start = now();
        let timedOut = false;
        let output: CommandOutput;
        try {
            if (timeoutSeconds > 0) {
                let timer: ReturnType<typeof setTimeout> | undefined;
                const timeout = new Promise<never>((_resolve, reject) => {
                    timer = setTimeout(() => reject(new Error("check timeout")), timeoutSeconds * 1000);
                });
                try {
                    output = await Promise.race([run(workspace, command), timeout]);
                } finally {
                    if (timer !== undefined) clearTimeout(timer);
                }
            } else {
                output = await run(workspace, command);
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            timedOut = message === "check timeout";
            output = { exitCode: null, stdout: "", stderr: timedOut
                ? `Timed out after ${timeoutSeconds} seconds. The host cannot kill the command, it may still be running on the device.`
                : message };
        }
        results.push({
            command, exitCode: output.exitCode, timedOut,
            durationMs: Math.max(0, now() - start),
            stdout: output.stdout, stderr: output.stderr,
        });
    }
    const failed = results.filter((result) => result.timedOut || result.exitCode !== 0);
    const passed = failed.length === 0;
    return {
        workspace, status: passed ? "passed" : "blocked", commands, results,
        timeoutSeconds, startedAt, finishedAt: now(),
        reason: passed ? "" : "Required checks failed: " + failed.map((result) =>
            result.timedOut ? `"${result.command}" timed out after ${timeoutSeconds} seconds`
                : `"${result.command}" exited with status ${result.exitCode === null ? "unknown" : result.exitCode}`).join("; ")
            + ". Delivery or handoff is blocked until the checks pass or the user explicitly overrides with a reason.",
        overrideReason: null, source,
    };
}

/**
 * Applies an explicit user override to a blocked run. Both the explicit
 * flag and a reason are required; anything else leaves the block in place.
 */
export function applyOverride(run: CheckRun, userOverride: boolean, reason: string): CheckRun {
    if (run.status !== "blocked") return run;
    if (userOverride !== true) {
        throw new Error("Overriding required checks needs an explicit user override. Ask the user, then pass user_override=true with their reason.");
    }
    if (reason.trim() === "") throw new Error("Overriding required checks needs the user reason, recorded with the run");
    return { ...run, status: "overridden", overrideReason: reason.trim(),
        reason: run.reason + " Overridden by explicit user decision: " + reason.trim() };
}

/** True when a run allows delivery or handoff to complete. */
export function handoffAllowed(run: CheckRun): boolean {
    return run.status === "passed" || run.status === "not_configured" || run.status === "overridden";
}

export interface WorkspaceExecTarget { workspaceId: string; subdir: string }

/**
 * Maps a workspace argument to the host exec target. The host workspace
 * exec command takes a workspace id and runs in its primary folder,
 * while chat bindings and tool calls carry the primary folder path.
 * This mirrors the Rust permission layer, which matches folder.path
 * exactly. An id passes through, an exact folder path resolves to its
 * id, and a path inside a folder resolves with the relative subdir so
 * a repository below the workspace root still runs in place. Returns
 * null when nothing matches, the caller then passes the argument as-is
 * so the host error names exactly what was given.
 */
export function resolveWorkspaceExecTarget(listJson: unknown, workspace: string): WorkspaceExecTarget | null {
    const wanted = normalizeWorkspaceKey(workspace);
    const workspaces = (listJson as { workspaces?: unknown })?.workspaces;
    if (!Array.isArray(workspaces)) return null;
    let best: WorkspaceExecTarget | null = null;
    let bestLength = -1;
    for (const entry of workspaces as Array<{ id?: unknown; folders?: unknown }>) {
        if (typeof entry?.id !== "string" || entry.id === "") continue;
        if (entry.id === wanted) return { workspaceId: entry.id, subdir: "" };
        if (!Array.isArray(entry.folders)) continue;
        for (const folder of entry.folders as Array<{ path?: unknown }>) {
            if (typeof folder?.path !== "string" || folder.path === "") continue;
            const folderPath = normalizeWorkspaceKey(folder.path);
            if (wanted === folderPath) return { workspaceId: entry.id, subdir: "" };
            if (wanted.startsWith(folderPath + "/") && folderPath.length > bestLength) {
                best = { workspaceId: entry.id, subdir: wanted.slice(folderPath.length + 1) };
                bestLength = folderPath.length;
            }
        }
    }
    return best;
}

/**
 * Host runner through the authenticated workspace exec transport. Check
 * commands are shell text the user configured, run with sh -c in the
 * workspace directory. Git argv calls pass the program and arguments
 * directly, no shell, except a subdir target wraps argv through sh exec
 * so the working directory is the repository, arguments stay argv.
 */
export async function hostExec(workspace: string, program: string, args: string[]): Promise<CommandOutput> {
    let target: WorkspaceExecTarget | null = null;
    try {
        const listRaw = await Tools.SoftwareSettings.exec(["--json", "workspace", "list"]);
        target = resolveWorkspaceExecTarget(JSON.parse(listRaw), workspace);
    } catch {
        target = null;
    }
    const workspaceId = target?.workspaceId ?? workspace;
    const argv = target !== null && target.subdir !== ""
        ? ["sh", "-c", 'cd "$1" && shift && exec "$@"', "operit-workspace-exec", target.subdir, program, ...args]
        : [program, ...args];
    const raw = await Tools.SoftwareSettings.exec(["--json", "workspace", "exec", workspaceId, ...argv]);
    const parsed = JSON.parse(raw) as CommandOutput;
    return { exitCode: parsed.exitCode, stdout: parsed.stdout ?? "", stderr: parsed.stderr ?? "" };
}

export const hostRunShell: RunShell = (workspace, command) => hostExec(workspace, "sh", ["-c", command]);
