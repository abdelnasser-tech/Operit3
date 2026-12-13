import type { ComposeDslContext, ComposeNode } from "../../../../../types/v200/compose-dsl";
import { call } from "../rpc.js";
import type { AutoReplyParams, ConfigureParams, GroupReplyMode, InboundEvent, ReplyRole, Status } from "../model.js";
import { errorText } from "../model.js";

type Section = "status" | "connection" | "reply" | "diagnostics";
const groupReplyOptions: { mode: GroupReplyMode; label: string }[] = [
  { mode: "mentioned", label: "Reply only when @-mentioned" },
  { mode: "all", label: "Reply to all received group messages" },
  { mode: "ai", label: "AI judges whether to join in" },
];

/** Guides setup around connecting QQ, choosing a role and starting the bot. */
export default function settings(ctx: ComposeDslContext): ComposeNode {
  const [width, setWidth] = ctx.useState("layoutWidth", 0);
  const measure = ctx.Modifier.onSizeChanged(size => {
    if (size.width !== width) setWidth(size.width);
  });
  const initialized = ctx.useRef("initialized", false);
  const working = ctx.useRef("working", false);
  const [busy, setBusy] = ctx.useState("busy", "");
  const [status, setStatus] = ctx.useState<Status | null>("status", null);
  const [errors, setErrors] = ctx.useState<Record<string, string>>("errors", {});
  const [messages, setMessages] = ctx.useState<Record<string, string>>("messages", {});
  const [roles, setRoles] = ctx.useState<ReplyRole[]>("roles", []);
  const [roleError, setRoleError] = ctx.useState("roleError", "");
  const [events, setEvents] = ctx.useState<InboundEvent[] | null>("events", null);
  const [editConnection, setEditConnection] = ctx.useState("editConnection", false);
  const [advanced, setAdvanced] = ctx.useState("advanced", false);
  const [diagnostics, setDiagnostics] = ctx.useState("diagnostics", false);
  const [appId, setAppId] = ctx.useState("appId", "");
  const [secret, setSecret] = ctx.useState("secret", "");
  const [sandbox, setSandbox] = ctx.useState("sandbox", false);
  const [c2c, setC2c] = ctx.useState("c2c", true);
  const [group, setGroup] = ctx.useState("group", true);
  const [groupContext, setGroupContext] = ctx.useState<"shared" | "member">("groupContext", "shared");
  const [groupReplyMode, setGroupReplyMode] = ctx.useState<GroupReplyMode>("groupReplyMode", "mentioned");
  const [listenGroupMessages, setListenGroupMessages] = ctx.useState("listenGroupMessages", true);
  const [selection, setSelection] = ctx.useState("selection", "");
  const [instruction, setInstruction] = ctx.useState("instruction", "");
  const [chatGroup, setChatGroup] = ctx.useState("chatGroup", "QQ Bot");
  const [waifuProfile, setWaifuProfile] = ctx.useState("waifuProfile", "default");
  const [deadline, setDeadline] = ctx.useState("deadline", "120");
  const colors = ctx.MaterialTheme.colorScheme;

  /** Populates drafts only on first load; subsequent status reads never replace edits. */
  function initialize(value: Status): void {
    setStatus(value); setAppId(value.appId); setSandbox(value.useSandbox);
    setC2c(value.autoReply.config.c2cEnabled); setGroup(value.autoReply.config.groupEnabled);
    setGroupContext(value.autoReply.config.groupContext); setGroupReplyMode(value.autoReply.config.groupReplyMode);
    setListenGroupMessages(value.autoReply.config.listenGroupMessages);
    setSelection(value.autoReply.config.characterSelection); setInstruction(value.autoReply.config.assistantInstruction);
    setChatGroup(value.autoReply.config.chatGroup); setDeadline(String(value.autoReply.config.aiTimeoutMs / 1000));
    setWaifuProfile(value.waifuProfile);
  }

  /** Reads runtime state independently from all editable fields. */
  async function refresh(): Promise<void> {
    const result = await call({ action: "status" });
    if ("status" in result) setStatus(result.status);
  }

  /** Keeps outcomes beside their controls and rejects duplicate actions before a re-render. */
  async function operate(section: Section, label: string, operation: () => Promise<string>): Promise<void> {
    if (working.current) return;
    working.current = true; setBusy(label);
    setErrors({ ...errors, [section]: "" });
    setMessages({ ...messages, [section]: "" });
    let failureMessage = "";
    try {
      const message = await operation();
      setMessages({ ...messages, [section]: message });
    } catch (failure) {
      console.error("[qqbot.ui]", failure);
      failureMessage = errorText(failure);
      setErrors({ ...errors, [section]: failureMessage });
    } finally {
      try { await refresh(); }
      catch (failure) { setErrors({ ...errors, [section]: failureMessage || `Failed to read status: ${errorText(failure)}` }); }
      working.current = false; setBusy("");
    }
  }

  /** Requires usable current credentials without ever returning the saved secret to the UI. */
  function credentials(): ConfigureParams {
    if (appId.trim() === "") throw new Error("Enter the QQ bot AppID first.");
    if (secret.trim() === "" && (!status?.configured || appId.trim() !== status.appId)) throw new Error("Enter this bot AppSecret.");
    return { app_id: appId.trim(), use_sandbox: sandbox, ...(secret.trim() === "" ? {} : { app_secret: secret.trim() }) };
  }

  /** Converts user-facing seconds once and validates all reply settings before saving. */
  function replies(): AutoReplyParams {
    if (!c2c && !group) throw new Error("Select at least one reply scope: direct chats or group messages.");
    const seconds = Number(deadline);
    if (deadline.trim() === "" || !Number.isFinite(seconds) || !/^\d+(?:\.\d{1,3})?$/.test(deadline.trim()) || seconds < 1 || seconds > 600) throw new Error("Reply wait time must be 1 to 600 seconds.");
    if (waifuProfile.trim() === "") throw new Error("Enter the reply effect configuration; default is default.");
    return { c2c_enabled: c2c, group_enabled: group, group_context: groupContext, group_reply_mode: groupReplyMode, listen_group_messages: listenGroupMessages, character_selection: selection, assistant_instruction: instruction,
      chat_group: chatGroup.trim(), waifu_profile: waifuProfile.trim(), ai_timeout_ms: Math.round(seconds * 1000) };
  }

  /** Saves and verifies the values currently visible in the connection form. */
  async function connect(): Promise<void> {
    await operate("connection", "Verifying connection...", async () => {
      await call({ action: "configure", params: { ...credentials(), test_connection: true } });
      setSecret(""); setEditConnection(false);
      return "Access information saved and connection verified.";
    });
  }

  /** Saves reply edits without enabling a stopped bot. */
  async function saveReplies(): Promise<void> {
    await operate("reply", "Saving reply settings...", async () => {
      await call({ action: "auto_configure", params: { ...replies(), start_now: status?.autoReply.running === true } });
      return "Reply settings saved.";
    });
  }

  /** Starts with the current drafts; the backend owns persistence and authenticated startup. */
  async function start(): Promise<void> {
    await operate("reply", "Starting bot...", async () => {
      const connection = credentials(), reply = replies();
      await call({ action: "auto_configure", params: { ...reply, enabled: true, start_now: false } });
      await call({ action: "configure", params: { ...connection, listener_enabled: true, test_connection: true } });
      setSecret(""); setEditConnection(false);
      return "Bot started; send a message in QQ to try it. It resumes automatically next time the app opens.";
    });
  }

  /** Loads human-readable role choices through the declared character dependency. */
  async function loadRoles(): Promise<void> {
    setRoleError("");
    try {
      const result = await call({ action: "reply_roles" });
      if ("roles" in result) setRoles(result.roles);
    } catch (failure) { setRoleError(`Failed to read character list: ${errorText(failure)}`); }
  }

  function description(text: string): ComposeNode {
    return ctx.UI.Text({ text, style: "bodySmall", color: colors.onSurfaceVariant });
  }

  function field(key: string, label: string, value: string, update: (value: string) => void, options: { sensitive?: boolean; multiline?: boolean } = {}): ComposeNode {
    return ctx.UI.OutlinedTextField({ key, label, value, onValueChange: update, enabled: busy === "" && status !== null,
      singleLine: !options.multiline, minLines: options.multiline ? 3 : 1, maxLines: options.multiline ? 6 : 1,
      isPassword: options.sensitive === true, fillMaxWidth: true });
  }

  function toggle(key: string, label: string, checked: boolean, update: (value: boolean) => void): ComposeNode {
    return ctx.UI.Row({ fillMaxWidth: true, verticalAlignment: "center", spacing: 12 }, [
      ctx.UI.Text({ text: label, weight: 1 }), ctx.UI.Switch({ key, checked, onCheckedChange: update, enabled: busy === "" && status !== null }),
    ]);
  }

  function button(key: string, label: string, onClick: () => void | Promise<void>, primary = false): ComposeNode {
    return ctx.UI[primary ? "Button" : "TextButton"]({ key, text: label, onClick, enabled: busy === "" && status !== null, ...(primary ? { fillMaxWidth: true } : {}) });
  }

  function feedback(section: Section): ComposeNode[] {
    return [
      ...(errors[section] ? [ctx.UI.Text({ text: errors[section], color: colors.error, style: "bodyMedium" })] : []),
      ...(messages[section] ? [description(messages[section])] : []),
    ];
  }

  function card(key: string, title: string, children: ComposeNode[], highlight = false): ComposeNode {
    return ctx.UI.Card({ key, fillMaxWidth: true, containerColor: highlight ? colors.secondaryContainer : colors.surfaceContainerLow, shape: { cornerRadius: 16 } },
      ctx.UI.Column({ fillMaxWidth: true, padding: 16, spacing: 12 }, [ctx.UI.Text({ text: title, style: "titleMedium" }), ...children]));
  }

  const connectionChanged = status !== null && (appId.trim() !== status.appId || secret !== "" || sandbox !== status.useSandbox);
  const saved = status?.autoReply.config;
  const replyChanged = saved !== undefined && (c2c !== saved.c2cEnabled || group !== saved.groupEnabled || groupContext !== saved.groupContext || groupReplyMode !== saved.groupReplyMode || listenGroupMessages !== saved.listenGroupMessages || selection !== saved.characterSelection || instruction !== saved.assistantInstruction
    || chatGroup.trim() !== saved.chatGroup || waifuProfile.trim() !== status?.waifuProfile || Number(deadline) * 1000 !== saved.aiTimeoutMs);
  const active = status !== null && (status.service.status === "ready" || status.service.status === "connecting" || status.autoReply.running);
  const state = status === null ? "Reading status..." : !status.configured ? "QQ not connected yet" : {
    stopped: "Bot stopped", connecting: "Connecting to QQ...", ready: status.autoReply.running ? "Bot running" : "QQ connected, auto-reply not running", error: "QQ connection failed",
  }[status.service.status];
  const choices: ReplyRole[] = [{ selection: "", name: "Follow current character" }, { selection: "model:chat", name: "Model conversation" }, ...roles];
  if (!choices.some(role => role.selection === selection)) choices.push({ selection, name: "Saved character (not in the current list)" });
  const connectionFields: ComposeNode[] = status !== null && (editConnection || !status.configured) ? [
    description("Get the AppID and AppSecret from the bot management page of the QQ Open Platform."),
    field("appId", "AppID", appId, setAppId),
    field("secret", status.configured && appId.trim() === status.appId ? "AppSecret (saved, leave empty to keep)" : "AppSecret", secret, setSecret, { sensitive: true }),
    toggle("sandbox", "Use sandbox environment (test bot)", sandbox, setSandbox),
    button("connect", "Save and verify", connect, true),
  ] : [
    description(status === null ? "Reading access information..." : `AppID: ${status.appId} - ${status.useSandbox ? "Sandbox" : "Production"} - secret saved`),
    ...(connectionChanged ? [description("Access information has unsaved changes; starting saves and verifies them together.")] : []),
    button("editConnection", "Edit access information", () => setEditConnection(true)),
  ];

  const replyFields: ComposeNode[] = [
    ctx.UI.DropdownMenu({ key: "role", label: "Reply character", text: choices.find(role => role.selection === selection)!.name,
      enabled: busy === "" && status !== null, fillMaxWidth: true, onClick: index => setSelection(choices[index].selection) },
      choices.map(role => ctx.UI.Text({ text: role.name, paddingVertical: 8 }))),
    description("Each direct chat and group chat has its own conversation. Changing the character applies to new conversations; existing ones keep their original character."),
    ...(roleError ? [ctx.UI.Text({ text: roleError, color: colors.error }), button("reloadRoles", "Reload characters", loadRoles)] : []),
    toggle("c2c", "Reply to direct messages", c2c, setC2c),
    toggle("group", "Reply to group messages", group, setGroup),
    toggle("listenGroupMessages", "Record ordinary group member messages", listenGroupMessages, setListenGroupMessages),
    description("Save group messages actually received. The AI can read the latest 80, and bound chats also show new messages. Whether non-@ messages arrive depends on event permissions granted by the QQ Open Platform."),
    toggle("isolateMembers", "Isolate group context by member", groupContext === "member", enabled => setGroupContext(enabled ? "member" : "shared")),
    description(groupContext === "shared" ? "The group shares one conversation. A new message that triggers auto-reply interrupts the reply being generated. Different groups and direct chats are independent." : "Each member uses an independent AI conversation. A new message that triggers auto-reply only interrupts the same member reply, and earlier context returns only that member messages."),
    ctx.UI.DropdownMenu({ key: "groupReplyMode", label: "Group message reply condition",
      text: groupReplyOptions.find(option => option.mode === groupReplyMode)?.label ?? groupReplyOptions[0].label,
      enabled: busy === "" && status !== null, fillMaxWidth: true,
      onClick: index => { const option = groupReplyOptions[index]; if (option) setGroupReplyMode(option.mode); } },
      groupReplyOptions.map(option => ctx.UI.Text({ text: option.label, paddingVertical: 8 }))),
    ...(groupReplyMode === "ai" ? [description("Reply directly when @-mentioned. Ordinary group messages are first judged by the model with recent text. A reply is generated only after passing evaluation.")] : []),
    button("advanced", advanced ? "Collapse advanced settings" : "Advanced settings", () => setAdvanced(!advanced)),
  ];
  if (advanced) replyFields.push(
    field("deadline", "Reply wait time (seconds, 1-600)", deadline, setDeadline),
    field("instruction", "Reply requirements", instruction, setInstruction, { multiline: true }),
    field("chatGroup", "Chat history grouping", chatGroup, setChatGroup),
    field("waifuProfile", "Reply effect configuration", waifuProfile, setWaifuProfile),
    description("Default is default. Sentence splitting, emoji and similar effects are configured in the Waifu plugin."),
  );
  if (replyChanged) replyFields.push(button("saveReplies", "Save reply settings", saveReplies), description(active ? "Changes are not saved yet. After saving they apply to later replies." : "Changes are not saved yet. Starting the bot saves them too."));
  const stop = () => operate("reply", "Stopping bot...", async () => {
    await call({ action: "stop" });
    return "Bot stopped; it stays stopped next time the app opens.";
  });
  if (status?.autoReply.running || status?.service.status === "connecting") replyFields.push(button("stop", "Stop bot", stop, true));
  else {
    replyFields.push(button("start", connectionChanged || replyChanged ? "Save and start bot" : "Start bot", start, true));
    if (active) replyFields.push(button("stop", "Stop bot", stop));
  }
  replyFields.push(...feedback("reply"));

  const statusCard = card("statusCard", state, [
      description(status?.autoReply.running ? `Replied to ${status.autoReply.repliedCount} messages` : "Finish access and reply settings first, then start the bot."),
      ...(busy ? [description(busy)] : []),
      ...(status?.service.lastError ? [ctx.UI.Text({ text: `Connection error: ${status.service.lastError}`, color: colors.error })] : []),
      ...(status?.autoReply.lastError ? [ctx.UI.Text({ text: `Reply error: ${status.autoReply.lastError}`, color: colors.error })] : []),
      ctx.UI.TextButton({ key: "refresh", text: status === null ? "Reload configuration" : "Refresh status", enabled: busy === "", onClick: async () => {
        if (status === null) { initialized.current = false; await load(); }
        else await operate("status", "Refreshing status...", async () => { await refresh(); return ""; });
      } }),
      ...feedback("status"),
    ], status?.autoReply.running === true);
  const connectionCard = card("connectionCard", "1. Connect QQ", [...connectionFields, ...feedback("connection")]);
  const replyCard = card("replyCard", "2. Set up replies", replyFields);
  const children: ComposeNode[] = [
    ctx.UI.Text({ text: "QQ Bot", style: "headlineMedium" }),
    description("Connect QQ and pick a character to auto-reply to messages."),
    width >= 900
      ? ctx.UI.Row({ key: "qqbot-panes", fillMaxWidth: true, spacing: 20, verticalAlignment: "start" }, [
        ctx.UI.Column({ weight: 1, spacing: 16 }, [statusCard, connectionCard]),
        ctx.UI.Column({ weight: 1 }, [replyCard]),
      ])
      : ctx.UI.Column({ key: "qqbot-panes", fillMaxWidth: true, spacing: 16 }, [statusCard, connectionCard, replyCard]),
    button("diagnostics", diagnostics ? "Collapse diagnostics" : "Diagnostics", () => setDiagnostics(!diagnostics)),
  ];
  if (diagnostics) children.push(card("diagnosticsCard", "Diagnostics", [
    description(`Events received: ${status?.service.receivedCount ?? 0} - Pending: ${status?.queue.size ?? 0}/${status?.queue.capacity ?? 200}`),
    button("recentEvents", "View pending messages", () => operate("diagnostics", "Reading messages...", async () => {
      const result = await call({ action: "receive", params: { limit: 10, consume: false } });
      if ("events" in result) setEvents(result.events);
      return "";
    })),
    ...(events === null ? [] : events.length === 0 ? [description("No pending messages. Messages handled by auto-reply are in chat history.")] : events.map(event =>
      description(`${event.scene === "c2c" ? "Direct chat" : event.scene === "group" ? "Group message" : event.eventType} · ${event.timestamp || event.receivedAt}\n${event.content || "[Non-text message]"}`))),
    ...(status?.autoReply.deliveries ?? []).filter(item => item.state === "failed").flatMap(item => [
      description(`Reply incomplete - sent ${item.delivered} parts\n${item.error}\nRetrying may send duplicates; check the reply in QQ first.`),
      button(`retry:${item.key}`, "Retry after confirming", () => operate("diagnostics", "Recovering reply...", async () => { await call({ action: "retry_delivery", key: item.key }); return "Added to the reply queue."; })),
      button(`skip:${item.key}`, "Skip this reply", () => operate("diagnostics", "Skipping...", async () => { await call({ action: "retry_delivery", key: item.key, skip: true }); return "Reply skipped."; })),
    ]),
    ...feedback("diagnostics"),
    button("clearEvents", "Clear pending events", () => operate("diagnostics", "Clearing events...", async () => {
      const result = await call({ action: "clear" }); setEvents([]);
      return "clearedCount" in result ? `Cleared ${result.clearedCount} pending events.` : "";
    })),
  ]));

  /** Loads drafts once, leaving a failed initial load available for an explicit retry. */
  async function load(): Promise<void> {
    if (initialized.current || working.current) return;
    initialized.current = true; working.current = true; setBusy("Reading configuration...");
    try {
      const result = await call({ action: "status" });
      if ("status" in result) initialize(result.status);
      setErrors({ ...errors, status: "" });
    } catch (failure) { initialized.current = false; setErrors({ ...errors, status: `Failed to read configuration: ${errorText(failure)}` }); }
    finally { working.current = false; setBusy(""); }
    await loadRoles();
  }

  return ctx.UI.LazyColumn({ fillMaxSize: true, modifier: measure, padding: 16, spacing: 16, onLoad: load }, children);
}
