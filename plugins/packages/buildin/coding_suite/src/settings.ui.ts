import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";

type SettingsAction = "read" | "save" | "retry" | "reset";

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
}

interface SettingsSnapshot extends CodingSettings {
    pending: number;
    errors: string[];
    defaultPrompt: string;
}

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
    }

    function buildSettings(): CodingSettings {
        let overrides: Record<string, string>;
        try {
            overrides = JSON.parse(overridesText || "{}");
        } catch (error) {
            throw new Error("Project prompt overrides must be valid JSON: "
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
        } catch (error) {
            setRequestError(error instanceof Error ? error.message : String(error));
        } finally {
            setActiveAction(null);
        }
    }

    /** Loads the current configuration when the settings route opens. */
    function load(): () => void {
        void request("read");
        return () => {};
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
            const { pending: _pending, errors: _errors, defaultPrompt: _defaultPrompt, ...saved } = snapshot;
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
                hint("JSON object mapping an exact workspace path to a prompt that replaces the coding prompt for that project. At most 50 projects, each prompt up to 20000 characters. Example: {\"/workspace/app\": \"Use pnpm only.\"}"),
            ]),
            section("Project instructions", [
                switchRow("Load project instructions", "Add the workspace instructions file to the system prompt", agentsMdEnabled, setAgentsMdEnabled),
                textField("agents-md-path", "Instructions file path", agentsMdPath, setAgentsMdPath),
                hint("Relative path inside the workspace. Parent segments and absolute paths are rejected."),
                textField("agents-md-max", "Max characters (0 is unlimited, max 200000)", agentsMdMaxChars, setAgentsMdMaxChars),
                hint("Longer files are truncated with a note telling the model to read the file directly for the rest."),
            ]),
            section("Verification and file scope", [
                switchRow("Verification requirements", "Add explicit check instructions to the prompt", verificationEnabled, setVerificationEnabled),
                textField("check-command", "Check command", checkCommand, setCheckCommand),
                hint("For example: npm test. Leave empty to require the smallest relevant existing check."),
                textField("check-timeout", "Check timeout seconds (1 to 3600)", checkTimeoutSeconds, setCheckTimeoutSeconds),
                textField("max-failed", "Max failed verifications (0 is no limit, max 20)", maxFailedVerifications, setMaxFailedVerifications),
                switchRow("Diff review", "Require reviewing the diff for unrelated changes before reporting completion", diffReviewEnabled, setDiffReviewEnabled),
                textField("allowlist", "File scope allowlist, one path or pattern per line", allowlist, setAllowlist, 2, 6),
                textField("denylist", "File scope denylist, one path or pattern per line", denylist, setDenylist, 2, 6),
            ]),
            section("Project memory", [
                switchRow("Project memory", "Append conversation summaries in the background", memory, setMemory),
                textField("memory-path", "Memory file path", memoryPathLeaf, setMemoryPathLeaf),
                hint("Relative path inside the project or conversation output directory. Changing it starts a new timeline file; queued summaries keep their original destination."),
                switchRow("Auto-load memory", "Load recent timeline entries into every prompt instead of searching on demand", memoryAutoLoad, setMemoryAutoLoad),
                textField("memory-auto-load-max", "Auto-load max characters (100 to 100000)", memoryAutoLoadMaxChars, setMemoryAutoLoadMaxChars),
                textField("memory-max-entries", "Max entries kept (0 is unlimited, max 10000)", memoryMaxEntries, setMemoryMaxEntries),
                textField("memory-max-chars", "Max timeline characters kept (0 is unlimited)", memoryMaxChars, setMemoryMaxChars),
                hint("Retention prunes oldest entries after each append. The newest entry is never pruned."),
                textField("memory-summary-words", "Summary max words (10 to 2000)", memorySummaryMaxWords, setMemorySummaryMaxWords),
                textField("memory-window", "Extraction window characters (1000 to 200000)", memoryExtractionWindowChars, setMemoryExtractionWindowChars),
                textField("memory-history", "History messages considered (1 to 100)", memoryHistoryLimit, setMemoryHistoryLimit),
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
