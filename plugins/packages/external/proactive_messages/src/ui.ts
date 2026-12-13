import type { ComposeDslContext, ComposeNode } from "../../../../types/v200/compose-dsl";
import { defaultRule, pending, type Rule } from "./model";
import type { Snapshot } from "./service";

declare function snapshot(includeChats: boolean): Promise<Snapshot>;
declare function saveRule(rule: Rule): Promise<Snapshot>;
declare function removeRule(chatId: string): Promise<void>;
declare function prepare(): Promise<void>;
declare function setForeground(value: boolean): Promise<void>;

type Page = "home" | "picker" | "rules" | "editor" | "activity";
type NumericField = "intervalMinutes" | "randomMinutes" | "probability" | "prepareCount";
interface View {
  page: Page;
  snapshot: Snapshot | null;
  query: string;
  offset: number;
  draft: Rule | null;
  numeric: Partial<Record<NumericField, string>>;
  busy: boolean;
  error: string;
  confirmDelete: boolean;
  advanced: boolean;
}
const titles = { home: "AI Proactive Messages", picker: "Select conversation", rules: "Conversation rules", editor: "Edit rule", activity: "Send plans and records" };
const labels = { preparing: "Preparing", ready: "Waiting to prepare", scheduling: "Preparing and scheduling", scheduled: "Scheduled by system", delivering: "Sending", delivered: "Written to conversation", skipped: "Skipped", failed: "Failed", cancelled: "Cancelled", invalidated: "Context changed" };
const pageSize = 6;

function planTime(timestamp: number): string {
  const date = new Date(timestamp);
  const today = new Date();
  const day = date.toDateString() === today.toDateString() ? "Today" : `${date.getMonth() + 1}/${date.getDate()}`;
  return `${day} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export default function screen(ctx: ComposeDslContext): ComposeNode {
  const UI = ctx.UI;
  const colors = ctx.MaterialTheme.colorScheme;
  const [view, setView] = ctx.useState<View>("proactive-workspace", {
    page: "home", snapshot: null, query: "", offset: 0, draft: null, numeric: {}, busy: false, error: "", confirmDelete: false, advanced: false,
  });
  const live = ctx.useRef("proactive-live", view);
  live.current = view;
  function update(patch: Partial<View>): void {
    live.current = { ...live.current, ...patch };
    setView(live.current);
  }
  async function run(action: () => Promise<void>): Promise<void> {
    if (live.current.busy) return;
    update({ busy: true, error: "" });
    try { await action(); }
    catch (error) { update({ error: String(error) }); }
    finally { update({ busy: false }); }
  }
  async function reload(includeChats = false): Promise<void> {
    update({ snapshot: await withContext("main", { includeChats }, () => snapshot(includeChats)) });
  }
  function go(page: Page): void { update({ page, error: "", confirmDelete: false }); }
  function edit(rule: Rule): void { update({ page: "editor", draft: { ...rule }, numeric: {}, error: "", advanced: false }); }
  function patchDraft(changes: Partial<Rule>): void {
    if (live.current.draft) update({ draft: { ...live.current.draft, ...changes } });
  }
  function note(text: string): ComposeNode {
    return UI.Text({ text, style: "bodySmall", color: colors.onSurfaceVariant });
  }
  function panel(children: ComposeNode[], highlight = false): ComposeNode {
    return UI.Card({ fillMaxWidth: true, shape: { cornerRadius: 20 }, elevation: 0,
      containerColor: highlight ? colors.primaryContainer : colors.surfaceContainerLow },
    UI.Column({ fillMaxWidth: true, padding: highlight ? 22 : 16, spacing: 12 }, children));
  }
  function entry(key: string, icon: string, title: string, detail: string, open: () => void): ComposeNode {
    return UI.Surface({ key, fillMaxWidth: true, shape: { cornerRadius: 14 }, containerColor: colors.surfaceContainerLow,
      onClick: () => { if (!live.current.busy) open(); } },
    UI.Row({ padding: 16, spacing: 14, verticalAlignment: "center" }, [
      UI.Icon({ name: icon, size: 22, tint: colors.primary }),
      UI.Column({ weight: 1, spacing: 3 }, [UI.Text({ text: title, style: "titleMedium", maxLines: 2, overflow: "ellipsis" }), ...(detail ? [note(detail)] : [])]),
      UI.Icon({ name: "chevronRight", size: 18, tint: colors.onSurfaceVariant }),
    ]));
  }
  function field(label: string, value: string, onValueChange: (value: string) => void, lines = 1): ComposeNode {
    return UI.OutlinedTextField({ key: label, label, value, fillMaxWidth: true, enabled: !view.busy,
      singleLine: lines === 1, minLines: lines, onValueChange });
  }
  function numericField(title: string, key: NumericField): ComposeNode {
    return field(title, view.numeric[key] ?? String(view.draft![key]), value => {
      update({ numeric: { ...live.current.numeric, [key]: value } });
      patchDraft({ [key]: value.trim() ? Number(value) : NaN });
    });
  }

  const data = view.snapshot;
  const rules = data?.state.rules ?? [];
  const jobs = data?.state.jobs ?? [];
  const draft = view.draft;
  const existing = rules.some(rule => rule.chatId === draft?.chatId);
  const nodes: ComposeNode[] = [];
  if (view.page !== "home") {
    const back = view.page === "editor" ? (existing ? "rules" : "picker") : "home";
    nodes.push(UI.Row({ verticalAlignment: "center", spacing: 8 }, [
      UI.Text({ weight: 1, text: view.page === "editor" && !existing ? "New rule" : titles[view.page], style: "titleLarge" }),
      UI.TextButton({ text: view.page === "editor" ? "Cancel" : "Back to overview", enabled: !view.busy, onClick: () => go(back) }),
    ]));
  }
  if (view.error) nodes.push(UI.Text({ text: view.error, color: colors.error }));
  if (!data) {
    if (view.error) nodes.push(UI.Button({ text: "Retry", enabled: !view.busy, onClick: () => run(loadHome) }));
    else nodes.push(note("Reading proactive message settings..."));
  } else if (view.page === "home") {
    const enabled = rules.filter(rule => rule.enabled).length;
    const upcoming = jobs.filter(job => job.status === "scheduled" && job.dueAt > Date.now()).sort((first, second) => first.dueAt - second.dueAt)[0];
    const waiting = jobs.filter(pending).length;
    nodes.push(panel([
      UI.Row({ spacing: 8, verticalAlignment: "center" }, [UI.Icon({ name: "schedule", size: 18, tint: colors.onPrimaryContainer }),
        UI.Text({ text: upcoming ? "Next send" : "Proactive Messages", style: "labelLarge", color: colors.onPrimaryContainer })]),
      UI.Text({ text: upcoming ? planTime(upcoming.dueAt) : enabled ? "Waiting to be scheduled" : rules.length ? "All rules are off" : "Add the first conversation", style: "headlineMedium", color: colors.onPrimaryContainer }),
      UI.Text({ text: upcoming ? `To "${upcoming.title || upcoming.chatId}"` : enabled ? "After a message is prepared, the send time shows here." : rules.length ? "After enabling in conversation rules, the AI prepares messages on the set schedule." : "Set a send rhythm and let the AI contact you proactively.", style: "bodyMedium", color: colors.onPrimaryContainer, maxLines: 2, overflow: "ellipsis" }),
      UI.Button({ text: rules.length >= 8 ? "Limit of 8 conversations reached" : "Add conversation", enabled: !view.busy && rules.length < 8, onClick: () => run(async () => {
        await reload(true);
        update({ page: "picker", query: "", offset: 0 });
      }) }),
    ], true),
    entry("rules", "tune", titles.rules, `${rules.length} conversations - ${enabled} enabled`, () => go("rules")),
    entry("activity", "history", titles.activity, waiting ? `${waiting} pending plans` : "No pending plans", () => go("activity")));
  } else if (view.page === "picker") {
    const available = data.chats.filter(chat => !rules.some(rule => rule.chatId === chat.id));
    const query = view.query.trim().toLowerCase();
    const matches = available.filter(chat => (chat.title || chat.id).toLowerCase().includes(query));
    nodes.push(field("Search conversations", view.query, value => update({ query: value, offset: 0 })));
    const rows: ComposeNode[] = [];
    for (const chat of matches.slice(view.offset, view.offset + pageSize)) {
      if (rows.length) rows.push(UI.HorizontalDivider({ color: colors.outlineVariant, thickness: 1 }));
      rows.push(UI.Surface({ key: chat.id, containerColor: colors.surface, onClick: () => edit(defaultRule(chat.id, chat.title)) },
        UI.Row({ fillMaxWidth: true, paddingVertical: 14, spacing: 12, verticalAlignment: "center" }, [
          UI.Icon({ name: "chatBubbleOutline", size: 18, tint: colors.onSurfaceVariant }),
          UI.Text({ text: chat.title || chat.id, weight: 1, style: "bodyLarge", maxLines: 2, overflow: "ellipsis" }),
          UI.Icon({ name: "chevronRight", size: 16, tint: colors.onSurfaceVariant }),
        ])));
    }
    if (rows.length) nodes.push(UI.Column({ fillMaxWidth: true }, rows));
    if (!matches.length) nodes.push(note(!data.chats.length ? "No conversations yet. Create a conversation, then add a rule." : !available.length ? "All conversations already have rules configured." : "No matching conversations; try other keywords."));
    if (matches.length > pageSize) nodes.push(UI.Row({ fillMaxWidth: true, horizontalArrangement: "spaceBetween", verticalAlignment: "center" }, [
      UI.TextButton({ text: "Previous page", enabled: view.offset > 0, onClick: () => update({ offset: view.offset - pageSize }) }),
      note(`${1 + Math.floor(view.offset / pageSize)} / ${Math.ceil(matches.length / pageSize)}`),
      UI.TextButton({ text: "Next page", enabled: view.offset + pageSize < matches.length, onClick: () => update({ offset: view.offset + pageSize }) }),
    ]));
  } else if (view.page === "rules") {
    for (const rule of rules) nodes.push(entry(rule.chatId, rule.enabled ? "notificationsActive" : "notificationsOff", rule.title || rule.chatId,
      `${rule.enabled ? "On" : "Off"} - ${rule.intervalMinutes}${rule.randomMinutes ? `～${rule.intervalMinutes + rule.randomMinutes}` : ""} minutes - ${rule.probability}% trigger`, () => edit(rule)));
    if (!rules.length) nodes.push(note("No rules yet. Go back home and add the first conversation."));
    else nodes.push(note("Before disabling or uninstalling the plugin, turn rules off first to cancel scheduled messages."));
  } else if (view.page === "editor" && draft) {
    nodes.push(panel([
      UI.Text({ text: draft.title || draft.chatId, style: "titleLarge" }),
      UI.Row({ verticalAlignment: "center", spacing: 12 }, [UI.Text({ text: "Enable proactive messages", weight: 1 }), UI.Switch({ checked: draft.enabled, enabled: !view.busy, onCheckedChange: enabled => patchDraft({ enabled }) })]),
    ]), panel([
      UI.Text({ text: "Send rhythm", style: "titleMedium" }),
      numericField("Fixed interval (1-10080 minutes)", "intervalMinutes"), numericField("Trigger probability (0-100%)", "probability"),
      UI.TextButton({ text: view.advanced ? "Collapse advanced settings" : "Advanced settings", onClick: () => update({ advanced: !view.advanced }) }),
      ...(view.advanced ? [numericField("Random extra (0-10080 minutes)", "randomMinutes"), numericField("Prepare ahead count (1-8)", "prepareCount")] : []),
    ]), panel([
      UI.Text({ text: "Message content", style: "titleMedium" }), field("Prompt", draft.prompt, prompt => patchDraft({ prompt }), 4),
      note("The AI uses the target conversation character, model, memory and summarized context. After the conversation or character changes, old plans expire and are prepared again in the foreground."),
    ]), note("Saving cancels the existing reservation. Enabled rules prepare messages again."),
    UI.Button({ text: view.busy ? "Processing..." : "Save rule", enabled: !view.busy, onClick: () => run(async () => {
      const input = live.current.draft!;
      const saved = await withContext("main", { input }, () => saveRule(input));
      update({ snapshot: saved, draft: null, page: "rules" });
    }) }));
    if (existing) nodes.push(UI.TextButton({ text: "Delete rule", enabled: !view.busy, onClick: () => update({ confirmDelete: true }) }));
    if (view.confirmDelete) nodes.push(UI.AlertDialog({ title: "Delete this rule?", text: "Scheduled messages for this conversation are also cancelled.", confirmText: "Delete", dismissText: "Cancel",
      onDismissRequest: () => update({ confirmDelete: false }), onDismiss: () => update({ confirmDelete: false }), onConfirm: () => run(async () => {
        update({ confirmDelete: false });
        const chatId = draft.chatId;
        await withContext("main", { chatId }, () => removeRule(chatId));
        go("rules");
        await reload();
      }) }));
  } else if (view.page === "activity") {
    nodes.push(note("Written to conversation means the message was saved; interface visibility is not yet confirmed. Notification results show separately."));
    nodes.push(UI.Row({ spacing: 8 }, [UI.Button({ text: view.busy ? "Processing..." : "Add send plans", enabled: !view.busy, onClick: () => run(async () => {
      await withContext("main", {}, () => prepare());
      await reload();
    }) }), UI.TextButton({ text: "Refresh", enabled: !view.busy, onClick: () => run(() => reload()) })]));
    const upcoming = jobs.filter(pending).sort((first, second) => first.dueAt - second.dueAt);
    const history = jobs.filter(job => !pending(job)).sort((first, second) => second.dueAt - first.dueAt).slice(0, 48);
    for (const [title, items] of [["Pending", upcoming], ["Recent records", history]] as const) {
      if (items.length) nodes.push(UI.Text({ text: title, style: "titleMedium" }));
      for (const job of items) nodes.push(panel([
        UI.Text({ text: job.title || job.chatId, style: "titleSmall" }), note(`${labels[job.status]} · ${new Date(job.dueAt).toLocaleString()}`),
        ...(job.text ? [UI.Text({ text: job.text, maxLines: 4, overflow: "ellipsis" })] : []),
        ...(job.error ? [UI.Text({ text: job.error, color: colors.error })] : []),
        ...(job.notificationError ? [UI.Text({ text: `Notification failed: ${job.notificationError}`, color: colors.error })]
          : job.notificationRegistered ? [note("The notification request was accepted by the system host; actual display is up to the system.")]
          : job.notificationAttempted ? [note("Notification requested; acceptance is not yet confirmed.")] : []),
      ]));
    }
    if (!jobs.length) nodes.push(note("No send plans or records yet. After enabling a conversation rule, progress shows here."));
  }
  async function loadHome(): Promise<void> {
    await withContext("main", {}, () => setForeground(true));
    await reload();
  }
  return UI.Box({ fillMaxSize: true, topBarTitle: UI.Text({ text: titles.home }), onLoad: () => run(loadHome) },
    UI.LazyColumn({ key: view.page, fillMaxSize: true, padding: 16, spacing: 12 }, nodes));
}
