import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { Memory, MemoryGraphPage, MemoryLink, MemorySearchDebug } from "./model";
import { nativeUi, readUiJson, uiNumber, uiRequest, uiState } from "./ui-controls";
import { renderMemoryGraph } from "./ui-memory-graph";
import { renderMemorySettings } from "./ui-memory-settings";

export interface MemoryTarget { ownerKey: string; name: string; initial?: "browse" | "profile" | "settings" }
interface MemoryDraft { originalTitle: string | null; title: string; content: string; contentType: string; source: string; credibility: string; importance: string; folderPath: string; tags: string }
interface LinkDraft { id: string | null; sourceTitle: string; targetTitle: string; linkType: string; weight: string; description: string }
type MemoryPanel = { type: "memory"; draft: MemoryDraft } | { type: "link"; draft: LinkDraft }
  | { type: "profile"; content: string; loaded: boolean }
  | { type: "import"; strategy: "SKIP" | "UPDATE" | "CREATE_NEW"; content: string }
  | { type: "export"; content: string; name: string }
  | { type: "delete-memory"; title: string } | { type: "delete-link"; id: string }  | { type: "settings" };
interface WorkspaceState { data: MemoryGraphPage | null; panel: MemoryPanel | null; busy: boolean; error: string; notice: string; query: string; appliedQuery: string; folders: string[]; folder: string; page: number; searchResult: MemorySearchDebug | null; selected: string | null; selectedEdge: string | null; linkSource: string | null; linking: boolean; panelSequence: number }

export const MEMORY_GRAPH_PAGE_SIZE = 10000;
export const MEMORY_GRAPH_EDGE_LIMIT = 100000;

/** Provides native memory browsing, editing and tools with an optional read-only web canvas. */
export function renderMemoryWorkspace(ctx: ComposeDslContext, target: MemoryTarget, close: () => void, instance: string): ComposeNode {
  const key = instance + ":" + target.ownerKey;
  const { state, live, update } = uiState<WorkspaceState>(ctx, key, { data: null, panel: target.initial === "settings" ? { type: "settings" } : target.initial === "profile" ? { type: "profile", content: "", loaded: false } : null, busy: false, error: "", notice: "", query: "", appliedQuery: "", folders: [], folder: "*", page: 0, searchResult: null, selected: null, selectedEdge: null, linkSource: null, linking: false, panelSequence: 0 });
  const ui = nativeUi(ctx, !state.busy), ownerKey = target.ownerKey;
  const alive = ctx.useRef(key + ":alive", true);
  ctx.useEffect(key + ":lifetime", () => { alive.current = true; return () => { alive.current = false; }; }, []);
  /** Serializes operations and ignores completion after this owner has left the composition. */
  async function act(operation: () => Promise<void>): Promise<void> {
    if (live.current.busy || !alive.current) return;
    update({ busy: true, error: "", notice: "" });
    try { await operation(); } catch (error) { if (alive.current) update({ error: String(error) }); }
    finally { if (alive.current) update({ busy: false }); }
  }
  /** Opens a fresh native panel and removes the graph WebView from the tree. */
  function open(panel: MemoryPanel): void { update({ panel, panelSequence: live.current.panelSequence + 1, error: "" }); }
  /** Returns to the existing browse filters without reconstructing service state. */
  function back(): void { if (live.current.busy) return; if (target.initial !== undefined && target.initial !== "browse" && live.current.data === null) close(); else update({ panel: null, error: "" }); }
  /** Loads one filtered database page, retaining production search rank. */
  async function refresh(page = live.current.page): Promise<void> {
    const current = live.current, query = current.query.trim();
    const result = query === "" ? null : await uiRequest({ action: "previewMemorySearch", ownerKey, query, folderPath: current.folder === "*" ? null : current.folder });
    const data = await uiRequest({ action: "graph", ownerKey, offset: page * MEMORY_GRAPH_PAGE_SIZE, limit: MEMORY_GRAPH_PAGE_SIZE, folderPath: current.folder === "*" ? null : current.folder, ids: result?.candidates.map(hit => hit.memory.id) });
    const folders = await uiRequest({ action: "listMemoryFolders", ownerKey });
    if (alive.current) update({ data, folders, page, searchResult: result, appliedQuery: query, selected: null, selectedEdge: null, linkSource: null });
  }
  /** Loads profile content before it can be written, never saving an unread empty draft. */
  async function profile(): Promise<void> {
    open({ type: "profile", content: "", loaded: false });
    await act(async () => { const result = await uiRequest({ action: "readUser", ownerKey }); if (alive.current) update({ panel: { type: "profile", content: result.content, loaded: true } }); });
  }
  /** Loads the canonical owner once when entering this workspace. */
  async function load(): Promise<void> { if (target.initial === "profile") { await profile(); return; } if (target.initial === "settings" || live.current.data !== null) return; await act(() => refresh(0)); }
  /** Builds a memory draft without changing the original record until explicit save. */
  function editMemory(item: Memory | null): void {
    open({ type: "memory", draft: item === null ? { originalTitle: null, title: "", content: "", contentType: "text/plain", source: "manual", credibility: "0.5", importance: "0.5", folderPath: live.current.folder === "*" ? "" : live.current.folder, tags: "" } : { originalTitle: item.title, title: item.title, content: item.content, contentType: item.contentType, source: item.source, credibility: String(item.credibility), importance: String(item.importance), folderPath: item.folderPath ?? "", tags: item.tags.map(tag => tag.name).join(",") } });
  }
  /** Stages a new relationship between explicitly selected memories. */
  function newLink(sourceTitle = "", targetTitle = ""): void { open({ type: "link", draft: { id: null, sourceTitle, targetTitle, linkType: "related", weight: "1", description: "" } }); }
  /** Resolves an existing relationship through its full domain record. */
  async function editLink(id: string): Promise<void> {
    await act(async () => {
      const link: MemoryLink = await uiRequest({ action: "readMemoryLink", ownerKey, linkId: id });
      if (!alive.current) return;
      const source = live.current.data?.items.find(item => item.id === link.sourceMemoryId), destination = live.current.data?.items.find(item => item.id === link.targetMemoryId);
      if (source === undefined || destination === undefined) throw new Error("Memory link endpoint does not exist");
      open({ type: "link", draft: { id, sourceTitle: source.title, targetTitle: destination.title, linkType: link.type_, weight: String(link.weight), description: link.description } });
    });
  }
  /** Handles graph or list selections locally; two-node linking opens a native form. */
  function select(kind: "memory" | "edge", id: string): void {
    if (live.current.busy || live.current.panel !== null) return;
    if (kind === "edge") { update({ selected: null, selectedEdge: id }); return; }
    if (!live.current.linking) { update({ selected: id, selectedEdge: null }); return; }
    const first = live.current.linkSource;
    if (first === null) { update({ linkSource: id }); return; }
    if (first === id) return;
    const source = live.current.data?.items.find(item => item.uuid === first), destination = live.current.data?.items.find(item => item.uuid === id);
    if (source === undefined || destination === undefined) throw new Error("Memory node does not exist");
    newLink(source.title, destination.title);
  }
  /** Updates a memory draft from its current state rather than a stale field closure. */
  function memoryChange(patch: Partial<MemoryDraft>): void { const panel = live.current.panel; if (!live.current.busy && panel?.type === "memory") update({ panel: { ...panel, draft: { ...panel.draft, ...patch } } }); }
  /** Updates a relationship draft without changing its fixed persisted endpoints. */
  function linkChange(patch: Partial<LinkDraft>): void { const panel = live.current.panel; if (!live.current.busy && panel?.type === "link") update({ panel: { ...panel, draft: { ...panel.draft, ...patch } } }); }
  /** Commits one native draft through the same validated service used by tools. */
  async function saveMemory(): Promise<void> {
    await act(async () => { const panel = live.current.panel; if (panel?.type !== "memory") return; const draft = panel.draft;
      await uiRequest({ action: "saveMemory", ownerKey, ...draft, credibility: uiNumber(draft.credibility, "Credibility", 0, 1), importance: uiNumber(draft.importance, "Importance", 0, 1) });
      await refresh(0); if (alive.current) update({ panel: null, notice: "Memory saved" });
    });
  }
  /** Commits a complete relationship and preserves service-assigned identities. */
  async function saveLink(): Promise<void> {
    await act(async () => { const panel = live.current.panel; if (panel?.type !== "link") return; const draft = panel.draft, weight = uiNumber(draft.weight, "Link strength", 0, 1);
      if (draft.linkType.trim() === "" || draft.sourceTitle === "" || draft.targetTitle === "" || draft.sourceTitle === draft.targetTitle) throw new Error("Please select two different memories and enter a link type");
      await uiRequest(draft.id === null ? { action: "createLink", ownerKey, sourceTitle: draft.sourceTitle, targetTitle: draft.targetTitle, linkType: draft.linkType, weight, description: draft.description } : { action: "updateLink", ownerKey, linkId: draft.id, linkType: draft.linkType, weight, description: draft.description });
      await refresh(); if (alive.current) update({ panel: null, linking: false, notice: "Link saved" });
    });
  }
  /** Renders all mutation and transfer forms using native fields. */
  function panelBody(panel: Exclude<MemoryPanel, { type: "settings" }>): ComposeNode[] {
    switch (panel.type) {
      case "memory": {
        const draft = panel.draft;
        return [ui.text(draft.originalTitle === null ? "Create memory" : "Edit memory", true), ui.field("memory-title", "Title *", draft.title, title => memoryChange({ title })), ui.field("memory-content", "Content", draft.content, content => memoryChange({ content }), 8),
          ui.field("memory-content-type", "Content type", draft.contentType, contentType => memoryChange({ contentType })), ui.field("memory-source", "Source", draft.source, source => memoryChange({ source })), ui.score("memory-credibility", "Credibility", draft.credibility, credibility => memoryChange({ credibility })), ui.score("memory-importance", "Importance", draft.importance, importance => memoryChange({ importance })), ui.field("memory-folder", "Folder", draft.folderPath, folderPath => memoryChange({ folderPath })), ui.field("memory-tags", "Tags (comma-separated)", draft.tags, tags => memoryChange({ tags })), ui.primary("memory-save", "Save", saveMemory)];
      }
      case "link": {
        const draft = panel.draft, options = (state.data?.items ?? []).map(item => ({ id: item.title, label: item.title }));
        return [ui.text(draft.id === null ? "Create memory link" : "Edit memory link", true), ...(draft.id === null ? [ui.choose("link-source", "Source memory", draft.sourceTitle, options, sourceTitle => linkChange({ sourceTitle })), ui.choose("link-target", "Target memory", draft.targetTitle, options, targetTitle => linkChange({ targetTitle }))] : [ui.text(draft.sourceTitle + " → " + draft.targetTitle)]), ui.field("link-type", "Link type", draft.linkType, linkType => linkChange({ linkType })), ui.field("link-weight", "Strength (0–1)", draft.weight, weight => linkChange({ weight })), ui.field("link-description", "Description", draft.description, description => linkChange({ description }), 3), ui.primary("link-save", "Save", saveLink)];
      }
      case "profile": return [ui.text("User profile · USER.md", true), ...(panel.loaded ? [ui.primary("memory-profile-save", "Save", () => act(async () => { const current = live.current.panel; if (current?.type !== "profile" || !current.loaded) throw new Error("User profile has not loaded yet"); await uiRequest({ action: "writeUser", ownerKey, content: current.content }); if (alive.current) { if (live.current.data === null) close(); else update({ panel: null, notice: "User profile saved" }); } }))] : [ui.text(state.busy ? "Loading user profile…" : "Failed to load user profile"), ui.button("memory-profile-retry", "Retry", profile)])];
      case "import": return [ui.text("Import memory JSON", true), ui.choose("memory-import-strategy", "Handling of memories with the same UUID", panel.strategy, [{ id: "SKIP", label: "Skip" }, { id: "UPDATE", label: "Update" }, { id: "CREATE_NEW", label: "Create new memory" }], strategy => update({ panel: { ...panel, strategy: strategy as "SKIP" | "UPDATE" | "CREATE_NEW" } })), ui.text("Select a JSON backup file exported from a memory library to import all memories, links, document chunks, and USER.md. Back up by exporting first; only the current memory library is changed."), ui.primary("memory-import-submit", "Select a JSON file and import", () => act(async () => { const current = live.current.panel; if (current?.type !== "import") return; const content = await readUiJson(ctx); if (content === null) return; const result = await uiRequest({ action: "importMemory", ownerKey, content, strategy: current.strategy }); await refresh(); if (alive.current) update({ panel: null, notice: `Added ${result.result.newMemories} · Updated ${result.result.updatedMemories} · Skipped ${result.result.skippedMemories} · Links ${result.result.newLinks}` }); }))];
      case "export": return [ui.text("Export JSON", true), ctx.UI.TextField({ key: "memory-export-content", label: "JSON content", value: panel.content, readOnly: true, onValueChange: () => {}, fillMaxWidth: true, minLines: 16, maxLines: 24 }), ui.text("Contains the full records of the current memory library and USER.md. Tap Save file to choose where to save it."), ui.primary("memory-export-save", "Save file", () => act(async () => { const current = live.current.panel; if (current?.type !== "export") return; const result = await ctx.saveFile({ suggestedName: current.name, content: current.content, mimeType: "application/json", extensions: ["json"] }); if (!result.cancelled && alive.current) update({ panel: null, notice: "File exported" }); }))];
      case "delete-memory": return [ui.text("Delete memory “" + panel.title + "” and its links?"), ui.primary("memory-delete-confirm", "Confirm deletion", () => act(async () => { await uiRequest({ action: "deleteMemory", ownerKey, title: panel.title }); await refresh(0); if (alive.current) update({ panel: null, notice: "Memory deleted" }); }))];
      case "delete-link": return [ui.text("Delete this memory link?"), ui.primary("link-delete-confirm", "Confirm deletion", () => act(async () => { await uiRequest({ action: "deleteLink", ownerKey, linkId: panel.id }); await refresh(); if (alive.current) update({ panel: null, notice: "Link deleted" }); }))];

    }
  }
  /** Executes search with native controls and the production retrieval service. */
  async function search(): Promise<void> { await act(() => refresh(0)); }
  const messages: ComposeNode[] = [];
  if (state.error !== "") messages.push(ctx.UI.Text({ key: "memory-workspace-error", text: state.error, color: ctx.MaterialTheme.colorScheme.error }));
  if (state.notice !== "") messages.push(ui.text(state.notice));
  const layers: ComposeNode[] = [];
  const direct = target.initial !== undefined && target.initial !== "browse" && state.data === null;
  if (!direct) {
    const data = state.data;
    const page = state.page, projection = data;
    const selected = data?.items.find(item => item.uuid === state.selected), edge = data?.graph.edges.find(item => item.id === state.selectedEdge);
    const header = ctx.UI.Row({ fillMaxWidth: true, paddingHorizontal: 12, paddingVertical: 8, spacing: 8, verticalAlignment: "center" }, [
      ui.iconButton("memory-workspace-back", "Close", "ArrowBack", close), ctx.UI.Column({ weight: 1 }, [ctx.UI.Text({ text: "Memory graph", fontSize: 18, fontWeight: "600" }), ctx.UI.Text({ text: target.name, fontSize: 12, color: ctx.MaterialTheme.colorScheme.onSurfaceVariant, maxLines: 1, overflow: "ellipsis" })]),
      ui.menu("memory-more", "More actions", "MoreVert", [
        { key: "memory-settings-open", label: "Memory settings", name: "Tune", action: () => open({ type: "settings" }) },
        { key: "memory-refresh", label: "Refresh", name: "Refresh", enabled: data !== null, action: () => act(() => refresh(0)) },
        { key: "memory-import", label: "Import memory JSON", name: "Upload", enabled: data !== null, action: () => open({ type: "import", strategy: "SKIP", content: "" }) },
        { key: "memory-export", label: "Export memory JSON", name: "Download", enabled: data !== null, action: () => act(async () => { const result = await uiRequest({ action: "exportMemory", ownerKey }); if (alive.current) open({ type: "export", name: "memory-backup.json", content: result.content }); }) },
      ], true),
    ]);
    let body: ComposeNode;
    if (data === null || projection === null) body = ui.list("memory-loading", [...messages, ui.text(state.busy ? "Loading memory graph…" : "Memory graph failed to load; writing is unavailable."), ui.button("memory-load-retry", "Retry", () => act(() => refresh(0)))]);
    else {
      const folders = [...new Set(["", ...state.folders])].sort();
      const filters = ctx.UI.Column({ fillMaxWidth: true, paddingHorizontal: 12, paddingBottom: 10, spacing: 8 }, [
        ctx.UI.Row({ fillMaxWidth: true, height: 40, verticalAlignment: "center", spacing: 4, modifier: ctx.Modifier.clip({ cornerRadius: 12 }).background(ctx.MaterialTheme.colorScheme.surfaceContainerHigh) }, [ui.iconButton("memory-search", "Search", "Search", search), ctx.UI.TextField({ key: "memory-search-query", placeholder: "Search memories…", decoration: { borderless: true, isDense: true, contentPadding: { horizontal: 4, vertical: 8 } }, style: { fontSize: 14 }, value: state.query, readOnly: state.busy, singleLine: true, imeAction: "search", weight: 1, onValueChange: query => update({ query }), onSubmitted: query => { if (live.current.busy) return; update({ query }); return search(); } }), ui.iconButton("memory-search-clear", "Clear search", "Close", () => { update({ query: "" }); return search(); })]),
        ctx.UI.Row({ fillMaxWidth: true, verticalAlignment: "center", spacing: 12 }, [ui.choose("memory-folder-filter", "Folder", state.folder, [{ id: "*", label: "All folders" }, ...folders.map(folder => ({ id: folder, label: folder === "" ? "Root" : folder }))], folder => { update({ folder }); return search(); }, true), ctx.UI.FilterChip({ key: "memory-graph-link-mode", selected: state.linking, enabled: !state.busy && data.items.length > 1, label: ctx.UI.Text({ text: "Link" }), onClick: () => update({ linking: !live.current.linking, linkSource: null }) })]),
        ...(state.searchResult ? [ctx.UI.Text({ text: `Simulated chat retrieval · Threshold ${state.searchResult.relevanceThreshold} · Uses the memory injection count limit`, fontSize: 12, color: ctx.MaterialTheme.colorScheme.onSurfaceVariant })] : []),
        ...(state.linking ? [ui.text(state.linkSource === null ? "Select two memories to link · Select the source memory" : "Select the target memory")] : []),
        ...(state.panel === null ? messages : []),
      ]);
      const details: ComposeNode[] = [];
      if (selected !== undefined) {
        details.push(ui.text("Memory details"), ui.text(selected.title, true), ui.text(`${selected.contentType === "text/plain" ? "Text" : selected.contentType} · ${selected.source === "manual" ? "Manually recorded" : selected.source} · Credibility ${selected.credibility.toFixed(2)} · Importance ${selected.importance.toFixed(2)}`), ui.text(selected.content), ui.actions([ui.button("memory-edit-selected", "Edit", () => editMemory(selected)), ui.button("memory-delete-selected", "Delete", () => open({ type: "delete-memory", title: selected.title }))]));
        for (const relation of data.graph.edges.filter(item => item.sourceId === selected.uuid || item.targetId === selected.uuid)) details.push(ctx.UI.Row({ fillMaxWidth: true, verticalAlignment: "center" }, [ctx.UI.Text({ text: `${relation.label ?? ""} · ${relation.weight.toFixed(2)}`, weight: 1 }), ui.iconButton("link-delete:" + relation.id, "Delete link", "DeleteOutline", () => open({ type: "delete-link", id: relation.id }))]));
      } else if (edge !== undefined) details.push(ui.text("Link details"), ui.text("Memory link", true), ui.text(edge.label ?? ""), ui.text("Strength " + edge.weight.toFixed(2)), ui.text(String(edge.metadata.description ?? "")), ui.actions([ui.button("link-edit-selected", "Edit link", () => editLink(edge.id)), ui.button("link-delete-selected", "Delete link", () => open({ type: "delete-link", id: edge.id }))]));
      const scores = new Map(state.searchResult?.candidates.map(hit => [hit.memory.uuid, hit]) ?? []);
      const items = projection.items.map((item, index) => {
        const hit = scores.get(item.uuid);
        return ctx.UI.Row({ key: "memory-select:" + item.uuid, fillMaxWidth: true, verticalAlignment: "center", spacing: 10, padding: 10, onClick: () => select("memory", item.uuid) }, [ctx.UI.Icon({ name: selected?.uuid === item.uuid ? "Check" : "PsychologyOutlined", size: 22 }), ctx.UI.Column({ weight: 1 }, [ctx.UI.Text({ text: (hit ? `${index + 1}. ` : "") + item.title, fontSize: 13, fontWeight: "500" }), ctx.UI.Text({ text: item.content.slice(0, 160), fontSize: 12, color: ctx.MaterialTheme.colorScheme.onSurfaceVariant, maxLines: 2, overflow: "ellipsis" }), ...(hit ? [ctx.UI.Text({ text: `Relevance ${hit.score.toFixed(4)} · Keywords ${hit.keywordScore.toFixed(4)} · Tags ${hit.tagScore.toFixed(4)} · Semantic ${hit.vectorScore.toFixed(4)} · Links ${hit.edgeScore.toFixed(4)}`, fontSize: 11, color: ctx.MaterialTheme.colorScheme.onSurfaceVariant })] : [])])]);
      });
      const total = data.total, pages = Math.max(1, Math.ceil(total / MEMORY_GRAPH_PAGE_SIZE));
      async function changePage(next: number): Promise<void> { await act(() => refresh(next)); }
      const inspector = ctx.UI.Column({ key: "memory-inspector", weight: 2, fillMaxWidth: true, modifier: ctx.Modifier.background(ctx.MaterialTheme.colorScheme.surfaceContainer) }, [
        ctx.UI.Row({ fillMaxWidth: true, paddingHorizontal: 16, paddingVertical: 6, verticalAlignment: "center", spacing: 6 }, [ctx.UI.Text({ text: state.searchResult ? `Search results ${total} · Sorted by relevance` : `Memory library ${total}`, fontSize: 14, fontWeight: "600", weight: 1 }), ...(pages > 1 ? [ui.button("memory-page-previous", "Previous page", () => changePage(page - 1), page > 0), ui.text(`${page + 1}/${pages}`), ui.button("memory-page-next", "Next page", () => changePage(page + 1), page + 1 < pages)] : [])]),
        ...(total > MEMORY_GRAPH_PAGE_SIZE ? [ctx.UI.Text({ text: `Graph and list show items ${page * MEMORY_GRAPH_PAGE_SIZE + 1}–${Math.min(total, (page + 1) * MEMORY_GRAPH_PAGE_SIZE)}; change pages to see more memories`, fontSize: 12, paddingHorizontal: 16 })] : []),
        ...(projection.graph.edges.length === MEMORY_GRAPH_EDGE_LIMIT ? [ui.text(`At most ${MEMORY_GRAPH_EDGE_LIMIT} links are shown on this page, and only links within this page`)] : []),
        ui.list("memory-inspector-list", [...details, ...items, ...(items.length === 0 ? [ui.text(state.searchResult ? "No memories meet the chat retrieval threshold" : "No matching memories")] : [])]),
      ]);
      const canvas = ctx.UI.Box({ key: "memory-canvas", weight: 3, fillMaxWidth: true }, [
        ...(state.panel === null ? [renderMemoryGraph(ctx, key + ":canvas", { data: projection, selected: state.linkSource ?? state.selected, selectedEdge: state.selectedEdge, theme: ctx.Theme.getCurrent() }, select, error => update({ error }))] : []),
        ctx.UI.Box({ modifier: ctx.Modifier.align("bottomEnd"), padding: 16 }, ctx.UI.FloatingActionButton({ key: "memory-create", shape: { cornerRadius: 16 }, icon: "Add", text: "Create memory", onClick: () => editMemory(null) })),
      ]);
      body = ctx.UI.Column({ fillMaxSize: true }, [filters, ...(state.busy ? [ctx.UI.LinearProgressIndicator({ fillMaxWidth: true })] : []), canvas, inspector]);
    }
    layers.push(ctx.UI.Surface({ key: "memory-graph-page", fillMaxSize: true, color: ctx.MaterialTheme.colorScheme.surface }, ctx.UI.Column({ fillMaxSize: true }, [header, ctx.UI.Box({ weight: 1, fillMaxWidth: true }, body)])));

  }
  if (state.panel?.type === "settings") layers.push(renderMemorySettings(ctx, target, back, key + ":settings:" + state.panelSequence));
  else if (state.panel !== null) {
    const panel = state.panel, fields = panelBody(panel), titleNode = fields.shift();
    const submit = fields.pop()!;
    const title = panel.type === "memory" ? panel.draft.originalTitle === null ? "Create memory" : "Edit memory" : panel.type === "link" ? panel.draft.id === null ? "Create memory link" : "Edit memory link" : panel.type === "profile" ? "User profile · USER.md" : panel.type === "import" ? "Import memory JSON" : panel.type === "export" ? "Export JSON" : panel.type === "delete-memory" ? "Delete memory" : "Delete link";
    const confirmation = panel.type === "delete-memory" || panel.type === "delete-link";
    const formBody = panel.type === "profile" && panel.loaded
      ? ctx.UI.Column({ key: "memory-profile-body", fillMaxSize: true, paddingHorizontal: 18, paddingBottom: 8, spacing: 8 }, [
        ...messages,
        ctx.UI.TextField({ key: "memory-profile", label: "User profile", value: panel.content, readOnly: state.busy, singleLine: false, fillMaxSize: true, weight: 1,
          decoration: { filled: false, contentPadding: { horizontal: 12, vertical: 14 }, borderColor: ctx.MaterialTheme.colorScheme.outline, cornerRadius: 8 },
          onValueChange: content => { const current = live.current.panel; if (!live.current.busy && current?.type === "profile") update({ panel: { ...current, content } }); },
        }),
      ])
      : ui.list("memory-native-form", [...messages, ...(confirmation && titleNode ? [titleNode] : []), ...fields]);
    layers.push(ui.dialog("memory-form-dialog", title, formBody, [ui.button("memory-form-cancel", "Cancel", back), submit], back, panel.type === "memory" || panel.type === "profile" || panel.type === "export" ? "large" : confirmation || panel.type === "import" ? "compact" : "normal", undefined, undefined, panel.type === "import" ? 360 : undefined));
  }
  return ctx.UI.Box({ key: "memory-workspace-root", fillMaxSize: true, modifier: ui.measure, onLoad: load }, layers);
}
