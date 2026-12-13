import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";
import { defaultApkEditorConfig, type ApkEditorConfig } from "./config";

type SettingsAction = "read" | "save";
type Form = Record<string, string | boolean>;

function configToForm(cfg: ApkEditorConfig): Form {
  const form: Form = {};
  for (const [key, value] of Object.entries(cfg)) {
    form[key] = typeof value === "boolean" ? value : String(value);
  }
  return form;
}

function formToConfig(form: Form): Partial<ApkEditorConfig> {
  const num = (key: string): number => parseFloat(String(form[key] ?? ""));
  const bool = (key: string): boolean => form[key] === true;
  const str = (key: string): string => String(form[key] ?? "");
  return {
    maxApkBytes: num("maxApkBytes"),
    maxEntryBytes: num("maxEntryBytes"),
    maxExtractTotalBytes: num("maxExtractTotalBytes"),
    maxResults: num("maxResults"),
    stringPreviewChars: num("stringPreviewChars"),
    filterCaseInsensitive: bool("filterCaseInsensitive"),
    includeEntryDetail: bool("includeEntryDetail"),
    resolveResourceRefs: bool("resolveResourceRefs"),
    includeIntentFilters: bool("includeIntentFilters"),
    includeMetaData: bool("includeMetaData"),
    includeCertificateDetail: bool("includeCertificateDetail"),
    verifyCrc: bool("verifyCrc"),
    extractFlatten: bool("extractFlatten"),
    extractDryRun: bool("extractDryRun"),
    decodeBinaryXmlOnExtract: bool("decodeBinaryXmlOnExtract"),
    entryFilter: str("entryFilter"),
    entrySort: str("entrySort") as ApkEditorConfig["entrySort"],
    manifestFormat: str("manifestFormat") as ApkEditorConfig["manifestFormat"],
    fingerprintFormat: str("fingerprintFormat") as ApkEditorConfig["fingerprintFormat"],
    alignmentBytes: num("alignmentBytes"),
    extractOverwrite: str("extractOverwrite") as ApkEditorConfig["extractOverwrite"],
  };
}

/** Settings screen: every APK Editor default is exposed, none is hidden. */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
  const { UI, Modifier: M } = ctx;
  const colors = ctx.MaterialTheme.colorScheme;
  const [form, setForm] = ctx.useState<Form>("form", configToForm(defaultApkEditorConfig()));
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
        { action: SettingsAction } & Partial<ApkEditorConfig>,
        ApkEditorConfig
      >("apk_editor.settings", { action, ...formToConfig(form) }, { targetRuntime: "main" });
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
        key: "apk-editor-" + key,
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
      text: "APK Editor inspects APK files: the binary ZIP container, decoded AndroidManifest.xml, resources.arsc, v1, v2, v3, and v3.1 signing certificates, verification, and entry extraction. The defaults below apply whenever a tool call does not name its own option.",
      style: "bodyMedium",
      color: colors.onSurfaceVariant,
    }),
  ];

  if (loaded) {
    content.push(
      section("Limits", [
        textRow("maxApkBytes", "Max APK bytes", "Largest APK file the tools will load. Bigger files are refused, never truncated silently."),
        textRow("maxEntryBytes", "Max entry bytes", "Largest single entry the tools will decompress."),
        textRow("maxExtractTotalBytes", "Max extract total bytes", "Largest total uncompressed bytes one apk_extract run will write."),
        textRow("maxResults", "Max results", "Default cap on entries listed or resources returned."),
      ]),
      section("Entry listing", [
        textRow("entryFilter", "Default entry filter", "Glob when it contains * or ?, else substring. Empty lists everything."),
        toggleRow("filterCaseInsensitive", "Case insensitive filters", "Entry filter and resource search ignore case."),
        choiceRow("entrySort", "Entry sort order", "Default order for apk_list_entries.", ["name", "size", "compressed", "offset"]),
        toggleRow("includeEntryDetail", "Include entry detail", "Entry lists include CRC32, offsets, alignment, and extra fields."),
      ]),
      section("Manifest", [
        choiceRow("manifestFormat", "Manifest format", "Decoded XML, structured JSON summary, or both.", ["xml", "json", "both"]),
        toggleRow("resolveResourceRefs", "Resolve resource references", "Resolve @7f0a0001 references through resources.arsc in manifest output."),
        toggleRow("includeIntentFilters", "Include intent filters", "Manifest summary includes intent filters for every component."),
        toggleRow("includeMetaData", "Include meta-data", "Manifest summary includes meta-data entries."),
      ]),
      section("Resources and signing", [
        textRow("stringPreviewChars", "String preview characters", "Characters of string value preview in resource listings. 0 means no truncation."),
        choiceRow("fingerprintFormat", "Certificate fingerprints", "Which fingerprints apk_signing shows.", ["sha256", "sha1", "both"]),
        toggleRow("includeCertificateDetail", "Include certificate detail", "Signing output includes subject, issuer, validity, and algorithms per certificate."),
      ]),
      section("Verify and extract", [
        toggleRow("verifyCrc", "Verify CRC32", "Check CRC32 of every entry in apk_verify and on extract."),
        choiceRow("alignmentBytes", "Stored entry alignment", "Stored entries must align to this many bytes in apk_verify.", ["4", "16", "4096"]),
        choiceRow("extractOverwrite", "Extract overwrite policy", "What apk_extract does when an output file already exists.", ["fail", "overwrite", "skip"]),
        toggleRow("extractFlatten", "Flatten extract paths", "apk_extract writes basenames only, dropping entry directories."),
        toggleRow("extractDryRun", "Extract dry run", "apk_extract reports what it would write and writes nothing."),
        toggleRow("decodeBinaryXmlOnExtract", "Decode binary XML on extract", "apk_extract_entry decodes binary XML entries to text XML."),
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

  return UI.ScrollArea({ key: "apk-editor-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true },
    UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) },
      UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
