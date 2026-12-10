"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = Settings;
/** Settings screen: every Model Compare option is exposed, none is hidden. */
function Settings(ctx) {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [priceSource, setPriceSource] = ctx.useState("price-source", "auto");
    const [defaultSort, setDefaultSort] = ctx.useState("default-sort", "price");
    const [sortDescending, setSortDescending] = ctx.useState("sort-descending", false);
    const [defaultInputTokens, setDefaultInputTokens] = ctx.useState("default-input-tokens", "2000");
    const [defaultOutputTokens, setDefaultOutputTokens] = ctx.useState("default-output-tokens", "800");
    const [defaultCachedInputTokens, setDefaultCachedInputTokens] = ctx.useState("default-cached-input-tokens", "0");
    const [tasksPerMonth, setTasksPerMonth] = ctx.useState("tasks-per-month", "100");
    const [cacheTtlHours, setCacheTtlHours] = ctx.useState("cache-ttl-hours", "24");
    const [defaultLimit, setDefaultLimit] = ctx.useState("default-limit", "50");
    const [compareModels, setCompareModels] = ctx.useState("compare-models", "");
    const [leaderSynthesis, setLeaderSynthesis] = ctx.useState("leader-synthesis", true);
    const [useFunctionBindings, setUseFunctionBindings] = ctx.useState("use-function-bindings", false);
    const [includeCostsInCompare, setIncludeCostsInCompare] = ctx.useState("include-costs", true);
    const [synthesisMaxChars, setSynthesisMaxChars] = ctx.useState("synthesis-max-chars", "8000");
    const [includeFreeModels, setIncludeFreeModels] = ctx.useState("include-free-models", true);
    const [snapshot, setSnapshot] = ctx.useState("snapshot", null);
    const [activeAction, setActiveAction] = ctx.useState("active-action", null);
    const [notice, setNotice] = ctx.useState("notice", "");
    const [requestError, setRequestError] = ctx.useState("request-error", "");
    const busy = activeAction !== null;
    /** Loads or saves the settings through the plugin's main runtime. */
    async function request(action) {
        if (busy)
            return;
        setActiveAction(action);
        setNotice("");
        setRequestError("");
        try {
            const result = await ToolPkg.ipc.call("model_compare.settings", {
                action,
                priceSource,
                defaultSort,
                sortDescending,
                defaultInputTokens: parseInt(defaultInputTokens, 10),
                defaultOutputTokens: parseInt(defaultOutputTokens, 10),
                defaultCachedInputTokens: parseInt(defaultCachedInputTokens, 10),
                tasksPerMonth: parseInt(tasksPerMonth, 10),
                cacheTtlHours: parseInt(cacheTtlHours, 10),
                defaultLimit: parseInt(defaultLimit, 10),
                compareModels,
                leaderSynthesis,
                useFunctionBindings,
                includeCostsInCompare,
                synthesisMaxChars: parseInt(synthesisMaxChars, 10),
                includeFreeModels,
            }, { targetRuntime: "main" });
            if (action === "read") {
                setPriceSource(result.priceSource);
                setDefaultSort(result.defaultSort);
                setSortDescending(result.sortDescending);
                setDefaultInputTokens(String(result.defaultInputTokens));
                setDefaultOutputTokens(String(result.defaultOutputTokens));
                setDefaultCachedInputTokens(String(result.defaultCachedInputTokens));
                setTasksPerMonth(String(result.tasksPerMonth));
                setCacheTtlHours(String(result.cacheTtlHours));
                setDefaultLimit(String(result.defaultLimit));
                setCompareModels(result.compareModels);
                setLeaderSynthesis(result.leaderSynthesis);
                setUseFunctionBindings(result.useFunctionBindings);
                setIncludeCostsInCompare(result.includeCostsInCompare);
                setSynthesisMaxChars(String(result.synthesisMaxChars));
                setIncludeFreeModels(result.includeFreeModels);
            }
            setSnapshot(result);
            if (action === "save")
                setNotice("Settings saved.");
        }
        catch (error) {
            setRequestError(error instanceof Error ? error.message : String(error));
        }
        finally {
            setActiveAction(null);
        }
    }
    /** Loads the current configuration when the settings route opens. */
    function load() {
        void request("read");
        return () => { };
    }
    ctx.useEffect("load", load, []);
    /** Groups related controls on a themed surface. */
    function section(children) {
        return UI.Card({
            fillMaxWidth: true,
            containerColor: colors.surfaceContainerLow,
            shape: { cornerRadius: 14 },
            border: { color: colors.outlineVariant, width: 1 },
            elevation: 0,
        }, UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, children));
    }
    /** One labeled text field. */
    function textRow(key, title, help, value, onChange) {
        return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            UI.TextField({
                key,
                fillMaxWidth: true,
                value,
                onValueChange: onChange,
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
    /** One labeled choice row: one button per option, the active one filled. */
    function choiceRow(title, help, value, options, onChange) {
        return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
            UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
            UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            UI.Row({ fillMaxWidth: true, spacing: 8 }, options.map((option) => option === value
                ? UI.Button({ onClick: () => onChange(option) }, UI.Text({ text: option, color: colors.onPrimary }))
                : UI.OutlinedButton({ onClick: () => onChange(option) }, UI.Text({ text: option, inheritStyle: true })))),
        ]);
    }
    /** One labeled on/off row. */
    function toggleRow(title, help, checked, onChange) {
        return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
            UI.Column({ weight: 1, spacing: 4 }, [
                UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
                UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
            ]),
            UI.Switch({ checked, onCheckedChange: onChange }),
        ]);
    }
    const content = [
        UI.Text({
            text: "Model Compare lists model prices from keyless sources (llm-prices.com, Models.dev, OpenRouter, or your configured models) with a bundled offline fallback, estimates cost per task, and compares 2-5 models side by side with a Leader synthesis from the configured chat model. Prices are list prices: verify before spending. Intelligence and speed scores appear only when a source supplies them; Artificial Analysis and LMArena have no free JSON API and are not fetched. A ToolPkg cannot call an arbitrary configured model by id, so per-model answers are supplied by the caller or gathered through the distinct function-model bindings (CHAT, MEMORY, TRANSLATION, SUMMARY, GREP).",
            style: "bodyMedium",
            color: colors.onSurfaceVariant,
        }),
    ];
    if (snapshot !== null) {
        content.push(section([
            choiceRow("Price source", "auto tries llm-prices.com, then Models.dev, then OpenRouter, then your configured models, then the bundled fallback. No API key is used for any source.", priceSource, ["auto", "llm_prices", "models_dev", "openrouter", "configured"], (v) => setPriceSource(v)),
            choiceRow("Default sort", "Price sorts by blended cost per million (3 input to 1 output). Intelligence and speed fall back to price order when a source supplies no score.", defaultSort, ["price", "intelligence", "speed", "context", "name"], (v) => setDefaultSort(v)),
            toggleRow("Sort descending", "Flip the default sort order.", sortDescending, setSortDescending),
            textRow("default-input-tokens", "Default input tokens per task (1-1000000)", "Used for cost-per-task estimates when a call does not name its own token counts.", defaultInputTokens, setDefaultInputTokens),
            textRow("default-output-tokens", "Default output tokens per task (1-1000000)", "Used for cost-per-task estimates when a call does not name its own token counts.", defaultOutputTokens, setDefaultOutputTokens),
            textRow("default-cached-input-tokens", "Default cached input tokens per task (0-1000000)", "Subset of the input tokens priced at the cached rate when the provider publishes one.", defaultCachedInputTokens, setDefaultCachedInputTokens),
            textRow("tasks-per-month", "Tasks per month (1-100000)", "Used for monthly cost estimates.", tasksPerMonth, setTasksPerMonth),
            textRow("cache-ttl-hours", "Price cache lifetime in hours (0-720)", "0 disables the cache: every price list fetches fresh. Otherwise a fetched table is reused until it expires.", cacheTtlHours, setCacheTtlHours),
            textRow("default-limit", "Default rows listed (1-500)", "How many price rows list_model_prices returns when no limit is given.", defaultLimit, setDefaultLimit),
        ]), section([
            textRow("compare-models", "Default compare models", "Comma-separated, e.g. anthropic/claude-sonnet-5, openai/gpt-5. Used when compare_models does not name its own models.", compareModels, setCompareModels),
            toggleRow("Leader synthesis", "Merge the compared answers into one best answer with the configured chat model after each compare.", leaderSynthesis, setLeaderSynthesis),
            toggleRow("Function-binding compare", "When compare_models has no supplied answers, answer through the distinct function-model bindings (CHAT, MEMORY, TRANSLATION, SUMMARY, GREP) in parallel. Each answer is labeled by its function type; bind different models to different functions in Settings to compare different models.", useFunctionBindings, setUseFunctionBindings),
            toggleRow("Include costs in compares", "Show the estimated cost of each compared answer next to it.", includeCostsInCompare, setIncludeCostsInCompare),
            textRow("synthesis-max-chars", "Max characters sent to the Leader (500-32000)", "Compare answers are truncated to this many characters before the Leader synthesis.", synthesisMaxChars, setSynthesisMaxChars),
            toggleRow("Include free models", "Include $0 models in price lists.", includeFreeModels, setIncludeFreeModels),
        ]), UI.Button({
            modifier: M.fillMaxWidth(),
            enabled: !busy,
            onClick: () => { void request("save"); },
        }, UI.Text({ text: busy ? "Saving..." : "Save settings", color: colors.onPrimary })));
        if (notice)
            content.push(UI.Text({ text: notice, style: "bodyMedium", color: colors.primary }));
        if (requestError)
            content.push(UI.Text({ text: requestError, style: "bodyMedium", color: colors.error }));
    }
    return UI.ScrollArea({ key: "model-compare-settings-page", modifier: M.fillMaxSize(), thumbVisibility: true }, UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16, 16, 16, 24) }, UI.Column({ modifier: M.widthIn(0, 720).fillMaxWidth(), spacing: 16 }, content)));
}
