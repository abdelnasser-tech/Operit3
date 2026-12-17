// Plan mode execution guard.
//
// Plan mode is default-deny at execution time, not only in the prompt and
// not only in the model-visible tool list. A tool call may run while a chat
// is planning only when its exact name is proven read-only below, or when
// the user explicitly allowed that exact name for that chat with the
// /plan allow command. Unknown tools, renamed tools, package tools, MCP
// tools, and plugin tools are blocked until proven read-only, because a
// package tool can reach file, terminal, network, and UI side effects
// through direct host calls that never re-enter the AI tool pipeline.
//
// Names are matched exactly. A bare name matches only the built-in tool of
// that name, and a qualified name matches only that package tool, so a
// plugin cannot borrow a trusted bare name such as read_file by shipping
// its own read_file tool.

/** Built-in tools proven read-only, planning-only, or pure waiting. */
const PLAN_MODE_ALLOWED_BUILTIN_TOOL_NAMES = new Set([
  // File and workspace inspection.
  "list_files",
  "list_mounts",
  "read_file",
  "read_file_part",
  "read_file_full",
  "read_file_binary",
  "file_exists",
  "find_files",
  "grep_code",
  "file_info",
  // Screen, window, and device inspection.
  "list_windows",
  "shower_status",
  "get_page_info",
  "capture_screenshot",
  "get_system_setting",
  "list_installed_apps",
  "device_info",
  "get_notifications",
  "get_app_usage_time",
  "get_device_location",
  "get_bluetooth_state",
  "list_bluetooth_bonded_devices",
  "read_environment_variable",
  // Catalog and configuration inspection.
  "models_list_summaries",
  "tts_list_configs",
  "tts_get_current_config_id",
  "theme_list_configs",
  "catalog_read_tool_sources",
  "list_core_nodes",
  // Terminal inspection only. Creating, typing into, executing in, and
  // closing sessions are side effects and stay blocked.
  "get_terminal_info",
  "terminal_observe",
  "get_terminal_session_screen",
  "music_status",
  // Chat inspection only. Creating, sending, scheduling, switching, and
  // deleting chats can start work outside this chat and stay blocked.
  "list_chats",
  "find_chat",
  "agent_status",
  "chat_observe",
  "chat_list_scheduled_messages",
  "chat_read_extension",
  "get_chat_messages",
  "get_chat_messages_range",
  // Browser inspection. Navigation, typing, clicking, evaluating script,
  // uploading, and tab or storage changes stay blocked. Scroll and hover
  // only move the view of the already open page.
  "browser_snapshot",
  "browser_status",
  "browser_console_messages",
  "browser_network_requests",
  "browser_downloads",
  "browser_extract",
  "browser_wait_for",
  "browser_scroll",
  "browser_hover",
  // Read-intent web fetch. Arbitrary HTTP, multipart, websocket, and
  // cookie tools can send state-changing requests and stay blocked.
  "visit_web",
  // Planning interaction and waiting cause no external side effect.
  "ask_user",
  "update_todo_list",
  "sleep",
  // Activation only loads a package tool list into the prompt. Every tool
  // it exposes still passes this guard at execution time. Waiting only
  // reads the result of work that was already admitted.
  "use_package",
  "package_wait",
]);

/** Package tools proven read-only, matched by exact qualified name. */
const PLAN_MODE_ALLOWED_PACKAGE_TOOL_NAMES = new Set([
  // The plan itself can be read while planning. Completing it deletes the
  // stored plan, so complete_plan stays blocked until implementation.
  "plan_mode_tools:get_plan",
  // Search and read-intent fetch. Deep search and deep research are not
  // listed because their write behavior is unproven.
  "web_search_tools:web_search",
  "web_search_tools:search",
  "web_search_tools:combined_search",
  "web_search_tools:search_duckduckgo",
  "web_search_tools:search_bing",
  "web_search_tools:search_baidu",
  "web_search_tools:search_sogou",
  "web_search_tools:search_quark",
  "web_search_tools:search_brave",
  "web_search_tools:search_google",
  "web_search_tools:search_scholar",
  "web_search_tools:search_images",
  "web_search_tools:web_fetch",
  "web_search_tools:web_search_status",
  "crossref:search_by_doi",
  "crossref:search_by_keyword",
  "crossref:search_by_author",
  "crossref:search_by_title",
  "crossref:search_by_issn",
  // Coding inspection. Rebuilding or clearing the repo map writes a cache,
  // delivery checks execute commands, and committing writes history.
  "coding_tools:search_symbol",
  "coding_tools:repo_map",
  "git_tools:git_status",
  "git_tools:required_checks_status",
  // GitHub reads. Creating, commenting, merging, dispatching, local file
  // writes, and terminal execution stay blocked.
  "github_tools:search_repositories",
  "github_tools:search_code",
  "github_tools:get_repository",
  "github_tools:get_authenticated_user",
  "github_tools:rate_limit",
  "github_tools:list_issues",
  "github_tools:list_issue_comments",
  "github_tools:list_pull_requests",
  "github_tools:get_pull_request",
  "github_tools:get_file_content",
  "github_tools:list_branches",
  "github_tools:list_commits",
  "github_tools:list_releases",
  "github_tools:list_workflow_runs",
  "github_tools:get_github_settings",
  // Memory reads. Creating, updating, deleting, moving, and linking
  // memories stay blocked, so planning cannot rewrite long-term memory.
  "memory:get_memory_owner_key",
  "memory:query_memory",
  "memory:get_memory_by_title",
  "memory:query_memory_links",
  // Super admin inspection. Its terminal, input, and close tools are the
  // terminal side effects under package names and stay blocked.
  "super_admin:usage_advice",
  "super_admin:list_terminals",
  "super_admin:android_host_diagnostics",
  "super_admin:get_screen",
  "extended_file_tools:file_exists",
  "extended_file_tools:file_info",
  // Browser package inspection, same rule as the built-in browser tools.
  // Storage export and import, act, tabs, evaluate, and run_code stay
  // blocked because they can change page, session, or account state.
  "browser:snapshot",
  "browser:status",
  "browser:console_messages",
  "browser:network_requests",
  "browser:downloads",
  "browser:read_page",
  "browser:find",
  "browser:wait_for",
  "browser:scroll",
  "browser:hover",
  "browser:take_screenshot",
  // Pure computation on caller-supplied text.
  "dev_toolkit_tools:json_format",
  "dev_toolkit_tools:json_validate",
  "dev_toolkit_tools:base64_encode",
  "dev_toolkit_tools:base64_decode",
  "dev_toolkit_tools:uuid_generate",
  "dev_toolkit_tools:url_encode",
  "dev_toolkit_tools:url_decode",
  "dev_toolkit_tools:hash_text",
  "dev_toolkit_tools:regex_test",
  "dev_toolkit_tools:cron_explain",
  "dev_toolkit_tools:timestamp_convert",
  "dev_toolkit_tools:jwt_decode",
  "dev_toolkit_tools:color_convert",
  "dev_toolkit_tools:get_dev_toolkit_settings",
  "toolbox_tools:calculator",
  "toolbox_tools:statistics",
  "toolbox_tools:unit_convert",
  "toolbox_tools:unit_list",
  "toolbox_tools:hex_dump",
  "toolbox_tools:hex_search",
  "toolbox_tools:toolbox_help",
  "toolbox_tools:get_toolbox_settings",
  // Listing workflows is inspection. Running, importing, saving, and
  // cancelling workflows can cause side effects outside this chat.
  "workflow:list",
  // System inspection under the package name.
  "system_tools:get_system_setting",
  "system_tools:list_installed_apps",
  "system_tools:get_notifications",
  "system_tools:get_app_usage_time",
  "system_tools:get_device_location",
  "system_tools:get_bluetooth_state",
  "system_tools:list_bluetooth_bonded_devices",
  "system_tools:get_device_info",
  // Harness inspection and pure text transforms.
  "agent_harness_tools:goal_list",
  "agent_harness_tools:stream_rule_list",
  "agent_harness_tools:check_stream_rules",
  "agent_harness_tools:usage_summary",
  "agent_harness_tools:compress_tool_output",
  "agent_harness_tools:hashline_anchors",
  "agent_harness_tools:hashline_verify",
  "agent_harness_tools:diff_review",
  "agent_harness_tools:diff_prompt",
  "agent_harness_tools:get_agent_harness_settings",
]);

/** Tests whether a name is a well-formed exact tool name. */
export function isPlanModeToolNameWellFormed(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_.\-]*(:[A-Za-z0-9][A-Za-z0-9_.\-]*)?$/.test(name);
}

/** Tests whether a tool is allowed in plan mode by proof or user exception. */
export function isPlanModeAllowedToolName(
  name: string,
  userAllowedToolNames: readonly string[] = []
): boolean {
  if (!isPlanModeToolNameWellFormed(name)) {
    return false;
  }
  if (name.includes(":")) {
    return (
      PLAN_MODE_ALLOWED_PACKAGE_TOOL_NAMES.has(name) ||
      userAllowedToolNames.includes(name)
    );
  }
  return (
    PLAN_MODE_ALLOWED_BUILTIN_TOOL_NAMES.has(name) ||
    userAllowedToolNames.includes(name)
  );
}

/** Tests whether a tool name is blocked in planning mode. */
export function isPlanModeBlockedToolName(
  name: string,
  userAllowedToolNames: readonly string[] = []
): boolean {
  return !isPlanModeAllowedToolName(name, userAllowedToolNames);
}

/** Builds the user-visible and model-visible reason for a blocked call. */
export function planModeBlockReason(name: string): string {
  return (
    "Plan mode blocked tool \"" + name + "\": plan mode is read-only and " +
    "default-deny, so only proven read-only tools may run before the plan " +
    "is approved. Continue planning with read, search, and inspection " +
    "tools, or ask the user to approve this exact tool with " +
    "/plan allow " + name + ", or to turn plan mode off."
  );
}

/** Keeps only tools allowed in plan mode in the model-visible tool list. */
export function filterPlanModeTools<T extends { name: string }>(
  availableTools: T[],
  userAllowedToolNames: readonly string[] = []
): T[] {
  return availableTools.filter((tool) =>
    isPlanModeAllowedToolName(tool.name, userAllowedToolNames)
  );
}

export type PlanModeToolDecision =
  | { action: "allow" }
  | { action: "block"; reason: string };

/**
 * Decides one execution-time tool call.
 *
 * A null or empty chat id means the call does not belong to a chat, so no
 * chat can be in plan mode for it and the guard does not apply. When the
 * plan flag or the user exceptions cannot be read, the call is blocked
 * instead of allowed: a guard that fails open on error is only a prompt.
 */
export async function decidePlanModeToolCall(input: {
  chatId: string | null | undefined;
  toolName: string;
  readPlanEnabled: (chatId: string) => Promise<boolean>;
  readUserAllowedToolNames: (chatId: string) => Promise<string[]>;
}): Promise<PlanModeToolDecision> {
  const chatId = input.chatId;
  if (chatId === null || chatId === undefined || chatId.trim() === "") {
    return { action: "allow" };
  }
  let enabled: boolean;
  let userAllowedToolNames: string[];
  try {
    enabled = await input.readPlanEnabled(chatId);
    if (!enabled) {
      return { action: "allow" };
    }
    userAllowedToolNames = await input.readUserAllowedToolNames(chatId);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown error";
    return {
      action: "block",
      reason:
        "Plan mode guard could not verify whether tool \"" +
        input.toolName +
        "\" may run (" + detail + "), so the call was blocked instead of " +
        "allowed. Retry, or turn plan mode off for this chat if planning " +
        "is finished.",
    };
  }
  if (isPlanModeAllowedToolName(input.toolName, userAllowedToolNames)) {
    return { action: "allow" };
  }
  return { action: "block", reason: planModeBlockReason(input.toolName) };
}
