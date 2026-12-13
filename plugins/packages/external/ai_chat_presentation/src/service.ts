import type { Chat } from "../../../../types/v200/chat";
import type { Storage } from "../../../../types/v200/storage";
import { defaultRule, validateRule, validateSegments, validateState, type PublishRequest, type Rule, type Segment, type State, type Task } from "./model";

export interface Snapshot { state: State; chats: { id: string; title: string }[] }
interface Batch { fingerprint: string; segments: Segment[]; next: number; timestamps: number[] }
interface Session { id: string; task: Task; assistantTimestamp: number | null; lastTimestamp: number; batches: Map<string, Batch>; queue: Promise<unknown> }
let state: State | null = null;
let opening: Promise<State> | null = null;
let store: Storage.DataStore | null = null;
let mutations: Promise<unknown> = Promise.resolve();
let storageFailure: Error | null = null;
const workers = new Map<string, Promise<void>>();
const sessions = new Map<string, Session>();
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error);
const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));
const identity = (): string => `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
function serial<T>(action: () => Promise<T>): Promise<T> {
  const operation = mutations.then(action);
  mutations = operation.catch(() => {});
  return operation;
}
async function persist(): Promise<void> {
  if (storageFailure) throw storageFailure;
  if (!store || !state) throw new Error("Segmented Chat storage is not open yet");
  try { const saved = clone(state); await store.edit(preferences => { preferences.set("state", saved); }); }
  catch (error) { storageFailure = new Error(`Segmented Chat save failed: ${errorText(error)}`); throw storageFailure; }
}
async function open(): Promise<State> {
  if (storageFailure) throw storageFailure;
  if (state) return state;
  if (opening) return opening;
  opening = (async () => {
    store = await Tools.Storage.dataStore.open({ path: `${ToolPkg.getLocalDataDir()}/ai-chat-presentation.preferences.json` });
    const saved = (await store.data()).get<unknown>("state");
    if (saved === undefined) state = { version: 2, rules: [], tasks: [] };
    else state = clone(validateState(saved));
    for (const task of state.tasks) if (task.status === "running" || task.status === "queued") {
      task.status = "interrupted";
      task.error = "The app or plugin restarted; check the original child conversation, then send again";
    }
    await persist();
    return state;
  })();
  try { return await opening; } finally { opening = null; }
}
function binding(chatId: string): Rule | undefined { return state?.rules.find(rule => rule.chatId === chatId); }
function link(rule: Rule, display: number, original: number): void {
  const existing = rule.links.find(item => item.display === display);
  if (existing) existing.original = original;
  else rule.links.push({ display, original });
  if (rule.historyCopied && rule.links.length > 1024) rule.links.splice(0, rule.links.length - 1024);
}
function committed(receipt: Awaited<ReturnType<typeof Tools.Chat.sendMessage>>, label: string): number {
  if (receipt.outcome.type !== "committed" || receipt.outcome.status !== "completed")
    throw new Error(`${label} did not finish: ${JSON.stringify(receipt.outcome)}`);
  if (receipt.outcome.userMessageTimestamp === undefined) throw new Error(`${label} is missing the user message record`);
  return receipt.outcome.userMessageTimestamp;
}

/** Checks the real records before using a stored route; never creates a replacement parent. */
async function requireDisplay(chatId: string): Promise<void> {
  if (!(await Tools.Chat.listAll()).chats.some(chat => chat.id === chatId))
    throw new Error(`Presentation conversation does not exist: ${chatId}. Reselect it on the Core node containing this conversation; no parent conversation with the same name will be created on another node.`);
}

/** Stores both directions so a restored plugin can recover the actual persisted route. */
async function persistRoute(rule: Rule): Promise<void> {
  if (!rule.originalChatId) throw new Error("Internal execution conversation is not established yet");
  await Tools.Chat.writeExtension({ kind: "chat", chatId: rule.originalChatId },
    { version: 1, kind: "execution", displayChatId: rule.chatId });
  await Tools.Chat.writeExtension({ kind: "chat", chatId: rule.chatId },
    { version: 1, kind: "display", enabled: rule.enabled, originalChatId: rule.originalChatId });
}

/** Keeps a dedicated internal transcript; only explicit publish calls leave it. */
async function prepareOriginal(rule: Rule): Promise<void> {
  await requireDisplay(rule.chatId);
  const chats = (await Tools.Chat.listAll()).chats;
  if (rule.originalChatId && !chats.some(chat => chat.id === rule.originalChatId)) {
    // Do not replay old task IDs or retain references into a deleted execution history.
    rule.originalChatId = null; rule.importCursor = 0; rule.historyCopied = false; rule.links = [];
    await persist();
  }
  if (rule.originalChatId === null) {
    const { extension } = await Tools.Chat.readExtension({ kind: "chat", chatId: rule.chatId });
    const candidate = extension?.kind === "display" && typeof extension.originalChatId === "string" ? extension.originalChatId : null;
    if (candidate && candidate !== rule.chatId && chats.some(chat => chat.id === candidate)) {
      const marker = (await Tools.Chat.readExtension({ kind: "chat", chatId: candidate })).extension;
      if (marker?.kind === "execution" && marker.displayChatId === rule.chatId) {
        rule.originalChatId = candidate;
        // A recovered transcript is not overwritten or re-imported from display text.
        rule.historyCopied = true;
        await persist();
      }
    }
  }
  if (rule.originalChatId === null) {
    let result: Awaited<ReturnType<typeof Tools.Chat.createNew>>;
    try {
      result = await Tools.Chat.createNew({ setAsCurrentChat: false, sourceChatId: rule.chatId, parentChatId: rule.chatId });
    } catch (error) {
      throw new Error(`Internal conversation creation failed; presentation/parent conversation ID=${rule.chatId}; ${errorText(error)}. Confirm the current execution Core matches the node owning the presentation conversation.`);
    }
    if (!result.chatId || result.chatId === rule.chatId) throw new Error("The host did not create an independent internal execution conversation; update the host and retry");
    rule.originalChatId = result.chatId;
    await persist();
    // Persist the route before cosmetic updates; a title failure must not create an orphan on retry.
    await persistRoute(rule);
    await Tools.Chat.updateTitle(result.chatId, "Original conversation");
  }
  const originalChatId = rule.originalChatId;
  const marker = (await Tools.Chat.readExtension({ kind: "chat", chatId: originalChatId })).extension;
  if (marker?.kind === "execution" && marker.displayChatId !== rule.chatId) throw new Error("Internal execution conversation is already linked to another presentation conversation; use reconnect");
  while (!rule.historyCopied) {
    const page = await Tools.Chat.getMessagesRange(rule.chatId, { order: "asc", start: rule.importCursor, end: rule.importCursor + 99 });
    for (const message of page.messages) {
      let original = message.timestamp;
      if (message.sender === "user") {
        // Recover an accepted import after losing its response or the following storage write.
        const last = (await Tools.Chat.getMessages(originalChatId, { order: "desc", limit: 1 })).messages[0];
        if (last?.sender === "user" && last.content === message.content && !rule.links.some(item => item.original === last.timestamp)) original = last.timestamp;
        else {
          const receipt = await Tools.Chat.sendMessage({ kind: "submit", chatId: originalChatId, runtime: "main",
            input: { text: message.content, attachments: [], replyToMessageTimestamp: null }, turn: { kind: "record_only" }, notifyReply: false });
          original = committed(receipt, "Historical user message copy");
        }
      } else await Tools.Chat.deliverPrepared({ chatId: originalChatId, text: message.content || "(empty message)", timestamp: original, notify: false });
      link(rule, message.timestamp, original);
      rule.importCursor++;
      await persist();
    }
    if (page.messages.length < 100) { rule.historyCopied = true; await persist(); }
  }
}
export function snapshot(includeChats = true): Promise<Snapshot> {
  return serial(async () => {
    const current = await open();
    const originals = new Set(current.rules.map(rule => rule.originalChatId));
    const chats = includeChats ? (await Tools.Chat.listAll()).chats.filter(chat => !originals.has(chat.id)).map(chat => ({ id: chat.id, title: chat.title })) : [];
    return { state: clone(current), chats };
  });
}
export function saveRule(input: Rule): Promise<Snapshot> {
  validateRule(input);
  return serial(async () => {
    const current = await open();
    if (!(await Tools.Chat.listAll()).chats.some(chat => chat.id === input.chatId)) throw new Error("This conversation no longer exists");
    if (current.rules.some(rule => rule.originalChatId === input.chatId)) throw new Error("Select the main conversation; the original child conversation keeps the normal chat flow");
    if (workers.has(input.chatId) || (await Tools.Chat.agentStatus(input.chatId)).isProcessing) throw new Error("Wait for the current reply to finish before changing configuration");
    let rule = binding(input.chatId);
    if (!rule) {
      if (current.rules.length >= 8) throw new Error("At most 8 conversations can be configured");
      rule = defaultRule(input.chatId, input.title);
      current.rules.push(rule);
    }
    rule.enabled = false;
    rule.prompt = input.prompt; rule.title = input.title; rule.charDelayMs = input.charDelayMs;
    await persist();
    if (input.enabled) await prepareOriginal(rule);
    rule.enabled = input.enabled;
    await persist();
    if (rule.originalChatId) await persistRoute(rule);
    return { state: clone(current), chats: [] };
  });
}
export async function cancelChat(chatId: string): Promise<void> {
  await serial(async () => {
    const current = await open();
    for (const task of current.tasks) if (task.chatId === chatId && ["queued", "running"].includes(task.status)) {
      task.status = "interrupted"; task.error = "The user stopped this reply";
    }
    await persist();
  });
  const original = binding(chatId)?.originalChatId;
  if (original) await Tools.Chat.cancel(original);
}
export async function removeRule(chatId: string): Promise<void> {
  await cancelChat(chatId);
  await Tools.Chat.writeExtension({ kind: "chat", chatId }, { enabled: false });
  await serial(async () => { const current = await open(); current.rules = current.rules.filter(rule => rule.chatId !== chatId); await persist(); });
}
export async function openOriginal(chatId: string): Promise<void> {
  await open();
  await requireDisplay(chatId);
  const original = binding(chatId)?.originalChatId;
  if (!original) throw new Error("Enabling creates the original child conversation automatically");
  if (!(await Tools.Chat.listAll()).chats.some(chat => chat.id === original)) throw new Error("Internal conversation no longer exists; save the enabled configuration again to restore the connection");
  await Tools.Chat.switchTo(original);
}

/** Explicitly reconnects without deleting the old internal record or silently replaying model work. */
export async function reconnectChat(chatId: string): Promise<Snapshot> {
  return serial(async () => {
    await open(); await requireDisplay(chatId);
    const rule = binding(chatId);
    if (!rule) throw new Error("This conversation is not configured yet");
    if (workers.has(chatId) || (await Tools.Chat.agentStatus(chatId)).isProcessing) throw new Error("Stop the reply and wait for it to end before reconnecting");
    rule.enabled = false;
    rule.originalChatId = null; rule.importCursor = 0; rule.historyCopied = false; rule.links = [];
    await persist();
    // Clear only this plugin's old route; existing conversations and their history remain untouched.
    await Tools.Chat.writeExtension({ kind: "chat", chatId }, { enabled: false });
    await prepareOriginal(rule);
    rule.enabled = true;
    await persist(); await persistRoute(rule);
    return { state: clone(state!), chats: [] };
  });
}
function active(session: Session): Rule {
  if (storageFailure) throw storageFailure;
  const rule = binding(session.task.chatId);
  if (!rule?.enabled || rule.originalChatId !== session.task.originalChatId || session.task.status !== "running" || sessions.get(session.id) !== session)
    throw new Error("This presentation session has ended or the configuration is off");
  return rule;
}

/** Executes only the original child; the visible parent never receives raw model output. */
async function execute(task: Task): Promise<void> {
  let session: Session | null = null;
  try {
    await serial(async () => {
      if (task.status !== "queued") throw new Error("This input was stopped");
      const rule = binding(task.chatId);
      if (!rule?.enabled || rule.originalChatId !== task.originalChatId) throw new Error("Segmented Chat configuration is off");
      task.status = "running"; await persist();
    });
    const rule = binding(task.chatId)!;
    await requireDisplay(task.chatId);
    if (!(await Tools.Chat.listAll()).chats.some(chat => chat.id === task.originalChatId))
      throw new Error(`Internal execution conversation does not exist: ${task.originalChatId}; save the enabled configuration again or use reconnect`);
    const originalReply = task.input.replyToMessageTimestamp === null ? null : rule.links.find(item => item.display === task.input.replyToMessageTimestamp)?.original;
    if (task.input.replyToMessageTimestamp !== null && originalReply === undefined) throw new Error("The quoted message is not linked to an original record; remove the quote and retry");
    const receipt = await Tools.Chat.sendMessage({ kind: "submit", chatId: task.chatId, runtime: task.runtime,
      input: task.input, turn: { kind: "record_only" }, notifyReply: false });
    const userTimestamp = committed(receipt, "User message save");
    session = { id: identity(), task, assistantTimestamp: null, lastTimestamp: userTimestamp, batches: new Map(), queue: Promise.resolve() };
    sessions.set(session.id, session);
    const currentSession = session;
    let completed = false;
    for await (const event of Tools.Chat.sendMessageStreaming({ kind: "submit", chatId: task.originalChatId, runtime: task.runtime,
      input: { ...task.input, replyToMessageTimestamp: originalReply ?? null }, turn: { kind: "execute" }, notifyReply: false })) {
      active(currentSession);
      if (event.type === "part") currentSession.assistantTimestamp = event.messageTimestamp;
      else {
        const originalUser = committed(event.result, "Original conversation generation");
        await serial(async () => { link(rule, userTimestamp, originalUser); await persist(); });
        completed = true;
      }
    }
    if (!completed) throw new Error("Original conversation returned no completion result");
    await currentSession.queue;
    await serial(async () => { active(currentSession); task.status = "completed"; await persist(); });
  } catch (error) {
    await serial(async () => {
      if (task.status !== "interrupted") { task.status = "failed"; task.error = errorText(error); }
      await persist();
    });
    await Tools.System.toast(`Segmented Chat: ${task.error}`);
  } finally { if (session) sessions.delete(session.id); }
}
function startWorker(chatId: string): void {
  if (workers.has(chatId)) return;
  const operation = (async () => {
    // Leave the synchronous input hook before entering native message execution.
    await wait(0);
    for (;;) {
      const task = state?.tasks.find(item => item.chatId === chatId && item.status === "queued");
      if (!task) return;
      await execute(task);
    }
  })();
  workers.set(chatId, operation);
  void operation.catch(error => { console.error("[Segmented Chat]", errorText(error)); }).finally(() => {
    workers.delete(chatId);
    if (!storageFailure && state?.tasks.some(task => task.chatId === chatId && task.status === "queued")) startWorker(chatId);
  });
}
export async function inputHook(event: ToolPkg.ChatInputHookEvent): Promise<ToolPkg.ChatInputHookObjectResult | void> {
  const payload = event.eventPayload;
  if (event.event !== "submit_requested" || !payload.chatId || payload.source === "Sequence" || payload.source === "Tool") return;
  await open();
  const rule = binding(payload.chatId);
  if (!rule?.enabled) return;
  if (payload.isProcessing) return { action: "Block", message: "Wait for the existing reply to finish before sending" };
  if (!rule.originalChatId || !rule.historyCopied) return { action: "Block", message: "Original child conversation is not ready yet" };
  if (typeof payload.text !== "string" || !Array.isArray(payload.attachments) || (payload.runtime !== "main" && payload.runtime !== "floating"))
    throw new Error("Segmented Chat needs a complete native input record");
  const input: Chat.TurnInput = { text: payload.text, attachments: clone(payload.attachments), replyToMessageTimestamp: payload.replyToMessageTimestamp };
  if (!input.text.trim() && !input.attachments.length) return;
  await serial(async () => {
    activeRuleCheck(rule);
    if (state!.tasks.filter(task => task.chatId === rule.chatId && ["queued", "running"].includes(task.status)).length >= 16) throw new Error("Pending reply inputs reached 16; send again later");
    state!.tasks = state!.tasks.filter(task => ["queued", "running"].includes(task.status)).concat(state!.tasks.filter(task => !["queued", "running"].includes(task.status)).slice(-79));
    state!.tasks.push({ id: identity(), chatId: rule.chatId, originalChatId: rule.originalChatId!, runtime: payload.runtime as Chat.Runtime,
      input, notifyReply: payload.notifyReply, status: "queued", createdAt: Date.now(), error: "", displayed: 0 });
    await persist();
  });
  startWorker(rule.chatId);
  return { action: "Consume", clearInput: true, metadata: { autonomousReply: true } };
}
function activeRuleCheck(rule: Rule): void {
  if (!rule.enabled || binding(rule.chatId) !== rule) throw new Error("Segmented Chat configuration changed; send again");
}
export async function composePrompt(event: ToolPkg.SystemPromptComposeHookEvent): Promise<ToolPkg.PromptHookObjectResult | void> {
  if (event.event !== "after_compose_system_prompt") return;
  const session = [...sessions.values()].find(item => item.task.originalChatId === event.eventPayload.chatId);
  if (!session) return;
  const rule = active(session), prompt = event.eventPayload.systemPrompt;
  if (typeof prompt !== "string") throw new Error("Segmented Chat needs a composed system prompt");
  return { systemPrompt: `${prompt}\n\n[Segmented Chat Presentation]\n${rule.prompt}\nYou are running in the original child conversation. Ordinary replies, thinking and tool records here are kept for the user to view and do not appear directly in the main conversation.\nTo let the user see a message, call ai_chat_presentation:show_messages; you may also choose not to show anything. You can call it several times in one reply and decide content and segmentation by the needs of the exchange. Each segment text is the actual Markdown shown, and delayMs is the 0-3000 millisecond wait before showing it; when omitted, the configured typing interval is used.\nThe tool parameter session_id is fixed to ${session.id}; use a different message_id per call, and keep message_id and message content identical when retrying the same call. segments_json is a message array, such as [{"text":"I have an idea"},{"text":"Want to try it?","delayMs":600}].\nA successful tool call means it was shown; do not call again just to show it. At the end you may add a full explanation in the original record; results and errors the user needs to know should also be sent through the presentation tool.` };
}

/** Publishes an idempotent batch in the AI's chosen order through the existing prepared-message API. */
export async function publish(request: PublishRequest & { callerChatId: string }): Promise<{ displayed: number }> {
  if (!request || typeof request.sessionId !== "string" || typeof request.messageId !== "string" || !request.messageId.trim() || request.messageId.length > 120) throw new Error("Presentation request is missing a valid session or message identifier");
  const segments = validateSegments(request.segments), session = sessions.get(request.sessionId);
  if (!session) throw new Error("Presentation session does not exist or has ended");
  if (request.callerChatId !== session.task.originalChatId) throw new Error("The presentation tool must be called from this internal execution conversation");
  active(session);
  const fingerprint = JSON.stringify(segments);
  let batch = session.batches.get(request.messageId);
  if (batch && batch.fingerprint !== fingerprint) throw new Error("The same message_id cannot be used for different content");
  if (!batch) {
    const rule = active(session);
    const totalDelay = segments.reduce((sum, segment, index) => sum + (segment.delayMs ?? (session.task.displayed === 0 && index === 0 ? 0 : Math.min(3000, Array.from(segment.text).length * rule.charDelayMs))), 0);
    if (totalDelay > 30000) throw new Error("Total wait for one presentation must not exceed 30 seconds; split it into several tool calls");
    if ([...session.batches.values()].reduce((sum, item) => sum + item.segments.length, 0) + segments.length > 128) throw new Error("This reply can show at most 128 message segments");
    batch = { fingerprint, segments, next: 0, timestamps: [] }; session.batches.set(request.messageId, batch);
  }
  const current = batch;
  const operation = session.queue.catch(() => {}).then(async () => {
    while (current.next < current.segments.length) {
      const rule = active(session), segment = current.segments[current.next];
      if (current.timestamps[current.next] === undefined) {
        const delayMs = segment.delayMs ?? (session.task.displayed === 0 ? 0 : Math.min(3000, Array.from(segment.text).length * rule.charDelayMs));
        await wait(Math.max(delayMs, session.lastTimestamp + 1 - Date.now(), 0));
        active(session);
        current.timestamps[current.next] = Date.now(); session.lastTimestamp = current.timestamps[current.next];
      }
      const timestamp = current.timestamps[current.next];
      const receipt = await Tools.Chat.deliverPrepared({ chatId: rule.chatId, text: segment.text, timestamp, notify: session.task.notifyReply && session.task.displayed === 0 });
      if (receipt.notificationError) console.error("[Segmented Chat notification]", receipt.notificationError);
      current.next++; session.task.displayed++;
      await serial(async () => {
        if (session.assistantTimestamp !== null) link(rule, timestamp, session.assistantTimestamp);
        await persist();
      });
    }
    return { displayed: current.next };
  });
  session.queue = operation;
  return operation;
}
export { defaultRule };
