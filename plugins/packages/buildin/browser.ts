/* METADATA
{
    "api_version": "2.0.0",
    "name": "browser",
    "display_name": {
        "zh": "Browser Automation",
        "en": "Browser Automation"
    },
    "description": {
        "zh": "Browser automation tools aligned to the default Playwright MCP browser surface.",
        "en": "Browser automation tools aligned to the default Playwright MCP browser surface."
    },
    "enabledByDefault": true,
    "category": "Automatic",
    "tools": [
        {
            "name": "click",
            "display": {"label": {"zh": "Click element", "en": "Click element"}, "icon": "web", "targetParameter": "element"},
            "description": { "zh": "Click an element by snapshot ref, including refs inside same-origin iframes.", "en": "Click an element by snapshot ref, including refs inside same-origin iframes." },
            "parameters": [
                { "name": "ref", "description": { "zh": "Target element ref from the snapshot; provide ref or selector.", "en": "Target element ref from the snapshot; provide ref or selector." }, "type": "string", "required": false },
                { "name": "selector", "description": { "zh": "Optional element selector.", "en": "Optional element selector." }, "type": "string", "required": false },
                { "name": "element", "description": { "zh": "Optional human-readable element description.", "en": "Optional human-readable element description." }, "type": "string", "required": false },
                { "name": "doubleClick", "description": { "zh": "Optional double click.", "en": "Optional double click." }, "type": "boolean", "required": false },
                { "name": "button", "description": { "zh": "Optional mouse button: left/right/middle.", "en": "Optional mouse button: left/right/middle." }, "type": "string", "required": false },
                { "name": "modifiers", "description": { "zh": "Optional modifier keys array.", "en": "Optional modifier keys array." }, "type": "array", "required": false }
            ]
        },
        {
            "name": "close",
            "display": {"label": {"zh": "Close tab", "en": "Close tab"}, "icon": "web"},
            "description": { "zh": "Close the current tab.", "en": "Close the current tab." },
            "parameters": []
        },
        {
            "name": "close_all",
            "display": {"label": {"zh": "Close all tabs", "en": "Close all tabs"}, "icon": "web"},
            "description": { "zh": "Close all tabs.", "en": "Close all tabs." },
            "parameters": []
        },
        {
            "name": "console_messages",
            "display": {"label": {"zh": "Read console messages", "en": "Read console messages"}, "icon": "web", "targetParameter": "level"},
            "description": { "zh": "Read console messages.", "en": "Read console messages." },
            "parameters": [
                { "name": "level", "description": { "zh": "Optional log level: error/warning/info/debug. Defaults to info.", "en": "Optional log level: error/warning/info/debug. Defaults to info." }, "type": "string", "required": false },
                { "name": "filename", "description": { "zh": "Optional output file name.", "en": "Optional output file name." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "drag",
            "display": {"label": {"zh": "Drag element", "en": "Drag element"}, "icon": "web", "targetParameter": "startElement"},
            "description": { "zh": "Drag between two elements.", "en": "Drag between two elements." },
            "parameters": [
                { "name": "startElement", "description": { "zh": "Human-readable source element description.", "en": "Human-readable source element description." }, "type": "string", "required": true },
                { "name": "startRef", "description": { "zh": "Source element ref.", "en": "Source element ref." }, "type": "string", "required": true },
                { "name": "endElement", "description": { "zh": "Human-readable target element description.", "en": "Human-readable target element description." }, "type": "string", "required": true },
                { "name": "endRef", "description": { "zh": "Target element ref.", "en": "Target element ref." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "evaluate",
            "display": {"label": {"zh": "Evaluate page script", "en": "Evaluate page script"}, "icon": "web", "targetParameter": "element"},
            "description": { "zh": "Evaluate a JavaScript function on the page or an element.", "en": "Evaluate a JavaScript function on the page or an element." },
            "parameters": [
                { "name": "function", "description": { "zh": "Function source to execute.", "en": "Function source to execute." }, "type": "string", "required": true },
                { "name": "element", "description": { "zh": "Optional human-readable element description.", "en": "Optional human-readable element description." }, "type": "string", "required": false },
                { "name": "ref", "description": { "zh": "Optional target element ref.", "en": "Optional target element ref." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "upload",
            "display": {"label": {"zh": "Upload files", "en": "Upload files"}, "icon": "file"},
            "description": { "zh": "Upload files to the chooser opened by a click or page script. Supports single/multiple files and cancellation; failed uploads preserve the chooser.", "en": "Upload files to the chooser opened by a click or page script. Supports single/multiple files and cancellation; failed uploads preserve the chooser." },
            "parameters": [
                { "name": "paths", "description": { "zh": "Optional file paths; the Flutter browser supports VFS paths. Omission cancels without changing selected files; an empty array clears the selection. Multiple files require a multiple chooser.", "en": "Optional file paths; the Flutter browser supports VFS paths. Omission cancels without changing selected files; an empty array clears the selection. Multiple files require a multiple chooser." }, "type": "array", "required": false }
            ]
        },
        {
            "name": "fill_form",
            "display": {"label": {"zh": "Fill form", "en": "Fill form"}, "icon": "web"},
            "description": { "zh": "Fill multiple form fields.", "en": "Fill multiple form fields." },
            "parameters": [
                { "name": "fields", "description": { "zh": "Array of form fields.", "en": "Array of form fields." }, "type": "array", "required": true }
            ]
        },
        {
            "name": "dialog",
            "display": {"label": {"zh": "Handle dialog", "en": "Handle dialog"}, "icon": "web"},
            "description": { "zh": "Inspect, accept, or dismiss an alert, confirm, or prompt in the current tab. get returns dialog: null when no dialog is open. accept can supply prompt text; dismiss cancels input.", "en": "Inspect, accept, or dismiss an alert, confirm, or prompt in the current tab. get returns dialog: null when no dialog is open. accept can supply prompt text; dismiss cancels input." },
            "parameters": [
                { "name": "action", "description": { "zh": "get inspects the current dialog; accept confirms; dismiss cancels.", "en": "get inspects the current dialog; accept confirms; dismiss cancels." }, "type": "string", "required": true },
                { "name": "promptText", "description": { "zh": "Optional prompt text.", "en": "Optional prompt text." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "hover",
            "display": {"label": {"zh": "Hover element", "en": "Hover element"}, "icon": "web", "targetParameter": "element"},
            "description": { "zh": "Hover over an element.", "en": "Hover over an element." },
            "parameters": [
                { "name": "ref", "description": { "zh": "Target element ref.", "en": "Target element ref." }, "type": "string", "required": true },
                { "name": "element", "description": { "zh": "Optional human-readable element description.", "en": "Optional human-readable element description." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "goto",
            "display": {"label": {"zh": "Open page", "en": "Open page"}, "icon": "web", "targetParameter": "url"},
            "description": { "zh": "Navigate to a URL, optionally waiting for text, a selector, or network idle afterwards.", "en": "Navigate to a URL, optionally waiting for text, a selector, or network idle afterwards." },
            "parameters": [
                { "name": "url", "description": { "zh": "Target URL.", "en": "Target URL." }, "type": "string", "required": true },
                { "name": "waitForText", "description": { "zh": "Optional text to wait for after navigation.", "en": "Optional text to wait for after navigation." }, "type": "string", "required": false },
                { "name": "waitForSelector", "description": { "zh": "Optional CSS selector to wait for after navigation.", "en": "Optional CSS selector to wait for after navigation." }, "type": "string", "required": false },
                { "name": "waitForNetworkIdle", "description": { "zh": "Optional wait until page resource loading is idle after navigation.", "en": "Optional wait until page resource loading is idle after navigation." }, "type": "boolean", "required": false },
                { "name": "timeout", "description": { "zh": "Optional wait timeout in seconds, default 15, maximum 25.", "en": "Optional wait timeout in seconds, default 15, maximum 25." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "back",
            "display": {"label": {"zh": "Go back", "en": "Go back"}, "icon": "web"},
            "description": { "zh": "Go back to the previous page.", "en": "Go back to the previous page." },
            "parameters": []
        },
        {
            "name": "network_requests",
            "display": {"label": {"zh": "Read network requests", "en": "Read network requests"}, "icon": "web"},
            "description": { "zh": "Read network requests for the current page.", "en": "Read network requests for the current page." },
            "parameters": [
                { "name": "includeStatic", "description": { "zh": "Optional include static resource requests. Defaults to false.", "en": "Optional include static resource requests. Defaults to false." }, "type": "boolean", "required": false },
                { "name": "filename", "description": { "zh": "Optional output file name.", "en": "Optional output file name." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "press_key",
            "display": {"label": {"zh": "Press key", "en": "Press key"}, "icon": "web", "targetParameter": "key"},
            "description": { "zh": "Press a keyboard key.", "en": "Press a keyboard key." },
            "parameters": [
                { "name": "key", "description": { "zh": "Key name.", "en": "Key name." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "resize",
            "display": {"label": {"zh": "Resize browser", "en": "Resize browser"}, "icon": "web"},
            "description": { "zh": "Resize the browser viewport. Windows hosts resize the real surface; Android sets the page layout viewport width so responsive pages re-layout at the requested width. Returns requested and actual viewport plus a page snapshot unless includeSnapshot is false.", "en": "Resize the browser viewport. Windows hosts resize the real surface; Android sets the page layout viewport width so responsive pages re-layout at the requested width. Returns requested and actual viewport plus a page snapshot unless includeSnapshot is false." },
            "parameters": [
                { "name": "width", "description": { "zh": "Width.", "en": "Width." }, "type": "number", "required": true },
                { "name": "height", "description": { "zh": "Height.", "en": "Height." }, "type": "number", "required": true },
                { "name": "includeSnapshot", "description": { "zh": "Optional include a page snapshot after resizing, default true.", "en": "Optional include a page snapshot after resizing, default true." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "run_code",
            "display": {"label": {"zh": "Run browser code", "en": "Run browser code"}, "icon": "web"},
            "description": { "zh": "Run an async JavaScript function body in the current page; use return for a result and await for asynchronous work.", "en": "Run an async JavaScript function body in the current page; use return for a result and await for asynchronous work." },
            "parameters": [
                { "name": "code", "description": { "zh": "Async JavaScript function body.", "en": "Async JavaScript function body." }, "type": "string", "required": true }
            ]
        },
        {
            "name": "select_option",
            "display": {"label": {"zh": "Select option", "en": "Select option"}, "icon": "web", "targetParameter": "element"},
            "description": { "zh": "Select options in a dropdown.", "en": "Select options in a dropdown." },
            "parameters": [
                { "name": "ref", "description": { "zh": "Target element ref.", "en": "Target element ref." }, "type": "string", "required": true },
                { "name": "values", "description": { "zh": "Values to select.", "en": "Values to select." }, "type": "array", "required": true },
                { "name": "element", "description": { "zh": "Optional human-readable element description.", "en": "Optional human-readable element description." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "snapshot",
            "display": {"label": {"zh": "Read page snapshot", "en": "Read page snapshot"}, "icon": "web", "targetParameter": "selector"},
            "description": { "zh": "Get a structured page snapshot, including same-origin iframe content.", "en": "Get a structured page snapshot, including same-origin iframe content." },
            "parameters": [
                { "name": "filename", "description": { "zh": "Optional snapshot output file name.", "en": "Optional snapshot output file name." }, "type": "string", "required": false },
                { "name": "selector", "description": { "zh": "Optional root element selector for a partial snapshot.", "en": "Optional root element selector for a partial snapshot." }, "type": "string", "required": false },
                { "name": "depth", "description": { "zh": "Optional snapshot tree depth limit.", "en": "Optional snapshot tree depth limit." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "take_screenshot",
            "display": {"label": {"zh": "Take screenshot", "en": "Take screenshot"}, "icon": "web"},
            "description": {"zh": "Capture the current page viewport as PNG, including on Android where the live WebView is drawn to a bitmap. Element and full-page capture are not supported on the Android host and fail loudly.", "en": "Capture the current page viewport as PNG, including on Android where the live WebView is drawn to a bitmap. Element and full-page capture are not supported on the Android host and fail loudly."},
            "parameters": [
                {"name": "type", "description": {"zh": "Image format: png or jpeg.", "en": "Image format: png or jpeg."}, "type": "string", "required": false},
                {"name": "filename", "description": {"zh": "Optional output file name.", "en": "Optional output file name."}, "type": "string", "required": false},
                {"name": "ref", "description": {"zh": "Optional element reference.", "en": "Optional element reference."}, "type": "string", "required": false},
                {"name": "element", "description": {"zh": "Optional element description.", "en": "Optional element description."}, "type": "string", "required": false},
                {"name": "fullPage", "description": {"zh": "Capture the full page.", "en": "Capture the full page."}, "type": "boolean", "required": false}
            ]
        },
        {
            "name": "type",
            "display": {"label": {"zh": "Type text", "en": "Type text"}, "icon": "web", "targetParameter": "element"},
            "description": { "zh": "Type text into an editable element.", "en": "Type text into an editable element." },
            "parameters": [
                { "name": "ref", "description": { "zh": "Target element ref.", "en": "Target element ref." }, "type": "string", "required": true },
                { "name": "text", "description": { "zh": "Text to type.", "en": "Text to type." }, "type": "string", "required": true },
                { "name": "element", "description": { "zh": "Optional human-readable element description.", "en": "Optional human-readable element description." }, "type": "string", "required": false },
                { "name": "submit", "description": { "zh": "Optional submit after typing.", "en": "Optional submit after typing." }, "type": "boolean", "required": false },
                { "name": "slowly", "description": { "zh": "Optional type slowly.", "en": "Optional type slowly." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "wait_for",
            "display": {"label": {"zh": "Wait for page", "en": "Wait for page"}, "icon": "web", "targetParameter": "text"},
            "description": { "zh": "Wait for text, a selector, a URL substring, network idle, text to disappear, or a duration.", "en": "Wait for text, a selector, a URL substring, network idle, text to disappear, or a duration." },
            "parameters": [
                { "name": "time", "description": { "zh": "Optional number of seconds to wait.", "en": "Optional number of seconds to wait." }, "type": "number", "required": false },
                { "name": "text", "description": { "zh": "Optional text to wait for.", "en": "Optional text to wait for." }, "type": "string", "required": false },
                { "name": "textGone", "description": { "zh": "Optional text to wait to disappear.", "en": "Optional text to wait to disappear." }, "type": "string", "required": false },
                { "name": "selector", "description": { "zh": "Optional CSS selector to wait for.", "en": "Optional CSS selector to wait for." }, "type": "string", "required": false },
                { "name": "urlContains", "description": { "zh": "Optional URL substring to wait for.", "en": "Optional URL substring to wait for." }, "type": "string", "required": false },
                { "name": "networkIdle", "description": { "zh": "Optional wait until page resource loading is idle.", "en": "Optional wait until page resource loading is idle." }, "type": "boolean", "required": false },
                { "name": "timeout", "description": { "zh": "Optional timeout in seconds for selector, URL, and network idle waits, default 15, maximum 25.", "en": "Optional timeout in seconds for selector, URL, and network idle waits, default 15, maximum 25." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "tabs",
            "display": {"label": {"zh": "Manage tabs", "en": "Manage tabs"}, "icon": "web", "targetParameter": "action"},
            "description": { "zh": "List, create, select, or close tabs.", "en": "List, create, select, or close tabs." },
            "parameters": [
                { "name": "action", "description": { "zh": "Action: list/create/select/close.", "en": "Action: list/create/select/close." }, "type": "string", "required": true },
                { "name": "index", "description": { "zh": "Optional 0-based tab index.", "en": "Optional 0-based tab index." }, "type": "number", "required": false },
                { "name": "url", "description": { "zh": "Optional URL to open when action is create.", "en": "Optional URL to open when action is create." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "forward",
            "display": {"label": {"zh": "Go forward", "en": "Go forward"}, "icon": "web"},
            "description": { "zh": "Go forward to the next page in history.", "en": "Go forward to the next page in history." },
            "parameters": []
        },
        {
            "name": "reload",
            "display": {"label": {"zh": "Reload page", "en": "Reload page"}, "icon": "web"},
            "description": { "zh": "Reload the current page.", "en": "Reload the current page." },
            "parameters": []
        },
        {
            "name": "stop",
            "display": {"label": {"zh": "Stop loading", "en": "Stop loading"}, "icon": "web"},
            "description": { "zh": "Stop loading the current page.", "en": "Stop loading the current page." },
            "parameters": []
        },
        {
            "name": "status",
            "display": {"label": {"zh": "Page status", "en": "Page status"}, "icon": "web"},
            "description": { "zh": "Read the current page URL and title without a full snapshot.", "en": "Read the current page URL and title without a full snapshot." },
            "parameters": []
        },
        {
            "name": "scroll",
            "display": {"label": {"zh": "Scroll page", "en": "Scroll page"}, "icon": "web"},
            "description": { "zh": "Scroll the page by a CSS pixel offset. Defaults to one viewport step down.", "en": "Scroll the page by a CSS pixel offset. Defaults to one viewport step down." },
            "parameters": [
                { "name": "x", "description": { "zh": "Optional horizontal offset in CSS pixels.", "en": "Optional horizontal offset in CSS pixels." }, "type": "number", "required": false },
                { "name": "y", "description": { "zh": "Optional vertical offset in CSS pixels.", "en": "Optional vertical offset in CSS pixels." }, "type": "number", "required": false }
            ]
        },
        {
            "name": "read_page",
            "display": {"label": {"zh": "Read page text", "en": "Read page text"}, "icon": "web"},
            "description": { "zh": "Extract readable page text and links, with URL, title, character count, and truncation flag.", "en": "Extract readable page text and links, with URL, title, character count, and truncation flag." },
            "parameters": [
                { "name": "maxChars", "description": { "zh": "Optional maximum text characters, default 20000. Same as limit.", "en": "Optional maximum text characters, default 20000. Same as limit." }, "type": "number", "required": false },
                { "name": "offset", "description": { "zh": "Optional character offset into the page text to start reading from, default 0. Use with limit to page through long pages.", "en": "Optional character offset into the page text to start reading from, default 0. Use with limit to page through long pages." }, "type": "number", "required": false },
                { "name": "limit", "description": { "zh": "Optional maximum text characters to return from offset, default 20000.", "en": "Optional maximum text characters to return from offset, default 20000." }, "type": "number", "required": false },
                { "name": "filename", "description": { "zh": "Optional output file name for large results.", "en": "Optional output file name for large results." }, "type": "string", "required": false }
            ]
        },
        {
            "name": "find",
            "display": {"label": {"zh": "Find in page", "en": "Find in page"}, "icon": "web", "targetParameter": "text"},
            "description": { "zh": "Find text or elements matching a CSS selector in the page. Returns match count, snippets, and element details, and can scroll the first match into view.", "en": "Find text or elements matching a CSS selector in the page. Returns match count, snippets, and element details, and can scroll the first match into view." },
            "parameters": [
                { "name": "text", "description": { "zh": "Text to find; provide text or selector.", "en": "Text to find; provide text or selector." }, "type": "string", "required": false },
                { "name": "selector", "description": { "zh": "CSS selector to find; provide text or selector.", "en": "CSS selector to find; provide text or selector." }, "type": "string", "required": false },
                { "name": "maxResults", "description": { "zh": "Optional maximum matches to return, default 20, maximum 100.", "en": "Optional maximum matches to return, default 20, maximum 100." }, "type": "number", "required": false },
                { "name": "scrollToFirst", "description": { "zh": "Optional scroll the first match into view.", "en": "Optional scroll the first match into view." }, "type": "boolean", "required": false },
                { "name": "caseSensitive", "description": { "zh": "Optional case-sensitive text search.", "en": "Optional case-sensitive text search." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "act",
            "display": {"label": {"zh": "Act on page", "en": "Act on page"}, "icon": "web", "targetParameter": "action"},
            "description": { "zh": "Perform one browser action and return before and after page state as evidence. Actions: click, type, hover, select_option, press_key, scroll, back, forward, reload, goto, wait_for.", "en": "Perform one browser action and return before and after page state as evidence. Actions: click, type, hover, select_option, press_key, scroll, back, forward, reload, goto, wait_for." },
            "parameters": [
                { "name": "action", "description": { "zh": "Action name.", "en": "Action name." }, "type": "string", "required": true },
                { "name": "ref", "description": { "zh": "Optional target element ref from the snapshot.", "en": "Optional target element ref from the snapshot." }, "type": "string", "required": false },
                { "name": "selector", "description": { "zh": "Optional target element selector.", "en": "Optional target element selector." }, "type": "string", "required": false },
                { "name": "element", "description": { "zh": "Optional human-readable element description.", "en": "Optional human-readable element description." }, "type": "string", "required": false },
                { "name": "text", "description": { "zh": "Text for type, or text to wait for.", "en": "Text for type, or text to wait for." }, "type": "string", "required": false },
                { "name": "submit", "description": { "zh": "Optional submit after typing.", "en": "Optional submit after typing." }, "type": "boolean", "required": false },
                { "name": "slowly", "description": { "zh": "Optional type slowly.", "en": "Optional type slowly." }, "type": "boolean", "required": false },
                { "name": "values", "description": { "zh": "Values for select_option.", "en": "Values for select_option." }, "type": "array", "required": false },
                { "name": "key", "description": { "zh": "Key name for press_key.", "en": "Key name for press_key." }, "type": "string", "required": false },
                { "name": "url", "description": { "zh": "Target URL for goto.", "en": "Target URL for goto." }, "type": "string", "required": false },
                { "name": "x", "description": { "zh": "Horizontal scroll offset in CSS pixels.", "en": "Horizontal scroll offset in CSS pixels." }, "type": "number", "required": false },
                { "name": "y", "description": { "zh": "Vertical scroll offset in CSS pixels.", "en": "Vertical scroll offset in CSS pixels." }, "type": "number", "required": false },
                { "name": "doubleClick", "description": { "zh": "Optional double click.", "en": "Optional double click." }, "type": "boolean", "required": false },
                { "name": "button", "description": { "zh": "Optional mouse button: left/right/middle.", "en": "Optional mouse button: left/right/middle." }, "type": "string", "required": false },
                { "name": "includeSnapshot", "description": { "zh": "Optional include an after-action page snapshot in the result.", "en": "Optional include an after-action page snapshot in the result." }, "type": "boolean", "required": false }
            ]
        },
        {
            "name": "downloads",
            "display": {"label": {"zh": "List downloads", "en": "List downloads"}, "icon": "file"},
            "description": { "zh": "List browser downloads for the current session with state and file names.", "en": "List browser downloads for the current session with state and file names." },
            "parameters": []
        },
        {
            "name": "storage",
            "display": {"label": {"zh": "Cookies and storage", "en": "Cookies and storage"}, "icon": "web", "targetParameter": "action"},
            "description": { "zh": "Read and write page cookies and web storage. Actions: get_cookies, set_cookie, delete_cookie, list_local, get_local, set_local, remove_local, clear_local, list_session, get_session, set_session, remove_session, clear_session, export_session, import_session. HttpOnly cookies are not readable from page script and are reported as a limit, never silently omitted from the contract.", "en": "Read and write page cookies and web storage. Actions: get_cookies, set_cookie, delete_cookie, list_local, get_local, set_local, remove_local, clear_local, list_session, get_session, set_session, remove_session, clear_session, export_session, import_session. HttpOnly cookies are not readable from page script and are reported as a limit, never silently omitted from the contract." },
            "parameters": [
                { "name": "action", "description": { "zh": "Storage action name.", "en": "Storage action name." }, "type": "string", "required": true },
                { "name": "key", "description": { "zh": "Cookie or storage key name.", "en": "Cookie or storage key name." }, "type": "string", "required": false },
                { "name": "value", "description": { "zh": "Value to write.", "en": "Value to write." }, "type": "string", "required": false },
                { "name": "days", "description": { "zh": "Optional cookie lifetime in days for set_cookie; omitted means a session cookie.", "en": "Optional cookie lifetime in days for set_cookie; omitted means a session cookie." }, "type": "number", "required": false },
                { "name": "path", "description": { "zh": "Optional cookie path, default /.", "en": "Optional cookie path, default /." }, "type": "string", "required": false },
                { "name": "data", "description": { "zh": "Session export JSON for import_session, as returned by export_session.", "en": "Session export JSON for import_session, as returned by export_session." }, "type": "string", "required": false }
            ]
        }
    ]
}*/

const MAX_INLINE_BROWSER_TEXT_CHARS = 24000;
type BrowserTabAction = "list" | "create" | "select" | "close";
type BrowserMouseButton = "left" | "right" | "middle";
type BrowserModifierKey = "Alt" | "Control" | "ControlOrMeta" | "Meta" | "Shift";
type ToolParamValue = string | number | boolean | object;
type BrowserToolResult = string | { value: string; toString(): string };

interface FilenamePayload {
    filename?: string;
}

interface SnapshotPayload extends FilenamePayload {
    selector?: string;
    depth?: number;
}

interface ScreenshotPayload extends FilenamePayload {
    type?: "png" | "jpeg";
    element?: string;
    ref?: string;
    fullPage?: boolean;
}

interface ClickPayload {
    ref?: string;
    selector?: string;
    element?: string;
    button?: BrowserMouseButton;
    modifiers?: BrowserModifierKey[];
    doubleClick?: boolean;
}

interface ConsoleMessagesPayload extends FilenamePayload {
    level: string;
}

interface EvaluatePayload {
    function: string;
    ref?: string;
    element?: string;
}

interface UploadPayload {
    paths?: string[];
}

interface FillFormFieldPayload {
    name: string;
    type: string;
    value: ToolParamValue;
    ref?: string;
    selector?: string;
}

interface FillFormPayload {
    fields: FillFormFieldPayload[];
}

interface DialogPayload {
    action: "get" | "accept" | "dismiss";
    promptText?: string;
}

interface HoverPayload {
    ref: string;
    element?: string;
}

interface DragPayload {
    startElement: string;
    startRef: string;
    endElement: string;
    endRef: string;
}

interface GotoPayload {
    url: string;
    waitForText?: string;
    waitForSelector?: string;
    waitForNetworkIdle?: boolean;
    timeout?: number;
}

interface NetworkRequestsPayload extends FilenamePayload {
    includeStatic?: boolean;
}

interface PressKeyPayload {
    key: string;
}

interface ResizePayload {
    width: number;
    height: number;
    includeSnapshot?: boolean;
}

interface RunCodePayload {
    code: string;
}

interface SelectOptionPayload {
    ref: string;
    values: string[];
    element?: string;
}

interface TypePayload {
    ref: string;
    text: string;
    element?: string;
    submit?: boolean;
    slowly?: boolean;
}

interface WaitForPayload {
    time?: number;
    text?: string;
    textGone?: string;
    selector?: string;
    urlContains?: string;
    networkIdle?: boolean;
    timeout?: number;
}

interface TabsPayload {
    action: BrowserTabAction;
    index?: number;
    url?: string;
}

interface ScrollPayload {
    x?: number;
    y?: number;
}

interface ReadPagePayload extends FilenamePayload {
    maxChars?: number;
    offset?: number;
    limit?: number;
}

interface FindPayload {
    text?: string;
    selector?: string;
    maxResults?: number;
    scrollToFirst?: boolean;
    caseSensitive?: boolean;
}

interface ActPayload {
    action: string;
    ref?: string;
    selector?: string;
    element?: string;
    text?: string;
    submit?: boolean;
    slowly?: boolean;
    values?: string[];
    key?: string;
    url?: string;
    x?: number;
    y?: number;
    doubleClick?: boolean;
    button?: BrowserMouseButton;
    includeSnapshot?: boolean;
}

interface StoragePayload {
    action: string;
    key?: string;
    value?: string;
    days?: number;
    path?: string;
    data?: string;
}

const TOOL_NAMES = [
    "click",
    "close",
    "close_all",
    "console_messages",
    "drag",
    "evaluate",
    "upload",
    "fill_form",
    "dialog",
    "hover",
    "goto",
    "back",
    "network_requests",
    "press_key",
    "resize",
    "run_code",
    "select_option",
    "snapshot",
    "take_screenshot",
    "type",
    "wait_for",
    "tabs",
    "forward",
    "reload",
    "stop",
    "status",
    "scroll",
    "read_page",
    "find",
    "act",
    "downloads",
    "storage"
];

function normalizeOptionalString(value?: string): string | undefined {
    if (value === undefined) {
        return undefined;
    }
    const normalized = value.trim();
    return normalized ? normalized : undefined;
}

function buildLargeOutputFilename(prefix: string, extension: string): string {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const rand = Math.floor(Math.random() * 1000000);
    return OPERIT_CLEAN_ON_EXIT_DIR + "/browser_" + prefix + "_" + timestamp + "_" + rand + "." + extension;
}

function browserResultText(result: BrowserToolResult): string {
    return typeof result === "string" ? result : result.value;
}

async function maybePersistLargeBrowserResponse(
    result: BrowserToolResult,
    prefix: string,
    extension: string = "md"
) {
    const text = browserResultText(result);
    if (text.length <= MAX_INLINE_BROWSER_TEXT_CHARS) {
        return result;
    }
    await Tools.Files.mkdir(OPERIT_CLEAN_ON_EXIT_DIR, true);
    const filename = buildLargeOutputFilename(prefix, extension);
    await Tools.Files.write(filename, text, false);
    const normalizedPath = filename.replace(/\\/g, "/");
    return "Large browser response saved to:\n- [Browser Output](" + normalizedPath + ")";
}

async function click(params: ClickPayload) {
    const result = await Tools.Net.browserClick(params);
    return maybePersistLargeBrowserResponse(result, "click");
}

async function close() {
    const result = await Tools.Net.browserClose({});
    return maybePersistLargeBrowserResponse(result, "close");
}

async function close_all() {
    const result = await Tools.Net.browserCloseAll({});
    return maybePersistLargeBrowserResponse(result, "close_all");
}

async function console_messages(params: Partial<ConsoleMessagesPayload> = {}) {
    const result = await Tools.Net.browserConsoleMessages(params);
    return maybePersistLargeBrowserResponse(result, "console_messages");
}

async function drag(params: DragPayload) {
    const result = await Tools.Net.browserDrag(params);
    return maybePersistLargeBrowserResponse(result, "drag");
}

async function evaluate(params: EvaluatePayload) {
    const result = await Tools.Net.browserEvaluate(params);
    return maybePersistLargeBrowserResponse(result, "evaluate");
}

/** Uploads host-backed files into the active chooser or explicitly cancels it. */
async function upload(params: UploadPayload = {}) {
    const result = await Tools.Net.browserFileUpload(params);
    return maybePersistLargeBrowserResponse(result, "upload");
}

function normalizeFormFields(fields: FillFormFieldPayload[]): FillFormFieldPayload[] {
    if (fields.length === 0) {
        throw new Error("fields must be a non-empty array");
    }
    return fields.map((field, index) => {
        const normalized: FillFormFieldPayload = {
            name: field.name.trim(),
            type: field.type.trim(),
            value: field.value as ToolParamValue
        };
        if (!normalized.name) {
            throw new Error("fields[" + index + "].name is required");
        }
        if (!normalized.type) {
            throw new Error("fields[" + index + "].type is required");
        }
        const ref = normalizeOptionalString(field.ref);
        const selector = normalizeOptionalString(field.selector);
        if (!ref && !selector) {
            throw new Error("fields[" + index + "] requires ref or selector");
        }
        if (ref) {
            normalized.ref = ref;
        }
        if (selector) {
            normalized.selector = selector;
        }
        return normalized;
    });
}

async function fill_form(params: FillFormPayload) {
    const payload: FillFormPayload = {
        fields: normalizeFormFields(params.fields)
    };
    const result = await Tools.Net.browserFillForm(payload);
    return maybePersistLargeBrowserResponse(result, "fill_form");
}

/** Inspects or resolves the active page dialog through the owning browser host. */
async function dialog(params: DialogPayload) {
    const result = await Tools.Net.browserDialog(params);
    return maybePersistLargeBrowserResponse(result, "dialog");
}

async function hover(params: HoverPayload) {
    const result = await Tools.Net.browserHover(params);
    return maybePersistLargeBrowserResponse(result, "hover");
}

function clampWaitTimeoutSeconds(timeout?: number): number {
    const value = typeof timeout === "number" && timeout > 0 ? timeout : 15;
    return Math.min(Math.max(value, 1), 25);
}

/**
 * Waits inside the page for a selector, URL substring, or network idle.
 * Runs through run_code because the host wait validation only accepts
 * time, text, and textGone, so selector waits would be rejected there.
 */
async function waitForPageCondition(params: {
    selector?: string;
    urlContains?: string;
    networkIdle?: boolean;
    timeout?: number;
}): Promise<string> {
    const timeoutMs = Math.round(clampWaitTimeoutSeconds(params.timeout) * 1000);
    const config = JSON.stringify({
        selector: params.selector || null,
        urlContains: params.urlContains || null,
        networkIdle: params.networkIdle === true,
        timeoutMs: timeoutMs
    });
    const code = [
        "const cfg = " + config + ";",
        "const start = Date.now();",
        "let lastResourceCount = -1;",
        "let lastResourceChange = Date.now();",
        "while (Date.now() - start < cfg.timeoutMs) {",
        "  let ok = true;",
        "  if (cfg.selector && !document.querySelector(cfg.selector)) ok = false;",
        "  if (cfg.urlContains && location.href.indexOf(cfg.urlContains) === -1) ok = false;",
        "  if (cfg.networkIdle) {",
        "    const count = performance.getEntriesByType('resource').length;",
        "    if (count !== lastResourceCount) { lastResourceCount = count; lastResourceChange = Date.now(); }",
        "    if (document.readyState === 'loading' || Date.now() - lastResourceChange < 500) ok = false;",
        "  }",
        "  if (ok) return { matched: true, url: location.href, title: document.title, waitedMs: Date.now() - start };",
        "  await new Promise(function (resolve) { setTimeout(resolve, 100); });",
        "}",
        "return { matched: false, url: location.href, title: document.title, waitedMs: Date.now() - start };"
    ].join("\n");
    const result = browserResultText(await Tools.Net.browserRunCode({ code: code }));
    let parsed: { matched?: boolean } = {};
    try {
        parsed = JSON.parse(result);
    } catch (_) {
        parsed = {};
    }
    if (parsed.matched !== true) {
        const wanted = params.selector
            ? "selector " + params.selector
            : params.urlContains
              ? "url containing " + params.urlContains
              : "network idle";
        throw new Error(
            "browser wait timed out after " +
                clampWaitTimeoutSeconds(params.timeout) +
                "s waiting for " +
                wanted +
                ": " +
                result
        );
    }
    return result;
}

async function goto(params: GotoPayload) {
    const result = await Tools.Net.browserNavigate({ url: params.url });
    const text = browserResultText(result);
    if (
        params.waitForText ||
        params.waitForSelector ||
        params.waitForNetworkIdle
    ) {
        if (params.waitForText) {
            await Tools.Net.browserWaitFor({ text: params.waitForText });
        }
        if (params.waitForSelector || params.waitForNetworkIdle) {
            await waitForPageCondition({
                selector: normalizeOptionalString(params.waitForSelector),
                networkIdle: params.waitForNetworkIdle,
                timeout: params.timeout
            });
        }
        const state = browserResultText(await Tools.Net.browserStatus({}));
        return JSON.parse(state);
    }
    if (text.length > MAX_INLINE_BROWSER_TEXT_CHARS) {
        return maybePersistLargeBrowserResponse(result, "goto");
    }
    return JSON.parse(text);
}

async function back() {
    const result = await Tools.Net.browserNavigateBack({});
    return maybePersistLargeBrowserResponse(result, "back");
}

async function network_requests(params: NetworkRequestsPayload = {}) {
    const result = await Tools.Net.browserNetworkRequests(params);
    return maybePersistLargeBrowserResponse(result, "network_requests");
}

async function press_key(params: PressKeyPayload) {
    const result = await Tools.Net.browserPressKey(params);
    return maybePersistLargeBrowserResponse(result, "press_key");
}

async function resize(params: ResizePayload) {
    const result = browserResultText(
        await Tools.Net.browserResize({
            width: params.width,
            height: params.height
        })
    );
    let resizeInfo: unknown = result;
    try {
        resizeInfo = JSON.parse(result);
    } catch (_) {
        resizeInfo = result;
    }
    if (params.includeSnapshot === false) {
        return maybePersistLargeBrowserResponse(
            JSON.stringify({ resize: resizeInfo }),
            "resize"
        );
    }
    const snapshotResult = browserResultText(
        await Tools.Net.browserSnapshot({})
    );
    let snapshotInfo: unknown = snapshotResult;
    try {
        snapshotInfo = JSON.parse(snapshotResult);
    } catch (_) {
        snapshotInfo = snapshotResult;
    }
    return maybePersistLargeBrowserResponse(
        JSON.stringify({ resize: resizeInfo, snapshot: snapshotInfo }),
        "resize"
    );
}

async function run_code(params: RunCodePayload) {
    const result = await Tools.Net.browserRunCode(params);
    return maybePersistLargeBrowserResponse(result, "run_code");
}

async function select_option(params: SelectOptionPayload) {
    const result = await Tools.Net.browserSelectOption(params);
    return maybePersistLargeBrowserResponse(result, "select_option");
}

async function snapshot(params: SnapshotPayload = {}) {
    const result = await Tools.Net.browserSnapshot(params);
    return maybePersistLargeBrowserResponse(result, "snapshot");
}

/** Captures the current page or a referenced element through the browser host. */
async function take_screenshot(params: ScreenshotPayload = {}) {
    const { filename, ...options } = params;
    const result = browserResultText(await Tools.Net.browserTakeScreenshot(options));
    const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(result);
    if (!match) {
        throw new Error("Browser screenshot did not return image data");
    }
    const path = normalizeOptionalString(filename) || buildLargeOutputFilename("screenshot", match[1] === "jpeg" ? "jpg" : "png");
    if (!normalizeOptionalString(filename)) {
        await Tools.Files.mkdir(OPERIT_CLEAN_ON_EXIT_DIR, true);
    }
    await Tools.Files.writeBinary(path, match[2]);
    const image = await Tools.Media.registerFromPath({ type: "image", path });
    return { file_path: path, image_link: image.link };
}

async function type(params: TypePayload) {
    const result = await Tools.Net.browserType(params);
    return maybePersistLargeBrowserResponse(result, "type");
}

async function wait_for(params: WaitForPayload = {}) {
    if (params.selector || params.urlContains || params.networkIdle) {
        const result = await waitForPageCondition({
            selector: normalizeOptionalString(params.selector),
            urlContains: normalizeOptionalString(params.urlContains),
            networkIdle: params.networkIdle,
            timeout: params.timeout
        });
        return maybePersistLargeBrowserResponse(result, "wait_for");
    }
    const result = await Tools.Net.browserWaitFor({
        time: params.time,
        text: params.text,
        textGone: params.textGone
    });
    return maybePersistLargeBrowserResponse(result, "wait_for");
}

async function tabs(params: TabsPayload) {
    const result = await Tools.Net.browserTabs(params);
    return maybePersistLargeBrowserResponse(result, "tabs");
}

async function forward() {
    const result = await Tools.Net.browserNavigateForward({});
    return maybePersistLargeBrowserResponse(result, "forward");
}

async function reload() {
    const result = await Tools.Net.browserReload({});
    return maybePersistLargeBrowserResponse(result, "reload");
}

async function stop() {
    const result = await Tools.Net.browserStop({});
    return maybePersistLargeBrowserResponse(result, "stop");
}

async function status() {
    const result = await Tools.Net.browserStatus({});
    return maybePersistLargeBrowserResponse(result, "status");
}

async function scroll(params: ScrollPayload = {}) {
    const result = await Tools.Net.browserScroll({
        x: params.x,
        y: params.y
    });
    return maybePersistLargeBrowserResponse(result, "scroll");
}

/** Readable page text and links, the read_page surface over host extract. */
async function read_page(params: ReadPagePayload = {}) {
    const offset = Math.max(Math.floor(params.offset || 0), 0);
    const limit = Math.min(
        Math.max(Math.floor(params.limit || params.maxChars || 20000), 1),
        100000
    );
    if (offset === 0 && params.limit === undefined) {
        const result = await Tools.Net.browserExtract({
            maxChars: params.maxChars
        });
        return maybePersistLargeBrowserResponse(result, "read_page");
    }
    const config = JSON.stringify({ offset: offset, limit: limit });
    const code = [
        "const cfg = " + config + ";",
        "const text = (document.body ? document.body.innerText : '') || '';",
        "const slice = text.slice(cfg.offset, cfg.offset + cfg.limit);",
        "const links = Array.from(document.querySelectorAll('a[href]')).slice(0, 200).map(function (a) {",
        "  return { text: String(a.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 120), href: a.href };",
        "});",
        "return {",
        "  url: location.href,",
        "  title: document.title,",
        "  text: slice,",
        "  offset: cfg.offset,",
        "  limit: cfg.limit,",
        "  returnedChars: slice.length,",
        "  textChars: text.length,",
        "  hasMore: cfg.offset + slice.length < text.length,",
        "  nextOffset: cfg.offset + slice.length < text.length ? cfg.offset + slice.length : null,",
        "  links: links",
        "};"
    ].join("\n");
    const result = await Tools.Net.browserRunCode({ code: code });
    return maybePersistLargeBrowserResponse(result, "read_page");
}

async function downloads() {
    const result = await Tools.Net.browserDownloads({});
    return maybePersistLargeBrowserResponse(result, "downloads");
}

/**
 * Finds text or selector matches in the live page. Text search walks
 * visible text nodes and returns snippets with the owning element tag;
 * selector search returns element details. Nothing is highlighted in
 * the page, so find never changes page state unless scrollToFirst is set.
 */
async function find(params: FindPayload = {}) {
    const text = normalizeOptionalString(params.text);
    const selector = normalizeOptionalString(params.selector);
    if (!text && !selector) {
        throw new Error("find requires text or selector");
    }
    const config = JSON.stringify({
        text: text || null,
        selector: selector || null,
        maxResults: Math.min(Math.max(params.maxResults || 20, 1), 100),
        scrollToFirst: params.scrollToFirst === true,
        caseSensitive: params.caseSensitive === true
    });
    const code = [
        "const cfg = " + config + ";",
        "const matches = [];",
        "let total = 0;",
        "let firstElement = null;",
        "if (cfg.selector) {",
        "  const elements = document.querySelectorAll(cfg.selector);",
        "  total = elements.length;",
        "  elements.forEach(function (el, index) {",
        "    if (index === 0) firstElement = el;",
        "    if (matches.length < cfg.maxResults) {",
        "      const rect = el.getBoundingClientRect();",
        "      matches.push({",
        "        index: index,",
        "        tag: el.tagName.toLowerCase(),",
        "        text: String(el.innerText || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 200),",
        "        href: el.href || null,",
        "        visible: rect.width > 0 && rect.height > 0,",
        "        rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) }",
        "      });",
        "    }",
        "  });",
        "} else {",
        "  const needle = cfg.caseSensitive ? cfg.text : cfg.text.toLowerCase();",
        "  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);",
        "  let node;",
        "  while ((node = walker.nextNode())) {",
        "    const raw = node.nodeValue || '';",
        "    const haystack = cfg.caseSensitive ? raw : raw.toLowerCase();",
        "    let at = haystack.indexOf(needle);",
        "    while (at !== -1) {",
        "      total += 1;",
        "      const parent = node.parentElement;",
        "      if (!firstElement && parent) firstElement = parent;",
        "      if (matches.length < cfg.maxResults) {",
        "        const start = Math.max(0, at - 60);",
        "        matches.push({",
        "          index: total - 1,",
        "          tag: parent ? parent.tagName.toLowerCase() : null,",
        "          snippet: raw.slice(start, at + cfg.text.length + 60).replace(/\\s+/g, ' ').trim()",
        "        });",
        "      }",
        "      at = haystack.indexOf(needle, at + Math.max(needle.length, 1));",
        "    }",
        "  }",
        "}",
        "let scrolled = false;",
        "if (cfg.scrollToFirst && firstElement) {",
        "  firstElement.scrollIntoView({ block: 'center' });",
        "  scrolled = true;",
        "}",
        "return { url: location.href, title: document.title, total: total, returned: matches.length, scrolledToFirst: scrolled, matches: matches };"
    ].join("\n");
    const result = await Tools.Net.browserRunCode({ code: code });
    return maybePersistLargeBrowserResponse(result, "find");
}

async function pageStateOrNull(): Promise<unknown> {
    try {
        return JSON.parse(browserResultText(await Tools.Net.browserStatus({})));
    } catch (_) {
        return null;
    }
}

/**
 * One action with before and after page state, so the agent gets
 * evidence of where the action landed without a second round trip.
 */
async function act(params: ActPayload) {
    const action = (params.action || "").trim();
    const before = await pageStateOrNull();
    let result: BrowserToolResult;
    switch (action) {
        case "click":
            result = await Tools.Net.browserClick({
                ref: params.ref,
                selector: params.selector,
                element: params.element,
                doubleClick: params.doubleClick,
                button: params.button
            });
            break;
        case "type":
            if (!params.ref) throw new Error("act type requires ref");
            if (params.text === undefined) throw new Error("act type requires text");
            result = await Tools.Net.browserType({
                ref: params.ref,
                text: params.text,
                element: params.element,
                submit: params.submit,
                slowly: params.slowly
            });
            break;
        case "hover":
            if (!params.ref) throw new Error("act hover requires ref");
            result = await Tools.Net.browserHover({
                ref: params.ref,
                element: params.element
            });
            break;
        case "select_option":
            if (!params.ref) throw new Error("act select_option requires ref");
            if (!params.values) throw new Error("act select_option requires values");
            result = await Tools.Net.browserSelectOption({
                ref: params.ref,
                values: params.values,
                element: params.element
            });
            break;
        case "press_key":
            if (!params.key) throw new Error("act press_key requires key");
            result = await Tools.Net.browserPressKey({ key: params.key });
            break;
        case "scroll":
            result = await Tools.Net.browserScroll({ x: params.x, y: params.y });
            break;
        case "back":
            result = await Tools.Net.browserNavigateBack({});
            break;
        case "forward":
            result = await Tools.Net.browserNavigateForward({});
            break;
        case "reload":
            result = await Tools.Net.browserReload({});
            break;
        case "goto":
            if (!params.url) throw new Error("act goto requires url");
            result = await Tools.Net.browserNavigate({ url: params.url });
            break;
        case "wait_for":
            result = await Tools.Net.browserWaitFor({ text: params.text });
            break;
        default:
            throw new Error(
                "act action must be click, type, hover, select_option, press_key, scroll, back, forward, reload, goto, or wait_for"
            );
    }
    const after = await pageStateOrNull();
    const evidence: Record<string, unknown> = {
        action: action,
        before: before,
        after: after,
        result: browserResultText(result)
    };
    if (params.includeSnapshot) {
        evidence.snapshot = browserResultText(
            await Tools.Net.browserSnapshot({})
        );
    }
    return maybePersistLargeBrowserResponse(
        JSON.stringify(evidence),
        "act"
    );
}

/**
 * Cookies and web storage through page script. HttpOnly cookies cannot
 * be read this way; export_session states that limit in its result so a
 * partial export is never mistaken for a complete session backup.
 */
async function storage(params: StoragePayload) {
    const action = (params.action || "").trim();
    const config = JSON.stringify({
        action: action,
        key: params.key || null,
        value: params.value === undefined ? null : params.value,
        days: typeof params.days === "number" ? params.days : null,
        path: params.path || "/",
        data: params.data || null
    });
    const code = [
        "const cfg = " + config + ";",
        "function readCookies() {",
        "  const out = {};",
        "  document.cookie.split(';').forEach(function (part) {",
        "    const trimmed = part.trim();",
        "    if (!trimmed) return;",
        "    const eq = trimmed.indexOf('=');",
        "    if (eq === -1) { out[trimmed] = ''; return; }",
        "    out[trimmed.slice(0, eq)] = decodeURIComponent(trimmed.slice(eq + 1));",
        "  });",
        "  return out;",
        "}",
        "function readStore(store) {",
        "  const out = {};",
        "  for (let i = 0; i < store.length; i++) { const k = store.key(i); out[k] = store.getItem(k); }",
        "  return out;",
        "}",
        "function needKey() { if (!cfg.key) throw new Error('storage action ' + cfg.action + ' requires key'); }",
        "switch (cfg.action) {",
        "  case 'get_cookies': return { url: location.href, cookies: readCookies(), httpOnlyReadable: false };",
        "  case 'set_cookie': {",
        "    needKey();",
        "    let cookie = cfg.key + '=' + encodeURIComponent(cfg.value || '') + '; path=' + cfg.path;",
        "    if (cfg.days !== null) cookie += '; max-age=' + Math.round(cfg.days * 86400);",
        "    document.cookie = cookie;",
        "    return { set: cfg.key, cookies: readCookies() };",
        "  }",
        "  case 'delete_cookie':",
        "    needKey();",
        "    document.cookie = cfg.key + '=; path=' + cfg.path + '; max-age=0';",
        "    return { deleted: cfg.key, cookies: readCookies() };",
        "  case 'list_local': return { keys: Object.keys(readStore(localStorage)) };",
        "  case 'get_local': needKey(); return { key: cfg.key, value: localStorage.getItem(cfg.key) };",
        "  case 'set_local': needKey(); localStorage.setItem(cfg.key, cfg.value || ''); return { set: cfg.key };",
        "  case 'remove_local': needKey(); localStorage.removeItem(cfg.key); return { removed: cfg.key };",
        "  case 'clear_local': localStorage.clear(); return { cleared: 'local' };",
        "  case 'list_session': return { keys: Object.keys(readStore(sessionStorage)) };",
        "  case 'get_session': needKey(); return { key: cfg.key, value: sessionStorage.getItem(cfg.key) };",
        "  case 'set_session': needKey(); sessionStorage.setItem(cfg.key, cfg.value || ''); return { set: cfg.key };",
        "  case 'remove_session': needKey(); sessionStorage.removeItem(cfg.key); return { removed: cfg.key };",
        "  case 'clear_session': sessionStorage.clear(); return { cleared: 'session' };",
        "  case 'export_session':",
        "    return {",
        "      origin: location.origin,",
        "      exportedAt: new Date().toISOString(),",
        "      cookies: readCookies(),",
        "      localStorage: readStore(localStorage),",
        "      sessionStorage: readStore(sessionStorage),",
        "      limits: 'HttpOnly cookies are not included because page script cannot read them.'",
        "    };",
        "  case 'import_session': {",
        "    if (!cfg.data) throw new Error('storage import_session requires data');",
        "    const parsed = JSON.parse(cfg.data);",
        "    let cookies = 0, local = 0, session = 0;",
        "    Object.keys(parsed.cookies || {}).forEach(function (k) {",
        "      document.cookie = k + '=' + encodeURIComponent(parsed.cookies[k]) + '; path=/';",
        "      cookies += 1;",
        "    });",
        "    Object.keys(parsed.localStorage || {}).forEach(function (k) { localStorage.setItem(k, parsed.localStorage[k]); local += 1; });",
        "    Object.keys(parsed.sessionStorage || {}).forEach(function (k) { sessionStorage.setItem(k, parsed.sessionStorage[k]); session += 1; });",
        "    return { imported: { cookies: cookies, localStorage: local, sessionStorage: session }, origin: location.origin };",
        "  }",
        "  default:",
        "    throw new Error('storage action must be get_cookies, set_cookie, delete_cookie, list_local, get_local, set_local, remove_local, clear_local, list_session, get_session, set_session, remove_session, clear_session, export_session, or import_session');",
        "}"
    ].join("\n");
    const result = await Tools.Net.browserRunCode({ code: code });
    return maybePersistLargeBrowserResponse(result, "storage");
}

async function browserMain() {
    return "Browser package ready: " + TOOL_NAMES.join(", ");
}

exports.click = click;
exports.close = close;
exports.close_all = close_all;
exports.console_messages = console_messages;
exports.drag = drag;
exports.evaluate = evaluate;
exports.upload = upload;
exports.fill_form = fill_form;
exports.dialog = dialog;
exports.hover = hover;
exports.goto = goto;
exports.back = back;
exports.network_requests = network_requests;
exports.press_key = press_key;
exports.resize = resize;
exports.run_code = run_code;
exports.select_option = select_option;
exports.snapshot = snapshot;
exports.take_screenshot = take_screenshot;
exports.type = type;
exports.wait_for = wait_for;
exports.tabs = tabs;
exports.forward = forward;
exports.reload = reload;
exports.stop = stop;
exports.status = status;
exports.scroll = scroll;
exports.read_page = read_page;
exports.find = find;
exports.act = act;
exports.downloads = downloads;
exports.storage = storage;
exports.main = browserMain;
