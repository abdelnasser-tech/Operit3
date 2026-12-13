# Watch Desktop Pet

Manages Android Edge desktop pets that have joined the Operit device space. The watch and driver preview uniformly use the six original pixel animations from "Task Status Cat", supporting three atmosphere color schemes, tap haptics, and a home screen keep-awake toggle.

## Use

1. Complete watch pairing and joining through Operit's "Device Space" and keep the two devices directly connected. [Watch-side connection](../../../../edge/boards/android_phone/README.md)
2. Import `edge_watch_pet.toolpkg`, enable "Watch Desktop Pet", and open it from the sidebar. The page automatically identifies currently online, directly connectable watch desktop pet nodes in the device space. With only one, it connects automatically. With multiple, it lists name, model, and device identifier; click to select, with no need to enter a name or node ID.
3. Adjust color scheme and toggles, then save. The plugin remembers the last selected device, and tapping "Switch" selects another watch.
4. After the plugin is enabled, real task status syncs automatically to the selected watch and keeps syncing after the settings page closes. The floating window version of Task Status Cat does not need to be enabled separately. When upgrading an old version, first opening the settings page migrates the saved watch selection.

The discovery flow reads real space members and reachability state from `list_core_nodes`, filters by the exact `android-edge` platform identifier, excludes the current device, offline devices, and multi-hop nodes, then queries `edge.watchPet.getConfig` to verify actual desktop pet capability. It checks at most four devices at the same time. It does not infer from names and does not require `canExecute`, because the watch is inherently an Edge node that does not host Core. An online, verified last selection stays selected. With no selected device and multiple discovered, it waits for user selection. On connection, it rechecks membership and online state and calls with the complete identity. With no available device, it shows connection guidance and a refresh button. Devices failing capability checks show the specific reason.

## Actions and interaction

| State | Behavior |
| --- | --- |
| Working | Types on a keyboard during actual work such as output and tool execution |
| Thinking | Thinks during model connection and processing |
| Waiting for approval | Raises a paw to remind when there is unhandled approval |
| Complete | Celebrates for 3 seconds after all active tasks complete, then standby |
| Idle | Relaxes on standby with no tasks. Cancelling a task goes directly to standby |
| Error | Shows the confused action on task error |

Waiting for approval takes priority over errors and running tasks. In multiple tasks, it does not celebrate early while tasks are still running. The plugin subscribes to structured runtime events and complete approval snapshots, does not parse chat text, and sends only the action name to the watch. Approval is handled in Operit's original interface.

Lightly tapping the cat on the watch briefly raises a paw in response, then restores the current task action. Long press enters the device space. The driver provides six local action previews, and preview buttons do not modify the watch's real task state. The color scheme changes only background atmosphere light and keeps the original blue cat colors. Automatic sync depends on the Operit process and node connection. Send failure errors explicitly, and it resyncs at the next task event, on returning to the Operit foreground, or on reselecting the watch, without loop polling or automatic retry.

The plugin first resolves device identity through the existing Edge bridge, then uses `Tools.device(nodeId).Edge.execute` to access `edge.watchPet` and `edge.robotFace.setExpression`. The watch accepts only direct connection setting requests from current members of the same space. `getConfig` returns current values, and `setConfig` accepts a complete version 1 configuration containing `accent`, `haptics`, and `keepAwake`. The original configuration version is unchanged. Action sync is held by the main runtime's single serial state machine, and device selection is saved to PluginConfig. Historical environment configuration serves only as a one-time migration source. The HTML used by WebView and six transparent WebPs ship with the package and load through local resource interception.

## Material sync and checks

The sole material source is `task_status_pet/resources/*.webp`. After updating the original animation, run:

```powershell
.venv/Scripts/python.exe edge/boards/android_phone/sync_pet_assets.py
```

The script copies the six original WebPs as-is to the driver and generates 90x88 pixel frame atlases and original frame durations for API 21 watches. Each frame is verified to match the 720x704 original image pixel grid completely. It does not redraw the character or drop frames. The watch does not depend on newer Android animated WebP APIs and keeps only the current action's atlas in memory.

```sh
node .ci-tools/typescript/node_modules/typescript/bin/tsc -p plugins/packages/external/edge_watch_pet/tsconfig.json --noEmit
node --test plugins/packages/external/edge_watch_pet/tests/*.test.mjs
.venv/Scripts/python.exe edge/boards/android_phone/sync_pet_assets.py --check
```

Checks cover device filtering and capability queries, single-device automatic connection, multi-device selection, empty list and refresh, expired selection after disconnection, page export reload, initial task state, working/thinking switching, multiple tasks, cancellation, approval/error priority, completion timer, and late events after exit. Round screen, haptics, background connection, and power consumption on a real watch still need device acceptance.

## Single-package packaging

Run the following commands from the repository root.

```powershell
tsc -p plugins/packages/external/edge_watch_pet/tsconfig.json
.venv/Scripts/python.exe -X utf8 -c "from pathlib import Path; from plugins.tools.sync_plugin_packages import _pack_toolpkg_folder; root=Path.cwd(); _pack_toolpkg_folder(root, root/'plugins/packages/external/edge_watch_pet', root/'plugins/.out/edge_watch_pet.toolpkg')"
```
