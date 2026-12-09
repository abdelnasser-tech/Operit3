import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";

type SettingsAction = "read" | "save" | "retry";

interface SettingsSnapshot {
    prompt: string;
    memoryEnabled: boolean;
    pending: number;
    errors: string[];
}

/** Presents the prompt editor and background memory controls in one scrollable page. */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [prompt, setPrompt] = ctx.useState("prompt", "");
    const [memory, setMemory] = ctx.useState("memory", true);
    const [snapshot, setSnapshot] = ctx.useState<SettingsSnapshot | null>("snapshot", null);
    const [activeAction, setActiveAction] = ctx.useState<SettingsAction | null>("active-action", null);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [requestError, setRequestError] = ctx.useState("request-error", "");
    const busy = activeAction !== null;

    /** Loads or updates the settings through the plugin's main runtime. */
    async function request(action: SettingsAction): Promise<void> {
        if (busy) return;
        setActiveAction(action);
        setNotice("");
        setRequestError("");
        try {
            const result = await ToolPkg.ipc.call<
                { action: SettingsAction; prompt: string; memoryEnabled: boolean },
                SettingsSnapshot
            >("coding.settings", { action, prompt, memoryEnabled: memory }, { targetRuntime: "main" });
            if (action === "read") {
                setPrompt(result.prompt);
                setMemory(result.memoryEnabled);
            }
            setSnapshot(result);
            if (action === "save") setNotice("Settings saved.");
            if (action === "retry") setNotice("Failed summaries have been re-queued.");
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
    function section(children: ComposeNode[]): ComposeNode {
        return UI.Card({
            fillMaxWidth: true,
            containerColor: colors.surfaceContainerLow,
            shape: { cornerRadius: 14 },
            border: { color: colors.outlineVariant, width: 1 },
            elevation: 0,
        }, UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, children));
    }

    const content: ComposeNode[] = [
        UI.Text({
            text: "While Coding Suite is enabled, character cards, character memory, and plugins that depend on character cards are paused. They are restored to their previous settings when it is disabled.",
            style: "bodyMedium",
            color: colors.onSurfaceVariant,
        }),
    ];

    if (snapshot !== null) {
        const hasChanges = prompt !== snapshot.prompt || memory !== snapshot.memoryEnabled;
        content.push(
            section([
                UI.Text({ text: "Coding prompt", style: "titleMedium", color: colors.onSurface }),
                UI.Text({ text: "The workspace AGENTS.md is added automatically.", style: "bodySmall", color: colors.onSurfaceVariant }),
                UI.TextField({
                    key: "coding-prompt-editor",
                    fillMaxWidth: true,
                    value: prompt,
                    onValueChange: setPrompt,
                    minLines: 6,
                    maxLines: 12,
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
            ]),
            section([
                UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
                    UI.Column({ weight: 1, spacing: 4 }, [
                        UI.Text({ text: "Project memory", style: "titleMedium", color: colors.onSurface }),
                        UI.Text({ text: "Append conversation summaries in the background", style: "bodySmall", color: colors.onSurfaceVariant }),
                    ]),
                    UI.Switch({ checked: memory, onCheckedChange: setMemory }),
                ]),
                UI.Text({
                    text: "Summaries are appended to .operit/coding-memory.md in the project or conversation output directory. The AI searches it on demand; memory is not loaded automatically.",
                    style: "bodyMedium",
                    color: colors.onSurfaceVariant,
                }),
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
