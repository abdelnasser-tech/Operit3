/** User-facing strings per locale. Chinese is authoritative; unknown locales fall back to English. */
const zh = {
  goalInProgress: "Goal in progress",
  goalPaused: "Goal paused",
  goalCompleted: "Goal completed",
  pauseGoal: "Pause goal",
  resumeGoal: "Resume goal",
  clearGoal: "Clear goal",
  collapseGoal: "Collapse goal",
  expandGoal: "Expand goal",
};

type Messages = { [K in keyof typeof zh]: string };

const en: Messages = {
  goalInProgress: "Goal in progress",
  goalPaused: "Goal paused",
  goalCompleted: "Goal completed",
  pauseGoal: "Pause goal",
  resumeGoal: "Resume goal",
  clearGoal: "Clear goal",
  collapseGoal: "Collapse goal",
  expandGoal: "Expand goal",
};

const ru: Messages = {
  goalInProgress: "Цель выполняется",
  goalPaused: "Цель приостановлена",
  goalCompleted: "Цель достигнута",
  pauseGoal: "Приостановить",
  resumeGoal: "Продолжить",
  clearGoal: "Убрать цель",
  collapseGoal: "Свернуть цель",
  expandGoal: "Развернуть цель",
};

const messages: Record<string, Messages> = { zh, en, ru };

/** Resolves a host locale tag to its dictionary, falling back to English. */
export function lang(locale: string): Messages {
  const code = (locale || "").trim().toLowerCase().replace(/_/g, "-");
  return messages[code] ?? messages[code.split("-")[0]] ?? en;
}

/** All message keys; adding a key here forces every locale above to provide it. */
export type Label = keyof Messages;

/** Selects user-facing text for the current host locale. */
export function text(label: Label): string {
  return lang(getLang())[label];
}