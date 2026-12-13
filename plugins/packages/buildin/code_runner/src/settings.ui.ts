import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";
import { defaultCodeRunnerConfig, type CodeRunnerConfig } from "./config";

type SettingsAction = "read" | "save";
type Form = Record<string, string | boolean>;

function configToForm(cfg: CodeRunnerConfig): Form {
  const form: Form = {};
  for (const [key, value] of Object.entries(cfg)) {
    form[key] = typeof value === "boolean" ? value : String(value);
  }
  return form;
}

function formToConfig(form: Form): Partial<CodeRunnerConfig> {
  const num = (key: string): number => parseFloat(String(form[key] ?? ""));
  const bool = (key: string): boolean => form[key] === true;
  const str = (key: string): string => String(form[key] ?? "");
  return {
    timeoutMs: num("timeoutMs"),
    executorKey: str("executorKey"),
    tempDir: str("tempDir"),
    keepTempFiles: bool("keepTempFiles"),
    maxOutputChars: num("maxOutputChars"),
    nodeBinary: str("nodeBinary"),
    nodeFlags: str("nodeFlags"),
    nodeWorkspaceDir: str("nodeWorkspaceDir"),
    nodePackageManager: str("nodePackageManager") as CodeRunnerConfig["nodePackageManager"],
    pythonBinary: str("pythonBinary"),
    pythonFlags: str("pythonFlags"),
    pythonVenvDir: str("pythonVenvDir"),
    rubyBinary: str("rubyBinary"),
    rubyFlags: str("rubyFlags"),
    goBinary: str("goBinary"),
    goBuildFlags: str("goBuildFlags"),
    cargoBinary: str("cargoBinary"),
    cargoFlags: str("cargoFlags"),
    rustEdition: str("rustEdition") as CodeRunnerConfig["rustEdition"],
    cargoMirror: str("cargoMirror") as CodeRunnerConfig["cargoMirror"],
    cargoMirrorIndex: str("cargoMirrorIndex"),
    rustupAutoDefault: bool("rustupAutoDefault"),
    cCompiler: str("cCompiler"),
    cCompileFlags: str("cCompileFlags"),
    cppCompiler: str("cppCompiler"),
    cppCompileFlags: str("cppCompileFlags"),
  };
}

/** Settings screen: every Code Runner default is exposed, none is hidden. */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
  const { UI, Modifier: M } = ctx;
  const colors = ctx.MaterialTheme.colorScheme;
  const [form, setForm] = ctx.useState<Form>("form", configToForm(defaultCodeRunnerConfig()));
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
        { action: SettingsAction } & Partial<CodeRunnerConfig>,
        CodeRunnerConfig
      >("code_runner.settings", { action, ...formToConfig(form) }, { targetRuntime: "main" });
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
        key: "code-runner-" + key,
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
      text: "Code Runner from Operit 1: JavaScript, Python, Ruby, Go, Rust, C, and C++ from code strings or files, with persistent Node and Python workspaces. Languages run in the terminal environment and must be installed there, the main self-test tool reports which are present. The defaults below apply whenever a tool call does not name its own option.",
      style: "bodyMedium",
      color: colors.onSurfaceVariant,
    }),
  ];

  if (loaded) {
    content.push(
      section("Execution", [
        textRow("timeoutMs", "Timeout ms (1000-3600000)", "Default run and compile timeout."),
        textRow("executorKey", "Executor key", "Hidden executor login context shared by commands."),
        textRow("tempDir", "Temp directory", "Temporary script and build files."),
        toggleRow("keepTempFiles", "Keep temp files", "Leave temporary files after runs, for debugging."),
        textRow("maxOutputChars", "Max output characters (1000-1000000)", "Truncation is always marked in the result."),
      ]),
      section("JavaScript and Node", [
        textRow("nodeBinary", "Node binary", "Name or path in the terminal environment."),
        textRow("nodeFlags", "Node flags", "Default interpreter flags, empty for none."),
        textRow("nodeWorkspaceDir", "Node workspace", "Persistent directory, packages install here."),
        choiceRow("nodePackageManager", "Package manager", "Used by install_node_packages.", ["pnpm", "npm", "yarn", "bun"]),
      ]),
      section("Python", [
        textRow("pythonBinary", "Python binary", "Used to create the venv."),
        textRow("pythonFlags", "Python flags", "Default interpreter flags, empty for none."),
        textRow("pythonVenvDir", "Python venv", "Persistent virtual environment directory."),
      ]),
      section("Ruby and Go", [
        textRow("rubyBinary", "Ruby binary", "Name or path in the terminal environment."),
        textRow("rubyFlags", "Ruby flags", "Default interpreter flags, empty for none."),
        textRow("goBinary", "Go binary", "Name or path in the terminal environment."),
        textRow("goBuildFlags", "Go build flags", "Default build flags, empty for none."),
      ]),
      section("Rust", [
        textRow("cargoBinary", "Cargo binary", "Name or path in the terminal environment."),
        textRow("cargoFlags", "Cargo flags", "Default build flags. Empty means debug build."),
        choiceRow("rustEdition", "Rust edition", "Edition in the generated Cargo.toml.", ["2015", "2018", "2021", "2024"]),
        choiceRow("cargoMirror", "Crates.io mirror", "Operit 1 forced ustc. None uses crates.io directly.", ["none", "ustc", "custom"]),
        textRow("cargoMirrorIndex", "Custom mirror index URL", "Used only when the mirror is custom."),
        toggleRow("rustupAutoDefault", "rustup auto default", "Run rustup default stable when no toolchain is configured."),
      ]),
      section("C and C++", [
        textRow("cCompiler", "C compiler", "Name or path in the terminal environment."),
        textRow("cCompileFlags", "C compile flags", "Default compile flags."),
        textRow("cppCompiler", "C++ compiler", "Name or path in the terminal environment."),
        textRow("cppCompileFlags", "C++ compile flags", "Default compile flags."),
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

  return UI.ScrollArea({ key: "code-runner-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true },
    UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) },
      UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
