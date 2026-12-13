import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";
import {
  AUTH_MODES, LARGE_OUTPUT_MODES, PRESET_NAMES, PROCESS_VIEW_MODES, SHELL_MODES,
  TEXT_ENCODINGS, defaultWindowsControlConfig, type WindowsControlConfig,
} from "./config";
import type { SettingsReply } from "./main";

type SettingsAction = "read" | "save" | "test" | "paste" | "export";
type Form = Record<string, string | boolean>;

function configToForm(cfg: SettingsReply["config"]): Form {
  const form: Form = {};
  for (const [key, value] of Object.entries(cfg)) {
    form[key] = typeof value === "boolean" ? value : String(value);
  }
  form.token = "";
  form.pastedConfig = "";
  form.clearToken = false;
  return form;
}

function formToConfig(form: Form): Partial<WindowsControlConfig> {
  const num = (key: string): number => parseFloat(String(form[key] ?? ""));
  const bool = (key: string): boolean => form[key] === true;
  const str = (key: string): string => String(form[key] ?? "");
  return {
    baseUrl: str("baseUrl"),
    token: str("token"),
    defaultShell: str("defaultShell") as WindowsControlConfig["defaultShell"],
    timeoutMs: num("timeoutMs"),
    connectionTestTimeoutMs: num("connectionTestTimeoutMs"),
    connectionTestPreset: str("connectionTestPreset"),
    verifyVersion: bool("verifyVersion"),
    authMode: str("authMode") as WindowsControlConfig["authMode"],
    allowInsecureHttp: bool("allowInsecureHttp"),
    maxInlineOutputChars: num("maxInlineOutputChars"),
    largeOutputMode: str("largeOutputMode") as WindowsControlConfig["largeOutputMode"],
    defaultEncoding: str("defaultEncoding") as WindowsControlConfig["defaultEncoding"],
    defaultViewMode: str("defaultViewMode") as WindowsControlConfig["defaultViewMode"],
    defaultCols: num("defaultCols"),
    defaultRows: num("defaultRows"),
    defaultMaxChars: num("defaultMaxChars"),
    defaultMaxRuntimeMs: num("defaultMaxRuntimeMs"),
    includeExitedDefault: bool("includeExitedDefault"),
    removeOnTerminateDefault: bool("removeOnTerminateDefault"),
    defaultListDepth: num("defaultListDepth"),
    defaultSegmentLength: num("defaultSegmentLength"),
    defaultBase64Length: num("defaultBase64Length"),
  };
}

function healthLines(health: Record<string, unknown> | null): string[] {
  if (!health) return [];
  if (health.success !== true) {
    return ["Connection: Failed", `Error: ${String(health.error ?? "unknown")}`];
  }
  const lines = [
    "Connection: Connected",
    `Base URL: ${String(health.agentBaseUrl ?? "")}`,
    `Package version: ${String(health.packageVersion ?? "")}`,
    `Agent version: ${String(health.agentVersion ?? "")}`,
    `Command: ${String(health.command ?? "")}`,
    `Duration: ${String(health.durationMs ?? 0)} ms`,
  ];
  if (health.output) lines.push(`Output: ${String(health.output).trim()}`);
  return lines;
}

/**
 * Windows Quick Setup: the Operit 1 three step flow (export the PC
 * agent ZIP, run it on Windows, paste the wizard config) plus every
 * stored default the tools read. Nothing is hidden, no dead toggle.
 */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
  const { UI, Modifier: M } = ctx;
  const colors = ctx.MaterialTheme.colorScheme;
  const [form, setForm] = ctx.useState<Form>("form", configToForm({
    ...defaultWindowsControlConfig(), tokenConfigured: false,
  } as SettingsReply["config"]));
  const [loaded, setLoaded] = ctx.useState("loaded", false);
  const [activeAction, setActiveAction] = ctx.useState<SettingsAction | null>("active-action", null);
  const [notice, setNotice] = ctx.useState("notice", "");
  const [requestError, setRequestError] = ctx.useState("request-error", "");
  const [status, setStatus] = ctx.useState<string[]>("status", []);
  const busy = activeAction !== null;

  function set(key: string, value: string | boolean): void {
    setForm({ ...form, [key]: value });
  }

  async function request(action: SettingsAction): Promise<void> {
    if (busy) return;
    setActiveAction(action);
    setNotice("");
    setRequestError("");
    try {
      const result = await ToolPkg.ipc.call<
        { action: SettingsAction; pastedConfig?: string; clearToken?: boolean } & Partial<WindowsControlConfig>,
        SettingsReply
      >("windows_control.settings", {
        action,
        ...formToConfig(form),
        pastedConfig: String(form.pastedConfig ?? ""),
        clearToken: form.clearToken === true,
      }, { targetRuntime: "main" });
      const pasted = String(form.pastedConfig ?? "");
      setForm({ ...configToForm(result.config), pastedConfig: action === "paste" ? "" : pasted });
      setLoaded(true);
      if (action === "export") {
        setNotice(`Exported and opened share sheet: ${result.exportedPath}. Send the ZIP to the Windows PC.`);
      }
      if (action === "save") setNotice("Configuration saved. windows_control tools will use it on the next call.");
      if (action === "test" || action === "paste") {
        setStatus(healthLines(result.health));
        setNotice(result.health?.success === true
          ? "Configuration saved. The PC agent answered and the command channel works."
          : "Configuration saved, but the connection test failed. See Connection Status below.");
      }
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : String(error));
    } finally {
      setActiveAction(null);
    }
  }

  function load(): () => void {
    void request("read");
    return () => {};
  }

  ctx.useEffect("load", load, []);

  function section(title: string, children: ComposeNode[]): ComposeNode {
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

  function body(text: string): ComposeNode {
    return UI.Text({ text, style: "bodyMedium", color: colors.onSurfaceVariant });
  }

  function toggleRow(key: string, title: string, help: string): ComposeNode {
    return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
      UI.Column({ weight: 1, spacing: 4 }, [
        UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
        UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      ]),
      UI.Switch({ checked: form[key] === true, onCheckedChange: (v: boolean) => set(key, v) }),
    ]);
  }

  function choiceRow(key: string, title: string, help: string, options: readonly string[]): ComposeNode {
    const value = String(form[key] ?? "");
    return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
      UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
      UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      ...options.map((option) =>
        option === value
          ? UI.Button({ onClick: () => set(key, option) }, UI.Text({ text: option, color: colors.onPrimary }))
          : UI.OutlinedButton({ onClick: () => set(key, option) }, UI.Text({ text: option, inheritStyle: true })),
      ),
    ]);
  }

  function textRow(key: string, title: string, help: string): ComposeNode {
    return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
      UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
      UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      UI.TextField({
        key: "windows-control-" + key,
        fillMaxWidth: true,
        value: String(form[key] ?? ""),
        onValueChange: (v: string) => set(key, v),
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

  const content: ComposeNode[] = [
    body("Control a Windows PC from chat: run PowerShell, pwsh, or CMD commands, drive interactive process sessions, and read, edit, write, and list files on the PC through the Operit PC Agent over HTTP. The agent requires its API token on every call."),
  ];

  if (loaded) {
    content.push(
      section("Step 1: Share Installer", [
        body("Export and share the Operit PC Agent ZIP to the target Windows device. The ZIP is built from the agent shipped inside this package, so its version always matches."),
        UI.Button({
          modifier: M.fillMaxWidth(),
          enabled: !busy,
          onClick: () => { void request("export"); },
        }, UI.Text({ text: activeAction === "export" ? "Exporting..." : "Export and Share ZIP", color: colors.onPrimary })),
      ]),
      section("Step 2: Unzip and Start Agent on PC", [
        body("On Windows, unzip the exported ZIP. Install Node.js 18 or newer if needed, then double-click operit_pc_agent.bat. It installs its two dependencies, starts the agent, and opens the web setup wizard. Keep the phone and PC on the same LAN, or use a VPN or tunnel address as the base URL."),
      ]),
      section("Step 3: Finish Web Wizard and Paste Config", [
        body("Follow the auto-opened web setup wizard. On the final step, click Copy, then paste the copied config below. It must include WINDOWS_AGENT_BASE_URL and WINDOWS_AGENT_TOKEN. JSON and KEY=value text both work."),
        textRow("pastedConfig", "Paste Copied Config", "Example: {\"WINDOWS_AGENT_BASE_URL\":\"http://192.168.1.10:58321\",\"WINDOWS_AGENT_TOKEN\":\"...\"}"),
        UI.Button({
          modifier: M.fillMaxWidth(),
          enabled: !busy,
          onClick: () => { void request("paste"); },
        }, UI.Text({ text: activeAction === "paste" ? "Applying..." : "Paste, Apply, and Test", color: colors.onPrimary })),
      ]),
      section("Connection Config", [
        textRow("baseUrl", "Agent base URL", "For example http://192.168.1.10:58321. A bare host gets http:// and port 58321. Empty means use the WINDOWS_AGENT_BASE_URL env value."),
        textRow("token", "Agent API token", form.tokenConfigured === true
          ? "A token is saved. Leave blank to keep it, type a new one to replace it. Empty with nothing saved means use WINDOWS_AGENT_TOKEN."
          : "Required. Copy it from the PC agent web wizard. Empty means use the WINDOWS_AGENT_TOKEN env value."),
        toggleRow("clearToken", "Clear saved token on save", "Wipes the stored token when you save. The env value, if set, still applies."),
        choiceRow("authMode", "Auth mode", "How the token is sent: both sends the Authorization Bearer header and the JSON body token, bearer sends only the header, body sends only the body token for old 0.2.x agents.", AUTH_MODES),
        toggleRow("verifyVersion", "Verify agent version", "Refuse to call an agent whose version differs from this package. Operit 1 behavior. Turn off only to call an older agent on purpose."),
        toggleRow("allowInsecureHttp", "Allow insecure HTTP", "The LAN agent speaks plain http. Off requires https for non-loopback hosts, for example behind a tunnel or reverse proxy."),
        textRow("connectionTestTimeoutMs", "Connection test timeout ms (1 or more)", "Total budget for health check plus preset command. Default 5000, the Operit 1 cap."),
        choiceRow("connectionTestPreset", "Connection test preset", "Preset command the test runs to prove the command channel. It must be in the agent allowed presets.", PRESET_NAMES),
      ]),
      section("Command Defaults", [
        choiceRow("defaultShell", "Default shell", "Shell for windows_exec and new process sessions when the call does not name one. Empty env fallback is WINDOWS_AGENT_DEFAULT_SHELL.", SHELL_MODES),
        textRow("timeoutMs", "Default timeout ms (1 or more)", "Default command and API timeout. Default 30000. WINDOWS_AGENT_TIMEOUT_MS applies while this stays at the default."),
        textRow("maxInlineOutputChars", "Max inline output chars (0 or more)", "windows_exec stdout plus stderr cap before the large output rule applies. Default 12000, the Operit 1 cap."),
        choiceRow("largeOutputMode", "Large output mode", "save_file writes the full output to a clean-on-exit file and returns its path, inline returns everything, truncate cuts at the cap and says so.", LARGE_OUTPUT_MODES),
      ]),
      section("Process Session Defaults", [
        choiceRow("defaultViewMode", "Default process view", "screen returns the rendered terminal screen, stream returns raw stdout and stderr by offset.", PROCESS_VIEW_MODES),
        textRow("defaultCols", "Default terminal columns (1 or more)", "Terminal width for new and resized sessions. Agent default 120."),
        textRow("defaultRows", "Default terminal rows (1 or more)", "Terminal height for new and resized sessions. Agent default 30."),
        textRow("defaultMaxChars", "Default stream read max chars (1 or more)", "Per stream cap for stream view reads. Agent default 16384."),
        textRow("defaultMaxRuntimeMs", "Default session max runtime ms (0 = none)", "New sessions are terminated after this long. 0 means no forced timeout, the Operit 1 behavior."),
        toggleRow("includeExitedDefault", "List exited sessions by default", "windows_process_list includes finished sessions unless the call says otherwise."),
        toggleRow("removeOnTerminateDefault", "Remove session on terminate by default", "windows_process_terminate deletes the session record unless the call says otherwise."),
      ]),
      section("File Defaults", [
        choiceRow("defaultEncoding", "Default text encoding", "Encoding for file read, write, and edit when the call does not name one.", TEXT_ENCODINGS),
        textRow("defaultListDepth", "Default list depth (1 or more)", "Directory tree depth for windows_file_list. Agent default 1."),
        textRow("defaultSegmentLength", "Default segment length bytes (1 or more)", "Byte length for read offset mode when length is omitted. Agent default 65536."),
        textRow("defaultBase64Length", "Default base64 read length bytes (0 = to end)", "Byte length for windows_file_read_base64 when length is omitted. 0 reads to end of file, agent cap 16777216."),
      ]),
      UI.Button({
        modifier: M.fillMaxWidth(),
        enabled: !busy,
        onClick: () => { void request("save"); },
      }, UI.Text({ text: activeAction === "save" ? "Saving..." : "Save", color: colors.onPrimary })),
      UI.OutlinedButton({
        modifier: M.fillMaxWidth(),
        enabled: !busy,
        onClick: () => { void request("test"); },
      }, UI.Text({ text: activeAction === "test" ? "Checking..." : "Save and Test Connection", inheritStyle: true })),
    );
    if (status.length > 0) {
      content.push(section("Connection Status",
        status.map((line) => UI.Text({ text: line, style: "bodyMedium", color: colors.onSurface }))));
    }
    content.push(section("How To Use", [
      body("Ask in chat to run a command on the PC, for example check disk space with windows_exec, start a long build with windows_process_start and poll it with windows_process_read, or read and edit a project file with read, edit, and write. Prefer fast search tools like rg on the PC, small traceable file edits, and no destructive operations without explicit authorization."),
    ]));
    if (notice) content.push(UI.Text({ text: notice, style: "bodyMedium", color: colors.primary }));
    if (requestError) content.push(UI.Text({ text: requestError, style: "bodyMedium", color: colors.error }));
  }

  return UI.ScrollArea({ key: "windows-control-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true },
    UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) },
      UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
