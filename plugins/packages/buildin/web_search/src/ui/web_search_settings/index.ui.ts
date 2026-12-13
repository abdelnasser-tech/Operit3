import type { ComposeDslContext, ComposeNode } from "../../../../../../types/v200/compose-dsl";
import type { KeyTestResult, WebSearchSettingsSnapshot } from "../../main";
import type { Freshness, SafeSearchLevel, WebSearchConfig } from "../../config";
import { DEEP_FUNCTION_TYPES, FRESHNESS_LABELS, FRESHNESS_VALUES, SAFE_SEARCH_LABELS, SAFE_SEARCH_LEVELS } from "../../config";

type SettingsAction = "read" | "save" | "test";

/** Readiness text, Harness WebSearchSettings: off / free / keys / shared / needs key. */
const READINESS_LABEL: Record<string, string> = {
  off: "Off",
  free: "Free, no key needed",
  keys: "Key set",
  shared: "Shared key",
  needs_key: "Needs a key",
};

/** Web Search settings: every option, no hidden defaults. Keys are stored locally, never logged, never shown in a test result. */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [snapshot, setSnapshot] = ctx.useState<WebSearchSettingsSnapshot | null>("snapshot", null);
    const [provider, setProvider] = ctx.useState("provider", "auto");
    const [showProviderPicker, setShowProviderPicker] = ctx.useState("show-provider-picker", false);
    const [keys, setKeys] = ctx.useState<Record<string, string>>("keys", {});
    const [disabled, setDisabled] = ctx.useState<string[]>("disabled-providers", []);
    const [maxResults, setMaxResults] = ctx.useState("max-results", "10");
    const [timeoutSeconds, setTimeoutSeconds] = ctx.useState("timeout-seconds", "10");
    const [safeSearch, setSafeSearch] = ctx.useState<SafeSearchLevel>("safe-search", "moderate");
    const [showSafeSearchPicker, setShowSafeSearchPicker] = ctx.useState("show-safe-search-picker", false);
    const [region, setRegion] = ctx.useState("region", "");
    const [language, setLanguage] = ctx.useState("language", "");
    const [freshness, setFreshness] = ctx.useState<Freshness>("freshness", "");
    const [showFreshnessPicker, setShowFreshnessPicker] = ctx.useState("show-freshness-picker", false);
    const [fallbackOrder, setFallbackOrder] = ctx.useState("fallback-order", "duckduckgo, bing, brave, google");
    const [cacheEnabled, setCacheEnabled] = ctx.useState("cache-enabled", true);
    const [cacheTtlMinutes, setCacheTtlMinutes] = ctx.useState("cache-ttl-minutes", "10");
    const [deepResearchEnabled, setDeepResearchEnabled] = ctx.useState("deep-research-enabled", true);
    const [includeRawContent, setIncludeRawContent] = ctx.useState("include-raw-content", false);
    const [deepMaxSubQueries, setDeepMaxSubQueries] = ctx.useState("deep-max-sub-queries", "6");
    const [deepResultsPerQuery, setDeepResultsPerQuery] = ctx.useState("deep-results-per-query", "8");
    const [deepMaxSources, setDeepMaxSources] = ctx.useState("deep-max-sources", "12");
    const [deepFetchTopSources, setDeepFetchTopSources] = ctx.useState("deep-fetch-top-sources", "6");
    const [deepMaxSourceChars, setDeepMaxSourceChars] = ctx.useState("deep-max-source-chars", "4000");
    const [deepRounds, setDeepRounds] = ctx.useState("deep-rounds", "2");
    const [deepPlanWithModel, setDeepPlanWithModel] = ctx.useState("deep-plan-with-model", true);
    const [deepSynthesize, setDeepSynthesize] = ctx.useState("deep-synthesize", true);
    const [deepFunctionType, setDeepFunctionType] = ctx.useState("deep-function-type", "CHAT");
    const [showDeepFunctionPicker, setShowDeepFunctionPicker] = ctx.useState("show-deep-function-picker", false);
    const [deepSaveReports, setDeepSaveReports] = ctx.useState("deep-save-reports", false);
    const [activeAction, setActiveAction] = ctx.useState<SettingsAction | null>("active-action", null);
    const [testingProvider, setTestingProvider] = ctx.useState<string | null>("testing-provider", null);
    const [testResults, setTestResults] = ctx.useState<Record<string, KeyTestResult>>("test-results", {});
    const [saveStatus, setSaveStatus] = ctx.useState<{ saved: boolean; message: string; keyWarnings: string[] } | null>("save-status", null);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [requestError, setRequestError] = ctx.useState("request-error", "");
    const busy = activeAction !== null;

    function applyConfig(config: WebSearchConfig): void {
        setProvider(config.provider);
        setKeys(config.keys);
        setDisabled(config.disabledProviders ?? []);
        setMaxResults(String(config.maxResults));
        setTimeoutSeconds(String(Math.round(config.timeoutMs / 1000)));
        // The value is always a lowercase id here: the picker only ever
        // writes one of the three ids, so "Off" can never be typed in and
        // silently coerced back to "moderate" again.
        setSafeSearch(config.safeSearch);
        setRegion(config.region);
        setLanguage(config.language);
        setFreshness(config.freshness);
        setFallbackOrder(config.fallbackOrder.join(", "));
        setCacheEnabled(config.cacheEnabled);
        setCacheTtlMinutes(String(Math.round(config.cacheTtlMs / 60000)));
        setDeepResearchEnabled(config.deepResearchEnabled);
        setIncludeRawContent(config.includeRawContent);
        setDeepMaxSubQueries(String(config.deepMaxSubQueries));
        setDeepResultsPerQuery(String(config.deepResultsPerQuery));
        setDeepMaxSources(String(config.deepMaxSources));
        setDeepFetchTopSources(String(config.deepFetchTopSources));
        setDeepMaxSourceChars(String(config.deepMaxSourceChars));
        setDeepRounds(String(config.deepRounds));
        setDeepPlanWithModel(config.deepPlanWithModel);
        setDeepSynthesize(config.deepSynthesize);
        setDeepFunctionType(config.deepFunctionType);
        setDeepSaveReports(config.deepSaveReports);
    }

    /** The full draft from the form, used by both Save and Test so a key can be tested before it is saved. */
    function buildDraft(): Partial<WebSearchConfig> {
        const parsedMax = parseInt(maxResults, 10);
        const parsedTimeout = parseInt(timeoutSeconds, 10);
        const parsedTtl = parseInt(cacheTtlMinutes, 10);
        const num = (value: string, fallback: number): number => {
            const parsed = parseInt(value, 10);
            return isNaN(parsed) ? fallback : parsed;
        };
        return {
            provider,
            keys,
            disabledProviders: disabled,
            maxResults: isNaN(parsedMax) ? 10 : parsedMax,
            timeoutMs: (isNaN(parsedTimeout) ? 10 : parsedTimeout) * 1000,
            safeSearch,
            region: region.trim(),
            language: language.trim(),
            freshness,
            fallbackOrder: fallbackOrder.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean),
            cacheEnabled,
            cacheTtlMs: (isNaN(parsedTtl) ? 10 : parsedTtl) * 60000,
            deepResearchEnabled,
            includeRawContent,
            deepMaxSubQueries: num(deepMaxSubQueries, 6),
            deepResultsPerQuery: num(deepResultsPerQuery, 8),
            deepMaxSources: num(deepMaxSources, 12),
            deepFetchTopSources: num(deepFetchTopSources, 6),
            deepMaxSourceChars: num(deepMaxSourceChars, 4000),
            deepRounds: num(deepRounds, 2),
            deepPlanWithModel,
            deepSynthesize,
            deepFunctionType: deepFunctionType as WebSearchConfig["deepFunctionType"],
            deepSaveReports,
        };
    }

    async function request(action: SettingsAction, testProvider?: string): Promise<void> {
        if (busy) return;
        setActiveAction(action);
        if (action === "test" && testProvider) setTestingProvider(testProvider);
        setNotice("");
        setRequestError("");
        try {
            const payload: { action: SettingsAction; config?: Partial<WebSearchConfig>; provider?: string } = { action };
            if (action === "save" || action === "test") payload.config = buildDraft();
            if (action === "test") payload.provider = testProvider;
            const result = await ToolPkg.ipc.call<typeof payload, WebSearchSettingsSnapshot>("web_search.settings", payload, { targetRuntime: "main" });
            setSnapshot(result);
            if (action === "read") applyConfig(result.config);
            if (action === "save") {
                applyConfig(result.config);
                setSaveStatus(result.saveStatus ?? { saved: true, message: "Web search settings saved.", keyWarnings: [] });
                setNotice(result.saveStatus?.message ?? "Web search settings saved.");
            }
            if (action === "test" && result.test) {
                setTestResults({ ...testResults, [result.test.providerId]: result.test });
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            setRequestError(message);
            if (action === "save") setSaveStatus({ saved: false, message: `Save failed: ${message}`, keyWarnings: [] });
        } finally {
            setActiveAction(null);
            setTestingProvider(null);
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

    /** A picker row, same pattern as the provider picker above it. */
    function pickerRow(currentLabel: string, expanded: boolean, onToggle: () => void, onDismiss: () => void, options: { id: string; label: string }[], onPick: (id: string) => void): ComposeNode {
        return UI.Column({ spacing: 0 }, [
            UI.Box({
                modifier: M.fillMaxWidth().clickable(onToggle).padding({ horizontal: 16, vertical: 12 }),
            }, UI.Row({ fillMaxWidth: true, verticalAlignment: "center" }, [
                UI.Column({ weight: 1, spacing: 2 }, [
                    UI.Text({ text: currentLabel, style: "bodyMedium", color: colors.onSurface }),
                ]),
                UI.Icon({ name: expanded ? "arrowDropUp" : "arrowDropDown", tint: colors.onSurfaceVariant, size: 20 }),
            ])),
            UI.DropdownMenu({
                expanded,
                onDismissRequest: onDismiss,
            }, options.map((option) => UI.Box({
                modifier: M.fillMaxWidth().clickable(() => { onPick(option.id); onDismiss(); }).padding({ horizontal: 16, vertical: 12 }),
            }, UI.Text({ text: option.label, style: "bodyMedium", color: colors.onSurface })))),
        ]);
    }

    function testResultLine(result: KeyTestResult): ComposeNode {
        const text = result.ok
            ? `${result.label} works: ${result.resultCount} result${result.resultCount === 1 ? "" : "s"} in ${result.latencyMs} ms (via ${result.via.join(", ") || result.providerId}).`
            : `${result.label} failed: ${result.error ?? "Key check failed."}`;
        return UI.Text({ text, style: "bodySmall", color: result.ok ? colors.primary : colors.error });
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
        // Harness overview: how many providers search can use right now, and which ones.
        const ready = snapshot.providers.filter((p) => {
            const r = snapshot.readiness[p.id];
            return r === "free" || r === "keys" || r === "shared";
        });
        content.push(section([
            UI.Text({ text: ready.length === 0 ? "No search providers ready" : `${ready.length} search provider${ready.length === 1 ? "" : "s"} ready`, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: ready.length === 0 ? "Turn a provider on below, or add an API key, to enable web search." : ready.map((p) => p.label).join(", "), style: "bodySmall", color: colors.onSurfaceVariant }),
            UI.Text({ text: "Auto tries every ready keyed provider first, in Harness order, then the fallback order below.", style: "bodySmall", color: colors.onSurfaceVariant }),
        ]));

        const providerOptions = [{ id: "auto", label: "Auto (keyed providers first, then fallback order)" },
            ...snapshot.providers.map((p) => ({ id: p.id, label: `${p.label}${p.kind === "keyed" ? " (needs API key)" : " (no key needed)"}` }))];
        const currentProviderLabel = providerOptions.find((o) => o.id === provider)?.label ?? provider;
        content.push(section([
            fieldLabel("Default provider", "Auto tries every configured keyed provider first, then the fallback order below."),
            pickerRow(currentProviderLabel, showProviderPicker, () => setShowProviderPicker(true), () => setShowProviderPicker(false),
                providerOptions, (id) => setProvider(id)),
        ]));

        // Harness groups: Free (keyless + shared-key), Engines, AI.
        const groups: { title: string; ids: string[] }[] = [
            { title: "Free", ids: snapshot.providers.filter((p) => p.group === "free").map((p) => p.id) },
            { title: "Engines", ids: snapshot.providers.filter((p) => p.group === "engine").map((p) => p.id) },
            { title: "AI search", ids: snapshot.providers.filter((p) => p.group === "ai").map((p) => p.id) },
        ];
        for (const group of groups) {
            if (group.ids.length === 0) continue;
            content.push(section([
                fieldLabel(group.title, group.title === "Free" ? "No key needed. Marginalia also works with the shared \"public\" key." : group.title === "Engines" ? "General web indexes." : "Agent-oriented search APIs."),
                ...group.ids.map((id) => {
                    const p = snapshot.providers.find((item) => item.id === id);
                    if (!p) return UI.Text({ text: id, style: "bodySmall", color: colors.onSurfaceVariant });
                    const isOn = !disabled.includes(id);
                    const readiness = snapshot.readiness[id] ?? "needs_key";
                    const rows: ComposeNode[] = [
                        UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
                            UI.Column({ weight: 1, spacing: 4 }, [
                                UI.Text({ text: p.label, style: "titleMedium", color: colors.onSurface }),
                                UI.Text({ text: `${READINESS_LABEL[readiness] ?? readiness} · ${p.strength}`, style: "bodySmall", color: colors.onSurfaceVariant }),
                            ]),
                            UI.Switch({ checked: isOn, onCheckedChange: (value: boolean) => setDisabled(value ? disabled.filter((d) => d !== id) : [...disabled, id]) }),
                        ]),
                    ];
                    if (p.kind === "keyed") {
                        rows.push(UI.TextField({
                            value: keys[p.id] ?? "",
                            onValueChange: (value: string) => setKeys({ ...keys, [p.id]: value }),
                            placeholder: p.id === "marginalia" ? "Optional, shared \"public\" key is used when blank" : `Enter ${p.label} API key`,
                            singleLine: true,
                        }));
                        rows.push(UI.Text({ text: `Sign up: ${p.keyUrl}`, style: "bodySmall", color: colors.onSurfaceVariant }));
                        rows.push(UI.OutlinedButton({ enabled: !busy, onClick: () => void request("test", p.id) },
                            UI.Text({ text: testingProvider === p.id ? "Testing…" : `Test ${p.label} key`, inheritStyle: true })));
                        const result = testResults[p.id];
                        if (result) rows.push(testResultLine(result));
                    } else {
                        rows.push(UI.OutlinedButton({ enabled: !busy, onClick: () => void request("test", p.id) },
                            UI.Text({ text: testingProvider === p.id ? "Testing…" : `Test ${p.label}`, inheritStyle: true })));
                        const result = testResults[p.id];
                        if (result) rows.push(testResultLine(result));
                    }
                    return UI.Column({ spacing: 6 }, rows);
                }),
            ]));
        }

        content.push(section([
            fieldLabel("Results and timeout", "How many results each search returns, and how long one engine gets before the next one is tried. Results: 1 or more, no upper limit, default 10. Timeout: 1 second or more, no upper limit, default 10."),
            UI.TextField({ value: maxResults, onValueChange: setMaxResults, placeholder: "10", singleLine: true, label: "Default results (1 or more)" }),
            UI.TextField({ value: timeoutSeconds, onValueChange: setTimeoutSeconds, placeholder: "10", singleLine: true, label: "Timeout per engine (seconds, 1 or more)" }),
        ]));

        content.push(section([
            fieldLabel("Safe search, region, language, freshness", "Safe search is a picker now, Off, Moderate, or Strict, so a typed value can never be silently changed on save. Region: country code such as us. Language: code such as en. Freshness: any time, past day, week, month, or year."),
            pickerRow(SAFE_SEARCH_LABELS[safeSearch], showSafeSearchPicker, () => setShowSafeSearchPicker(true), () => setShowSafeSearchPicker(false),
                SAFE_SEARCH_LEVELS.map((level) => ({ id: level, label: SAFE_SEARCH_LABELS[level] })),
                (id) => setSafeSearch(id as SafeSearchLevel)),
            UI.TextField({ value: region, onValueChange: setRegion, placeholder: "us", singleLine: true, label: "Region" }),
            UI.TextField({ value: language, onValueChange: setLanguage, placeholder: "en", singleLine: true, label: "Language" }),
            pickerRow(FRESHNESS_LABELS[freshness], showFreshnessPicker, () => setShowFreshnessPicker(true), () => setShowFreshnessPicker(false),
                FRESHNESS_VALUES.map((value) => ({ id: value, label: FRESHNESS_LABELS[value] })),
                (id) => setFreshness(id as Freshness)),
        ]));

        content.push(section([
            fieldLabel("Fallback order", "Keyless engines tried in order after the keyed providers. Comma-separated provider ids: duckduckgo, bing, brave, google, baidu, sogou, quark. Duplicates are removed, unknown ids are dropped."),
            UI.TextField({ value: fallbackOrder, onValueChange: setFallbackOrder, placeholder: "duckduckgo, bing, brave, google", singleLine: true }),
        ]));

        content.push(section([
            toggleRow("Cache results", "Repeat queries reuse cached results instead of searching again. The cache key includes safe search, region, language, and include page text, so changing a setting never returns stale results.", cacheEnabled, setCacheEnabled),
            UI.TextField({ value: cacheTtlMinutes, onValueChange: setCacheTtlMinutes, placeholder: "10", singleLine: true, label: "Cache lifetime (minutes)" }),
            UI.Divider({ color: colors.outlineVariant }),
            toggleRow("Deep Research", "Allow deep_search and deep_research to run multi-query research. When off, both tell the model to use web_search instead.", deepResearchEnabled, setDeepResearchEnabled),
            UI.Divider({ color: colors.outlineVariant }),
            toggleRow("Include page text", "Exa and Tavily also return full page text with results, so pages do not need a second fetch.", includeRawContent, setIncludeRawContent),
        ]));

        content.push(section([
            fieldLabel("Deep research (deepsearching)", "deep_research plans sub-queries, searches them, ranks sources, fetches the top pages, runs follow-up rounds from the gaps, then writes a synthesis citing sources as [n]. Every value here can also be overridden per call. Ranges: every value is 1 or more with no upper limit, except fetch top which may be 0 for snippets only."),
            UI.TextField({ value: deepMaxSubQueries, onValueChange: setDeepMaxSubQueries, placeholder: "6", singleLine: true, label: "Sub-queries per round (1 or more)" }),
            UI.TextField({ value: deepResultsPerQuery, onValueChange: setDeepResultsPerQuery, placeholder: "8", singleLine: true, label: "Results per query (1 or more)" }),
            UI.TextField({ value: deepMaxSources, onValueChange: setDeepMaxSources, placeholder: "12", singleLine: true, label: "Sources kept (1 or more)" }),
            UI.TextField({ value: deepFetchTopSources, onValueChange: setDeepFetchTopSources, placeholder: "6", singleLine: true, label: "Fetch full text for top sources (0 or more)" }),
            UI.TextField({ value: deepMaxSourceChars, onValueChange: setDeepMaxSourceChars, placeholder: "4000", singleLine: true, label: "Characters kept per source (1 or more)" }),
            UI.TextField({ value: deepRounds, onValueChange: setDeepRounds, placeholder: "2", singleLine: true, label: "Search rounds (1 or more)" }),
            UI.Divider({ color: colors.outlineVariant }),
            toggleRow("Plan with model", "Ask the model to write the sub-queries. Off, or a model failure, uses a fixed facet plan (evidence, latest, limitations, comparison, official documentation) and the report says so.", deepPlanWithModel, setDeepPlanWithModel),
            UI.Divider({ color: colors.outlineVariant }),
            toggleRow("Write synthesis", "Ask the model for a cited synthesis over the collected sources. Off, or a model failure, returns the evidence report only, nothing invented.", deepSynthesize, setDeepSynthesize),
            UI.Divider({ color: colors.outlineVariant }),
            fieldLabel("Planning and synthesis model", "Function binding from Functional Config. CHAT always exists. Pick SUMMARY or another binding to run research on a different configured model."),
            pickerRow(deepFunctionType, showDeepFunctionPicker, () => setShowDeepFunctionPicker(true), () => setShowDeepFunctionPicker(false),
                DEEP_FUNCTION_TYPES.map((id) => ({ id, label: id })),
                (id) => setDeepFunctionType(id)),
            UI.Divider({ color: colors.outlineVariant }),
            toggleRow("Save reports", "Save each deep research report as Markdown in the plugin config folder, under deep_research_reports. The report names its saved path.", deepSaveReports, setDeepSaveReports),
        ]));

        content.push(UI.FlowRow({ fillMaxWidth: true, spacing: 12, runSpacing: 6, itemVerticalAlignment: "center" }, [
            UI.Button({ enabled: !busy, onClick: () => void request("save") },
                UI.Text({ text: activeAction === "save" ? "Saving…" : "Save settings", inheritStyle: true })),
            UI.OutlinedButton({ enabled: !busy, onClick: () => void request("read") },
                UI.Text({ text: "Reload", inheritStyle: true })),
        ]));
    }

    if (saveStatus) {
        content.push(UI.Text({ text: saveStatus.saved ? `Saved: ${saveStatus.message}` : `Not saved: ${saveStatus.message}`, style: "bodySmall", color: saveStatus.saved ? colors.primary : colors.error }));
        for (const warning of saveStatus.keyWarnings) {
            content.push(UI.Text({ text: warning, style: "bodySmall", color: colors.error }));
        }
    } else if (notice) {
        content.push(UI.Text({ text: notice, style: "bodySmall", color: colors.onSurfaceVariant }));
    }
    if (requestError) {
        content.push(UI.Text({ text: requestError, style: "bodyMedium", color: colors.error }));
        content.push(UI.OutlinedButton({ onClick: () => void request("read") },
            UI.Text({ text: "Reload", inheritStyle: true })));
    }

    return UI.ScrollArea({ key: "web-search-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true },
        UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) },
            UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
