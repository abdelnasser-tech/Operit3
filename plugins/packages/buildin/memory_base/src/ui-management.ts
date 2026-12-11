import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { MemorySnapshot, StoreValues } from "./model";
import { GLOBAL_MEMORY_STORE_ID } from "./model";
import { initializationRecoveryUi } from "./ui-initialization-recovery";
import { nativeUi, uiRequest, uiState } from "./ui-controls";
import { renderMemoryWorkspace, type MemoryTarget } from "./ui-memory-workspace";

type ManagementPanel = { type: "store"; store: StoreValues; create: boolean }
  | { type: "delete-store"; id: string; name: string };
interface ManagementState { snapshot: MemorySnapshot | null; busy: boolean; error: string; notice: string; panel: ManagementPanel | null; memory: MemoryTarget | null; navigation: number }

/** Owns the memory management route entirely in DSL. */
export function renderManagement(ctx: ComposeDslContext, view: "memory" = "memory"): ComposeNode {
  const { state, live, update } = uiState<ManagementState>(ctx, "management:" + view, { snapshot: null, busy: false, error: "", notice: "", panel: null, memory: null, navigation: 0 });
  const recovery = initializationRecoveryUi(ctx, () => { void load(); });
  const ui = nativeUi(ctx, !state.busy);
  /** Serializes foreground operations and keeps failures visible beside their draft. */
  async function act(operation: () => Promise<void>): Promise<void> {
    if (live.current.busy) return;
    update({ busy: true, error: "", notice: "" });
    try { await operation(); } catch (error) { update({ error: String(error) }); }
    finally { update({ busy: false }); }
  }
  /** Refreshes the canonical aggregate without discarding local navigation or drafts. */
  async function refresh(): Promise<void> { update({ snapshot: await uiRequest({ action: "snapshot" }) }); }
  /** Loads management data. */
  async function load(): Promise<void> {
    await act(async () => { try { await refresh(); } catch (error) { recovery.reportFailure(error); throw error; } });
  }
  /** Retains the selected owner explicitly when moving into memory management. */
  function memory(target: MemoryTarget, initial: "browse" | "profile" | "settings" = "browse"): void { update({ memory: { ...target, initial }, navigation: live.current.navigation + 1, error: "" }); }
  /** Renders draft controls without mounting an HTML page behind them. */
  function panelBody(panel: ManagementPanel): ComposeNode[] {
    switch (panel.type) {
      case "store": return [ui.field("store-name", "Name", panel.store.name, name => update({ panel: { ...panel, store: { ...panel.store, name } } })), ui.primary("store-save", "Save", () => act(async () => { const current = live.current.panel; if (current?.type !== "store") return; update({ snapshot: await uiRequest({ action: "saveStore", store: current.store, create: current.create }), panel: null }); }))];
      case "delete-store": return [ui.text("Delete shared memory library “" + panel.name + "”? This cannot be undone. Characters that mounted this library lose access to it."), ui.primary("store-delete-confirm", "Confirm deletion", () => act(async () => update({ snapshot: await uiRequest({ action: "deleteStore", id: panel.id }), panel: null })))];
    }
  }
  if (recovery.panel !== null) return recovery.panel;

  const snapshot = state.snapshot;
  const children: ComposeNode[] = [];
  if (state.error !== "") children.push(ctx.UI.Text({ key: "management-error", text: state.error, color: ctx.MaterialTheme.colorScheme.error }));
  if (state.notice !== "") children.push(ui.text(state.notice));
  if (snapshot !== null) {
    const global: ComposeNode[] = [];
    for (const [key, label, description] of [["userDescriptionEnabled", "Provide user profile to the model", "User profile is provided when running chats; turning this off will not delete USER.md or rewrite history."], ["autoUpdateEnabled", "Auto-update memory library", "Allows automatic candidates to queue and scheduled extraction; turning this off will not cancel manual history rebuilds."]] as const) global.push(ctx.UI.Row({ fillMaxWidth: true, spacing: 16, paddingVertical: 10, verticalAlignment: "center" }, [ctx.UI.Column({ weight: 1, spacing: 4 }, [ctx.UI.Text({ text: label, fontSize: 14 }), ctx.UI.Text({ text: description, fontSize: 12, color: ctx.MaterialTheme.colorScheme.onSurfaceVariant })]), ctx.UI.Switch({ key: "memory-preference:" + key, checked: snapshot.memoryPreferences[key], enabled: !state.busy, onCheckedChange: value => act(async () => { const memoryPreferences = await uiRequest({ action: "writeGlobalMemoryPreference", key, value }); update({ snapshot: { ...live.current.snapshot!, memoryPreferences } }); }) })]));
    children.push(ui.section("global-memory-section", "Global memory settings", "Tune", [], global));
    /** Keeps graph, USER.md and settings as three separate original entries. */
    function ownerActions(target: MemoryTarget, scope = ""): ComposeNode[] {
      if (!snapshot!.memoryOwnerKeys.includes(target.ownerKey)) return [ui.sectionAction("library-create:" + target.ownerKey + scope, "Create shared memory library", "Add", () => act(async () => update({ snapshot: await uiRequest({ action: "createMemoryLibrary", ownerKey: target.ownerKey }) })))];
      return [ui.iconButton("library-open:" + target.ownerKey + scope, "Memory graph", "AccountTreeOutlined", () => memory(target)), ui.iconButton("library-user:" + target.ownerKey + scope, "User profile · USER.md", "AccountBoxOutlined", () => memory(target, "profile")), ui.iconButton("library-settings:" + target.ownerKey + scope, "Memory settings", "Tune", () => memory(target, "settings"))];
    }
    const stores = snapshot.stores.map(store => ui.tile("store:" + store.id, store.name, "", [store.id === GLOBAL_MEMORY_STORE_ID ? "Shared by every chat" : "Shared memory library"], [...ownerActions({ ownerKey: "shared:" + store.id, name: store.name }), ui.iconButton("store-edit:" + store.id, "Edit shared memory library", "EditOutlined", () => update({ panel: { type: "store", create: false, store: { id: store.id, name: store.name } } })), ...(store.id === GLOBAL_MEMORY_STORE_ID ? [] : [ui.iconButton("store-delete:" + store.id, "Delete shared memory library", "DeleteOutline", () => update({ panel: { type: "delete-store", id: store.id, name: store.name } }))])], false, undefined, null, "HubOutlined"));
    children.push(ui.section("shared-memory-section", "Shared memory library", "HubOutlined", [ui.sectionAction("create-store", "Create", "Add", () => update({ panel: { type: "store", create: true, store: { id: "", name: "" } } }))], stores.length === 0 ? [ui.text("No shared memory library yet. Once created, it is shared by every chat.")] : stores));
  } else children.push(ui.text(state.busy ? "Loading…" : "Not loaded yet, please retry"));
  const overlays: ComposeNode[] = [];
  if (state.panel !== null) {
    const panel = state.panel, fields = panelBody(panel), submit = fields.pop()!;
    const close = (): void => { if (!live.current.busy) update({ panel: null, error: "" }); };
    const title = panel.type === "delete-store" ? "Delete shared memory library" : panel.create ? "Create shared memory library" : "Edit shared memory library";
    const messages = state.error === "" ? [] : [ctx.UI.Text({ text: state.error, color: ctx.MaterialTheme.colorScheme.error })];
    const body = ui.list("management-form", [...messages, ...fields]);
    const cancel = ui.button("management-back", "Cancel", close);
    const footer = [cancel, submit];
    overlays.push(ui.dialog("management-dialog", title, body, footer, close, "compact"));
  }
  if (state.memory !== null) {
    const workspace = renderMemoryWorkspace(ctx, state.memory, () => update({ memory: null }), "management-memory:" + state.navigation);
    if (state.memory.initial === "browse") return ctx.UI.Box({ key: "management-memory-page", fillMaxSize: true, modifier: ui.measure }, workspace);
    overlays.push(workspace);
  }
  return ctx.UI.Box({ key: "management-root", fillMaxSize: true, modifier: ui.measure, onLoad: load }, [ctx.UI.Column({ fillMaxSize: true }, [ctx.UI.LazyColumn({ key: "management-list", weight: 1, fillMaxWidth: true, paddingHorizontal: ui.size.width <= 600 ? 12 : 16, paddingTop: 12, paddingBottom: 20 }, children)]), ...overlays]);
}
