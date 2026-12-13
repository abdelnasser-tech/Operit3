# Plugin WebSocket API

ToolPkg API `2.0.0` provides `Tools.Net.webSocket(request)` to open a text WebSocket through the unified network host. Requests and responses are declared by the Rust SDK, and TypeScript definitions are output by the SDK generator.

## Operations

```ts
const opened = await Tools.Net.webSocket({
  op: "open",
  url: "wss://example.com/events",
  connect_timeout_seconds: 20,
});
if (opened.op !== "open") throw new Error("Unexpected socket operation");
const handle = opened.handle;

const read = await Tools.Net.webSocket({ op: "read", handle });
if (read.op !== "read") throw new Error("Unexpected socket operation");
for (const event of read.events) {
  switch (event.type) {
    case "opened":
      await Tools.Net.webSocket({ op: "send", handle, text: "hello" });
      break;
    case "message":
      console.log(event.text);
      break;
    case "error":
      throw new Error(event.message);
    case "closed":
      console.log("Connection closed");
      break;
  }
}
await Tools.Net.webSocket({ op: "close", handle });
```

`open` returns an engine-owned handle. Sending is possible only after `opened` is received. `read` takes events currently in the queue in order, and a host timer can be used to keep reading. Business authentication, message encoding, heartbeat, and server-specified session recovery are handled by the caller.

| Request | Success response |
| --- | --- |
| `{ op: "open", url, connect_timeout_seconds }` | `{ op: "open", handle }` |
| `{ op: "read", handle }` | `{ op: "read", events }` |
| `{ op: "send", handle, text }` | `{ op: "send" }` |
| `{ op: "close", handle }` | `{ op: "close" }` |

Events are `opened`, `message` with `text`, `closed`, or `error` with `message`. Connection errors are delivered through events. Invalid handles, parameters, and send errors fail the current call. Terminal events can still be read, after which `close` should be called explicitly to release the handle.

## Ownership and capacity

- There must be a real engine owner for the currently enabled plugin.
- A handle is valid only inside the engine that created it. UI and tools should access resident connections through main runtime IPC.
- One engine owns at most 16 connections. Engine release closes all unreleased connections.
- Each receive queue stores at most 256 ordinary events and 4 MiB of text. Exceeding the limit terminates the connection and keeps an explicit error event.
- A single sent text is at most 4 MiB. Connection timeout range is 1..120 seconds.
- The interface accepts `ws` and `wss`, TLS validation stays on, the standard WebSocket handshake is used, and platform-specific handshake parameters are not exposed.

## Host implementation

`WebSocketHost` provides `sendWebSocketText` in addition to the existing binary send method. The shared native HTTP host sends WebSocket text frames through the same asynchronous network executor, and the Android, iOS/macOS, Windows, Linux, and OpenHarmony dispatchers hand over this capability. The browser host uses browser WebSocket text send and receive.

Plugin-side calls execute along `Tools`, ordinary tool pipeline, engine session, and `WebSocketHost`, reusing tool admission, error delivery, and plugin identity, without establishing an extra network execution channel.
