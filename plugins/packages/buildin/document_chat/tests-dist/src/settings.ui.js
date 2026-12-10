"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = Settings;
/** Settings screen: every Document Chat option is exposed, none is hidden. */
function Settings(ctx) {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [workspaceRoot, setWorkspaceRoot] = ctx.useState("workspace-root", "");
    const [chunkChars, setChunkChars] = ctx.useState("chunk-chars", "2000");
    const [chunkOverlap, setChunkOverlap] = ctx.useState("chunk-overlap", "200");
    const [topK, setTopK] = ctx.useState("top-k", "5");
    const [maxAnswerChars, setMaxAnswerChars] = ctx.useState("max-answer-chars", "8000");
    const [extensions, setExtensions] = ctx.useState("extensions", ".md,.txt");
    const [includeHiddenFiles, setIncludeHiddenFiles] = ctx.useState("include-hidden-files", false);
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
            const result = await ToolPkg.ipc.call("document_chat.settings", {
                action,
                workspaceRoot,
                chunkChars: parseInt(chunkChars, 10),
                chunkOverlap: parseInt(chunkOverlap, 10),
                topK: parseInt(topK, 10),
                maxAnswerChars: parseInt(maxAnswerChars, 10),
                extensions,
                includeHiddenFiles,
            }, { targetRuntime: "main" });
            if (action === "read") {
                setWorkspaceRoot(result.workspaceRoot);
                setChunkChars(String(result.chunkChars));
                setChunkOverlap(String(result.chunkOverlap));
                setTopK(String(result.topK));
                setMaxAnswerChars(String(result.maxAnswerChars));
                setExtensions(result.extensions);
                setIncludeHiddenFiles(result.includeHiddenFiles);
            }
            setSnapshot(result);
            if (action === "save")
                setNotice("Settings saved. Changing chunk settings only affects documents ingested afterwards.");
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
    function textRow(key, title, help, value, onChange) {
        return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            UI.TextField({
                key,
                fillMaxWidth: true,
                value,
                onValueChange: onChange,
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
    const content = [
        UI.Text({
            text: "Document Chat ingests .md/.txt files from the workspace, splits them into chunks by heading, and answers questions from the retrieved passages with file and section citations. Retrieval is keyword search, not embeddings: it cannot find paraphrases or synonyms, and it only knows documents that were ingested.",
            style: "bodyMedium",
            color: colors.onSurfaceVariant,
        }),
    ];
    if (snapshot !== null) {
        content.push(section([
            textRow("workspace-root", "Workspace root", "Folder to ingest. Empty means the workspace root.", workspaceRoot, setWorkspaceRoot),
            textRow("chunk-chars", "Chunk size (characters, 500-8000)", "Max characters per chunk. Smaller chunks are more precise; larger chunks keep more context.", chunkChars, setChunkChars),
            textRow("chunk-overlap", "Chunk overlap (characters, 0-1000)", "Characters carried over between consecutive chunks so answers spanning a boundary are still found.", chunkOverlap, setChunkOverlap),
            textRow("top-k", "Chunks per question (1-10)", "How many ranked chunks are sent to the chat model for each answer.", topK, setTopK),
            textRow("max-answer-chars", "Max context per answer (1000-32000)", "Characters of retrieved passages sent to the model per answer.", maxAnswerChars, setMaxAnswerChars),
            textRow("extensions", "Document extensions", "Comma-separated, e.g. .md,.txt. Only these files are ingested.", extensions, setExtensions),
            UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
                UI.Column({ weight: 1, spacing: 4 }, [
                    UI.Text({ text: "Include hidden files", style: "titleMedium", color: colors.onSurface }),
                    UI.Text({ text: "Ingest dot-files and dot-directories too.", style: "bodySmall", color: colors.onSurfaceVariant }),
                ]),
                UI.Switch({ checked: includeHiddenFiles, onCheckedChange: setIncludeHiddenFiles }),
            ]),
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
    return UI.ScrollArea({ key: "document-chat-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true }, UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) }, UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
