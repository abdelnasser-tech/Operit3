# Permission Floating Window

`com.operit.permission_overlay` is an official optional plugin that is off by default. After importing and enabling it from "More plugins", when a tool needs approval a permission floating window opens in sync. The toolbox "Permission Floating Window" can query status and request system floating window permission. On Android this permission must be granted first, and after returning to the app Core replays pending approval requests.

The UI references the first-generation `PermissionRequestOverlay.kt`: 60% black mask, centered rounded card, shield icon, operation description, tool name, scrollable complete parameters, and reject, allow, and persistent authorization actions. Buttons are outside the scroll area. The card adapts to screen size and follows the current host light/dark theme.

The in-chat permission card and popup use the same approval request. After handling in either place, the other updates in sync. When multiple chats request at the same time, they show in request time order. Later requests update the current window without stacking multiple masks. Timeout, cancellation, or disabling the plugin removes the corresponding popup. The window is not saved across app exit. Persistent authorization uses the second generation's existing semantics: it remembers that tool only in this runtime run, takes effect across chats, and clears on restart.

The plugin is implemented through the [tool approval interface](../../../docs/TOOL_PERMISSIONS.md) and the [general floating window interface](../../../docs/FLOATING_WINDOWS.md). Android, Windows, macOS, and X11 use system scope. Other hosts display in the application scope reported by the interface. It does not automatically request system authorization, and without authorization it does not create a popup.

Approval business uses `ToolPkg.toolPermissions`. The display callback only reads the event snapshot and calls `ToolPkg.ui.floatingWindows.set("tool-permission", content | null)`. Window lifecycle is managed by the host, and approval notifications are serially dispatched by Core. The plugin has no window list query, handle cache, manual queue, request object copying, or cross-UI-context refresh protocol.

Development checks:

```sh
tsc -p plugins/packages/external/permission_overlay/tsconfig.json --noEmit
node --test tools/tests/tool_permission_overlay.test.mjs
# Run host tests through FVM under apps/flutter/app:
fvm flutter test test/floating_window_managed_test.dart test/floating_window_ownership_test.dart --no-pub
```

Device verification: after granting floating permission, trigger a tool needing approval in restricted AI mode, switch to another app and check the popup. Approve and reject separately from the popup and the in-chat card. Trigger two chats' requests in parallel and check order. Stop generation, wait for timeout, and disable the plugin, confirming the popup is removed with the request.
