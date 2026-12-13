# Hardware ToolPkg Integration

The vendor provides native firmware and a ToolPkg installed on a phone, desktop, or other host. Firmware handles hardware operation, screen interaction, and its own business logic. The ToolPkg handles device configuration and resource editing. After configuration is saved to the device, exiting, disabling, or uninstalling the configuration package does not affect the device continuing to run.

Core provides general node transport to plugins. Vendor protocols use structured data and byte data and decide commands, resources, audio formats, and processing methods themselves. TTS/STT can be implemented locally on the device, or use a channel to a host plugin with processing capability. Chat keeps the existing native request and sync chain.

For device responsibilities in the space, see [Edge architecture](../../edge/docs/architecture.md). Configurator, continuous processing plugin, and firmware are different runtime subjects, and interface availability follows the target device declaration.

## General transport entry

```typescript
const device = Tools.device(nodeId, {timeoutMs: 120000});
const capability = await device.transport.call('vendor.device', 'capabilities', {});
const channel = await device.transport.open({
    target: 'vendor.device',
    method: 'input',        // ReverseStream: Push
    property: 'output',     // Stream: Watch
    args: {session: 'vendor-session'}
});
try {
    const receiving = (async () => {
        for await (const event of channel) {
            // event.kind keeps Snapshot / Changed / Delta / Completed.
            // event.value can contain Uint8Array.
            handleVendorValue(event.kind, event.value);
        }
    })();
    await channel.send({command: 'resource', bytes: new Uint8Array([0, 128, 255])});
    await channel.finish(); // Input EOF, output can still be read
    await receiving;
} finally {
    await channel.close();
}
```

`call` reuses Call. Channel output and input reuse Watch, Push, and existing Stream / ReverseStream semantics. Endpoints are provided by firmware, and the same `args` are passed to both ends. Vendors can use their own session field to associate directions. Receiving and sending can wait at the same time, each direction allows only one pending operation, and buffering is bounded. `timeoutMs` limits request, open, and write operations. Waiting for output does not time out because an endpoint is idle. The channel continues until explicit close, cancellation, endpoint end, or runtime release.

`device.cancel()`, AbortSignal, JS engine release, and Core release all clean up the corresponding channels. Handles belong to the engine and target node that created them. All operations use the current Core tree's existing Router and follow pairing, space membership, and NetworkControl checks.

## Small configuration entry and data boundaries

```typescript
const device = Tools.device(nodeId);
const status = await device.Edge.execute({target:'edge.status', method:'read'}, {});
const pin = await device.Io.execute({port:'gpio', operation:'read'}, {pin:2});
```

`Edge.execute` accepts native `edge.*` targets and methods. `Io.execute` currently supports GPIO digital output read/write. Small configuration requests are capped at 1024 bytes and responses at 4096 bytes. General `transport` uses Link capacity limits. Transport supports structured values and arbitrarily nested `Uint8Array` / `ArrayBuffer`, and binary is kept as Bytes in Link.

Call and channel open follow plugin interception, shared routing, current membership, and NetworkControl checks. After a hardware action is submitted, cancelling the wait cannot revoke the action. Errors reject the Promise, with no extra application-layer automatic retry.

## Device-local interaction

Screen taps, scene hits, and local animation are handled by the native device application and do not wait for a configuration ToolPkg tap callback. Data that needs to go to other endpoints uses existing Stream / ReverseStream, and the vendor protocol decides event content. After configuration and resources are saved to the device, closing, disabling, or uninstalling the configurator does not stop device behavior.

## Hardware configuration example

`com.operit.edge_pixel_pet` is a device configurator. It queries `edge.scene` capability, validates and uploads material, then saves the device display configuration. Public tools are `inspect`, `apply_configuration`, and `clear_configuration`. Taps and animation are handled locally on the device.

Native configuration operations can also be called through `Tools.device(nodeId).Edge.execute({target:'edge.scene', method:'config.read'}, {v:1})`. For protocol and resource format, see [edge-scene.md](edge-scene.md).

## Host speech processing

TTS synthesis and STT recognition keep using the host's existing implementations. A processing plugin can call:

```typescript
const recognized = await Tools.Stt.transcribe({
    audio: Array.from(wavBytes), fileName: 'capture.wav', contentType: 'audio/wav'
});
const speech = await Tools.Tts.synthesize({text: recognized.text});
// speech.segments contain audio bytes and contentType in synthesis order.
// The plugin defines the message format itself, then sends it through channel.send to the device playback end.
```

Omitting `configId` uses the current host configuration. Passing it explicitly uses only that configuration. These two interfaces execute host computation, while transport still uses only the general channel. For a complete processing plugin, see [device_speech_processor](../packages/examples/device_speech_processor/README.md). The configuration package and processing plugin respectively handle editing device configuration and executing speech tasks. A device-local implementation does not need a processing plugin.
