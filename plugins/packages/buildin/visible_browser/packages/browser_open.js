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
            "description": "Capture the visible page viewport, an element by ref or selector, or the full page by scrolling and stitching, as a PNG or real JPEG image file. Returns path, image link, dimensions, actual type, and fullPage or element flags. Full-page and element captures resolve geometry before capturing, restore scroll afterwards, hide fixed and sticky chrome after the first strip, and fail loudly naming the limit over 32768 px per side or 16777216 px area. A stale ref fails loudly. Requires the Browser page to be open once (bridge attaches on load); a not-attached page is a clear error, never a blank image.",
            "parameters": [
                { "name": "type", "description": "Image format: png (default) or jpeg. JPEG returns real JPEG bytes.", "type": "string", "required": false },
                { "name": "quality", "description": "JPEG quality 1 to 100, default 92. Ignored for png.", "type": "number", "required": false },
                { "name": "filename", "description": "Optional output file name or path. Extension should match type: .png or .jpg.", "type": "string", "required": false },
                { "name": "ref", "description": "Optional snapshot element reference to capture. Stale refs fail loudly.", "type": "string", "required": false },
                { "name": "selector", "description": "Optional CSS selector of the element to capture, searched in the top page and same-origin iframes.", "type": "string", "required": false },
                { "name": "element", "description": "Optional element description, kept for parity with the builtin browser tool.", "type": "string", "required": false },
                { "name": "fullPage", "description": "Capture the complete scrollable page instead of the viewport. Cannot combine with ref or selector.", "type": "boolean", "required": false }
            ]
        },
        {
            "name": "browser_console_messages",
            "description": "Return native console capture from the visible WebView, newest first, cap 500. Captured by the engine from the first document, including early messages before page scripts run, with source and line when reported. The console clears on page start and a marker entry in the results shows the clear. Requires the Browser page to be open once (bridge attaches on load).",
            "parameters": [
                { "name": "level", "description": "Severity threshold: debug, info, warning, or error. Returns that level and everything above it, so warning returns warnings and errors. Omit for all levels.", "type": "string", "required": false }
            ]
        },
        {
            "name": "browser_network_requests",
            "description": "Return native network capture from the visible WebView, newest first, cap 500: document, subresource, fetch, and XHR loads with method, URL, main-frame and static flags, HTTP error status, failure reason, and duration when the engine reports completion. Headers are never recorded, so Cookie and Authorization values never appear. Query strings stay in the returned URLs. Requires the Browser page to be open once (bridge attaches on load).",
            "parameters": [
                { "name": "includeStatic", "description": "Include static assets (css, js, images, fonts, media). Default false.", "type": "boolean", "required": false }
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
            "name": "browser_desktop_mode",
            "description": "Enable, disable, or report desktop mode in the visible browser. Desktop mode is a desktop user agent with matching client hints metadata so navigator.userAgentData agrees, and a 1280 CSS pixel layout width; layout height stays device height. Tab scope changes this page only; global scope also stores the preference in the package state and reapplies it when the page registers again. Global here means the visible browser only, not built-in browser tabs. Reload defaults to true; the visible page has no Browser settings access. Requires the Browser page to be open once (bridge attaches on load).",
            "parameters": [
                { "name": "action", "description": "enable, disable, or status.", "type": "string", "required": true },
                { "name": "scope", "description": "Optional tab or global, default tab. Not valid with status.", "type": "string", "required": false },
                { "name": "reload", "description": "Optional reload the page after the change, default true.", "type": "boolean", "required": false }
            ]
        },
        {
            "name": "browser_set_user_agent",
            "description": "Set a custom user agent, apply a desktop, mobile, or system preset, clear to the clean default, or report current state in the visible browser. Client hints metadata is derived host-side from the exact UA string so navigator.userAgentData agrees with the header. Tab scope changes this page only; global scope also stores the preference in the package state and reapplies it when the page registers again. Global here means the visible browser only, not built-in browser tabs. Reload defaults to true. Requires the Browser page to be open once (bridge attaches on load).",
            "parameters": [
                { "name": "action", "description": "set, preset, clear, or status.", "type": "string", "required": true },
                { "name": "userAgent", "description": "Exact User-Agent header value for action set, 5 to 512 characters, one printable line, no surrounding whitespace.", "type": "string", "required": false },
                { "name": "preset", "description": "Preset for action preset: desktop, mobile, or system.", "type": "string", "required": false },
                { "name": "scope", "description": "Optional tab or global, default tab. Not valid with status.", "type": "string", "required": false },
                { "name": "reload", "description": "Optional reload the page after the change, default true.", "type": "boolean", "required": false }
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
        desktopMode: state.desktopMode === true,
        userAgent: state.userAgent || null,
        userAgentScope: state.userAgentScope || null,
        clientHintsApplied: state.clientHintsApplied === true,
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

/** Returns native console capture, level is a severity threshold. */
async function browser_console_messages(params) {
    const p = params || {};
    const level = p.level == null ? null : String(p.level).trim().toLowerCase();
    if (level && ["debug", "info", "warning", "warn", "error"].indexOf(level) < 0) {
        return { success: false, error: "browser_console_messages level must be debug, info, warning, or error (severity threshold, that level and above): " + p.level };
    }
    return sendCommand({ action: "console_messages", level: level });
}

/** Returns native network capture, static assets on request. */
async function browser_network_requests(params) {
    const p = params || {};
    return sendCommand({ action: "network_requests", includeStatic: p.includeStatic === true });
}

/** Captures viewport, element, or full page, builtin take_screenshot shape. */
async function browser_screenshot(params) {
    const p = params || {};
    const type = String(p.type || "png").toLowerCase();
    if (type !== "png" && type !== "jpeg" && type !== "jpg") {
        return { success: false, error: "visible browser screenshot type must be png or jpeg: " + type };
    }
    const quality = p.quality === undefined || p.quality === null ? 92 : Number(p.quality);
    if (!Number.isFinite(quality) || quality < 1 || quality > 100) {
        return { success: false, error: "visible browser screenshot quality must be 1 to 100: " + p.quality };
    }
    if (p.fullPage && (p.ref || p.selector)) {
        return { success: false, error: "visible browser screenshot cannot combine fullPage with ref or selector; pick one target" };
    }
    const res = await sendCommand({
        action: "screenshot",
        type: type === "jpg" ? "jpeg" : type,
        quality: Math.round(quality),
        ref: p.ref || null,
        selector: p.selector || null,
        fullPage: p.fullPage === true,
    });
    if (!res.success) return res;
    const shot = (res.result && res.result.screenshot) || {};
    const dataUri = typeof shot === "string" ? shot : shot.screenshot;
    const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUri || ""));
    if (!match) {
        return { success: false, error: "visible browser screenshot did not return image data", attached: true };
    }
    const actualType = match[1];
    const magicOk = actualType === "jpeg"
        ? match[2].startsWith("/9j/")
        : match[2].startsWith("iVBORw0KGgo");
    if (!magicOk) {
        return {
            success: false,
            attached: true,
            error: "visible browser screenshot claimed " + actualType +
                " but the bytes do not match; refusing to write a mislabelled file",
        };
    }
    let path = p.filename ? String(p.filename).trim() : "";
    if (!path) {
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        const rand = Math.floor(Math.random() * 1000000);
        path = OPERIT_CLEAN_ON_EXIT_DIR + "/visible_browser_screenshot_" + stamp + "_" + rand +
            (actualType === "jpeg" ? ".jpg" : ".png");
        await Tools.Files.mkdir(OPERIT_CLEAN_ON_EXIT_DIR, true);
    }
    await Tools.Files.writeBinary(path, match[2]);
    const image = await Tools.Media.registerFromPath({ type: "image", path: path });
    const meta = typeof shot === "object" && shot !== null ? shot : {};
    return {
        success: true,
        attached: true,
        file_path: path,
        image_link: image.link,
        type: actualType,
        width: typeof meta.width === "number" ? meta.width : null,
        height: typeof meta.height === "number" ? meta.height : null,
        fullPage: meta.fullPage === true,
        element: meta.element === true,
        scrolled: meta.scrolled === true,
        stickyHidden: typeof meta.stickyHidden === "number" ? meta.stickyHidden : 0,
        strips: typeof meta.strips === "number" ? meta.strips : 1,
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

/** Shared validation for the user agent tools. Unknown
 * parameters, wrong actions, scope, reload, preset, and absurd UA
 * strings fail by name; nothing is silently coerced. Mirrors the
 * builtin browser package and the host policy. */
function validateUserAgentParams(tool, params, known) {
    const p = params || {};
    for (const key of Object.keys(p)) {
        if (!known.includes(key)) {
            return { success: false, error: "unknown " + tool + " parameter: " + key };
        }
    }
    if (p.scope !== undefined && p.scope !== "tab" && p.scope !== "global") {
        return { success: false, error: tool + " scope must be tab or global, got: " + p.scope };
    }
    if (p.reload !== undefined && typeof p.reload !== "boolean") {
        return { success: false, error: tool + " reload must be true or false" };
    }
    if (p.action === "status" && (p.scope !== undefined || p.reload !== undefined)) {
        return { success: false, error: tool + " scope and reload do not apply to action status" };
    }
    return null;
}

/** Desktop mode with matching client hints in the visible page. */
async function browser_desktop_mode(params) {
    const p = params || {};
    const invalid = validateUserAgentParams("browser_desktop_mode", p, ["action", "scope", "reload"]);
    if (invalid) return invalid;
    if (!["enable", "disable", "status"].includes(p.action)) {
        return { success: false, error: "browser_desktop_mode action must be enable, disable, or status, got: " + p.action };
    }
    return sendCommand({ action: "desktop_mode", modeAction: p.action, scope: p.scope, reload: p.reload });
}

/** Custom UA, preset, clear, or status in the visible page. */
async function browser_set_user_agent(params) {
    const p = params || {};
    const invalid = validateUserAgentParams("browser_set_user_agent", p, ["action", "userAgent", "preset", "scope", "reload"]);
    if (invalid) return invalid;
    if (!["set", "preset", "clear", "status"].includes(p.action)) {
        return { success: false, error: "browser_set_user_agent action must be set, preset, clear, or status, got: " + p.action };
    }
    if (p.action === "set") {
        if (p.userAgent === undefined) {
            return { success: false, error: "browser_set_user_agent userAgent is required when action is set" };
        }
        const value = p.userAgent;
        if (typeof value !== "string" || value.trim().length === 0) {
            return { success: false, error: "browser_set_user_agent userAgent must not be empty" };
        }
        if (value !== value.trim()) {
            return { success: false, error: "browser_set_user_agent userAgent must not have leading or trailing whitespace" };
        }
        if (value.length < 5 || value.length > 512) {
            return { success: false, error: "browser_set_user_agent userAgent must be 5 to 512 characters, got " + value.length };
        }
        for (let i = 0; i < value.length; i++) {
            const code = value.charCodeAt(i);
            if (code < 0x20 || code === 0x7f) {
                return { success: false, error: "browser_set_user_agent userAgent contains control characters" };
            }
        }
        if (p.preset !== undefined) {
            return { success: false, error: "browser_set_user_agent preset does not apply to action set" };
        }
    } else if (p.action === "preset") {
        if (!["desktop", "mobile", "system"].includes(p.preset)) {
            return { success: false, error: "browser_set_user_agent preset must be desktop, mobile, or system, got: " + p.preset };
        }
        if (p.userAgent !== undefined) {
            return { success: false, error: "browser_set_user_agent userAgent does not apply to action preset" };
        }
    } else if (p.userAgent !== undefined || p.preset !== undefined) {
        return { success: false, error: "browser_set_user_agent userAgent and preset do not apply to action " + p.action };
    }
    return sendCommand({
        action: "set_user_agent",
        modeAction: p.action,
        userAgent: p.userAgent,
        preset: p.preset,
        scope: p.scope,
        reload: p.reload,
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
exports.browser_console_messages = browser_console_messages;
exports.browser_network_requests = browser_network_requests;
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
exports.browser_desktop_mode = browser_desktop_mode;
exports.browser_set_user_agent = browser_set_user_agent;