# Built-in MIDI Demos

Music Studio is now at `plugins/packages/external/music_studio`. Plugin ID `com.operit.music_studio`, public API path `src/api.ts`, and the persistent project format stay unchanged.

## Source and content

The user provided the following two files locally on 2026-11-17. File names and SHA-256 are recorded here to verify source. The arranger and license scope are not inferred.

| Template ID | Original file name | SHA-256 |
| --- | --- | --- |
| `the-world-revolving` | `THE_WORLD_REVOLVING_[Jevil's_Battle_Theme]_-_DELTARUNE.mid` | `b367d0aefa0e3db28bff208e6ccc41fe5d775d3ffc7b327c1775b5a9485626b6` |
| `field-of-hopes-and-dreams` | `The_Field_of_Hopes_and_Dreams_(Deltarune).mid` | 4dfc69b6d3c17d453205dfa54252bff44cdffe5d671bf92c2d4329ce6a492ed3 |

The first has 19 note tracks, 11,410 notes, 160 bars, 2/4, exact tempo `60000000 / 631580` BPM, 202.1056 seconds. The second has 16 of 17 original tracks containing notes, 5,275 notes, 168 bars, 2/4, exact tempo `60000000 / 480001` BPM. The source MIDI is 161.268335975 seconds, and the project pads the final incomplete bar blank.

The former file containing only the POWER drum track is no longer packaged. The four old built-in tracks have also been removed. Projects already saved to the user database are not deleted or overwritten by the upgrade.

## Conversion rules

- `npm run build:demo` uses `scripts/import-demo-midi.mjs` to read the two original files and generate `src/shared/templates/midi-data.ts`. The build does not depend on network or a third-party MIDI library.
- It reads PPQ, original time signature, exact tempo, Note On/Off, running status, MIDI port, Program Change, static volume/pan, and CC64 pedal. Note On velocity 0 is handled as Note Off. Overlapping same notes pair first-in first-out.
- It keeps all notes' MIDI pitch, start tick, velocity, and track ownership. Pedal extension converts to note duration. The second track has zero-duration events, converted to a minimum 0.01 beats. Original files in the data source are not modified.
- It keeps original tracks containing notes, and empty tracks do not generate empty workbench channels. The drum channel maps to a simulated drum kit. Melody maps by GM category to synthesized sounds such as electric piano, glockenspiel, wooden pluck, organ, strings, brass, and lead. When the source file has no track name, the instrument name is used. Sounds and mix are synthesized approximations and do not guarantee restoring the original sound source.
- The current two files have fixed tempo and fixed 2/4 time. The converter rejects later introduced variable-tempo or variable-meter demos, avoiding silently losing time information. It is a build-time demo conversion tool and does not yet provide users an arbitrary MIDI upload import entry.
- Every 16 bars it provides a neutral `MIDI - bar range` navigation block. It does not invent musical forms such as Intro or Drop.
- Projects support 256 bars, 16,000 notes per project, and 6,000 notes per track. The WAV music part limit is 240 seconds, plus a 3.2 second effect tail. The JSON import limit is 8 MB, ensuring a complete demo can be exported and re-imported.

## Percussion sounds

The drum engine distinguishes kick drum, snare, hi-hat, six tom grades, cymbals, cowbell, bongo, and conga by GM pitch. Crash 2 (57) used by the first track belongs to noise cymbals. The second track's bongo (60/61) and conga (63/64) use their own fixed-tuned short membrane vibration. They no longer fall into the tom fallback sound with obvious pitch glide. Unsupported percussion uses short noise, avoiding generating a falling tone from nothing. Kick drum and toms keep their own short pitch transients.

## Use

On first install, the first track opens by default. The top project menu "New demo project" directly lists the two tracks. The sound library "Project Templates" can also create either demo. When the AI calls `music_project.create`, it passes the corresponding template ID. Without passing template, it still creates a blank project. Users opening an old project need to actively create a new demo. The upgrade does not replace current creation.

Build packaging cleans old JS output corresponding to deleted source files, avoiding old tracks remaining in the installation package. The original MIDI ships with the plugin, and hashes can be checked. Browser local data and host PluginConfig data are independent of each other.

## User mix

On 2026-11-17, the user's locally saved The Field of Hopes and Dreams mix was incorporated into the default demo. Each track's volume, saxophone synthesis parameters, effect toggles, and parameters are stored by `field-mix.ts`, and notes keep reading the original MIDI. The user's added empty Haas bass track is kept, so a new project has 17 tracks and 5,275 notes in total. Audition solo state is off in the demo, and the whole arrangement plays normally. The user's original project stays unchanged. A new demo deep-copies parameters, and later editing does not pollute other new projects.
