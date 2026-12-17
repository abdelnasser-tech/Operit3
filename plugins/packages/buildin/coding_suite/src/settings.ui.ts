import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";

type SettingsAction = "read" | "save" | "retry" | "reset" | "repoMapRebuild" | "repoMapClear";

interface CodingSettings {
    prompt: string;
    memoryEnabled: boolean;
    promptPosition: "prepend" | "append";
    includeCurrentTime: boolean;
    agentsMdEnabled: boolean;
    agentsMdPath: string;
    agentsMdMaxChars: number;
    projectPromptOverrides: Record<string, string>;
    verificationEnabled: boolean;
    checkCommand: string;
    checkTimeoutSeconds: number;
    maxFailedVerifications: number;
    diffReviewEnabled: boolean;
    fileScopeAllowlist: string;
    fileScopeDenylist: string;
    memoryPathLeaf: string;
    memoryAutoLoad: boolean;
    memoryAutoLoadMaxChars: number;
    memoryMaxEntries: number;
    memoryMaxChars: number;
    memorySummaryMaxWords: number;
    memoryExtractionWindowChars: number;
    memoryHistoryLimit: number;
    repoMapEnabled: boolean;
    repoMapMaxTokens: number;
    repoMapMaxFiles: number;
    repoMapMaxSymbolsPerFile: number;
    repoMapMaxFileChars: number;
    repoMapIncludeHidden: boolean;
    repoMapIgnoreDirs: string;
    repoMapExtraExtensions: string;
    gitAttributionEnabled: boolean;
    gitAttributionTrailer: string;
    gitAttributionAgentName: string;
    gitAttributionIncludeMerge: boolean;
    gitAttributionIncludeAmend: boolean;
    requiredChecksEnabled: boolean;
    requiredChecksDefault: string;
    requiredChecksPerWorkspace: Record<string, string>;
    requiredCheckTimeoutSeconds: number;
}

interface RepoMapIndexSummary {
    workspace: string;
    files: number;
    symbols: number;
    bytes: number;
    updatedAt: number;
    totalFilesSeen: number;
    truncatedByLimit: boolean;
    skippedLargeFiles: number;
}

interface SettingsSnapshot extends CodingSettings {
    pending: number;
    errors: string[];
    defaultPrompt: string;
    repoMapIndexes: RepoMapIndexSummary[];
}

interface ProjectInstructionsSnapshot {
    workspace: string;
    path: string;
    relativePath: string;
    enabled: boolean;
    exists: boolean;
    content: string;
    charCount: number;
    maxChars: number;
    truncated: boolean;
    injectedCharCount: number;
    revision: string | null;
    workspaces: string[];
}

const PROJECT_INSTRUCTIONS_TEMPLATE = [
    "# Project instructions",
    "",
    "Rules for the coding agent in this workspace. Edit freely; the whole",
    "file is added to the system prompt for chats bound to this workspace.",
    "",
    "- Describe the project, its stack, and how to build and test it.",
    "- List conventions the agent must follow and files it must not touch.",
    "- Name the check command that proves a change works.",
    "",
].join("\n");

/** Presents every Coding Suite setting in one scrollable page. */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [snapshot, setSnapshot] = ctx.useState<SettingsSnapshot | null>("snapshot", null);
    const [activeAction, setActiveAction] = ctx.useState<SettingsAction | null>("active-action", null);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [requestError, setRequestError] = ctx.useState("request-error", "");
    const busy = activeAction !== null;

    const [prompt, setPrompt] = ctx.useState("prompt", "");
    const [memory, setMemory] = ctx.useState("memory", true);
    const [promptPosition, setPromptPosition] = ctx.useState("prompt-position", "prepend");
    const [includeCurrentTime, setIncludeCurrentTime] = ctx.useState("include-current-time", true);
    const [agentsMdEnabled, setAgentsMdEnabled] = ctx.useState("agents-md-enabled", true);
    const [agentsMdPath, setAgentsMdPath] = ctx.useState("agents-md-path", "AGENTS.md");
    const [agentsMdMaxChars, setAgentsMdMaxChars] = ctx.useState("agents-md-max-chars", "0");
    const [overridesText, setOverridesText] = ctx.useState("project-overrides", "{}");
    const [verificationEnabled, setVerificationEnabled] = ctx.useState("verification-enabled", false);
    const [checkCommand, setCheckCommand] = ctx.useState("check-command", "");
    const [checkTimeoutSeconds, setCheckTimeoutSeconds] = ctx.useState("check-timeout", "300");
    const [maxFailedVerifications, setMaxFailedVerifications] = ctx.useState("max-failed-verifications", "3");
    const [diffReviewEnabled, setDiffReviewEnabled] = ctx.useState("diff-review", false);
    const [allowlist, setAllowlist] = ctx.useState("file-allowlist", "");
    const [denylist, setDenylist] = ctx.useState("file-denylist", "");
    const [memoryPathLeaf, setMemoryPathLeaf] = ctx.useState("memory-path", ".operit/coding-memory.md");
    const [memoryAutoLoad, setMemoryAutoLoad] = ctx.useState("memory-auto-load", false);
    const [memoryAutoLoadMaxChars, setMemoryAutoLoadMaxChars] = ctx.useState("memory-auto-load-max", "8000");
    const [memoryMaxEntries, setMemoryMaxEntries] = ctx.useState("memory-max-entries", "0");
    const [memoryMaxChars, setMemoryMaxChars] = ctx.useState("memory-max-chars", "0");
    const [memorySummaryMaxWords, setMemorySummaryMaxWords] = ctx.useState("memory-summary-words", "250");
    const [memoryExtractionWindowChars, setMemoryExtractionWindowChars] = ctx.useState("memory-window", "24000");
    const [memoryHistoryLimit, setMemoryHistoryLimit] = ctx.useState("memory-history-limit", "12");
    const [repoMapEnabled, setRepoMapEnabled] = ctx.useState("repo-map-enabled", true);
    const [repoMapMaxTokens, setRepoMapMaxTokens] = ctx.useState("repo-map-max-tokens", "2500");
    const [repoMapMaxFiles, setRepoMapMaxFiles] = ctx.useState("repo-map-max-files", "500");
    const [repoMapMaxSymbols, setRepoMapMaxSymbols] = ctx.useState("repo-map-max-symbols", "40");
    const [repoMapMaxFileChars, setRepoMapMaxFileChars] = ctx.useState("repo-map-max-file-chars", "200000");
    const [repoMapIncludeHidden, setRepoMapIncludeHidden] = ctx.useState("repo-map-include-hidden", false);
    const [repoMapIgnoreDirs, setRepoMapIgnoreDirs] = ctx.useState("repo-map-ignore-dirs", "");
    const [repoMapExtraExtensions, setRepoMapExtraExtensions] = ctx.useState("repo-map-extra-extensions", "");
    const [gitAttributionEnabled, setGitAttributionEnabled] = ctx.useState("git-attribution-enabled", true);
    const [gitAttributionTrailer, setGitAttributionTrailer] = ctx.useState("git-attribution-trailer", "Co-Authored-By: {agent} <agent@operit.local>");
    const [gitAttributionAgentName, setGitAttributionAgentName] = ctx.useState("git-attribution-agent", "Operit 3 Agent");
    const [gitAttributionIncludeMerge, setGitAttributionIncludeMerge] = ctx.useState("git-attribution-merge", false);
    const [gitAttributionIncludeAmend, setGitAttributionIncludeAmend] = ctx.useState("git-attribution-amend", false);
    const [requiredChecksEnabled, setRequiredChecksEnabled] = ctx.useState("required-checks-enabled", false);
    const [requiredChecksDefault, setRequiredChecksDefault] = ctx.useState("required-checks-default", "");
    const [requiredChecksPerWorkspaceText, setRequiredChecksPerWorkspaceText] = ctx.useState("required-checks-per-workspace", "{}");
    const [requiredCheckTimeoutSeconds, setRequiredCheckTimeoutSeconds] = ctx.useState("required-check-timeout", "300");
    const [instructions, setInstructions] = ctx.useState<ProjectInstructionsSnapshot | null>("project-instructions", null);
    const [instructionsWorkspace, setInstructionsWorkspace] = ctx.useState("project-instructions-workspace", "");
    const [instructionsDraft, setInstructionsDraft] = ctx.useState("project-instructions-draft", "");
    const [instructionsBusy, setInstructionsBusy] = ctx.useState("project-instructions-busy", false);
    const [instructionsNotice, setInstructionsNotice] = ctx.useState("project-instructions-notice", "");
    const [instructionsError, setInstructionsError] = ctx.useState("project-instructions-error", "");
    const [instructionsConflict, setInstructionsConflict] = ctx.useState("project-instructions-conflict", false);

    function applySnapshot(result: SettingsSnapshot): void {
        setSnapshot(result);
        setPrompt(result.prompt);
        setMemory(result.memoryEnabled);
        setPromptPosition(result.promptPosition);
        setIncludeCurrentTime(result.includeCurrentTime);
        setAgentsMdEnabled(result.agentsMdEnabled);
        setAgentsMdPath(result.agentsMdPath);
        setAgentsMdMaxChars(String(result.agentsMdMaxChars));
        setOverridesText(JSON.stringify(result.projectPromptOverrides, null, 2));
        setVerificationEnabled(result.verificationEnabled);
        setCheckCommand(result.checkCommand);
        setCheckTimeoutSeconds(String(result.checkTimeoutSeconds));
        setMaxFailedVerifications(String(result.maxFailedVerifications));
        setDiffReviewEnabled(result.diffReviewEnabled);
        setAllowlist(result.fileScopeAllowlist);
        setDenylist(result.fileScopeDenylist);
        setMemoryPathLeaf(result.memoryPathLeaf);
        setMemoryAutoLoad(result.memoryAutoLoad);
        setMemoryAutoLoadMaxChars(String(result.memoryAutoLoadMaxChars));
        setMemoryMaxEntries(String(result.memoryMaxEntries));
        setMemoryMaxChars(String(result.memoryMaxChars));
        setMemorySummaryMaxWords(String(result.memorySummaryMaxWords));
        setMemoryExtractionWindowChars(String(result.memoryExtractionWindowChars));
        setMemoryHistoryLimit(String(result.memoryHistoryLimit));
        setRepoMapEnabled(result.repoMapEnabled);
        setRepoMapMaxTokens(String(result.repoMapMaxTokens));
        setRepoMapMaxFiles(String(result.repoMapMaxFiles));
        setRepoMapMaxSymbols(String(result.repoMapMaxSymbolsPerFile));
        setRepoMapMaxFileChars(String(result.repoMapMaxFileChars));
        setRepoMapIncludeHidden(result.repoMapIncludeHidden);
        setRepoMapIgnoreDirs(result.repoMapIgnoreDirs);
        setRepoMapExtraExtensions(result.repoMapExtraExtensions);
        setGitAttributionEnabled(result.gitAttributionEnabled);
        setGitAttributionTrailer(result.gitAttributionTrailer);
        setGitAttributionAgentName(result.gitAttributionAgentName);
        setGitAttributionIncludeMerge(result.gitAttributionIncludeMerge);
        setGitAttributionIncludeAmend(result.gitAttributionIncludeAmend);
        setRequiredChecksEnabled(result.requiredChecksEnabled);
        setRequiredChecksDefault(result.requiredChecksDefault);
        setRequiredChecksPerWorkspaceText(JSON.stringify(result.requiredChecksPerWorkspace, null, 2));
        setRequiredCheckTimeoutSeconds(String(result.requiredCheckTimeoutSeconds));
    }

    function buildSettings(): CodingSettings {
        let overrides: Record<string, string>;
        try {
            overrides = JSON.parse(overridesText || "{}");
        } catch (error) {
            throw new Error("Project prompt overrides must be valid JSON: "
                + (error instanceof Error ? error.message : String(error)));
        }
        let requiredChecksPerWorkspace: Record<string, string>;
        try {
            requiredChecksPerWorkspace = JSON.parse(requiredChecksPerWorkspaceText || "{}");
        } catch (error) {
            throw new Error("Required checks per workspace must be valid JSON: "
                + (error instanceof Error ? error.message : String(error)));
        }
        const number = (label: string, value: string): number => {
            const parsed = Number(value);
            if (!Number.isFinite(parsed) || Math.floor(parsed) !== parsed) {
                throw new Error(`${label} must be a whole number`);
            }
            return parsed;
        };
        return {
            prompt,
            memoryEnabled: memory,
            promptPosition: promptPosition === "append" ? "append" : "prepend",
            includeCurrentTime,
            agentsMdEnabled,
            agentsMdPath: agentsMdPath.trim(),
            agentsMdMaxChars: number("Project instructions max characters", agentsMdMaxChars),
            projectPromptOverrides: overrides,
            verificationEnabled,
            checkCommand,
            checkTimeoutSeconds: number("Check timeout seconds", checkTimeoutSeconds),
            maxFailedVerifications: number("Max failed verifications", maxFailedVerifications),
            diffReviewEnabled,
            fileScopeAllowlist: allowlist,
            fileScopeDenylist: denylist,
            memoryPathLeaf: memoryPathLeaf.trim(),
            memoryAutoLoad,
            memoryAutoLoadMaxChars: number("Memory auto-load max characters", memoryAutoLoadMaxChars),
            memoryMaxEntries: number("Memory max entries", memoryMaxEntries),
            memoryMaxChars: number("Memory max characters", memoryMaxChars),
            memorySummaryMaxWords: number("Memory summary max words", memorySummaryMaxWords),
            memoryExtractionWindowChars: number("Memory extraction window characters", memoryExtractionWindowChars),
            memoryHistoryLimit: number("Memory history limit", memoryHistoryLimit),
            repoMapEnabled,
            repoMapMaxTokens: number("Repo map token budget", repoMapMaxTokens),
            repoMapMaxFiles: number("Repo map max files", repoMapMaxFiles),
            repoMapMaxSymbolsPerFile: number("Repo map max symbols per file", repoMapMaxSymbols),
            repoMapMaxFileChars: number("Repo map max file characters", repoMapMaxFileChars),
            repoMapIncludeHidden,
            repoMapIgnoreDirs,
            repoMapExtraExtensions,
            gitAttributionEnabled,
            gitAttributionTrailer: gitAttributionTrailer.trim(),
            gitAttributionAgentName: gitAttributionAgentName.trim(),
            gitAttributionIncludeMerge,
            gitAttributionIncludeAmend,
            requiredChecksEnabled,
            requiredChecksDefault,
            requiredChecksPerWorkspace,
            requiredCheckTimeoutSeconds: number("Required check timeout seconds", requiredCheckTimeoutSeconds),
        };
    }

    /** Loads or updates the settings through the plugin's main runtime. */
    async function request(action: SettingsAction): Promise<void> {
        if (busy) return;
        setActiveAction(action);
        setNotice("");
        setRequestError("");
        try {
            const settings = action === "save" ? buildSettings() : undefined;
            const result = await ToolPkg.ipc.call<
                { action: SettingsAction; settings?: CodingSettings },
                SettingsSnapshot
            >("coding.settings", { action, settings }, { targetRuntime: "main" });
            applySnapshot(result);
            if (action === "save") setNotice("Settings saved.");
            if (action === "retry") setNotice("Failed summaries have been re-queued.");
            if (action === "reset") setNotice("Settings reset to defaults. Chat bindings and queued summaries were kept.");
            if (action === "repoMapRebuild") setNotice("Repo map indexes rebuilt.");
            if (action === "repoMapClear") setNotice("Repo map indexes cleared. The next prompt rebuilds what it needs.");
        } catch (error) {
            setRequestError(error instanceof Error ? error.message : String(error));
        } finally {
            setActiveAction(null);
        }
    }

    /** Loads the current configuration when the settings route opens. */
    function load(): () => void {
        void request("read");
        void instructionsRequest("list");
        return () => {};
    }

    /**
     * Lists known workspaces, loads one workspace instructions file, or
     * saves the draft with the loaded revision for conflict detection.
     * A conflict keeps the draft and offers reload or force overwrite.
     */
    async function instructionsRequest(
        action: "list" | "read" | "save",
        options?: { workspace?: string; force?: boolean },
    ): Promise<void> {
        if (instructionsBusy) return;
        setInstructionsBusy(true);
        setInstructionsNotice("");
        setInstructionsError("");
        try {
            const workspace = options?.workspace ?? instructionsWorkspace.trim();
            const result = await ToolPkg.ipc.call<
                {
                    action: "list" | "read" | "save";
                    workspace?: string;
                    content?: string;
                    expectedRevision?: string | null;
                    force?: boolean;
                },
                ProjectInstructionsSnapshot
            >("coding.project_instructions", {
                action,
                workspace: workspace === "" ? undefined : workspace,
                content: action === "save" ? instructionsDraft : undefined,
                expectedRevision: action === "save" ? (instructions?.revision ?? null) : undefined,
                force: options?.force === true,
            }, { targetRuntime: "main" });
            setInstructions(result);
            if (result.workspace !== "") setInstructionsWorkspace(result.workspace);
            setInstructionsDraft(result.exists ? result.content : PROJECT_INSTRUCTIONS_TEMPLATE);
            setInstructionsConflict(false);
            if (action === "save") {
                setInstructionsNotice(result.exists
                    ? `Saved ${result.path} (${result.charCount} characters).`
                    : "Saved.");
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            setInstructionsError(message);
            setInstructionsConflict(message.includes("changed on disk since they were loaded"));
        } finally {
            setInstructionsBusy(false);
        }
    }

    ctx.useEffect("load", load, []);

    /** Groups related controls on a themed surface. */
    function section(title: string, children: ComposeNode[]): ComposeNode {
        return UI.Card({
            fillMaxWidth: true,
            containerColor: colors.surfaceContainerLow,
            shape: { cornerRadius: 14 },
            border: { color: colors.outlineVariant, width: 1 },
            elevation: 0,
        }, UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            ...children,
        ]));
    }

    function hint(text: string): ComposeNode {
        return UI.Text({ text, style: "bodySmall", color: colors.onSurfaceVariant });
    }

    function switchRow(title: string, description: string, checked: boolean,
        onCheckedChange: (value: boolean) => void): ComposeNode {
        return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
            UI.Column({ weight: 1, spacing: 4 }, [
                UI.Text({ text: title, style: "bodyLarge", color: colors.onSurface }),
                UI.Text({ text: description, style: "bodySmall", color: colors.onSurfaceVariant }),
            ]),
            UI.Switch({ checked, onCheckedChange }),
        ]);
    }

    function textField(key: string, label: string, value: string,
        onValueChange: (value: string) => void, minLines = 1, maxLines = 1): ComposeNode {
        return UI.Column({ fillMaxWidth: true, spacing: 4 }, [
            UI.Text({ text: label, style: "labelMedium", color: colors.onSurface }),
            UI.TextField({
                key,
                fillMaxWidth: true,
                value,
                onValueChange,
                minLines,
                maxLines,
                style: { color: colors.onSurface },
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

    const content: ComposeNode[] = [
        UI.Text({
            text: "Coding Suite runs alongside character cards, character memory, and plugins that depend on character cards. Both add instructions to the system prompt, so their instructions can overlap. Verification and file scope settings are instructions to the model, not a sandbox. Tool permissions remain the enforcement layer.",
            style: "bodyMedium",
            color: colors.onSurfaceVariant,
        }),
    ];

    if (snapshot !== null) {
        let hasChanges = true;
        try {
            const { pending: _pending, errors: _errors, defaultPrompt: _defaultPrompt, repoMapIndexes: _repoMapIndexes, ...saved } = snapshot;
            hasChanges = JSON.stringify(buildSettings()) !== JSON.stringify(saved);
        } catch (_error) {
            hasChanges = true;
        }
        content.push(
            section("Coding prompt", [
                textField("coding-prompt-editor", "Prompt", prompt, setPrompt, 6, 12),
                UI.FlowRow({ fillMaxWidth: true, spacing: 12, runSpacing: 6, itemVerticalAlignment: "center" }, [
                    UI.OutlinedButton({
                        enabled: !busy,
                        onClick: () => setPrompt(snapshot.defaultPrompt),
                    }, UI.Text({ text: "Restore default prompt", inheritStyle: true })),
                    UI.OutlinedButton({
                        enabled: !busy,
                        onClick: () => setPromptPosition(promptPosition === "append" ? "prepend" : "append"),
                    }, UI.Text({
                        text: promptPosition === "append"
                            ? "Position: after system prompt"
                            : "Position: before system prompt",
                        inheritStyle: true,
                    })),
                ]),
                hint("Position controls whether Coding Suite instructions come before or after the composed system prompt, which sets precedence against character card instructions."),
                switchRow("Include current time", "Append the send time to each user message", includeCurrentTime, setIncludeCurrentTime),
                textField("project-overrides-editor", "Per-project prompt overrides (JSON)", overridesText, setOverridesText, 3, 8),
                hint("JSON object mapping an exact workspace path to a prompt that replaces the coding prompt for that project. No limit on project count or prompt length. Example: {\"/workspace/app\": \"Use pnpm only.\"}"),
            ]),
            section("Project instructions (AGENTS.md)", [
                switchRow("Load project instructions", "Add the workspace instructions file to the system prompt", agentsMdEnabled, setAgentsMdEnabled),
                textField("agents-md-path", "Instructions file path", agentsMdPath, setAgentsMdPath),
                hint("Relative path inside the workspace. Parent segments and absolute paths are rejected. One file is honored, there is no fallback name or search order."),
                textField("agents-md-max", "Max characters (0 is unlimited)", agentsMdMaxChars, setAgentsMdMaxChars),
                hint("Longer files are truncated with a note telling the model to read the file directly for the rest."),
                UI.Divider({ color: colors.outlineVariant }),
                UI.Text({ text: "View or edit the rules for a workspace", style: "titleSmall", color: colors.onSurface }),
                ...(instructions !== null && instructions.workspaces.length > 0 ? [
                    hint("Known workspaces from your chats. Pick one, or enter a workspace path below."),
                    UI.FlowRow({ fillMaxWidth: true, spacing: 8, runSpacing: 6, itemVerticalAlignment: "center" },
                        instructions.workspaces.map((workspace) => UI.OutlinedButton({
                            enabled: !instructionsBusy,
                            onClick: () => instructionsRequest("read", { workspace }),
                        }, UI.Text({
                            text: workspace === instructions.workspace ? `${workspace} (loaded)` : workspace,
                            inheritStyle: true,
                        })))),
                ] : [hint("No workspace is known yet. Open a chat bound to a workspace once, or enter its path below.")]),
                textField("project-instructions-workspace", "Workspace path", instructionsWorkspace, setInstructionsWorkspace),
                UI.FlowRow({ fillMaxWidth: true, spacing: 12, runSpacing: 6, itemVerticalAlignment: "center" }, [
                    UI.OutlinedButton({
                        enabled: !instructionsBusy && instructionsWorkspace.trim() !== "",
                        onClick: () => instructionsRequest("read"),
                    }, UI.Text({ text: instructionsBusy ? "Working…" : "Load instructions", inheritStyle: true })),
                    UI.OutlinedButton({
                        enabled: !instructionsBusy,
                        onClick: () => instructionsRequest("list"),
                    }, UI.Text({ text: "Refresh workspace list", inheritStyle: true })),
                ]),
                ...(instructions !== null && instructions.workspace !== "" ? [
                    hint(`Source: ${instructions.path}`),
                    hint(instructions.exists
                        ? `${instructions.charCount} characters on disk. `
                            + (instructions.maxChars > 0
                                ? `Injection limit is ${instructions.maxChars} characters, ${instructions.injectedCharCount} are injected.`
                                : "Injection limit is unlimited, the whole file is injected.")
                        : "This file does not exist yet. Edit the template below and save to create it."),
                    ...(instructions.truncated ? [UI.Text({
                        text: `Truncated: only the first ${instructions.maxChars} of ${instructions.charCount} characters reach the model. Raise Max characters above and save settings to inject more.`,
                        style: "bodySmall",
                        color: colors.error,
                    })] : []),
                    ...(instructions.enabled ? [] : [UI.Text({
                        text: "Loading is off above, so this file is not injected until you enable it and save settings.",
                        style: "bodySmall",
                        color: colors.error,
                    })]),
                    textField("project-instructions-editor", instructions.exists ? "Instructions file content" : "New instructions file content",
                        instructionsDraft, setInstructionsDraft, 8, 16),
                    hint(`${instructionsDraft.length} characters in the editor`
                        + (instructions.exists && instructionsDraft !== instructions.content ? ", unsaved changes." : ".")),
                    UI.FlowRow({ fillMaxWidth: true, spacing: 12, runSpacing: 6, itemVerticalAlignment: "center" }, [
                        UI.Button({
                            enabled: !instructionsBusy,
                            onClick: () => instructionsRequest("save"),
                        }, UI.Text({
                            text: instructionsBusy ? "Saving…" : instructions.exists ? "Save instructions" : "Create instructions file",
                            inheritStyle: true,
                        })),
                        UI.OutlinedButton({
                            enabled: !instructionsBusy,
                            onClick: () => instructionsRequest("read", { workspace: instructions.workspace }),
                        }, UI.Text({ text: "Reload from disk", inheritStyle: true })),
                        ...(instructionsConflict ? [UI.OutlinedButton({
                            enabled: !instructionsBusy,
                            onClick: () => instructionsRequest("save", { force: true }),
                        }, UI.Text({ text: "Force overwrite", inheritStyle: true }))] : []),
                    ]),
                ] : []),
                ...(instructionsNotice !== "" ? [UI.Text({ text: instructionsNotice, style: "bodySmall", color: colors.onSurfaceVariant })] : []),
                ...(instructionsError !== "" ? [UI.Text({ text: instructionsError, style: "bodySmall", color: colors.error })] : []),
            ]),
            section("Verification and file scope", [
                switchRow("Verification requirements", "Add explicit check instructions to the prompt", verificationEnabled, setVerificationEnabled),
                textField("check-command", "Check command", checkCommand, setCheckCommand),
                hint("For example: npm test. Leave empty to require the smallest relevant existing check."),
                textField("check-timeout", "Check timeout seconds (1 or more)", checkTimeoutSeconds, setCheckTimeoutSeconds),
                textField("max-failed", "Max failed verifications (0 is no limit)", maxFailedVerifications, setMaxFailedVerifications),
                switchRow("Diff review", "Require reviewing the diff for unrelated changes before reporting completion", diffReviewEnabled, setDiffReviewEnabled),
                textField("allowlist", "File scope allowlist, one path or pattern per line", allowlist, setAllowlist, 2, 6),
                textField("denylist", "File scope denylist, one path or pattern per line", denylist, setDenylist, 2, 6),
            ]),
            section("Git attribution and required checks", [
                switchRow("Attribution trailer on agent commits", "Default on. The git_commit tool appends the trailer below exactly once", gitAttributionEnabled, setGitAttributionEnabled),
                textField("git-attribution-trailer", "Trailer format, {agent} is replaced with the agent name", gitAttributionTrailer, setGitAttributionTrailer),
                textField("git-attribution-agent", "Agent name for {agent}", gitAttributionAgentName, setGitAttributionAgentName),
                hint("Defaults: trailer Co-Authored-By: {agent} <agent@operit.local>, agent name Operit 3 Agent. Only agent commits made through the git_commit tool get the trailer. User commits are never rewritten, and shell git commands in a terminal are not intercepted, so a shell commit would miss the trailer."),
                switchRow("Trailer on merge commits", "Default off. When on, git_merge adds the trailer and forces a merge commit so it has a commit to live on", gitAttributionIncludeMerge, setGitAttributionIncludeMerge),
                switchRow("Trailer on amend", "Default off. Amend keeps the original author either way", gitAttributionIncludeAmend, setGitAttributionIncludeAmend),
                UI.Divider({ color: colors.outlineVariant }),
                switchRow("Required commit checks", "Default off. When on, checks run before delivery and before a subagent handoff completes, and failure blocks both", requiredChecksEnabled, setRequiredChecksEnabled),
                textField("required-checks-default", "Default check commands, one per line", requiredChecksDefault, setRequiredChecksDefault, 2, 6),
                textField("required-checks-per-workspace", "Per-workspace check commands (JSON)", requiredChecksPerWorkspaceText, setRequiredChecksPerWorkspaceText, 3, 8),
                hint("JSON object mapping an exact workspace path to its check commands, one per line, replacing the default list for that workspace. No limit on workspace count or command count. Example: {\"/workspace/app\": \"npm test\\nnpm run lint\"}. Every run records the exact command and exit status. A failure or timeout blocks delivery and subagent handoff until the checks pass or you explicitly override with a reason. When checks are off or none are configured, the recorded state says not_configured instead of silently skipping."),
                textField("required-check-timeout", "Check timeout seconds per command (0 is no timeout)", requiredCheckTimeoutSeconds, setRequiredCheckTimeoutSeconds),
                hint("Default 300 seconds. A timed out check blocks like a failure and is recorded as timed out. The host cannot kill the command, so it may keep running on the device."),
            ]),
            section("Project memory", [
                switchRow("Project memory", "Append conversation summaries in the background", memory, setMemory),
                textField("memory-path", "Memory file path", memoryPathLeaf, setMemoryPathLeaf),
                hint("Relative path inside the project or conversation output directory. Changing it starts a new timeline file; queued summaries keep their original destination."),
                switchRow("Auto-load memory", "Load recent timeline entries into every prompt instead of searching on demand", memoryAutoLoad, setMemoryAutoLoad),
                textField("memory-auto-load-max", "Auto-load max characters (0 or more)", memoryAutoLoadMaxChars, setMemoryAutoLoadMaxChars),
                textField("memory-max-entries", "Max entries kept (0 is unlimited)", memoryMaxEntries, setMemoryMaxEntries),
                textField("memory-max-chars", "Max timeline characters kept (0 is unlimited)", memoryMaxChars, setMemoryMaxChars),
                hint("Retention prunes oldest entries after each append. The newest entry is never pruned."),
                textField("memory-summary-words", "Summary max words (1 or more)", memorySummaryMaxWords, setMemorySummaryMaxWords),
                textField("memory-window", "Extraction window characters (1 or more)", memoryExtractionWindowChars, setMemoryExtractionWindowChars),
                textField("memory-history", "History messages considered (1 or more)", memoryHistoryLimit, setMemoryHistoryLimit),
                UI.Divider({ color: colors.outlineVariant }),
                UI.Text({
                    text: `Queue: ${snapshot.pending} pending · ${snapshot.errors.length} failed`,
                    style: "labelMedium",
                    color: colors.onSurfaceVariant,
                }),
                ...snapshot.errors.map((error) => UI.Text({ text: error, style: "bodySmall", color: colors.error })),
                ...(snapshot.errors.length > 0 ? [UI.OutlinedButton({
                    enabled: !busy,
                    onClick: () => request("retry"),
                }, UI.Text({ text: activeAction === "retry" ? "Retrying…" : "Retry failed summaries", inheritStyle: true }))] : []),
            ]),
            section("Workspace code index (repo map)", [
                switchRow("Workspace code index", "Inject a compact project symbol map into context so the agent understands codebase structure without extra searches", repoMapEnabled, setRepoMapEnabled),
                hint("Symbols are regex-extracted declarations, not a full AST or language server. The index is stored per workspace in Coding Suite data, nothing is written into the workspace, and it refreshes incrementally on every prompt."),
                textField("repo-map-max-tokens", "Token budget for the injected map (0 is unlimited)", repoMapMaxTokens, setRepoMapMaxTokens),
                textField("repo-map-max-files", "Max files indexed per workspace (0 is unlimited)", repoMapMaxFiles, setRepoMapMaxFiles),
                textField("repo-map-max-symbols", "Max symbols per file (1 or more)", repoMapMaxSymbols, setRepoMapMaxSymbols),
                textField("repo-map-max-file-chars", "Max file characters read (0 is unlimited)", repoMapMaxFileChars, setRepoMapMaxFileChars),
                switchRow("Include hidden files", "Index dot-files and dot-directories that are not in the ignore list", repoMapIncludeHidden, setRepoMapIncludeHidden),
                textField("repo-map-ignore-dirs", "Ignored directory names, one per line", repoMapIgnoreDirs, setRepoMapIgnoreDirs, 2, 8),
                textField("repo-map-extra-extensions", "Extra file extensions to index, comma separated", repoMapExtraExtensions, setRepoMapExtraExtensions),
                UI.Divider({ color: colors.outlineVariant }),
                UI.Text({
                    text: snapshot.repoMapIndexes.length === 0
                        ? "No workspace index stored yet. Open a chat with a workspace bound, or rebuild after binding one."
                        : "Stored indexes: " + snapshot.repoMapIndexes.length,
                    style: "labelMedium",
                    color: colors.onSurfaceVariant,
                }),
                ...snapshot.repoMapIndexes.map((index) => UI.Text({
                    text: `${index.workspace}: ${index.files} files, ${index.symbols} symbols, ${index.bytes} bytes, updated ${new Date(index.updatedAt).toISOString()}`
                        + (index.truncatedByLimit ? `, truncated from ${index.totalFilesSeen} indexable files by the max files setting` : "")
                        + (index.skippedLargeFiles > 0 ? `, ${index.skippedLargeFiles} large files skipped` : ""),
                    style: "bodySmall",
                    color: colors.onSurfaceVariant,
                })),
                UI.FlowRow({ fillMaxWidth: true, spacing: 12, runSpacing: 6, itemVerticalAlignment: "center" }, [
                    UI.OutlinedButton({
                        enabled: !busy,
                        onClick: () => request("repoMapRebuild"),
                    }, UI.Text({ text: activeAction === "repoMapRebuild" ? "Rebuilding…" : "Rebuild indexes", inheritStyle: true })),
                    UI.OutlinedButton({
                        enabled: !busy,
                        onClick: () => request("repoMapClear"),
                    }, UI.Text({ text: activeAction === "repoMapClear" ? "Clearing…" : "Clear indexes", inheritStyle: true })),
                ]),
            ]),
            UI.FlowRow({ fillMaxWidth: true, spacing: 12, runSpacing: 6, itemVerticalAlignment: "center" }, [
                UI.Button({
                    enabled: !busy && hasChanges,
                    onClick: () => request("save"),
                }, UI.Text({ text: activeAction === "save" ? "Saving…" : "Save settings", inheritStyle: true })),
                UI.OutlinedButton({
                    enabled: !busy,
                    onClick: () => request("reset"),
                }, UI.Text({ text: activeAction === "reset" ? "Resetting…" : "Reset all settings", inheritStyle: true })),
                ...(hasChanges ? [UI.Text({ text: "You have unsaved changes", style: "bodySmall", color: colors.onSurfaceVariant })] : []),
            ]),
        );
    } else if (requestError === "") {
        content.push(UI.Text({ text: "Loading settings…", style: "bodyMedium", color: colors.onSurfaceVariant }));
    }

    if (notice !== "") {
        content.push(UI.Text({ text: notice, style: "bodySmall", color: colors.onSurfaceVariant }));
    }
    if (requestError !== "") {
        content.push(UI.Text({ text: requestError, style: "bodyMedium", color: colors.error }));
        if (snapshot === null) {
            content.push(UI.OutlinedButton({ onClick: () => request("read") },
                UI.Text({ text: "Reload", inheritStyle: true })));
        }
    }

    return UI.ScrollArea({ key: "coding-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true },
        UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) },
            UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
