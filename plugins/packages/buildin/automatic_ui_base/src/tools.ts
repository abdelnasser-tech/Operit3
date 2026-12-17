/* METADATA
{
    "api_version": "2.0.0",
    "name": "Automatic_ui_base",
    "display_name": {
        "zh": "Automation Base Tools",
        "en": "Automation Base Tools"
    },
    "description": {
        "zh": "Basic UI automation for the device system interface and other apps. Disabled by default; requires a whole-device platform provider.",
        "en": "Basic UI automation for the device system interface and other apps. Disabled by default; requires a whole-device platform provider."
    },
    "category": "Automatic",
    "enabledByDefault": true,
    "tools": [
        {
            "name": "usage_advice",
            "description": {
                "zh": "Discover windows with list_windows and select one with focus_window(window_id). Trees, screenshots and input then share window-local coordinates with (0,0) at the top left; Android floating windows use their original virtual display. Window-list bounds only locate the physical preview. get_page_info without an ID retains selection; an explicit ID selects that window without activating it. Omit window_id from focus_window to clear selection and restore desktop capture and screen coordinates. Native floating app launches are normal. Scroll invisible or edge-clipped nodes into view and refresh the tree; disabled controls cannot be clicked. Select by text, ID, description or bounds; use index for duplicates and partialMatch for substrings. Inspect the page after input to confirm its effect. Report stale windows, permission and unsupported-platform errors. The indicator passes through input. Call complete_ui_operation after completing or abandoning UI operations, before replying.",
                "en": "Discover windows with list_windows and select one with focus_window(window_id). Trees, screenshots and input then share window-local coordinates with (0,0) at the top left; Android floating windows use their original virtual display. Window-list bounds only locate the physical preview. get_page_info without an ID retains selection; an explicit ID selects that window without activating it. Omit window_id from focus_window to clear selection and restore desktop capture and screen coordinates. Native floating app launches are normal. Scroll invisible or edge-clipped nodes into view and refresh the tree; disabled controls cannot be clicked. Select by text, ID, description or bounds; use index for duplicates and partialMatch for substrings. Inspect the page after input to confirm its effect. Report stale windows, permission and unsupported-platform errors. The indicator passes through input. Call complete_ui_operation after completing or abandoning UI operations, before replying."
            },
            "parameters": [],
            "advice": true,
            "display": {
                "label": {
                    "zh": "Read automation guidance",
                    "en": "Read automation guidance"
                },
                "icon": "info"
            }
        },
        {
            "name": "complete_ui_operation",
            "description": {
                "zh": "Finish this chat's UI automation. After the last active operation, close hosted windows, release screens, clear selection and dismiss the overlay. Await completion before replying to the user. Safe to repeat. Release is deferred while another chat is operating.",
                "en": "Finish this chat's UI automation. After the last active operation, close hosted windows, release screens, clear selection and dismiss the overlay. Await completion before replying to the user. Safe to repeat. Release is deferred while another chat is operating."
            },
            "parameters": [],
            "display": { "label": { "zh": "Complete UI operation", "en": "Complete UI operation" }, "icon": "check" }
        },
        {
            "name": "app_launch",
            "description": {
                "zh": "Launch an app by its device identifier using the configured native window or primary screen. A floating window is a normal mode. Discover, focus and inspect its window after launch. Report the actual failure.",
                "en": "Launch an app by its device identifier using the configured native window or primary screen. A floating window is a normal mode. Discover, focus and inspect its window after launch. Report the actual failure."
            },
            "parameters": [
                {
                    "name": "package_name",
                    "description": {
                        "zh": "Application identifier from the system app list, such as an Android package name.",
                        "en": "Application identifier from the system app list, such as an Android package name."
                    },
                    "type": "string",
                    "required": true
                }
            ],
            "display": {
                "label": {
                    "zh": "Launch app",
                    "en": "Launch app"
                },
                "icon": "package",
                "targetParameter": "package_name"
            }
        },
        {
            "name": "list_windows",
            "description": {
                "zh": "List native system windows with windowId, title, application, bounds, active, focused and minimized state.",
                "en": "List native system windows with windowId, title, application, bounds, active, focused and minimized state."
            },
            "parameters": [],
            "display": { "label": { "zh": "List system windows", "en": "List system windows" }, "icon": "screen" }
        },
        {
            "name": "focus_window",
            "description": {
                "zh": "Select a native windowId. Android operates on its original virtual display: minimizing or resizing the preview does not affect trees, screenshots or input, and selection preserves the preview size. Windows/macOS/Linux X11 show a host-owned preview without bringing the source in front of the user. Trees, screenshots and input then share window-local coordinates with (0,0) at the top left. Omit window_id to clear selection and return to desktop capture and screen coordinates. Stale targets fail.",
                "en": "Select a native windowId. Android operates on its original virtual display: minimizing or resizing the preview does not affect trees, screenshots or input, and selection preserves the preview size. Windows/macOS/Linux X11 show a host-owned preview without bringing the source in front of the user. Trees, screenshots and input then share window-local coordinates with (0,0) at the top left. Omit window_id to clear selection and return to desktop capture and screen coordinates. Stale targets fail."
            },
            "parameters": [{ "name": "window_id", "type": "string", "required": false,
                "description": { "zh": "Native window ID; omit to clear selection.", "en": "Native window ID; omit to clear selection." } }],
            "display": { "label": { "zh": "Focus system window", "en": "Focus system window" }, "icon": "screen", "targetParameter": "window_id" }
        },
        {
            "name": "get_page_info",
            "description": {
                "zh": "Read the complete accessibility tree and return a bounded summary. An explicit window_id selects that window for local tree, screenshot and input coordinates. Omit it to retain selection, or inspect the active main surface in screen coordinates when no window is selected.",
                "en": "Read the complete accessibility tree and return a bounded summary. An explicit window_id selects that window for local tree, screenshot and input coordinates. Omit it to retain selection, or inspect the active main surface in screen coordinates when no window is selected."
            },
            "parameters": [{ "name": "window_id", "type": "string", "required": false,
                "description": { "zh": "Native window ID; omit to retain the current selection.", "en": "Native window ID; omit to retain the current selection." } }],
            "display": {
                "label": {
                    "zh": "Read window UI tree",
                    "en": "Read window UI tree"
                },
                "icon": "search"
            }
        },
        {
            "name": "get_page_screenshot_image",
            "description": {
                "zh": "Capture the selected window with screenshot pixels matching its tree and input coordinates from (0,0). Capture the main surface when selection is cleared. Return a VFS path and registered image link.",
                "en": "Capture the selected window with screenshot pixels matching its tree and input coordinates from (0,0). Capture the main surface when selection is cleared. Return a VFS path and registered image link."
            },
            "parameters": [],
            "display": {
                "label": {
                    "zh": "Capture device screen",
                    "en": "Capture device screen"
                },
                "icon": "screen"
            }
        },
        {
            "name": "tap",
            "description": {
                "zh": "Simulate a tap at the specified coordinates.",
                "en": "Simulate a tap at the specified coordinates."
            },
            "parameters": [
                {
                    "name": "x",
                    "description": {
                        "zh": "X coordinate.",
                        "en": "X coordinate."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "y",
                    "description": {
                        "zh": "Y coordinate.",
                        "en": "Y coordinate."
                    },
                    "type": "number",
                    "required": true
                }
            ],
            "display": {
                "label": {
                    "zh": "Tap screen",
                    "en": "Tap screen"
                },
                "icon": "tap"
            }
        },
        {
            "name": "double_tap",
            "description": {
                "zh": "Simulate a double tap at the specified coordinates (two quick taps).",
                "en": "Simulate a double tap at the specified coordinates (two quick taps)."
            },
            "parameters": [
                {
                    "name": "x",
                    "description": {
                        "zh": "X coordinate.",
                        "en": "X coordinate."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "y",
                    "description": {
                        "zh": "Y coordinate.",
                        "en": "Y coordinate."
                    },
                    "type": "number",
                    "required": true
                }
            ],
            "display": {
                "label": {
                    "zh": "Double tap screen",
                    "en": "Double tap screen"
                },
                "icon": "double_tap"
            }
        },
        {
            "name": "long_press",
            "description": {
                "zh": "Simulate a long press at the specified coordinates. Useful for context menus or starting a drag.",
                "en": "Simulate a long press at the specified coordinates. Useful for context menus or starting a drag."
            },
            "parameters": [
                {
                    "name": "x",
                    "description": {
                        "zh": "X coordinate.",
                        "en": "X coordinate."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "y",
                    "description": {
                        "zh": "Y coordinate.",
                        "en": "Y coordinate."
                    },
                    "type": "number",
                    "required": true
                }
            ],
            "display": {
                "label": {
                    "zh": "Long press screen",
                    "en": "Long press screen"
                },
                "icon": "long_press"
            }
        },
        {
            "name": "click_element",
            "description": {
                "zh": "Click a system UI element by text, resource ID, class, content description or bounds; supply at least one criterion.",
                "en": "Click a system UI element by text, resource ID, class, content description or bounds; supply at least one criterion."
            },
            "parameters": [
                {
                    "name": "resourceId",
                    "description": {
                        "zh": "Element resourceId.",
                        "en": "Element resourceId."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "text",
                    "description": {
                        "zh": "Element text.",
                        "en": "Element text."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "className",
                    "description": {
                        "zh": "Element class name.",
                        "en": "Element class name."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "contentDesc",
                    "description": {
                        "zh": "Accessibility content description.",
                        "en": "Accessibility content description."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "index",
                    "description": {
                        "zh": "Index of the matched element to click (0-based, default: 0).",
                        "en": "Index of the matched element to click (0-based, default: 0)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "partialMatch",
                    "description": {
                        "zh": "Enable partial match (default: false).",
                        "en": "Enable partial match (default: false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "bounds",
                    "description": {
                        "zh": "Element bounds in format '[left,top][right,bottom]'.",
                        "en": "Element bounds in format '[left,top][right,bottom]'."
                    },
                    "type": "string",
                    "required": false
                }
            ],
            "display": {
                "label": {
                    "zh": "Click UI element",
                    "en": "Click UI element"
                },
                "icon": "tap"
            }
        },
        {
            "name": "set_input_text",
            "description": {
                "zh": "Set the focused field or a field with a unique resource ID; an empty string clears it.",
                "en": "Set the focused field or a field with a unique resource ID; an empty string clears it."
            },
            "parameters": [
                {
                    "name": "text",
                    "description": {
                        "zh": "Text to input.",
                        "en": "Text to input."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "resource_id",
                    "description": {
                        "zh": "Optional unique input resource ID.",
                        "en": "Optional unique input resource ID."
                    },
                    "type": "string",
                    "required": false
                }
            ],
            "display": {
                "label": {
                    "zh": "Set input text",
                    "en": "Set input text"
                },
                "icon": "edit"
            }
        },
        {
            "name": "press_key",
            "description": {
                "zh": "Simulate a key press.",
                "en": "Simulate a key press."
            },
            "parameters": [
                {
                    "name": "key_code",
                    "description": {
                        "zh": "Provider-supported named key: e.g. ENTER, TAB, ESCAPE on desktop or BACK, HOME, RECENTS on Android.",
                        "en": "Provider-supported named key: e.g. ENTER, TAB, ESCAPE on desktop or BACK, HOME, RECENTS on Android."
                    },
                    "type": "string",
                    "required": true
                }
            ],
            "display": {
                "label": {
                    "zh": "Press key",
                    "en": "Press key"
                },
                "targetParameter": "key_code",
                "icon": "keyboard"
            }
        },
        {
            "name": "swipe",
            "description": {
                "zh": "Simulate a swipe gesture.",
                "en": "Simulate a swipe gesture."
            },
            "parameters": [
                {
                    "name": "start_x",
                    "description": {
                        "zh": "Start X coordinate.",
                        "en": "Start X coordinate."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "start_y",
                    "description": {
                        "zh": "Start Y coordinate.",
                        "en": "Start Y coordinate."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "end_x",
                    "description": {
                        "zh": "End X coordinate.",
                        "en": "End X coordinate."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "end_y",
                    "description": {
                        "zh": "End Y coordinate.",
                        "en": "End Y coordinate."
                    },
                    "type": "number",
                    "required": true
                },
                {
                    "name": "duration",
                    "description": {
                        "zh": "Duration from 1 to 60000 milliseconds; defaults to 300.",
                        "en": "Duration from 1 to 60000 milliseconds; defaults to 300."
                    },
                    "type": "number",
                    "required": false
                }
            ],
            "display": {
                "label": {
                    "zh": "Swipe screen",
                    "en": "Swipe screen"
                },
                "icon": "swipe"
            }
        },
        {
            "name": "shower_status",
            "description": {
                "zh": "Report Shower virtual display capability, authorization, overlay permission and live sessions. Never starts the native service. Launch only when supported and authorized are both true.",
                "en": "Report Shower virtual display capability, authorization, overlay permission and live sessions. Never starts the native service. Launch only when supported and authorized are both true."
            },
            "parameters": [],
            "display": {
                "label": {
                    "zh": "Shower status",
                    "en": "Shower status"
                },
                "icon": "screen"
            }
        },
        {
            "name": "shower_launch",
            "description": {
                "zh": "Launch an app on a new Shower virtual display without taking over the main screen. Returns the session windowId and displayId; then focus_window that window for trees, screenshots and input. Android requires authorized Shizuku or Root and overlay permission.",
                "en": "Launch an app on a new Shower virtual display without taking over the main screen. Returns the session windowId and displayId; then focus_window that window for trees, screenshots and input. Android requires authorized Shizuku or Root and overlay permission."
            },
            "parameters": [
                {
                    "name": "package_name",
                    "description": {
                        "zh": "Application package name to launch.",
                        "en": "Application package name to launch."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "component",
                    "description": {
                        "zh": "Optional flattened component name; defaults to the launcher activity.",
                        "en": "Optional flattened component name; defaults to the launcher activity."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "agent_token",
                    "description": {
                        "zh": "Per-agent Shower token from Settings, Shower control; required when token mode is on.",
                        "en": "Per-agent Shower token from Settings, Shower control; required when token mode is on."
                    },
                    "type": "string",
                    "required": false
                }
            ],
            "display": {
                "label": {
                    "zh": "Launch on virtual display",
                    "en": "Launch on virtual display"
                },
                "icon": "screen",
                "targetParameter": "package_name"
            }
        },
        {
            "name": "shower_close",
            "description": {
                "zh": "Close one Shower virtual display session by session_id, or every Shower session when session_id is omitted. Returns how many sessions closed.",
                "en": "Close one Shower virtual display session by session_id, or every Shower session when session_id is omitted. Returns how many sessions closed."
            },
            "parameters": [
                {
                    "name": "session_id",
                    "description": {
                        "zh": "Optional Shower session ID; omit to close all Shower sessions.",
                        "en": "Optional Shower session ID; omit to close all Shower sessions."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "agent_token",
                    "description": {
                        "zh": "Per-agent Shower token; required when token mode is on.",
                        "en": "Per-agent Shower token; required when token mode is on."
                    },
                    "type": "string",
                    "required": false
                }
            ],
            "display": {
                "label": {
                    "zh": "Close virtual display",
                    "en": "Close virtual display"
                },
                "icon": "screen",
                "targetParameter": "session_id"
            }
        },
        {
            "name": "shower_control",
            "description": {
                "zh": "Shower control plane: summary, lease, release, handoff to the main screen for passwords or codes, and read-only preview. Tiers look_only, steady, easy, full plus blocked and read-only app lists are enforced. Creating agents, take-over, and confirmation approval are user-only in Settings, Shower control.",
                "en": "Shower control plane: summary, lease, release, handoff to the main screen for passwords or codes, and read-only preview. Tiers look_only, steady, easy, full plus blocked and read-only app lists are enforced. Creating agents, take-over, and confirmation approval are user-only in Settings, Shower control."
            },
            "parameters": [
                {
                    "name": "action",
                    "description": {
                        "zh": "summary, lease, release, handoff, or preview.",
                        "en": "summary, lease, release, handoff, or preview."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "session_id",
                    "description": {
                        "zh": "Shower session ID; required except for summary.",
                        "en": "Shower session ID; required except for summary."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "enabled",
                    "description": {
                        "zh": "Preview on or off.",
                        "en": "Preview on or off."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "agent_token",
                    "description": {
                        "zh": "Per-agent Shower token; required when token mode is on.",
                        "en": "Per-agent Shower token; required when token mode is on."
                    },
                    "type": "string",
                    "required": false
                }
            ],
            "display": {
                "label": {
                    "zh": "Shower control",
                    "en": "Shower control"
                },
                "icon": "screen",
                "targetParameter": "action"
            }
        }
    ]
}
*/

const UIAutomationTools = (() => {

    type ToolResponse = {
        success: boolean;
        message: string;
        data?: unknown;
    };

    type PointParams = { x: number; y: number };
    type ElementParams = {
        resourceId?: string;
        text?: string;
        className?: string;
        contentDesc?: string;
        index?: number;
        partialMatch?: boolean;
        bounds?: string;
    };
    type SwipeParams = {
        start_x: number;
        start_y: number;
        end_x: number;
        end_y: number;
        duration?: number;
    };

    /** Discovers native windows before selecting a target for automation. */
    async function list_windows(): Promise<ToolResponse> {
        return { success: true, message: 'Successfully retrieved the system window list', data: await Tools.UI.listWindows() };
    }

    /** Selects the caller's native target or clears it through the owning host. */
    async function focus_window(params: { window_id?: string }): Promise<ToolResponse> {
        const data = await Tools.UI.focusWindow(params.window_id);
        await markTarget(params.window_id);
        return { success: true, message: params.window_id ? 'Successfully selected the system window' : 'Window selection cleared; returned to the main screen', data };
    }

    /** Returns the complete accessibility tree of the selected native window. */
    async function get_page_info(params: { window_id?: string }): Promise<ToolResponse> {
        const page = await Tools.UI.getPageInfo(params.window_id);
        if (page.scope === 'window' && page.windowId) await markTarget(page.windowId);
        return {
            success: true, message: 'Successfully retrieved the window UI summary',
            data: {
                windowId: page.windowId, packageName: page.packageName, activityName: page.activityName,
                scope: page.scope, truncated: page.truncated, summary: page.summary,
                coordinateNote: page.scope === 'window'
                    ? 'Tree bounds, screenshot pixels and input share window-local coordinates with (0,0) at the top left. Window-list bounds only locate the preview on the desktop. Desktop previews show the selected source without requiring foreground activation. Scroll clipped or offscreen elements into view and read again. Call focus_window without window_id to return to the main screen.'
                    : 'No window is selected. Tree bounds, input and screenshot use desktop coordinates. Supply window_id to select a window and use its local coordinates and screenshot. Scroll clipped or offscreen elements into view and read again.',
            },
        };
    }

    /** Captures and registers a screenshot through platform-neutral Host and VFS APIs. */
    async function get_page_screenshot_image(): Promise<ToolResponse> {
        const path = await toolCall('capture_screenshot', {});
        const image = await Tools.Media.registerFromPath({ type: 'image', path });
        return {
            success: true,
            message: 'Successfully captured the device screen',
            data: { file_path: path, image_link: image.link },
        };
    }

    /** Taps the requested position in the provider's screen coordinate space. */
    async function tap(params: PointParams): Promise<ToolResponse> {
        const result = await Tools.UI.tap(params.x, params.y);
        return { success: true, message: 'Tap succeeded', data: result };
    }

    /** Performs the original two-tap sequence with a short explicit interval. */
    async function double_tap(params: PointParams): Promise<ToolResponse> {
        const first = await Tools.UI.tap(params.x, params.y);
        await Tools.System.sleep(120);
        const second = await Tools.UI.tap(params.x, params.y);
        return { success: true, message: 'Double tap succeeded', data: { first, second } };
    }

    /** Long-presses the requested system screen position. */
    async function long_press(params: PointParams): Promise<ToolResponse> {
        const result = await Tools.UI.longPress(params.x, params.y);
        return { success: true, message: 'Long press succeeded', data: result };
    }

    /** Passes explicit element criteria to the common system UI selector. */
    async function click_element(params: ElementParams): Promise<ToolResponse> {
        const result = await Tools.UI.clickElement(params);
        return { success: true, message: 'Element tap succeeded', data: result };
    }

    /** Sets or clears the focused field or an explicitly addressed input element. */
    async function set_input_text(params: { text: string; resource_id?: string }): Promise<ToolResponse> {
        const result = await Tools.UI.setText(params.text, params.resource_id);
        return { success: true, message: 'Text input succeeded', data: result };
    }

    /** Sends a named key supported by the device's system provider. */
    async function press_key(params: { key_code: string }): Promise<ToolResponse> {
        const result = await Tools.UI.pressKey(params.key_code);
        return { success: true, message: 'Key press succeeded', data: result };
    }

    /** Preserves the caller's swipe duration when forwarding the gesture. */
    async function swipe(params: SwipeParams): Promise<ToolResponse> {
        const result = await Tools.UI.swipe(
            params.start_x, params.start_y, params.end_x, params.end_y, params.duration,
        );
        return { success: true, message: 'Swipe succeeded', data: result };
    }

    /** Reports Shower capability and sessions without starting the native service. */
    async function shower_status(): Promise<ToolResponse> {
        const status = await Tools.UI.showerStatus();
        return { success: true, message: status.detail, data: { status } };
    }

    /** Launches an app on a Shower virtual display and returns its session identity. */
    async function shower_launch(params: { package_name: string; component?: string; agent_token?: string }): Promise<ToolResponse> {
        if (!params.package_name?.trim()) throw new Error('The package_name parameter is required');
        const session = await Tools.UI.showerLaunch(params.package_name.trim(), params.component?.trim() || undefined, params.agent_token?.trim() || undefined);
        // Native session JSON uses camelCase keys; declarations use snake_case.
        const raw = session as unknown as Record<string, unknown>;
        const packageName = raw.packageName ?? session.package_name;
        const displayId = raw.displayId ?? session.display_id;
        const windowId = raw.windowId ?? session.window_id;
        return {
            success: true,
            message: `Launched ${packageName} on Shower virtual display ${displayId}; focus window ${windowId} to inspect and control it`,
            data: { session },
        };
    }

    /** Closes one Shower session, or all of them when no session ID is given. */
    async function shower_close(params: { session_id?: string; agent_token?: string }): Promise<ToolResponse> {
        const result = await Tools.UI.showerClose(params.session_id?.trim() || undefined, params.agent_token?.trim() || undefined);
        const closed = (result as { closed?: number } | null)?.closed ?? 0;
        return { success: true, message: `Closed ${closed} Shower session(s)`, data: result };
    }

    /** Runs one agent Shower control action; user actions stay in Settings. */
    async function shower_control(params: { action: string; session_id?: string; enabled?: boolean; agent_token?: string }): Promise<ToolResponse> {
        if (!params.action?.trim()) throw new Error('The action parameter is required');
        const result = await Tools.UI.showerControl(
            params.action.trim(),
            params.session_id?.trim() || undefined,
            params.enabled,
            params.agent_token?.trim() || undefined,
        );
        return { success: true, message: `Shower control ${params.action.trim()} completed`, data: result };
    }

    /** Launches exactly the requested app and preserves the platform operation outcome. */
    async function app_launch(params: { package_name: string }): Promise<ToolResponse> {
        if (!params.package_name?.trim()) throw new Error('The package_name parameter is required');
        const operation = await Tools.System.startApp(params.package_name);
        return {
            success: operation.success,
            message: operation.details,
            data: { operation },
        };
    }

    /** Adapts a typed handler to the package completion boundary without alternate actions. */
    function asTool<P>(handler: (params: P) => Promise<ToolResponse>, startsOperation = true, target?: (params: P) => string | undefined): (params: P) => Promise<void> {
        /** Reports the actual operation result or failure to the package caller. */
        return async function (params: P): Promise<void> {
            try {
                const chatId = getChatId();
                if (startsOperation && chatId) {
                    const windowId = target?.(params);
                    await ToolPkg.ipc.call("ui_automation.begin", { chatId, ...(windowId ? { windowId } : {}) }, { targetRuntime: "main" });
                }
                complete(await handler(params));
            } catch (error: unknown) {
                complete({ success: false, message: error instanceof Error ? error.message : String(error) });
            }
        };
    }

    /** Reconciles a focused/restored window or the actual window returned by a snapshot. */
    async function markTarget(windowId?: string): Promise<void> {
        const chatId = getChatId();
        if (chatId) await ToolPkg.ipc.call("ui_automation.begin", { chatId, windowId: windowId ?? null }, { targetRuntime: "main" });
    }

    /** Awaits the owning main runtime instead of changing isolated tool-runtime state. */
    async function complete_ui_operation(): Promise<ToolResponse> {
        const chatId = getChatId();
        if (!chatId) throw new Error('The current call has no chat context, so the UI operation cannot be finished');
        await ToolPkg.ipc.call("ui_automation.complete", { chatId, closeWindows: true }, { targetRuntime: "main" });
        return { success: true, message: 'The UI operation for this chat is complete; the hosted floating window was closed, the screen released, and the selection cleared when the last operation ended. Release is deferred while another chat is still operating.' };
    }

    /** Reports package readiness without performing any device input. */
    async function main(): Promise<void> {
        complete({ success: true, message: 'Automation base tools package loaded' });
    }

    return {
        complete_ui_operation: asTool(complete_ui_operation, false),
        list_windows: asTool(list_windows),
        focus_window: asTool(focus_window, true, params => params.window_id),
        get_page_info: asTool(get_page_info, true, params => params.window_id),
        app_launch: asTool(app_launch),
        get_page_screenshot_image: asTool(get_page_screenshot_image),
        tap: asTool(tap),
        double_tap: asTool(double_tap),
        long_press: asTool(long_press),
        click_element: asTool(click_element),
        set_input_text: asTool(set_input_text),
        press_key: asTool(press_key),
        swipe: asTool(swipe),
        shower_status: asTool(shower_status, false),
        shower_launch: asTool(shower_launch),
        shower_close: asTool(shower_close),
        shower_control: asTool(shower_control),
        main,
    };
})();

exports.get_page_info = UIAutomationTools.get_page_info;
exports.complete_ui_operation = UIAutomationTools.complete_ui_operation;
exports.list_windows = UIAutomationTools.list_windows;
exports.focus_window = UIAutomationTools.focus_window;
exports.app_launch = UIAutomationTools.app_launch;
exports.get_page_screenshot_image = UIAutomationTools.get_page_screenshot_image;
exports.tap = UIAutomationTools.tap;
exports.double_tap = UIAutomationTools.double_tap;
exports.long_press = UIAutomationTools.long_press;
exports.click_element = UIAutomationTools.click_element;
exports.set_input_text = UIAutomationTools.set_input_text;
exports.press_key = UIAutomationTools.press_key;
exports.swipe = UIAutomationTools.swipe;
exports.shower_status = UIAutomationTools.shower_status;
exports.shower_launch = UIAutomationTools.shower_launch;
exports.shower_close = UIAutomationTools.shower_close;
exports.shower_control = UIAutomationTools.shower_control;
exports.main = UIAutomationTools.main;
