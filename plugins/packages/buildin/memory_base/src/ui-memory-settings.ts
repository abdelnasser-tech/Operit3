import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { MemorySettings, MemorySearchConfig, MemoryChatListing, MemoryAutoSaveStatus, MemoryRebuildProgress, MemorySearchDebug } from "./model";
import type { MemoryTarget } from "./ui-memory-workspace";
import { assertMemorySettings, assertSearchConfig, MEMORY_REBUILD_WINDOW_RANGE } from "./validation";
import { nativeUi, uiDate, uiNumber, uiRequest, uiState } from "./ui-controls";

interface SettingsState {
  settings: MemorySettings | null; config: MemorySearchConfig | null; listing: MemoryChatListing | null;
  queue: MemoryAutoSaveStatus | null; progress: MemoryRebuildProgress | null;
  tab: string; busy: boolean; error: string; statusError: string; notice: string;
  numbers: Record<string, string>; query: string; threshold: string; result: MemorySearchDebug | null;
  selected: string[]; from: string; to: string; clearFailed: boolean;
}

/** Edits owner-scoped settings and controls durable jobs without a browser form. */
export function renderMemorySettings(ctx: ComposeDslContext, target: MemoryTarget, close: () => void, key: string): ComposeNode {
  const { state, live, update } = uiState<SettingsState>(ctx, key, { settings: null, config: null, listing: null, queue: null, progress: null, tab: "automatic", busy: false, error: "", statusError: "", notice: "", numbers: {}, query: "", threshold: "0", result: null, selected: [], from: "", to: "", clearFailed: false });
  const ui = nativeUi(ctx, !state.busy), ownerKey = target.ownerKey;
  const alive = ctx.useRef(key + ":alive", true);
  /** Reads status without replacing active settings drafts or stealing field focus. */
  async function status(): Promise<void> {
    const [queue, progress] = await Promise.all([uiRequest({ action: "readMemoryAutoSaveStatus", ownerKey }), uiRequest({ action: "readMemoryRebuildProgress", ownerKey })]);
    if (alive.current) update({ queue, progress, statusError: "" });
  }
  /** Serializes mutations while retaining explicit errors and all unsaved inputs. */
  async function act(operation: () => Promise<void>): Promise<void> {
    if (live.current.busy || !alive.current) return;
    update({ busy: true, error: "", notice: "" });
    try { await operation(); } catch (error) { if (alive.current) update({ error: String(error) }); }
    finally { if (alive.current) update({ busy: false }); }
  }
  /** Loads complete settings before enabling saves; read failures never create defaults. */
  async function load(): Promise<void> {
    await act(async () => {
      const [settings, config, listing, queue, progress] = await Promise.all([
        uiRequest({ action: "readMemorySettings", ownerKey }), uiRequest({ action: "readMemorySearchConfig", ownerKey }), uiRequest({ action: "listMemoryChats", ownerKey }), uiRequest({ action: "readMemoryAutoSaveStatus", ownerKey }), uiRequest({ action: "readMemoryRebuildProgress", ownerKey }),
      ]);
      assertMemorySettings(settings); assertSearchConfig(config);
      if (!alive.current) return;
      update({ settings, config, listing, queue, progress, numbers: {
        interval: String(settings.autoSaveIntervalMinutes), embeddingBatch: String(settings.cloudEmbeddingBatchSize), rebuildWindow: String(settings.rebuildWindowMessageCount),
        keywordWeight: String(config.keywordWeight), tagWeight: String(config.tagWeight), vectorWeight: String(config.vectorWeight), edgeWeight: String(config.edgeWeight),
      } });
    });
  }
  ctx.useEffect(key + ":poll", () => {
    alive.current = true;
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    /** Polls only while this exact settings page remains composed. */
    async function tick(): Promise<void> {
      try { if (!stopped && !live.current.busy && live.current.settings !== null) await status(); }
      catch (error) { if (!stopped) update({ statusError: "Failed to read status: " + String(error) }); }
      finally { if (!stopped) timer = setTimeout(tick, 3000); }
    }
    timer = setTimeout(tick, 3000);
    return () => { stopped = true; alive.current = false; clearTimeout(timer); };
  }, []);
  /** Patches only an authoritative settings draft that has finished loading. */
  function settingsChange(patch: Partial<MemorySettings>): void { if (live.current.settings !== null && !live.current.busy) update({ settings: { ...live.current.settings, ...patch } }); }
  /** Preserves numeric text until a validated search or save is submitted. */
  function numberChange(name: string, value: string): void { update({ numbers: { ...live.current.numbers, [name]: value } }); }
  /** Validates all configured search weights using the existing domain contract. */
  function configDraft(): MemorySearchConfig {
    if (live.current.config === null) throw new Error("Retrieval settings have not loaded yet");
    const draft = { ...live.current.config };
    for (const name of ["keywordWeight", "tagWeight", "vectorWeight", "edgeWeight"] as const) draft[name] = uiNumber(live.current.numbers[name], name, 0);
    assertSearchConfig(draft); return draft;
  }
  /** Uses the same validated window value for settings saves and rebuild submissions. */
  function rebuildWindow(): number {
    return uiNumber(live.current.numbers.rebuildWindow, "Window message count", MEMORY_REBUILD_WINDOW_RANGE.min, MEMORY_REBUILD_WINDOW_RANGE.max, true);
  }
  /** Saves settings and search configuration through the existing atomic owner operation. */
  async function save(): Promise<void> {
    await act(async () => {
      if (live.current.settings === null) throw new Error("Memory settings have not loaded yet");
      const settings = {
        ...live.current.settings,
        autoSaveIntervalMinutes: uiNumber(live.current.numbers.interval, "Check interval", 1, 30, true),
        cloudEmbeddingBatchSize: uiNumber(live.current.numbers.embeddingBatch, "Embedding items per batch", 1, Number.MAX_SAFE_INTEGER, true),
        rebuildWindowMessageCount: rebuildWindow(),
      }, config = configDraft();
      assertMemorySettings(settings);
      const result = await uiRequest({ action: "writeMemoryOwnerSettings", ownerKey, settings, config });
      if (alive.current) update({ settings: result.settings, config: result.config, notice: "Settings saved" });
      await status();
    });
  }
  const children: ComposeNode[] = [ui.text("Memory library: " + target.name)];
  if (state.error !== "") children.push(ctx.UI.Text({ key: "memory-settings-error", text: state.error, color: ctx.MaterialTheme.colorScheme.error }));
  if (state.statusError !== "") children.push(ui.text(state.statusError));
  if (state.notice !== "") children.push(ui.text(state.notice));
  const settings = state.settings, config = state.config;
  if (settings === null || config === null || state.listing === null) children.push(ui.text(state.busy ? "Loading memory settings…" : "Memory settings have not loaded yet"), ui.button("memory-settings-retry", "Retry", load));
  else {

    if (state.listing.missingChatIds.length > 0) children.push(ui.text(`Detected ${state.listing.missingChatIds.length} stale chat bindings; auto extraction and history rebuild will skip them.`), ui.button("memory-prune-bindings", "Clean up stale bindings", () => act(async () => { const result = await uiRequest({ action: "pruneMissingChatBindings", ownerKey }); const listing = await uiRequest({ action: "listMemoryChats", ownerKey }); if (alive.current) update({ listing, notice: `Cleaned up ${result.removedChatIds.length} chat bindings and ${result.removedCandidateIds.length} extraction candidates` }); })));
    if (state.tab === "automatic") {
      const queue = state.queue;
      if (queue !== null) {
        children.push(ui.text(`Pending ${queue.pendingCandidates} / ${queue.pendingChats} chats · Processing ${queue.processingCandidates} · Failed ${queue.failedCandidates}`), ui.text(queue.nextRunAtMs === 0 ? "Next check not scheduled yet" : `Next check: in about ${queue.minutesUntilNextRun} minutes`));
        if (queue.lastError !== "") children.push(ui.text("Extraction failed: " + queue.lastError));
        if (queue.failedCandidates > 0) children.push(ui.actions([
          ui.button("memory-retry-failed", "Retry failed candidates", () => act(async () => { const result = await uiRequest({ action: "retryFailedCandidates", ownerKey }); if (alive.current) update({ notice: `Re-queued ${result.retried} failed candidates` }); await status(); })),
          ui.button("memory-clear-failed", state.clearFailed ? "Confirm clearing failed records" : "Clear failed records", () => state.clearFailed ? act(async () => { const result = await uiRequest({ action: "clearFailedCandidates", ownerKey }); if (alive.current) update({ clearFailed: false, notice: `Cleared ${result.cleared} failed records` }); await status(); }) : update({ clearFailed: true })),
          ...(state.clearFailed ? [ui.button("memory-clear-failed-cancel", "Cancel clearing", () => update({ clearFailed: false }))] : []),
        ]));
      }
      children.push(ui.text("Auto extraction starts once at least 5 candidates have accumulated; clearing failed records will not delete existing memories."), ui.field("memory-interval", "Check interval (1–30 minutes)", state.numbers.interval, value => numberChange("interval", value)), ui.field("memory-extraction-rules", "Custom memory extraction rules", settings.memoryExtractionCustomRules, memoryExtractionCustomRules => settingsChange({ memoryExtractionCustomRules }), 5), ui.toggle("memory-profile-auto", "Auto-update USER.md", settings.profileAutoUpdateEnabled, profileAutoUpdateEnabled => settingsChange({ profileAutoUpdateEnabled })), ui.toggle("memory-profile-locked", "Lock USER.md, block model overwrites", settings.profileAutoUpdateLocked, profileAutoUpdateLocked => settingsChange({ profileAutoUpdateLocked })));
    } else if (state.tab === "search") {
      children.push(ui.text("Score mode reweights retrieval before the weights below apply. Balanced keeps them as set, keyword first boosts keyword and tag matches, semantic first boosts vector matches."), ui.choices("memory-score-mode", "Score mode", config.scoreMode, [{ id: "BALANCED", label: "Balanced" }, { id: "KEYWORD_FIRST", label: "Keyword first" }, { id: "SEMANTIC_FIRST", label: "Semantic first" }], scoreMode => { if (live.current.config !== null && !live.current.busy) update({ config: { ...live.current.config, scoreMode: scoreMode as MemorySearchConfig["scoreMode"] } }); }));
      for (const [name, label] of [["keywordWeight", "Keyword weight"], ["tagWeight", "Tag weight"], ["vectorWeight", "Vector weight"], ["edgeWeight", "Link weight"]] as const) children.push(ui.field("memory-" + name, label, state.numbers[name], value => numberChange(name, value)));
      children.push(ui.toggle("memory-embedding", "Cloud embedding", settings.cloudEmbeddingEnabled, cloudEmbeddingEnabled => settingsChange({ cloudEmbeddingEnabled })));
      if (settings.cloudEmbeddingEnabled) children.push(
        ui.text("Search text and memory text are sent to the configured service. After changing the service URL, model, key, or batch size, save first and then rebuild. Batch size should not exceed the provider’s per-request limit."),
        ui.field("memory-embedding-endpoint", "Embedding request URL", settings.cloudEmbeddingEndpoint, cloudEmbeddingEndpoint => settingsChange({ cloudEmbeddingEndpoint })),
        ui.field("memory-embedding-model", "Embedding model", settings.cloudEmbeddingModel, cloudEmbeddingModel => settingsChange({ cloudEmbeddingModel })),
        ui.field("memory-embedding-batch", "Embedding items per batch", state.numbers.embeddingBatch, value => numberChange("embeddingBatch", value)),
        ctx.UI.TextField({ key: "memory-embedding-key", label: "API Key", value: settings.cloudEmbeddingApiKey, enabled: !state.busy, isPassword: true, fillMaxWidth: true, onValueChange: cloudEmbeddingApiKey => settingsChange({ cloudEmbeddingApiKey }) }),
        ui.button("memory-embedding-rebuild", "Rebuild embeddings with saved settings", () => act(async () => {
          const count = await uiRequest({ action: "rebuildMemoryEmbeddings", ownerKey });
          if (alive.current) update({ notice: `Rebuilt embeddings for ${count} memories` });
        })),
      );
      children.push(ui.text("Retrieval debug", true), ui.field("memory-debug-query", "Query", state.query, query => update({ query })), ui.field("memory-debug-threshold", "Relevance threshold (0–1)", state.threshold, threshold => update({ threshold })), ui.text("Runs a real retrieval with the current weights without saving them; vector retrieval uses the saved service config."), ui.button("memory-debug-search", "Search with current weights", () => act(async () => { const result = await uiRequest({ action: "searchMemoryDebug", ownerKey, query: live.current.query, config: configDraft(), relevanceThreshold: uiNumber(live.current.threshold, "Relevance threshold", 0, 1) }); if (alive.current) update({ result }); })));
      if (state.result !== null) { children.push(ui.text(`Scope ${state.result.memoriesInScopeCount} · Hits ${state.result.candidates.filter(hit => hit.passedThreshold).length}`)); for (const hit of state.result.candidates) children.push(ui.card("memory-hit:" + hit.memory.uuid, hit.memory.title, `Total ${hit.score.toFixed(4)} · ${hit.passedThreshold ? "Hit" : "Below threshold"}\nKeywords ${hit.keywordScore.toFixed(4)} · Tags ${hit.tagScore.toFixed(4)} · Vector ${hit.vectorScore.toFixed(4)} · Links ${hit.edgeScore.toFixed(4)}`, [])); }
    } else {
      const progress = state.progress, running = progress !== null && (progress.status === "preparing" || progress.status === "running");
      children.push(ui.text("Rebuild memories from chat history: appends or updates, keeping existing memories. Closing this page will not stop the background task."), ui.field("memory-rebuild-window", "Window message count (8–48)", state.numbers.rebuildWindow, value => numberChange("rebuildWindow", value)), ui.field("memory-rebuild-from", "Start date (YYYY-MM-DD, optional)", state.from, from => update({ from })), ui.field("memory-rebuild-to", "End date (YYYY-MM-DD, optional)", state.to, to => update({ to })));
      for (const chat of state.listing.chats) children.push(ctx.UI.Row({ key: "memory-rebuild-chat:" + chat.id, fillMaxWidth: true, spacing: 8, verticalAlignment: "center" }, [ctx.UI.Checkbox({ key: "memory-rebuild-check:" + chat.id, checked: state.selected.includes(chat.id), enabled: !state.busy && !running, onCheckedChange: checked => update({ selected: checked ? [...new Set([...live.current.selected, chat.id])] : live.current.selected.filter(id => id !== chat.id) }) }), ctx.UI.Column({ weight: 1, spacing: 4 }, [ui.text(chat.title), ui.text(`${chat.messageCount} messages`)])]));
      if (state.listing.chats.length === 0) children.push(ui.text("No chats bound to this memory library yet"));
      children.push(ui.actions([ui.button("memory-rebuild-start", "Start rebuild", () => act(async () => { const value = live.current, fromInclusive = uiDate(value.from, false), toInclusive = uiDate(value.to, true); if (fromInclusive !== null && toInclusive !== null && fromInclusive > toInclusive) throw new Error("Start date cannot be later than end date"); const result = await uiRequest({ action: "startMemoryRebuild", ownerKey, rebuild: { chatIds: [...value.selected], windowMessageCount: rebuildWindow(), fromInclusive, toInclusive } }); if (alive.current) update({ progress: result, notice: "Background rebuild task submitted" }); }), !running && state.selected.length > 0), ui.button("memory-rebuild-cancel", "Cancel rebuild", () => act(async () => { const progress = await uiRequest({ action: "cancelMemoryRebuild", ownerKey }); if (alive.current) update({ progress }); }), running), ui.button("memory-status-refresh", "Refresh status", () => act(status))]));
      if (progress !== null) { const labels: Record<string, string> = { idle: "Not started", preparing: "Preparing", running: "Rebuilding", completed: "Completed", cancelled: "Cancelled", failed: "Failed" }; children.push(ui.text(`${labels[progress.status] ?? progress.status} · Chats ${progress.completedChats}/${progress.totalChats} · Windows ${progress.completedWindows}/${progress.totalWindows} · Failed ${progress.failedWindows}`), ui.text(`Processed ${progress.processedSourceMessages}/${progress.totalSourceMessages} source messages · ${progress.currentChatTitle}`)); if (progress.lastError !== "") children.push(ui.text(progress.lastError)); }
    }

  }
  const tabs = [{ id: "automatic", label: "Auto extraction" }, { id: "search", label: "Retrieval" }, { id: "rebuild", label: "History rebuild" }];
  return ui.dialog("memory-settings-root", target.name + " · Memory settings", ctx.UI.Column({ fillMaxSize: true }, [
    ctx.UI.PrimaryTabRow({ key: "memory-settings-tabs", fillMaxWidth: true, selectedTabIndex: tabs.findIndex(tab => tab.id === state.tab), tabs: tabs.map(tab => ctx.UI.Tab({ key: "memory-settings-tabs:" + tab.id, selected: state.tab === tab.id, enabled: !state.busy, onClick: () => update({ tab: tab.id }) }, ctx.UI.Text({ text: tab.label, style: "titleSmall" }))) }),
    ui.list("memory-settings-body", children),
  ]), [ui.button("memory-settings-back", "Close", close), ...(settings !== null && config !== null && state.listing !== null ? [ui.primary("memory-settings-save", "Save", save)] : [])], close, "large", load);
}
