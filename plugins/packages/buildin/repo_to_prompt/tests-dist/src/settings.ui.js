"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = Settings;
/** Settings screen: every repo-to-prompt option is exposed, none is hidden. */
function Settings(ctx) {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [outputFormat, setOutputFormat] = ctx.useState("output-format", "markdown");
    const [includeTree, setIncludeTree] = ctx.useState("include-tree", true);
    const [maxFileChars, setMaxFileChars] = ctx.useState("max-file-chars", "20000");
    const [maxTotalChars, setMaxTotalChars] = ctx.useState("max-total-chars", "100000");
    const [includeHiddenFiles, setIncludeHiddenFiles] = ctx.useState("include-hidden-files", false);
    const [extraIgnorePatterns, setExtraIgnorePatterns] = ctx.useState("extra-ignore-patterns", "");
    const [defaultRef, setDefaultRef] = ctx.useState("default-ref", "HEAD");
    const [snapshot, setSnapshot] = ctx.useState("snapshot", null);
    const [activeAction, setActiveAction] = ctx.useState("active-action", null);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [requestError, setRequestError] = ctx.useState("request-error", "");
    const busy = activeAction !== null;
    /** Loads or saves the settings through the plugin's main runtime. */
    async function request(action) {
        if (busy)
            return;
        setActiveAction(action);
        setNotice("");
        setRequestError("");
        try {
            const result = await ToolPkg.ipc.call("repo_to_prompt.settings", {
                action,
                outputFormat,
                includeTree,
                maxFileChars: parseInt(maxFileChars, 10),
                maxTotalChars: parseInt(maxTotalChars, 10),
                includeHiddenFiles,
                extraIgnorePatterns,
                defaultRef,
            }, { targetRuntime: "main" });
            if (action === "read") {
                setOutputFormat(result.outputFormat);
                setIncludeTree(result.includeTree);
                setMaxFileChars(String(result.maxFileChars));
                setMaxTotalChars(String(result.maxTotalChars));
                setIncludeHiddenFiles(result.includeHiddenFiles);
                setExtraIgnorePatterns(result.extraIgnorePatterns);
                setDefaultRef(result.defaultRef);
            }
            setSnapshot(result);
            if (action === "save")
                setNotice("Settings saved.");
        }
        catch (error) {
            setRequestError(error instanceof Error ? error.message : String(error));
        }
        finally {
            setActiveAction(null);
        }
    }
    /** Loads the current configuration when the settings route opens. */
    function load() {
        void request("read");
        return () => { };
    }
    ctx.useEffect("load", load, []);
    /** Groups related controls on a themed surface. */
    function section(children) {
        return UI.Card({
            fillMaxWidth: true,
            containerColor: colors.surfaceContainerLow,
            shape: { cornerRadius: 14 },
            border: { color: colors.outlineVariant, width: 1 },
            elevation: 0,
        }, UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, children));
    }
    /** One labeled text field. */
    function textRow(key, title, help, value, onChange, minLines = 1) {
        return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            UI.TextField({
                key,
                fillMaxWidth: true,
                value,
                onValueChange: onChange,
                minLines,
                maxLines: minLines === 1 ? 1 : 6,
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
    /** One labeled on/off row. */
    function toggleRow(title, help, checked, onChange) {
        return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
            UI.Column({ weight: 1, spacing: 4 }, [
                UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
                UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            ]),
            UI.Switch({ checked, onCheckedChange: onChange }),
        ]);
    }
    const content = [
        UI.Text({
            text: "Repo to Prompt turns a local folder or a GitHub repo into one prompt text: an ASCII file tree plus every included file's contents. Built-in ignore rules skip build output, dependencies, and binary files; per-call include/exclude patterns narrow it further. GitHub without a token is limited to 60 API requests per hour.",
            style: "bodyMedium",
            color: colors.onSurfaceVariant,
        }),
    ];
    if (snapshot !== null) {
        content.push(section([
            UI.Column({ fillMaxWidth: true, spacing: 6 }, [
                UI.Text({ text: "Output format", style: "titleMedium", color: colors.onSurface }),
                UI.Text({ text: "markdown uses fenced code blocks; xml uses Repomix-style tags.", style: "bodySmall", color: colors.onSurfaceVariant }),
                UI.Row({ fillMaxWidth: true, spacing: 8 }, [
                    outputFormat === "markdown"
                        ? UI.Button({ onClick: () => setOutputFormat("markdown") }, UI.Text({ text: "markdown", color: colors.onPrimary }))
                        : UI.OutlinedButton({ onClick: () => setOutputFormat("markdown") }, UI.Text({ text: "markdown", inheritStyle: true })),
                    outputFormat === "xml"
                        ? UI.Button({ onClick: () => setOutputFormat("xml") }, UI.Text({ text: "xml", color: colors.onPrimary }))
                        : UI.OutlinedButton({ onClick: () => setOutputFormat("xml") }, UI.Text({ text: "xml", inheritStyle: true })),
                ]),
            ]),
            toggleRow("Include file tree", "Put the ASCII file tree at the top of the prompt.", includeTree, setIncludeTree),
            textRow("max-file-chars", "Max characters per file (100-200000)", "Longer files are skipped with a note in the prompt.", maxFileChars, setMaxFileChars),
            textRow("max-total-chars", "Max characters total (1000-1000000)", "The prompt stops adding files at this cap and notes the truncation.", maxTotalChars, setMaxTotalChars),
            toggleRow("Include hidden files", "Include dot-files and dot-directories.", includeHiddenFiles, setIncludeHiddenFiles),
            textRow("extra-ignore-patterns", "Extra ignore patterns (one per line)", "Gitignore-style patterns on top of the built-in defaults, e.g. *.generated.ts", extraIgnorePatterns, setExtraIgnorePatterns, 3),
            textRow("default-ref", "Default GitHub ref", "Branch, tag, or commit used when the source names no ref. HEAD means the repo default branch.", defaultRef, setDefaultRef),
        ]), UI.Button({
            modifier: M.fillMaxWidth(),
            enabled: !busy,
            onClick: () => { void request("save"); },
        }, UI.Text({ text: busy ? "Saving..." : "Save settings", color: colors.onPrimary })));
        if (notice)
            content.push(UI.Text({ text: notice, style: "bodyMedium", color: colors.primary }));
        if (requestError)
            content.push(UI.Text({ text: requestError, style: "bodyMedium", color: colors.error }));
    }
    return UI.ScrollArea({ key: "repo-to-prompt-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true }, UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) }, UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
