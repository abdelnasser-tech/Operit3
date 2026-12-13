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
        nodeId: str("nodeId"),
        deviceLabel: str("deviceLabel"),
        timeoutMs: num("timeoutMs"),
        group: str("group"),
        createNewChat: bool("createNewChat"),
        chatId: str("chatId"),
        createIfNone: bool("createIfNone"),
        showFloating: bool("showFloating"),
        floatingMode: str("floatingMode"),
        autoEnterVoiceChat: bool("autoEnterVoiceChat"),
        keepFloatingIfExists: bool("keepFloatingIfExists"),
        floatingStartTimeoutMs: num("floatingStartTimeoutMs"),
        autoExitAfterMs: num("autoExitAfterMs"),
        stopAfter: bool("stopAfter"),
        notifyReply: bool("notifyReply"),
        setAsCurrentChat: bool("setAsCurrentChat"),
        includeCatalogNames: bool("includeCatalogNames"),
        catalogNameLimit: num("catalogNameLimit"),
        allowRemoteToolCall: bool("allowRemoteToolCall"),
        allowedToolPrefixes: str("allowedToolPrefixes"),
        blockedToolPrefixes: str("blockedToolPrefixes"),
        maxMessageChars: num("maxMessageChars"),
        resultMaxChars: num("resultMaxChars"),
    };
}
function healthLines(health) {
    if (!health)
        return [];
    if (health.success !== true)
        return [`Connection: Failed`, `Error: ${String(health.error ?? "unknown")}`];
    const lines = [
        "Connection: Connected over peer-link",
        `Node ID: ${String(health.nodeId ?? "")}`,
        `Remote tools: ${String(health.toolCount ?? 0)}`,
        `Round trip: ${String(health.roundTripMs ?? 0)} ms`,
    ];
    if (health.deviceLabel)
        lines.push(`Device label: ${String(health.deviceLabel)}`);
    const names = health.toolNames;
    if (Array.isArray(names) && names.length > 0) {
        lines.push(`Tools: ${names.join(", ")}${health.toolNamesTruncated ? ", ..." : ""}`);
    }
    return lines;
}
/**
 * Remote Operit Setup: the Operit 1 setup screen on peer-link.
 * Pair first, paste the device ID, save and test. Every stored
 * default the tools read is on this screen, none is hidden.
 */
function Settings(ctx) {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [form, setForm] = ctx.useState("form", configToForm((0, config_1.defaultRemoteOperitConfig)()));
    const [loaded, setLoaded] = ctx.useState("loaded", false);
    const [activeAction, setActiveAction] = ctx.useState("active-action", null);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [requestError, setRequestError] = ctx.useState("request-error", "");
    const [status, setStatus] = ctx.useState("status", []);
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
            const result = await ToolPkg.ipc.call("remote_operit.settings", { action, ...formToConfig(form) }, { targetRuntime: "main" });
            setForm(configToForm(result.config));
            setLoaded(true);
            if (action === "save")
                setNotice("Configuration saved and remote_operit is enabled.");
            if (action === "test") {
                setStatus(healthLines(result.health));
                setNotice(result.health?.success === true
                    ? "Configuration saved. Paired device answered over peer-link."
                    : "Configuration saved, but the connection test failed.");
            }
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
            ...options.map((option) => option === value
                ? UI.Button({ onClick: () => set(key, option) }, UI.Text({ text: option, color: colors.onPrimary }))
                : UI.OutlinedButton({ onClick: () => set(key, option) }, UI.Text({ text: option, inheritStyle: true }))),
        ]);
    }
    function textRow(key, title, help) {
        return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            UI.TextField({
                key: "remote-operit-" + key,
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
            text: "Let this Operit call another Operit device over the authenticated peer-link transport. Pair the devices first in Settings, Runtime, Device Space, then paste the other device ID here. No LAN URL or Bearer token, pairing is the credential. After saving, remote_operit_chat forwards work to that device, and remote_operit_call_tool runs one named tool there.",
            style: "bodyMedium",
            color: colors.onSurfaceVariant,
        }),
    ];
    if (loaded) {
        content.push(section("Connection Config", [
            textRow("nodeId", "Paired device node ID", "Exact device ID from Settings, Runtime, Device Space on the paired device list. Empty means use the REMOTE_OPERIT_NODE_ID env value."),
            textRow("deviceLabel", "Device label", "Human name shown in tool results, for example Tablet. Empty means use REMOTE_OPERIT_DEVICE_LABEL."),
            textRow("timeoutMs", "Request timeout ms (1000-86400000)", "Peer-link call timeout, including connection and permission checks. Default 60000, the Operit 1 default."),
        ]), section("Chat Defaults", [
            textRow("group", "Chat group", "Remote chat group (folder) applied to the target chat. Empty means leave the group alone."),
            toggleRow("createNewChat", "Create new chat by default", "remote_operit_chat starts a fresh remote chat unless told otherwise."),
            textRow("chatId", "Default chat ID", "Target remote chat when not creating a new one. Empty means the remote current chat."),
            toggleRow("createIfNone", "Create chat if none exists", "When the remote device has no chat at all, create one instead of failing. Operit 1 default on."),
            toggleRow("notifyReply", "Notify on reply", "Ask the remote device to notify when the reply lands."),
            toggleRow("setAsCurrentChat", "Set as current chat", "Make the target chat the remote current chat."),
            textRow("maxMessageChars", "Max message chars (0 = no limit)", "Reject longer chat messages before sending."),
            textRow("resultMaxChars", "Result max chars (0 = no limit)", "Truncate the returned reply, the result says when it truncated."),
        ]), section("Floating Window on Remote Device", [
            toggleRow("showFloating", "Show floating window", "Start the floating chat service on the remote device and run the chat there."),
            choiceRow("floatingMode", "Floating mode", "Window mode used when the floating service starts.", config_1.FLOATING_MODES),
            toggleRow("autoEnterVoiceChat", "Auto enter voice chat", "Enter voice chat right after the floating service starts."),
            toggleRow("keepFloatingIfExists", "Keep existing floating service", "Reuse a running floating service instead of replacing it."),
            textRow("floatingStartTimeoutMs", "Floating start timeout ms (1000-120000)", "Maximum wait for the floating service to start. Default 10000."),
            textRow("autoExitAfterMs", "Auto exit after ms (-1 = never)", "Stop the floating service this long after each chat. -1 disables auto exit, the Operit 1 default."),
            toggleRow("stopAfter", "Stop service after request", "Stop the remote chat service right after each chat finishes."),
        ]), section("Remote Tools", [
            toggleRow("includeCatalogNames", "Include tool names in test", "Connection test and catalog listings return tool names, not just counts."),
            textRow("catalogNameLimit", "Catalog name limit (0-500)", "Cap on tool names returned by catalog listings. Default 50."),
            toggleRow("allowRemoteToolCall", "Allow remote tool calls", "remote_operit_call_tool runs a named tool on the paired device. Off makes that tool refuse."),
            textRow("allowedToolPrefixes", "Allowed tool prefixes", "Comma-separated tool name prefixes allowed for remote tool calls. Empty means all tools allowed."),
            textRow("blockedToolPrefixes", "Blocked tool prefixes", "Comma-separated tool name prefixes blocked for remote tool calls. Empty means none blocked."),
        ]), UI.Button({
            modifier: M.fillMaxWidth(),
            enabled: !busy,
            onClick: () => { void request("save"); },
        }, UI.Text({ text: busy ? "Saving..." : "Save and Enable", color: colors.onPrimary })), UI.OutlinedButton({
            modifier: M.fillMaxWidth(),
            enabled: !busy,
            onClick: () => { void request("test"); },
        }, UI.Text({ text: busy ? "Checking..." : "Save and Test", inheritStyle: true })));
        if (status.length > 0) {
            content.push(section("Connection Status", status.map((line) => UI.Text({ text: line, style: "bodyMedium", color: colors.onSurface }))));
        }
        content.push(section("How To Use", [
            UI.Text({
                text: "Use remote_operit_chat when the other device has files, apps, permissions, or context that this device does not. Example: message \"Inspect the latest logs in the download directory and summarize anomalies\", group \"ops\", create_new_chat false, show_floating false, stop_after true. It forwards group, create_new_chat, chat_id, create_if_none, show_floating, auto_exit_after_ms, and stop_after, plus the peer-link options above.",
                style: "bodyMedium",
                color: colors.onSurfaceVariant,
            }),
        ]));
        if (notice)
            content.push(UI.Text({ text: notice, style: "bodyMedium", color: colors.primary }));
        if (requestError)
            content.push(UI.Text({ text: requestError, style: "bodyMedium", color: colors.error }));
    }
    return UI.ScrollArea({ key: "remote-operit-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true }, UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) }, UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
