import { type Synth, type Preset, type Track, type Effect, COLORS, uid, copy } from "./model";
const base: Synth = { engine: "spectral", wave: "sawtooth", waveB: "triangle", blend: 0.25, detune: 12, unison: 2, attack: 0.008, decay: 0.22, sustain: 0.6, release: 0.3, cutoff: 6500, resonance: 0.7, fmRatio: 2, fmDepth: 2, brightness: 0.65, width: 0.65, filterEnv: 0, lfoRate: 0, lfoDepth: 0, pitchSweep: 0, unisonB: 2, detuneB: 10.44, widthB: 0.65, oscBOctave: 0, oscBSemitone: 0, oscBFine: 3, subLevel: 0, subOctave: -1, noiseLevel: 0, phase: 0, phaseRandom: 1, haasMs: 0, haasMix: 1, bassMono: 0 };
function preset(id: string, name: string, category: string, description: string, options: Partial<Synth>): Preset {
  const a = { ...base, ...options };
  return { id, name, category, description, synth: { ...a,
    unisonB: options.unisonB ?? a.unison, detuneB: options.detuneB ?? a.detune * .87,
    widthB: options.widthB ?? a.width, oscBOctave: options.oscBOctave ?? (a.engine === "ensemble" ? 1 : 0),
    oscBFine: options.oscBFine ?? (a.detune > 0 ? 3 : 0) } };
}
/** Original oscillator patches. No bundled recordings, SoundFonts, or third-party presets. */
export const PRESETS: Preset[] = [
  preset("thick-reese", "Reese / Thick Bass Stack", "Bass", "Independent dual saw stack + centered sub + narrowed low end", { wave: "sawtooth", waveB: "sawtooth", blend: .45, unison: 5, unisonB: 4, detune: 22, detuneB: 15, width: .8, widthB: .65, oscBFine: -7, subLevel: .45, phaseRandom: .6, bassMono: 150, cutoff: 1600, attack: .005, decay: .25, sustain: .75, release: .14 }),
  preset("haas-bass", "Haas / Wide Mid Bass", "Bass", "12ms delay on the right, mono sub; check phase when folded to mono", { wave: "sawtooth", waveB: "square", blend: .28, unison: 3, unisonB: 2, detune: 14, detuneB: 8, subLevel: .4, bassMono: 180, haasMs: 12, haasMix: 1, cutoff: 2400, attack: .004, sustain: .65, release: .12 }),
  preset("neon-lead", "Neon / Neon Lead", "Lead", "Dual oscillator detuned lead", { wave: "sawtooth", waveB: "square", cutoff: 4200, sustain: 0.4 }),
  preset("glass-pluck", "Glass / Glass Pluck", "Keys", "Additive harmonics + short envelope", { wave: "glass", waveB: "sine", attack: 0.002, decay: 0.38, sustain: 0.05, release: 0.22, unison: 1 }),
  preset("acid-bass", "Acid / Acid Bass", "Bass", "Resonant lowpass saw bass", { wave: "sawtooth", waveB: "square", cutoff: 750, resonance: 5, attack: 0.003, decay: 0.18, sustain: 0.2, release: 0.09, unison: 1 }),
  preset("sub-bass", "Sub / Deep Dive", "Bass", "Sine + triangle low end", { wave: "sine", waveB: "triangle", blend: 0.16, cutoff: 900, attack: 0.005, decay: 0.15, sustain: 0.85, release: 0.1, unison: 1 }),
  preset("reese-bass", "Reese / Twin", "Bass", "Detuned saw bass", { cutoff: 1100, detune: 20, unison: 3, release: 0.14 }),
  preset("aurora-pad", "Aurora / Aurora Texture", "Texture", "Slow attack, wide synth texture", { wave: "hollow", waveB: "sawtooth", blend: 0.22, attack: 0.8, decay: 0.7, sustain: 0.65, release: 1.7, cutoff: 2600, detune: 18, unison: 3 }),
  preset("cloud-pad", "Cloud / Cloud Layer", "Texture", "Soft sine stack", { engine: "ensemble", wave: "sine", waveB: "triangle", attack: 1.1, release: 2.2, cutoff: 1800, unison: 3 }),
  preset("string-ensemble", "Strings / String Ensemble", "Ensemble", "Pure oscillator string simulation, not sampled real instruments", { engine: "ensemble", wave: "sawtooth", waveB: "triangle", attack: 0.3, release: 0.8, cutoff: 3300, detune: 9, unison: 3 }),
  preset("brass-ensemble", "Brass / Brass Ensemble", "Ensemble", "Subtractive brass color", { engine: "ensemble", wave: "square", waveB: "sawtooth", attack: 0.08, decay: 0.25, release: 0.24, cutoff: 2000, unison: 2 }),
  preset("organ", "Organ / Organ", "Keys", "Hollow harmonic organ", { wave: "hollow", waveB: "sine", unison: 1, attack: 0.008, decay: 0.05, sustain: 0.9, release: 0.06, cutoff: 8500 }),
  preset("fm-keys", "FM / Electric Piano", "Keys", "Dual operator FM electric piano tone", { engine: "fm", wave: "sine", unison: 1, attack: 0.002, decay: 0.9, sustain: 0.12, release: 0.5, fmRatio: 1, fmDepth: 2.4, cutoff: 9000 }),
  preset("fm-bell", "Bell / Star Bell", "Keys", "Non-integer ratio metallic bell", { engine: "fm", unison: 1, attack: 0.002, decay: 1.1, sustain: 0.02, release: 1.1, fmRatio: 3.5, fmDepth: 4, cutoff: 12000 }),
  preset("fm-bass", "FM / Bouncy Bass", "Bass", "FM short bass", { engine: "fm", unison: 1, attack: 0.003, decay: 0.22, sustain: 0.12, release: 0.08, fmRatio: 2, fmDepth: 3, cutoff: 2000 }),
  preset("soft-pluck", "Pluck / Wooden Pluck", "Keys", "Triangle short envelope pluck", { wave: "triangle", waveB: "sine", unison: 1, attack: 0.002, decay: 0.28, sustain: 0.02, release: 0.18, cutoff: 3600 }),
  preset("drift-texture", "Drift / Drift", "Texture", "Wide detuned hollow texture", { engine: "ensemble", wave: "hollow", waveB: "glass", unison: 4, detune: 30, attack: 1.2, sustain: 0.5, release: 2, cutoff: 4000 }),
  preset("eclipse-chords", "Eclipse / Supersaw Chords", "Chords", "Wide stereo multi-saw, melodic dubstep chord body", { wave: "sawtooth", waveB: "sawtooth", blend: 0.38, unison: 3, detune: 18, width: 0.95, attack: 0.015, decay: 0.28, sustain: 0.68, release: 0.26, cutoff: 6200, filterEnv: 0.7, resonance: 0.65 }),
  preset("halo-chords", "Halo / Ethereal Harmony Layer", "Chords", "High octave overtone layer, good for add9 and suspended chords", { wave: "hollow", waveB: "triangle", blend: 0.4, unison: 2, detune: 9, width: 0.8, attack: 0.045, decay: 0.4, sustain: 0.55, release: 0.5, cutoff: 4800 }),
  preset("comet-lead", "Comet / Comet Lead Melody", "Lead", "Bright wide lead with subtle filter wobble", { wave: "sawtooth", waveB: "square", blend: 0.16, unison: 2, detune: 9, width: 0.55, attack: 0.012, decay: 0.3, sustain: 0.66, release: 0.19, cutoff: 5700, lfoRate: 5, lfoDepth: 0.05 }),
  preset("prism-arp", "Prism / Prism Arpeggio", "Keys", "Short bright trance arpeggio", { wave: "sawtooth", waveB: "glass", blend: 0.4, unison: 1, attack: 0.003, decay: 0.16, sustain: 0.08, release: 0.13, cutoff: 2200, filterEnv: 2.2, resonance: 1.2 }),
  preset("titan-sub", "Titan / Mono Low End", "Bass", "Undetuned centered sine with weak triangle harmonics for low-end compatibility", { wave: "sine", waveB: "triangle", blend: 0.13, unison: 1, detune: 0, width: 0, attack: 0.008, decay: 0.07, sustain: 0.94, release: 0.08, cutoff: 220 }),
  preset("fault-bass", "Fault / Fault Growl", "Bass", "FM + lowpass modulation, accent-style dubstep hits", { engine: "fm", unison: 1, attack: 0.007, decay: 0.34, sustain: 0.45, release: 0.09, cutoff: 700, resonance: 2.2, fmRatio: 1, fmDepth: 4.5, filterEnv: 2, lfoRate: 6.25, lfoDepth: 1.4, width: 0 }),
  preset("horizon-reese", "Horizon / Wide Bass Layer", "Bass", "Upper low-mid detune, pair with a centered sub split by frequency", { wave: "sawtooth", waveB: "square", blend: 0.24, unison: 2, detune: 14, width: 0.45, attack: 0.009, decay: 0.12, sustain: 0.6, release: 0.1, cutoff: 1200, filterEnv: 0.8 }),
  preset("aether-air", "Aether / Air and Wind", "Texture", "Three-band resonant airflow, slow drift and tuned harmonics, no recorded material", { engine: "atmosphere", noiseLevel: .7, blend: .12, unison: 1, attack: 1.8, decay: 1.2, sustain: 0.5, release: 2.3, cutoff: 2800, resonance: 0.6, brightness: 0.5, width: 0.9, lfoRate: 0.17, lfoDepth: 0.45 }),
  preset("ascension-riser", "Ascension / Liftoff", "Texture", "Split-band airflow opening up with rising harmonics, for build-ups", { engine: "atmosphere", noiseLevel: .9, blend: .15, unison: 1, attack: 3, decay: 0.2, sustain: 0.9, release: 0.2, cutoff: 11000, filterEnv: -6, pitchSweep: 24, brightness: 0.9, width: 1 }),
  preset("afterglow-pad", "Afterglow / Afterglow String Curtain", "Texture", "Slow envelope warm saw strings with slow filter drift", { engine: "ensemble", wave: "sawtooth", waveB: "hollow", blend: 0.35, unison: 2, detune: 7, width: 0.9, attack: 0.9, decay: 0.9, sustain: 0.65, release: 1.8, cutoff: 1900, lfoRate: 0.12, lfoDepth: 0.18 }),
  preset("starlight-bell", "Starlight / Stardust", "Keys", "Crisp FM star bell, good for answering melodies", { engine: "fm", unison: 1, attack: 0.002, decay: 0.65, sustain: 0.035, release: 0.8, cutoff: 9000, fmRatio: 2, fmDepth: 1.8 }),
  preset("cinematic-kit", "Impact / Cinematic Percussion", "Drums", "Drums, toms, noise impacts and metallic cymbals", { engine: "drums", unison: 1, decay: 0.27, brightness: 0.68, release: 0.12 }),
  preset("analog-kit", "Circuit / Analog Drum Kit", "Drums", "GM: kick, snare, clap, hi-hat, six toms, cymbals such as 49/57, 56 cowbell, 60/61 bongos, 62-64 congas", { engine: "drums", unison: 1, attack: 0.001, decay: 0.18, sustain: 0, release: 0.05 }),
  preset("tight-kit", "Tight / Tight Drum Kit", "Drums", "Short electronic drums", { engine: "drums", brightness: 0.85, unison: 1, decay: 0.1, release: 0.04 }),
  preset("deep-kit", "Deep / Deep Drums", "Drums", "Long-tail low electronic drums", { engine: "drums", brightness: 0.4, unison: 1, decay: 0.4, release: 0.1 }),
];
export const EFFECTS: Record<string, { name: string; defaults: Record<string, number>; ranges: Record<string, [number, number]> }> = {
  eq: { name: "Three-band EQ", defaults: { low: 0, mid: 0, high: 0 }, ranges: { low: [-18, 18], mid: [-18, 18], high: [-18, 18] } },
  filter: { name: "Resonant filter", defaults: { cutoff: 4000, resonance: 1 }, ranges: { cutoff: [40, 18000], resonance: [0.1, 12] } },
  drive: { name: "Soft saturation", defaults: { amount: 3 }, ranges: { amount: [1, 30] } },
  chorus: { name: "Stereo chorus", defaults: { rate: 0.8, depth: 0.003 }, ranges: { rate: [0.1, 5], depth: [0.001, 0.01] } },
  delay: { name: "Stereo beat delay", defaults: { beats: 0.75, feedback: 0.3, pingPong: 0 }, ranges: { beats: [0.125, 2], feedback: [0, 0.75], pingPong: [0, 1] } },
  reverb: { name: "Algorithmic space", defaults: { seconds: 1.5, decay: 2.5 }, ranges: { seconds: [0.1, 3], decay: [1, 6] } },
  compressor: { name: "Dynamics compression", defaults: { threshold: -20, ratio: 4, attack: 0.015, release: 0.2 }, ranges: { threshold: [-60, 0], ratio: [1, 20], attack: [0.001, 0.2], release: [0.02, 1] } },
};
export function makeEffect(type: string): Effect {
  if (!EFFECTS[type]) throw new Error(`Unknown effect: ${type}`);
  return { id: uid("fx"), type: type as Effect["type"], enabled: true, mix: ["reverb", "delay", "chorus"].includes(type) ? 0.2 : 1, params: { ...EFFECTS[type].defaults } };
}
export function makeTrack(presetId: string, index = 0): Track {
  const p = PRESETS.find(p => p.id === presetId); if (!p) throw new Error(`Unknown preset: ${presetId}`);
  return { id: uid("track"), name: p.name, color: COLORS[index % COLORS.length], preset: p.id, synth: copy(p.synth), notes: [], effects: [], gain: 0.65, pan: 0, mute: false, solo: false, automation: [] };
}
