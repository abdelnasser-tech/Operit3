import { manageSessions } from "./sessions";
import { TerminalProgress } from "./progress";

type SuperAdminParams = Record<string, unknown>;

type TerminalParams = SuperAdminParams & {
    command?: string;
    profileId?: string;
};

type TerminalSessionParams = SuperAdminParams & {
    sessionId: string;
};

type TerminalInputParams = TerminalSessionParams & {
    input?: string;
    control?: string;
};

type PersistedTerminalOutput = {
    output_saved_to: string;
    output_chars: number;
};

/* METADATA
{
    "api_version": "2.0.0",
    "name": "super_admin",
    "display_name": {
        "zh": "Super Admin",
        "en": "Super Admin"
    },
    "description": {
        "zh": "Runs terminal commands and manages sessions.",
        "en": "Runs terminal commands and manages sessions."
    },
    "enabledByDefault": true,
    "category": "System",
    "states": [
        {
            "id": "windows", "condition": "platform.windows", "inheritTools": true,
            "tools": [{
                "name": "platform_paths", "advice": true, "parameters": [],
                "description": {
                    "zh": "Current platform: Windows. File-tool path /virtual/windows/c/... maps to native C:\\...; other drives follow the same pattern. Native terminals use Windows paths and the selected shell syntax. WSL profiles use Linux paths in the selected distribution; the Host converts the working directory. Do not guess /mnt/<drive> mappings or pass Windows VFS prefixes to Bash.",
                    "en": "Current platform: Windows. File-tool path /virtual/windows/c/... maps to native C:\\...; other drives follow the same pattern. Native terminals use Windows paths and the selected shell syntax. WSL profiles use Linux paths in the selected distribution; the Host converts the working directory. Do not guess /mnt/<drive> mappings or pass Windows VFS prefixes to Bash."
                }
            }]
        },
        {
            "id": "linux", "condition": "platform.linux", "inheritTools": true,
            "tools": [{
                "name": "platform_paths", "advice": true, "parameters": [],
                "description": {
                    "zh": "Current platform: Linux. File-tool path /virtual/linux/... maps to native /..., e.g. /virtual/linux/app/run.py maps to terminal path /app/run.py. Terminal /app is a native directory; file-tool /app is an application VFS alias, so matching names do not imply the same directory. Use POSIX paths and the selected shell syntax.",
                    "en": "Current platform: Linux. File-tool path /virtual/linux/... maps to native /..., e.g. /virtual/linux/app/run.py maps to terminal path /app/run.py. Terminal /app is a native directory; file-tool /app is an application VFS alias, so matching names do not imply the same directory. Use POSIX paths and the selected shell syntax."
                }
            }]
        },
        {
            "id": "macos", "condition": "platform.macos", "inheritTools": true,
            "tools": [{
                "name": "platform_paths", "advice": true, "parameters": [],
                "description": {
                    "zh": "Current platform: macOS. File-tool path /virtual/macos/... maps to native /..., e.g. /virtual/macos/Users/alice/project maps to terminal /Users/alice/project. Use the selected shell syntax. File access remains subject to existing application grants.",
                    "en": "Current platform: macOS. File-tool path /virtual/macos/... maps to native /..., e.g. /virtual/macos/Users/alice/project maps to terminal /Users/alice/project. Use the selected shell syntax. File access remains subject to existing application grants."
                }
            }]
        },
        {
            "id": "android", "condition": "platform.android", "inheritTools": true,
            "tools": [{
                "name": "platform_paths", "advice": true, "parameters": [],
                "description": {
                    "zh": "Current platform: Android. File-tool /virtual/android/root/... maps to system /...; /virtual/android/sdcard/... maps to shared storage /sdcard/.... /virtual/android/documents/<id>/... is an authorized SAF document tree for file tools, not a physical terminal path. System shell, PRoot/chroot distributions and Termux have distinct roots and permissions. Environment context identifies the selected profile; the Host maps its working directory. Do not mix their /root, /home or /data paths.",
                    "en": "Current platform: Android. File-tool /virtual/android/root/... maps to system /...; /virtual/android/sdcard/... maps to shared storage /sdcard/.... /virtual/android/documents/<id>/... is an authorized SAF document tree for file tools, not a physical terminal path. System shell, PRoot/chroot distributions and Termux have distinct roots and permissions. Environment context identifies the selected profile; the Host maps its working directory. Do not mix their /root, /home or /data paths."
                }
            }]
        },
        {
            "id": "ios", "condition": "platform.ios", "inheritTools": true,
            "tools": [{
                "name": "platform_paths", "advice": true, "parameters": [],
                "description": {
                    "zh": "Current platform: iOS. File-tool /virtual/ios/... denotes host /..., subject to the application sandbox and existing grants. Terminal profiles can have a separate filesystem. Use the Host-mapped working directory and relative paths; host VFS addresses are not terminal-internal paths.",
                    "en": "Current platform: iOS. File-tool /virtual/ios/... denotes host /..., subject to the application sandbox and existing grants. Terminal profiles can have a separate filesystem. Use the Host-mapped working directory and relative paths; host VFS addresses are not terminal-internal paths."
                }
            }]
        },
        {
            "id": "ohos", "condition": "platform.ohos", "inheritTools": true,
            "tools": [{
                "name": "platform_paths", "advice": true, "parameters": [],
                "description": {
                    "zh": "Current platform: OpenHarmony. File-tool /virtual/ohos/... maps to host /..., subject to sandbox permissions and grants. The Host maps host directories beneath /mnt/host-root in the terminal. Use paths relative to the current working directory; Android shared-storage paths do not apply.",
                    "en": "Current platform: OpenHarmony. File-tool /virtual/ohos/... maps to host /..., subject to sandbox permissions and grants. The Host maps host directories beneath /mnt/host-root in the terminal. Use paths relative to the current working directory; Android shared-storage paths do not apply."
                }
            }]
        },
        {
            "id": "web", "condition": "platform.web", "inheritTools": true,
            "tools": [{
                "name": "platform_paths", "advice": true, "parameters": [],
                "description": {
                    "zh": "Current platform: Web. File tools access browser-private storage and authorized resource mounts, with no native drive letters or native POSIX root. The terminal runs in a virtual environment; the Host exposes browser storage through /mnt/operit-host and maps the working directory. Use relative paths from that directory rather than guessing physical paths on the user's computer.",
                    "en": "Current platform: Web. File tools access browser-private storage and authorized resource mounts, with no native drive letters or native POSIX root. The terminal runs in a virtual environment; the Host exposes browser storage through /mnt/operit-host and maps the working directory. Use relative paths from that directory rather than guessing physical paths on the user's computer."
                }
            }]
        }
    ],
    "tools": [
        {
            "name": "usage_advice", "advice": true, "parameters": [],
            "description": {
                "zh": "Paths: file tools use VFS addresses. /operitapp/workspaces/<id>/ holds app-managed projects; /operitapp/outputs/<id>/ is this conversation family's persistent output directory. Bound projects may also reside under /virtual/.... At terminal startup the Host maps the current file directory into the selected profile: `.` is the bound primary workspace, or the persistent output directory when unbound. A failed directory change stops execution. Use supplied relative paths for project files, attachments and outputs without scanning root or home. /operitapp and /virtual are application file addresses, not same-named shell mounts. Cross-mount paths require Host resolution; do not place VFS absolute paths directly into terminal commands.",
                "en": "Paths: file tools use VFS addresses. /operitapp/workspaces/<id>/ holds app-managed projects; /operitapp/outputs/<id>/ is this conversation family's persistent output directory. Bound projects may also reside under /virtual/.... At terminal startup the Host maps the current file directory into the selected profile: `.` is the bound primary workspace, or the persistent output directory when unbound. A failed directory change stops execution. Use supplied relative paths for project files, attachments and outputs without scanning root or home. /operitapp and /virtual are application file addresses, not same-named shell mounts. Cross-mount paths require Host resolution; do not place VFS absolute paths directly into terminal commands."
            }
        },
        {
            "name": "list_terminals",
            "display": {
                "label": {
                    "zh": "List terminal profiles",
                    "en": "List terminal profiles"
                },
                "icon": "terminal"
            },
            "description": {
                "zh": "List saved terminal profiles, availability and the default profile ID. Different versions or distributions have independent profile IDs.",
                "en": "List saved terminal profiles, availability and the default profile ID. Different versions or distributions have independent profile IDs."
            },
            "parameters": []
        },
        {
            "name": "terminal",
            "display": {
                "label": {
                    "zh": "Run terminal command",
                    "en": "Run terminal command"
                },
                "icon": "terminal",
                "targetParameter": "command"
            },
            "description": {
                "zh": "Run the full script as a one-shot command in the current file directory. When the package call returns running, use its execution_id with package_wait to collect later output and the final result. The tool closes its session automatically after the command exits and output is collected. Output and the final result remain readable. While the command is running, its start-event sessionId supports screen reads, input and early termination. Use terminal_open to preserve shell state across commands.",
                "en": "Run the full script as a one-shot command in the current file directory. When the package call returns running, use its execution_id with package_wait to collect later output and the final result. The tool closes its session automatically after the command exits and output is collected. Output and the final result remain readable. While the command is running, its start-event sessionId supports screen reads, input and early termination. Use terminal_open to preserve shell state across commands."
            },
            "parameters": [
                {
                    "name": "command",
                    "description": {
                        "zh": "Command matching the selected terminal syntax.",
                        "en": "Command matching the selected terminal syntax."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "profileId",
                    "description": {
                        "zh": "Profile ID from list_terminals; omission uses the default.",
                        "en": "Profile ID from list_terminals; omission uses the default."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "terminal_open",
            "display": {
                "label": {
                    "zh": "Open interactive terminal",
                    "en": "Open interactive terminal"
                },
                "icon": "terminal"
            },
            "description": {
                "zh": "Open a persistent interactive shell in the current file directory. Use input for literal text, Enter or Ctrl+C and get_screen for the screen. Variables, directory changes and foreground programs persist. Typed commands have no managed exit receipt. Live interactive sessions require explicit close.",
                "en": "Open a persistent interactive shell in the current file directory. Use input for literal text, Enter or Ctrl+C and get_screen for the screen. Variables, directory changes and foreground programs persist. Typed commands have no managed exit receipt. Live interactive sessions require explicit close."
            },
            "parameters": [
                {
                    "name": "profileId",
                    "description": {
                        "zh": "Profile ID from list_terminals; omission uses the default.",
                        "en": "Profile ID from list_terminals; omission uses the default."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        },
        {
            "name": "close",
            "display": {
                "label": {
                    "zh": "Close terminal session",
                    "en": "Close terminal session"
                },
                "icon": "terminal",
                "targetParameter": "sessionId"
            },
            "description": {
                "zh": "End an interactive session created by terminal_open or stop a still-running terminal command early. Closing releases its resources and invalidates the sessionId.",
                "en": "End an interactive session created by terminal_open or stop a still-running terminal command early. Closing releases its resources and invalidates the sessionId."
            },
            "parameters": [
                {
                    "name": "sessionId",
                    "description": {
                        "zh": "ID of the terminal session to close.",
                        "en": "ID of the terminal session to close."
                    },
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "get_screen",
            "display": {
                "label": {
                    "zh": "Read terminal screen",
                    "en": "Read terminal screen"
                },
                "icon": "terminal",
                "targetParameter": "sessionId"
            },
            "description": {
                "zh": "Get the current visible screen content for the active terminal session (single screen only, no scrollback history).",
                "en": "Get the current visible screen content for the active terminal session (single screen only, no scrollback history)."
            },
            "parameters": [
                {
                    "name": "sessionId",
                    "description": {
                        "zh": "Target terminal session ID.",
                        "en": "Target terminal session ID."
                    },
                    "type": "string",
                    "required": true
                }
            ]
        },
        {
            "name": "input",
            "display": {
                "label": {
                    "zh": "Send terminal input",
                    "en": "Send terminal input"
                },
                "icon": "terminal",
                "targetParameter": "sessionId"
            },
            "description": {
                "zh": "Write input to the active terminal session. Provide at least one of input or control. Send input together with control=enter to submit a line atomically; use control=ctrl with input=c for Ctrl+C.",
                "en": "Write input to the active terminal session. Provide at least one of input or control. Send input together with control=enter to submit a line atomically; use control=ctrl with input=c for Ctrl+C."
            },
            "parameters": [
                {
                    "name": "sessionId",
                    "description": {
                        "zh": "Target terminal session ID.",
                        "en": "Target terminal session ID."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "input",
                    "description": {
                        "zh": "Text to write to terminal.",
                        "en": "Text to write to terminal."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "control",
                    "description": {
                        "zh": "Control key, e.g. enter / tab / esc / ctrl.",
                        "en": "Control key, e.g. enter / tab / esc / ctrl."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        }
    ]
}
*/

/**
 * Creates the super admin terminal tool exports.
 */
const superAdmin = (function () {
    const MAX_INLINE_TERMINAL_OUTPUT_CHARS = 1000000;
    const DEFAULT_TERMINAL_SESSION_PREFIX = "super_admin_default_session";

    /**
     * Returns a stable foreground session name scoped to the chat and interpreter type.
     */
    function getDefaultTerminalSessionName(profileId: string): string {
        return `${DEFAULT_TERMINAL_SESSION_PREFIX}_${profileId}_${getChatId()}`;
    }

    /**
     * Saves oversized terminal output to a temporary file and returns its summary.
     */
    async function persistTerminalOutputIfTooLong(outputStr: string): Promise<PersistedTerminalOutput | null> {
        if (outputStr.length <= MAX_INLINE_TERMINAL_OUTPUT_CHARS) {
            return null;
        }
        await Tools.Files.mkdir(OPERIT_CLEAN_ON_EXIT_DIR, true);
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        const rand = Math.floor(Math.random() * 1000000);
        const filePath = `${OPERIT_CLEAN_ON_EXIT_DIR}/terminal_output_${timestamp}_${rand}.log`;
        await Tools.Files.write(filePath, outputStr, false);
        return {
            output_saved_to: filePath,
            output_chars: outputStr.length,
        };
    }
    /** Returns completion metadata without repeating output already published as stream events. */
    async function commandResult(result: Awaited<ReturnType<typeof Tools.System.terminal.run>>) {
        const persisted = await persistTerminalOutputIfTooLong(result.output);
        return {
            sessionId: result.sessionId,
            ...persisted,
            exitCode: result.exitCode,
        };
    }

    /** Streams one command through completion while the package runtime owns foreground waiting. */
    async function terminal(params: TerminalParams) {
        let acquiredFamily: string | undefined;
        let activeSession: string | undefined;
        const progress = new TerminalProgress();
        /** Publishes only command text; the execution runtime owns identity and delivery order. */
        function emitChunk(chunk: string): void {
            if (chunk) sendIntermediateResult(chunk);
        }
        try {
            if (!params.command) {
                throw new Error("The command must not be empty");
            }
            const command = params.command;
            const terminalInfo = await Tools.System.terminal.info();
            const profileId = params.profileId ?? terminalInfo.defaultProfileId;
            const profile = terminalInfo.profiles.find(entry => entry.id === profileId);
            if (!profile) throw new Error(`Terminal profile is not registered: ${profileId}`);
            if (!profile.available) throw new Error(`Terminal profile is unavailable: ${profileId}`);
            const sessionName = getDefaultTerminalSessionName(profileId);
            const sessionFamily = `${sessionName}_profile_${profileId}`;
            await manageSessions({ action: "acquire_family", sessionName: sessionFamily });
            acquiredFamily = sessionFamily;
            console.log(`Running terminal command: ${command}`);
            for await (const event of Tools.System.terminal.runStream({
                sessionName,
                profileId,
                command,
            })) {
                if (event.type === "completed") {
                    emitChunk(progress.finish());
                    return await commandResult(event.result);
                }
                if (event.type === "chunk") {
                    emitChunk(progress.write(event.chunk, Date.now()));
                    continue;
                }
                if (event.type === "start") {
                    await manageSessions({ action: "track", sessionId: event.sessionId, sessionName: sessionFamily });
                    activeSession = event.sessionId;
                    await manageSessions({ action: "release_family", sessionName: sessionFamily });
                    acquiredFamily = undefined;
                }
                sendIntermediateResult({ sessionId: event.sessionId });
            }
            throw new Error("Terminal stream ended without a completion result");
        }
        catch (error) {
            console.error(`[terminal] Error: ${error.message}`);
            console.error(error.stack);
            throw error;
        }
        finally {
            emitChunk(progress.finish());
            try {
                if (activeSession !== undefined) {
                    const result = await close({ sessionId: activeSession });
                    if (!result.success) throw new Error(result.message);
                }
            } finally {
                if (activeSession !== undefined) await manageSessions({ action: "release_session", sessionId: activeSession });
                if (acquiredFamily !== undefined) await manageSessions({ action: "release_family", sessionName: acquiredFamily });
            }
        }
    }

    /** Lists user-managed profiles and their default without platform assumptions. */
    async function list_terminals() {
        return Tools.System.terminal.info();
    }

    /** Closes the specified terminal session through the host terminal API. */
    async function close(params: TerminalSessionParams) {
        await manageSessions({ action: "acquire_session", sessionId: params.sessionId });
        try {
            const result = await Tools.System.terminal.close(params.sessionId);
            if (result.success) await manageSessions({ action: "forget", sessionId: params.sessionId });
            return result;
        } finally {
            await manageSessions({ action: "release_session", sessionId: params.sessionId });
        }
    }
    /**
     * Gets the visible screen content for a terminal session.
     * @param sessionId - Target session ID.
     */
    async function get_screen(params: TerminalSessionParams) {
        await manageSessions({ action: "acquire_session", sessionId: params.sessionId });
        try {
            const sessionId = params.sessionId;
            const result = await Tools.System.terminal.screen(sessionId);
            return {
                sessionId: result.sessionId,
                terminalType: result.terminalType,
                rows: result.rows,
                cols: result.cols,
                content: result.content,
                commandRunning: result.commandRunning
            };
        }
        catch (error) {
            console.error(`[get_screen] Error: ${error.message}`);
            console.error(error.stack);
            throw error;
        }
        finally {
            await manageSessions({ action: "release_session", sessionId: params.sessionId });
        }
    }
    /**
     * Writes input or a control key to a terminal session.
     * @param sessionId - Target session ID.
     * @param input - Text input.
     * @param control - Control key.
     */
    async function input(params: TerminalInputParams) {
        await manageSessions({ action: "acquire_session", sessionId: params.sessionId });
        try {
            if (params.input === undefined && params.control === undefined) {
                throw new Error("At least one of input and control must be provided");
            }
            const sessionId = params.sessionId;
            const result = await Tools.System.terminal.input(sessionId, {
                input: params.input,
                control: params.control
            });
            return {
                sessionId: sessionId,
                input: params.input,
                control: params.control,
                result
            };
        }
        catch (error) {
            console.error(`[input] Error: ${error.message}`);
            console.error(error.stack);
            throw error;
        }
        finally {
            await manageSessions({ action: "release_session", sessionId: params.sessionId });
        }
    }
    /** Opens a persistent interactive shell; its process remains available until explicit close. */
    async function terminal_open(params: SuperAdminParams & { profileId?: string }) {
        const info = await Tools.System.terminal.info();
        const profileId = params.profileId ?? info.defaultProfileId;
        const profile = info.profiles.find(entry => entry.id === profileId);
        if (!profile?.available) throw new Error(`Terminal profile is unavailable: ${profileId}`);
        const sessionName = getDefaultTerminalSessionName(profileId);
        const session = await Tools.System.terminal.open({ sessionName, profileId });
        await manageSessions({ action: "track", sessionId: session.sessionId, sessionName: `${sessionName}_profile_${profileId}` });
        await manageSessions({ action: "release_session", sessionId: session.sessionId });
        return { ...session, context_preserved: true, mode: "interactive",
            message: "Interactive terminal opened. Use input to send text or keys and get_screen to read the screen; close it explicitly with close. Interactive input does not report a per-command exit code." };
    }

    return {
        terminal_open,
        terminal,
        list_terminals,
        close,
        get_screen,
        input
    };
})();
// Export one by one
exports.terminal_open = superAdmin.terminal_open;
exports.terminal = superAdmin.terminal;
exports.list_terminals = superAdmin.list_terminals;
exports.close = superAdmin.close;
exports.get_screen = superAdmin.get_screen;
exports.input = superAdmin.input;
