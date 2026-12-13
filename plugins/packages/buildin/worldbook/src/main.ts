import worldbookManagerScreen from "./ui/worldbook_manager/index.ui.js";
import {
  initializeWorldBookStorage,
  readWorldBookEntries,
  readWorldBookGroups
} from "./shared/worldbook_storage.js";
import {
  renderWorldBookContent,
  syncWorldBookVariableContext,
  type WorldBookVariableRenderContext
} from "./shared/worldbook_variables.js";

const WORLDBOOK_ROUTE = "toolpkg:com.operit.worldbook:ui:worldbook_manager";

interface WorldBookEntry {
  id: string;
  name: string;
  content: string;
  keywords?: string[];
  secondary_keywords?: string[];
  selective?: boolean;
  selective_logic?: string;
  use_probability?: boolean;
  probability?: number;
  exclude_recursion?: boolean;
  prevent_recursion?: boolean;
  delay_until_recursion?: number;
  token_budget?: number;
  is_regex?: boolean;
  case_sensitive?: boolean;
  always_active?: boolean;
  enabled?: boolean;
  priority?: number;
  scan_depth?: number;
  inject_target?: "system" | "user" | "assistant";
  inject_position?: "prepend" | "append" | "at_depth";
  insertion_depth?: number;
  character_card_id?: string;
}

interface WorldBookGroup {
  id: string;
  name: string;
  entry_ids?: string[];
  character_card_ids?: string[];
  enabled?: boolean;
  token_budget?: number;
  recursive_scanning?: boolean;
  scan_depth?: number;
}


function matchesKeyword(entry: WorldBookEntry, keyword: string, text: string): boolean {
  if (!keyword) {
    return false;
  }
  try {
    if (entry.is_regex) {
      return new RegExp(keyword, entry.case_sensitive ? "g" : "gi").test(text);
    }
    if (entry.case_sensitive) {
      return text.includes(keyword);
    }
    return text.toLowerCase().includes(keyword.toLowerCase());
  } catch (_error) {
    // Ignore malformed regex entries instead of breaking prompt assembly.
    return false;
  }
}

function matchesEntry(entry: WorldBookEntry, text: string): boolean {
  if (!entry.keywords || entry.keywords.length === 0) {
    return false;
  }
  if (!entry.keywords.some((keyword) => matchesKeyword(entry, keyword, text))) {
    return false;
  }
  const secondary = (entry.secondary_keywords || []).filter((keyword) => !!keyword);
  if (entry.selective !== true || secondary.length === 0) {
    return true;
  }
  const matched = secondary.map((keyword) => matchesKeyword(entry, keyword, text));
  switch (entry.selective_logic) {
    case "and_all":
    case "AND_ALL":
    case 3 as unknown as string:
      return matched.every(Boolean);
    case "not_any":
    case "NOT_ANY":
    case 2 as unknown as string:
      return !matched.some(Boolean);
    case "not_all":
    case "NOT_ALL":
    case 1 as unknown as string:
      return !matched.every(Boolean);
    default:
      // and_any, SillyTavern selectiveLogic 0, and the default.
      return matched.some(Boolean);
  }
}

function estimateEntryTokens(entry: WorldBookEntry): number {
  return Math.max(1, Math.ceil(String(entry.content || "").length / 4));
}

function buildInjection(entries: WorldBookEntry[]): string {
  const parts = ["<worldbook>"];
  for (const entry of entries) {
    parts.push(`<entry name="${entry.name}">`);
    parts.push(entry.content);
    parts.push("</entry>");
  }
  parts.push("</worldbook>");
  return parts.join("\n");
}

function normalizeInjectPosition(entry: WorldBookEntry): "prepend" | "append" | "at_depth" {
  return entry.inject_position === "prepend" || entry.inject_position === "at_depth"
    ? entry.inject_position
    : "append";
}

function applyTextInjection(
  baseText: string,
  prependEntries: WorldBookEntry[],
  appendEntries: WorldBookEntry[]
): string {
  const parts: string[] = [];
  if (prependEntries.length > 0) {
    parts.push(buildInjection(prependEntries));
  }
  if (baseText) {
    parts.push(baseText);
  }
  if (appendEntries.length > 0) {
    parts.push(buildInjection(appendEntries));
  }
  return parts.join("\n");
}

function splitEntriesByPosition(entries: WorldBookEntry[]): {
  prependEntries: WorldBookEntry[];
  appendEntries: WorldBookEntry[];
} {
  const prependEntries: WorldBookEntry[] = [];
  const appendEntries: WorldBookEntry[] = [];

  for (const entry of entries) {
    if (normalizeInjectPosition(entry) === "prepend") {
      prependEntries.push(entry);
    } else {
      appendEntries.push(entry);
    }
  }

  return { prependEntries, appendEntries };
}

function toPromptTurnKind(entry: WorldBookEntry): ToolPkg.PromptTurnKind {
  if (entry.inject_target === "assistant") {
    return "ASSISTANT";
  }
  if (entry.inject_target === "user") {
    return "USER";
  }
  return "SYSTEM";
}

function insertAtDepthEntries(
  history: ToolPkg.PromptTurn[],
  entries: WorldBookEntry[]
): ToolPkg.PromptTurn[] {
  if (entries.length === 0) {
    return history;
  }

  const grouped = new Map<string, { depth: number; kind: ToolPkg.PromptTurnKind; entries: WorldBookEntry[] }>();
  for (const entry of entries) {
    const depth = Math.max(0, Number(entry.insertion_depth ?? 0) || 0);
    const kind = toPromptTurnKind(entry);
    const key = `${kind}:${depth}`;
    const group = grouped.get(key);
    if (group) {
      group.entries.push(entry);
      continue;
    }
    grouped.set(key, { depth, kind, entries: [entry] });
  }

  const nextHistory = [...history];
  const groups = [...grouped.values()].sort((left, right) => right.depth - left.depth);
  for (const group of groups) {
    const insertIndex = Math.max(0, nextHistory.length - group.depth);
    nextHistory.splice(insertIndex, 0, {
      kind: group.kind,
      content: buildInjection(group.entries)
    });
  }
  return nextHistory;
}

function matchesCharacterCard(entry: WorldBookEntry, callerCardId: string): boolean {
  const targetCardId = (entry.character_card_id || "").trim();
  if (!targetCardId) {
    return true;
  }
  return !!callerCardId && callerCardId === targetCardId;
}

/** Uses the actual selected execution participant, never an inferred active role or chat title. */
async function resolveCurrentCharacterCardId(
  event: ToolPkg.SystemPromptComposeHookEvent | ToolPkg.PromptFinalizeHookEvent
): Promise<string> {
  const context = event.eventPayload.metadata?.executionContext;
  if (context === undefined || context.participantId === null) return "";
  if (context.chatId !== (event.eventPayload.chatId ?? null)) {
    throw new Error("Worldbook execution context does not match the prompt chat");
  }
  if (typeof context.participantId !== "string" || context.participantId.trim() === "") {
    throw new Error("Worldbook execution participant must be nonblank");
  }
  return context.participantId;
}

type PromptEvent = ToolPkg.SystemPromptComposeHookEvent | ToolPkg.PromptFinalizeHookEvent;

interface PreparationData {
  enabledEntries: WorldBookEntry[];
  variableContext: WorldBookVariableRenderContext | null;
  // Allowing groups per entry id. An entry with no group maps to an empty
  // list. An entry whose groups all disallow it (disabled book, or a book
  // bound to other character cards) is removed from enabledEntries.
  groupsByEntryId: Map<string, WorldBookGroup[]>;
  // Shared across the system and finalize hooks of one prompt preparation,
  // so probability rolls once and book budgets span both hooks.
  probabilityRolls: Map<string, boolean>;
  budgetSpentByGroupId: Map<string, number>;
  acceptedEntryIds: Set<string>;
}

interface PreparationSnapshot {
  chatId: string;
  callerCardId: string;
  data: Promise<PreparationData>;
}

function passesProbability(entry: WorldBookEntry, data: PreparationData): boolean {
  if (entry.use_probability !== true) {
    return true;
  }
  const existing = data.probabilityRolls.get(entry.id);
  if (existing !== undefined) {
    return existing;
  }
  const probability = Math.min(100, Math.max(0, Number(entry.probability ?? 100) || 0));
  const passed = Math.random() * 100 < probability;
  data.probabilityRolls.set(entry.id, passed);
  return passed;
}

/**
 * Accepts an entry against its own token cap and every allowing book budget.
 * Returns false without spending when it does not fit, so a smaller lower
 * priority entry can still fill the remaining budget.
 */
function tryAcceptEntry(entry: WorldBookEntry, data: PreparationData): boolean {
  if (data.acceptedEntryIds.has(entry.id)) {
    return true;
  }
  const tokens = estimateEntryTokens(entry);
  const ownBudget = Math.max(0, Math.floor(Number(entry.token_budget) || 0));
  if (ownBudget > 0 && tokens > ownBudget) {
    return false;
  }
  const groups = data.groupsByEntryId.get(entry.id) || [];
  for (const group of groups) {
    const budget = Math.max(0, Math.floor(Number(group.token_budget) || 0));
    if (budget > 0 && (data.budgetSpentByGroupId.get(group.id) || 0) + tokens > budget) {
      return false;
    }
  }
  for (const group of groups) {
    const budget = Math.max(0, Math.floor(Number(group.token_budget) || 0));
    if (budget > 0) {
      data.budgetSpentByGroupId.set(
        group.id,
        (data.budgetSpentByGroupId.get(group.id) || 0) + tokens
      );
    }
  }
  data.acceptedEntryIds.add(entry.id);
  return true;
}

function entryRecursiveScanningAllowed(entry: WorldBookEntry, data: PreparationData): boolean {
  const groups = data.groupsByEntryId.get(entry.id) || [];
  return groups.length === 0 || groups.some((group) => group.recursive_scanning !== false);
}

function effectiveScanDepth(entry: WorldBookEntry, data: PreparationData): number {
  const own = Math.max(0, Math.floor(Number(entry.scan_depth) || 0));
  if (own > 0) {
    return own;
  }
  const groups = data.groupsByEntryId.get(entry.id) || [];
  return groups.reduce(
    (deepest, group) => Math.max(deepest, Math.max(0, Math.floor(Number(group.scan_depth) || 0))),
    0
  );
}

// Successful preparation consumes its snapshot at the final hook. Abandoned
// sends are bounded, without caching by chat, message text or elapsed time.
const preparations = new Map<string, PreparationSnapshot>();
const MAX_PENDING_PREPARATIONS = 10000;

async function readPreparation(event: PromptEvent, consume: boolean) {
  const callerCardId = await resolveCurrentCharacterCardId(event);
  const chatId = String(event.eventPayload.chatId || "").trim();
  const preparationId = event.eventPayload.metadata?.promptPreparationId;
  const key = typeof preparationId === "string" && preparationId ? preparationId : undefined;
  let snapshot = key ? preparations.get(key) : undefined;
  if (snapshot && (snapshot.chatId !== chatId || snapshot.callerCardId !== callerCardId)) {
    throw new Error("Worldbook preparation context does not match the prompt execution");
  }
  if (!snapshot) {
    snapshot = {
      chatId,
      callerCardId,
      data: (async () => {
        const allEntries = await readWorldBookEntries<WorldBookEntry>();
        let allGroups: WorldBookGroup[] = [];
        try {
          allGroups = await readWorldBookGroups<WorldBookGroup>();
        } catch (_error) {
          // A broken groups file must not break prompt assembly. Entries
          // then behave as ungrouped, as they did before book settings.
          allGroups = [];
        }
        const groupsByEntryId = new Map<string, WorldBookGroup[]>();
        for (const entry of allEntries) {
          if (!entry || !entry.id) {
            continue;
          }
          const containing = allGroups.filter(
            (group) => Array.isArray(group.entry_ids) && group.entry_ids.includes(entry.id)
          );
          if (containing.length === 0) {
            groupsByEntryId.set(entry.id, []);
            continue;
          }
          const allowing = containing.filter(
            (group) =>
              group.enabled !== false &&
              (!Array.isArray(group.character_card_ids) ||
                group.character_card_ids.length === 0 ||
                (!!callerCardId && group.character_card_ids.includes(callerCardId)))
          );
          if (allowing.length > 0) {
            groupsByEntryId.set(entry.id, allowing);
          }
        }
        const enabledEntries = allEntries.filter(
          (entry) => entry && entry.enabled !== false && groupsByEntryId.has(entry.id)
        );
        enabledEntries.sort((left, right) => (right.priority || 50) - (left.priority || 50));
        // Variable patches and initialization still run even if no entry matches.
        const variableContext = await resolveVariableContext(chatId, callerCardId, allEntries);
        return {
          enabledEntries,
          variableContext,
          groupsByEntryId,
          probabilityRolls: new Map<string, boolean>(),
          budgetSpentByGroupId: new Map<string, number>(),
          acceptedEntryIds: new Set<string>()
        };
      })()
    };
    if (key && !consume) {
      preparations.set(key, snapshot);
      while (preparations.size > MAX_PENDING_PREPARATIONS) {
        preparations.delete(preparations.keys().next().value!);
      }
    }
  }
  if (key && consume) preparations.delete(key);
  try {
    const data = await snapshot.data;
    return { callerCardId, data, ...data };
  } catch (error) {
    if (key && preparations.get(key) === snapshot) preparations.delete(key);
    throw error;
  }
}

/** Renders entry variables before adding injection wrappers. */
function renderEntries(
  entries: WorldBookEntry[],
  variableContext: WorldBookVariableRenderContext | null,
): WorldBookEntry[] {
  return entries.map(entry => ({ ...entry,
    content: renderWorldBookContent(entry.content, variableContext),
  }));
}

async function resolveVariableContext(
  chatId: string,
  callerCardId: string,
  allEntries: WorldBookEntry[]
): Promise<WorldBookVariableRenderContext | null> {
  if (!chatId) return null;
  try {
    return await syncWorldBookVariableContext(chatId, allEntries, callerCardId);
  } catch (_error) {
    return null;
  }
}

export async function systemPromptHook(
  event: ToolPkg.SystemPromptComposeHookEvent
) {
  const stage = event.eventName || event.event;
  if (stage !== "after_compose_system_prompt") {
    return null;
  }

  const { enabledEntries, callerCardId, variableContext, data } = await readPreparation(event, false);
  const hitEntries = enabledEntries.filter(
    (entry) =>
      entry.always_active &&
      entry.inject_target === "system" &&
      normalizeInjectPosition(entry) !== "at_depth" &&
      matchesCharacterCard(entry, callerCardId) &&
      passesProbability(entry, data) &&
      tryAcceptEntry(entry, data)
  );
  if (hitEntries.length === 0) {
    return null;
  }

  const currentPrompt = event.eventPayload?.systemPrompt || "";
  const renderedEntries = renderEntries(hitEntries, variableContext);
  const { prependEntries, appendEntries } = splitEntriesByPosition(renderedEntries);
  return { systemPrompt: applyTextInjection(currentPrompt, prependEntries, appendEntries) };
}

export async function finalizeHook(
  event: ToolPkg.PromptFinalizeHookEvent
) {
  const stage = event.eventName || event.event;
  if (stage !== "before_finalize_prompt") {
    return null;
  }

  const { enabledEntries, callerCardId, variableContext, data } = await readPreparation(event, true);
  const promptEntries = enabledEntries.filter(
    (entry) => entry.inject_target === "user" || normalizeInjectPosition(entry) === "at_depth"
  );
  const keywordEntries = enabledEntries.filter((entry) => !entry.always_active);
  const payload = event.eventPayload || {};
  const history = (payload.preparedHistory || payload.chatHistory || []) as ToolPkg.PromptTurn[];

  const hitSystemEntries: WorldBookEntry[] = [];
  const hitUserEntries: WorldBookEntry[] = [];
  const hitChatEntries: WorldBookEntry[] = [];
  const hitIds = new Set<string>();

  function recordHit(entry: WorldBookEntry): boolean {
    if (hitIds.has(entry.id)) {
      return false;
    }
    if (!passesProbability(entry, data) || !tryAcceptEntry(entry, data)) {
      return false;
    }
    hitIds.add(entry.id);
    if (normalizeInjectPosition(entry) === "at_depth" || entry.inject_target === "assistant") {
      hitChatEntries.push(entry);
    } else if (entry.inject_target === "user") {
      hitUserEntries.push(entry);
    } else if (!entry.always_active) {
      hitSystemEntries.push(entry);
    }
    // Always-active system entries are injected by the system hook. They
    // still record here so their content can seed recursive scanning and
    // their budget spend is counted once across both hooks.
    return true;
  }

  // Constant entries activate first and consume book budget first, as in
  // SillyTavern. System constants were already accepted by the system hook
  // when it ran, so tryAcceptEntry does not spend for them twice.
  const recursionSeeds: WorldBookEntry[] = [];
  for (const entry of enabledEntries) {
    if (!entry.always_active || !matchesCharacterCard(entry, callerCardId)) {
      continue;
    }
    const isPromptEntry = promptEntries.includes(entry);
    if (recordHit(entry) && entry.prevent_recursion !== true && entryRecursiveScanningAllowed(entry, data)) {
      recursionSeeds.push(entry);
    } else if (!isPromptEntry && data.acceptedEntryIds.has(entry.id)) {
      // Accepted by the system hook in this same preparation.
      if (entry.prevent_recursion !== true && entryRecursiveScanningAllowed(entry, data)) {
        recursionSeeds.push(entry);
      }
    }
  }

  function initialScanText(entry: WorldBookEntry): string {
    const texts: string[] = [];
    if (payload.rawInput) {
      texts.push(payload.rawInput);
    }
    if (payload.processedInput && payload.processedInput !== payload.rawInput) {
      texts.push(payload.processedInput);
    }
    const depth = effectiveScanDepth(entry, data);
    if (depth > 0) {
      const userTurns = history.filter((turn) => turn && turn.kind === "USER" && turn.content);
      const startIndex = Math.max(0, userTurns.length - depth);
      for (let index = startIndex; index < userTurns.length; index += 1) {
        const turn = userTurns[index];
        if (turn?.content) {
          texts.push(turn.content);
        }
      }
    }
    return texts.join("\n");
  }

  // Level 0 scans the chat. Each later level scans the content of entries
  // accepted at the previous level, plus constant entries at level 1.
  // Every entry hits at most once, so recursion always terminates.
  let levelHits: WorldBookEntry[] = [];
  for (const entry of keywordEntries) {
    if (!matchesCharacterCard(entry, callerCardId)) {
      continue;
    }
    if (Math.max(0, Math.floor(Number(entry.delay_until_recursion) || 0)) > 0) {
      continue;
    }
    const scanText = initialScanText(entry);
    if (scanText && matchesEntry(entry, scanText) && recordHit(entry)) {
      levelHits.push(entry);
    }
  }

  let recursionLevel = 1;
  let seedEntries = [...recursionSeeds, ...levelHits];
  while (seedEntries.length > 0) {
    const scanText = seedEntries
      .filter(
        (entry) =>
          entry.prevent_recursion !== true && entryRecursiveScanningAllowed(entry, data)
      )
      .map((entry) => entry.content || "")
      .join("\n");
    if (!scanText) {
      break;
    }
    const nextLevelHits: WorldBookEntry[] = [];
    for (const entry of keywordEntries) {
      if (hitIds.has(entry.id) || !matchesCharacterCard(entry, callerCardId)) {
        continue;
      }
      if (entry.exclude_recursion === true || !entryRecursiveScanningAllowed(entry, data)) {
        continue;
      }
      if (Math.max(0, Math.floor(Number(entry.delay_until_recursion) || 0)) > recursionLevel) {
        continue;
      }
      if (matchesEntry(entry, scanText) && recordHit(entry)) {
        nextLevelHits.push(entry);
      }
    }
    if (nextLevelHits.length === 0) {
      break;
    }
    seedEntries = nextLevelHits;
    recursionLevel += 1;
  }

  // Injection order stays priority order inside each bucket, even though
  // recursive hits were discovered after initial hits.
  const byPriority = (left: WorldBookEntry, right: WorldBookEntry) =>
    (right.priority || 50) - (left.priority || 50);
  hitSystemEntries.sort(byPriority);
  hitUserEntries.sort(byPriority);
  hitChatEntries.sort(byPriority);

  if (hitSystemEntries.length === 0 && hitUserEntries.length === 0 && hitChatEntries.length === 0) {
    return null;
  }

  let nextHistory = [...history];
  let nextProcessedInput = String(payload.processedInput || payload.rawInput || "");

  if (hitSystemEntries.length > 0) {
    const renderedSystemEntries = renderEntries(hitSystemEntries, variableContext);
    const { prependEntries, appendEntries } = splitEntriesByPosition(renderedSystemEntries);
    let injected = false;
    const sysNext: ToolPkg.PromptTurn[] = [];

    for (const turn of nextHistory) {
      if (!injected && turn.kind === "SYSTEM") {
        const nextContent = applyTextInjection(turn.content || "", prependEntries, appendEntries);
        sysNext.push({ ...turn, content: nextContent });
        injected = true;
        continue;
      }
      sysNext.push(turn);
    }

    if (!injected) {
      sysNext.unshift({
        kind: "SYSTEM",
        content: applyTextInjection("", prependEntries, appendEntries)
      });
    }
    nextHistory = sysNext;
  }

  if (hitUserEntries.length > 0) {
    const renderedUserEntries = renderEntries(hitUserEntries, variableContext);
    const { prependEntries, appendEntries } = splitEntriesByPosition(renderedUserEntries);
    nextProcessedInput = applyTextInjection(nextProcessedInput, prependEntries, appendEntries);
  }

  if (hitChatEntries.length > 0) {
    nextHistory = insertAtDepthEntries(nextHistory, renderEntries(hitChatEntries, variableContext));
  }

  return {
    preparedHistory: nextHistory,
    processedInput: nextProcessedInput
  };
}

export async function onServiceInitialize(_event: ToolPkg.AppLifecycleHookEvent): Promise<void> {
  await initializeWorldBookStorage();
}

/** Registers lifecycle, management UI, and matching send and estimate prompt handlers. */
export function registerToolPkg() {
  ToolPkg.registerAppLifecycleHook({
    id: "service-initialize",
    event: "application_on_create",
    function: onServiceInitialize
  });

  ToolPkg.registerUiRoute({
    id: "worldbook_manager",
    route: WORLDBOOK_ROUTE,
    runtime: "compose_dsl",
    screen: worldbookManagerScreen,
    params: {},
    title: {
      zh: "世界书管理",
      en: "World Book Manager", ru: "Книги мира"
    }
  });

  ToolPkg.registerNavigationEntry({
    id: "worldbook_manager_toolbox",
    route: WORLDBOOK_ROUTE,
    surface: "toolbox",
    title: {
      zh: "世界书管理",
      en: "World Book Manager", ru: "Книги мира"
    },
    icon: Icons.Book,
    order: 210
  });

  // The manager (entries, groups, and book-level settings) was reachable
  // only from the toolbox, with no Settings category and no sidebar entry,
  // unlike Coding Suite and Web Search which register both surfaces. The
  // ToolPkg bridge has no settings surface, so the main sidebar is the
  // discoverable entry point a package can register itself.
  ToolPkg.registerNavigationEntry({
    id: "worldbook_manager_sidebar",
    route: WORLDBOOK_ROUTE,
    surface: "main_sidebar_plugins",
    title: {
      zh: "世界书管理",
      en: "World Book Manager"
    },
    icon: Icons.Book,
    order: 210
  });

  ToolPkg.registerSystemPromptComposeHook({
    id: "worldbook_always_active",
    function: systemPromptHook
  });

  ToolPkg.registerPromptFinalizeHook({
    id: "worldbook_keyword_inject",
    function: finalizeHook
  });

  ToolPkg.registerPromptEstimateFinalizeHook({
    id: "worldbook_keyword_estimate",
    function: finalizeHook
  });

  return true;
}
