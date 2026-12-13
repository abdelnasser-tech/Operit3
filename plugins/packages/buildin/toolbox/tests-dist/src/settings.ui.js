"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = Settings;
const config_1 = require("./config");
function configToForm(cfg) {
    const form = {};
    for (const [key, value] of Object.entries(cfg)) {
        form[key] = typeof value === "boolean" ? value : String(value);
    }
    return form;
}
function formToConfig(form) {
    const num = (key) => parseFloat(String(form[key] ?? ""));
    const bool = (key) => form[key] === true;
    const str = (key) => String(form[key] ?? "");
    return {
        angleUnit: str("angleUnit"),
        notation: str("notation"),
        decimalPlaces: num("decimalPlaces"),
        significantDigits: num("significantDigits"),
        unitDecimalPlaces: num("unitDecimalPlaces"),
        hexBytesPerLine: num("hexBytesPerLine"),
        hexUppercase: bool("hexUppercase"),
        hexShowAscii: bool("hexShowAscii"),
        hexMaxBytes: num("hexMaxBytes"),
        convertFromFormat: str("convertFromFormat"),
        convertToFormat: str("convertToFormat"),
        convertDelimiter: str("convertDelimiter") === "tab" ? "\t" : str("convertDelimiter"),
        convertHeaderRow: bool("convertHeaderRow"),
        convertInferTypes: bool("convertInferTypes"),
        convertJsonIndent: num("convertJsonIndent"),
        readerMode: str("readerMode"),
        readerMaxChars: num("readerMaxChars"),
        readerIncludeLinks: bool("readerIncludeLinks"),
        readerIncludeImageLinks: bool("readerIncludeImageLinks"),
        readerUserAgent: str("readerUserAgent"),
        readerUserAgentPreset: str("readerUserAgentPreset"),
        ffmpegBinary: str("ffmpegBinary"),
        ffprobeBinary: str("ffprobeBinary"),
        ffmpegTimeoutMs: num("ffmpegTimeoutMs"),
        ffmpegOverwrite: bool("ffmpegOverwrite"),
        ffmpegExtraArgs: str("ffmpegExtraArgs"),
        sqliteBinary: str("sqliteBinary"),
        sqliteReadonly: bool("sqliteReadonly"),
        sqliteMaxRows: num("sqliteMaxRows"),
        sqliteOutputFormat: str("sqliteOutputFormat"),
        sqliteTimeoutMs: num("sqliteTimeoutMs"),
        htmlInlineCss: bool("htmlInlineCss"),
        htmlInlineJs: bool("htmlInlineJs"),
        htmlInlineImages: bool("htmlInlineImages"),
        htmlMinify: bool("htmlMinify"),
        htmlStripComments: bool("htmlStripComments"),
        htmlCharset: str("htmlCharset"),
        htmlEnsureViewport: bool("htmlEnsureViewport"),
        intentDryRun: bool("intentDryRun"),
        intentUser: str("intentUser"),
        intentTimeoutMs: num("intentTimeoutMs"),
        perfSections: str("perfSections"),
        perfTimeoutMs: num("perfTimeoutMs"),
        uiDumpPath: str("uiDumpPath"),
        uiOnlyClickable: bool("uiOnlyClickable"),
        uiOnlyWithText: bool("uiOnlyWithText"),
        uiMaxNodes: num("uiMaxNodes"),
        uiTimeoutMs: num("uiTimeoutMs"),
        toolTestRepeat: num("toolTestRepeat"),
        avatarMaxBytes: num("avatarMaxBytes"),
        avatarEmotionFallback: str("avatarEmotionFallback"),
    };
}
/** Settings screen: every Toolbox default is exposed, none is hidden. */
function Settings(ctx) {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [form, setForm] = ctx.useState("form", configToForm((0, config_1.defaultToolboxConfig)()));
    const [loaded, setLoaded] = ctx.useState("loaded", false);
    const [activeAction, setActiveAction] = ctx.useState("active-action", null);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [requestError, setRequestError] = ctx.useState("request-error", "");
    const busy = activeAction !== null;
    function set(key, value) {
        setForm({ ...form, [key]: value });
    }
    async function request(action) {
        if (busy)
            return;
        setActiveAction(action);
        setNotice("");
        setRequestError("");
        try {
            const result = await ToolPkg.ipc.call("toolbox.settings", { action, ...formToConfig(form) }, { targetRuntime: "main" });
            const next = configToForm(result);
            if (next.convertDelimiter === "\t")
                next.convertDelimiter = "tab";
            setForm(next);
            setLoaded(true);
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
    function load() {
        void request("read");
        return () => { };
    }
    ctx.useEffect("load", load, []);
    function section(title, children) {
        return UI.Card({
            fillMaxWidth: true,
            containerColor: colors.surfaceContainerLow,
            shape: { cornerRadius: 14 },
            border: { color: colors.outlineVariant, width: 1 },
            elevation: 0,
        }, UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, [
            UI.Text({ text: title, style: "titleLarge", color: colors.onSurface }),
            ...children,
        ]));
    }
    function toggleRow(key, title, help) {
        return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
            UI.Column({ weight: 1, spacing: 4 }, [
                UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
                UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            ]),
            UI.Switch({ checked: form[key] === true, onCheckedChange: (v) => set(key, v) }),
        ]);
    }
    function choiceRow(key, title, help, options) {
        const value = String(form[key] ?? "");
        return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            UI.Row({ fillMaxWidth: true, spacing: 8 }, options.map((option) => option === value
                ? UI.Button({ onClick: () => set(key, option) }, UI.Text({ text: option, color: colors.onPrimary }))
                : UI.OutlinedButton({ onClick: () => set(key, option) }, UI.Text({ text: option, inheritStyle: true })))),
        ]);
    }
    function textRow(key, title, help) {
        return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            UI.TextField({
                key: "toolbox-" + key,
                fillMaxWidth: true,
                value: String(form[key] ?? ""),
                onValueChange: (v) => set(key, v),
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
            text: "Toolbox brings back the Operit 1 calculator, hex editor, file converter, reader, ffmpeg, SQL viewer, HTML packager, Android intent, performance monitor, and UI debugger, plus statistics, unit conversion, tool testing, and avatar inspection. The defaults below apply whenever a tool call does not name its own option.",
            style: "bodyMedium",
            color: colors.onSurfaceVariant,
        }),
    ];
    if (loaded) {
        content.push(section("Calculator and units", [
            choiceRow("angleUnit", "Angle unit", "Trig and inverse trig in the calculator.", ["deg", "rad", "grad"]),
            choiceRow("notation", "Result notation", "auto uses significant digits, the rest use decimal places.", ["auto", "fixed", "scientific", "engineering"]),
            textRow("decimalPlaces", "Decimal places (0-15)", "For fixed, scientific, and engineering notation."),
            textRow("significantDigits", "Significant digits (1-17)", "For auto notation."),
            textRow("unitDecimalPlaces", "Unit decimal places (0-15)", "Formatted unit conversion results. The raw value is always returned too."),
        ]), section("Hex editor", [
            choiceRow("hexBytesPerLine", "Bytes per line", "Hex dump row width.", ["8", "16", "32"]),
            toggleRow("hexUppercase", "Uppercase hex", "Hex dump and search output in uppercase."),
            toggleRow("hexShowAscii", "Show ASCII gutter", "Printable bytes shown beside the hex dump."),
            textRow("hexMaxBytes", "Max file bytes (1024-16777216)", "Largest file the hex tools will load. Bigger files are refused, never truncated silently."),
        ]), section("Table conversion", [
            choiceRow("convertFromFormat", "Default from format", "Used when file_convert does not name from_format.", ["csv", "tsv", "json", "markdown"]),
            choiceRow("convertToFormat", "Default to format", "Used when file_convert does not name to_format.", ["csv", "tsv", "json", "markdown"]),
            choiceRow("convertDelimiter", "csv delimiter", "Ignored for tsv, which is always tab.", [",", ";", "|", "tab"]),
            toggleRow("convertHeaderRow", "Header row", "First row of csv, tsv, and markdown tables is a header."),
            toggleRow("convertInferTypes", "Infer cell types", "Numbers, booleans, and null are inferred from table cells."),
            textRow("convertJsonIndent", "JSON indent (0-8)", "Spaces per level in json output."),
        ]), section("Reader", [
            choiceRow("readerMode", "Fetch mode", "raw fetches HTML and extracts locally, visit uses the host page visit.", ["raw", "visit"]),
            textRow("readerMaxChars", "Max characters (1000-200000)", "Readable text cap. Truncation is always marked."),
            toggleRow("readerIncludeLinks", "Include links", "Append the page link list."),
            toggleRow("readerIncludeImageLinks", "Include image links", "Append image URLs."),
            textRow("readerUserAgent", "User agent", "Empty means host default."),
            textRow("readerUserAgentPreset", "User agent preset", "Host preset, visit mode only. Empty means host default."),
        ]), section("ffmpeg", [
            textRow("ffmpegBinary", "ffmpeg binary", "Name or path in the terminal environment."),
            textRow("ffprobeBinary", "ffprobe binary", "Name or path in the terminal environment."),
            textRow("ffmpegTimeoutMs", "Timeout ms (1000-3600000)", "ffmpeg and ffprobe timeout."),
            toggleRow("ffmpegOverwrite", "Overwrite output", "On passes -y, off passes -n so existing files are never clobbered silently."),
            textRow("ffmpegExtraArgs", "Extra arguments", "Raw ffmpeg arguments appended before the output path. Empty for none."),
        ]), section("SQL viewer", [
            textRow("sqliteBinary", "sqlite3 binary", "Name or path in the terminal environment."),
            toggleRow("sqliteReadonly", "Read-only by default", "One SELECT, WITH, EXPLAIN, or PRAGMA statement, write keywords rejected, -readonly passed to sqlite3."),
            textRow("sqliteMaxRows", "Max rows (1-100000)", "Row cap added to SELECT without LIMIT."),
            choiceRow("sqliteOutputFormat", "Output format", "sqlite3 CLI output mode.", ["json", "table", "csv", "list"]),
            textRow("sqliteTimeoutMs", "Timeout ms (1000-600000)", "sqlite3 timeout."),
        ]), section("HTML packager", [
            toggleRow("htmlInlineCss", "Inline stylesheets", "Local stylesheet links become style blocks."),
            toggleRow("htmlInlineJs", "Inline scripts", "Local script files become inline scripts."),
            toggleRow("htmlInlineImages", "Inline images", "Local images become data URIs."),
            toggleRow("htmlMinify", "Minify", "Collapse whitespace outside pre, textarea, script, and style blocks."),
            toggleRow("htmlStripComments", "Strip comments", "Remove HTML comments, conditional comments kept."),
            textRow("htmlCharset", "Charset", "Charset meta added when the page has none."),
            toggleRow("htmlEnsureViewport", "Ensure viewport", "Add a viewport meta when the page has none."),
        ]), section("Android intent and broadcast", [
            toggleRow("intentDryRun", "Dry run by default", "Print the exact am command without running it."),
            textRow("intentUser", "Default user", "current, all, foreground, or a numeric user id."),
            textRow("intentTimeoutMs", "Timeout ms (1000-600000)", "am command timeout."),
        ]), section("Performance monitor", [
            textRow("perfSections", "Default sections", "Comma separated: cpu, memory, battery, thermal, storage, uptime, load."),
            textRow("perfTimeoutMs", "Timeout ms (1000-600000)", "Collection command timeout."),
        ]), section("UI debugger", [
            textRow("uiDumpPath", "Dump path", "Device path uiautomator writes the hierarchy XML to."),
            toggleRow("uiOnlyClickable", "Clickable only", "Show clickable and long-clickable nodes only."),
            toggleRow("uiOnlyWithText", "Text only", "Show nodes with text or a content description only."),
            textRow("uiMaxNodes", "Max nodes (1-10000)", "Node cap in the parsed result. Truncation is always marked."),
            textRow("uiTimeoutMs", "Timeout ms (1000-600000)", "uiautomator dump timeout."),
        ]), section("Tool tester and avatar", [
            textRow("toolTestRepeat", "Tool test repeats (1-20)", "How many times tool_test runs the tool by default."),
            textRow("avatarMaxBytes", "Avatar max bytes", "Largest avatar file avatar_inspect will load."),
            textRow("avatarEmotionFallback", "Emotion fallback chain", "Comma separated animation names tried in order when an emotion has no match."),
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
    return UI.ScrollArea({ key: "toolbox-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true }, UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) }, UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
