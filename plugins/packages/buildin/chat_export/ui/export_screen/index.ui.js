"use strict";
/**
 * Chat Export screen (com.operit.chat_export v1.1.0, built in).
 *
 * Every v1.0.0 control is preserved with the same state keys: browse
 * with search, sort (Recent, Messages, Created), select all, select
 * none, per chat selection, format MD, HTML, JSON, TXT, strip AI
 * reasoning, message preview, single and batch export, history tab,
 * and settings tab with max messages and output directory. The output
 * directory was read only text in v1.0.0 and is editable now, same
 * default. Colors come from ctx.theme so AMOLED Red stays pure black
 * with white text and red highlights. No Characters dependency.
 */
function Screen(ctx) {
    const [chats, setChats] = ctx.useState("chats", []);
    const [selectedIds, setSelectedIds] = ctx.useState("selectedIds", {});
    const [format, setFormat] = ctx.useState("format", "md");
    const [searchQuery, setSearchQuery] = ctx.useState("searchQuery", "");
    const [loading, setLoading] = ctx.useState("loading", false);
    const [exporting, setExporting] = ctx.useState("exporting", false);
    const [statusMsg, setStatusMsg] = ctx.useState("statusMsg", "");
    const [history, setHistory] = ctx.useState("history", []);
    const [currentTab, setCurrentTab] = ctx.useState("currentTab", "browse");
    const [previewChat, setPreviewChat] = ctx.useState("previewChat", null);
    const [previewMsgs, setPreviewMsgs] = ctx.useState("previewMsgs", []);
    const [previewLoading, setPreviewLoading] = ctx.useState("previewLoading", false);
    const [sortBy, setSortBy] = ctx.useState("sortBy", "updatedAt");
    const [messageLimit, setMessageLimit] = ctx.useState("messageLimit", "1000");
    const [stripReasoning, setStripReasoning] = ctx.useState("stripReasoning", false);
    const [outputDir, setOutputDir] = ctx.useState("outputDir", "/sdcard/Download/Operit/chat_exports/");

    const colors = (ctx.theme && ctx.theme.colorScheme) || {};
    const background = colors.themeBackground || "themeBackground";
    const surface = colors.surface || "surface";
    const onSurface = colors.onSurface || "onSurface";
    const muted = colors.onSurfaceVariant || "onSurfaceVariant";
    const primary = colors.primary || "primary";
    const onPrimary = colors.onPrimary || "onPrimary";
    const outline = colors.outlineVariant || "outlineVariant";
    const error = colors.error || "error";

    async function loadChats(sort) {
        setLoading(true);
        try {
            const result = await ToolPkg.ipc.call("export.get_chats", {
                sort_by: sort || sortBy,
                sort_order: "desc",
            });
            if (result && result.success) {
                setChats(result.chats || []);
            } else {
                setStatusMsg("Failed to load chats: " + ((result && result.error) || "unknown"));
            }
        } catch (e) {
            setStatusMsg("Error: " + ((e && e.message) || String(e)));
        }
        setLoading(false);
    }

    async function loadHistory() {
        try {
            const result = await ToolPkg.ipc.call("export.get_history");
            if (result && result.success) setHistory(result.history || []);
        } catch (e) { /* history is best effort */ }
    }

    ctx.useEffect(function () {
        loadChats();
        loadHistory();
    }, []);

    function toggleChat(chatId) {
        const next = Object.assign({}, selectedIds);
        if (next[chatId]) delete next[chatId];
        else next[chatId] = true;
        setSelectedIds(next);
    }

    function selectAll() {
        const next = {};
        chats.forEach(function (chat) {
            if ((chat.messageCount || 0) > 0) next[chat.id] = true;
        });
        setSelectedIds(next);
    }

    async function previewChatMessages(chat) {
        setPreviewChat(chat);
        setPreviewLoading(true);
        setPreviewMsgs([]);
        try {
            const result = await ToolPkg.ipc.call("export.get_messages", {
                chat_id: chat.id,
                limit: 50,
                order: "asc",
            });
            if (result && result.success) setPreviewMsgs(result.messages || []);
            else setStatusMsg("Preview failed: " + ((result && result.error) || "unknown"));
        } catch (e) {
            setStatusMsg("Preview failed: " + ((e && e.message) || String(e)));
        }
        setPreviewLoading(false);
    }

    async function doExport() {
        const ids = Object.keys(selectedIds).filter(function (k) { return selectedIds[k]; });
        if (ids.length === 0) {
            setStatusMsg("Please select at least one chat to export.");
            return;
        }
        setExporting(true);
        setStatusMsg("Exporting " + ids.length + " chat(s)...");
        try {
            if (ids.length === 1) {
                const result = await ToolPkg.ipc.call("export.do_export", {
                    chat_id: ids[0],
                    format: format,
                    output_dir: outputDir,
                    message_limit: parseInt(messageLimit, 10) || 1000,
                    strip_reasoning: stripReasoning,
                });
                if (result && result.success) {
                    setStatusMsg("Exported: " + result.record.file_path);
                    loadHistory();
                } else {
                    setStatusMsg("Export failed: " + ((result && result.error) || "unknown"));
                }
            } else {
                const result = await ToolPkg.ipc.call("export.batch_export", {
                    chat_ids: ids,
                    format: format,
                    output_dir: outputDir,
                    message_limit: parseInt(messageLimit, 10) || 500,
                    strip_reasoning: stripReasoning,
                });
                if (result && result.success) {
                    setStatusMsg("Exported " + result.succeeded + "/" + result.total + " chats" +
                        (result.failed > 0 ? " (" + result.failed + " failed)" : ""));
                    loadHistory();
                } else {
                    setStatusMsg("Batch export failed: " + ((result && result.error) || "unknown"));
                }
            }
        } catch (e) {
            setStatusMsg("Error: " + ((e && e.message) || String(e)));
        }
        setExporting(false);
    }

    const filteredChats = chats.filter(function (chat) {
        if (!searchQuery) return true;
        return (chat.title || "").toLowerCase().indexOf(searchQuery.toLowerCase()) >= 0;
    });
    const selectedCount = Object.keys(selectedIds).filter(function (k) { return selectedIds[k]; }).length;
    const sortLabel = sortBy === "updatedAt" ? "Recent" : sortBy === "messageCount" ? "Messages" : "Created";

    function tabButton(id, label) {
        const active = currentTab === id;
        return ctx.UI.Button({
            key: "tab-" + id,
            text: label,
            weight: 1,
            containerColor: active ? primary : surface,
            contentColor: active ? onPrimary : muted,
            onClick: function () {
                setCurrentTab(id);
                if (id === "history") loadHistory();
            },
        });
    }

    function chipButton(key, label, active, onClick) {
        return ctx.UI.Button({
            key: key,
            text: label,
            containerColor: active ? primary : surface,
            contentColor: active ? onPrimary : muted,
            onClick: onClick,
        });
    }

    function browseTab() {
        const rows = filteredChats.map(function (chat) {
            const selected = selectedIds[chat.id] === true;
            const hasMessages = (chat.messageCount || 0) > 0;
            return ctx.UI.Card({
                key: "chat-" + chat.id,
                fillMaxWidth: true,
                padding: 10,
                containerColor: surface,
                border: { width: 1, color: selected ? primary : outline },
            }, [
                ctx.UI.Row({ fillMaxWidth: true, spacing: 8 }, [
                    ctx.UI.Button({
                        key: "toggle-" + chat.id,
                        text: selected ? "[x]" : "[ ]",
                        enabled: hasMessages,
                        containerColor: selected ? primary : surface,
                        contentColor: selected ? onPrimary : muted,
                        onClick: function () { toggleChat(chat.id); },
                    }),
                    ctx.UI.Column({ weight: 1, spacing: 2 }, [
                        ctx.UI.Text({
                            text: (chat.title || "Untitled").substring(0, 60),
                            fontSize: 14,
                            fontWeight: "bold",
                            color: selected ? primary : onSurface,
                            maxLines: 1,
                            overflow: "ellipsis",
                        }),
                        ctx.UI.Text({
                            text: (chat.messageCount || 0) + " messages  " + String(chat.updatedAt || "").substring(0, 16),
                            fontSize: 11,
                            color: muted,
                            maxLines: 1,
                            overflow: "ellipsis",
                        }),
                    ]),
                    ctx.UI.Button({
                        key: "preview-" + chat.id,
                        text: "Preview",
                        containerColor: surface,
                        contentColor: muted,
                        onClick: function () { previewChatMessages(chat); },
                    }),
                ]),
            ]);
        });

        const children = [
            ctx.UI.Row({ key: "search-row", fillMaxWidth: true, spacing: 8 }, [
                ctx.UI.TextField({
                    key: "search",
                    weight: 1,
                    fillMaxWidth: true,
                    value: searchQuery,
                    onValueChange: setSearchQuery,
                    placeholder: "Search chats...",
                    singleLine: true,
                    maxLines: 1,
                    decoration: { filled: true, fillColor: surface, borderColor: outline, focusedBorderColor: primary },
                }),
                ctx.UI.Button({
                    key: "refresh",
                    text: loading ? "..." : "Refresh",
                    containerColor: surface,
                    contentColor: onSurface,
                    onClick: function () { loadChats(); },
                }),
            ]),
            ctx.UI.Row({ key: "select-row", fillMaxWidth: true, spacing: 8 }, [
                chipButton("sort", "Sort: " + sortLabel, false, function () {
                    const next = sortBy === "updatedAt" ? "messageCount" : sortBy === "messageCount" ? "createdAt" : "updatedAt";
                    setSortBy(next);
                    loadChats(next);
                }),
                chipButton("all", "All (" + chats.length + ")", false, selectAll),
                chipButton("none", "None", false, function () { setSelectedIds({}); }),
                ctx.UI.Text({ key: "selected", text: selectedCount + " selected", fontSize: 12, color: primary }),
            ]),
            ctx.UI.Row({ key: "format-row", fillMaxWidth: true, spacing: 8 },
                [ctx.UI.Text({ key: "format-label", text: "Format:", fontSize: 13, color: muted })].concat(
                    ["md", "html", "json", "txt"].map(function (fmt) {
                        return chipButton("fmt-" + fmt, fmt.toUpperCase(), format === fmt, function () { setFormat(fmt); });
                    }))),
            ctx.UI.Row({ key: "strip-row", fillMaxWidth: true, spacing: 8 }, [
                ctx.UI.Switch({
                    key: "strip",
                    checked: stripReasoning,
                    onCheckedChange: setStripReasoning,
                }),
                ctx.UI.Text({
                    key: "strip-label",
                    text: "Strip AI reasoning (remove think blocks)",
                    fontSize: 12,
                    color: stripReasoning ? primary : muted,
                }),
            ]),
            ctx.UI.LazyColumn({ key: "chat-list", weight: 1, fillMaxWidth: true, spacing: 6 },
                filteredChats.length === 0
                    ? [ctx.UI.Text({
                        key: "empty",
                        text: loading ? "Loading chats..." : "No chats found",
                        fontSize: 14,
                        color: muted,
                        padding: 20,
                    })]
                    : rows),
            ctx.UI.Button({
                key: "export",
                text: exporting ? "Exporting..." : "Export " + selectedCount + " Chat(s) as " + format.toUpperCase(),
                fillMaxWidth: true,
                enabled: selectedCount > 0 && !exporting,
                containerColor: primary,
                contentColor: onPrimary,
                onClick: doExport,
            }),
        ];
        if (previewChat) children.push(previewPanel());
        return ctx.UI.Column({ key: "browse", weight: 1, fillMaxWidth: true, spacing: 8 }, children);
    }

    function previewPanel() {
        const shown = previewMsgs.slice(0, 10);
        return ctx.UI.Card({
            key: "preview-panel",
            fillMaxWidth: true,
            padding: 12,
            containerColor: surface,
            border: { width: 1, color: outline },
        }, [
            ctx.UI.Row({ fillMaxWidth: true, spacing: 8 }, [
                ctx.UI.Text({
                    key: "preview-title",
                    text: "Preview: " + (previewChat.title || "Chat"),
                    fontSize: 14,
                    fontWeight: "bold",
                    color: onSurface,
                    weight: 1,
                    maxLines: 1,
                    overflow: "ellipsis",
                }),
                ctx.UI.Button({
                    key: "preview-close",
                    text: "Close",
                    containerColor: surface,
                    contentColor: muted,
                    onClick: function () { setPreviewChat(null); setPreviewMsgs([]); },
                }),
            ]),
            previewLoading
                ? ctx.UI.Text({ key: "preview-loading", text: "Loading preview...", fontSize: 12, color: muted })
                : ctx.UI.Column({ key: "preview-list", fillMaxWidth: true, spacing: 4 },
                    shown.map(function (msg, idx) {
                        const isUser = msg.sender === "user";
                        let text = String(msg.content || "");
                        if (stripReasoning) text = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
                        text = text.replace(/<[^>]+>/g, "").trim().substring(0, 150);
                        return ctx.UI.Column({ key: "preview-msg-" + idx, fillMaxWidth: true, spacing: 2 }, [
                            ctx.UI.Text({
                                text: (msg.roleName || (isUser ? "User" : "AI")),
                                fontSize: 11,
                                fontWeight: "bold",
                                color: isUser ? primary : onSurface,
                            }),
                            ctx.UI.Text({
                                text: text + (text.length >= 150 ? "..." : ""),
                                fontSize: 12,
                                color: muted,
                            }),
                        ]);
                    }).concat(previewMsgs.length > shown.length
                        ? [ctx.UI.Text({
                            key: "preview-more",
                            text: "Showing " + shown.length + " of " + previewMsgs.length + " loaded messages",
                            fontSize: 11,
                            color: muted,
                        })]
                        : [])),
            ctx.UI.Button({
                key: "preview-select",
                text: "Select and Export This Chat",
                fillMaxWidth: true,
                containerColor: surface,
                contentColor: primary,
                onClick: function () {
                    const next = {};
                    next[previewChat.id] = true;
                    setSelectedIds(next);
                },
            }),
        ]);
    }

    function historyTab() {
        if (history.length === 0) {
            return ctx.UI.Column({ key: "history", weight: 1, fillMaxWidth: true }, [
                ctx.UI.Text({
                    text: "No exports yet. Go to Browse to export chats.",
                    fontSize: 14,
                    color: muted,
                    padding: 20,
                }),
            ]);
        }
        return ctx.UI.LazyColumn({ key: "history", weight: 1, fillMaxWidth: true, spacing: 6 },
            history.map(function (record, idx) {
                return ctx.UI.Card({
                    key: "history-" + idx,
                    fillMaxWidth: true,
                    padding: 12,
                    containerColor: surface,
                    border: { width: 1, color: outline },
                }, [
                    ctx.UI.Column({ fillMaxWidth: true, spacing: 4 }, [
                        ctx.UI.Text({
                            text: record.chat_title || "Untitled",
                            fontSize: 14,
                            fontWeight: "bold",
                            color: onSurface,
                            maxLines: 1,
                            overflow: "ellipsis",
                        }),
                        ctx.UI.Text({
                            text: String(record.format || "").toUpperCase() + "  " +
                                (record.message_count || 0) + " messages  " +
                                new Date(record.timestamp).toLocaleString(),
                            fontSize: 11,
                            color: muted,
                        }),
                        ctx.UI.Text({
                            text: record.file_path || "",
                            fontSize: 10,
                            color: muted,
                            maxLines: 2,
                            overflow: "ellipsis",
                        }),
                    ]),
                ]);
            }));
    }

    function settingsTab() {
        return ctx.UI.Column({ key: "settings", weight: 1, fillMaxWidth: true, spacing: 8 }, [
            ctx.UI.Card({
                key: "settings-card",
                fillMaxWidth: true,
                padding: 16,
                containerColor: surface,
                border: { width: 1, color: outline },
            }, [
                ctx.UI.Column({ fillMaxWidth: true, spacing: 8 }, [
                    ctx.UI.Text({ text: "Export Settings", fontSize: 16, fontWeight: "bold", color: onSurface }),
                    ctx.UI.Text({ text: "Max messages per export:", fontSize: 13, color: muted }),
                    ctx.UI.TextField({
                        key: "message-limit",
                        fillMaxWidth: true,
                        value: messageLimit,
                        onValueChange: setMessageLimit,
                        singleLine: true,
                        maxLines: 1,
                        decoration: { filled: true, fillColor: background, borderColor: outline, focusedBorderColor: primary },
                    }),
                    ctx.UI.Text({ text: "Output directory:", fontSize: 13, color: muted }),
                    ctx.UI.TextField({
                        key: "output-dir",
                        fillMaxWidth: true,
                        value: outputDir,
                        onValueChange: setOutputDir,
                        singleLine: true,
                        maxLines: 1,
                        decoration: { filled: true, fillColor: background, borderColor: outline, focusedBorderColor: primary },
                    }),
                    ctx.UI.Row({ fillMaxWidth: true, spacing: 8 }, [
                        ctx.UI.Switch({
                            key: "settings-strip",
                            checked: stripReasoning,
                            onCheckedChange: setStripReasoning,
                        }),
                        ctx.UI.Text({
                            text: "Strip AI reasoning (remove think blocks)",
                            fontSize: 12,
                            color: stripReasoning ? primary : muted,
                        }),
                    ]),
                    ctx.UI.Text({ text: "Formats:", fontSize: 13, color: muted }),
                    ctx.UI.Text({
                        text: "MD = Markdown (best for Obsidian/Notion)\nHTML = Web page (black theme)\nJSON = Full data backup\nTXT = Plain text (universal)",
                        fontSize: 12,
                        color: muted,
                    }),
                    ctx.UI.Text({
                        text: "Chat Export v1.1.0, com.operit.chat_export, built in. No Characters dependency.",
                        fontSize: 11,
                        color: muted,
                    }),
                ]),
            ]),
        ]);
    }

    const statusIsError = statusMsg.indexOf("failed") >= 0 || statusMsg.indexOf("Error") === 0 ||
        statusMsg.indexOf("Failed") === 0;

    return ctx.UI.Column({
        fillMaxSize: true,
        background: background,
        padding: 12,
        spacing: 8,
    }, [
        ctx.UI.Column({ key: "header", fillMaxWidth: true, spacing: 2 }, [
            ctx.UI.Text({ text: "Chat Export", fontSize: 22, fontWeight: "bold", color: onSurface }),
            ctx.UI.Text({ text: "Browse, preview and export conversations", fontSize: 13, color: muted }),
        ]),
        ctx.UI.Row({ key: "tabs", fillMaxWidth: true, spacing: 4 }, [
            tabButton("browse", "Browse"),
            tabButton("history", "History"),
            tabButton("settings", "Settings"),
        ]),
        currentTab === "history" ? historyTab() : currentTab === "settings" ? settingsTab() : browseTab(),
        statusMsg
            ? ctx.UI.Card({
                key: "status",
                fillMaxWidth: true,
                padding: 10,
                containerColor: surface,
                border: { width: 1, color: statusIsError ? error : primary },
            }, [
                ctx.UI.Text({
                    text: statusMsg,
                    fontSize: 13,
                    color: statusIsError ? error : onSurface,
                }),
            ])
            : null,
    ]);
}

exports.default = Screen;
