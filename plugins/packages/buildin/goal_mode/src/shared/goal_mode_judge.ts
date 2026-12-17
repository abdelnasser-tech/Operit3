/**
 * Goal judging, budgets, and the persistent goal file.
 *
 * Pure logic only: no host calls, so every rule here is unit tested.
 * The judge is a separate model call. It cannot complete a goal on the
 * worker model's assertion alone when evidence is required: a completed
 * verdict must cite evidence quotes that actually appear in tool results
 * from the reviewed response, and every stated completion criterion must
 * be marked met with its own evidence.
 */

export type GoalJudgeSettings = {
  /** Functional Config type for the judge call. CHAT inherits the chat model. */
  judgeFunctionType: string;
  /** Completed verdicts must cite tool-result evidence. Default on. */
  requireEvidence: boolean;
  /** Criteria applied to a new goal when none are set on the goal itself. */
  defaultCriteria: string;
  /** Maximum judged rounds before the goal pauses. 0 means unlimited. */
  maxRounds: number;
  /** Goal token budget across rounds. 0 means off. */
  tokenBudget: number;
  /** Goal cost budget in USD. 0 means off. Never pauses without prices. */
  costBudgetUsd: number;
  /** Goal active-time budget in minutes. 0 means off. */
  minuteBudget: number;
  /** USD per 1M input tokens for cost estimates. 0 means unknown. */
  inputPricePerMillionUsd: number;
  /** USD per 1M output tokens for cost estimates. 0 means unknown. */
  outputPricePerMillionUsd: number;
  /** Verdicts kept on the goal record. 0 means unlimited. */
  verdictHistoryLimit: number;
  /** Characters of tool-result evidence sent to the judge. 0 means all. */
  evidenceCharLimit: number;
  /** Write and re-read a persistent goal file each round. Default on. */
  goalFileEnabled: boolean;
  /** Goal file directory. Empty uses the package space data directory. */
  goalFileDirectory: string;
  /** Advance idle active goals on a schedule. Default off, opt in. */
  heartbeatEnabled: boolean;
  /** Hours of inactivity before a heartbeat advancement. */
  heartbeatIntervalHours: number;
};

export const GOAL_JUDGE_FUNCTION_TYPES = [
  "CHAT",
  "SUMMARY",
  "TITLE_GENERATION",
  "MEMORY",
  "UI_CONTROLLER",
  "TRANSLATION",
  "GREP",
  "ROLE_RESPONSE_PLANNER",
] as const;

export function defaultGoalJudgeSettings(): GoalJudgeSettings {
  return {
    judgeFunctionType: "CHAT",
    requireEvidence: true,
    defaultCriteria: "",
    maxRounds: 0,
    tokenBudget: 0,
    costBudgetUsd: 0,
    minuteBudget: 0,
    inputPricePerMillionUsd: 0,
    outputPricePerMillionUsd: 0,
    verdictHistoryLimit: 50,
    evidenceCharLimit: 20000,
    goalFileEnabled: true,
    goalFileDirectory: "",
    heartbeatEnabled: false,
    heartbeatIntervalHours: 1,
  };
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function nonNegativeOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

/** Validates stored or submitted settings, falling back per field. */
export function parseGoalJudgeSettings(value: unknown): GoalJudgeSettings {
  const defaults = defaultGoalJudgeSettings();
  if (typeof value !== "object" || value === null || Array.isArray(value)) return defaults;
  const record = value as Record<string, unknown>;
  const functionType = typeof record.judgeFunctionType === "string"
    && (GOAL_JUDGE_FUNCTION_TYPES as readonly string[]).includes(record.judgeFunctionType)
    ? record.judgeFunctionType
    : defaults.judgeFunctionType;
  return {
    judgeFunctionType: functionType,
    requireEvidence: boolOr(record.requireEvidence, defaults.requireEvidence),
    defaultCriteria: typeof record.defaultCriteria === "string" ? record.defaultCriteria : defaults.defaultCriteria,
    maxRounds: Math.floor(nonNegativeOr(record.maxRounds, defaults.maxRounds)),
    tokenBudget: Math.floor(nonNegativeOr(record.tokenBudget, defaults.tokenBudget)),
    costBudgetUsd: nonNegativeOr(record.costBudgetUsd, defaults.costBudgetUsd),
    minuteBudget: nonNegativeOr(record.minuteBudget, defaults.minuteBudget),
    inputPricePerMillionUsd: nonNegativeOr(record.inputPricePerMillionUsd, defaults.inputPricePerMillionUsd),
    outputPricePerMillionUsd: nonNegativeOr(record.outputPricePerMillionUsd, defaults.outputPricePerMillionUsd),
    verdictHistoryLimit: Math.floor(nonNegativeOr(record.verdictHistoryLimit, defaults.verdictHistoryLimit)),
    evidenceCharLimit: Math.floor(nonNegativeOr(record.evidenceCharLimit, defaults.evidenceCharLimit)),
    goalFileEnabled: boolOr(record.goalFileEnabled, defaults.goalFileEnabled),
    goalFileDirectory: typeof record.goalFileDirectory === "string" ? record.goalFileDirectory.trim() : defaults.goalFileDirectory,
    heartbeatEnabled: boolOr(record.heartbeatEnabled, defaults.heartbeatEnabled),
    heartbeatIntervalHours: Math.max(0.05, nonNegativeOr(record.heartbeatIntervalHours, defaults.heartbeatIntervalHours) || defaults.heartbeatIntervalHours),
  };
}

/** Splits criteria text into checklist items, one per non-empty line. */
export function parseCriteria(criteria: string): string[] {
  return criteria
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim())
    .filter((line) => line !== "");
}

export type GoalEvidenceItem = {
  /** Tool name when the block names one, else "tool_result". */
  source: string;
  text: string;
};

/**
 * Extracts tool-result blocks from persisted assistant content. These are
 * the only evidence a completed verdict may cite: the worker model's own
 * prose is an assertion, not evidence.
 */
export function extractToolEvidence(content: string): GoalEvidenceItem[] {
  const items: GoalEvidenceItem[] = [];
  const pattern = /<tool_result(?:_([A-Za-z0-9_]+))?\b[^>]*>([\s\S]*?)<\/tool_result(?:_[A-Za-z0-9_]+)?>/giu;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    const text = match[2].trim();
    if (text) items.push({ source: match[1] ?? "tool_result", text });
  }
  return items;
}

/** Removes tool markup so the judge reads the worker assertion separately. */
export function stripToolMarkup(content: string): string {
  return content
    .replace(/<tool(?:_[A-Za-z0-9_]+)?\b[^>]*>[\s\S]*?<\/tool(?:_[A-Za-z0-9_]+)?>/giu, " ")
    .replace(/<tool_result(?:_[A-Za-z0-9_]+)?\b[^>]*>[\s\S]*?<\/tool_result(?:_[A-Za-z0-9_]+)?>/giu, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function normalizeForQuote(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/** True when a cited quote actually appears in the extracted evidence. */
export function quoteAppearsInEvidence(quote: string, evidence: GoalEvidenceItem[]): boolean {
  const needle = normalizeForQuote(quote);
  if (needle.length < 4) return false;
  return evidence.some((item) => normalizeForQuote(item.text).includes(needle));
}

export type GoalCriterionVerdict = {
  criterion: string;
  met: boolean;
  evidence: string;
};

export type GoalJudgeVerdict = {
  decision: "completed" | "incomplete" | "insufficient";
  reason: string;
  missing: string;
  /** Evidence quotes the judge cited for a completed verdict. */
  evidence: string[];
  criteria: GoalCriterionVerdict[];
  /** Set when the evidence gate downgraded a completed verdict. */
  downgradedFromCompleted?: string;
  at: number;
  round: number;
  judgeFunctionType: string;
};

/** Parses and validates the judge JSON response. Throws on bad shape. */
export function parseJudgeVerdict(text: string): Omit<GoalJudgeVerdict, "at" | "round" | "judgeFunctionType" | "downgradedFromCompleted"> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Goal judge response is not a JSON object.");
  const parsed: unknown = JSON.parse(text.slice(start, end + 1));
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Goal judge response must be a JSON object.");
  }
  const value = parsed as Record<string, unknown>;
  const decision = value.decision;
  if (decision !== "completed" && decision !== "incomplete" && decision !== "insufficient") {
    throw new Error("Goal judge response has an invalid decision.");
  }
  if (typeof value.reason !== "string" || typeof value.missing !== "string") {
    throw new Error("Goal judge response must include reason and missing strings.");
  }
  const evidence = Array.isArray(value.evidence)
    ? value.evidence.filter((item): item is string => typeof item === "string" && item.trim() !== "")
    : [];
  const criteria = Array.isArray(value.criteria)
    ? value.criteria.flatMap((item) => {
        if (typeof item !== "object" || item === null || Array.isArray(item)) return [];
        const row = item as Record<string, unknown>;
        if (typeof row.criterion !== "string") return [];
        return [{
          criterion: row.criterion,
          met: row.met === true,
          evidence: typeof row.evidence === "string" ? row.evidence : "",
        }];
      })
    : [];
  return { decision, reason: value.reason, missing: value.missing, evidence, criteria };
}

/**
 * Applies the evidence gate to a parsed verdict. A completed verdict is
 * downgraded to insufficient when evidence is required and no cited quote
 * appears in tool results, and to incomplete when a stated criterion is
 * unmet or was not judged. The judge model cannot waive this.
 */
export function applyEvidenceGate(
  verdict: Omit<GoalJudgeVerdict, "at" | "round" | "judgeFunctionType" | "downgradedFromCompleted">,
  criteria: string[],
  evidence: GoalEvidenceItem[],
  requireEvidence: boolean,
): Omit<GoalJudgeVerdict, "at" | "round" | "judgeFunctionType"> {
  if (verdict.decision !== "completed") return verdict;
  if (criteria.length > 0) {
    const judged = new Map(verdict.criteria.map((row) => [normalizeForQuote(row.criterion), row]));
    const unmet = criteria.filter((criterion) => {
      const row = judged.get(normalizeForQuote(criterion));
      return !row || !row.met;
    });
    if (unmet.length > 0) {
      return {
        ...verdict,
        decision: "incomplete",
        missing: verdict.missing || `Criteria not proven met: ${unmet.join("; ")}`,
        downgradedFromCompleted: `Judge said completed but ${unmet.length} of ${criteria.length} criteria were not marked met.`,
      };
    }
    if (requireEvidence) {
      const unproven = verdict.criteria.filter(
        (row) => row.met && !quoteAppearsInEvidence(row.evidence, evidence),
      );
      if (unproven.length > 0) {
        return {
          ...verdict,
          decision: "insufficient",
          missing: verdict.missing || "Criterion evidence quotes do not appear in tool results.",
          downgradedFromCompleted: "Judge said completed but criterion evidence was not found in tool results. A model assertion is not evidence.",
        };
      }
    }
    return verdict;
  }
  if (requireEvidence && !verdict.evidence.some((quote) => quoteAppearsInEvidence(quote, evidence))) {
    return {
      ...verdict,
      decision: "insufficient",
      missing: verdict.missing || "No cited evidence quote appears in tool results.",
      downgradedFromCompleted: evidence.length === 0
        ? "Judge said completed but the response contains no tool results. A model assertion is not evidence."
        : "Judge said completed but its evidence quotes do not appear in tool results. A model assertion is not evidence.",
    };
  }
  return verdict;
}

export type GoalUsage = {
  rounds: number;
  inputTokens: number;
  outputTokens: number;
  activeMs: number;
};

/** Cost estimate in USD, or null when prices are unknown. Never invented. */
export function estimateGoalCostUsd(usage: GoalUsage, settings: GoalJudgeSettings): number | null {
  if (settings.inputPricePerMillionUsd <= 0 && settings.outputPricePerMillionUsd <= 0) return null;
  return (usage.inputTokens / 1_000_000) * settings.inputPricePerMillionUsd
    + (usage.outputTokens / 1_000_000) * settings.outputPricePerMillionUsd;
}

/**
 * Budget check with the same semantics as task budgets: pause at the
 * round boundary with exact numbers, cost never pauses without known
 * prices. Returns the pause reason, or null to continue.
 */
export function goalBudgetPause(usage: GoalUsage, settings: GoalJudgeSettings): string | null {
  if (settings.maxRounds > 0 && usage.rounds >= settings.maxRounds) {
    return `Goal paused at the round limit: ${usage.rounds} of ${settings.maxRounds} judged rounds used. Raise Max judged rounds in Goal Mode settings or resume the goal to continue.`;
  }
  const tokens = usage.inputTokens + usage.outputTokens;
  if (settings.tokenBudget > 0 && tokens >= settings.tokenBudget) {
    return `Goal paused at its token budget: ${tokens} of ${settings.tokenBudget} tokens used (${usage.inputTokens} input, ${usage.outputTokens} output). Raise the goal token budget in Goal Mode settings or resume the goal to continue.`;
  }
  const cost = estimateGoalCostUsd(usage, settings);
  if (settings.costBudgetUsd > 0 && cost !== null && cost >= settings.costBudgetUsd) {
    return `Goal paused at its cost budget: estimated $${cost.toFixed(4)} of $${settings.costBudgetUsd.toFixed(4)} used. Raise the goal cost budget in Goal Mode settings or resume the goal to continue.`;
  }
  const minutes = usage.activeMs / 60_000;
  if (settings.minuteBudget > 0 && minutes >= settings.minuteBudget) {
    return `Goal paused at its time budget: ${minutes.toFixed(1)} of ${settings.minuteBudget} active minutes used. Raise the goal time budget in Goal Mode settings or resume the goal to continue.`;
  }
  return null;
}

/** True when an idle active goal is due a heartbeat advancement. */
export function heartbeatDue(
  goal: { status: string; lastActivityAt?: number; updatedAt: number; heartbeatLastAt?: number },
  settings: GoalJudgeSettings,
  now: number,
): boolean {
  if (!settings.heartbeatEnabled || goal.status !== "active") return false;
  const intervalMs = settings.heartbeatIntervalHours * 3_600_000;
  const lastActivity = Math.max(goal.lastActivityAt ?? 0, goal.updatedAt);
  if (now - lastActivity < intervalMs) return false;
  if (goal.heartbeatLastAt !== undefined && now - goal.heartbeatLastAt < intervalMs) return false;
  return true;
}

export type GoalFileContents = {
  objective: string;
  criteria: string;
};

/**
 * Renders the persistent goal file. The file is re-read every round, so
 * editing Objective or Completion criteria in the file changes what the
 * worker and the judge aim at on the next round.
 */
export function renderGoalFile(
  goal: { objective: string; criteria: string; status: string },
  usage: GoalUsage,
  lastVerdict: GoalJudgeVerdict | null,
): string {
  const lines = [
    "# Task goal",
    "",
    "## Objective",
    goal.objective,
    "",
    "## Completion criteria",
    goal.criteria.trim() === "" ? "(none stated)" : goal.criteria.trim(),
    "",
    "## Status",
    `State: ${goal.status}`,
    `Judged rounds: ${usage.rounds}`,
    `Tokens: ${usage.inputTokens} input, ${usage.outputTokens} output`,
  ];
  if (lastVerdict) {
    lines.push(
      `Last judge verdict: ${lastVerdict.decision} (round ${lastVerdict.round})`,
      `Judge reason: ${lastVerdict.reason}`,
    );
    if (lastVerdict.missing) lines.push(`Still missing: ${lastVerdict.missing}`);
  }
  lines.push(
    "",
    "Edit Objective or Completion criteria above and the next round re-reads this file.",
    "Completion requires evidence from tool results or files, not a model assertion.",
    "",
  );
  return lines.join("\n");
}

/** Parses Objective and Completion criteria back out of a goal file. */
export function parseGoalFile(text: string): GoalFileContents | null {
  const objective = sectionText(text, "Objective");
  if (objective === null || objective.trim() === "") return null;
  const criteria = sectionText(text, "Completion criteria") ?? "";
  return {
    objective: objective.trim(),
    criteria: criteria.trim() === "(none stated)" ? "" : criteria.trim(),
  };
}

function sectionText(text: string, heading: string): string | null {
  const pattern = new RegExp(`^##\\s+${heading}\\s*$`, "m");
  const match = pattern.exec(text);
  if (!match) return null;
  const rest = text.slice(match.index + match[0].length);
  const next = rest.search(/^##\s+/m);
  return (next < 0 ? rest : rest.slice(0, next)).trim();
}

/** Builds the strict JSON judge request with criteria and evidence. */
export function buildJudgePrompt(
  objective: string,
  criteria: string[],
  workerAssertion: string,
  evidence: GoalEvidenceItem[],
  settings: GoalJudgeSettings,
): string {
  let evidenceText = evidence
    .map((item, index) => `[Evidence ${index + 1} from ${item.source}]\n${item.text}`)
    .join("\n\n");
  if (settings.evidenceCharLimit > 0 && evidenceText.length > settings.evidenceCharLimit) {
    evidenceText = evidenceText.slice(0, settings.evidenceCharLimit)
      + `\n[Evidence truncated at ${settings.evidenceCharLimit} characters by Goal Mode settings]`;
  }
  return [
    "You are the judge for a task goal. A separate worker model did the work.",
    "Return only one JSON object, with exactly these fields:",
    '{"decision":"completed|incomplete|insufficient","reason":"...","missing":"...","evidence":["exact quote from tool results"],"criteria":[{"criterion":"...","met":true,"evidence":"exact quote from tool results"}]}',
    "Use completed only when the goal is actually fulfilled.",
    settings.requireEvidence
      ? "Evidence rule: the worker response is an assertion, not evidence. Completed requires evidence quotes copied exactly from the tool results below. If there are no tool results, or they do not prove completion, use insufficient."
      : "Evidence quotes from tool results are preferred for completed, but not required by the current settings.",
    criteria.length > 0
      ? "Judge every completion criterion separately in the criteria array, copying each criterion text exactly. Completed requires every criterion met."
      : "No completion criteria were stated. Judge the objective itself and return an empty criteria array.",
    "Use incomplete when work is understandable but still misses required parts; explain the gap in reason and missing.",
    "Use insufficient when completion cannot be determined from the evidence.",
    `Goal: ${objective}`,
    ...(criteria.length > 0 ? [`Completion criteria:\n${criteria.map((item) => `- ${item}`).join("\n")}`] : []),
    `Worker response (assertion only): ${workerAssertion}`,
    `Tool results (evidence): ${evidenceText === "" ? "(none)" : evidenceText}`,
  ].join("\n");
}
