# Device Display Configuration: edge.scene v1

SceneService is the device native display service. The ToolPkg queries capability, uploads resources, and saves configuration. The device renders and handles taps independently.

## Call

```typescript
async function scene(nodeId, method, fields = {}) {
    const reply = await Tools.device(nodeId).Edge.execute(
        {target: 'edge.scene', method}, {v:1, ...fields});
    if (!reply.data.ok) throw new Error(reply.data.error.message);
    return reply.data.result;
}
```

## Configuration and resource operations

| Method | Parameters | Result |
|---|---|---|
| capabilities | none | Screen, region, input, format, capacity, cache, and persistence capability |
| config.read | none | enabled, background, layers |
| config.apply | enabled, background, layers | configured, persistent, revision |
| config.clear | none | Saves the default off configuration and restores system UI |
| state | none | Local active, taps, revision diagnostic state |
| pack.begin | packId, bytes, sha256 | upload, chunkBytes |
| pack.chunk | upload, offset, data | Current offset. data is standard base64 |
| pack.commit | upload | Publishes the cached resource after validating length, SHA-256, and format |
| pack.abort | upload | Abandons an incomplete upload |
| pack.remove | packId | Deletes a resource not referenced by the saved configuration |

Display configuration and referenced raw resources are saved atomically as a single snapshot. Save failure does not change the current configuration. Device restart restores configuration and resources. Animation frames and tap counts belong to this device run. The configuration package can close or uninstall after saving completes. System exit on the device stops only the current display, and the saved configuration is still kept. `config.clear` clears the saved configuration.

The current implementation has requests of at most 1024 bytes, responses of at most 4096 bytes, a single pack of 4096 bytes, cache of 8192 bytes, at most 2 packs, 4 materials per pack, 4 layers, and 256 byte upload chunks. The device's available persistent space may further limit saving, and failure returns SCENE_STORAGE.

## Coordinates, anchors, overlay, and animation

- `rect` uses screen absolute logical coordinates, origin at top-left, x to the right, y downward. Width and height are pixel counts. It must lie completely inside the screen, with `y>=24` and non-zero width and height.
- Each layer's `x,y` is **region-local coordinates**, signed 16-bit integers. It can lie partly outside the region and is clipped when displayed.
- `anchor` defaults to `tl`: top-left anchor. `center`: center anchor. `bc`: bottom-center anchor. After scaling, width `W`, height `H`:
  - tl: top-left `(x,y)`;
  - center: top-left `(x-floor(W/2),y-floor(H/2))`;
  - bc: top-left `(x-floor(W/2),y-H)`.
- `scale` defaults to 1, nearest-neighbor integer scaling. `asset` is `packId:assetId`.
- `background` is an RGB565 integer from 0 to 65535, default black, filling the leased region. For an image background, put background material in the first `layers` layer. Later pets and props overlay back to front in array order.
- alpha is **straight alpha**, 0 completely transparent, 255 opaque. Each RGB565 channel blends with `floor((foreground*alpha + background*(255-alpha) + 127)/255)`.
- `frame` defaults to 0 and must be a valid frame inside the material. `play` defaults to false. `loop` defaults to true. Playback starts from `frame` and advances by the material `frameMs`, taking modulo when looping and stopping at the last frame when not looping.
- Each `config.apply` restarts the current animation from the saved configuration. Drawing strips freeze the timestamp at the start of the whole frame, avoiding different strips of the same frame using different animation frames. Local animation does not depend on Core per-frame RPC. Layer changes may still take effect before the frame being drawn ends.

## Binary material format (v1)

There is no ZIP, external image decoder, path, script, download URL, or executable code. The pack stores only indexed-color material. **Multi-byte integers are all little-endian**, and trailing garbage or truncation is forbidden.

`ESP1` pack:

```
4 bytes  magic ASCII "ESP1"
u8       assetCount (1..4)
repeat assetCount:
  u8       idLength (1..24)
  bytes    ASCII assetId (no duplicate names inside the pack)
  u16 LE   assetLength
  bytes    ESI1 material (exact assetLength)
```

`ESI1` material:

```
4 bytes  magic ASCII "ESI1"
u8       width (1..96)
u8       height (1..96)
u8       frameCount (1..8)
u8       paletteCount (1..16)
u16 LE   frameMs (50..2000, must be valid even for a static image)
repeat paletteCount:
  u16 LE   RGB565 color
  u8       straight alpha (0..255)
bytes    frameCount * width * height u8 palette indexes
```

Each frame is stored row by row, top to bottom first, left to right first. Each index must be less than paletteCount. All frames share the same palette, size, and frame interval. SHA-256 covers the whole ESP1 pack, including header and IDs.

## Local input and integration

Layers with a target hit-test front to back, and transparent pixels do not respond. `SceneService.touch` returns the local target. Firmware calls the corresponding action, and pet/treat in the example advance animation frames locally. System exit has local priority.

The device application uses `SceneService::new(width, height, reserved_top, touch).with_storage(storage)`, connects the native `edge.scene` Call to `SceneService.call`, and connects display strips to `paint_strip`. The current ESP32 and simulator use a 320x240 screen and a 24 pixel system bar. Other devices can use their own display protocol.

`com.operit.edge_pixel_pet` provides inspect, apply_configuration, and clear_configuration to configure this native service.
