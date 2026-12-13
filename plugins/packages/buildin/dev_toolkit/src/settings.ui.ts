import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";
import type { DevToolkitConfig } from "./config";

type SettingsAction = "read" | "save";

/** Settings screen: every Dev Toolkit default is exposed, none is hidden. */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
  const { UI, Modifier: M } = ctx;
  const colors = ctx.MaterialTheme.colorScheme;
  const [hashAlgorithm, setHashAlgorithm] = ctx.useState<DevToolkitConfig["defaultHashAlgorithm"]>("hash-algorithm", "sha256");
  const [uuidVersion, setUuidVersion] = ctx.useState<DevToolkitConfig["defaultUuidVersion"]>("uuid-version", "v4");
  const [jsonIndent, setJsonIndent] = ctx.useState("json-indent", "2");
  const [jsonSortKeys, setJsonSortKeys] = ctx.useState("json-sort-keys", false);
  const [timestampUnit, setTimestampUnit] = ctx.useState<DevToolkitConfig["timestampDefaultUnit"]>("timestamp-unit", "auto");
  const [base64UrlSafe, setBase64UrlSafe] = ctx.useState("base64-url-safe", false);
  const [colorFormat, setColorFormat] = ctx.useState<DevToolkitConfig["colorDefaultFormat"]>("color-format", "hex");
  const [snapshot, setSnapshot] = ctx.useState<DevToolkitConfig | null>("snapshot", null);
  const [activeAction, setActiveAction] = ctx.useState<SettingsAction | null>("active-action", null);
  const [notice, setNotice] = ctx.useState("notice", "");
  const [requestError, setRequestError] = ctx.useState("request-error", "");
  const busy = activeAction !== null;

  /** Loads or saves the settings through the plugin's main runtime. */
  async function request(action: SettingsAction): Promise<void> {
    if (busy) return;
    setActiveAction(action);
    setNotice("");
    setRequestError("");
    try {
      const result = await ToolPkg.ipc.call<
        { action: SettingsAction } & Partial<DevToolkitConfig>,
        DevToolkitConfig
      >("dev_toolkit.settings", {
        action,
        defaultHashAlgorithm: hashAlgorithm,
        defaultUuidVersion: uuidVersion,
        jsonIndent: parseInt(jsonIndent, 10),
        jsonSortKeys,
        timestampDefaultUnit: timestampUnit,
        base64UrlSafe,
        colorDefaultFormat: colorFormat,
      }, { targetRuntime: "main" });
      if (action === "read") {
        setHashAlgorithm(result.defaultHashAlgorithm);
        setUuidVersion(result.defaultUuidVersion);
        setJsonIndent(String(result.jsonIndent));
        setJsonSortKeys(result.jsonSortKeys);
        setTimestampUnit(result.timestampDefaultUnit);
        setBase64UrlSafe(result.base64UrlSafe);
        setColorFormat(result.colorDefaultFormat);
      }
      setSnapshot(result);
      if (action === "save") setNotice("Settings saved.");
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : String(error));
    } finally {
      setActiveAction(null);
    }
  }

  /** Loads the current configuration when the settings route opens. */
  function load(): () => void {
    void request("read");
    return () => {};
  }

  ctx.useEffect("load", load, []);

  /** Groups related controls on a themed surface. */
  function section(children: ComposeNode[]): ComposeNode {
    return UI.Card({
      fillMaxWidth: true,
      containerColor: colors.surfaceContainerLow,
      shape: { cornerRadius: 14 },
      border: { color: colors.outlineVariant, width: 1 },
      elevation: 0,
    }, UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, children));
  }

  /** One labeled on/off row. */
  function toggleRow(title: string, help: string, checked: boolean, onChange: (v: boolean) => void): ComposeNode {
    return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
      UI.Column({ weight: 1, spacing: 4 }, [
        UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
        UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      ]),
      UI.Switch({ checked, onCheckedChange: onChange }),
    ]);
  }

  /** One labeled choice row: one button per option, the active one filled. */
  function choiceRow(title: string, help: string, value: string, options: string[], onChange: (v: string) => void): ComposeNode {
    return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
      UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
      UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      UI.Row({ fillMaxWidth: true, spacing: 8 }, options.map((option) =>
        option === value
          ? UI.Button({ onClick: () => onChange(option) }, UI.Text({ text: option, color: colors.onPrimary }))
          : UI.OutlinedButton({ onClick: () => onChange(option) }, UI.Text({ text: option, inheritStyle: true })),
      )),
    ]);
  }

  const content: ComposeNode[] = [
    UI.Text({
      text: "Dev Toolkit runs entirely on-device: JSON, Base64, UUID, URL, hash, regex, cron, timestamp, JWT, and color tools. The defaults below apply whenever a tool call does not name its own option.",
      style: "bodyMedium",
      color: colors.onSurfaceVariant,
    }),
  ];

  if (snapshot !== null) {
    content.push(
      section([
        choiceRow("Default hash algorithm", "Used by hash_text when no algorithm is given.", hashAlgorithm, ["sha256", "md5"], (v) => setHashAlgorithm(v === "md5" ? "md5" : "sha256")),
        choiceRow("Default UUID version", "v4 is random, v7 is time-ordered.", uuidVersion, ["v4", "v7"], (v) => setUuidVersion(v === "v7" ? "v7" : "v4")),
        UI.Text({ text: "JSON indent (0-10 spaces)", style: "titleMedium", color: colors.onSurface }),
        UI.TextField({
          key: "json-indent",
          fillMaxWidth: true,
          value: jsonIndent,
          onValueChange: setJsonIndent,
          decoration: {
            filled: true,
            fillColor: colors.surfaceContainerLowest,
            cornerRadius: 10,
            borderColor: colors.outlineVariant,
            focusedBorderColor: colors.primary,
            contentPadding: { horizontal: 14, vertical: 12 },
          },
        }),
        toggleRow("Sort JSON keys", "Sort object keys alphabetically when formatting JSON.", jsonSortKeys, setJsonSortKeys),
        choiceRow("Default timestamp unit", "auto guesses seconds, milliseconds, microseconds, or nanoseconds from the digit count.", timestampUnit, ["auto", "s", "ms", "us", "ns"], (v) => setTimestampUnit(v as DevToolkitConfig["timestampDefaultUnit"])),
        toggleRow("Base64 URL-safe by default", "Use the URL-safe alphabet without padding for Base64 encode/decode.", base64UrlSafe, setBase64UrlSafe),
        choiceRow("Default color format", "Which representation the settings screen highlights first.", colorFormat, ["hex", "rgb", "hsl"], (v) => setColorFormat(v as DevToolkitConfig["colorDefaultFormat"])),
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

  return UI.ScrollArea({ key: "dev-toolkit-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true },
    UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) },
      UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
