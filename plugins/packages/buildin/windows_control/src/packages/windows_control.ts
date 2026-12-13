/* METADATA
{
    "api_version": "2.0.0",
    "name": "windows_control",
    "display_name": {
        "en": "Windows Control"
    },
    "description": {
        "en": "Control a Windows PC through the Operit PC Agent over HTTP: PowerShell, pwsh, and CMD commands, presets, interactive process sessions with screen and stream views, and file list, read, edit, write, and base64 transfer. Export the agent ZIP and paste the wizard config in Windows Quick Setup. Every default is a stored setting there, none is hidden."
    },
    "enabledByDefault": true,
    "category": "System",
    "env": [
        {
            "name": "WINDOWS_AGENT_BASE_URL",
            "description": {
                "en": "Operit PC Agent URL, for example http://192.168.1.10:58321. Used when no base URL is saved in Windows Quick Setup."
            },
            "required": false
        },
        {
            "name": "WINDOWS_AGENT_TOKEN",
            "description": {
                "en": "Agent API token. Used when no token is saved in Windows Quick Setup."
            },
            "required": false
        },
        {
            "name": "WINDOWS_AGENT_DEFAULT_SHELL",
            "description": {
                "en": "Default shell: powershell, pwsh, or cmd. Applies while the stored shell stays at the default."
            },
            "required": false
        },
        {
            "name": "WINDOWS_AGENT_TIMEOUT_MS",
            "description": {
                "en": "Default command timeout in ms, 1000 to 600000. Applies while the stored timeout stays at the default."
            },
            "required": false
        }
    ],
    "tools": [
        {
            "name": "usage_advice",
            "advice": true,
            "parameters": [],
            "description": {
                "en": "Windows control advice:\n- Run windows_test_connection first when the PC agent state is unknown. It checks health, version, auth, and the command channel with a preset.\n- Prefer fast search tools first (for example rg on the PC), then PowerShell native commands. For file changes prefer read, edit, and write with small, traceable steps.\n- Use windows_process_start, windows_process_read, and windows_process_write for long or interactive commands. Screen view shows the rendered terminal, stream view reads raw output by offset.\n- Do not perform destructive operations (for example git reset --hard or forced rollback) unless explicitly authorized. For permission-risk actions, request authorization before execution.\n- If a call says not configured or version mismatch, open Windows Quick Setup in the toolbox: export the PC agent ZIP, run operit_pc_agent.bat on the PC, paste the wizard config."
            }
        },
        {
            "name": "windows_configure",
            "description": {
                "en": "Configure and persist the Windows agent connection and every tool default, optionally testing the connection immediately. Partial updates merge with stored settings. Paste pasted_config from the PC agent wizard to set base URL and token at once. The token is never returned."
            },
            "parameters": [
                {
                    "name": "pasted_config",
                    "description": {
                        "en": "Config text copied from the PC agent web wizard, JSON with WINDOWS_AGENT_BASE_URL and WINDOWS_AGENT_TOKEN, or KEY=value lines."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "base_url",
                    "description": {
                        "en": "Agent base URL, for example http://192.168.1.10:58321. A bare host gets http:// and port 58321. Empty clears the stored value so the env value applies."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "token",
                    "description": {
                        "en": "Agent API token. Empty clears the stored token so the env value applies."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "default_shell",
                    "description": {
                        "en": "Default shell: powershell, pwsh, or cmd. Default powershell."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Default command and API timeout in ms, 1000 to 600000. Default 30000."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "connection_test_timeout_ms",
                    "description": {
                        "en": "Connection test budget in ms, 1000 to 120000. Default 5000."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "connection_test_preset",
                    "description": {
                        "en": "Preset the connection test runs: health_probe, hostname, whoami, or list_processes. Default whoami."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "verify_version",
                    "description": {
                        "en": "Require agent version to equal package version. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "auth_mode",
                    "description": {
                        "en": "Token transport: both (Bearer header and body), bearer (header only), or body (old 0.2.x agents). Default both."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "allow_insecure_http",
                    "description": {
                        "en": "Allow plain http to non-loopback hosts. Default true, the LAN agent speaks http."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "max_inline_output_chars",
                    "description": {
                        "en": "windows_exec inline stdout plus stderr cap in chars. Default 12000."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "large_output_mode",
                    "description": {
                        "en": "Past the cap: save_file, inline, or truncate. Default save_file."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "default_encoding",
                    "description": {
                        "en": "Default file text encoding: utf8, utf16le, ascii, or latin1. Default utf8."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "default_view_mode",
                    "description": {
                        "en": "Default process read view: screen or stream. Default screen."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "default_cols",
                    "description": {
                        "en": "Default terminal columns, 1 to 400. Default 120."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "default_rows",
                    "description": {
                        "en": "Default terminal rows, 1 to 200. Default 30."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "default_max_chars",
                    "description": {
                        "en": "Default stream read cap per stream, 1 to 204800. Default 16384."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "default_max_runtime_ms",
                    "description": {
                        "en": "Default session max runtime in ms, 0 means no forced timeout. Default 0."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "include_exited_default",
                    "description": {
                        "en": "List exited sessions by default. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "remove_on_terminate_default",
                    "description": {
                        "en": "Remove session record on terminate by default. Default false."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "default_list_depth",
                    "description": {
                        "en": "Default directory list depth, 1 to 5. Default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "default_segment_length",
                    "description": {
                        "en": "Default read segment length in bytes. Default 65536."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "default_base64_length",
                    "description": {
                        "en": "Default base64 read length in bytes, 0 reads to end of file. Default 0."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "test_connection",
                    "description": {
                        "en": "Run windows_test_connection right after saving. Default false."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_get_config",
            "description": {
                "en": "Read the stored Windows Control settings and effective values. The token is reported only as configured or not, never its value."
            },
            "parameters": []
        },
        {
            "name": "windows_test_connection",
            "description": {
                "en": "Test agent HTTP connectivity, version, and auth, then run a preset to verify the command channel."
            },
            "parameters": [
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Total test budget in ms. Default is the configured connection test timeout (5000)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "preset",
                    "description": {
                        "en": "Preset to run: health_probe, hostname, whoami, or list_processes. Default is the configured preset (whoami)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "include_health",
                    "description": {
                        "en": "Include the agent health payload in the result. Default true."
                    },
                    "type": "boolean",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_exec",
            "description": {
                "en": "Execute a command on Windows via the PC agent, or run an allowed preset. Large output follows the large output setting."
            },
            "parameters": [
                {
                    "name": "command",
                    "description": {
                        "en": "Command content to execute. Pass command or preset, not both."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "preset",
                    "description": {
                        "en": "Allowed preset name instead of a raw command: health_probe, hostname, whoami, or list_processes."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "shell",
                    "description": {
                        "en": "Shell: powershell, pwsh, or cmd. Default is the configured shell."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_list_presets",
            "description": {
                "en": "List agent preset commands with shell, description, and whether each is allowed by agent config."
            },
            "parameters": [
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_get_agent_config",
            "description": {
                "en": "Read the PC agent config: bind address, port, max command ms, allowed presets, version. The token value is stripped."
            },
            "parameters": [
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_update_agent_config",
            "description": {
                "en": "Update PC agent config on the PC. Changing bind address or port needs an agent restart on the PC, the result says so. Empty api_token makes the agent generate a new token, then paste the new wizard config here."
            },
            "parameters": [
                {
                    "name": "bind_address",
                    "description": {
                        "en": "Bind address, for example the LAN IPv4 192.168.1.10, or 127.0.0.1 for local only."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "port",
                    "description": {
                        "en": "Agent port, 1 to 65535. Default 58321."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "max_command_ms",
                    "description": {
                        "en": "Agent max command ms, 1000 to 600000. Default 30000."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "api_token",
                    "description": {
                        "en": "New API token. Empty string generates a fresh token on the agent."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "allowed_presets",
                    "description": {
                        "en": "Preset names allowed on the agent. Unknown names are dropped by the agent."
                    },
                    "type": "array",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_startup_state",
            "description": {
                "en": "Read the agent startup recovery state, for example when the configured bind address was unavailable at launch."
            },
            "parameters": [
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_apply_recommended_bind",
            "description": {
                "en": "Apply the recommended LAN IPv4 after a bind-address startup failure and restart the agent on the PC. Then update the base URL host here."
            },
            "parameters": [
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_process_start",
            "description": {
                "en": "Start a persistent interactive Windows process session for long-running commands. Optionally run a command immediately."
            },
            "parameters": [
                {
                    "name": "command",
                    "description": {
                        "en": "Command to run immediately after start. Omit to open a shell session only."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "shell",
                    "description": {
                        "en": "Shell: powershell, pwsh, or cmd. Default is the configured shell."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "max_runtime_ms",
                    "description": {
                        "en": "Session max runtime in ms. Default is the configured value, 0 means no forced timeout."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "cols",
                    "description": {
                        "en": "Terminal columns, 1 to 400. Default is the configured value (120)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "rows",
                    "description": {
                        "en": "Terminal rows, 1 to 200. Default is the configured value (30)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_process_read",
            "description": {
                "en": "Read a process session. Screen view returns the rendered terminal, stream view returns stdout and stderr incrementally by offsets for polling."
            },
            "parameters": [
                {
                    "name": "session_id",
                    "description": {
                        "en": "Process session ID."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "view_mode",
                    "description": {
                        "en": "screen or stream. Default is the configured view (screen)."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "stdout_offset",
                    "description": {
                        "en": "Stream view stdout read offset in chars. Default 0."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "stderr_offset",
                    "description": {
                        "en": "Stream view stderr read offset in chars. Default 0."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "max_chars",
                    "description": {
                        "en": "Stream view max chars per stream, 1 to 204800. Default is the configured value (16384)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_process_write",
            "description": {
                "en": "Write input to a process session stdin. Send input first, then control=enter to submit. Control plus input together is a key combination, for example control=ctrl, input=c is Ctrl+C. Modifiers ctrl, alt, shift combine with plus, for example ctrl+alt."
            },
            "parameters": [
                {
                    "name": "session_id",
                    "description": {
                        "en": "Process session ID."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "input",
                    "description": {
                        "en": "Text to write, can include newlines."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "control",
                    "description": {
                        "en": "Control key or modifier: enter, tab, esc, up, down, left, right, home, end, pageup, pagedown, backspace, delete, insert, ctrl_c, ctrl_d, ctrl_z, or ctrl, alt, shift with input."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "repeat",
                    "description": {
                        "en": "Repeat this write payload N times, 1 to 1000."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_process_resize",
            "description": {
                "en": "Resize a process session terminal."
            },
            "parameters": [
                {
                    "name": "session_id",
                    "description": {
                        "en": "Process session ID."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "cols",
                    "description": {
                        "en": "Terminal columns, 1 to 400. Default is the configured value (120)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "rows",
                    "description": {
                        "en": "Terminal rows, 1 to 200. Default is the configured value (30)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_process_terminate",
            "description": {
                "en": "Terminate a process session, optionally removing its record."
            },
            "parameters": [
                {
                    "name": "session_id",
                    "description": {
                        "en": "Process session ID."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "remove",
                    "description": {
                        "en": "Remove the session record after termination. Default is the configured value (false)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_process_list",
            "description": {
                "en": "List process sessions on the PC."
            },
            "parameters": [
                {
                    "name": "include_exited",
                    "description": {
                        "en": "Include exited sessions. Default is the configured value (true)."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_file_list",
            "description": {
                "en": "List a Windows directory tree with name, path, type, size, and modified time per entry."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "Directory path, absolute or relative to the agent working directory."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "depth",
                    "description": {
                        "en": "Tree depth, 1 to 5. Default is the configured value (1)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "read",
            "description": {
                "en": "Read a file on Windows. Supports full read, byte-range read by offset and length, and line-range read by line_start and line_end."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "File path, absolute or relative to the agent working directory."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "encoding",
                    "description": {
                        "en": "Text encoding: utf8, utf16le, ascii, or latin1. Default is the configured encoding."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "offset",
                    "description": {
                        "en": "Segment read start byte offset."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "length",
                    "description": {
                        "en": "Segment read length in bytes, up to 2097152. Default is the configured segment length (65536)."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "line_start",
                    "description": {
                        "en": "Line-range start line, 1-based."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "line_end",
                    "description": {
                        "en": "Line-range end line, inclusive."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "edit",
            "description": {
                "en": "Read a Windows file, perform exact string replacement, and overwrite it. Default expects exactly 1 replacement."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "File path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "old_text",
                    "description": {
                        "en": "Original text to replace, exact match."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "new_text",
                    "description": {
                        "en": "Replacement text."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "expected_replacements",
                    "description": {
                        "en": "Expected number of replacements. Default 1."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "encoding",
                    "description": {
                        "en": "Text encoding. Default is the configured encoding."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "write",
            "description": {
                "en": "Overwrite a Windows file with the given content, creating parent directories."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "File path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "content",
                    "description": {
                        "en": "Content to write."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "encoding",
                    "description": {
                        "en": "Text encoding. Default is the configured encoding."
                    },
                    "type": "string",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_file_read_base64",
            "description": {
                "en": "Read a Windows file as base64, optionally a byte range. Agent cap is 16777216 bytes per call."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "File path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "offset",
                    "description": {
                        "en": "Start byte offset. Default 0."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "length",
                    "description": {
                        "en": "Byte length. Default is the configured value, 0 or omitted reads to end of file."
                    },
                    "type": "number",
                    "required": false
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_file_write_base64",
            "description": {
                "en": "Write base64 content to a Windows file, creating parent directories. Agent cap is 16777216 bytes."
            },
            "parameters": [
                {
                    "name": "path",
                    "description": {
                        "en": "File path."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "base64",
                    "description": {
                        "en": "Base64 content, standard or URL-safe, padding optional."
                    },
                    "type": "string",
                    "required": true
                },
                {
                    "name": "timeout_ms",
                    "description": {
                        "en": "Timeout for this call in ms, 1000 to 600000. Default is the configured timeout (30000)."
                    },
                    "type": "number",
                    "required": false
                }
            ]
        },
        {
            "name": "windows_export_pc_agent",
            "description": {
                "en": "Export the shipped Operit PC Agent as a ZIP file on this device, optionally opening the share sheet to send it to the Windows PC."
            },
            "parameters": [
                {
                    "name": "share",
                    "description": {
                        "en": "Open the share sheet after export. Default true."
                    },
                    "type": "boolean",
                    "required": false
                },
                {
                    "name": "title",
                    "description": {
                        "en": "Share title. Default Operit PC Agent."
                    },
                    "type": "string",
                    "required": false
                }
            ]
        }
    ]
}
*/

import {
  effectiveWindowsControlConfig, loadWindowsControlConfig, normalizeBaseUrlInput,
  normalizeWindowsControlConfig, parsePastedAgentConfig, saveWindowsControlConfig,
  type WindowsControlConfig,
} from "../config";
import {
  windowsApplyRecommendedBind, windowsEdit, windowsExec, windowsFileList,
  windowsFileReadBase64, windowsFileWriteBase64, windowsGetAgentConfig,
  windowsListPresets, windowsProcessList, windowsProcessRead, windowsProcessResize,
  windowsProcessStart, windowsProcessTerminate, windowsProcessWrite, windowsRead,
  windowsStartupState, windowsTestConnection, windowsUpdateAgentConfig, windowsWrite,
  type AgentResult,
} from "../agent";
import { agentDeps } from "../main";

type Params = Record<string, unknown>;

async function deps() {
  const config = await loadWindowsControlConfig({
    configDir: ToolPkg.getConfigDir(),
    files: Tools.Files,
  });
  return agentDeps(config);
}

async function configure(params: Params): Promise<AgentResult> {
  try {
    const fileDeps = { configDir: ToolPkg.getConfigDir(), files: Tools.Files };
    const stored = await loadWindowsControlConfig(fileDeps);
    const pasted = typeof params.pasted_config === "string" && params.pasted_config.trim()
      ? parsePastedAgentConfig(params.pasted_config)
      : {};
    const next: WindowsControlConfig = normalizeWindowsControlConfig({
      ...stored,
      ...(params.base_url !== undefined ? { baseUrl: normalizeBaseUrlInput(String(params.base_url)) } : {}),
      ...(params.token !== undefined ? { token: String(params.token).trim() } : {}),
      ...(params.default_shell !== undefined ? { defaultShell: params.default_shell } : {}),
      ...(params.timeout_ms !== undefined ? { timeoutMs: params.timeout_ms } : {}),
      ...(params.connection_test_timeout_ms !== undefined ? { connectionTestTimeoutMs: params.connection_test_timeout_ms } : {}),
      ...(params.connection_test_preset !== undefined ? { connectionTestPreset: params.connection_test_preset } : {}),
      ...(params.verify_version !== undefined ? { verifyVersion: params.verify_version } : {}),
      ...(params.auth_mode !== undefined ? { authMode: params.auth_mode } : {}),
      ...(params.allow_insecure_http !== undefined ? { allowInsecureHttp: params.allow_insecure_http } : {}),
      ...(params.max_inline_output_chars !== undefined ? { maxInlineOutputChars: params.max_inline_output_chars } : {}),
      ...(params.large_output_mode !== undefined ? { largeOutputMode: params.large_output_mode } : {}),
      ...(params.default_encoding !== undefined ? { defaultEncoding: params.default_encoding } : {}),
      ...(params.default_view_mode !== undefined ? { defaultViewMode: params.default_view_mode } : {}),
      ...(params.default_cols !== undefined ? { defaultCols: params.default_cols } : {}),
      ...(params.default_rows !== undefined ? { defaultRows: params.default_rows } : {}),
      ...(params.default_max_chars !== undefined ? { defaultMaxChars: params.default_max_chars } : {}),
      ...(params.default_max_runtime_ms !== undefined ? { defaultMaxRuntimeMs: params.default_max_runtime_ms } : {}),
      ...(params.include_exited_default !== undefined ? { includeExitedDefault: params.include_exited_default } : {}),
      ...(params.remove_on_terminate_default !== undefined ? { removeOnTerminateDefault: params.remove_on_terminate_default } : {}),
      ...(params.default_list_depth !== undefined ? { defaultListDepth: params.default_list_depth } : {}),
      ...(params.default_segment_length !== undefined ? { defaultSegmentLength: params.default_segment_length } : {}),
      ...(params.default_base64_length !== undefined ? { defaultBase64Length: params.default_base64_length } : {}),
      ...pasted,
    });
    await saveWindowsControlConfig(fileDeps, next);
    const result: AgentResult = {
      success: true,
      config: effectiveWindowsControlConfig(next, (name) => getEnv(name)),
    };
    if (params.test_connection === true) {
      result.connectionTest = await windowsTestConnection(agentDeps(next), {});
      result.success = (result.connectionTest as AgentResult).success === true;
    }
    return result;
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

async function getConfig(): Promise<AgentResult> {
  const config = await loadWindowsControlConfig({
    configDir: ToolPkg.getConfigDir(),
    files: Tools.Files,
  });
  return { success: true, config: effectiveWindowsControlConfig(config, (name) => getEnv(name)) };
}

async function exportPcAgent(params: Params): Promise<AgentResult> {
  try {
    const path = await ToolPkg.readResource("pc_agent_zip", "operit-pc-agent.zip");
    if (!path) throw new Error("Installer resource not found in the Windows Control package.");
    const share = params.share !== false;
    if (share) {
      await Tools.Files.share(path, typeof params.title === "string" && params.title.trim() ? params.title : "Operit PC Agent");
    }
    return {
      success: true,
      path,
      shared: share,
      hint: "Send the ZIP to the Windows PC, unzip it, run operit_pc_agent.bat, finish the web wizard, then paste the copied config in Windows Quick Setup or windows_configure pasted_config.",
    };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

exports.windows_configure = configure;
exports.windows_get_config = getConfig;
exports.windows_test_connection = async (params: Params) => windowsTestConnection(await deps(), params);
exports.windows_check_connection = exports.windows_test_connection;
exports.windows_exec = async (params: Params) => windowsExec(await deps(), params);
exports.windows_list_presets = async (params: Params) => windowsListPresets(await deps(), params);
exports.windows_get_agent_config = async (params: Params) => windowsGetAgentConfig(await deps(), params);
exports.windows_update_agent_config = async (params: Params) => windowsUpdateAgentConfig(await deps(), params);
exports.windows_startup_state = async (params: Params) => windowsStartupState(await deps(), params);
exports.windows_apply_recommended_bind = async (params: Params) => windowsApplyRecommendedBind(await deps(), params);
exports.windows_process_start = async (params: Params) => windowsProcessStart(await deps(), params);
exports.windows_process_read = async (params: Params) => windowsProcessRead(await deps(), params as Parameters<typeof windowsProcessRead>[1]);
exports.windows_process_write = async (params: Params) => windowsProcessWrite(await deps(), params as Parameters<typeof windowsProcessWrite>[1]);
exports.windows_process_resize = async (params: Params) => windowsProcessResize(await deps(), params as Parameters<typeof windowsProcessResize>[1]);
exports.windows_process_terminate = async (params: Params) => windowsProcessTerminate(await deps(), params as Parameters<typeof windowsProcessTerminate>[1]);
exports.windows_process_list = async (params: Params) => windowsProcessList(await deps(), params);
exports.windows_file_list = async (params: Params) => windowsFileList(await deps(), params as Parameters<typeof windowsFileList>[1]);
exports.read = async (params: Params) => windowsRead(await deps(), params as Parameters<typeof windowsRead>[1]);
exports.edit = async (params: Params) => windowsEdit(await deps(), params as Parameters<typeof windowsEdit>[1]);
exports.write = async (params: Params) => windowsWrite(await deps(), params as Parameters<typeof windowsWrite>[1]);
exports.windows_file_read_base64 = async (params: Params) => windowsFileReadBase64(await deps(), params as Parameters<typeof windowsFileReadBase64>[1]);
exports.windows_file_write_base64 = async (params: Params) => windowsFileWriteBase64(await deps(), params as Parameters<typeof windowsFileWriteBase64>[1]);
exports.windows_export_pc_agent = exportPcAgent;
