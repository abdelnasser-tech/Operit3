# AI Arrangement Interface

## Read the project first

1. `music_project.get` gets the current project, the actual `project.id` / `revision`, and track/effect/note IDs.
2. `music_project.catalog` gets sounds, effect parameter ranges, templates, synthesizer and automation ranges, and resource limits.
3. Every modification carries **projectId + revision**. After success, use the returned new revision. On conflict, get again and re-understand the modification intent. Do not blindly replay the old batch.
4. Parameters marked string, such as `patch / notes / lanes / operations / options`, must be **JSON strings**. Inner numbers and booleans still use native JSON types.

## Subpackages

| Subpackage | Tools |
| --- | --- |
| `music_project` | get, catalog, create, open, duplicate, import_project, export_project, undo, redo, delete_project |
| `music_tracks` | add, set, remove |
| `music_notes` | set, add, remove, transform |
| `music_instruments` | catalog, preset, design |
| `music_effects` | catalog, add, set, remove |
| `music_arrangement` | configure, generate_pattern, sections, automation, batch |
| `music_transport` | status, control, render_wav |

Use the METADATA in `src/packages/*.ts` as the actual parameter signature source. `music_project.create` template can be `the-world-revolving` or `field-of-hopes-and-dreams`. Without specifying, it creates a new blank project. On first install, the displayed project defaults to the user-provided complete THE WORLD REVOLVING MIDI demo.

## Time, pitch, and gain

- `start / duration / beat` are **quarter-note beats** starting from 0, not seconds or bars. In 4/4, the start of bar 17 is beat 64.
- Pitch is MIDI 0..127, velocity 0.01..1, note duration at least 0.01 beats, and notes must not cross the project end.
- `gain` is linear track gain and `pan` is -1..1. Automation level is an extra multiplier after track effects.
- Blank projects loop by default. The two MIDI demos default to complete song mode.
- Do not split each beat or note into a tool call. Use batch or a batch of notes. At most 100 operations, with whole-batch atomic validation. Failure does not save partial results.

## Example: create a sound and progressive envelope in one transaction

The `operations` passed to `music_arrangement.batch` is the serialized string of the array below. Also pass the current `projectId` / `revision`. This example requires the project to be at least 32 beats:

```json
[
  {"type":"track.add","id":"ai_arp","preset":"prism-arp","name":"AI - Ascending Prism"},
  {"type":"pattern.generate","trackId":"ai_arp","options":{"kind":"arpeggio","start":0,"bars":8,"root":62,"scale":"minor","velocity":0.65,"seed":17}},
  {"type":"effect.add","trackId":"ai_arp","effectType":"delay","mix":0.2,"params":{"beats":0.75,"feedback":0.28,"pingPong":1}},
  {"type":"automation.set","trackId":"ai_arp","lanes":[
    {"target":"cutoff","points":[{"beat":0,"value":800},{"beat":24,"value":5000},{"beat":32,"value":14000}]},
    {"target":"level","points":[{"beat":0,"value":0.3},{"beat":31,"value":1},{"beat":31.75,"value":0}]}
  ]}
]
```

`automation.set` / `music_arrangement.automation` **replaces all automation on that track**, it does not append. Passing `[]` clears it.

- At most 3 lanes, with no repeated target.
- Each lane has 1..1024 points. Beat must strictly increase and lie inside the project.
- level 0..1.5; pan -1..1 (absolute pan, overriding static pan); cutoff 40..18000 Hz.
- Adjacent points interpolate linearly. Before the first point and after the last point, the boundary value is held.
- Setting level=0 is post-effect mute. To keep a reverb tail, change the note/synthesizer envelope instead of hard muting at the later stage.
- Shortening a project must handle out-of-range notes, sections, automation, and loop in the same transaction, otherwise the whole transaction is rejected.

## Synthesis and effects

`music_instruments.design` accepts a partial synth patch. New parameters: `width` 0..1, `filterEnv` -6..6 octaves, `lfoRate` 0..16 Hz, `lfoDepth` 0..3 octaves, `pitchSweep` -48..48 semitones. When filterEnv is negative, it gradually opens with note duration. When positive, it decays from high frequency. LFO modulates voice filtering, and pitchSweep glides within the note toward the relative endpoint.

`atmosphere` is a runtime environment of three resonant airflow bands and same-tuned harmonics, not an audio file. In this engine, `noiseLevel` is airflow amount (0 off), `blend` is harmonic proportion (1 is pure harmonic), `brightness` adjusts divider position/high-frequency weight, and `width=0` centers engine output. Parameter ranges are all 0..1. `ensemble` is an approximate sound such as synthesized strings/pipes, not a sampled instrument. FM has only two operators. For low frequencies, width=0, detune=0, unison=1 are recommended, layered with wide mid-high frequencies.

The effect chain connects in array order. Delay `pingPong >= 0.5` enables left-right alternation. It is not a continuous width control. Query all specific parameters from catalog. Unknown keys error.

## Playback and export are not instant success

Tools can arrange while the interface is closed, but playback/rendering requires the WebView to be open. Play also requires the user to click play once first to complete unlocking.

After `control` / `render_wav` returns queued, poll `status` receipts. Only `done` and a real save path mean export succeeded. Modifying the project during rendering voids that command. Render commands wait at most 10 minutes, other commands 2 minutes. Device speed and page visibility affect completion time.

WAV is 44.1 kHz PCM16 two-channel, including automation and effects, without metronome. See the README for length limits and file location. Do not pass off JSON export as audio, and do not promise professional loudness or real-device performance without measurement.

## Controllable dual oscillator and Bass layers

`catalog.synthRanges` returns all ranges, and `catalog.synthIntegers` marks parameters that can only use integers.

- `wave/waveB`: sine / triangle / sawtooth / square / glass / hollow.
- A: `unison` 1..8, `detune` 0..50 ct, `width` 0..1. B: `unisonB/detuneB/widthB` same ranges, set independently.
- `blend` is the B proportion 0..1. B tuning: `oscBOctave` -3..3, `oscBSemitone` -12..12 (integer), `oscBFine` -100..100 ct.
- `phase` 0..1 cycles. `phaseRandom` 0..1, 0 is fixed start phase. A single voice is not additionally randomized.
- `subLevel/noiseLevel` 0..1, default 0. Sub is a centered sine layer, `subOctave` -2/-1/0 (relative to MIDI pitch). These three are used for spectral/ensemble/fm.
- `haasMs` -35..35 ms, positive delays R, negative delays L, 0 off. `haasMix` 0..1, 0 bypass.
- `bassMono` 0..500 Hz, 0 off. After effects and Haas, it applies a 12 dB/oct high-pass to the side signal, attenuating low-frequency stereo differences, but does not completely eliminate all side signal below the cutoff frequency.
- FM is still two-operator. A/B waveform and voice settings are used only for spectral/ensemble. drums uses decay/brightness, and atmosphere is stereo noise.

For example, thick bass: `{"wave":"sawtooth","waveB":"sawtooth","blend":0.45,"unison":5,"unisonB":4,"detune":22,"detuneB":15,"oscBFine":-7,"subLevel":0.45,"subOctave":-1,"bassMono":150}`.

For Haas, additionally set `{"haasMs":12,"haasMix":1}`, but check mono fold-down. `phaseRandom=0` can be used for fixed start phase. More voices increase computation cost and do not raise the simultaneous note limit (64).
