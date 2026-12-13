# Tool Approval Presentation Interface

`ToolPkg.registerToolPermissionHook` lets an enabled plugin observe the current Core's pending-approval tool calls. After registration and when the app returns to the foreground, the current list is replayed. Creation, approval, rejection, timeout, and cancellation all trigger `requests_changed`. Events are complete snapshots sorted by `requestedAtMillis` and `requestId`, containing requests from each chat. Approval data and decisions belong to the independent `ToolPkg.toolPermissions` and do not depend on UI. Events directly provide the complete request list. Other runtime calls can query with `ToolPkg.toolPermissions.list()`.

```ts
/** Declares the oldest approval as the content of one managed window. */
export async function onPermissionsChanged(event: ToolPkg.ToolPermissionHookEvent): Promise<void> {
  const requests = event.eventPayload.requests;
  await ToolPkg.ui.floatingWindows.set("approval", requests.length === 0 ? null : {
    route: "toolpkg:com.example.approvals:ui:approval",
    fill: true,
    state: { request: requests[0], pendingCount: requests.length },
  });
}

/** Registers the trusted approval presenter during registration capture. */
export function registerToolPkg(): void {
  ToolPkg.registerToolPermissionHook({ id: "approvals", function: onPermissionsChanged });
}

// From the approval UI's user action:
await ToolPkg.toolPermissions.respond(request.chatId, request.requestId, "allow");
```

Each request contains `requestId`, `chatId`, `description`, `requestedAtMillis`, and `tool: {name, parameters: [{name, value}]}`. Parameters received by the plugin exclude the internal call ownership fields `__operit_package_caller_name`, `__operit_package_chat_id`, and `__operit_package_caller_card_id`.

| Decision | Scope |
| --- | --- |
| `allow` | Current call |
| `deny` | Reject the current call |
| `allow_session` | Later calls of the current tool in this runtime run, across chats, cleared on restart |

The plugin interface and in-chat card share the approval broker. `chatId` must match the chat the request belongs to. Already processed, timed out, cancelled, duplicate submission, and unknown decisions all return errors. The first successfully submitted decision takes effect, and other interfaces remove that request with the snapshot. Approval does not change AI mode and cannot increase Host system permissions.

The caller is authenticated by the native execution engine. Only a currently enabled package that registered a tool approval hook can use `list` / `respond`. JavaScript parameters cannot specify the approval plugin identity. Enabling such a plugin means trusting it to display and submit tool approvals, so install only from trusted sources. It is not an AI tool interface. Approval cannot be queried or submitted during the registration stage.

Core serially dispatches approval notifications in a dedicated queue, reads the latest request list before each dispatch, and waits for the current callback to complete before dispatching the next item. The queue is independent of the tool execution pre-policy hook, and approval UI does not need to wait for tool execution to complete. When a request is processed during window creation, later notifications update or close the window. Plugins use the event snapshot directly and do not need to build their own queue, re-query the list, or record shown requests. `floatingWindows.set` creation, update, restore display, and idempotent close are managed by the window host. When the Future waiting for a tool is cancelled, the broker clears the request and notifies all interfaces.

For the official optional plugin, see [Permission Floating Window](../packages/external/permission_overlay/README.md). For the floating window's real display scope and system authorization flow, see [General Floating Windows](FLOATING_WINDOWS.md).
