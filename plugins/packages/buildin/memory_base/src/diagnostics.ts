/** Compact diagnostics without message or storage payloads. */
export type DiagnosticFields = Record<string, string | number | boolean | null>;
const reportedErrors = new WeakSet<object>();
let loadSequence = 0;

/** Records an outstanding load boundary and preserves its exact value or original rejection. */
export async function traceMemoryLoad<T>(level: 1 | 3, operation: string, work: () => Promise<T>): Promise<T> {
  const startedAt = Date.now(), id = startedAt.toString(36) + ":" + (++loadSequence);
  const label = "load id=" + id + " operation=" + operation;
  console.verbose(level, "[memory_base] " + label + " phase=start");
  try {
    const result = await work();
    console.verbose(level, "[memory_base] " + label + " phase=complete elapsedMs=" + (Date.now() - startedAt));
    return result;
  } catch (error) {
    console.verbose(level, "[memory_base] " + label + " phase=error elapsedMs=" + (Date.now() - startedAt));
    logMemoryFailure(label + " failed", {}, error, Date.now() - startedAt);
    throw error;
  }
}

/** Keeps just enough identity to correlate a send without dumping its payload. */
export function logMemoryStatus(message: string, fields: DiagnosticFields, elapsedMs?: number): void {
  const chat = typeof fields.chatId === "string" ? " chat=" + fields.chatId.slice(0, 8) : "";
  const task = typeof fields.submissionId === "string" ? " task=" + fields.submissionId.slice(0, 8) : "";
  const elapsed = elapsedMs === undefined ? "" : " " + elapsedMs + "ms";
  console.log("[memory_base] " + message + chat + task + elapsed);
}

/** Emits one short failure per original error, even as it crosses multiple await boundaries. */
export function logMemoryFailure(message: string, fields: DiagnosticFields, error: unknown, elapsedMs?: number): void {
  if (typeof error === "object" && error !== null) {
    if (reportedErrors.has(error)) return;
    reportedErrors.add(error);
  }
  const reason = typeof error === "object" && error !== null && "message" in error ? String(error.message) : String(error);
  const chat = typeof fields.chatId === "string" ? " chat=" + fields.chatId.slice(0, 8) : "";
  const task = typeof fields.submissionId === "string" ? " task=" + fields.submissionId.slice(0, 8) : "";
  const elapsed = elapsedMs === undefined ? "" : " " + elapsedMs + "ms";
  console.error("[memory_base] " + message + chat + task + elapsed + ": " + reason.replace(/\s+/g, " ").slice(0, 240));
}
