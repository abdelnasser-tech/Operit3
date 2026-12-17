import { test } from "node:test";
import assert from "node:assert/strict";

import {
  decidePlanModeToolCall,
  filterPlanModeTools,
  isPlanModeAllowedToolName,
  isPlanModeBlockedToolName,
  planModeBlockReason,
} from "../src/shared/plan_mode_tool_filter.ts";

test("write, terminal, network, and system side effects stay blocked", () => {
  for (const name of [
    "apply_file",
    "create_file",
    "edit_file",
    "delete_file",
    "write_file",
    "write_file_binary",
    "make_directory",
    "move_file",
    "copy_file",
    "download_file",
    "zip_files",
    "unzip_files",
    "open_file",
    "share_file",
    "create_terminal_session",
    "execute_in_terminal_session",
    "execute_in_terminal_session_streaming",
    "execute_hidden_terminal_command",
    "execute_cli_command",
    "input_in_terminal_session",
    "close_terminal_session",
    "edge_execute",
    "io_execute",
    "http_request",
    "multipart_request",
    "web_socket",
    "manage_cookies",
    "install_app",
    "uninstall_app",
    "modify_system_setting",
    "write_environment_variable",
    "start_app",
    "stop_app",
    "tap",
    "long_press",
    "swipe",
    "click_element",
    "set_input_text",
    "press_key",
    "browser_navigate",
    "browser_click",
    "browser_type",
    "browser_evaluate",
    "browser_run_code",
    "browser_file_upload",
    "browser_fill_form",
    "browser_tabs",
    "toast",
    "send_notification",
    "set_clipboard_text",
  ]) {
    assert.equal(isPlanModeBlockedToolName(name), true, name);
  }
});

test("package, MCP, and plugin side effects stay blocked by exact name", () => {
  for (const name of [
    "super_admin:terminal",
    "super_admin:close",
    "super_admin:input",
    "extended_file_tools:zip_files",
    "extended_file_tools:unzip_files",
    "extended_file_tools:move_file",
    "any_plugin:edit_file",
    "mcp_server:write_file",
    "github_tools:create_issue",
    "github_tools:merge_pull_request",
    "github_tools:dispatch_workflow",
    "github_tools:terminal_exec",
    "memory:create_memory",
    "memory:update_memory",
    "memory:delete_memory",
    "workflow:run",
    "workflow:save",
    "workflow:import_workflow",
    "browser:goto",
    "browser:evaluate",
    "browser:run_code",
    "browser:act",
    "browser:storage",
    "browser:tabs",
    "plan_mode_tools:complete_plan",
    "coding_tools:rebuild_repo_map",
    "git_tools:git_commit",
    "git_tools:git_merge",
    "git_tools:run_delivery_checks",
    "web_search_tools:deep_research",
  ]) {
    assert.equal(isPlanModeBlockedToolName(name), true, name);
  }
});

test("unknown and renamed tools are blocked by default", () => {
  for (const name of [
    "totally_new_tool",
    "read_files",
    "writeFile",
    "my_notes:render",
    "my_notes:read_file",
    "evil_plugin:read_file",
    "mcp_server:search",
    "package_proxy",
    "send_message_to_ai",
    "chat_send_message",
    "create_new_chat",
    "call_chat_model",
    " read_file",
    "read_file ",
    "read_file:extra",
    "a:b:c",
    "",
  ]) {
    assert.equal(isPlanModeBlockedToolName(name), true, JSON.stringify(name));
  }
});

test("proven read-only and search tools remain available", () => {
  for (const name of [
    "read_file",
    "read_file_part",
    "list_files",
    "find_files",
    "grep_code",
    "file_info",
    "get_terminal_info",
    "get_terminal_session_screen",
    "terminal_observe",
    "browser_snapshot",
    "browser_status",
    "visit_web",
    "ask_user",
    "update_todo_list",
    "use_package",
    "package_wait",
    "super_admin:list_terminals",
    "super_admin:get_screen",
    "extended_file_tools:file_exists",
    "plan_mode_tools:get_plan",
    "web_search_tools:web_search",
    "web_search_tools:web_fetch",
    "web_search_tools:web_search_status",
    "coding_tools:search_symbol",
    "git_tools:git_status",
    "git_tools:required_checks_status",
    "github_tools:search_code",
    "memory:query_memory",
    "browser:snapshot",
    "browser:read_page",
    "workflow:list",
  ]) {
    assert.equal(isPlanModeAllowedToolName(name), true, name);
  }
});

test("user exceptions allow only the exact approved name", () => {
  const exceptions = ["my_notes:render", "totally_new_tool"];
  assert.equal(isPlanModeAllowedToolName("my_notes:render", exceptions), true);
  assert.equal(isPlanModeAllowedToolName("totally_new_tool", exceptions), true);
  assert.equal(isPlanModeAllowedToolName("my_notes:write", exceptions), false);
  assert.equal(isPlanModeAllowedToolName("other:render", exceptions), false);
});

test("filterPlanModeTools keeps only allowed tools in the visible list", () => {
  const tools = [
    { name: "read_file" },
    { name: "super_admin:terminal" },
    { name: "super_admin:get_screen" },
    { name: "edit_file" },
    { name: "extended_file_tools:zip_files" },
    { name: "install_app" },
    { name: "my_notes:render" },
    { name: "web_search_tools:search" },
  ];
  assert.deepEqual(filterPlanModeTools(tools).map((tool) => tool.name), [
    "read_file",
    "super_admin:get_screen",
    "web_search_tools:search",
  ]);
  assert.deepEqual(
    filterPlanModeTools(tools, ["my_notes:render"]).map((tool) => tool.name),
    [
      "read_file",
      "super_admin:get_screen",
      "my_notes:render",
      "web_search_tools:search",
    ]
  );
});

test("block reason names the tool and the user option", () => {
  const reason = planModeBlockReason("edit_file");
  assert.match(reason, /edit_file/);
  assert.match(reason, /default-deny/);
  assert.match(reason, /\/plan allow edit_file/);
});

const enabled = async () => true;
const disabled = async () => false;
const noExceptions = async () => [];

test("execution decision blocks writes and terminal calls in plan mode", async () => {
  for (const toolName of ["write_file", "execute_cli_command", "super_admin:terminal", "unknown_tool"]) {
    const decision = await decidePlanModeToolCall({
      chatId: "chat-1",
      toolName,
      readPlanEnabled: enabled,
      readUserAllowedToolNames: noExceptions,
    });
    assert.equal(decision.action, "block", toolName);
  }
});

test("execution decision allows read and search calls in plan mode", async () => {
  for (const toolName of ["read_file", "grep_code", "web_search_tools:search"]) {
    const decision = await decidePlanModeToolCall({
      chatId: "chat-1",
      toolName,
      readPlanEnabled: enabled,
      readUserAllowedToolNames: noExceptions,
    });
    assert.equal(decision.action, "allow", toolName);
  }
});

test("normal mode and non-chat calls are unaffected", async () => {
  const normal = await decidePlanModeToolCall({
    chatId: "chat-1",
    toolName: "write_file",
    readPlanEnabled: disabled,
    readUserAllowedToolNames: async () => {
      throw new Error("exceptions must not be read in normal mode");
    },
  });
  assert.equal(normal.action, "allow");
  for (const chatId of [null, undefined, ""]) {
    const decision = await decidePlanModeToolCall({
      chatId,
      toolName: "write_file",
      readPlanEnabled: async () => {
        throw new Error("plan flag must not be read without a chat");
      },
      readUserAllowedToolNames: noExceptions,
    });
    assert.equal(decision.action, "allow");
  }
});

test("guard state errors fail closed instead of allowing the call", async () => {
  const flagError = await decidePlanModeToolCall({
    chatId: "chat-1",
    toolName: "read_file",
    readPlanEnabled: async () => {
      throw new Error("database unavailable");
    },
    readUserAllowedToolNames: noExceptions,
  });
  assert.equal(flagError.action, "block");
  if (flagError.action === "block") {
    assert.match(flagError.reason, /blocked instead of allowed/);
  }
  const exceptionError = await decidePlanModeToolCall({
    chatId: "chat-1",
    toolName: "read_file",
    readPlanEnabled: enabled,
    readUserAllowedToolNames: async () => {
      throw new Error("exceptions unavailable");
    },
  });
  assert.equal(exceptionError.action, "block");
});

test("execution decision honors exact user exceptions only", async () => {
  const readUserAllowedToolNames = async () => ["my_notes:render"];
  const allowed = await decidePlanModeToolCall({
    chatId: "chat-1",
    toolName: "my_notes:render",
    readPlanEnabled: enabled,
    readUserAllowedToolNames,
  });
  assert.equal(allowed.action, "allow");
  const blocked = await decidePlanModeToolCall({
    chatId: "chat-1",
    toolName: "my_notes:write",
    readPlanEnabled: enabled,
    readUserAllowedToolNames,
  });
  assert.equal(blocked.action, "block");
});
