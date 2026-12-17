# Subagents Plugin

Plugin ID: `com.operit.subagents`, ToolPkg API: `2.0.0`.

After installing and enabling `dist/subagents.toolpkg`, Classic and Agent chat show a panel above the input box while subagents are running. In Classic mode the panel sits above the input bubble, outside it. When no task is running, the whole area collapses and takes no input-area height. By default the panel shows only a status bar. Click the title or arrow to expand or collapse the task list. It can still be collapsed while tasks execute or wait, and status updates do not expand it automatically. It can also be distributed through the project's existing external plugin packaging flow. This plugin is optional and is not enabled by default.

## Use

Subagents are created by the AI through the `spawn_agent` tool. The panel provides no "+" or manual user creation entry. A subagent writes the native `parentChatId` and is grouped under the parent conversation in the workspace, character, and group sidebars, collapsed by default. It also inherits the source conversation configuration through a separate `sourceChatId`, without copying message history. Tool creation carries the actual calling participant ID. A specific participant in a character group should be created through the main chat tool to preserve the real participant identity.

Click a task in the list to open a workspace conversation tab named after the subagent and view the sub-conversation through the host's unified `AiChat` control, including persistent messages from earlier rounds and live execution content. Body text, thinking content, and tool display all reuse the main chat rendering. The control binds an independent conversation slot by `chatId` and does not switch the main chat. `showInput: false` leaves sending, waiting, and interrupting to the subagent manager. Clicking the same subagent repeatedly focuses the existing tab, and reuses the original page in split screen too. Different subagents are independent. The page binds the parent conversation and agent ID from when it was opened, so switching the main chat does not change an already open sub-conversation.

"Wait 30 seconds" can be used repeatedly. A timeout ends only that wait; the agent keeps running. "Send" is for a finished round. "Interrupt and send" requests cancellation of the current round and, after receiving the real end receipt, sends the new instruction in the same sub-conversation. A native cancel request acknowledgement does not mean the round has ended.

"Close subagent" cancels and closes the task and its descendants while keeping the original conversation. The user can still open the kept chat, keep asking questions, and create new subagents in that chat. The old task's closed state is unaffected. Concurrent creation during closing is still rejected. A closed task cannot be sent to further. While other tasks are running, it can be viewed in the panel's "History". After the last task ends, the panel collapses, and already open workspace conversations can still be viewed for results.

After the main chat activates the `subagents` tool package, these tools are available:

| Tool | Parameters | Behavior |
| --- | --- | --- |
| `spawn_agent` | `name`, `task` | Creates and returns the agent ID immediately, runs in the background |
| `get_capacity` | none | Queries the space-wide shared concurrency limit, usage, and available slots |
| `wait_agent` | `agent_ids`, optional `timeout_ms` | Waits for any selected current round to end, allows 1..30000 milliseconds. When omitted, uses the settings page default. After a timeout you can wait again |
| `send_input` | `agent_id`, `message`, `interrupt=false` | Sends a new round. Interrupting while running must be explicit |
| `close_agent` | `agent_id` | Waits for actual stop, closes the task and descendants, keeps history |
| `list_agents` | none | Reads the current chat's subtasks and final results |

All model tools obtain the real chat ID from the host and do not accept a parameter specifying another parent conversation. The toolbox "Subagent settings" can set the whole space's concurrency limit to 1 to 8, default 8. New tasks, later rounds, and nested subagents share the limit. Lowering the limit does not cancel running tasks; a new round can start only after enough slots are freed. A concurrency query is a snapshot, and other chats may take slots at the same time. When the limit is reached, the call fails explicitly and can be retried after waiting for completion. Independent tasks can first be dispatched consecutively up to the available slots, then wait for any one to complete and keep dispatching.

The same settings page can also set the default wait time when the main agent does not specify a timeout, whether subagents may create next-level tasks, and whether the chat task panel is expanded by default. Settings are saved in the space. The expanded state of an existing panel is controlled by user action; a newly mounted panel uses the latest default. Turning off nested dispatch does not affect already created tasks.

`wait_agent` observes the round at call time. If another entry interrupts and starts the next round, the old wait returns the old round's cancellation receipt. Only the next wait observes the new round. Multi-select waiting uses any-finished semantics. To keep waiting for the remaining tasks, pass the IDs still running.

## Multi-node collaboration

The app includes the built-in `multi-node-collaboration` Skill, which introduces how the main Agent divides work by node within the same device space, has sub Agents switch execution nodes, and collects results. Turn on that Skill's AI visibility in plugin management, and install and enable this plugin before use.

The main Agent uses `list_core_nodes` to choose a reachable target with `canExecute=true`, and writes the full node ID and a self-contained task into `spawn_agent.task`. The sub Agent calls `switch_core` in its own conversation, verifies the target with `list_core_nodes.currentNodeId` after migration resume, and then starts work on the device. Each sub-conversation binds its execution node independently, and the parent-child relationship and agent ID are kept. The main Agent keeps managing tasks through `wait_agent`, `send_input`, and `close_agent`, and can dispatch other independent work at the same time. The Skill source file is at `plugins/skills/buildin/multi-node-collaboration/SKILL.md`.

## Architecture and lifecycle

- `src/manager.ts` manages creation, rounds, capacity, wait subscriptions, cancellation, and closing.
- `src/service.ts` holds the single manager in the package main runtime and receives tool and UI operations through `ToolPkg.ipc`.
- `src/storage.ts` uses host Storage to atomically commit detailed records and the parent conversation state list. The UI subscribes through exact-key watch.
- `src/ui/panel.ui.ts` holds only the status subscription, expanded state, and workspace navigation. It keeps zero height on first read and when no subagent is running.
- `src/ui/conversation.ui.ts` shows persistent messages and live content in the workspace with `AiChat({ chatId, showInput: false })` and provides send, wait, interrupt, and close controls. Closing the tab only releases the subscription; it does not cancel the task.
- The workspace reuses tabs by parent conversation and agent ID through the `workspaceTabId` parameter of `ctx.navigate`, and sets the tab name with `workspaceTabTitle`.
- Native `part` events are complete semantic snapshots. A new revision of the same message replaces the whole parts set, and deleted content disappears.

Restarting the plugin main runtime loses the observation handle for a round being executed. Such records are explicitly marked `interrupted`. No completion receipt is faked and nothing is resubmitted automatically. Before resending, it checks whether the native conversation is still executing. On close, it requests cancellation and waits for actual idle. The SDK currently has no interface to reattach to an existing execution stream or inject instructions directly into a generating model.

The plugin does not automatically resume main model generation after a result completes. The main chat obtains the result through the `wait_agent` tool and continues its own round.

## Check and package

Run from the repository root, using the workspace's existing TypeScript and fflate dev dependencies:

```powershell
node plugins/packages/external/subagents/scripts/check.mjs
node --test plugins/packages/external/subagents/tests/manager.test.mjs plugins/packages/external/subagents/tests/boundaries.test.mjs
node plugins/packages/external/subagents/scripts/pack.mjs
```

Packaging only emits the plugin JavaScript and creates `dist/subagents.toolpkg`. It does not build Rust or Flutter. The archive contains the manifest, README, and all runtime JS, with relative module paths unchanged.

The packaging check executes registration with the actual emitted modules inside the archive and requires runtime relative imports to explicitly carry the `.js` extension. The tool subpackage's default-enabled declaration is in the METADATA in `src/tools.ts`; the container itself is still off by default.

## CLI verification with Goal Mode

From the repository root, run with the existing CLI and project venv:

```powershell
.venv/Scripts/python.exe tools/tests/subagents_goal_cli_smoke.py --binary apps/cli/target/debug/operit2.exe --scenario wait
.venv/Scripts/python.exe tools/tests/subagents_goal_cli_smoke.py --binary apps/cli/target/debug/operit2.exe --scenario lifecycle
```

The script creates an independent identity, configuration, runtime directory, and workspace, starts a real CLI `link session`, and runs the test through actual plugin import and model tool calls. Model requests go only to the test process's loopback HTTP/SSE service. The plugin, tools, persistence, sub-chats, and native completion receipts are all executed by the real Core. The script does not invoke a Rust or Flutter build; update the CLI under test first when verifying host changes. The model uses a loopback protocol fixture and does not access a real external model service.

The `wait` scenario checks:

- After plugin import, `sourceType` is `EXTERNAL`, and all five tools are discovered.
- The Goal and Subagents `above_input` contributions exist at the same time, with Goal above the subtask panel.
- Goal setting, pause, resume, goal injection before the model request, and parent-child conversation goal isolation.
- The main model actually creates a subagent, waits through the real default 30 second timeout, and waits again on the same round to get the native `completed` receipt. Only one subtask model request is produced.
- Parent and child messages are persisted, Goal becomes `completed` after independent model review, and the goal is finally cleared.

The `lifecycle` scenario also checks follow-up instructions in the same sub-conversation, interrupting while running, waiting on the new round, listing, closing a completed task, and cancelling and closing a running task. Failures keep the error directly and do not skip steps. The script prints a diagnostics directory containing CLI commands and responses, model requests, host logs, and observations from scenarios that executed successfully.

Verification result on 2026-10-23: strict TypeScript, 26 plugin behavior tests, and the actual archive load check passed. 139 Node tests passed, including plugin, Compose, and call-context regressions. 11 Compose tests on the real Rust/JavaScript host passed (another 4 performance tests ignored as originally declared). The updated CLI full `lifecycle` scenario passed, including the default 30 second timeout and continued waiting, follow-up conversation in the same session, interrupting while running, closing completed and running tasks, persistent history, and Goal's independent completion review, with 16 main model steps and 5 sub-model requests in total.

This fix also touched the host runtime: when an asynchronous host request resumes, it keeps the owning call's ID and runtime consistent, and releases its own state listener when the call ends. Effect state changes after Compose's first render keep being pushed to the owning page. The app needs to load the updated host and re-import the plugin package. Flutter real-device layout, real external models, and other platforms have not been accepted yet.

2026-10-23 unified chat control verification: subagent details removed custom message rendering and reuse the host `AiChat`. The 26 plugin behavior tests and their containing 139 Node regressions passed. 10 Flutter control and layout tests passed, covering DSL parameter passing, local conversation binding and switching, same-conversation updates without duplicate binding, and binding error display.

2026-10-23 input area verification: Classic's `above_input` slot moved above the input bubble, outside it. When no task is in `starting`, `running`, or `closing` state, the panel and history entry keep zero height, and already open details can still be viewed. The 139 Node regressions and 10 Flutter tests passed, covering all terminal states, collapsing after expanding history, detail retention, chat switching, and ordinary and floating Classic input layouts and original popup positioning.

2026-10-23 alignment verification: the title, status icon, history and create buttons, and the name, status, and close button inside task rows are explicitly vertically centered. The panel uses uniform left and right padding, the host slot follows the input bubble's floating margin, and empty content is still zero height. 14 Flutter tests passed, handing the plugin source output directly to the Flutter DSL renderer and checking actual coordinates at 320/700 widths, 1/1.5x font, long names, and Classic/Agent ordinary and floating layouts. The 139 Node regressions passed.

Run the alignment regression in `apps/flutter/app`. The test uses the workspace's existing Node and TypeScript dependencies to export plugin nodes:

```powershell
fvm flutter test --no-pub test/subagents_composer_alignment_test.dart test/chat_input_popup_geometry_test.dart
```

2026-10-23 kept-chat fix: a closed task's `closed` state no longer permanently blocks its kept chat from creating new tasks. Concurrent creation is still rejected during closing and control operations, and the old task still cannot be sent to further. Same-runtime and after-restart regressions were added. 28 plugin behavior tests and their containing 141 Node regressions passed. The real CLI Goal-linked `lifecycle` scenario passed, with 4 added model steps for sending a user message directly in the closed sub-conversation, then creating, waiting for, and closing a new agent, for 16 original main model steps, 4 kept-chat steps, and 6 sub-model requests in total. The model uses a loopback service.

2026-10-23 input auxiliary panel unification: Classic and Agent pending-send queues share the native component, both above the input bubble. The queue, subagents, and goal card use the same input box outer margin, and the plugin no longer stacks horizontal padding. Titles uniformly use `labelMedium` following the global font size, body text uses `bodySmall`, title padding is 12px horizontal and 4px vertical, title buttons are 32px with 20px icons, and task row actions are 28px with 16px icons. The DSL Card `themeSurface` is generated from the SDK source definition and connects directly to the host `OperitGlassSurface`. The outer layer uses the `card` texture and entries use the `control` texture; transparency and frosted settings follow the global theme. The default single line, expand on demand, and empty-state zero height are kept. 36 Node tests, 46 Flutter tests, and Dart static checks on changed files passed, covering the actual edges, spacing, and font sizes of the real queue and plugin, light and dark themes, the transparency toggle, 320/700 widths, font scaling, and ordinary and floating layouts in both input modes.

## Depth, timeout, scope, steering, completion notes (0.2.0)

Settings defaults match AndroidHarness: max depth 3, concurrent subagents 4 for new installs (existing stored limit kept, range 1 to 32), per-round timeout 1800 seconds (0 turns it off). A timed-out round is cancelled and recorded as timed_out. spawn_agent accepts model (recorded and shown on the card, omit to inherit; the host has no per-chat model binding API yet), allowed_tools, denied_tools, and permission_mode read_only. Child scope is the intersection with the parent scope and denied lists union, so a subagent can never widen its own permissions; enforcement is a tool_call_intercept hook that fails open on hook errors. send_input with steer=true queues guidance delivered as the next round without interrupting. On completion a note with the result summary is delivered into the parent chat when Notify parent chat is on (default). Cards show status, depth, model, tool count, and elapsed seconds. Loop guard applies inside subagents because they run as ordinary chats through the native tool handler.
