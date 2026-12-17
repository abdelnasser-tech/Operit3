/* METADATA
{
    "name": "browser_open",
    "api_version": "2.0.1",
    "description": {
        "en": "Open and control Operit 3's own visible internal browser (a real native WebView page with address bar and persistent cookies). Use to bring the browser up for the user to sign in or take over, then drive the live page in-process with bridge tools.",
        "default": "Open and control the visible internal browser."
    },
    "category": "Utility",
    "tools": [
        {
            "name": "browser_open",
            "description": "Open the visible internal browser at a URL (default: gemini.google.com/app). Asks the main runtime to navigate and points the user to the Browser page in the sidebar/toolbox to take over. Returns the route to open.",
            "parameters": [
                {
                    "name": "url",
                    "description": "URL to open in the visible browser.",
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "browser_status",
            "description": "Report the visible browser's current URL/title/loading state as last reported by the page, plus whether the agent bridge is attached.",
            "parameters": []
        },
        {
            "name": "browser_navigate",
            "description": "Navigate the live visible WebView to a URL in-process (no tapping). Requires the Browser page to be open once (bridge attaches on load).",
            "parameters": [
                {
                    "name": "url",
                    "description": "URL to load.",
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "browser_back",
            "description": "Go back in the live visible WebView's history.",
            "parameters": []
        },
        {
            "name": "browser_forward",
            "description": "Go forward in the live visible WebView's history.",
            "parameters": []
        },
        {
            "name": "browser_reload",
            "description": "Reload the live visible WebView page.",
            "parameters": []
        },
        {
            "name": "browser_snapshot",
            "description": "Return a DOM snapshot of visible interactive elements with stable refs ([ref=eN] label + bounds) from the live page. Run this before click/type.",
            "parameters": []
        },
        {
            "name": "browser_screenshot",
            "description": "Capture the visible page viewport as a PNG image file and return its path and image link. Viewport only: element and full-page capture fail loudly. Requires the Browser page to be open once (bridge attaches on load); a not-attached page is a clear error, never a blank image.",
            "parameters": [
                { "name": "type", "description": "Image format. Only png is supported on this host; jpeg fails loudly.", "type": "string", "required": false },
                { "name": "filename", "description": "Optional output file name or path.", "type": "string", "required": false },
                { "name": "ref", "description": "Optional element reference. Element capture is not supported and fails loudly.", "type": "string", "required": false },
                { "name": "element", "description": "Optional element description, kept for parity with the builtin browser tool.", "type": "string", "required": false },
                { "name": "fullPage", "description": "Full-page capture is not supported and fails loudly.", "type": "boolean", "required": false }
            ]
        },
        {
            "name": "browser_click",
            "description": "Click a snapshot element by ref in the live page.",
            "parameters": [
                {
                    "name": "ref",
                    "description": "Element ref from browser_snapshot, e.g. e12.",
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "browser_type",
            "description": "Set text into a snapshot input/composer element by ref (native value setter + input/change events).",
            "parameters": [
                {
                    "name": "ref",
                    "description": "Element ref from browser_snapshot, e.g. e12.",
                    "type": "string",
                    "required": true
                },
                {
                    "name": "text",
                    "description": "Text to set.",
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "browser_dialog",
            "description": "Report the page JavaScript dialog (alert, confirm, or prompt) currently waiting in the visible browser, or null. Evaluate, click, and navigate results also carry the dialog when one opens.",
            "parameters": []
        },
        {
            "name": "browser_dialog_accept",
            "description": "Accept the pending page dialog in the visible browser. For a prompt, text answers it; omit text to keep the prompt default.",
            "parameters": [
                {
                    "name": "text",
                    "description": "Prompt answer text. Only for prompt dialogs.",
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "browser_dialog_dismiss",
            "description": "Dismiss the pending page dialog in the visible browser. Confirm resolves false, prompt resolves null.",
            "parameters": []
        },
        {
            "name": "browser_diagnostics",
            "description": "Report which browser provider owns the visible screen: package, route, version, bridge attachment, current URL and state. Use when a screenshot or bug report could be either browser.",
            "parameters": []
        },
        {
            "name": "browser_wait_for",
            "description": "Wait for text, textGone, a selector, or a URL substring in the visible page. Timeout is an error naming the condition.",
            "parameters": [
                { "name": "text", "description": "Text to wait for.", "type": "string", "required": false },
                { "name": "textGone", "description": "Text to wait to disappear.", "type": "string", "required": false },
                { "name": "selector", "description": "CSS selector to wait for.", "type": "string", "required": false },
                { "name": "urlContains", "description": "URL substring to wait for.", "type": "string", "required": false },
                { "name": "networkIdle", "description": "Wait until page resource loading is idle.", "type": "boolean", "required": false },
                { "name": "timeoutMs", "description": "Timeout in milliseconds, default 10000.", "type": "number", "required": false }
            ]
        },
        {
            "name": "browser_scroll",
            "description": "Scroll the visible page by x and y pixels. Default y is 600.",
            "parameters": [
                { "name": "x", "description": "Horizontal pixels.", "type": "number", "required": false },
                { "name": "y", "description": "Vertical pixels.", "type": "number", "required": false }
            ]
        },
        {
            "name": "browser_extract",
            "description": "Extract visible page text and links from the live page, capped, with truncation reported.",
            "parameters": [
                { "name": "maxChars", "description": "Text cap, default 20000.", "type": "number", "required": false }
            ]
        },
        {
            "name": "browser_find",
            "description": "Find text or elements matching a CSS selector in the visible page. Returns match count and snippets, and can scroll the first match into view.",
            "parameters": [
                { "name": "text", "description": "Text to find; provide text or selector.", "type": "string", "required": false },
                { "name": "selector", "description": "CSS selector to find; provide text or selector.", "type": "string", "required": false },
                { "name": "maxResults", "description": "Maximum matches to return, default 20, maximum 100.", "type": "number", "required": false },
                { "name": "scrollToFirst", "description": "Scroll the first match into view.", "type": "boolean", "required": false },
                { "name": "caseSensitive", "description": "Case-sensitive text search.", "type": "boolean", "required": false }
            ]
        },
        {
            "name": "browser_storage",
            "description": "Read and write visible page cookies and web storage. Actions: get_cookies, set_cookie, delete_cookie, list_local, get_local, set_local, remove_local, clear_local, list_session, get_session, set_session, remove_session, clear_session, export_session, import_session. HttpOnly cookies are not readable from page script.",
            "parameters": [
                { "name": "action", "description": "Storage action name.", "type": "string", "required": true },
                { "name": "key", "description": "Cookie or storage key name.", "type": "string", "required": false },
                { "name": "value", "description": "Value to write.", "type": "string", "required": false },
                { "name": "days", "description": "Cookie lifetime in days for set_cookie; omitted means a session cookie.", "type": "number", "required": false },
                { "name": "path", "description": "Cookie path, default /.", "type": "string", "required": false },
                { "name": "data", "description": "Session export JSON for import_session.", "type": "string", "required": false }
            ]
        },
        {
            "name": "browser_evaluate",
            "description": "Evaluate a JavaScript expression in the live page and return its decoded result.",
            "parameters": [
                {
                    "name": "script",
                    "description": "JavaScript expression to evaluate.",
                    "type": "string",
                    "required": true
                }
            ]
        }
    ]
}
*/
"use strict";

/** Sends one command to the live Browser page via main's registry router.
 * Every failure is a clear error object: not attached, bridge call
 * threw, or the page reported an error. Never a blank success. */
async function sendCommand(command) {
    let res;
    try {
        res = await ToolPkg.ipc.call("visible_browser.registry", { kind: "command", command: command });
    } catch (e) {
        return {
            success: false,
            error: "browser bridge call failed: " + String(e) +
                ". If the Browser page was closed or the plugin reloaded, open the Browser page (sidebar) once so the bridge attaches, then retry",
            attached: false,
        };
    }
    if (!res || res.ok !== true) {
        const error = (res && res.error) ||
            "browser bridge not attached: open the Browser page (sidebar) once so the page registers, then retry";
        return { success: false, error: error, attached: false };
    }
    const out = { success: true };
    if (res.snapshot !== undefined) out.snapshot = res.snapshot;
    if (res.result !== undefined) out.result = res.result;
    if (res.url !== undefined) out.url = res.url;
    if (res.dialog !== undefined) out.dialog = res.dialog;
    return out;
}

/**
 * Opens Operit 3's visible internal browser at the requested URL.
 * Returns the UI route the user (or host) opens to see and drive it.
 */
async function browser_open(params) {
    const url = (params && params.url) || "https://gemini.google.com/app";
    const res = await ToolPkg.ipc.call("visible_browser.open", { url: url });
    return {
        success: true,
        browserProvider: "com.operit.visible_browser (built-in toolpkg, toolpkg:com.operit.visible_browser:ui:browser)",
        opened: res && res.url ? res.url : url,
        route: (res && res.route) || "toolpkg:com.operit.visible_browser:ui:browser",
        message: "Visible browser set to " + url + ". Open the Browser page (sidebar) to see and take over it.",
    };
}

/** Reports the visible browser's last known state and bridge attachment. */
async function browser_status(params) {
    const res = await ToolPkg.ipc.call("visible_browser.get_state");
    const state = (res && res.state) || {};
    return {
        success: true,
        browserProvider: (state.browserProvider && state.browserProvider.packageId) || "com.operit.visible_browser",
        url: state.url || null,
        title: state.title || null,
        loading: !!state.loading,
        canGoBack: !!state.canGoBack,
        attached: !!state.attached,
    };
}

/** Navigates the live WebView in-process. */
async function browser_navigate(params) {
    return sendCommand({ action: "navigate", url: params && params.url });
}

/** Goes back in the live WebView. */
async function browser_back() {
    return sendCommand({ action: "back" });
}

/** Goes forward in the live WebView. */
async function browser_forward() {
    return sendCommand({ action: "forward" });
}

/** Reloads the live WebView page. */
async function browser_reload() {
    return sendCommand({ action: "reload" });
}

/** Returns the live page's interactive-element snapshot with refs. */
async function browser_snapshot() {
    return sendCommand({ action: "snapshot" });
}

/** Captures the visible viewport as a PNG file, builtin take_screenshot shape. */
async function browser_screenshot(params) {
    const p = params || {};
    const type = String(p.type || "png").toLowerCase();
    if (type !== "png") {
        return { success: false, error: "visible browser screenshot type must be png on this host: " + type };
    }
    if (p.ref) {
        return { success: false, error: "visible browser captures the viewport only; element screenshots are not supported" };
    }
    if (p.fullPage) {
        return { success: false, error: "visible browser captures the viewport only; full-page screenshots are not supported" };
    }
    const res = await sendCommand({ action: "screenshot" });
    if (!res.success) return res;
    const dataUri = res.result && res.result.screenshot;
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUri || ""));
    if (!match) {
        return { success: false, error: "visible browser screenshot did not return PNG image data", attached: true };
    }
    let path = p.filename ? String(p.filename).trim() : "";
    if (!path) {
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        const rand = Math.floor(Math.random() * 1000000);
        path = OPERIT_CLEAN_ON_EXIT_DIR + "/visible_browser_screenshot_" + stamp + "_" + rand + ".png";
        await Tools.Files.mkdir(OPERIT_CLEAN_ON_EXIT_DIR, true);
    }
    await Tools.Files.writeBinary(path, match[1]);
    const image = await Tools.Media.registerFromPath({ type: "image", path: path });
    return {
        success: true,
        attached: true,
        file_path: path,
        image_link: image.link,
        url: (res.result && res.result.url) || null,
    };
}

/** Clicks a snapshot element by ref. */
async function browser_click(params) {
    return sendCommand({ action: "click", ref: params && params.ref });
}

/** Sets text into a snapshot element by ref. */
async function browser_type(params) {
    return sendCommand({ action: "type", ref: params && params.ref, text: params && params.text });
}

/** Reports the pending page dialog, if any. */
async function browser_dialog() {
    return sendCommand({ action: "dialog_get" });
}

/** Accepts the pending page dialog, answering a prompt with text. */
async function browser_dialog_accept(params) {
    return sendCommand({ action: "dialog_accept", text: params && params.text });
}

/** Dismisses the pending page dialog. */
async function browser_dialog_dismiss() {
    return sendCommand({ action: "dialog_dismiss" });
}

/** Provider identity and bridge diagnostics for this surface. */
async function browser_diagnostics() {
    const res = await ToolPkg.ipc.call("visible_browser.diagnostics");
    return Object.assign({ success: true }, res || {});
}

/** Waits for a page condition in the live page. */
async function browser_wait_for(params) {
    return sendCommand(Object.assign({ action: "wait_for" }, params || {}));
}

/** Scrolls the live page. */
async function browser_scroll(params) {
    return sendCommand(Object.assign({ action: "scroll" }, params || {}));
}

/** Extracts text and links from the live page. */
async function browser_extract(params) {
    return sendCommand(Object.assign({ action: "extract" }, params || {}));
}

/** Finds text or selector matches in the live page. */
async function browser_find(params) {
    return sendCommand(Object.assign({ action: "find" }, params || {}));
}

/** Reads and writes cookies and web storage in the live page. */
async function browser_storage(params) {
    const p = params || {};
    return sendCommand({
        action: "storage",
        storageAction: p.action,
        key: p.key,
        value: p.value,
        days: p.days,
        path: p.path,
        data: p.data,
    });
}

/** Evaluates JavaScript in the live page. */
async function browser_evaluate(params) {
    return sendCommand({ action: "evaluate", script: params && params.script });
}

exports.browser_open = browser_open;
exports.browser_status = browser_status;
exports.browser_navigate = browser_navigate;
exports.browser_back = browser_back;
exports.browser_forward = browser_forward;
exports.browser_reload = browser_reload;
exports.browser_snapshot = browser_snapshot;
exports.browser_screenshot = browser_screenshot;
exports.browser_click = browser_click;
exports.browser_type = browser_type;
exports.browser_evaluate = browser_evaluate;
exports.browser_dialog = browser_dialog;
exports.browser_dialog_accept = browser_dialog_accept;
exports.browser_dialog_dismiss = browser_dialog_dismiss;
exports.browser_diagnostics = browser_diagnostics;
exports.browser_wait_for = browser_wait_for;
exports.browser_scroll = browser_scroll;
exports.browser_extract = browser_extract;
exports.browser_find = browser_find;
exports.browser_storage = browser_storage;