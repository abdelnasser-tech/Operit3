# Operit PC Agent (Windows)

Windows side helper project for Operit.

- Local config UI: `http://127.0.0.1:58321`
- Single-entry launcher: `operit_pc_agent.bat`
- HTTP relay for mobile side `windows_control`
- Preset and raw command execution endpoints

## Quick Start

1. Install Node.js 18+ on Windows.
2. Double click `operit_pc_agent.bat`.
3. It will auto-clean previous process, start service, and open browser.
4. In UI, complete relay verification and copy config text for mobile side paste.

## Entry and Scripts

- `operit_pc_agent.bat`: only user-facing launcher bat
- `scripts/launch_agent.ps1`: internal launcher logic (cleanup + start + open UI)
- (No OpenSSH dependency in current HTTP relay mode)

## Logs

- `logs/launcher.log`: launcher flow
- `logs/agent.runtime.log`: runtime server logs (HTTP/API/process)
- `logs/agent.out.log`: Node stdout stream
- `logs/agent.err.log`: Node stderr stream

## Web UI Structure

- `public/index.html`: page entry
- `public/styles/tokens.css`: design tokens
- `public/styles/base.css`: layout and responsive rules
- `public/styles/components.css`: reusable UI component styles
- `public/scripts/main.js`: declarative layout tree and event wiring
- `public/scripts/ui/runtime.js`: lightweight declarative renderer
- `public/scripts/ui/widgets.js`: reusable widgets (layout + controls)
- `public/scripts/i18n/strings.js`: English UI strings
- `public/scripts/services/api.js`: API request layer

## Backend Structure

- `src/server.js`: composition root (wiring + lifecycle)
- `src/config/paths.js`: project path constants
- `src/config/constants.js`: default config, presets, static MIME map
- `src/lib/logger.js`: runtime logger (`logs/agent.runtime.log`)
- `src/lib/http-utils.js`: JSON body parse, response helpers, static file serving
- `src/stores/config-store.js`: config load/save and preset normalization
- `src/stores/runtime-store.js`: runtime.json write/remove
- `src/services/process-service.js`: process execution, network/user snapshot
- `src/handlers/api-handler.js`: all `/api/*` route handling

## API

Auth: every endpoint except minimal health requires the API token,
sent as `Authorization: Bearer <token>`, `X-Operit-Token: <token>`, or
a `token` field in the JSON body (old clients). The local web console
on loopback (127.0.0.1) is trusted without a token so the wizard can
show and copy it; opened through the LAN address it prompts for the
token once and keeps it in local storage. The token value is only
ever returned to loopback callers.

- `GET /api/health`: unauthenticated callers get ok, port, mode, and
  version only. Authorized or loopback callers also get pid, host,
  uptime, bind addresses, network candidates, user, and startup issue.
- `GET /api/config`, `GET /api/presets`, `GET /api/startup/state`:
  token or loopback required.
- `POST /api/config`: token or loopback required. Body fields
  bindAddress, port, maxCommandMs, apiToken (empty generates a new
  token), allowedPresets. Snake case aliases bind_address,
  max_command_ms, api_token, allowed_presets also work. Bind or port
  changes report restartRequired.
- `POST /api/startup/apply_recommended_bind`: token or loopback
  required. Applies the recommended IPv4 after a bind failure and
  restarts the agent.
- `POST /api/command/execute`: body command plus shell
  (powershell, pwsh, cmd) and timeoutMs, or preset (health_probe,
  hostname, whoami, list_processes) when allowed by config.
- Process sessions: `POST /api/process/start` (shell, command,
  max_runtime_ms, cols, rows), `/read` (session_id, view_mode
  screen or stream, stdout_offset, stderr_offset, max_chars),
  `/write` (session_id, input, control, repeat), `/resize`
  (session_id, cols, rows), `/terminate` (session_id, remove),
  `/list` (include_exited).
- Files: `POST /api/file/list` (path, depth 1 to 5), `/read`,
  `/read_segment` (offset, length), `/read_lines` (line_start,
  line_end), `/write`, `/edit` (old_text, new_text,
  expected_replacements), `/read_base64` (offset, length),
  `/write_base64` (base64). Text encoding utf8, utf16le, ascii, or
  latin1. Relative paths resolve against the agent folder.

## Security Notes

- Default bind address is `127.0.0.1`. Set the LAN IPv4 in the wizard
  for phone access, and prefer a trusted LAN, VPN, or tunnel. The
  transport is plain HTTP, so anyone who can sniff the LAN can read
  the token and command output.
- `apiToken` is always enabled and compared in constant time. If
  missing, the agent auto-generates one. In wizard one-click fill,
  a token is generated only when missing (existing token is reused).
- Config, presets, startup state, and detailed health are not public:
  they need the token or a loopback caller.

## Troubleshooting

- If browser does not open:
  1. Confirm Node.js is installed (`node -v`).
  2. Check `logs/launcher.log`.
  3. Check `logs/agent.err.log` and `logs/agent.runtime.log`.
  4. Double click `operit_pc_agent.bat` again (it auto-cleans old process).
- If configured `bindAddress` is no longer available (for example LAN IP changed):
  1. Launcher will start temporary local mode on `127.0.0.1`.
  2. Opened web console shows startup recovery panel.
  3. Click the web button to apply recommended IPv4 and auto-restart.
