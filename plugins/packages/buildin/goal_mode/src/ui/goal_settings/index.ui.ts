import type { ComposeDslContext, ComposeNode } from "../../../../../../types/v200/compose-dsl";
import { GoalService } from "../../shared/goal_mode_ipc.js";
import {
  GOAL_JUDGE_FUNCTION_TYPES,
  defaultGoalJudgeSettings,
  type GoalJudgeSettings,
} from "../../shared/goal_mode_judge.js";

type Form = Record<string, string | boolean>;

function settingsToForm(settings: GoalJudgeSettings): Form {
  const form: Form = {};
  for (const [key, value] of Object.entries(settings)) {
    form[key] = typeof value === "boolean" ? value : String(value);
  }
  return form;
}

function formToSettings(form: Form): GoalJudgeSettings {
  const num = (key: string): number => parseFloat(String(form[key] ?? ""));
  const bool = (key: string): boolean => form[key] === true;
  const str = (key: string): string => String(form[key] ?? "");
  return {
    judgeFunctionType: str("judgeFunctionType"),
    requireEvidence: bool("requireEvidence"),
    defaultCriteria: str("defaultCriteria"),
    maxRounds: num("maxRounds"),
    tokenBudget: num("tokenBudget"),
    costBudgetUsd: num("costBudgetUsd"),
    minuteBudget: num("minuteBudget"),
    inputPricePerMillionUsd: num("inputPricePerMillionUsd"),
    outputPricePerMillionUsd: num("outputPricePerMillionUsd"),
    verdictHistoryLimit: num("verdictHistoryLimit"),
    evidenceCharLimit: num("evidenceCharLimit"),
    goalFileEnabled: bool("goalFileEnabled"),
    goalFileDirectory: str("goalFileDirectory"),
    heartbeatEnabled: bool("heartbeatEnabled"),
    heartbeatIntervalHours: num("heartbeatIntervalHours"),
  };
}

/**
 * Goal Mode settings: judge model, evidence rule, completion criteria,
 * round and budget limits, persistent goal file, and heartbeat. Every
 * limit is exposed here, 0 means off or unlimited where stated, and the
 * evidence rule is stated plainly: a model assertion is not evidence.
 */
export default function Screen(ctx: ComposeDslContext): ComposeNode {
  const { UI, Modifier: M } = ctx;
  const colors = ctx.MaterialTheme.colorScheme;
  const [form, setForm] = ctx.useState<Form>("form", settingsToForm(defaultGoalJudgeSettings()));
  const [loaded, setLoaded] = ctx.useState("loaded", false);
  const [notice, setNotice] = ctx.useState("notice", "");
  const [error, setError] = ctx.useState("error", "");

  function set(key: string, value: string | boolean): void {
    setForm({ ...form, [key]: value });
  }

  ctx.useEffect("load", () => {
    let active = true;
    void GoalService.settings()
      .then((settings) => {
        if (!active) return;
        setForm(settingsToForm(settings));
        setLoaded(true);
      })
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : String(loadError));
      });
    return () => { active = false; };
  }, []);

  async function save(): Promise<void> {
    setNotice("");
    setError("");
    try {
      const saved = await GoalService.saveSettings(formToSettings(form));
      setForm(settingsToForm(saved));
      setNotice("Goal Mode settings saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    }
  }

  function section(title: string, children: ComposeNode[]): ComposeNode {
    return UI.Card(
      {
        fillMaxWidth: true,
        containerColor: colors.surfaceContainerLow,
        shape: { cornerRadius: 14 },
        border: { color: colors.outlineVariant, width: 1 },
        elevation: 0,
      },
      UI.Column({ fillMaxWidth: true, modifier: M.padding(16), spacing: 10 }, [
        UI.Text({ text: title, style: "titleLarge", color: colors.onSurface }),
        ...children,
      ]),
    );
  }

  function toggleRow(key: string, title: string, help: string): ComposeNode {
    return UI.Row({ fillMaxWidth: true, spacing: 12, verticalAlignment: "center" }, [
      UI.Column({ weight: 1, spacing: 4 }, [
        UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
        UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      ]),
      UI.Switch({ checked: form[key] === true, onCheckedChange: (value: boolean) => set(key, value) }),
    ]);
  }

  function textRow(key: string, title: string, help: string): ComposeNode {
    return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
      UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
      UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      UI.TextField({
        key: "goal-mode-" + key,
        fillMaxWidth: true,
        value: String(form[key] ?? ""),
        onValueChange: (value: string) => set(key, value),
        decoration: {
          filled: true,
          fillColor: colors.surfaceContainerLowest,
          cornerRadius: 10,
          borderColor: colors.outlineVariant,
          focusedBorderColor: colors.primary,
          contentPadding: { horizontal: 14, vertical: 12 },
        },
      }),
    ]);
  }

  function choiceRow(key: string, title: string, help: string, options: readonly string[]): ComposeNode {
    const value = String(form[key] ?? "");
    return UI.Column({ fillMaxWidth: true, spacing: 6 }, [
      UI.Text({ text: title, style: "titleMedium", color: colors.onSurface }),
      UI.Text({ text: help, style: "bodySmall", color: colors.onSurfaceVariant }),
      UI.Column({ fillMaxWidth: true, spacing: 6 }, options.map((option) =>
        option === value
          ? UI.Button({ onClick: () => set(key, option) }, UI.Text({ text: option, color: colors.onPrimary }))
          : UI.OutlinedButton({ onClick: () => set(key, option) }, UI.Text({ text: option, inheritStyle: true })),
      )),
    ]);
  }

  const content: ComposeNode[] = [
    UI.Text({
      text: "A separate judge model checks goal completion after each response. The judge cannot complete a goal on the worker model's assertion alone: with the evidence rule on, a completed verdict must cite quotes that actually appear in tool results, and every completion criterion must be marked met with evidence.",
      style: "bodyMedium",
      color: colors.onSurfaceVariant,
    }),
  ];
  if (error !== "") {
    content.push(UI.Text({ text: error, style: "bodyMedium", color: colors.error }));
  }
  if (notice !== "") {
    content.push(UI.Text({ text: notice, style: "bodyMedium", color: colors.onSurface }));
  }
  if (loaded) {
    content.push(
      section("Judge", [
        choiceRow(
          "judgeFunctionType",
          "Judge model (Functional Config)",
          "CHAT inherits the chat model. Pick another Functional Config type to judge with a separate model, for example SUMMARY or MEMORY.",
          GOAL_JUDGE_FUNCTION_TYPES,
        ),
        toggleRow(
          "requireEvidence",
          "Require tool-result evidence",
          "Default on. A completed verdict without cited evidence found in tool results is downgraded and the goal continues. Turning this off lets the judge complete a goal on the worker model's assertion.",
        ),
        textRow(
          "evidenceCharLimit",
          "Evidence character limit",
          "Characters of tool-result evidence sent to the judge. Default 20000. 0 sends all evidence.",
        ),
        textRow(
          "verdictHistoryLimit",
          "Verdict history limit",
          "Judge verdicts kept on the goal and shown in the status card. Default 50. 0 keeps all.",
        ),
      ]),
      section("Completion criteria", [
        textRow(
          "defaultCriteria",
          "Default completion criteria",
          "One criterion per line, applied to a new goal when the goal itself has none. Set criteria on one goal with /goal criteria first; second, or in the goal file.",
        ),
      ]),
      section("Rounds and budgets", [
        textRow("maxRounds", "Max judged rounds", "The goal pauses after this many judged rounds. Default 0, unlimited."),
        textRow("tokenBudget", "Goal token budget", "Input plus output tokens across rounds. Default 0, off. Pauses at the round boundary with exact numbers."),
        textRow("costBudgetUsd", "Goal cost budget (USD)", "Default 0, off. Cost never pauses the goal while prices below are unknown."),
        textRow("minuteBudget", "Goal time budget (minutes)", "Active goal minutes, paused time excluded. Default 0, off."),
        textRow("inputPricePerMillionUsd", "Input price per 1M tokens (USD)", "For cost estimates in the status card. Default 0, unknown, cost shows as unknown."),
        textRow("outputPricePerMillionUsd", "Output price per 1M tokens (USD)", "For cost estimates in the status card. Default 0, unknown."),
      ]),
      section("Persistent goal file", [
        toggleRow(
          "goalFileEnabled",
          "Goal file",
          "Default on. Each goal is written to a Markdown file and re-read every round, so editing Objective or Completion criteria in the file steers the next round. Status and the last verdict are written back.",
        ),
        textRow(
          "goalFileDirectory",
          "Goal file directory",
          "Empty uses the Goal Mode package space directory. Set a folder you can edit to steer goals from files.",
        ),
      ]),
      section("Heartbeat", [
        toggleRow(
          "heartbeatEnabled",
          "Heartbeat advancement",
          "Default off. When on, an idle active goal advances one round per heartbeat interval on the background schedule. Paused, completed, budget-paused, and manually turned-off goals never advance.",
        ),
        textRow(
          "heartbeatIntervalHours",
          "Heartbeat interval (hours)",
          "Hours of inactivity before advancement. Default 1. Minimum 0.05.",
        ),
      ]),
      UI.Button({ onClick: save }, UI.Text({ text: "Save Goal Mode settings", color: colors.onPrimary })),
    );
  }

  return UI.Column(
    { fillMaxWidth: true, modifier: M.padding(16), spacing: 16 },
    content,
  );
}
