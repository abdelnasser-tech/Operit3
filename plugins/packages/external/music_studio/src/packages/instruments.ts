/* METADATA
{
    "api_version": "2.0.0",
  "name": "music_instruments",
  "display_name": {
    "zh": "合成器与音色",
    "en": "Synth and Sounds"
  },
  "description": {
    "zh": "Operit音乐工作台：合成器与音色。先 music_project.get/catalog 获取当前模型与限制。修改必须带 projectId 和 revision，默认仅作用于当前工程；播放命令不在后台创建音频设备。",
    "en": "AI-first synthesis studio. Query project and catalog before editing. Writes require projectId and revision."
  },
  "tools": [
    {
      "name": "catalog",
      "description": "Return native synth presets. spectral dual oscillator/harmonic waveform, fm dual operator, ensemble synthesized instruments, drums electronic drums, atmosphere stereo ambience; no sample files.",
      "parameters": []
    },
    {
      "name": "preset",
      "description": "Switch instrument preset and reset synth parameters, keeping notes and effects.",
      "parameters": [
        {
          "name": "projectId",
          "type": "string",
          "required": true,
          "description": "Current project ID returned by get"
        },
        {
          "name": "revision",
          "type": "number",
          "required": true,
          "description": "Latest revision returned by get; on conflict, call get again and reapply the intent"
        },
        {
          "name": "trackId",
          "type": "string",
          "required": true,
          "description": "Track ID"
        },
        {
          "name": "preset",
          "type": "string",
          "required": true,
          "description": "Preset ID"
        }
      ]
    },
    {
      "name": "design",
      "description": "Edit synth JSON: engine (spectral/fm/ensemble/drums/atmosphere), wave/waveB (sine/triangle/sawtooth/square/glass/hollow), blend (0..1), unison/unisonB (integer 1..8), detune/detuneB (0..50 cents), attack (.001..3 seconds), decay (.01..3), sustain (0..1), release (.02..3), cutoff (40..18000Hz), resonance (.1..12), fmRatio (.25..12), fmDepth (0..10), brightness (0..1), width/widthB (0..1), oscBOctave (integer -3..3), oscBSemitone (integer -12..12), oscBFine (-100..100 cents), subLevel (0..1), subOctave (integer -2..0), noiseLevel (0..1), phase/phaseRandom (0..1), haasMs (-35..35ms, positive delays R, negative delays L, 0 off), haasMix (0..1), bassMono (0..500Hz, 0 off, narrows low frequencies after effects), filterEnv (-6..6 octaves, negative opens gradually), lfoRate (0..16Hz), lfoDepth (0..3 octaves), pitchSweep (-48..48 semitones).",
      "parameters": [
        {
          "name": "projectId",
          "type": "string",
          "required": true,
          "description": "Current project ID returned by get"
        },
        {
          "name": "revision",
          "type": "number",
          "required": true,
          "description": "Latest revision returned by get; on conflict, call get again and reapply the intent"
        },
        {
          "name": "trackId",
          "type": "string",
          "required": true,
          "description": "Track ID"
        },
        {
          "name": "patch",
          "type": "string",
          "required": true,
          "description": "Partial synth parameters JSON"
        }
      ]
    }
  ]
}
*/
import {call,batch,json} from "./client";

/** 返回原生合成器预置。spectral双振荡器/谐波波形、fm双算子、ensemble合成乐器、drums电子鼓、atmosphere立体声环境；无采样文件。 */
export async function catalog(): Promise<unknown> { return call({action:"catalog"}); }

/** 切换乐器预置并重置合成参数，保留音符和效果器。 */
export async function preset(p: { projectId: string; revision: number; trackId: string; preset: string }): Promise<unknown> { return batch(p,[{type:"track.preset",trackId:p.trackId,preset:p.preset}]); }

/** 修改 synth JSON：engine(spectral/fm/ensemble/drums/atmosphere),wave/waveB(sine/triangle/sawtooth/square/glass/hollow),blend(0..1),unison/unisonB(整数1..8),detune/detuneB(0..50音分),attack(.001..3秒),decay(.01..3),sustain(0..1),release(.02..3),cutoff(40..18000Hz),resonance(.1..12),fmRatio(.25..12),fmDepth(0..10),brightness(0..1),width/widthB(0..1),oscBOctave(整数-3..3),oscBSemitone(整数-12..12),oscBFine(-100..100音分),subLevel(0..1),subOctave(整数-2..0),noiseLevel(0..1),phase/phaseRandom(0..1),haasMs(-35..35ms，正延迟R/负延迟L/0关闭),haasMix(0..1),bassMono(0..500Hz，0关闭，效果器后低频收窄),filterEnv(-6..6八度，负值渐开),lfoRate(0..16Hz),lfoDepth(0..3八度),pitchSweep(-48..48半音)。 */
export async function design(p: { projectId: string; revision: number; trackId: string; patch: string }): Promise<unknown> { return batch(p,[{type:"synth.set",trackId:p.trackId,patch:json(p.patch)}]); }
