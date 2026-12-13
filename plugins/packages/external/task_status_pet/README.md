# Task Status Cat

After enabling the plugin, open "Task Status Cat" in the toolbox. Grant system floating permission and choose a display rule. By default it shows when Operit moves to the background and collapses when returning to the foreground. Clicking "Show task cat" opens it immediately, and the automatic rule resumes at the next app visibility state change.

The background rule uses only `ToolPkg.registerAppLifecycleHook` `application_on_foreground` / `application_on_background`. Host unified meaning: on desktop, the main window minimized, hidden, or closed and staying in the tray/Dock enters background. On mobile, the scene moving to background and a Web tab hiding also enter background. Loss of focus, input method, system popups, window occlusion, and auxiliary floating windows do not change foreground/background. When the plugin is enabled, it receives a replay of the current state. It does not query window focus and does not resubscribe to raw lifecycle broadcasts.

The plugin detail page "Open" and the toolbox entry both enter the settings page, providing show, hide, permission, background rule, and size controls. The cat itself and task details are independent routes opened by the floating window service. The settings page is registered as the first UI route, avoiding an ordinary page entry directly opening a cat interface lacking floating window initial state.

- Subscribes to real chat runtime events and complete pending approval snapshots, without parsing logs or message text. Connection/processing uses the thinking action, output and tool execution use the working action, and errors use the confused action.
- Multiple tasks share one cat, showing the active count. Pending approval requests take priority, then errors and other running tasks. While tasks are still running, it does not enter completion standby.
- Successful completion plays a 3 second action, then enters idle. Cancellation and idle state do not trigger celebration. "Keep idle state after completion" can be turned off.
- Clicking the cat expands real-time details, showing the tool's original description and complete parameters, with "Allow once / Reject". Requests are handled by the approval broker by original chatId/requestId, and decisions in other interfaces sync and update. Clicking the cat does not automatically approve.
- The cat image and text strip use a click gesture with no highlight, and clicking opens details. Holding or dragging shows no button ripple or whole-block press background.
- Supports dragging, 64 to 256 logical pixel size, always show / show only in background, hide, and disable. Size is adjusted by slider and saved on release. Window management, position, and platform capabilities reuse `ToolPkg.ui.floatingWindows`. During this app run, it remembers the cat's last dragged position and restores it after foreground/background switching or manual hide and show again. It resets after app exit, and coordinates are not written to configuration.
- Below the cat it shows the actual task name, model response round, and currently executing tool. Multiple tasks show the total count, and clicking views each task. Rounds come directly from the executor, and tool call count does not impersonate rounds. On first enable, the current round is read from existing `Chat.agentStatus`.
- UI and floating window connect through IPC to the main runtime's single serial state machine. On startup it reads chat state and pending approval requests, and settings persist through PluginConfig. Task content and transient state are not written to plugin configuration.
- Six 720x704 transparent lossless animated WebPs, arranged on a 12 fps time base. The working action keeps all 48 frames and the 4 second loop of the user's original image. The other actions are drawn with Python on the original image's 90x88 pixel grid, adding paw raises, head movements, and the original image's tail swing, losslessly encoded frame by frame. The encoder merges dwell frames. Each state stores only one WebP, played by the host image decoder.
- Idle and thinking each have one single-side ear tip slight movement, arranged in the relaxing and chin-resting segments respectively.

| State | Duration |
| --- | --- |
| Working | 4 second loop |
| Thinking | 4 second loop |
| Waiting for approval | 8 second loop |
| Complete | 3 seconds, then the main state machine moves to idle |
| Idle | 8 second loop |
| Error | 6 second loop |

Windows, macOS, Android, and Linux/X11 use the host system floating interface. Android needs the user to explicitly grant floating permission. iOS, Web, OpenHarmony, and Wayland currently have host-provided application scope and are not visible after leaving Operit. The settings page shows the real scope. Background task survival is constrained by the main engine and system process lifecycle, and this plugin does not open a separate keep-alive service. Chat switching uses host Chat.switchTo and does not claim it can make the system proactively wake the main app.

## Lifecycle and startup diagnostics

Default console logs can be filtered by these markers:

- `[MainWindowLifecycle]`: macOS native window visible, minimized, focus, app hidden, and occlusion state; Windows activation, show, and minimize changes.
- `CoreApplication: lifecycle`: raw state, platform, event time, and delivery time received by Flutter. `inactive` is kept as a focus fact and is not directly treated as background.
- `AppVisibility`: host-unified main interface state, previous and current values, and source. Desktop uses main window facts, and mobile and Web use Flutter scene visibility state.
- `[task-status-pet]`: unified `application-hook` events, event number, queue time, processing time, specific reason for show or hide, and settings/task/approval initialization stages. Ordinary task updates and resource cache reads use debug level. Lifecycle and visibility decisions use info level.
- `RuntimeFloatingWindow`: association between plugin window ID and native window ID, open/close, queue delay, and failure.
- `FloatingWindows`: parent engine creation, waiting for ready, timeout reclamation, and child engine handler, configure, show, and first-frame ready stages. Incomplete startup records waiting state every 5 seconds.

These logs do not output chat body, approval parameters, or animation resource content. Raw Flutter broadcasts are for diagnostics and advanced plugins needing platform facts. The task cat receives only host-deduplicated app lifecycle. Main interface hiding does not mean runtime termination, and `detached` is no longer mistaken for process exit.

Working material comes from the user-provided blue cat APNG. The other five actions use user-confirmed Python frame sequences. For material source and first-version design records, see the [design record](../../../../docs/design/task-status-cat-v1/prompts.md).

## Check and package

```sh
.ci-tools/typescript/node_modules/.bin/tsc -p plugins/packages/external/task_status_pet/tsconfig.json
node --test tools/tests/task_status_pet.test.mjs
```

The plugin package is automatically discovered with the `plugins/tools/sync_plugin_packages.py` external plugin sync flow. Checks cover types, background/foreground, in-session recovery and exit reset of drag position, concurrent tasks, completion/cancellation, approval timing, disabling, late events after termination, and resource uniqueness. Real device running verification has not been done yet.
