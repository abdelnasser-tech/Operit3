import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { BindableChat, Snapshot } from "./model";
import { renderManagedEntityScreen, type ManagedEntityRequest, type NativeEntityInput } from "./ui-entity-native";
import { initializationRecoveryUi } from "./ui-initialization-recovery";
import { nativeUi, readUiJson, readUiTavernPng, uiRequest, uiState } from "./ui-controls";
import { groupPortrait, renderGroupAvatar } from "./group-avatar";
import { requireChatSelection } from "./chat-bindings";

interface BindingDraft { selection: string; query: string; unbound: boolean; chats: BindableChat[]; selected: string[]; failures: Record<string, string>; completed: number; total: number }
type ManagementPanel = { type: "import"; entity: "card" | "group"; format: "operit" | "tavern" | "tavern_png" }
  | { type: "binding"; draft: BindingDraft };
interface ManagementState { snapshot: Snapshot | null; busy: boolean; error: string; notice: string; panel: ManagementPanel | null; defaultAvatar: string | null }

/** Names a persisted chat binding without substituting the current global role. */
export function chatBindingLabel(selection: string | null, snapshot: Snapshot): string {
  if (selection === null) return "Unbound character";
  if (selection === "model:chat") return "Model only";
  for (const card of snapshot.cards) if (selection === "card:" + card.id) return card.name;
  for (const group of snapshot.groups) if (selection === "group:" + group.id) return "Group · " + group.name;
  return "Original character no longer valid";
}

/** Owns the character management route entirely in DSL, reusing the existing entity editor. Memory screens live in Memory Base. */
export function renderManagement(ctx: ComposeDslContext): ComposeNode {
  const { state, live, update } = uiState<ManagementState>(ctx, "management:characters", { snapshot: null, busy: false, error: "", notice: "", panel: null, defaultAvatar: null });
  const [managed, setManaged] = ctx.useState<ManagedEntityRequest | null>("managed-entity", null);
  const sequence = ctx.useRef("management-entity-sequence", 0);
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
  /** Loads management data and the packaged avatar independently of network resources. */
  async function load(): Promise<void> {
    await act(async () => { try { await refresh(); } catch (error) { recovery.reportFailure(error); throw error; } });
    try { update({ defaultAvatar: await ToolPkg.readResource("character_default_avatar", "operit-avatar.png") }); }
    catch (error) { update({ error: String(error) }); }
  }
  /** Opens the one existing native editor with a fresh request-scoped draft. */
  function entity(input: NativeEntityInput): void {
    if (live.current.busy) return;
    setManaged({ requestId: "management-" + (++sequence.current), input });
  }
  /** Refreshes list records after an entity transaction completes. */
  function finishEntity(result: { operation: "saved" | "deleted"; id: string } | null): void {
    setManaged(null); if (result !== null) void act(refresh);
  }
  /** Opens a batch picker only after the canonical conversation list is available. */
  async function bindings(selection: string): Promise<void> {
    await act(async () => { update({ panel: { type: "binding", draft: { selection, query: "", unbound: false, chats: await uiRequest({ action: "listBindableChats" }), selected: [], failures: {}, completed: 0, total: 0 } } }); });
  }
  /** Applies draft changes without capturing a previously rendered batch selection. */
  function bindingChange(patch: Partial<BindingDraft>): void {
    const panel = live.current.panel; if (panel?.type !== "binding" || live.current.busy) return;
    update({ panel: { ...panel, draft: { ...panel.draft, ...patch } } });
  }
  /** Commits each chosen chat, retaining only failed selections for explicit retry. */
  async function submitBindings(): Promise<void> {
    await act(async () => {
      const panel = live.current.panel; if (panel?.type !== "binding") return;
      const draft = panel.draft, selection = draft.selection, snapshot = live.current.snapshot!;
      if (selection === "") throw new Error("Please select a character card or group");
      requireChatSelection(selection, snapshot.cards, snapshot.groups);
      const ids = draft.selected.filter(id => draft.chats.some(chat => chat.id === id && chat.selection !== selection));
      if (ids.length === 0) throw new Error("Please select chats to bind");
      const next = { ...draft, chats: draft.chats.map(chat => ({ ...chat })), failures: {} as Record<string, string>, completed: 0, total: ids.length, selected: [...ids] };
      update({ panel: { type: "binding", draft: next } });
      for (const chatId of ids) {
        try {
          const result = await uiRequest({ action: "writeChatBinding", chatId, selection });
          if (result.chatId !== chatId || result.selection !== selection) throw new Error("Bind result does not match the request");
          next.chats.find(chat => chat.id === chatId)!.selection = selection;
          next.selected = next.selected.filter(id => id !== chatId);
        } catch (error) { next.failures[chatId] = String(error); }
        next.completed++; update({ panel: { type: "binding", draft: { ...next } } });
      }
      if (next.selected.length === 0) update({ panel: null, notice: "Bound " + ids.length + " chats" });
      else update({ error: "Some chats failed to bind; the failed selection was kept so you can retry." });
    });
  }
  /** Renders draft controls without mounting an HTML page behind them. */
  function panelBody(panel: ManagementPanel): ComposeNode[] {
    switch (panel.type) {
      case "import": return [...(panel.entity === "card" ? [ui.choose("import-format", "Character format", panel.format, [{ id: "operit", label: "Operit JSON" }, { id: "tavern", label: "Tavern JSON" }, { id: "tavern_png", label: "Tavern PNG" }], format => update({ panel: { ...panel, format: format as "operit" | "tavern" | "tavern_png" } }))] : []),
        ui.text(panel.entity === "card" ? "Select a character card file. Operit JSON, Tavern JSON, and Tavern PNG (card JSON embedded in the image) are supported." : "Select an Operit JSON file exported from a group."),
        ui.primary("import-submit", panel.format === "tavern_png" ? "Select a Tavern PNG file and import" : "Select a JSON file and import", () => act(async () => { const current = live.current.panel; if (current?.type !== "import") return; const content = current.format === "tavern_png" ? await readUiTavernPng(ctx) : await readUiJson(ctx); if (content === null) return; update({ snapshot: await uiRequest(current.entity === "card" ? { action: "importCharacter", format: current.format === "tavern_png" ? "tavern" : current.format, content } : { action: "importGroup", content }), panel: null, notice: "Import complete" }); }))];
      case "binding": {
        const draft = panel.draft, snapshot = state.snapshot!;
        const query = draft.query.trim().toLocaleLowerCase();
        const visible = draft.chats.filter(chat => (!draft.unbound || chat.selection === null || chat.selection === "model:chat") && (query === "" || [chat.title, chatBindingLabel(chat.selection, snapshot)].some(text => text.toLocaleLowerCase().includes(query))));
        const selectable = visible.filter(chat => chat.selection !== draft.selection);
        const all = selectable.length > 0 && selectable.every(chat => draft.selected.includes(chat.id));
        return [ui.text("Assign a character card or group to existing chats", true), ui.text("After binding, chats will continue with the selected character card or group. Any existing binding will be replaced."),
          ui.choose("binding-selection", "Bind to a character card or group", draft.selection, [...snapshot.cards.map(card => ({ id: "card:" + card.id, label: "Character card · " + card.name })), ...snapshot.groups.map(group => ({ id: "group:" + group.id, label: "Group · " + group.name }))], selection => bindingChange({ selection, selected: draft.selected.filter(id => draft.chats.some(chat => chat.id === id && chat.selection !== selection)), failures: {} })),
          ui.field("binding-query", "Search chats or current character", draft.query, query => bindingChange({ query })), ctx.UI.Row({ fillMaxWidth: true, verticalAlignment: "center", spacing: 8 }, [ctx.UI.Box({ weight: 1 }, ui.choices("binding-filter", "", draft.unbound ? "unbound" : "all", [{ id: "all", label: "All chats" }, { id: "unbound", label: "Not bound" }], value => bindingChange({ unbound: value === "unbound" }))),
          ui.button("binding-select-visible", all ? "Deselect all results" : "Select all results", () => { const selected = new Set(draft.selected); for (const chat of selectable) { if (all) selected.delete(chat.id); else selected.add(chat.id); } bindingChange({ selected: [...selected] }); }, draft.selection !== "")]),
          ui.text(state.busy ? `Binding ${draft.completed}/${draft.total}` : `Selected ${draft.selected.length} · Filtered to ${visible.length}`, false, "binding-status"),
          ...visible.map(chat => ctx.UI.Row({ key: "binding-chat:" + chat.id, fillMaxWidth: true, verticalAlignment: "center", spacing: 8 }, [ctx.UI.Checkbox({ key: "binding-check:" + chat.id, checked: draft.selected.includes(chat.id), enabled: !state.busy && draft.selection !== "" && chat.selection !== draft.selection, onCheckedChange: checked => bindingChange({ selected: checked ? [...new Set([...draft.selected, chat.id])] : draft.selected.filter(id => id !== chat.id) }) }), ctx.UI.Column({ weight: 1, spacing: 4 }, [ui.text(chat.title + (chat.isCurrent ? " · Current chat" : ""), true), ui.text(chatBindingLabel(chat.selection, snapshot) + ` · ${chat.messageCount} messages`), ...(draft.failures[chat.id] ? [ui.text(draft.failures[chat.id])] : [])])])),
          ...(visible.length === 0 ? [ui.text("No matching chats")] : []), ui.primary("binding-submit", state.busy ? "Binding…" : draft.selected.length > 0 ? `Bind ${draft.selected.length} chats` : "Bind chats", submitBindings, draft.selection !== "" && draft.selected.length > 0)];
      }
    }
  }
  if (recovery.panel !== null) return recovery.panel;

  const snapshot = state.snapshot;
  const children: ComposeNode[] = [];
  if (state.error !== "") children.push(ctx.UI.Text({ key: "management-error", text: state.error, color: ctx.MaterialTheme.colorScheme.error }));
  if (state.notice !== "") children.push(ui.text(state.notice));
  if (snapshot !== null) {
    children.push(ctx.UI.Row({ key: "management-actions", fillMaxWidth: true, paddingBottom: 8, horizontalArrangement: "end", verticalAlignment: "center" }, [ui.sectionAction("bind-chats", "Bind chats", "ChatBubbleOutline", () => bindings(""), snapshot.cards.length + snapshot.groups.length > 0)]));
    const cards = snapshot.cards.map(card => {
      const active = "CharacterCard" in snapshot.active && snapshot.active.CharacterCard.id === card.id;
      return ui.tile("card:" + card.id, card.name, card.description, [card.chatModelBindingMode === "FIXED_MODEL" ? "Fixed model config" : "Follow global model", "Shared memory library", ...snapshot.tags.filter(tag => card.attachedTagIds.includes(tag.id)).map(tag => tag.name)], [
        ui.iconButton("card-bind:" + card.id, "Bind chats", "ChatBubbleOutline", () => bindings("card:" + card.id)),
        active ? ui.activePill() : ui.sectionAction("card-activate:" + card.id, "Use", "", () => act(async () => update({ snapshot: await uiRequest({ action: "activate", type: "card", id: card.id }) }))),
      ], active, () => entity({ mode: "edit", entity: "card", id: card.id }), card.avatarUri ?? state.defaultAvatar);
    });
    children.push(ui.section("character-section", "Character cards", "BadgeOutlined", [ui.menu("add-card", "Add", "Add", [{ key: "create-card", label: "Create character card", name: "Add", action: () => entity({ mode: "create", entity: "card", id: "" }) }, { key: "import-card", label: "Import character card", name: "Upload", action: () => update({ panel: { type: "import", entity: "card", format: "operit" } }) }])], cards.length === 0 ? [ui.text("No character cards yet. Tap Create to add one.")] : cards));
    const groups = snapshot.groups.map(group => {
      const active = "CharacterGroup" in snapshot.active && snapshot.active.CharacterGroup.id === group.id;
      return ui.tile("group:" + group.id, group.name, group.members.map(member => snapshot.cards.find(card => card.id === member.characterCardId)?.name ?? "Removed character").join(", "), [`${group.members.length} characters`], [ui.iconButton("group-bind:" + group.id, "Bind chats", "ChatBubbleOutline", () => bindings("group:" + group.id)), active ? ui.activePill() : ui.sectionAction("group-activate:" + group.id, "Use", "", () => act(async () => update({ snapshot: await uiRequest({ action: "activate", type: "group", id: group.id }) })))], active, () => entity({ mode: "edit", entity: "group", id: group.id }), null, "GroupsOutlined", renderGroupAvatar(ctx, groupPortrait(group, snapshot.cards), state.defaultAvatar, 32, "management-avatar:" + group.id));
    });
    children.push(ui.section("group-section", "Groups", "GroupsOutlined", [ui.menu("add-group", "Add", "Add", [{ key: "create-group", label: "Create group", name: "Add", action: () => entity({ mode: "create", entity: "group", id: "" }) }, { key: "import-group", label: "Import group", name: "Upload", action: () => update({ panel: { type: "import", entity: "group", format: "operit" } }) }])], groups.length === 0 ? [ui.text("No groups yet. Tap Add to create or import one.")] : groups));
  } else children.push(ui.text(state.busy ? "Loading…" : "Not loaded yet, please retry"));
  const overlays: ComposeNode[] = [];
  if (state.panel !== null) {
    const panel = state.panel, fields = panelBody(panel), submit = fields.pop()!;
    const close = (): void => { if (!live.current.busy) update({ panel: null, error: "" }); };
    const title = panel.type === "binding" ? "Bulk bind chats" : panel.entity === "card" ? "Import character card" : "Import group";
    const messages = state.error === "" ? [] : [ctx.UI.Text({ text: state.error, color: ctx.MaterialTheme.colorScheme.error })];
    const body = panel.type === "binding" ? ctx.UI.Column({ fillMaxSize: true }, [
      ctx.UI.Column({ fillMaxWidth: true, paddingHorizontal: 18, spacing: 6 }, fields.filter(node => !String(node.props?.key ?? "").startsWith("binding-chat:") && node.props?.key !== "binding-status")),
      ui.list("binding-chat-list", [...messages, ...fields.filter(node => String(node.props?.key ?? "").startsWith("binding-chat:"))]),
    ]) : ui.list("management-form", [...messages, ...fields]);
    const cancel = ui.button("management-back", "Cancel", close);
    const status = fields.find(node => node.props?.key === "binding-status");
    const footer = panel.type !== "binding" ? [cancel, submit] : [ui.size.width <= 600
      ? ctx.UI.Column({ fillMaxWidth: true, spacing: 8 }, [status!, ctx.UI.Row({ fillMaxWidth: true, horizontalArrangement: "end", verticalAlignment: "center", spacing: 8 }, [cancel, submit])])
      : ctx.UI.Row({ fillMaxWidth: true, verticalAlignment: "center", spacing: 8 }, [ctx.UI.Box({ weight: 1 }, status!), cancel, submit])];
    overlays.push(ui.dialog("management-dialog", title, body, footer, close, panel.type === "binding" || panel.type === "import" ? "large" : "compact"));
  }
  if (managed !== null) overlays.push(renderManagedEntityScreen(ctx, managed, finishEntity));
  return ctx.UI.Box({ key: "management-root", fillMaxSize: true, modifier: ui.measure, onLoad: load }, [ctx.UI.Column({ fillMaxSize: true }, [ctx.UI.LazyColumn({ key: "management-list", weight: 1, fillMaxWidth: true, paddingHorizontal: ui.size.width <= 600 ? 12 : 16, paddingTop: 12, paddingBottom: 20 }, children)]), ...overlays]);
}
