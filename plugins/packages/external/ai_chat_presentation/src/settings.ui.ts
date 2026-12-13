import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";
import { defaultRule, type Rule } from "./model";
import type { Snapshot } from "./service";

declare function snapshot(includeChats: boolean): Promise<Snapshot>;
declare function saveRule(rule: Rule): Promise<Snapshot>;
declare function removeRule(chatId: string): Promise<void>;
declare function openOriginal(chatId: string): Promise<void>;
declare function cancelChat(chatId: string): Promise<void>;
declare function reconnectChat(chatId: string): Promise<Snapshot>;
interface View { data: Snapshot | null; draft: Rule | null; query: string; busy: boolean; error: string; confirmDelete: boolean }
const status = { queued: "Waiting for reply", running: "Replying", completed: "Completed", failed: "Failed", interrupted: "Stopped" };

/** Renders the independently loaded conversation presentation settings. */
export default function screen(ctx: ComposeDslContext): ComposeNode {
  const UI = ctx.UI, colors = ctx.MaterialTheme.colorScheme;
  const [view, setView] = ctx.useState<View>("autonomous-reply-settings", { data: null, draft: null, query: "", busy: false, error: "", confirmDelete: false });
  const live = ctx.useRef("autonomous-reply-live", view); live.current = view;
  function update(patch: Partial<View>): void { live.current = { ...live.current, ...patch }; setView(live.current); }
  async function reload(): Promise<void> { const includeChats = true; update({ data: await withContext("main", { includeChats: true }, () => snapshot(includeChats)) }); }
  async function run(action: () => Promise<void>): Promise<void> {
    if (live.current.busy) return;
    update({ busy: true, error: "" });
    try { await action(); } catch (error) { update({ error: error instanceof Error ? error.message : String(error) }); }
    finally { update({ busy: false }); }
  }
  function note(text: string): ComposeNode { return UI.Text({ text, style: "bodySmall", color: colors.onSurfaceVariant }); }
  function panel(children: ComposeNode[]): ComposeNode {
    return UI.Card({ fillMaxWidth: true, shape: { cornerRadius: 16 }, containerColor: colors.surfaceContainerLow }, UI.Column({ padding: 16, spacing: 12 }, children));
  }
  const nodes: ComposeNode[] = [];
  if (view.error) nodes.push(UI.Text({ text: view.error, color: colors.error }));
  if (!view.data) nodes.push(note("Loading conversation configuration..."));
  else if (view.draft) {
    const draft = view.draft;
    function patch(changes: Partial<Rule>): void { if (live.current.draft) update({ draft: { ...live.current.draft, ...changes } }); }
    nodes.push(panel([
      UI.Text({ text: draft.title || "Untitled conversation", style: "titleLarge" }),
      UI.Row({ verticalAlignment: "center" }, [UI.Text({ text: "Enable Segmented Chat", weight: 1 }), UI.Switch({ checked: draft.enabled, enabled: !view.busy, onCheckedChange: enabled => patch({ enabled }) })]),
      note("The AI runs normally in the original child conversation and decides which content to show in the main conversation and in how many segments. First enable copies the existing conversation record."),
      note(`Presentation conversation ID: ${draft.chatId}\nInternal execution conversation ID: ${draft.originalChatId ?? "Not connected yet"}`),
      UI.OutlinedTextField({ label: "Presentation prompt", value: draft.prompt, fillMaxWidth: true, minLines: 4, enabled: !view.busy, onValueChange: (prompt: string) => patch({ prompt }) }),
      UI.OutlinedTextField({ label: "Per-character delay (0-150 milliseconds)", value: String(draft.charDelayMs), fillMaxWidth: true, singleLine: true, enabled: !view.busy,
        onValueChange: (value: string) => patch({ charDelayMs: value.trim() ? Number(value) : 0 }) }),
      note("The AI can set a wait per segment, up to 3 seconds. When unspecified, the per-character delay is used; the first segment shows immediately."),
      UI.Button({ text: "Save configuration", enabled: !view.busy, onClick: () => run(async () => {
        const rule = live.current.draft!;
        await withContext("main", { rule }, () => saveRule(rule)); update({ draft: null }); await reload();
      }) }),
      ...(draft.originalChatId ? [UI.Button({ text: "View original child conversation", enabled: !view.busy, onClick: () => run(async () => {
        const chatId = draft.chatId; await withContext("main", { chatId }, () => openOriginal(chatId));
      }) })] : []),
      ...(view.data.state.rules.some(rule => rule.chatId === draft.chatId) ? [UI.Button({ text: "Reconnect internal conversation", enabled: !view.busy, onClick: () => run(async () => {
        const chatId = draft.chatId;
        await withContext("main", { chatId }, () => reconnectChat(chatId));
        update({ draft: null }); await reload();
      }) }), note("Reconnecting keeps the old internal record and builds a new internal conversation from current presentation history; content unique to the old internal conversation is not copied. Use only when the connection is damaged.") ] : []),
      UI.TextButton({ text: "Back", enabled: !view.busy, onClick: () => update({ draft: null, error: "", confirmDelete: false }) }),
      ...(view.data.state.rules.some(rule => rule.chatId === draft.chatId) ? [UI.TextButton({ text: "Remove configuration", enabled: !view.busy, onClick: () => update({ confirmDelete: true }) })] : []),
    ]));
    if (view.confirmDelete) nodes.push(UI.AlertDialog({ title: "Remove Segmented Chat configuration?", text: "The current reply stops. The main conversation and original child conversation are both kept.", confirmText: "Remove", dismissText: "Cancel",
      onDismiss: () => update({ confirmDelete: false }), onConfirm: () => run(async () => {
        const chatId = draft.chatId; await withContext("main", { chatId }, () => removeRule(chatId)); update({ draft: null, confirmDelete: false }); await reload();
      }) }));
  } else {
    nodes.push(panel([
      UI.Text({ text: "Let the AI decide how to reply", style: "headlineSmall" }),
      note("After selecting a conversation, the AI organizes user-facing messages itself and shows them segment by segment. The full model reply, thinking and tool records stay in the Original Conversation child conversation."),
      UI.Button({ text: "Refresh status", enabled: !view.busy, onClick: () => run(reload) }),
    ]));
    for (const rule of view.data.state.rules) nodes.push(panel([
      UI.Text({ text: rule.title || "Untitled conversation", style: "titleMedium" }),
      note(rule.enabled ? "Segmented Chat enabled" : "Segmented Chat off"),
      UI.TextButton({ text: "Edit configuration", enabled: !view.busy, onClick: () => update({ draft: { ...rule }, error: "" }) }),
      ...(rule.originalChatId ? [UI.TextButton({ text: "View original child conversation", enabled: !view.busy, onClick: () => run(async () => { const chatId = rule.chatId; await withContext("main", { chatId }, () => openOriginal(chatId)); }) })] : []),
      ...(view.data.state.tasks.some(task => task.chatId === rule.chatId && ["queued", "running"].includes(task.status)) ? [UI.Button({ text: "Stop reply", enabled: !view.busy, onClick: () => run(async () => {
        const chatId = rule.chatId; await withContext("main", { chatId }, () => cancelChat(chatId)); await reload();
      }) })] : []),
    ]));
    nodes.push(UI.Text({ text: "Add conversation", style: "titleMedium" }));
    nodes.push(UI.OutlinedTextField({ label: "Search conversations", value: view.query, fillMaxWidth: true, singleLine: true, onValueChange: (query: string) => update({ query }) }));
    const candidates = view.data.chats.filter(chat => !view.data!.state.rules.some(rule => rule.chatId === chat.id) && `${chat.title} ${chat.id}`.toLowerCase().includes(view.query.toLowerCase()));
    for (const chat of candidates.slice(0, 30)) nodes.push(UI.TextButton({ text: chat.title || "Untitled conversation", key: chat.id, enabled: !view.busy, onClick: () => update({ draft: defaultRule(chat.id, chat.title) }) }));
    if (!candidates.length) nodes.push(note("No conversations available to add."));
    const tasks = view.data.state.tasks.slice(-12).reverse();
    if (tasks.length) {
      nodes.push(UI.Text({ text: "Recent replies", style: "titleMedium" }));
      for (const task of tasks) nodes.push(panel([
        UI.Text({ text: `${status[task.status]} - ${task.displayed} segments shown` }),
        note(task.input.text.slice(0, 120) || "Attachment message"),
        ...(task.error ? [UI.Text({ text: task.error, color: colors.error })] : []),
      ]));
    }
  }
  return UI.Box({ fillMaxSize: true, topBarTitle: UI.Text({ text: "AI Segmented Chat" }), onLoad: () => run(reload) },
    UI.LazyColumn({ fillMaxSize: true, padding: 16, spacing: 12 }, nodes));
}
