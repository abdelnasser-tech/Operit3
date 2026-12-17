"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROUTE = "toolpkg:com.operit.visible_browser:ui:browser";
const screen_1 = require("./ui/browser/index.ui.js");

// Shared current-URL state, updated by the browser_open tool and read by the page.
let currentUrl = "https://gemini.google.com/app";
let currentState = { url: currentUrl, title: "", loading: false, canGoBack: false };
// Agent-control bridge: the Browser page (UI runtime) registers its
// context key here on load; agent tools route commands back to that
// exact UI instance (same pattern as com.operit.office editors).
let pageContextKey = null;
let pageRegisteredAt = 0;

// Main-runtime IPC: the subpackage tool runs in the sandbox context and
// reaches this main context through ToolPkg.ipc.
ToolPkg.ipc.on("visible_browser.open", async (payload) => {
    const url = (payload && payload.url) || currentUrl;
    currentUrl = url;
    return { ok: true, url: currentUrl, route: exports.ROUTE };
});
ToolPkg.ipc.on("visible_browser.get_url", async () => ({ url: currentUrl }));
ToolPkg.ipc.on("visible_browser.set_url", async (payload) => {
    if (payload && payload.url) currentUrl = String(payload.url);
    return { ok: true, url: currentUrl };
});
ToolPkg.ipc.on("visible_browser.set_state", async (payload) => {
    if (payload) currentState = Object.assign({}, currentState, payload);
    return { ok: true, state: currentState };
});
// Diagnostics: which package provides the active Browser screen, so a
// user or builder never confuses this plugin with the built-in
// BrowserScreen. Carried over from device v0.1.6, now built in.
const BROWSER_PROVIDER = {
    packageId: "com.operit.visible_browser",
    kind: "built-in toolpkg (upgrades device v0.1.5/v0.1.6 in place)",
    route: exports.ROUTE,
    version: "0.2.2",
    note: "Visible Browser screen is provided by com.operit.visible_browser. The built-in Browser screen is separate and shows its build head in its overflow menu.",
};
ToolPkg.ipc.on("visible_browser.get_state", async () => ({
    state: Object.assign({}, currentState, {
        attached: !!pageContextKey,
        registeredAt: pageRegisteredAt || null,
        browserProvider: BROWSER_PROVIDER,
    }),
}));
ToolPkg.ipc.on("visible_browser.diagnostics", async () => ({
    ok: true,
    browserProvider: BROWSER_PROVIDER,
    attached: !!pageContextKey,
    registeredAt: pageRegisteredAt || null,
    currentUrl: currentUrl,
    state: currentState,
}));

// Bridge registry + command router (called by the page and the tools).
ToolPkg.ipc.on("visible_browser.registry", async (payload, meta) => {
    const kind = payload && payload.kind;
    if (kind === "register") {
        if (meta && meta.callerContextKey) {
            pageContextKey = meta.callerContextKey;
            pageRegisteredAt = Date.now();
        }
        return { ok: !!pageContextKey };
    }
    if (kind === "unregister") {
        if (meta && meta.callerContextKey === pageContextKey) {
            pageContextKey = null;
            pageRegisteredAt = 0;
        }
        return { ok: true };
    }
    if (kind === "command") {
        if (!pageContextKey) {
            return {
                ok: false,
                error: "browser bridge not attached: open the Browser page (sidebar) once so the page registers, then retry",
            };
        }
        try {
            const res = await ToolPkg.ipc.call("visible_browser.command", payload.command || {}, {
                targetRuntime: "ui",
                targetContextKey: pageContextKey,
            });
            return res && res.ok !== undefined ? res : { ok: true, result: res };
        } catch (e) {
            return { ok: false, error: String(e) };
        }
    }
    return { ok: false, error: "unknown registry kind: " + kind };
});

/** Registers the visible browser UI route and navigation entries. */
function registerToolPkg() {
    ToolPkg.registerUiRoute({
        id: "browser",
        route: exports.ROUTE,
        runtime: "compose_dsl",
        screen: screen_1.default,
        keepAlive: true,
        title: { zh: "Visible Browser", en: "Visible Browser" },
    });
    ToolPkg.registerNavigationEntry({
        id: "visible_browser_sidebar",
        route: exports.ROUTE,
        surface: "main_sidebar_plugins",
        title: { zh: "Visible Browser", en: "Visible Browser" },
        icon: "Language",
        order: 150,
    });
    ToolPkg.registerNavigationEntry({
        id: "visible_browser_toolbox",
        route: exports.ROUTE,
        surface: "toolbox",
        title: { zh: "Visible Browser", en: "Visible Browser" },
        icon: "Language",
        order: 150,
    });
    return true;
}
exports.registerToolPkg = registerToolPkg;