# Big Fat Fish Desktop Pet

A DeepSeek community fan-work "Whale Girl - Big Fat Fish" floating window plugin. Not an official product.

Open "Big Fat Fish Desktop Pet" in the toolbox and view the platform scope. On platforms needing authorization, first click to request permission, refresh status after authorization returns, then click "Save and open / Apply settings".

- Five groups of actual action material: idle blink and head turn, energetic wave, holding a bowl and eating, stepping in place, and muttering at the screen. Each group is about 10 seconds with 241 source frames. The character's eyes, mouth shape, expression, and limbs change with the action.
- Single click to wave, double click to feed, drag to move, long press to play muttering. Bubbles are preset lines. No model, voice, or chat session is connected.
- The settings page can preview and replay the five action groups separately. The play animation toggle and walking display toggle also affect preview immediately.
- Independent settings page: size, animation, walking display, whole-window pass-through, restore defaults, show, hide, and close.
- Settings persist through PluginConfig. After changing size, animation, walking display, and pass-through, it saves automatically and updates the already open desktop pet, keeping the window, UI session, and current position. The size slider merges continuous edits within 80 milliseconds. Drag position belongs to the current session, and next open uses the saved default position.
- After pass-through, it can be turned off directly from the toolbox. The plugin does not implicitly request permission, does not start a background service, and does not require an API Key.
- macOS, Windows, Android, and Linux/X11 with compositor support use system floating windows. Other platforms use an in-app floating layer, with the scope explicitly shown on the settings page. In-app floating does not cross into other apps.

Transparent animation is local WebP, played by the host image decoder. DSL updates only when state switches, with no per-frame JavaScript bridge calls. Idle and stepping loop, and interaction actions play once for the material's actual duration, then return to idle. The Image `animationKey` updates when an interaction triggers, creating a new decoding stream for the animation resource, so repeated clicks can also play from the start. Unrelated redraws keep playback progress. Closing the window releases the UI session and effect timers. Dragging is handled directly by the host, using pointer screen coordinates and window position at press time as a fixed anchor and positioning by real-time screen coordinate difference, without a per-frame JS/Rust bridge.

## Material and license

Action material comes from **https://github.com/PC2005-cloud/dsh-pet**, pinned version `38ae8465cd69ba15e8c8a29e7208997a0baa3451`. Upstream allows open-source use of the material and **forbids commercial use**. The character design follows **CC BY-NC-SA 4.0**. This material is not within the upstream code's MIT license scope. For author, original files, license original text, and modification notes, see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). For external distribution, keep the original project URL, attribution, and license. Commercial release needs separate material and character design authorization.

Original transparent WebM and SHA-256 are pinned in `resources/source/`. The conversion script only does uniform cropping, scaling, near-transparent background cleanup, and encoding, keeping the actual 24 fps action. Rebuilding needs no network:

```sh
python3 -m pip install Pillow imageio-ffmpeg
python3 plugins/packages/external/deepseek_dafeiyu/tools/convert_animations.py
```

You can also install ffmpeg with `libvpx-vp9` and specify it through `--ffmpeg /path/to/ffmpeg`, without installing imageio-ffmpeg. The script validates source file digests and outputs size, frame count, and duration in `resources/animation-info.json`. When replacing source video with a different duration, sync `ACTION_DURATION_MS` in `src/main.ts`. Related tests check the actual encoded duration.

## Build

Run from the repository root:

```sh
.ci-tools/typescript/node_modules/.bin/tsc -p plugins/packages/external/deepseek_dafeiyu/tsconfig.json
node --test tools/tests/deepseek_dafeiyu.test.mjs
```

Package as `deepseek_dafeiyu.toolpkg` following the repository plugin sync flow.
