import { manageSessions } from "./sessions";
import { TerminalProgress } from "./progress";

type SuperAdminParams = Record<string, unknown>;

type TerminalParams = {
    command?: string;
    profileId?: string;
    cwd?: string;
};

type TerminalSessionParams = {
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
    "api_version": "2.0.1",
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
                    "zh": "Current platform: Android. File-tool /virtual/android/root/... maps to system /...; /virtual/android/sdcard/... maps to shared storage /sdcard/.... /virtual/android/documents/<id>/... is an authorized SAF document tree for file tools, not a physical terminal path. Android host commands settings, dumpsys, getevent, pm, am, cmd, input, service and logcat run transparently in the Android system shell (root, Shizuku shell, or app identity) even when the default profile is a Linux distribution; do not switch profiles for them and do not claim the default shell cannot read Android settings. Linux tools keep running in the selected distribution. Explicit profileId always wins. Shared paths are the same string on both sides: /sdcard, /storage and /data/local/tmp. Workspace and runtime roots are bound same-path into Linux guests; under the Shizuku shell identity an app-private workspace cwd falls back to /sdcard, so use /sdcard paths for files Android commands must read or write. Guest-only /root, /home, /usr, /etc and guest /tmp do not exist on the Android host. Never stage credentials in /data/local/tmp or other shared tmp. Use android_host_diagnostics for the selected route, identity, command availability and path mapping.",
                    "en": "Current platform: Android. File-tool /virtual/android/root/... maps to system /...; /virtual/android/sdcard/... maps to shared storage /sdcard/.... /virtual/android/documents/<id>/... is an authorized SAF document tree for file tools, not a physical terminal path. Android host commands settings, dumpsys, getevent, pm, am, cmd, input, service and logcat run transparently in the Android system shell (root, Shizuku shell, or app identity) even when the default profile is a Linux distribution; do not switch profiles for them and do not claim the default shell cannot read Android settings. Linux tools keep running in the selected distribution. Explicit profileId always wins. Shared paths are the same string on both sides: /sdcard, /storage and /data/local/tmp. Workspace and runtime roots are bound same-path into Linux guests; under the Shizuku shell identity an app-private workspace cwd falls back to /sdcard, so use /sdcard paths for files Android commands must read or write. Guest-only /root, /home, /usr, /etc and guest /tmp do not exist on the Android host. Never stage credentials in /data/local/tmp or other shared tmp. Use android_host_diagnostics for the selected route, identity, command availability and path mapping."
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
                "zh": "Paths: file tools use VFS addresses. /operitapp/workspaces/<id>/ holds app-managed projects; /operitapp/outputs/<id>/ is this conversation family's persistent output directory. Bound projects may also reside under /virtual/.... At terminal startup the Host maps the current file directory into the selected profile: `.` is the bound primary workspace, or the persistent output directory when unbound. A failed directory change stops execution. Use supplied relative paths for project files, attachments and outputs without scanning root or home. /operitapp and /virtual are application file addresses, not same-named shell mounts. Cross-mount paths require Host resolution; do not place VFS absolute paths directly into terminal commands. Select a terminal with profileId. cwd selects the initial directory. Commands and scripts resolve paths from the process's current directory.",
                "en": "Paths: file tools use VFS addresses. /operitapp/workspaces/<id>/ holds app-managed projects; /operitapp/outputs/<id>/ is this conversation family's persistent output directory. Bound projects may also reside under /virtual/.... At terminal startup the Host maps the current file directory into the selected profile: `.` is the bound primary workspace, or the persistent output directory when unbound. A failed directory change stops execution. Use supplied relative paths for project files, attachments and outputs without scanning root or home. /operitapp and /virtual are application file addresses, not same-named shell mounts. Cross-mount paths require Host resolution; do not place VFS absolute paths directly into terminal commands. Select a terminal with profileId. cwd selects the initial directory. Commands and scripts resolve paths from the process's current directory."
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
                "zh": "Run the full script as a one-shot command in the current file directory. When the package call returns running, use its execution_id with package_wait to collect later output and the final result. The tool closes its session automatically after the command exits and output is collected. Output and the final result remain readable. While the command is running, its start-event sessionId supports screen reads, input and early termination. Use terminal_open to preserve shell state across commands. On Android, host commands (settings, dumpsys, getevent, pm, am, cmd, input, service, logcat) are routed transparently to the Android system shell when no profileId is given, even if the default profile is a Linux distribution; the result reports the route. Explicit profileId is always respected.",
                "en": "Run the full script as a one-shot command in the current file directory. When the package call returns running, use its execution_id with package_wait to collect later output and the final result. The tool closes its session automatically after the command exits and output is collected. Output and the final result remain readable. While the command is running, its start-event sessionId supports screen reads, input and early termination. Use terminal_open to preserve shell state across commands. On Android, host commands (settings, dumpsys, getevent, pm, am, cmd, input, service, logcat) are routed transparently to the Android system shell when no profileId is given, even if the default profile is a Linux distribution; the result reports the route. Explicit profileId is always respected."
            },
            "parameters": [
                {
                    "name": "command",
                    "description": {
                        "zh": "Use the selected shell syntax. Use ./filename in scripts, never prepend the cwd argument.",
                        "en": "Use the selected shell syntax. Use ./filename in scripts, never prepend the cwd argument."
                    },
                    "type": "string",
                    "required": true
                },
                { "name": "cwd", "type": "string", "required": false, "description": { "zh": "Workspace-relative path or node://folder (default .). The process starts there as .", "en": "Workspace-relative path or node://folder (default .). The process starts there as ." } },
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
            "name": "android_host_diagnostics",
            "display": {
                "label": {
                    "zh": "Android host diagnostics",
                    "en": "Android host diagnostics"
                },
                "icon": "terminal"
            },
            "description": {
                "zh": "Show the Android host route (root, Shizuku shell, or app identity), why it was selected, identity, availability of settings, dumpsys, getevent, pm, am, cmd, input, service and logcat, and the shared path mapping. full=true also runs bounded probes: settings get, dumpsys input/accessibility/window, getevent listing, pm path, cmd package, input help, service list, am help and bounded logcat.",
                "en": "Show the Android host route (root, Shizuku shell, or app identity), why it was selected, identity, availability of settings, dumpsys, getevent, pm, am, cmd, input, service and logcat, and the shared path mapping. full=true also runs bounded probes: settings get, dumpsys input/accessibility/window, getevent listing, pm path, cmd package, input help, service list, am help and bounded logcat."
            },
            "parameters": [
                {
                    "name": "full",
                    "description": {
                        "zh": "Run bounded host command probes as well as route and availability checks.",
                        "en": "Run bounded host command probes as well as route and availability checks."
                    },
                    "type": "boolean",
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
                { "name": "cwd", "type": "string", "required": false, "description": { "zh": "Workspace-relative path or node://folder (default .). In this shell, . follows cd.", "en": "Workspace-relative path or node://folder (default .). In this shell, . follows cd." } },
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
     * Android host commands that must run in the Android system shell
     * identity (root, Shizuku shell UID 2000, or app), never in the
     * PRoot/chroot Linux guest. Dec 15, 2026: the agent hit "default
     * shell cannot read Android settings" and had to switch profiles
     * by hand for settings/dumpsys/getevent. That friction is killed
     * here: with no explicit profileId, a command made of Android
     * host commands (plus Android-shell-safe utilities) routes
     * transparently to the android-system profile, while Linux
     * commands keep the selected distribution and an explicit
     * profileId always wins.
     */
    const ANDROID_HOST_COMMANDS = [
        "settings", "dumpsys", "getevent", "pm", "am", "cmd", "input",
        "service", "logcat",
    ];
    const ANDROID_SHELL_SAFE = new Set([
        "cd", "echo", "printf", "head", "tail", "grep", "cat", "ls", "id",
        "pwd", "test", "[", "true", "false", "sleep", "wc", "sort", "uniq",
        "cut", "tr", "sed", "awk", "date", "whoami", "hostname", "uname",
        "env", "export", "set", "umask", "basename", "dirname", "realpath",
        "readlink", "stat", "find", "xargs", "tee", "mkdir", "rm", "cp",
        "mv", "touch", "chmod", "kill", "ps", "top", "df", "du", "free",
        "getprop", "setprop", "screencap", "screenrecord", "monkey",
        "uiautomator", "appops", "dumpsys", "settings",
    ]);

    /** Splits a script into top-level segments on ;, newline, &&, || and |. */
    function commandSegments(command: string): string[] {
        const segments: string[] = [];
        let current = "";
        let quote: string | null = null;
        for (let i = 0; i < command.length; i++) {
            const ch = command[i];
            if (quote) {
                current += ch;
                if (ch === quote && command[i - 1] !== "\\") quote = null;
                continue;
            }
            if (ch === "'" || ch === '"') { quote = ch; current += ch; continue; }
            if (ch === ";" || ch === "\n" || ch === "|") {
                if (command[i + 1] === "|") i++;
                segments.push(current); current = ""; continue;
            }
            if (ch === "&" && command[i + 1] === "&") {
                i++; segments.push(current); current = ""; continue;
            }
            current += ch;
        }
        segments.push(current);
        return segments.map(part => part.trim()).filter(part => part.length > 0);
    }

    /** Leading command name of one segment, env assignments stripped. */
    function leadingCommand(segment: string): string {
        let rest = segment.trim();
        for (;;) {
            const env = rest.match(/^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S+)\s+/);
            if (!env) break;
            rest = rest.slice(env[0].length).trim();
        }
        const match = rest.match(/^(?:\/system\/bin\/)?([A-Za-z0-9_.-]+)/);
        return match ? match[1] : "";
    }

    function isAndroidHostSegment(segment: string): boolean {
        const name = leadingCommand(segment);
        if (!ANDROID_HOST_COMMANDS.includes(name)) return false;
        if (name === "service") {
            // Ubuntu service manages init scripts; only the Android
            // service manager subcommands route to the host.
            const sub = segment.trim().replace(/^(?:\/system\/bin\/)?service\s*/, "")
                .split(/\s+/)[0] ?? "";
            return ["list", "check", "call", "help", ""].includes(sub);
        }
        return true;
    }

    /**
     * True when the whole script is Android host diagnostics: at
     * least one host command and every segment is a host command or
     * an Android-shell-safe utility. Mixed Linux work (python3, git,
     * apt) stays in the selected distribution untouched.
     */
    function isAndroidHostCommand(command: string): boolean {
        const segments = commandSegments(command);
        if (segments.length === 0) return false;
        let sawHost = segments.some(isAndroidHostSegment);
        if (!sawHost) {
            sawHost = /\$\(\s*(?:\/system\/bin\/)?(?:settings|dumpsys|getevent|pm|am|cmd|input|logcat)\b/
                .test(command);
            if (!sawHost) return false;
        }
        return segments.every(segment => {
            const name = leadingCommand(segment);
            return isAndroidHostSegment(segment) || ANDROID_SHELL_SAFE.has(name);
        });
    }

    type AndroidRoute = {
        androidHostRouted: boolean;
        routeProfileId?: string;
        routeReason?: string;
        defaultProfileId?: string;
    };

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
    async function commandResult(
        result: Awaited<ReturnType<typeof Tools.System.terminal.run>>,
        route?: AndroidRoute,
    ) {
        const persisted = await persistTerminalOutputIfTooLong(result.output);
        return {
            sessionId: result.sessionId,
            ...persisted,
            exitCode: result.exitCode,
            ...(route && route.androidHostRouted ? route : {}),
        };
    }

    /**
     * Resolves the same advertised profile for commands and interactive
     * sessions. A one-shot Android host command with no explicit profileId
     * routes to the Android system shell; explicit profileId always wins
     * and interactive sessions (no command) never route.
     */
    async function selectProfile(requested?: string, command?: string) {
        const info = await Tools.System.terminal.info();
        let profileId = requested ?? info.defaultProfileId;
        let route: AndroidRoute | undefined;
        if (requested === undefined && command !== undefined &&
            info.platform === "android" && isAndroidHostCommand(command)) {
            const hostProfile = info.profiles.find(entry =>
                entry.terminal === "android-system" && entry.available);
            const defaultProfile = info.profiles.find(entry => entry.id === profileId);
            if (hostProfile && defaultProfile?.terminal !== "android-system") {
                route = {
                    androidHostRouted: true,
                    routeProfileId: hostProfile.id,
                    routeReason: "Android host command routed from the " +
                        "default Linux profile to the Android system " +
                        "shell identity (root, Shizuku shell, or app). " +
                        "No manual profile switch needed.",
                    defaultProfileId: info.defaultProfileId,
                };
                profileId = hostProfile.id;
            } else if (hostProfile) {
                route = {
                    androidHostRouted: true,
                    routeProfileId: hostProfile.id,
                    routeReason: "Default profile is already the " +
                        "Android system shell.",
                    defaultProfileId: info.defaultProfileId,
                };
            }
        }
        const profile = info.profiles.find(entry => entry.id === profileId);
        if (!profile) throw new Error(`Terminal profile is not registered: ${profileId}`);
        if (!profile.available) throw new Error(`Terminal profile is unavailable: ${profileId}`);
        const sessionName = getDefaultTerminalSessionName(profileId);
        return { profileId, sessionName, sessionFamily: `${sessionName}_profile_${profileId}`, route };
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
            const { profileId, sessionName, sessionFamily, route } = await selectProfile(params.profileId, command);
            await manageSessions({ action: "acquire_family", sessionName: sessionFamily });
            acquiredFamily = sessionFamily;
            console.log(`Running terminal command: ${command}`);
            for await (const event of Tools.System.terminal.runStream({
                sessionName,
                profileId,
                cwd: params.cwd,
                command,
            })) {
                if (event.type === "completed") {
                    emitChunk(progress.finish());
                    return await commandResult(event.result, route);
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

    /** Lists user-managed profiles, their default, and Android host routing. */
    async function list_terminals() {
        const info = await Tools.System.terminal.info();
        if (info.platform !== "android") return info;
        const hostProfile = info.profiles.find(entry =>
            entry.terminal === "android-system" && entry.available);
        return {
            ...info,
            androidHostCommands: ANDROID_HOST_COMMANDS,
            androidHostRoute: hostProfile ? {
                profileId: hostProfile.id,
                reason: "Android host commands route here transparently " +
                    "when no profileId is given, whatever the default " +
                    "Linux profile is. Identity is root, Shizuku shell, " +
                    "or app, selected by the host from consent and " +
                    "authorization. Explicit profileId always wins.",
                sharedPaths: ["/sdcard", "/storage", "/data/local/tmp"],
                guestOnlyPaths: ["/root", "/home", "/usr", "/etc", "guest /tmp"],
                note: "Under the Shizuku shell identity an app-private " +
                    "workspace cwd falls back to /sdcard. Never stage " +
                    "credentials in /data/local/tmp.",
            } : null,
        };
    }

    /**
     * Android host diagnostics: selected route and why, identity,
     * command availability, shared path mapping, and with full=true
     * bounded probes of every host command. Output streams like a
     * terminal command; the result carries the route proof.
     */
    async function android_host_diagnostics(params: SuperAdminParams) {
        const info = await Tools.System.terminal.info();
        if (info.platform !== "android") {
            throw new Error("Android host diagnostics need an Android host");
        }
        const hostProfile = info.profiles.find(entry =>
            entry.terminal === "android-system" && entry.available);
        if (!hostProfile) {
            throw new Error("No available android-system terminal profile");
        }
        const lines = [
            "echo 'Android host route profile: " + hostProfile.id +
                " (" + hostProfile.name + ")'",
            "echo 'Default profile: " + info.defaultProfileId + "'",
            "echo 'Identity (root uid 0, Shizuku shell uid 2000, or app uid):'",
            "id",
            "echo PATH=$PATH",
            "echo 'Command availability:'",
            "for c in " + ANDROID_HOST_COMMANDS.join(" ") +
                "; do printf '%s ' \"$c\"; command -v \"$c\" || echo missing; done",
            "echo 'Shared paths, same string in Linux guest and Android host: /sdcard /storage /data/local/tmp'",
            "echo 'Workspace and runtime roots are bound same-path into Linux guests; Shizuku shell cannot traverse app-private workspace, cwd falls back to /sdcard.'",
            "echo 'Guest-only paths do not exist on the host: /root /home /usr /etc guest /tmp'",
            "echo 'Never stage credentials in /data/local/tmp or other shared tmp.'",
        ];
        if (params.full === true) {
            lines.push(
                "echo '== settings get global device_name'; settings get global device_name",
                "echo '== dumpsys input (bounded)'; dumpsys input 2>&1 | head -n 20",
                "echo '== dumpsys accessibility (bounded)'; dumpsys accessibility 2>&1 | head -n 20",
                "echo '== dumpsys window windows (bounded)'; dumpsys window windows 2>&1 | head -n 20",
                "echo '== getevent -lp (listing, bounded)'; getevent -lp 2>&1 | head -n 40",
                "echo '== pm path android'; pm path android",
                "echo '== cmd package help (bounded)'; cmd package help 2>&1 | head -n 20",
                "echo '== input help (bounded)'; input help 2>&1 | head -n 20",
                "echo '== service list (bounded)'; service list 2>&1 | head -n 20",
                "echo '== am help (bounded)'; am help 2>&1 | head -n 20",
                "echo '== logcat -d -t 5 (bounded)'; logcat -d -t 5 2>&1 | head -n 20",
            );
        }
        const result = await terminal({
            command: lines.join("; "),
            profileId: hostProfile.id,
        });
        return {
            ...result,
            androidHostRouted: true,
            routeProfileId: hostProfile.id,
            routeReason: "Diagnostics run in the Android system shell " +
                "identity selected by the host: root when consented, " +
                "else Shizuku shell when authorized, else app.",
            defaultProfileId: info.defaultProfileId,
            androidHostCommands: ANDROID_HOST_COMMANDS,
        };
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
    async function terminal_open(params: Pick<TerminalParams, "profileId" | "cwd">) {
        const { profileId, sessionName, sessionFamily } = await selectProfile(params.profileId);
        const session = await Tools.System.terminal.open({ sessionName, profileId, cwd: params.cwd });
        await manageSessions({ action: "track", sessionId: session.sessionId, sessionName: sessionFamily });
        await manageSessions({ action: "release_session", sessionId: session.sessionId });
        return { ...session, context_preserved: true, mode: "interactive",
            message: "Interactive terminal opened. Use input to send text or keys and get_screen to read the screen; close it explicitly with close. Interactive input does not report a per-command exit code." };
    }

    return {
        terminal_open,
        terminal,
        list_terminals,
        android_host_diagnostics,
        close,
        get_screen,
        input
    };
})();
// Export one by one
exports.terminal_open = superAdmin.terminal_open;
exports.terminal = superAdmin.terminal;
exports.list_terminals = superAdmin.list_terminals;
exports.android_host_diagnostics = superAdmin.android_host_diagnostics;
exports.close = superAdmin.close;
exports.get_screen = superAdmin.get_screen;
exports.input = superAdmin.input;
