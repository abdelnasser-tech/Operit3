import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";
import { defaultGithubConfig, type GithubConfig } from "./config";

type SettingsAction = "read" | "save";
type Form = Record<string, string | boolean>;

function configToForm(cfg: GithubConfig): Form {
  const form: Form = {};
  for (const [key, value] of Object.entries(cfg)) {
    form[key] = typeof value === "boolean" ? value : String(value);
  }
  return form;
}

function formToConfig(form: Form): Partial<GithubConfig> {
  const num = (key: string): number => parseFloat(String(form[key] ?? ""));
  const bool = (key: string): boolean => form[key] === true;
  const str = (key: string): string => String(form[key] ?? "");
  return {
    token: str("token"),
    apiBaseUrl: str("apiBaseUrl"),
    userAgent: str("userAgent"),
    apiVersion: str("apiVersion"),
    timeoutMs: num("timeoutMs"),
    defaultOwner: str("defaultOwner"),
    defaultRepo: str("defaultRepo"),
    defaultPerPage: num("defaultPerPage"),
    includePullRequests: bool("includePullRequests"),
    mergeMethod: str("mergeMethod") as GithubConfig["mergeMethod"],
    pullRequestDraft: bool("pullRequestDraft"),
    terminalSessionName: str("terminalSessionName"),
    terminalTimeoutMs: num("terminalTimeoutMs"),
    localEnvironment: str("localEnvironment") as GithubConfig["localEnvironment"],
  };
}

/** Settings screen: every GitHub default is exposed, none is hidden. */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
  const { UI, Modifier: M } = ctx;
  const colors = ctx.MaterialTheme.colorScheme;
  const [form, setForm] = ctx.useState<Form>("form", configToForm(defaultGithubConfig()));
  const [loaded, setLoaded] = ctx.useState("loaded", false);
  const [activeAction, setActiveAction] = ctx.useState<SettingsAction | null>("active-action", null);
  const [notice, setNotice] = ctx.useState("notice", "");
  const [requestError, setRequestError] = ctx.useState("request-error", "");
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
        { action: SettingsAction } & Partial<GithubConfig>,
        GithubConfig
      >("github.settings", { action, ...formToConfig(form) }, { targetRuntime: "main" });
      setForm(configToForm(result));
      setLoaded(true);
      if (action === "save") setNotice("Settings saved.");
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

  function toggleRow(key: string, title: string, help: string): ComposeNode {
    return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
      UI.Column({ weight: 1, spacing: 4 }, [
        UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
        UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      ]),
      UI.Switch({ checked: form[key] === true, onCheckedChange: (v: boolean) => set(key, v) }),
    ]);
  }

  function choiceRow(key: string, title: string, help: string, options: string[]): ComposeNode {
    const value = String(form[key] ?? "");
    return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
      UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
      UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      UI.Row({ fillMaxWidth: true, spacing: 8 }, options.map((option) =>
        option === value
          ? UI.Button({ onClick: () => set(key, option) }, UI.Text({ text: option, color: colors.onPrimary }))
          : UI.OutlinedButton({ onClick: () => set(key, option) }, UI.Text({ text: option, inheritStyle: true })),
      )),
    ]);
  }

  function textRow(key: string, title: string, help: string): ComposeNode {
    return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
      UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
      UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      UI.TextField({
        key: "github-" + key,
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
    UI.Text({
      text: "GitHub tools from Operit 1: search, issues, pull requests, file commits, branches, patch blocks, local apply, and terminal. Public reads work with no token. Writes need a token, set it here or through the GITHUB_TOKEN env value. The defaults below apply whenever a tool call does not name its own option.",
      style: "bodyMedium",
      color: colors.onSurfaceVariant,
    }),
  ];

  if (loaded) {
    content.push(
      section("Account and API", [
        textRow("token", "Personal access token", "Empty means use the GITHUB_TOKEN env value, or no token for public reads only."),
        textRow("apiBaseUrl", "API base URL", "Empty means api.github.com or GITHUB_API_BASE_URL. GitHub Enterprise: https://HOST/api/v3."),
        textRow("userAgent", "User agent", "User-Agent header on every request."),
        textRow("apiVersion", "API version", "X-GitHub-Api-Version header value."),
        textRow("timeoutMs", "Timeout ms (1000-300000)", "Connect and read timeout for API requests."),
      ]),
      section("Defaults", [
        textRow("defaultOwner", "Default owner", "Used when a tool call omits owner. Empty means owner is required."),
        textRow("defaultRepo", "Default repo", "Used when a tool call omits repo. Empty means repo is required."),
        textRow("defaultPerPage", "Default page size (1-100)", "List tools page size when per_page is omitted."),
        toggleRow("includePullRequests", "Include pull requests in list_issues", "Off returns issues only, matching Operit 1."),
        choiceRow("mergeMethod", "Merge method", "Default for merge_pull_request.", ["merge", "squash", "rebase"]),
        toggleRow("pullRequestDraft", "Draft pull requests by default", "create_pull_request opens drafts unless told otherwise."),
      ]),
      section("Local side", [
        textRow("terminalSessionName", "Terminal session name", "Persistent session terminal_exec runs in."),
        textRow("terminalTimeoutMs", "Terminal timeout ms (1000-3600000)", "Foreground wait for terminal_exec."),
        choiceRow("localEnvironment", "Local file environment", "Default for apply_local_replace, apply_local_delete, and overwrite_local_file.", ["android", "linux"]),
      ]),
      UI.Button({
        modifier: M.fillMaxWidth(),
        enabled: !busy,
        onClick: () => { void request("save"); },
      }, UI.Text({ text: busy ? "Saving..." : "Save settings", color: colors.onPrimary })),
    );
    if (notice) content.push(UI.Text({ text: notice, style: "bodyMedium", color: colors.primary }));
    if (requestError) content.push(UI.Text({ text: requestError, style: "bodyMedium", color: colors.error }));
  }

  return UI.ScrollArea({ key: "github-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true },
    UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) },
      UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
