import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { GlobalMemoryPreferences, MemoryAutoSaveStatus, MemoryRecallSettings, Request, RequestOutput } from "./model";
import { MEMORY_RECALL_LIMIT_RANGE } from "./storage/state";
import { chatIdentity } from "./ui-contributions";
import { definition } from "./definition";

/** Calls the same serialized main-runtime service used by the memory editor and scheduler. */
function request<R extends Request>(input: R): Promise<RequestOutput<R>> {
  return ToolPkg.ipc.call<R, RequestOutput<R>>("memory.request", input, { targetRuntime: "main" });
}

/** Preserves the main branch's four exact summaries. */
export function memorySummary(preferences: GlobalMemoryPreferences): string {
  if (preferences.userDescriptionEnabled) return preferences.autoUpdateEnabled ? "User profile · Memory library updates" : "User profile";
  return preferences.autoUpdateEnabled ? "Memory library updates" : "Off";
}

/** Preserves the main branch's queue text, including its threshold and error suffix. */
export function memoryQueueDescription(queue: MemoryAutoSaveStatus | null): string {
  if (queue === null) return "No queue status yet. Auto extraction checks the current memory library periodically.";
  return `Pending ${queue.pendingCandidates} · ${queue.pendingChats} chats\n`
    + `Processing ${queue.processingCandidates} · Failed ${queue.failedCandidates}\n`
    + `Next check: in about ${queue.minutesUntilNextRun} minutes\n\n`
    + "Automatic checks need at least 5 candidates; waiting until there are enough. Manual updates are not subject to this threshold."
    + (queue.lastError === "" ? "" : "\n\n" + queue.lastError);
}

/** Reproduces the original memory group while keeping all state, rendering and operations in the plugin. */
export function renderMemoryMenu(ctx: ComposeDslContext): ComposeNode {
  const [chatId] = ctx.useState<string | null>("chatId", null);
  if (chatId !== null) chatIdentity(chatId, "memory menu chatId");
  const owner = ctx.useRef("memory-menu-chat", chatId);
  const [available, setAvailable] = ctx.useState<boolean | null>("memory-menu-available", null);
  const [preferences, setPreferences] = ctx.useState<GlobalMemoryPreferences | null>("memory-menu-preferences", null);
  const [recall, setRecall] = ctx.useState<MemoryRecallSettings | null>("memory-menu-recall", null);
  const [limitInput, setLimitInput] = ctx.useState("memory-recall-limit-input", "3");
  const [queue, setQueue] = ctx.useState<MemoryAutoSaveStatus | null>("memory-menu-queue", null);
  const [expanded, setExpanded] = ctx.useState("memory-menu-expanded", false);
  const [busy, setBusy] = ctx.useState("memory-menu-busy", false);
  const liveBusy = ctx.useRef("memory-menu-busy-live", false);
  const started = ctx.useRef("memory-menu-started", false);
  const colors = ctx.MaterialTheme.colorScheme;
  /** Rejects actions retained after the host changes the chat owner. */
  function assertOwner(): void {
    const [current] = ctx.useState<string | null>("chatId", null);
    if (current !== owner.current) throw new Error("Memory menu chat owner changed");
  }
  assertOwner();
  /** Reads current queue status only when the menu or a user action requests it. */
  async function refreshQueue(): Promise<void> {
    assertOwner();
    if (chatId === null) return;
    const value = await request({ action: "readChatMemoryAutoSaveStatus", chatId });
    assertOwner(); setQueue(value);
  }
  /** Loads memory controls for every conversation; model-only chats use the shared global library. */
  async function load(): Promise<void> {
    assertOwner(); if (started.current) return; started.current = true;
    setAvailable(true);
    const value = await request({ action: "readGlobalMemoryPreferences" }); assertOwner(); setPreferences(value);
    const recallValue = await request({ action: "readMemoryRecallSettings" }); assertOwner(); setRecall(recallValue); setLimitInput(String(recallValue.limit));
    await refreshQueue();
  }
  /** Reads current status before presenting the user-requested explanation. */
  async function showInfo(): Promise<ToolPkg.JsonValue> {
    await refreshQueue(); assertOwner();
    const [current] = ctx.useState<MemoryAutoSaveStatus | null>("memory-menu-queue", null);
    return { type: "toolpkg.ui.present", routeId: `toolpkg:${definition.id}:ui:memory-status`, input: { description: memoryQueueDescription(current) } };
  }
  /** Writes the same global preference consumed by prompt composition or the automatic job scheduler. */
  async function toggle(key: keyof GlobalMemoryPreferences): Promise<void> {
    assertOwner();
    const [current] = ctx.useState<GlobalMemoryPreferences | null>("memory-menu-preferences", null);
    if (current === null) throw new Error("Memory preferences are not loaded");
    const value = await request({ action: "writeGlobalMemoryPreference", key, value: !current[key] });
    assertOwner(); setPreferences(value);
  }
  /** Commits the full recall settings consumed by the built-in prompt finalize hook. */
  async function writeRecall(settings: MemoryRecallSettings): Promise<void> {
    assertOwner();
    const value = await request({ action: "writeMemoryRecallSettings", settings });
    assertOwner(); setRecall(value);
  }
  /** Commits the recall switch consumed by the built-in prompt finalize hook. */
  async function toggleRecall(): Promise<void> {
    const [current] = ctx.useState<MemoryRecallSettings | null>("memory-menu-recall", null);
    if (current === null) throw new Error("Memory recall settings are not loaded");
    await writeRecall({ ...current, enabled: !current.enabled });
  }
  /** Commits the repeat switch that decides whether per-chat snapshots exclude delivered memories. */
  async function toggleRecallRepeat(): Promise<void> {
    const [current] = ctx.useState<MemoryRecallSettings | null>("memory-menu-recall", null);
    if (current === null) throw new Error("Memory recall settings are not loaded");
    await writeRecall({ ...current, allowRepeated: !current.allowRepeated });
  }
  /** Commits the per-turn injection count inside the shared validated range. */
  async function changeRecallLimit(limit: number): Promise<void> {
    const [current] = ctx.useState<MemoryRecallSettings | null>("memory-menu-recall", null);
    if (current === null) throw new Error("Memory recall settings are not loaded");
    if (limit === current.limit) return;
    await writeRecall({ ...current, limit });
  }
  /** Commits every typed count that forms a valid value; invalid text stays local until corrected. */
  function changeRecallLimitInput(value: string): Promise<void> | void {
    setLimitInput(value);
    const limit = Number(value);
    if (!Number.isInteger(limit) || limit < MEMORY_RECALL_LIMIT_RANGE.min || limit > MEMORY_RECALL_LIMIT_RANGE.max) return;
    if (recall !== null && limit === recall.limit) return;
    return changeRecallLimit(limit);
  }
  /** Runs real extraction once and sends the original completion or failure text to the generic snackbar host. */
  async function manual(): Promise<ToolPkg.JsonValue> {
    assertOwner(); if (liveBusy.current || chatId === null) return null;
    liveBusy.current = true; setBusy(true);
    try {
      await request({ action: "updateCurrentChatMemory", chatId }); assertOwner(); await refreshQueue();
      return { type: "toolpkg.ui.message", message: "Memory extraction complete" };
    } catch (error) {
      assertOwner(); return { type: "toolpkg.ui.message", message: "Memory extraction failed: " + String(error) };
    } finally { liveBusy.current = false; assertOwner(); setBusy(false); }
  }
  /** Returns every failed record to the pending queue and reports the actual requeued count. */
  async function retryFailed(): Promise<ToolPkg.JsonValue> {
    assertOwner(); if (liveBusy.current || chatId === null) return null;
    liveBusy.current = true; setBusy(true);
    try {
      const result = await request({ action: "retryFailedCandidates", chatId }); assertOwner(); await refreshQueue();
      return { type: "toolpkg.ui.message", message: "Re-queued " + result.retried + " failed candidates" };
    } catch (error) {
      assertOwner(); return { type: "toolpkg.ui.message", message: "Failed to retry failed candidates: " + String(error) };
    } finally { liveBusy.current = false; assertOwner(); setBusy(false); }
  }
  /** Deletes every terminal failed record and reports the actual cleared count. */
  async function clearFailed(): Promise<ToolPkg.JsonValue> {
    assertOwner(); if (liveBusy.current || chatId === null) return null;
    liveBusy.current = true; setBusy(true);
    try {
      const result = await request({ action: "clearFailedCandidates", chatId }); assertOwner(); await refreshQueue();
      return { type: "toolpkg.ui.message", message: "Cleared " + result.cleared + " failed records" };
    } catch (error) {
      assertOwner(); return { type: "toolpkg.ui.message", message: "Failed to clear failed records: " + String(error) };
    } finally { liveBusy.current = false; assertOwner(); setBusy(false); }
  }
  /** Creates the compact icon shared by memory menu rows. */
  function icon(name: string, color = colors.onSurfaceVariant): ComposeNode { return ctx.UI.Icon({ name, size: 16, tint: color }); }
  /** Reproduces the 32-pixel rows and 40-by-28 compact switches without a separate card. */
  function switchRow(key: string, name: string, title: string, checked: boolean, toggleRow: () => Promise<void>): ComposeNode {
    return ctx.UI.Row({ key: "memory-" + key, fillMaxWidth: true, paddingHorizontal: 12, verticalAlignment: "center",
      modifier: ctx.Modifier.heightIn({ minHeight: 32 }), onClick: () => toggleRow() }, [
      icon(name, checked ? colors.primary : colors.onSurfaceVariant), ctx.UI.Spacer({ width: 12 }),
      ctx.UI.Text({ text: title, style: "bodySmall", color: colors.onSurface, maxLines: 1, overflow: "ellipsis", weight: 1 }),
      ctx.UI.Text({ text: checked ? "On" : "Off", style: "bodySmall", color: colors.primary, fontWeight: "600" }),
      ctx.UI.Spacer({ width: 8 }), ctx.UI.Switch({ checked, width: 40, height: 28, onCheckedChange: () => toggleRow() }),
    ]);
  }
  /** Reproduces the injection-count row whose numeric input commits every valid typed value. */
  function limitInputRow(title: string): ComposeNode {
    return ctx.UI.Row({ key: "memory-recallLimit", fillMaxWidth: true, paddingHorizontal: 12, verticalAlignment: "center",
      modifier: ctx.Modifier.heightIn({ minHeight: 32 }) }, [
      icon("Tune"), ctx.UI.Spacer({ width: 12 }),
      ctx.UI.Text({ text: title, style: "bodySmall", color: colors.onSurface, maxLines: 1, overflow: "ellipsis", weight: 1 }),
      ctx.UI.Spacer({ width: 8 }),
      ctx.UI.TextField({ key: "memory-recall-limit-input", value: limitInput, singleLine: true,
        placeholder: "1-" + MEMORY_RECALL_LIMIT_RANGE.max, onValueChange: changeRecallLimitInput,
        style: { fontSize: 13 },
        decoration: { isDense: true, contentPadding: { vertical: 8 } },
        modifier: ctx.Modifier.width(72) }),
    ]);
  }
  if (available === false) return ctx.UI.Box({ key: "memory-menu-unavailable" });
  if (preferences === null) return ctx.UI.Box({ key: "memory-menu-loading", onLoad: load });
  const children: ComposeNode[] = [ctx.UI.Row({ key: "memory-section-header", fillMaxWidth: true, paddingHorizontal: 12, verticalAlignment: "center",
    modifier: ctx.Modifier.heightIn({ minHeight: 36 }), onClick: () => { assertOwner(); setExpanded(!expanded); } }, [
    icon("DataObjectOutlined", colors.onSurfaceVariant.copy({ alpha: 0.7 })), ctx.UI.Spacer({ width: 12 }),
    ctx.UI.Text({ text: "Memory", style: "bodySmall" }), ctx.UI.Spacer({ width: 8 }),
    ctx.UI.Text({ text: memorySummary(preferences), style: "bodySmall", color: colors.primary, fontWeight: "600", textAlign: "end", maxLines: 1, overflow: "ellipsis", weight: 1 }),
    ctx.UI.IconButton({ key: "memory-info", tooltip: "Memory status info", width: 24, height: 28, contentPadding: { horizontal: 0, vertical: 0 },
      onClick: showInfo,
      content: ctx.UI.Icon({ name: "InfoOutline", size: 16, tint: colors.onSurfaceVariant.copy({ alpha: 0.7 }) }) }),
    ctx.UI.Spacer({ width: 6 }), ctx.UI.Icon({ name: expanded ? "KeyboardArrowUp" : "KeyboardArrowDown", size: 20, tint: colors.onSurfaceVariant }),
  ])];
  if (expanded) {
    const sectionChildren: ComposeNode[] = [
      switchRow("userDescriptionEnabled", "AssignmentIndOutlined", "Provide user profile", preferences.userDescriptionEnabled, () => toggle("userDescriptionEnabled")),
      switchRow("autoUpdateEnabled", preferences.autoUpdateEnabled ? "Save" : "SaveOutlined", "Auto-update memory library", preferences.autoUpdateEnabled, () => toggle("autoUpdateEnabled")),
      switchRow("memoryRecall", "AutoAwesome", "Auto-retrieve and inject memories", recall !== null && recall.enabled, toggleRecall),
      limitInputRow("Memory injection count"),
      switchRow("memoryRecallRepeat", "Repeat", "Allow repeated hits", recall !== null && recall.allowRepeated, toggleRecallRepeat),
      ctx.UI.Row({ key: "memory-manual", fillMaxWidth: true, paddingHorizontal: 12, verticalAlignment: "center",
        modifier: ctx.Modifier.heightIn({ minHeight: 32 }), ...(!busy && chatId !== null ? { onClick: manual } : {}) }, [
        icon("SaveOutlined"), ctx.UI.Spacer({ width: 12 }),
        ctx.UI.Text({ text: busy ? "Updating memory…" : "Update memory manually", style: "bodySmall", maxLines: 2, overflow: "ellipsis", weight: 1,
          color: !busy && chatId !== null ? colors.onSurface : colors.onSurfaceVariant.copy({ alpha: 0.45 }) }),
      ]),
    ];
    /** Exposes recovery only while real failed records remain in the owner queue. */
    if (queue !== null && queue.failedCandidates > 0) {
      const enabled = !busy && chatId !== null;
      sectionChildren.push(
        ctx.UI.Row({ key: "memory-retry-failed", fillMaxWidth: true, paddingHorizontal: 12, verticalAlignment: "center",
          modifier: ctx.Modifier.heightIn({ minHeight: 32 }), ...(enabled ? { onClick: retryFailed } : {}) }, [
          icon("Refresh"), ctx.UI.Spacer({ width: 12 }),
          ctx.UI.Text({ text: "Retry failed candidates (" + queue.failedCandidates + ")", style: "bodySmall", maxLines: 1, overflow: "ellipsis", weight: 1,
            color: enabled ? colors.onSurface : colors.onSurfaceVariant.copy({ alpha: 0.45 }) }),
        ]),
        ctx.UI.Row({ key: "memory-clear-failed", fillMaxWidth: true, paddingHorizontal: 12, verticalAlignment: "center",
          modifier: ctx.Modifier.heightIn({ minHeight: 32 }), ...(enabled ? { onClick: clearFailed } : {}) }, [
          icon("DeleteOutline"), ctx.UI.Spacer({ width: 12 }),
          ctx.UI.Text({ text: "Clear failed records (" + queue.failedCandidates + ")", style: "bodySmall", maxLines: 1, overflow: "ellipsis", weight: 1,
            color: enabled ? colors.onSurface : colors.onSurfaceVariant.copy({ alpha: 0.45 }) }),
        ]),
      );
    }
    children.push(ctx.UI.Column({ key: "memory-section-children", modifier: ctx.Modifier.padding(12, 0, 8, 4) }, sectionChildren));
  }
  return ctx.UI.Column({ key: "memory-section", fillMaxWidth: true }, children);
}
