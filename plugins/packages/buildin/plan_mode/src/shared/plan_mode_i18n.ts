export type PlanModeI18n = {
  menuTitle: string;
  menuDescriptionEnabled: string;
  menuDescriptionDisabled: string;
  toastChatViewMissing: string;
  toastPlanEmpty: string;
  toastPlanStarted: string;
  toastPlanAlreadyStarted: string;
  toastPlanWriteFailedPrefix: string;
  toastPlanSendFailedPrefix: string;
  toastPlanAlreadyCompleted: string;
  commandChatViewMissing: string;
  commandStatusEnabled: string;
  commandStatusDisabled: string;
  commandEnabled: string;
  commandDisabled: string;
  implementationMessage: string;
  rendererTitle: string;
  rendererSubtitle: string;
  rendererStreamingHint: string;
  rendererReadyHint: string;
  rendererButtonIdle: string;
  rendererButtonBusy: string;
  rendererStarted: string;
  rendererEmpty: string;
  rendererExpand: string;
  rendererCollapse: string;
  askRendererTitle: string;
  askRendererStreamingHint: string;
  askRendererDescriptionFallback: string;
  askRendererSubmitIdle: string;
  askRendererSubmitBusy: string;
  askRendererSubmitted: string;
  askRendererSelectRequired: string;
  askRendererQuestionPrefix: string;
  askRendererCustomFieldLabel: string;
  askRendererCustomFieldPlaceholder: string;
  askRendererOptionSelected: string;
  askRendererOptionUnselected: string;
  askToastAnswerSent: string;
  askToastAnswerSendFailedPrefix: string;
  promptPlanningMode: string;
  promptExistingPlanPrefix: string;
};

const EN_US: PlanModeI18n = {
  menuTitle: "Plan Mode",
  menuDescriptionEnabled: "Enabled: read-only default-deny guard blocks side-effecting tools at execution; output the final plan in <plantodo>.",
  menuDescriptionDisabled: "Disabled: if the current chat has a stored plan, the AI must read it first and clear it when done.",
  toastChatViewMissing: "No active chat view is available, so implementation cannot start.",
  toastPlanEmpty: "The plan is empty, so implementation cannot start.",
  toastPlanStarted: "The plugin-owned chat plan has been written and \"Start implementation\" was sent.",
  toastPlanAlreadyStarted: "This plan is already being implemented, so it was not started again.",
  toastPlanWriteFailedPrefix: "Failed to write the plan: ",
  toastPlanSendFailedPrefix: "Failed to send the implementation kickoff: ",
  toastPlanAlreadyCompleted: "The current chat does not have a stored plan.",
  commandChatViewMissing: "No active chat view is available for the plan mode command.",
  commandStatusEnabled: "Plan mode: enabled",
  commandStatusDisabled: "Plan mode: disabled",
  commandEnabled: "Plan mode enabled.",
  commandDisabled: "Plan mode disabled.",
  implementationMessage: "Start implementation",
  rendererTitle: "Implementation Plan",
  rendererSubtitle: "The action button appears after the plan is fully closed and will write the plugin-owned chat plan.",
  rendererStreamingHint: "The plan is still streaming. Wait until <plantodo> is fully closed before starting implementation.",
  rendererReadyHint: "The plan is ready. This will write the plugin-owned chat plan, close plan mode, and send \"Start implementation\".",
  rendererButtonIdle: "Start Implementation",
  rendererButtonBusy: "Starting…",
  rendererStarted: "The implementation kickoff message has been sent.",
  rendererEmpty: "The plan is empty.",
  rendererExpand: "Expand Full Plan",
  rendererCollapse: "Collapse Plan",
  askRendererTitle: "Plan Questions",
  askRendererStreamingHint: "The questions are still streaming. Wait until <planask> is fully closed before submitting.",
  askRendererDescriptionFallback: "Please confirm the following choices so I can continue planning.",
  askRendererSubmitIdle: "Submit Answers",
  askRendererSubmitBusy: "Submitting…",
  askRendererSubmitted: "Answers sent.",
  askRendererSelectRequired: "Please answer every question first.",
  askRendererQuestionPrefix: "Question",
  askRendererCustomFieldLabel: "Custom Answer",
  askRendererCustomFieldPlaceholder: "If none of the options fit, type your own answer here",
  askRendererOptionSelected: "Selected",
  askRendererOptionUnselected: "Tap to choose",
  askToastAnswerSent: "Plan clarification answers were sent.",
  askToastAnswerSendFailedPrefix: "Failed to send plan clarification answers: ",
  promptPlanningMode: [
    "The conversation is currently in plan mode.",
    "- Your job right now is to produce a plan for confirmation first. Do not start implementing.",
    "- Before drafting the final plan, you may do reasonable reading, searching, inspection, and analysis to understand the situation and constraints.",
    "- If there are still uncertainties, branching choices, or key assumptions that would affect the plan, ask the user to confirm them first.",
    "- As long as such questions remain unresolved, do not output the final plan yet.",
    "- Only after the user has confirmed those open questions may you output the final plan.",
    "- If you need to ask the user 1 to 3 single-choice confirmation questions, prefer outputting one <planask>...</planask> block instead of plain-text questions.",
    "- The <planask> structure must be: <planask><title>Title</title><description>Description</description><question id=\"q1\"><title>Question 1</title><option id=\"a\">Option A</option><option id=\"b\">Option B</option></question>...</planask>.",
    "- A <planask> block may contain at most 3 <question> blocks. Every question must be single-choice and have at least 2 <option> entries.",
    "- On any turn where you output <planask>, do not restate the questions in plain text first. Output the complete <planask>...</planask> block directly.",
    "- After the user submits answers, you will receive a human-readable clarification message. Use those answers to continue exploring, confirming, or producing the final plan.",
    "- Do not call `plan_mode_tools:get_plan` or `plan_mode_tools:complete_plan`.",
    "- Do not create, write, modify, or delete any file yourself.",
    "- You must not call any tool that writes, edits, deletes, moves, renames, executes commands, sends messages, changes settings, or causes side effects.",
    "- This is enforced at execution time with a default-deny guard, not only by this prompt: unknown tools and tools that are not proven read-only will be blocked with a reason. Do not retry a blocked tool under another name or through another package.",
    "- You may only analyze, read, search, reason, and confirm. Do not implement anything yet.",
    "- Once you are completely certain, do not restate the plan in plain text first. Output the complete <plantodo>...</plantodo> block directly.",
    "- Inside <plantodo>, output only the Markdown plan body. Do not add extra XML child tags such as <title>, <description>, or <step>.",
    "- Do not output a second plain-text copy of the plan outside the <plantodo> block.",
  ].join("\n"),
  promptExistingPlanPrefix: "Read and follow the current plan first:",
};

// English-only build: the legacy zh table resolves to the English copy,
// so no Chinese planning prompt can surface through any locale flag.
const ZH_CN: PlanModeI18n = EN_US;

const RU_COPY = {
  menuTitle: "Режим планирования",
  menuDescriptionEnabled: "Включён: запись запрещена. После согласования план появится в <plantodo>.",
  menuDescriptionDisabled: "Сначала ассистент предложит план, не меняя файлы. Выполнение начнётся только после вашего одобрения.",
  toastChatViewMissing: "Нет активного чата для запуска плана.",
  toastPlanEmpty: "План пуст, запуск невозможен.",
  toastPlanStarted: "План сохранён; команда запуска отправлена.",
  toastPlanAlreadyStarted: "Этот план уже выполняется.",
  toastPlanWriteFailedPrefix: "Не удалось сохранить план: ",
  toastPlanSendFailedPrefix: "Не удалось отправить команду запуска: ",
  toastPlanAlreadyCompleted: "В этом чате нет сохранённого плана.",
  commandChatViewMissing: "Нет активного чата для этой команды.",
  commandStatusEnabled: "Режим планирования включён",
  commandStatusDisabled: "Режим планирования выключен",
  commandEnabled: "Режим планирования включён.",
  commandDisabled: "Режим планирования выключен.",
  rendererTitle: "План выполнения",
  rendererSubtitle: "Кнопка запуска появится после завершения плана. Нажатие сохранит план в чате.",
  rendererStreamingHint: "План ещё формируется. Дождитесь окончания блока <plantodo>.",
  rendererReadyHint: "План готов. При запуске он сохранится, режим планирования отключится, а в чат отправится команда запуска.",
  rendererButtonIdle: "Начать выполнение",
  rendererButtonBusy: "Запуск…",
  rendererStarted: "Команда запуска отправлена.",
  rendererEmpty: "План пуст.",
  rendererExpand: "Развернуть план",
  rendererCollapse: "Свернуть план",
  askRendererTitle: "Вопросы по плану",
  askRendererStreamingHint: "Вопросы ещё формируются. Дождитесь окончания блока <planask>.",
  askRendererDescriptionFallback: "Уточните следующие пункты, чтобы продолжить планирование.",
  askRendererSubmitIdle: "Отправить ответы",
  askRendererSubmitBusy: "Отправка…",
  askRendererSubmitted: "Ответы отправлены.",
  askRendererSelectRequired: "Ответьте на все вопросы.",
  askRendererQuestionPrefix: "Вопрос",
  askRendererCustomFieldLabel: "Свой ответ",
  askRendererCustomFieldPlaceholder: "Если ни один вариант не подходит, введите свой.",
  askRendererOptionSelected: "Выбрано",
  askRendererOptionUnselected: "Нажмите, чтобы выбрать",
  askToastAnswerSent: "Уточнения по плану отправлены.",
  askToastAnswerSendFailedPrefix: "Не удалось отправить уточнения: ",
} as const;

/** Determines whether plan-mode strings should use English. */
function shouldUseEnglish(_useEnglish?: boolean | string): boolean {
  // English-only build: a false flag or a Chinese system locale must not
  // select non-English copy.
  return true;
}

/** Resolves the localized plan-mode copy for the current language choice. */
export function resolvePlanModeI18n(useEnglish?: boolean | string): PlanModeI18n {
  const base = shouldUseEnglish(useEnglish) ? EN_US : ZH_CN;
  const lang = typeof useEnglish === "string" ? useEnglish : (typeof getLang === "function" ? getLang() : "");
  // Keep the existing model instructions and the automatic kickoff message unchanged.
  return /^ru(?:[-_]|$)/i.test(lang) ? { ...base, ...RU_COPY } : base;
}

/** Reports whether plan-mode copy should use English for the given choice. */
export function isPlanModeEnglish(useEnglish?: boolean | string): boolean {
  return shouldUseEnglish(useEnglish);
}
