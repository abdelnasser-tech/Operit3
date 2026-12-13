import type { AvailableChat } from "./api.js";

/** Reads the host's real bindings; maintenance never creates its own workspace registry. */
export async function workspaceChats(): Promise<AvailableChat[]> {
  const rows: unknown = JSON.parse(await Tools.SoftwareSettings.exec(["--json", "chat", "list"]));
  if (!Array.isArray(rows)) throw Error("The app returned an invalid workspace chat list");
  return rows.map(row => {
    if (!row || typeof row.id !== "string" || typeof row.title !== "string") throw Error("Invalid chat information");
    return {id: row.id, title: row.title,
      workspaceId: typeof row.workspaceId === "string" ? row.workspaceId : null,
      workspacePath: typeof row.workspacePrimaryPath === "string" ? row.workspacePrimaryPath : null};
  });
}

/** Resolves through the host VFS on the executing device, never by stripping mount prefixes. */
export async function chatWorkspace(chatId: string): Promise<string> {
  const chat = (await workspaceChats()).find(chat => chat.id === chatId);
  if (!chat?.workspaceId || !chat.workspacePath) throw Error("This chat has no workspace bound yet; bind a workspace in the app first.");
  const result = JSON.parse(await Tools.SoftwareSettings.exec([
    "--json", "workspace", "exec", chat.workspacePath, "git", "rev-parse", "--show-toplevel", "--show-prefix",
  ]));
  if (result.exitCode !== 0 || typeof result.stdout !== "string") {
    const detail = typeof result.stderr === "string" ? result.stderr.trim() : "";
    if (/not a git repository/i.test(detail)) throw Error(`Workspace "${chat.workspacePath}" is not initialized as a Git repository yet. Initialize Git in that workspace and make the first commit before enabling maintenance, or bind an existing Git repository root in the app.`);
    throw Error(`Cannot read the Git repository of workspace "${chat.workspacePath}"; check directory access permissions and whether Git is available.${detail ? "\n" + detail.slice(0, 800) : ""}`);
  }
  const lines = result.stdout.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  if (lines.length !== 2 || lines[1] !== "" || !lines[0] || /[\0\r]/.test(lines[0])) throw Error("Bind the chat workspace to a Git repository root.");
  return lines[0];
}
