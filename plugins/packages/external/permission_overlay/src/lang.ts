/** User-facing strings per locale. Chinese is authoritative; unknown locales fall back to English. */
const zh = {
  title: "Permission request",
  subtitle: "The assistant is requesting to run the following action",
  pending: "{n} more awaiting approval, shown one by one",
  action: "Requested action",
  tool: "Tool used",
  parameters: "Parameter details",
  deny: "Deny",
  allow: "Allow",
  allowing: "Processing…",
  allowSession: "Always allow this run",
  sessionHint: "Persistent grants apply only to this run and are cleared after a restart.",
  settingsTitle: "Permission Overlay",
  settingsDescription: "Shows a classic permission dialog when a tool needs approval. The permission cards in chat stay in sync, and responding in either place updates both.",
  statusChecking: "Checking overlay status…",
  unsupported: "Floating windows are not supported on this host.",
  permissionMissing: "System overlay permission has not been granted. After granting it and returning to the app, pending requests appear automatically.",
  readySystem: "Ready: when approval is needed, the permission dialog appears above other apps.",
  readyApplication: "Ready: when approval is needed, the permission dialog appears inside the Operit app.",
  grant: "Grant system overlay permission",
  refresh: "Refresh status",
  onceHint: "Allowing once clears only the current call; a persistent grant remembers this tool for every chat in this run and is cleared after a restart.",
};

type Messages = { [K in keyof typeof zh]: string };

const en: Messages = {
  title: "Permission request",
  subtitle: "The assistant is requesting to run the following action",
  pending: "{n} more awaiting approval, shown one by one",
  action: "Requested action",
  tool: "Tool used",
  parameters: "Parameter details",
  deny: "Deny",
  allow: "Allow",
  allowing: "Processing…",
  allowSession: "Always allow this run",
  sessionHint: "Persistent grants apply only to this run and are cleared after a restart.",
  settingsTitle: "Permission Overlay",
  settingsDescription: "Shows a classic permission dialog when a tool needs approval. The permission cards in chat stay in sync, and responding in either place updates both.",
  statusChecking: "Checking overlay status…",
  unsupported: "Floating windows are not supported on this host.",
  permissionMissing: "System overlay permission has not been granted. After granting it and returning to the app, pending requests appear automatically.",
  readySystem: "Ready: when approval is needed, the permission dialog appears above other apps.",
  readyApplication: "Ready: when approval is needed, the permission dialog appears inside the Operit app.",
  grant: "Grant system overlay permission",
  refresh: "Refresh status",
  onceHint: "Allowing once clears only the current call; a persistent grant remembers this tool for every chat in this run and is cleared after a restart.",
};

const ru: Messages = {
  title: "Запрос разрешения",
  subtitle: "ИИ запрашивает разрешение на действие",
  pending: "В очереди на подтверждение: {n}. Запросы показываются по одному.",
  action: "Запрошенное действие",
  tool: "Инструмент",
  parameters: "Параметры",
  deny: "Отклонить",
  allow: "Разрешить",
  allowing: "Обработка…",
  allowSession: "Разрешать до конца запуска",
  sessionHint: "Разрешение действует только до перезапуска приложения.",
  settingsTitle: "Окно разрешений",
  settingsDescription: "Показывать запросы инструментов во всплывающем окне. Карточка в чате остаётся доступной; ответ в одном месте сразу обновит другое.",
  statusChecking: "Проверка состояния всплывающего окна…",
  unsupported: "Эта платформа не поддерживает плавающие окна.",
  permissionMissing: "Разрешение на показ поверх окон не выдано. После выдачи вернитесь в приложение: ожидающие запросы появятся автоматически.",
  readySystem: "Готово: запросы разрешения будут показаны поверх других приложений.",
  readyApplication: "Готово: запросы разрешения будут показаны в Operit.",
  grant: "Разрешить показ поверх других приложений",
  refresh: "Обновить состояние",
  onceHint: "Однократное разрешение действует для одного вызова. Разрешение до конца запуска применяется к этому инструменту во всех чатах и сбрасывается при перезапуске.",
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
