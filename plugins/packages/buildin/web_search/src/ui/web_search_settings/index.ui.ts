import type { ComposeDslContext, ComposeNode } from "../../../../../../types/v200/compose-dsl";
import type { WebSearchSettingsSnapshot } from "../../main";
import type { Freshness, SafeSearchLevel, WebSearchConfig } from "../../config";

type SettingsAction = "read" | "save";

/** Web Search settings: every option, no hidden defaults. Keys are stored locally, never logged. */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [snapshot, setSnapshot] = ctx.useState<WebSearchSettingsSnapshot | null>("snapshot", null);
    const [provider, setProvider] = ctx.useState("provider", "auto");
    const [showProviderPicker, setShowProviderPicker] = ctx.useState("show-provider-picker", false);
    const [keys, setKeys] = ctx.useState<Record<string, string>>("keys", {});
    const [maxResults, setMaxResults] = ctx.useState("max-results", "10");
    const [timeoutSeconds, setTimeoutSeconds] = ctx.useState("timeout-seconds", "10");
    const [safeSearch, setSafeSearch] = ctx.useState("safe-search", "moderate");
    const [region, setRegion] = ctx.useState("region", "");
    const [language, setLanguage] = ctx.useState("language", "");
    const [freshness, setFreshness] = ctx.useState("freshness", "");
    const [fallbackOrder, setFallbackOrder] = ctx.useState("fallback-order", "duckduckgo, bing, brave, google");
    const [cacheEnabled, setCacheEnabled] = ctx.useState("cache-enabled", true);
    const [cacheTtlMinutes, setCacheTtlMinutes] = ctx.useState("cache-ttl-minutes", "10");
    const [deepResearchEnabled, setDeepResearchEnabled] = ctx.useState("deep-research-enabled", true);
    const [includeRawContent, setIncludeRawContent] = ctx.useState("include-raw-content", false);
    const [activeAction, setActiveAction] = ctx.useState<SettingsAction | null>("active-action", null);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [requestError, setRequestError] = ctx.useState("request-error", "");
    const busy = activeAction !== null;

    function applyConfig(config: WebSearchConfig): void {
        setProvider(config.provider);
        setKeys(config.keys);
        setMaxResults(String(config.maxResults));
        setTimeoutSeconds(String(Math.round(config.timeoutMs / 1000)));
        setSafeSearch(config.safeSearch);
        setRegion(config.region);
        setLanguage(config.language);
        setFreshness(config.freshness);
        setFallbackOrder(config.fallbackOrder.join(", "));
        setCacheEnabled(config.cacheEnabled);
        setCacheTtlMinutes(String(Math.round(config.cacheTtlMs / 60000)));
        setDeepResearchEnabled(config.deepResearchEnabled);
        setIncludeRawContent(config.includeRawContent);
    }

    async function request(action: SettingsAction): Promise<void> {
        if (busy) return;
        setActiveAction(action);
        setNotice("");
        setRequestError("");
        try {
            const payload: { action: SettingsAction; config?: Partial<WebSearchConfig> } = { action };
            if (action === "save") {
                const parsedMax = parseInt(maxResults, 10);
                const parsedTimeout = parseInt(timeoutSeconds, 10);
                const parsedTtl = parseInt(cacheTtlMinutes, 10);
                payload.config = {
                    provider,
                    keys,
                    maxResults: isNaN(parsedMax) ? 10 : parsedMax,
                    timeoutMs: (isNaN(parsedTimeout) ? 10 : parsedTimeout) * 1000,
                    safeSearch: (safeSearch === "off" || safeSearch === "strict" ? safeSearch : "moderate") as SafeSearchLevel,
                    region: region.trim(),
                    language: language.trim(),
                    freshness: (freshness === "day" || freshness === "week" || freshness === "month" || freshness === "year" ? freshness : "") as Freshness,
                    fallbackOrder: fallbackOrder.split(",").map((item) => item.trim()).filter(Boolean),
                    cacheEnabled,
                    cacheTtlMs: (isNaN(parsedTtl) ? 10 : parsedTtl) * 60000,
                    deepResearchEnabled,
                    includeRawContent,
                };
            }
            const result = await ToolPkg.ipc.call<typeof payload, WebSearchSettingsSnapshot>("web_search.settings", payload, { targetRuntime: "main" });
            setSnapshot(result);
            if (action === "read") applyConfig(result.config);
            if (action === "save") {
                applyConfig(result.config);
                setNotice("Web search settings saved.");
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

    function section(children: ComposeNode[]): ComposeNode {
        return UI.Card({
            fillMaxWidth: true,
            shape: { cornerRadius: 16 },
        }, UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, children));
    }

    function fieldLabel(title: string, hint: string): ComposeNode {
        return UI.Column({ spacing: 2 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: hint, style: "bodySmall", color: colors.onSurfaceVariant }),
        ]);
    }

    function toggleRow(title: string, hint: string, checked: boolean, onChange: (value: boolean) => void): ComposeNode {
        return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
            UI.Column({ weight: 1, spacing: 4 }, [
                UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
                UI.Text({ text: hint, style: "bodySmall", color: colors.onSurfaceVariant }),
            ]),
            UI.Switch({ checked, onCheckedChange: onChange }),
        ]);
    }

    const content: ComposeNode[] = [];
    content.push(UI.Text({ text: "Web Search", style: "headlineSmall", color: colors.onSurface }));
    content.push(UI.Text({
        text: "Keyed search APIs run first when their key is set (Tavily, Brave, Serper, and more). With no key, the keyless engines run instead, so search always works. Keys are stored on this device only.",
        style: "bodyMedium", color: colors.onSurfaceVariant,
    }));

    if (snapshot === null) {
        content.push(UI.Text({ text: "Loading settings…", style: "bodyMedium", color: colors.onSurfaceVariant }));
    } else {
        const providerOptions = [{ id: "auto", label: "Auto (keyed providers first, then fallback order)" },
            ...snapshot.providers.map((p) => ({ id: p.id, label: `${p.label}${p.kind === "keyed" ? " (needs API key)" : " (no key needed)"}` }))];
        const currentProviderLabel = providerOptions.find((o) => o.id === provider)?.label ?? provider;
        content.push(section([
            fieldLabel("Default provider", "Auto tries every configured keyed provider first, then the fallback order below."),
            UI.Box({
                modifier: M.fillMaxWidth().clickable(() => setShowProviderPicker(true)).padding({ horizontal: 16, vertical: 12 }),
            }, UI.Row({ fillMaxWidth: true, verticalAlignment: "center" }, [
                UI.Column({ weight: 1, spacing: 2 }, [
                    UI.Text({ text: currentProviderLabel, style: "bodyMedium", color: colors.onSurface }),
                ]),
                UI.Icon({ name: showProviderPicker ? "arrowDropUp" : "arrowDropDown", tint: colors.onSurfaceVariant, size: 20 }),
            ])),
            UI.DropdownMenu({
                expanded: showProviderPicker,
                onDismissRequest: () => setShowProviderPicker(false),
            }, providerOptions.map((option) => UI.Box({
                modifier: M.fillMaxWidth().clickable(() => { setProvider(option.id); setShowProviderPicker(false); }).padding({ horizontal: 16, vertical: 12 }),
            }, UI.Text({ text: option.label, style: "bodyMedium", color: colors.onSurface })))),
        ]));

        content.push(section([
            fieldLabel("API keys", "One key per provider. Leave blank to use the keyless engines. A key can also come from environment variables (TAVILY_API_KEY, BRAVE_API_KEY, SERPER_API_KEY, and the same names for the rest)."),
            ...snapshot.providers.filter((p) => p.kind === "keyed").map((p) => UI.Column({ spacing: 4 }, [
                UI.Text({ text: `${p.label} key`, style: "titleSmall", color: colors.onSurface }),
                UI.Text({ text: `${p.strength} Sign up: ${p.keyUrl}`, style: "bodySmall", color: colors.onSurfaceVariant }),
                UI.TextField({
                    value: keys[p.id] ?? "",
                    onValueChange: (value: string) => setKeys({ ...keys, [p.id]: value }),
                    placeholder: p.id === "marginalia" ? "Optional, shared \"public\" key is used when blank" : `Enter ${p.label} API key`,
                    singleLine: true,
                }),
            ])),
        ]));

        content.push(section([
            fieldLabel("Results and timeout", "How many results each search returns, and how long one engine gets before the next one is tried."),
            UI.TextField({ value: maxResults, onValueChange: setMaxResults, placeholder: "10", singleLine: true, label: "Default results (1-50)" }),
            UI.TextField({ value: timeoutSeconds, onValueChange: setTimeoutSeconds, placeholder: "10", singleLine: true, label: "Timeout per engine (seconds, 1-60)" }),
        ]));

        content.push(section([
            fieldLabel("Safe search, region, language, freshness", "Safe search: off, moderate, or strict. Region: country code such as us. Language: code such as en. Freshness: empty, day, week, month, or year."),
            UI.TextField({ value: safeSearch, onValueChange: setSafeSearch, placeholder: "moderate", singleLine: true, label: "Safe search" }),
            UI.TextField({ value: region, onValueChange: setRegion, placeholder: "us", singleLine: true, label: "Region" }),
            UI.TextField({ value: language, onValueChange: setLanguage, placeholder: "en", singleLine: true, label: "Language" }),
            UI.TextField({ value: freshness, onValueChange: setFreshness, placeholder: "", singleLine: true, label: "Default freshness" }),
        ]));

        content.push(section([
            fieldLabel("Fallback order", "Keyless engines tried in order after the keyed providers. Comma-separated provider ids: duckduckgo, bing, brave, google, baidu, sogou, quark."),
            UI.TextField({ value: fallbackOrder, onValueChange: setFallbackOrder, placeholder: "duckduckgo, bing, brave, google", singleLine: true }),
        ]));

        content.push(section([
            toggleRow("Cache results", "Repeat queries reuse cached results instead of searching again.", cacheEnabled, setCacheEnabled),
            UI.TextField({ value: cacheTtlMinutes, onValueChange: setCacheTtlMinutes, placeholder: "10", singleLine: true, label: "Cache lifetime (minutes)" }),
            UI.Divider({ color: colors.outlineVariant }),
            toggleRow("Deep Research", "Allow deep_search to run multi-query research. When off, deep_search tells the model to use web_search instead.", deepResearchEnabled, setDeepResearchEnabled),
            UI.Divider({ color: colors.outlineVariant }),
            toggleRow("Include page text", "Exa and Tavily also return full page text with results, so pages do not need a second fetch.", includeRawContent, setIncludeRawContent),
        ]));

        content.push(UI.FlowRow({ fillMaxWidth: true, spacing: 12, runSpacing: 6, itemVerticalAlignment: "center" }, [
            UI.Button({ enabled: !busy, onClick: () => void request("save") },
                UI.Text({ text: activeAction === "save" ? "Saving…" : "Save settings", inheritStyle: true })),
            UI.OutlinedButton({ enabled: !busy, onClick: () => void request("read") },
                UI.Text({ text: "Reload", inheritStyle: true })),
        ]));
    }

    if (notice) content.push(UI.Text({ text: notice, style: "bodySmall", color: colors.onSurfaceVariant }));
    if (requestError) {
        content.push(UI.Text({ text: requestError, style: "bodyMedium", color: colors.error }));
        content.push(UI.OutlinedButton({ onClick: () => void request("read") },
            UI.Text({ text: "Reload", inheritStyle: true })));
    }

    return UI.ScrollArea({ key: "web-search-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true },
        UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) },
            UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
