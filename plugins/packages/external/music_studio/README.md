# Operit Music Studio

An AI-first external plugin. TypeScript plus self-contained HTML/WebView. Audio is synthesized by fixed-memory C/WebAssembly DSP, and Web Audio AudioWorklet handles real-time output. It contains no recorded samples, SoundFont, online generation service, or runtime CDN.

## Interface and operation

0.1.4 keeps the same warm white, charcoal black, and terracotta orange palette as Maintenance Control Center. The main interface centers on the arrangement timeline. At the top you can open the sound library, AI arrangement notes, and the master console. The bottom continuously shows playback, loop, tempo, and position. Tracks are distinguished by low-saturation colors, and display colors do not rewrite existing project color data.

Music Studio reads and subscribes to light/dark mode through the host `ctx.Theme`. Inside the app the host setting wins; standalone browser preview follows the system appearance. Switching updates the timeline, piano roll, menus, synthesizer, and audition keyboard immediately, without reloading the page, modifying the project, or interrupting current editing. Dark mode uses warm charcoal gray and terracotta orange.

Click an instrument in a track to open the grouped sound panel. The bottom piano keys can audition independently. Click a section to enter the piano roll or drum step sequencer. Wide screens place instruments and the arrangement area side by side. Phones and tablets switch to a full instrument page, and the back button returns to arrangement. The sound library and master console fill the workspace on phones, and the playback bar is always visible. Fonts use system fallback and do not depend on online fonts or a CDN.

## Built-in MIDI demos

Only the user's two most recently provided MIDI files are kept. The original files are stored as-is in `resources/midi/` and converted to offline project data at compile time.

| Track | Note tracks | Notes | Original time signature / tempo | Full duration |
| --- | ---: | ---: | --- | ---: |
| THE WORLD REVOLVING | 19 | 11,410 | 2/4, about 95 BPM | 202.106 seconds |
| The Field of Hopes and Dreams | 16 | 5,275 | 2/4, about 125 BPM | 161.268 seconds |

Pitch, start, and velocity of all melody, accompaniment, and drum tracks are kept. Pedal is converted to extended note durations. Zero-duration notes use the editor minimum of 0.01 beats. The interface approximates the original MIDI instruments with Music Studio synthesized sounds. See [MIDI import notes](docs/MIDI_DEMO.md).

On first open, THE WORLD REVOLVING is created by default. Existing users can choose either track from the top project menu's "New demo project", or use "Sound Library, then Project Templates". The old four built-in demos and old song documents have been removed. Personally saved projects are kept. The plugin ID and data format stay compatible.

## Install and develop

Building needs LLVM `clang` and `wasm-ld`, both on PATH. The DSP build script calls tools uniformly through PATH. On Windows, after installing LLVM, add its `bin` directory to the user PATH and reopen the terminal. For example, if the local install directory is `C:\Program Files\LLVM\bin`:

```powershell
$env:Path = "C:\Program Files\LLVM\bin;$env:Path"
clang --version
wasm-ld --version
```

`sync_plugin_packages.py` uses Corepack/pnpm to install lockfile-specified dependencies before packaging. For manual development, run in this directory:

```sh
npm ci
npm run pack:toolpkg
# Build in the plugins/packages/external/music_studio directory
# Import dist/music_studio.toolpkg and enable the plugin
npm run preview
# Preview at the localhost address given in the terminal
```

Host entry: "Music Studio" in the sidebar plugins / toolbox. The first click on play unlocks audio. Web preview saves to browser IndexedDB (old localStorage projects migrate after the first successful save). Host mode saves to PluginConfig, managed uniformly by the main runtime. The two data sets are not mixed.

```sh
npm run typecheck
npm test             # DSP tests use resources/dsp/studio.wasm. After changing C, run npm run build:dsp first
npm run test:browser  # Needs local Google Chrome. Run npm run build first
```

If the local audio driver cannot initialize AudioWorklet, explicitly use `MUSIC_STUDIO_SKIP_LIVE=1 npm run test:browser` to skip only the live playback check. This cannot count as live playback acceptance passing.

Browser tests check six viewports, object entry / right inspector / section edit page switching and range protection, uninterrupted playback, section seek, loop boundaries, real L/R levels, and the full offline WAV duration, voice count, peak, and effective signal in each section. Tests generate `.test-output/midi-demo.wav` and analysis JSON (not packaged, not committed). These are automated checks and do not mean Android/iOS real-device performance or subjective listening has been accepted.

## Features

- 5 synthesis engines: dual oscillator/harmonic waveform, FM, synthesized instrument layers, procedural drum machine, stereo ambient noise. 32 original presets.
- 7 effect types: three-band EQ, low-pass, overdrive, stereo Chorus, beat/ping-pong Delay, procedurally generated stereo reverb, compression.
- Dual oscillator A/B independent waveforms, 1 to 8 voices, detune and stereo width. B octave/semitone/cent tuning, fixed/random start phase.
- Centered sine Sub (0/-1/-2 octaves), noise layer, ADSR, real resonant low-pass, filter envelope/octave LFO, pitch glide.
- Haas single-side delay (-35..35 ms) and dry/wet ratio. Post-effect M/S low-frequency narrowing (0..500 Hz, 12 dB/oct side signal high-pass). Track volume, pan, mute/solo.
- New "Reese / thick bass layer" and "Haas / wide mid-bass" presets. Existing projects automatically gain the new parameters, with Sub, noise, Haas, and low-frequency narrowing off by default, without overwriting user notes.
- Per-track level / pan / cutoff automation. The example compiles kick drum positions into a volume ducking envelope. It is **not a general external sidechain input detector**.
- Timeline, piano roll, drum step sequencer, bus limiter, real two-channel levels and spectrum, metronome, project JSON, and PCM16 stereo WAV export.
- 7 AI subpackages, 32 tools, supporting atomic arrangement transactions, version conflict checks, and undo/redo. See [AI interface](docs/AI_TOOLS.md).

By default only the arrangement timeline is shown. **The bottom keeps only playback, tempo, and metronome**, with no longer five resident editor tabs.

### Object-driven editing layout

- Click the instrument button under a track name: wide screens open the right device inspector (instrument/effect chain); tablets and phones enter an independent device page. A track's FX button opens the effect chain directly.
- Click a section block on the timeline: opens that section's full piano roll work page, with the title showing track and bar range. Phones show 1 bar by default and can switch 1/2/4/8 bar zoom. Drum sections can switch between piano roll and drum step sequencer.
- Back / close / Escape restores arrangement and the original scroll position. Selecting a device or section does not seek or pause playback.
- Sections are automatically grouped from current notes, song passages, and blank bars. This is **not a new persistent Clip data model**, and independent Clip dragging, copying, or stretching is not implemented. Old projects need no conversion.
- Double-clicking track blank space or an empty track's "New section" opens a blank edit window. Adding notes forms a section block. An empty window with no notes written is not saved as a persistent empty Clip.
- Piano roll, drum step sequencer, and "Fill current window" modify only notes in the selected range. Generation operations can be undone and no longer replace the whole track.
- The top bar provides Sound Library, Master, and AI. Project settings and import/export are in the project menu. Phone side panels fill the workspace instead of stacking layer by layer from the bottom.

Only the timeline or the current panel scrolls internally. Multiple full-page columns are not stacked.

### Synthesizer tuning

The "Synthesizer" page directly shows OSC A/B waveforms and layer controls, no longer hiding key oscillator parameters in a collapsed panel. A uses `unison/detune/width`, B uses `unisonB/detuneB/widthB`. `blend` is the B proportion. Sub and noise are independent of this mix. FM is still two-operator and does not use the dual oscillator voice parameters.

A positive Haas delay delays the right channel; negative delays the left channel. `haasMs=0` or `haasMix=0` bypasses. Low-frequency narrowing sits after insert effects and Haas, before track pan, and attenuates low-frequency side signal. It is **not brick-wall complete mono**. Haas mono fold-down may change timbre, so compare by listening. More voices mean more CPU cost, and the simultaneous note limit is still 64.

### Ambient texture engine

`atmosphere` shapes airflow with three wide resonant bandpasses, with two slow modulations drifting continuously. It is not simple white noise plus a sine wave, and not a field recording.

- `brightness` changes both resonance center and high-frequency proportion. `noiseLevel` controls airflow amount, and 0 can turn airflow off.
- `blend` in the ambient engine is the harmonic proportion. Harmonics use only integer overtones of the current pitch with Nyquist fade-out. It does not use OSC B mix semantics.
- `width` controls the width of independent mid/side airflow, 0 is centered, and noise gain is compensated when expanded. It does not depend on Haas delay. Later stereo effects can still re-widen the sound.
- Each voice uses independent random state, and divider coefficients interpolate by the voice sample clock. Brightness, airflow amount, harmonic amount, and width smooth in real time.
- Ambient parameters saved in old projects are not automatically overwritten. When the old parameter `noiseLevel=0`, airflow can be turned on from the AIR panel, or reselect the Aether preset.

### DSP sound quality and layering

- Dual oscillators each support 1 to 8 voices. Triangle wave uses 8 odd harmonics. Harmonics of triangle/Glass/Hollow fade out near the Nyquist frequency, and over-limit harmonics no longer fold back. Sawtooth/square continue using PolyBLEP. Oversampling of the whole effect chain is not implemented.
- Detune uses a symmetric, center-weighted distribution. In-phase layers with zero detune and zero random phase compensate gain by voice count; other layers compensate by square root. More voices do not equal better timbre and also increase CPU cost.
- Synthesized voice filter envelope/LFO updates by note sample clock, computing target coefficients every 16 samples and interpolating. Output no longer depends on the caller's audio block size. Attack uses a smooth curve and release uses a quadratic decay curve.
- The above are quality improvements to an original subtractive/harmonic synthesizer, not a commercial wavetable synthesizer replica. Effect oversampling, complex wavetable morphing, and real instrument samples are still not implemented. Whether a timbre fits must be judged by actual listening; tests do not replace subjective listening.

## Project layout

```text
manifest.json          ToolPkg registration, subpackages, and resource declarations
src/main.ts            Plugin entry, IPC, and navigation
src/api.ts             Public API
src/service.ts         Single persistent state, transactions, command receipts
src/host-service.ts    PluginConfig adapter
src/packages/          7 groups of AI tools and IPC client
src/shared/            Model, validation, sounds, automation, arrangement, and templates
src/ui/screen.ts       Host WebView bridge
web/audio/             Shared real-time/offline synthesizer and effects
web/ui/                DAW layout and Canvas drawing
web/app.ts             Interaction, sync, playback, and export
scripts/               Build, package, preview
resources/             Self-contained HTML and declarations
dist/                  Compiled JS and .toolpkg (archive not committed)
tests/                 Model, service, audio, and responsive tests
docs/                  AI interface and example arrangement notes
```

## Boundaries and performance

- 24 tracks, at most 6000 notes per track, at most 16000 notes per project, 6 effects per track, 64 concurrent note voices (unison internal oscillators counted separately), 256 bars, 30 projects.
- JSON project import limit 8 MB. A formatted export of the full demo can be re-imported.
- WAV music part at most 240 seconds, plus a fixed extra 3.2 second tail. Long feedback delay/reverb may exceed the tail window and is not automatically extended without limit. 44.1 kHz / two channels / PCM16.
- Real time is scheduled by AudioWorklet in blocks calling WASM. It pauses in the background and does not keep playing after the WebView closes. The host must support AudioWorklet and WebAssembly in a secure context.
- Offline rendering reuses the same WASM DSP and scheduler in a Worker and does not create per-note audio nodes. Time depends on the device. It is not real-time recording.
- DSP uses fixed 48 MiB WASM memory, including the synthesizer and seven effect types. JS handles interface and scheduling. VST/AU hosting, Kontakt sample compatibility, commercial Serum sound loading, audio recording, MIDI hardware, and mastering loudness certification are not implemented.
- Sounds are original simplified designs, not complete replicas of commercial synthesizers. No third-party melodies, presets, or audio material.

### File export

Projects and WAV both call the host `ctx.saveFile` system Save As window and save the actual file after a directory is chosen. The public API supports `content` (UTF-8) or `contentBase64` (binary); exactly one must be chosen. The host first decodes to raw bytes, then hands them to the cross-platform file picker. Cancellation, host exceptions, and empty responses do not report save success. Standalone browser preview still uses browser download. The new binary export requires updating the host app at the same time; replacing only the plugin is not enough to fill in an old host's API.
