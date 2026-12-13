# General Floating Windows and Desktop Widgets

`ToolPkg.registerDesktopWidget` registers a **desktop widget**: an in-app route and a separately registrable summary rendering route. Desktop uses a transparent desktop layer window to host it, and Android uses a launcher AppWidget snapshot. Refresh and click behavior are handled by the widget host. This API does not handle a desktop pet's real-time interaction and window control.

`ToolPkg.ui` organizes runtime presentation capabilities for plugin interfaces by purpose, and `ToolPkg.ui.floatingWindows` controls **general floating windows**. Page and widget registration still uses the existing `ToolPkg.register*` interfaces, and Compose components are still built by `ctx.UI`. The interface covers system floating windows and in-app floating layers, and `capabilities().scope` explicitly reports the actual scope. A plugin can decide whether to open based on scope. Desktop pets, timers, floating toolbars, and similar features share this window capability. Content uses a registered `compose_dsl` route and keeps real-time session, state, events, Canvas, image, and WebView capabilities like ordinary plugin UI. The plugin defines character behavior and appearance itself.

## Open and control

### Declare window content

Most plugins only need `set(id, content | null)`. It declares the content the window should show now. The same ID creates on first use, later updates the original session and restores display. Passing `null` closes it, and also succeeds when the window does not exist. Creation, update, display, and close execute serially in the host's same queue, so creators do not need to query the window list, maintain a handle cache, or coordinate the next call arriving during window opening.

```ts
await ToolPkg.ui.floatingWindows.set("status", {
  route: "toolpkg:com.example.status:ui:status",
  state: { message: "Processing" },
  options: { width: 240, height: 120 },
});
await ToolPkg.ui.floatingWindows.set("status", {
  route: "toolpkg:com.example.status:ui:status",
  state: { message: "Processing complete" },
});
await ToolPkg.ui.floatingWindows.set("status", null);
```

`set` returns `"shown"`, `"closed"`, `"permission_required"`, or `"unsupported"`. The latter two explicitly mean not shown, and close any existing window with that ID. It does not automatically request system authorization or change the presentation method. Route, parameter, engine creation, or native window operation errors reject the Promise. When an authorization entry needs to be shown, query `capabilities()` on the settings page and have the user click to call `requestPermission()`. After authorization is obtained, calling `set` again shows it. `set` does not save an unshown request and does not retry automatically.

`route` must belong to the currently enabled plugin. While the window exists, `route` and `fill` mode cannot change. To change them, first pass `null` to close. Omitting `fill` keeps the existing mode, and a new window defaults to `false`. Provided `options` and `state` merge by top-level key, omitted fields stay unchanged, and the UI session is not rebuilt. `state` accepts an ordinary JSON object, and typed objects returned by the SDK can be passed directly. The host bridge rejects non-JSON values, circular references, non-finite numbers, and special objects to avoid losing data during serialization.

### Step-by-step window control

First register an ordinary UI route in `registerToolPkg()`. No window method can be called during registration.

```ts
const PET_ROUTE = "toolpkg:com.example.pet:ui:pet";

// Call in a tool, UI event, or other runtime callback:
const caps = await ToolPkg.ui.floatingWindows.capabilities();
if (!caps.supported) throw new Error("The current host does not support floating windows");
// Plugins that accept only cross-app floating should also check caps.scope === "system".
// "application" means shown only inside the current Operit app view.
if (!caps.permissionGranted) {
  // Request permission only in an explicit user action. After Android opens system settings,
  // when the user returns to the app, query capabilities again before opening the window.
  await ToolPkg.ui.floatingWindows.requestPermission();
  return;
}

await ToolPkg.ui.floatingWindows.open({
  id: "pet",
  route: PET_ROUTE,
  state: { mood: "happy" },
  options: {
    x: 100, y: 100, width: 200, height: 240,
    alwaysOnTop: true,
    clickThrough: false,
    focusable: false,
    draggable: true,
  },
});

await ToolPkg.ui.floatingWindows.update("pet", { width: 240 }, { mood: "happy" });
await ToolPkg.ui.floatingWindows.hide("pet");
await ToolPkg.ui.floatingWindows.show("pet");
const ownedWindows = await ToolPkg.ui.floatingWindows.list();
await ToolPkg.ui.floatingWindows.close("pet");
```

- `id` is the window ID inside the plugin, length 1 to 128, with no leading or trailing whitespace. The same plugin opening the same ID again errors. Different plugins can use the same ID. Each plugin can own at most 16 windows at the same time.
- `route` must be the complete Compose UI route registered by the currently enabled plugin, not the registration item's short `id`. `state` is that UI session's initial state object.
- `open` with `fill: true` makes the window cover the full area of the current scope. System scope covers the main display, and application scope covers the app view. This mode is selected at open time, follows display or view size changes, and does not accept manual width and height, coordinates, or dragging. `list()` returns the current measured size, which may exceed the ordinary window size limit.
- System scope can also pass `options.screenBounds: {left, top, right, bottom}`, directly using screen bounds provided by native accessibility. Windows and Android use physical pixels, macOS uses screen point coordinates, and X11 uses AT-SPI desktop coordinates, adapted by the native side. It takes precedence over logical coordinates and width and height, is not constrained by the ordinary window 4096 logical pixel limit, and cannot be combined with `fill`. `update` can update this bound to follow a target window. Application scope does not accept external screen coordinates.
- Default size is `240 x 240`, transparent, borderless, always on top, and does not steal keyboard focus. Width and height range is 16 to 4096 logical pixels. In system scope, `x/y` uses main screen top-left coordinates and allows negative numbers. In application scope, it uses app view top-left coordinates, is constrained inside the current view when shown, and is re-constrained as view size changes.
- `update(id, options, state?)` updates only the provided window options. The optional third parameter merges UI state by top-level key and re-renders in the original UI session. Hiding, showing, and updating a window do not rebuild the UI session.
- `draggable: true` is handled by the host for whole-window dragging. On press it records pointer screen coordinates and window position. On move it uses "window start point + current screen coordinates - press screen coordinates", and ends on release. System windows move on the native input thread, and in-app windows move directly in the Flutter host, without going through JS/Rust in between and without accumulating local delta. It is not enabled by default.
- `list()` reads the host's current geometry, including the actual position after dragging. When changing appearance, omitting `x/y` keeps the current position.
- `clickThrough` is input pass-through for the whole rectangular window, not an automatically computed click region by transparent pixel. After enabling it, the plugin needs to restore interaction from other UI or a runtime entry.
- `alwaysOnTop` in `capabilities` indicates whether the always-on-top state can be toggled. Android system floating windows are fixed above ordinary apps, and in-app floating layers are fixed above app content. In these two cases the field is `false`, and `alwaysOnTop: false` errors.
- `scope` is `system`, `application`, or `unsupported`. `systemOverlay` and `applicationOverlay` report system and application layer support respectively. Application scope needs no system floating authorization, and `requestPermission()` returns `true` directly. Android authorization must still be triggered by user action.
- After `close` confirms the close request, the host asynchronously releases the UI session, streams, and engine, allowing a window to close itself from its own event callback. The window record is removed immediately.
- Plugin identity is provided by the Rust execution host. A plugin can operate only its own windows, and passing another plugin name cannot change window ownership.
- After a plugin is disabled or uninstalled, the host closes the corresponding windows. In-app catalog changes trigger a check immediately. Changes from other sources are checked at most every 5 seconds. Windows do not recover across app exit.

## Microphone recording

A plugin can, inside its own visible floating window, trigger a time-limited recording from a user click. Microphone authorization uses the host's system permission flow, and the same host allows only one floating window recording at a time. The next segment can start only after ending or discarding a recording. Hiding or closing the window or uninstalling the plugin discards the recording and releases the microphone.

```ts
const windows = ToolPkg.ui.floatingWindows;
const recording = await windows.record('call', {
    maxDurationMs: 15000,
    silenceMs: 900,
});
if (recording !== null) {
    const { text } = await Tools.Stt.transcribe(recording);
    console.log(text);
}
```

- `record(id, options?)` waits for completion and returns `{audio, fileName, contentType}`. The audio is 16 kHz, mono, 16-bit PCM WAV.
- During recording, call `recordingLevel(id)` to get normalized volume (`0` to `1`), or use `recordingHasSpeech(id)` to query whether the current recording has detected speech.
- When `capabilities().recordingEchoCancellation` is `true`, `record(id, { echoCancellation: true })` can request recording echo cancellation and keep only a small segment of recording before speech starts.
- `maxDurationMs` can be set to 1000 to 20000 milliseconds, default 15000. `silenceMs` can be set to 300 to 3000 milliseconds. After setting it, tail silence is judged only after a segment of sound is detected, and if the whole segment never reaches the voicing threshold it returns `null`.
- Calling `finishRecording(id)` from another interface event can end capture early, and the WAV is returned by the original `record` call. `cancelRecording(id)` discards capture and `record` returns `null`. Permission or audio device errors reject the Promise.
- The real usable scope depends on host microphone permission and the system's background recording rules. System floating window permission only decides whether the window can show.

For continuous recording and announcement usage, see the [Voice Call plugin](../packages/external/voice_call/README.md).

## Camera and media interface

Any plugin can explicitly use `ctx.UI.MediaStage` in a floating window route. It shows images passed by the plugin, camera preview, and child nodes, and provides fullscreen, restore, and window size adjustment controls. `camera: true` only shows the camera toggle. Capture still needs the user to click to turn it on. The camera stops when the component exits, the window hides or closes, or the app enters the background.

```ts
return ctx.UI.MediaStage({
  fillMaxSize: true,
  camera: true,
  imageUri: portrait,
  imageTitle: "Video monitor",
  cameraReadyText: "Click the photo button to save the current frame",
}, [controls]);
```

`participants: [{ id, title, imageUri? }]` can show multiple media images at the same time, and `activeParticipantId` highlights one of them. Members are arranged in passed order and expand to 1x1, 2x2, 3x3, and similar grids when full. When there is less than a full row, row height is adjusted so each cell has equal area. The camera is on the right side of the grid by default, and clicking a small window can still swap the main frame. Image resources and highlighting are independent of each other, and switching highlight keeps the mounted camera preview.

`MediaStage` needs a floating window context. An ordinary node's `key`, plugin package name, and route name do not trigger media layout. One window uses one media interface. Child nodes handle the plugin's own operations and status display.

`imageUri`, `imageTitle`, `activeParticipantId`, and a member's `imageUri` are all optional properties and can be omitted or passed as `undefined`. Compose transport keeps the `undefined` marker to distinguish an unprovided child node from an explicit `null`. When generating control properties, Flutter uniformly converts that marker to `null`, including nested objects and arrays, avoiding treating the transport marker as a string conversion and causing a gray screen when opening a call window.

`capabilities()` returns `cameraSupported` and `cameraRequiresApplicationWindow`. When in-app camera preview is needed, the plugin first queries `capabilities({ applicationOnly: true })`, then creates the window with `open({ ..., applicationOnly: true })` or `set(id, { ..., applicationOnly: true })`. `applicationOnly` defaults to `false`, and scope cannot switch while the window exists. In-app windows do not need system floating window permission. Desktop plugins can keep choosing system windows.

`setFullscreen(id, true | false)` is an explicit window operation that keeps the running UI and camera. It does not read or modify the plugin's session state.

`captureCameraFrame(id)` photographs only a camera the user has already turned on and returns `{ path, name, mimeType, size }`. `path` is a VFS path in general file selection temporary storage and is cleaned up when the app exits. For an image that needs to be kept in chat history, the plugin should first copy it under `ToolPkg.getSpaceDataDir()` through `Tools.Files.copy`, then assemble the attachment. After use, release the temporary file through `Tools.Files.deleteFile`. When the camera is not on, the window is hidden, or the platform does not support it, it returns `null`. Device or storage failure rejects the Promise. This interface does not accept a chat ID, does not send messages, and does not create chat attachments. The plugin decides whether to take a frame, how to interpret file metadata, and whether to send it with a conversation round. If the window hides or closes during publishing, the host deletes the undelivered file.

Camera capture and preview reuse `camera_android_camerax`, `camera_avfoundation`, and `camera_desktop`. The host manages only resource lifecycle, windows, and general file publishing. Call flow, character selection, recording transcription, announcement interruption, and message sending are orchestrated by the Voice Call plugin.

## Host implementation

Calls go through `ToolPkg.ui.floatingWindows`, asynchronous native bindings, the authenticated `JsExecutionHost`, and `FloatingWindowHost`, with the Flutter main engine driving the current window scope through `floating_windows`.

Window requests asynchronously wait for the Flutter main engine response. Web and native use the same request and response protocol. The Flutter main engine serially manages window lifecycle. Each system floating window has its own independent Flutter engine and plugin UI session, and child engines skip main process initialization and notification subscription. In-app floating layers use independent UI sessions on the same main engine, each keeping its own close callback, focus policy, visible state, and input pass-through state. When hidden, the session is kept and the Flutter ticker is paused.

`apps/flutter/thirdparty/floating_windows` does not depend on Operit, Rust, the plugin registration model, or Compose DSL. It only receives opaque app data and window options and provides engine start, ready confirmation, window control, and failure reclamation. `FloatingWindowsHost` provides an in-app implementation that does not depend on native plugins. The app layer is responsible for rendering plugin UI and releasing sessions.

Desktop engine creation and message transport reuse `thirdparty/desktop_multi_window` 0.3.1. The upstream Apache-2.0 license is kept, and patch records are in that package's `OPERIT_PATCHES.md`. Window style and system floating layer code stay in the Flutter plugin.

## Platform scope and verification

| Platform | Implementation |
| --- | --- |
| macOS | Transparent borderless window, position and size, always on top, input pass-through, optional keyboard focus. Passed local native window opening and reclamation checks |
| Windows | Independent engine, DWM transparent window, position and size, always on top, input pass-through, optional keyboard focus. Still needs Windows device verification |
| Linux / X11 | GTK RGBA window, needs a compositor. Selects a transparent visual before creating the engine. Still needs Linux device verification |
| Linux / Wayland | In-app floating, position relative to the current app view. Does not claim cross-app always on top |
| Android | `TYPE_APPLICATION_OVERLAY`, needs system floating window permission. Independent FlutterTextureView and engine, released with the owner engine. Still needs Android device verification |
| iOS | In-app floating, same lifecycle as the app's current view |
| OpenHarmony | In-app floating. The current app has not configured the restricted permissions and native window adaptation needed for global floating |
| Web | Floating inside the app view. Does not pop a new browser window and does not depend on popup permission |

On Android 12 and above, whole-window pass-through limits that window's opacity to the maximum occlusion opacity the system allows. Multiple overlapping floating windows are still constrained by system combined opacity rules. AppWidget, in-app floating, and system floating use different capability scopes and do not impersonate each other.

For a complete operation example, see `plugins/packages/external/floating_window_demo`. That example registers a toolbox entry and demonstrates permission query, desktop pet creation, click to update state, move, hide, show, and self-close.

OpenHarmony official documentation classifies `ohos.permission.SYSTEM_FLOAT_WINDOW` as a `system_basic` / `system_grant` restricted permission needing corresponding ACL/signing configuration. It cannot be obtained through a general user authorization button. The current implementation covers that platform with an in-app implementation usable by ordinary apps. A system floating adaptation with that permission still needs separate implementation and device verification. References: [Restricted permissions](https://github.com/openharmony/docs/blob/master/en/application-dev/security/AccessToken/restricted-permissions.md), [createWindow](https://github.com/openharmony/docs/blob/master/en/application-dev/reference/apis-arkui/arkts-apis-window-f.md).

In the OHOS Flutter embedding layer currently used, the `FlutterView` constructor obtains the host window from the Ability's `WindowStage.getMainWindowSync()` and registers size, avoidance area, keyboard, and UIContext from it. A later system floating adaptation first needs to provide a view interface that can bind an independent window and handle surface lifecycle when the window hides and resumes, then connect an independent engine, plugin registration, and restricted permission checks. Current device permission, embedding layer interface, and device verification are all incomplete.

## Big Fat Fish plugin and verification

`plugins/packages/external/deepseek_dafeiyu` is an independent Big Fat Fish desktop pet plugin containing local transparent animation, dragging, feeding interaction, and a toolbox settings page. The three views come from an MIT open-source project, and the original material, license, pinned version, and animation reconstruction script are stored together.

- After settings are saved, the desktop pet is recreated. Size, animation, stepping display, and whole-window pass-through are configurable, and after pass-through it can be restored from the toolbox.
- The plugin uses `scope` to show the current platform's real scope and does not implicitly request permission.
- Package-level tests cover desktop channel unregistered retry, ready timeout that never returns, native failure reclamation, and in-app multi-window hide/resume and close failure reclamation.
- Local native check entry: in `apps/flutter/app`, run `flutter run -d macos -t tool/floating_windows_smoke.dart`. Use `--dart-define=OPERIT_DAFEIYU_SPRITE=/absolute/path/idle.webp` to show real animation material.

A complete plugin check can be run in `apps/flutter/app`:

```sh
flutter run -d macos -t tool/dafeiyu_plugin_smoke.dart --no-pub
```

That entry uses an independent runtime in the system temporary directory, imports and enables the packaged Big Fat Fish plugin, loads the settings page, and calls `ToolPkg.ui.floatingWindows` through a settings button. The child window checks image decoding and the exact reply after double-click feeding. Success requires seeing both `DAFEIYU_PET_SMOKE_PASSED` and `DAFEIYU_PLUGIN_SMOKE_PASSED`. The `root` directory reported in the log stores interface screenshots and temporary runtime data. Process exit does not equal check passage. After the check ends, run `flutter build macos --debug --no-pub` to restore the normal app entry build product.

Use the same desktop host to check the in-app presentation path:

```sh
flutter run -d macos -t tool/dafeiyu_plugin_smoke.dart --no-pub \
  --dart-define=OPERIT_FLOATING_SMOKE_APPLICATION=true
```

That mode selects the in-app host at the test entry and keeps the real Rust, plugin UI, resource decoding, and interaction chain. It is not an iOS or OHOS device test. The final marker also reports `scope=application` or `scope=system`. Browser window lifecycle and input pass-through can be run in `apps/flutter/thirdparty/floating_windows`:

```sh
flutter test --platform chrome test/application_windows_test.dart
```

When a close request loses the child engine channel or times out, the window is reclaimed through the native owner, avoiding the window staying permanently on the system desktop. After in-app host rebuild, old window IDs are not reused either, and old handles cannot control the new host's windows.
