import { config, join, normalizeSettings } from "./config";

/**
 * View and edit support for the workspace project instructions file
 * (AGENTS.md by default). Loading for the prompt lives in prompt.ts:
 * one configured relative path inside the bound workspace, no fallback
 * file names and no search order, injected after the coding prompt and
 * verification sections. This module is the settings-side counterpart:
 * it reads and writes that same file so what the user edits here is
 * exactly what the next request injects.
 */

export interface ProjectInstructionsSnapshot {
    /** Workspace the snapshot belongs to, echoed for the picker. */
    workspace: string;
    /** Full VFS path of the instructions file inside the workspace. */
    path: string;
    /** Configured relative path, for example AGENTS.md. */
    relativePath: string;
    /** Whether loading project instructions is enabled in settings. */
    enabled: boolean;
    /** Whether the file exists on disk right now. */
    exists: boolean;
    /** Full file content, empty when the file is missing. */
    content: string;
    /** Character count of the full file. */
    charCount: number;
    /** Configured injection limit. 0 means unlimited. */
    maxChars: number;
    /** True when the file is longer than maxChars and injection truncates. */
    truncated: boolean;
    /** Characters actually injected into the prompt. */
    injectedCharCount: number;
    /**
     * Opaque revision of the content as loaded, null when missing.
     * Save must present it back so an edit made on disk since load is
     * reported as a conflict instead of being silently overwritten.
     */
    revision: string | null;
    /** Workspaces known from chat bindings and prompt overrides. */
    workspaces: string[];
}

export interface ProjectInstructionsRequest {
    action: "list" | "read" | "save";
    workspace?: string;
    content?: string;
    expectedRevision?: string | null;
    force?: boolean;
}

/** Template offered when creating a missing instructions file. */
export const PROJECT_INSTRUCTIONS_TEMPLATE = [
    "# Project instructions",
    "",
    "Rules for the coding agent in this workspace. Edit freely; the whole",
    "file is added to the system prompt for chats bound to this workspace.",
    "",
    "- Describe the project, its stack, and how to build and test it.",
    "- List conventions the agent must follow and files it must not touch.",
    "- Name the check command that proves a change works.",
    "",
].join("\n");

/**
 * Stable content revision for conflict detection. FNV-1a over UTF-16
 * code units plus length; collision risk is acceptable here because a
 * collision only skips a conflict warning, it never corrupts content.
 */
export function contentRevision(content: string): string {
    let hash = 0x811c9dc5;
    for (let index = 0; index < content.length; index += 1) {
        hash ^= content.charCodeAt(index);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return content.length + ":" + hash.toString(16);
}

/** Workspaces the picker can offer without a host directory browser. */
export function knownWorkspaces(
    bindings: Record<string, { workspace: string | null }>,
    overrides: Record<string, string>,
): string[] {
    const seen = new Set<string>();
    for (const binding of Object.values(bindings)) {
        if (binding.workspace !== null && binding.workspace.trim() !== "") {
            seen.add(binding.workspace);
        }
    }
    for (const workspace of Object.keys(overrides)) {
        if (workspace.trim() !== "") seen.add(workspace);
    }
    return [...seen].sort();
}

function requireWorkspace(value: unknown): string {
    if (typeof value !== "string" || value.trim() === "") {
        throw new Error("Project instructions need a workspace path. Pick a known workspace or enter one.");
    }
    return value.trim();
}

async function snapshot(workspace: string): Promise<ProjectInstructionsSnapshot> {
    const settings = await config();
    const normalized = normalizeSettings(settings);
    const path = join(workspace, normalized.agentsMdPath);
    const file = await Tools.Files.exists(path);
    let content = "";
    if (file.exists) {
        if (file.isDirectory) {
            throw new Error(`Workspace ${normalized.agentsMdPath} is a directory, not a file. Change the instructions file path in Coding Suite settings.`);
        }
        content = (await Tools.Files.read(path)).content;
    }
    const maxChars = normalized.agentsMdMaxChars;
    const truncated = file.exists && maxChars > 0 && content.length > maxChars;
    return {
        workspace,
        path,
        relativePath: normalized.agentsMdPath,
        enabled: normalized.agentsMdEnabled,
        exists: file.exists,
        content,
        charCount: content.length,
        maxChars,
        truncated,
        injectedCharCount: truncated ? maxChars : content.length,
        revision: file.exists ? contentRevision(content) : null,
        workspaces: knownWorkspaces(settings.bindings, normalized.projectPromptOverrides),
    };
}

/**
 * Reads, lists, and saves project instructions for one workspace.
 * Save is conflict-checked: the caller presents the revision it loaded
 * and a mismatch means the file changed on disk in between, so the
 * save is refused with both revisions named unless force is set.
 * A missing file is created, including parent directories for nested
 * configured paths.
 */
export async function projectInstructionsRequest(
    request: ProjectInstructionsRequest,
): Promise<ProjectInstructionsSnapshot> {
    if (request.action === "list") {
        const settings = await config();
        const normalized = normalizeSettings(settings);
        const workspaces = knownWorkspaces(settings.bindings, normalized.projectPromptOverrides);
        const workspace = typeof request.workspace === "string" && request.workspace.trim() !== ""
            ? request.workspace.trim()
            : workspaces[0];
        if (workspace === undefined) {
            return {
                workspace: "",
                path: normalized.agentsMdPath,
                relativePath: normalized.agentsMdPath,
                enabled: normalized.agentsMdEnabled,
                exists: false,
                content: "",
                charCount: 0,
                maxChars: normalized.agentsMdMaxChars,
                truncated: false,
                injectedCharCount: 0,
                revision: null,
                workspaces,
            };
        }
        return snapshot(workspace);
    }
    const workspace = requireWorkspace(request.workspace);
    if (request.action === "read") return snapshot(workspace);
    if (request.action !== "save") throw new Error("Unknown project instructions action");
    if (typeof request.content !== "string") {
        throw new Error("Project instructions save needs the full file content as text");
    }
    const current = await snapshot(workspace);
    const expected = request.expectedRevision ?? null;
    if (request.force !== true && current.revision !== expected) {
        throw new Error(
            "Project instructions changed on disk since they were loaded "
            + `(loaded revision ${expected ?? "missing file"}, current revision ${current.revision ?? "missing file"}). `
            + "Reload to see the current file, or force overwrite to replace it with your edit.",
        );
    }
    const directory = current.path.slice(0, current.path.lastIndexOf("/"));
    if (directory !== "" && directory !== workspace.replace(/\/$/, "")) {
        const mkdir = await Tools.Files.mkdir(directory, true);
        if (!mkdir.successful) throw new Error(mkdir.details);
    }
    const written = await Tools.Files.write(current.path, request.content, false);
    if (!written.operation.successful) throw new Error(written.operation.details);
    return snapshot(workspace);
}

/**
 * Dependency action published for other packages: the same list, read,
 * and conflict-checked save the settings screen uses, so a dependent
 * package never needs its own copy of the path or truncation rules.
 */
export async function projectInstructionsApi(
    event: ToolPkg.PublicApiEvent<ProjectInstructionsRequest>,
): Promise<ProjectInstructionsSnapshot> {
    const payload = event.payload;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new Error("project.instructions expects an object with an action of list, read, or save");
    }
    return projectInstructionsRequest(payload);
}
