import GoalPanelScreen from "../ui/goal_panel/index.ui.js";
import GoalSettingsScreen from "../ui/goal_settings/index.ui.js";
import {
  GoalService,
  readSingleActiveChatViewAsync,
  registerGoalModeIpc,
  removeTrackedChatViewAsync,
  upsertTrackedChatViewAsync,
} from "../shared/goal_mode_ipc.js";
import { isGoalRuntime, type GoalRecord, type GoalTrackedChatView } from "../shared/goal_mode_state.js";
import {
  applyEvidenceGate,
  buildJudgePrompt,
  extractToolEvidence,
  goalBudgetPause,
  heartbeatDue,
  parseCriteria,
  parseGoalFile,
  parseJudgeVerdict,
  renderGoalFile,
  stripToolMarkup,
  type GoalJudgeSettings,
  type GoalJudgeVerdict,
} from "../shared/goal_mode_judge.js";

const GOAL_COMMAND_ID = "goal_mode_command";
const GOAL_COMMAND_NAME = "goal";
const GOAL_SLOT_ID = "goal_mode_above_input";
const GOAL_INPUT_MENU_HOOK_ID = "goal_mode_input_menu";
const GOAL_INPUT_SLOT_TOGGLE_ID = "goal_mode_input_slot";
const GOAL_CHAT_INPUT_HOOK_ID = "goal_mode_chat_input";
const MAX_GOAL_OBJECTIVE_LENGTH = Number.MAX_SAFE_INTEGER;
const reviewedMessageTimestamps = new Set<string>();

/** Adds a non-empty supervision instruction to a composed prompt. */
function appendPrompt(base: string, extra: string): string {
  const normalizedBase = base.trim();
  const normalizedExtra = extra.trim();
  return normalizedBase ? `${normalizedBase}\n\n${normalizedExtra}` : normalizedExtra;
}

/** English-only build: never select a Chinese goal prompt. */
function resolveUseEnglish(_useEnglish: ToolPkg.JsonValue | undefined): boolean {
  return true;
}

/** Builds the model-visible supervision instruction for an active task goal. */
function buildGoalPrompt(goal: GoalRecord): string {
  const criteria = parseCriteria(goal.criteria);
  return [
    "An active task goal is attached to this chat.",
    `Goal: ${goal.objective}`,
    ...(criteria.length > 0
      ? [`Completion criteria:\n${criteria.map((item) => `- ${item}`).join("\n")}`]
      : []),
    "Keep working toward this goal across turns. Verify the requested result before declaring it complete.",
    "A separate judge model checks completion after your response. It requires evidence from tool results or files, not your assertion, so run checks and read results back with tools.",
    "Return the actual work result in your response.",
  ].join("\n");
}

/** Active goal time, excluding paused spans, for time budgets. */
function goalActiveMs(goal: GoalRecord, now: number): number {
  const end = goal.pausedAt ?? goal.completedAt ?? now;
  return Math.max(0, end - goal.startedAt - goal.pausedDurationMs);
}

/** Persistent goal file path for one chat. */
function goalFilePath(chatId: string, settings: GoalJudgeSettings): string {
  const directory = settings.goalFileDirectory !== ""
    ? settings.goalFileDirectory.replace(/\/+$/, "")
    : `${ToolPkg.getSpaceDataDir()}/goals`;
  return `${directory}/${chatId.replace(/[^A-Za-z0-9._-]/g, "_")}.md`;
}

/**
 * Re-reads the persistent goal file. Edits to Objective or Completion
 * criteria in the file win over the stored record, so a multi-day goal
 * can be steered by editing one file. A missing or unparsable file
 * leaves the stored goal untouched.
 */
async function syncGoalFromFile(chatId: string, settings: GoalJudgeSettings): Promise<GoalRecord | null> {
  const goal = await GoalService.read(chatId);
  if (!goal || !settings.goalFileEnabled) return goal;
  try {
    const path = goalFilePath(chatId, settings);
    if (!(await Tools.Files.exists(path)).exists) return goal;
    const parsed = parseGoalFile((await Tools.Files.read(path)).content);
    if (!parsed) return goal;
    if (parsed.objective === goal.objective && parsed.criteria === goal.criteria) return goal;
    return (await GoalService.updateText(chatId, parsed)) ?? goal;
  } catch {
    return goal;
  }
}

/** Writes the persistent goal file with current status and last verdict. */
async function writeGoalFile(chatId: string, settings: GoalJudgeSettings): Promise<void> {
  if (!settings.goalFileEnabled) return;
  const goal = await GoalService.read(chatId);
  if (!goal) return;
  try {
    const path = goalFilePath(chatId, settings);
    const directory = path.slice(0, path.lastIndexOf("/"));
    await Tools.Files.mkdir(directory, true);
    const content = renderGoalFile(
      goal,
      {
        rounds: goal.rounds,
        inputTokens: goal.inputTokens,
        outputTokens: goal.outputTokens,
        activeMs: goalActiveMs(goal, Date.now()),
      },
      goal.verdicts.length > 0 ? goal.verdicts[goal.verdicts.length - 1] : null,
    );
    await Tools.Files.write(path, content, false);
  } catch {
    // The stored record stays authoritative when the file cannot be written.
  }
}

/** Sends a hidden follow-up turn to the goal chat. */
function sendGoalFollowUp(chatId: string, message: string): void {
  void Tools.Chat.sendMessage({
    kind: "submit", chatId, runtime: "main",
    input: { text: message, attachments: [], replyToMessageTimestamp: null },
    turn: { kind: "execute", hideUserMessage: true }, notifyReply: false,
  }).catch((error) => {
    void Tools.System.toast(`Goal follow-up failed: ${error instanceof Error ? error.message : String(error)}`);
  });
}

/**
 * Applies one judge verdict. Completed completes the goal. Anything else
 * continues, unless a round or budget limit pauses the goal first with
 * the exact numbers recorded on the goal and shown in the status card.
 */
async function applyJudgeVerdict(
  chatId: string,
  verdict: GoalJudgeVerdict,
  settings: GoalJudgeSettings,
): Promise<void> {
  const goal = await GoalService.read(chatId);
  if (!goal || goal.status !== "active") return;
  if (verdict.decision === "completed") {
    // GoalService.status re-arms only when the user has not manually
    // turned goal mode off, so a manual off wins even over a review
    // that was already in flight when the user turned it off.
    await GoalService.status(chatId, "completed");
    await writeGoalFile(chatId, settings);
    return;
  }
  const pause = goalBudgetPause(
    {
      rounds: goal.rounds,
      inputTokens: goal.inputTokens,
      outputTokens: goal.outputTokens,
      activeMs: goalActiveMs(goal, Date.now()),
    },
    settings,
  );
  if (pause !== null) {
    await GoalService.budgetPause(chatId, pause);
    await writeGoalFile(chatId, settings);
    void Tools.System.toast(pause);
    return;
  }
  const downgrade = verdict.downgradedFromCompleted
    ? `\nJudge note: ${verdict.downgradedFromCompleted} Produce tool-result evidence, for example run the check, read the file back, or show the output.`
    : "";
  const message = verdict.decision === "incomplete"
    ? `Please continue completing the current goal. Judge verdict: ${verdict.reason}\nStill missing: ${verdict.missing}${downgrade}`
    : `Please re-check your last result against the current goal and its completion criteria, item by item. Only add the actually missing work, verify it with tools so the result is in tool output, and at the end clearly state what is still incomplete.${downgrade}`;
  sendGoalFollowUp(chatId, message);
}

/**
 * Judges one persisted assistant response with a separate model call.
 * The judge sees the objective, the completion criteria, the worker
 * assertion, and tool results as evidence. The evidence gate then runs
 * in code: completed without cited tool-result evidence, or with a
 * criterion unmet, is downgraded before anything completes.
 */
export async function onChatMessagePersisted(event: ToolPkg.ChatMessageHookEvent): Promise<void> {
  if (event.eventName !== "message_persisted") {
    return;
  }
  const payload = event.eventPayload;
  if (
    payload.sender !== "ai" ||
    typeof payload.chatId !== "string" ||
    typeof payload.timestamp !== "number" ||
    typeof payload.completedAt !== "number" ||
    payload.completedAt <= 0
  ) {
    return;
  }
  const response = payload.content?.trim();
  if (!response) {
    return;
  }
  const settings = await GoalService.settings();
  const goal = await syncGoalFromFile(payload.chatId, settings);
  if (!goal || goal.status !== "active") {
    return;
  }
  const reviewKey = `${payload.chatId}:${payload.timestamp}`;
  if (
    (goal.lastReviewedMessageTimestamp !== undefined && payload.timestamp <= goal.lastReviewedMessageTimestamp) ||
    reviewedMessageTimestamps.has(reviewKey)
  ) {
    return;
  }
  reviewedMessageTimestamps.add(reviewKey);
  try {
    const criteria = parseCriteria(goal.criteria);
    const evidence = extractToolEvidence(response);
    const result = await Tools.Chat.call({
      functionType: settings.judgeFunctionType,
      turns: [
        {
          kind: "SYSTEM",
          content: "You are a strict task-completion judge, separate from the worker model. Do not call tools.",
        },
        {
          kind: "USER",
          content: buildJudgePrompt(goal.objective, criteria, stripToolMarkup(response), evidence, settings),
        },
      ],
      recordTokenUsage: true,
      enableThinking: false,
    });
    const gated = applyEvidenceGate(parseJudgeVerdict(result.text), criteria, evidence, settings.requireEvidence);
    const verdict: GoalJudgeVerdict = {
      ...gated,
      at: Date.now(),
      round: goal.rounds + 1,
      judgeFunctionType: settings.judgeFunctionType,
    };
    await GoalService.recordRound(payload.chatId, {
      inputTokens: typeof payload.inputTokens === "number" ? payload.inputTokens : 0,
      outputTokens: typeof payload.outputTokens === "number" ? payload.outputTokens : 0,
      verdict,
    });
    await applyJudgeVerdict(payload.chatId, verdict, settings);
    await GoalService.reviewed(payload.chatId, payload.timestamp);
    await writeGoalFile(payload.chatId, settings);
  } finally {
    reviewedMessageTimestamps.delete(reviewKey);
  }
}

/**
 * Heartbeat advancement, opt in and off by default. On the interval
 * schedule, idle active goals are re-read from their goal file and
 * advanced one round. Manual off, paused, completed, and budget-paused
 * goals are never advanced, and a goal advances at most once per
 * heartbeat interval.
 */
export async function onGoalHeartbeat(): Promise<void> {
  const settings = await GoalService.settings();
  if (!settings.heartbeatEnabled) return;
  const now = Date.now();
  for (const { chatId, goal } of await GoalService.list()) {
    if (!heartbeatDue(goal, settings, now)) continue;
    if (await GoalService.manualOff(chatId)) continue;
    const current = await syncGoalFromFile(chatId, settings);
    if (!current || current.status !== "active") continue;
    const pause = goalBudgetPause(
      {
        rounds: current.rounds,
        inputTokens: current.inputTokens,
        outputTokens: current.outputTokens,
        activeMs: goalActiveMs(current, now),
      },
      settings,
    );
    if (pause !== null) {
      await GoalService.budgetPause(chatId, pause);
      await writeGoalFile(chatId, settings);
      continue;
    }
    await GoalService.heartbeat(chatId, now);
    sendGoalFollowUp(
      chatId,
      `Heartbeat: continue the current goal. Goal: ${current.objective}`
        + (current.criteria.trim() ? `\nCompletion criteria:\n${current.criteria.trim()}` : "")
        + "\nVerify progress with tools so completion can be judged from tool-result evidence.",
    );
  }
}

/** Resolves the single chat currently targeted by a slash command. */
async function requireActiveChatView(): Promise<GoalTrackedChatView | ToolPkg.CoreCommandResult> {
  const view = await readSingleActiveChatViewAsync();
  return view ?? {
    stderr: "No active chat view is available for /goal.",
    json: { ok: false, error: "chat_view_missing" },
  };
}

/** Distinguishes a command error result from a tracked chat view. */
function isCommandResult(value: GoalTrackedChatView | ToolPkg.CoreCommandResult): value is ToolPkg.CoreCommandResult {
  return "stdout" in value || "stderr" in value;
}

/** Builds the rejection result for an invalid one-message goal input. */
function buildGoalInputValidationResult(objective: string, useEnglish: boolean): ToolPkg.ChatInputHookObjectResult | null {
  if (!objective) {
    return { action: "Block", message: useEnglish ? "A task goal requires message text." : "Please enter a task goal." };
  }
  if (objective.length > MAX_GOAL_OBJECTIVE_LENGTH) {
    return {
      action: "Block",
      message: useEnglish
        ? `Task goal exceeds ${MAX_GOAL_OBJECTIVE_LENGTH} characters.`
        : `Task goal must not exceed ${MAX_GOAL_OBJECTIVE_LENGTH} characters.`,
    };
  }
  return null;
}

/** Executes Codex-compatible goal state commands for the active chat. */
export async function onGoalCommand(event: ToolPkg.CoreCommandHookEvent): Promise<ToolPkg.CoreCommandResult> {
  const args = event.eventPayload.args.map((arg) => arg.trim()).filter((arg) => arg !== "");
  const viewOrResult = await requireActiveChatView();
  if (isCommandResult(viewOrResult)) {
    return viewOrResult;
  }
  const chatId = viewOrResult.chatId;
  if (args.length === 0) {
    const goal = await GoalService.read(chatId);
    if (!goal) return { stdout: "No task goal is set.", json: { ok: true, chatId, goal } };
    const last = goal.verdicts.length > 0 ? goal.verdicts[goal.verdicts.length - 1] : null;
    return {
      stdout: [
        `Goal (${goal.status}): ${goal.objective}`,
        ...(goal.criteria.trim() ? [`Completion criteria:\n${goal.criteria.trim()}`] : []),
        `Judged rounds: ${goal.rounds}, tokens: ${goal.inputTokens} input, ${goal.outputTokens} output`,
        ...(last ? [`Last judge verdict: ${last.decision} (round ${last.round}): ${last.reason}`] : []),
        ...(goal.budgetPauseReason ? [goal.budgetPauseReason] : []),
      ].join("\n"),
      json: { ok: true, chatId, goal },
    };
  }
  const command = args[0].toLowerCase();
  if (command === "clear" && args.length === 1) {
    await GoalService.clear(chatId);
    return { stdout: "Task goal cleared.", json: { ok: true, action: "clear", chatId } };
  }
  if (command === "pause" && args.length === 1) {
    const goal = await GoalService.status(chatId, "paused");
    return {
      stdout: goal ? "Task goal paused." : "No task goal is set.",
      json: { ok: goal !== null, action: "pause", chatId, goal },
    };
  }
  if (command === "resume" && args.length === 1) {
    const goal = await GoalService.status(chatId, "active");
    return {
      stdout: goal ? "Task goal resumed." : "No task goal is set.",
      json: { ok: goal !== null, action: "resume", chatId, goal },
    };
  }
  if (command === "criteria") {
    const criteria = args.slice(1).join(" ").split(";").map((item) => item.trim()).filter(Boolean).join("\n");
    const goal = await GoalService.updateText(chatId, { criteria });
    if (goal) await writeGoalFile(chatId, await GoalService.settings());
    return {
      stdout: goal
        ? criteria ? `Completion criteria set:\n${criteria}` : "Completion criteria cleared."
        : "No task goal is set.",
      json: { ok: goal !== null, action: "criteria", chatId, goal },
    };
  }
  const objective = command === "edit" ? args.slice(1).join(" ") : args.join(" ");
  if (!objective) {
    return { stderr: "Goal objective is required.", json: { ok: false, error: "objective_required" } };
  }
  if (objective.length > MAX_GOAL_OBJECTIVE_LENGTH) {
    return {
      stderr: `Goal objective exceeds ${MAX_GOAL_OBJECTIVE_LENGTH} characters.`,
      json: { ok: false, error: "objective_too_long" },
    };
  }
  const goal = command === "edit"
    ? (await GoalService.updateText(chatId, { objective })) ?? (await GoalService.set(chatId, objective))
    : await GoalService.set(chatId, objective);
  await writeGoalFile(chatId, await GoalService.settings());
  return {
    stdout: command === "edit" ? "Task goal updated." : "Task goal set.",
    json: { ok: true, action: command === "edit" ? "edit" : "set", chatId, goal },
  };
}

/** Tracks the chat view targeted by goal commands and Compose DSL panels. */
export async function onChatViewEvent(event: ToolPkg.ChatViewHookEvent): Promise<void> {
  const payload = event.eventPayload;
  const viewId = payload.viewId;
  const chatId = payload.chatId;
  const runtime = payload.runtime;
  if (typeof viewId !== "string" || typeof chatId !== "string" || !isGoalRuntime(runtime)) {
    return;
  }
  if (event.eventName === "view_closed") {
    await removeTrackedChatViewAsync(runtime, viewId);
    return;
  }
  const title = payload.title;
  if (typeof title !== "string") {
    return;
  }
  await upsertTrackedChatViewAsync({
    viewId,
    chatId,
    runtime,
    title,
    updatedAt: Date.now(),
  });
}

/**
 * The toggle reflects the goal itself, not the one-message arming flag:
 * on while a goal is active for this chat (or the next message is armed
 * as a new goal), off otherwise. Turning it off pauses the active goal
 * instead of clearing it, so it can be resumed; turning it on resumes a
 * paused goal, or arms the next message as a new goal when there is none.
 */
async function goalToggleChecked(chatId: string): Promise<boolean> {
  const goal = await GoalService.read(chatId);
  if (goal !== null && goal.status === "active") return true;
  return GoalService.inputEnabled(chatId);
}

export async function onInputMenuToggle(
  event: ToolPkg.InputMenuToggleHookEvent
): Promise<ToolPkg.InputMenuToggleObjectResult | null> {
  const payload = event.eventPayload;
  const action = payload.action;
  const chatId = payload.chatId;
  if ((action !== "create" && action !== "toggle") || chatId === undefined) {
    return null;
  }
  const goal = await GoalService.read(chatId);
  const armed = await GoalService.inputEnabled(chatId);
  const checked = (goal !== null && goal.status === "active") || armed;
  if (action === "create") {
    return {
      toggles: [
        {
          id: GOAL_INPUT_SLOT_TOGGLE_ID,
          title: "Task goal",
          description:
            goal !== null && goal.status === "active"
              ? "Task goal is active for this chat. Turn off to pause it. It stays on after a goal completes, and the next message becomes the next goal."
              : goal !== null && goal.status === "paused"
                ? "Task goal is paused. Turn on to resume it."
                : "Use the next message as this chat's task goal. It stays on after a goal completes, and the next message becomes the next goal.",
          icon: Icons.Assignment,
          isChecked: checked,
          slot: "general",
        },
      ],
    };
  }
  if (payload.toggleId === GOAL_INPUT_SLOT_TOGGLE_ID) {
    if (checked) {
      // Turning off: pause an active goal so the review loop stops,
      // or disarm when only the next message was armed as a goal.
      // Record the manual off first and disarm last, so a completion
      // re-arm already in flight cannot slip between the two writes
      // and turn the toggle back on by itself.
      await GoalService.setManualOff(chatId, true);
      if (goal !== null && goal.status === "active") {
        await GoalService.status(chatId, "paused");
      }
      await GoalService.setInput(chatId, false);
    } else if (goal !== null && goal.status === "paused") {
      // Turning on again clears the manual-off flag, then resumes.
      await GoalService.setManualOff(chatId, false);
      await GoalService.status(chatId, "active");
      await GoalService.setInput(chatId, false);
    } else {
      // No active or paused goal: clear the manual-off flag and arm
      // the next message as the goal.
      await GoalService.setManualOff(chatId, false);
      await GoalService.setInput(chatId, true);
    }
  }
  return null;
}

/**
 * Establishes a goal from the armed chat input and disarms the one-message
 * slot. The toggle stays on after this because it now reflects the active
 * goal, not the arming flag, so a sent message no longer turns it off.
 */
export async function onChatInput(
  event: ToolPkg.ChatInputHookEvent
): Promise<ToolPkg.ChatInputHookObjectResult | null> {
  const payload = event.eventPayload;
  const chatId = payload.chatId;
  if (
    (event.eventName !== "submit_requested" && event.eventName !== "submitted") ||
    chatId === undefined ||
    !(await GoalService.inputEnabled(chatId))
  ) {
    return null;
  }
  const objective = (payload.text ?? "").trim();
  if (event.eventName === "submit_requested") {
    const validation = buildGoalInputValidationResult(objective, resolveUseEnglish(payload.useEnglish));
    if (validation) {
      return validation;
    }
  }
  if (event.eventName === "submitted") {
    await GoalService.set(chatId, objective);
    await GoalService.setInput(chatId, false);
  }
  return null;
}

/** Adds active goal supervision immediately before the model request. */
export async function onPromptFinalize(
  event: ToolPkg.PromptFinalizeHookEvent
): Promise<ToolPkg.PromptHookObjectResult | null> {
  const payload = event.eventPayload;
  const stage = payload.stage === undefined ? event.eventName : payload.stage;
  if (stage !== "before_send_to_model" || payload.chatId === undefined || payload.preparedHistory === undefined) {
    return null;
  }
  const settings = await GoalService.settings();
  const goal = await syncGoalFromFile(payload.chatId, settings);
  if (!goal || goal.status !== "active") {
    return null;
  }
  const instruction = buildGoalPrompt(goal);
  const history = payload.preparedHistory.slice();
  const systemIndex = history.findIndex((turn) => turn.kind === "SYSTEM");
  if (systemIndex < 0) {
    history.unshift({ kind: "SYSTEM", content: instruction });
  } else {
    history[systemIndex] = {
      ...history[systemIndex],
      content: appendPrompt(history[systemIndex].content, instruction),
    };
  }
  return { preparedHistory: history };
}

/** Public goal operations use the same routed durable owner as native goal controls. */
export async function goalRead(event: ToolPkg.PublicApiEvent<{ chatId: string }>) {
  if (typeof event.payload?.chatId !== "string" || !event.payload.chatId.trim()) throw new Error("chatId is required");
  return GoalService.read(event.payload.chatId);
}
export async function goalCreate(event: ToolPkg.PublicApiEvent<{ chatId: string; objective: string; criteria?: string }>) {
  const { chatId, objective, criteria } = event.payload ?? {};
  if (typeof chatId !== "string" || !chatId.trim() || typeof objective !== "string" || !objective.trim() || objective.length > MAX_GOAL_OBJECTIVE_LENGTH) throw new Error("A chatId and objective are required");
  const existing = await GoalService.read(chatId);
  if (existing !== null && existing.status !== "completed") throw new Error("This chat already has an unfinished goal");
  const goal = await GoalService.set(chatId, objective, typeof criteria === "string" ? criteria : undefined);
  await writeGoalFile(chatId, await GoalService.settings());
  return goal;
}
export async function goalStatus(event: ToolPkg.PublicApiEvent<{ chatId: string; status: "active" | "paused" | "completed" }>) {
  const { chatId, status } = event.payload ?? {};
  if (typeof chatId !== "string" || !chatId.trim() || (status !== "active" && status !== "paused" && status !== "completed")) throw new Error("Invalid goal status request");
  return GoalService.status(chatId, status);
}

registerGoalModeIpc();

/** Registers goal commands, supervision hooks, and the composer panel. */
export function registerToolPkg(): boolean {
  ToolPkg.registerApi({ name: "goal.read", function: goalRead });
  ToolPkg.registerApi({ name: "goal.create", function: goalCreate });
  ToolPkg.registerApi({ name: "goal.status", function: goalStatus });
  ToolPkg.registerCoreCommand({
    id: GOAL_COMMAND_ID,
    name: GOAL_COMMAND_NAME,
    title: { zh: "Task Goal", en: "Task Goal" },
    description: { zh: "Set, view, pause, resume, edit, or clear the current chat task goal.", en: "Set, view, pause, resume, edit, or clear the current chat task goal." },
    usage: "/goal [objective|edit <objective>|criteria <criterion; criterion>|pause|resume|clear]",
    function: onGoalCommand,
  });
  ToolPkg.registerInputMenuTogglePlugin({
    id: GOAL_INPUT_MENU_HOOK_ID,
    function: onInputMenuToggle,
  });
  ToolPkg.registerChatInputHook({ id: GOAL_CHAT_INPUT_HOOK_ID, function: onChatInput });
  ToolPkg.registerChatViewHook({ id: "goal_mode_chat_view", function: onChatViewEvent });
  ToolPkg.registerChatMessageHook({ id: "goal_mode_message_persisted", function: onChatMessagePersisted });
  ToolPkg.registerPromptFinalizeHook({ id: "goal_mode_prompt_finalize", function: onPromptFinalize });
  ToolPkg.registerPromptEstimateFinalizeHook({ id: "goal_mode_prompt_estimate", function: onPromptFinalize });
  ToolPkg.registerUiRoute({
    id: "settings",
    route: "toolpkg:com.operit.goal_mode_bundle:ui:settings",
    screen: GoalSettingsScreen,
    runtime: "compose_dsl",
    keepAlive: false,
    title: { zh: "Goal Mode", en: "Goal Mode" },
  });
  ToolPkg.registerNavigationEntry({
    id: "goal-mode-settings",
    route: "toolpkg:com.operit.goal_mode_bundle:ui:settings",
    surface: "toolbox",
    title: { zh: "Goal Mode", en: "Goal Mode" },
    icon: "flag",
    order: 153,
  });
  ToolPkg.registerHostEventHook({
    id: "goal_mode_heartbeat",
    source: "interval",
    trigger: { kind: "interval", intervalMs: 900000 },
    function: onGoalHeartbeat,
  });
  ToolPkg.registerChatComposerSlot({
    id: GOAL_SLOT_ID,
    slot: "above_input",
    screen: GoalPanelScreen,
    order: -100,
    keepAlive: true,
  });
  return true;
}
