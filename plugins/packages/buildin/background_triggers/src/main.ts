/**
 * Background triggers agent side. Native code owns the webhook server,
 * GitHub HMAC, ntfy stream, UnifiedPush receiver, polling and exact
 * alarms. This package receives external.trigger.received, wakes the
 * agent in a background chat with full tools, and acknowledges the
 * delivery so native code stops replaying it. No chat UI needs to open.
 */

export interface TriggerData {
  deliveryId: string;
  routeId: string;
  kind: string;
  event: string;
  chatId: string;
  prompt: string;
  payload: string;
  notifyReply: boolean;
}

export interface TriggerHost {
  createChat(): Promise<string>;
  sendToChat(chatId: string, prompt: string, notifyReply: boolean): Promise<unknown>;
  readAck(): Promise<string[]>;
  writeAck(ids: string[]): Promise<void>;
  seenIds(): Promise<string[]>;
  rememberSeen(ids: string[]): Promise<void>;
  log(message: string): void;
}

const MAX_SEEN = 500;
let handleQueue: Promise<unknown> = Promise.resolve();

/** Handles one delivery. Returns true when the agent turn was submitted. */
export function handleTrigger(
  data: TriggerData,
  host: TriggerHost,
): Promise<boolean> {
  // Serialize deliveries: seen/ack are read-modify-write lists.
  const run = handleQueue.then(() => handleTriggerInner(data, host));
  handleQueue = run.catch(() => undefined);
  return run;
}

async function handleTriggerInner(
  data: TriggerData,
  host: TriggerHost,
): Promise<boolean> {
  const seen = await host.seenIds();
  if (seen.includes(data.deliveryId)) {
    host.log(`duplicate delivery ${data.deliveryId} ignored`);
    await ack(host, data.deliveryId);
    return false;
  }
  const chatId = data.chatId && data.chatId.trim() !== ""
    ? data.chatId.trim()
    : await host.createChat();
  // Record seen before send so a crash after send cannot duplicate the
  // turn on replay; roll back only on a clean send failure.
  const nextSeen = [...seen, data.deliveryId].slice(-MAX_SEEN);
  await host.rememberSeen(nextSeen);
  try {
    await host.sendToChat(chatId, data.prompt, data.notifyReply !== false);
  } catch (error) {
    await host.rememberSeen(seen);
    throw error;
  }
  await ack(host, data.deliveryId);
  host.log(
    `trigger ${data.kind} route=${data.routeId} event=${data.event} ` +
      `delivery=${data.deliveryId} chat=${chatId} submitted`,
  );
  return true;
}

async function ack(host: TriggerHost, deliveryId: string): Promise<void> {
  const current = await host.readAck();
  if (!current.includes(deliveryId)) {
    await host.writeAck([...current, deliveryId].slice(-MAX_SEEN));
  }
}

/** Extracts trigger data from a host event hook payload, any nesting. */
export function extractTrigger(event: unknown): TriggerData | null {
  const candidates: unknown[] = [event];
  const root = event as Record<string, unknown> | null;
  if (root && typeof root === "object") {
    candidates.push(root.eventPayload, root.payload, root.data);
    const payload = root.eventPayload as Record<string, unknown> | undefined;
    if (payload) candidates.push(payload.payload, payload.data);
    const inner = payload?.payload as Record<string, unknown> | undefined;
    if (inner) candidates.push(inner.data);
  }
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue;
    const record = candidate as Record<string, unknown>;
    if (typeof record.deliveryId === "string" && typeof record.prompt === "string") {
      return {
        deliveryId: record.deliveryId,
        routeId: String(record.routeId ?? ""),
        kind: String(record.kind ?? ""),
        event: String(record.event ?? ""),
        chatId: String(record.chatId ?? ""),
        prompt: record.prompt,
        payload: String(record.payload ?? ""),
        notifyReply: record.notifyReply !== false,
      };
    }
  }
  return null;
}

function externalDir(): string {
  // App-specific external storage, where native code writes status.json
  // and reads ack.json. Tools.Files paths are virtual: a bare /sdcard
  // path lands in the plugin identity data dir (reply 23: import.json
  // there, status.json unreadable), /virtual/android/sdcard is the real
  // Android storage native code uses.
  return "/virtual/android/sdcard/Android/data/app.operit3/files/background_triggers";
}

function realHost(): TriggerHost {
  const dir = externalDir();
  const configDir = ToolPkg.getConfigDir();
  async function readJson(path: string, fallback: string): Promise<string> {
    try {
      const result: any = await Tools.Files.read(path);
      return typeof result?.content === "string" ? result.content : fallback;
    } catch {
      return fallback;
    }
  }
  async function readIds(path: string): Promise<string[]> {
    try {
      const parsed = JSON.parse(await readJson(path, "[]"));
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  async function writeIdsAtomic(path: string, ids: string[]): Promise<void> {
    const tmp = `${path}.tmp`;
    await Tools.Files.write(tmp, JSON.stringify(ids));
    await Tools.Files.move(tmp, path);
  }
  return {
    async createChat(): Promise<string> {
      const created: any = await Tools.Chat.createNew({ setAsCurrentChat: false });
      const chatId = created?.chatId ?? created?.id ?? created?.chat?.id;
      if (!chatId) throw new Error("createNew returned no chat id");
      return String(chatId);
    },
    async sendToChat(chatId, prompt, notifyReply) {
      return Tools.Chat.sendMessage({
        kind: "submit",
        chatId,
        runtime: "main",
        input: { text: prompt, attachments: [], replyToMessageTimestamp: null },
        turn: { kind: "execute" },
        notifyReply,
      });
    },
    readAck: () => readIds(`${dir}/ack.json`),
    async writeAck(ids) {
      await writeIdsAtomic(`${dir}/ack.json`, ids);
    },
    seenIds: () => readIds(`${configDir}/seen_deliveries.json`),
    async rememberSeen(ids) {
      await writeIdsAtomic(`${configDir}/seen_deliveries.json`, ids);
    },
    log(message) {
      console.log(`[background_triggers] ${message}`);
    },
  };
}

export async function onExternalTrigger(event: unknown): Promise<void> {
  const data = extractTrigger(event);
  if (!data) {
    console.log("[background_triggers] event without trigger data ignored");
    return;
  }
  try {
    await handleTrigger(data, realHost());
  } catch (error) {
    // No ack on failure: native code replays until this succeeds.
    console.log(
      `[background_triggers] delivery ${data.deliveryId} failed, will replay: ${error}`,
    );
    throw error;
  }
}

export async function onBackgroundTriggersStart(): Promise<void> {
  console.log("[background_triggers] ready, native triggers replay pending deliveries");
}

export function registerToolPkg(): boolean {
  ToolPkg.registerHostEventHook({
    id: "background_triggers_external",
    source: "broadcast",
    trigger: { kind: "broadcast", topic: "external.trigger.received" },
    function: onExternalTrigger,
  });
  ToolPkg.registerAppLifecycleHook({
    id: "background_triggers_start",
    event: "application_on_create",
function: onBackgroundTriggersStart,
  });
  return true;
}
