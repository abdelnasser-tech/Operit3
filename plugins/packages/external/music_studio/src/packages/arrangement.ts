/* METADATA
{
    "api_version": "2.0.0",
  "name": "music_arrangement",
  "display_name": {
    "zh": "编曲与生成",
    "en": "Arrangement and Generation"
  },
  "description": {
    "zh": "Operit音乐工作台：编曲与生成。先 music_project.get/catalog 获取当前模型与限制。修改必须带 projectId 和 revision，默认仅作用于当前工程；播放命令不在后台创建音频设备。",
    "en": "AI-first synthesis studio. Query project and catalog before editing. Writes require projectId and revision."
  },
  "tools": [
    {
      "name": "configure",
      "description": "Set global project parameters as JSON: name, bpm (40..240), bars (1..256), beatsPerBar (1..7), swing (0..0.65), masterGain (0..1), loop:{enabled,start,end}. Shortening a project requires handling out-of-range notes/sections in the same batch.",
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
          "name": "patch",
          "type": "string",
          "required": true,
          "description": "Project settings JSON"
        }
      ]
    },
    {
      "name": "generate_pattern",
      "description": "Generate editable notes, not an audio generation model. options:{kind:four-floor/half-time/breakbeat/bass-pulse/arpeggio/chords/texture, start:0, bars:8, root:57, scale:minor/major/dorian/pentatonic, velocity:.7, seed:1}; replaces by default, append=true appends.",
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
          "description": "Track ID; pick a drum track for drum patterns"
        },
        {
          "name": "options",
          "type": "string",
          "required": true,
          "description": "Generation parameters JSON"
        },
        {
          "name": "append",
          "type": "boolean",
          "required": false,
          "description": "Whether to append"
        }
      ]
    },
    {
      "name": "sections",
      "description": "Set display section markers as a JSON array [{name,start,length,color,id?}]; units are beats.",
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
          "name": "sections",
          "type": "string",
          "required": true,
          "description": "Sections JSON array"
        }
      ]
    },
    {
      "name": "automation",
      "description": "Replace track automation lanes with a JSON array. At most 3 lanes, target: level (0..1.5, post-gain track multiplier) / pan (-1..1, absolute pan) / cutoff (40..18000Hz). points:[{beat,value}] strictly increasing by beat, 1..1024 points each; linear interpolation. [] clears. Supports sidechain-style ducking, crescendo, filter sweeps and pan movement.",
      "parameters": [
        {
          "name": "projectId",
          "type": "string",
          "required": true,
          "description": "Current project ID"
        },
        {
          "name": "revision",
          "type": "number",
          "required": true,
          "description": "Latest revision"
        },
        {
          "name": "trackId",
          "type": "string",
          "required": true,
          "description": "Track ID"
        },
        {
          "name": "lanes",
          "type": "string",
          "required": true,
          "description": "AutomationLane[] JSON string"
        }
      ]
    },
    {
      "name": "batch",
      "description": "One atomic arrangement transaction (up to 100 operations): project.set; track.add{preset,id?,name?}; track.set/remove/preset; synth.set; notes.set/add/remove/transform; pattern.generate; effect.add/set/remove; sections.set; automation.set{trackId,lanes}. All track operations need trackId; set operations need patch (except notes.set, which uses notes). track.add may specify an ID for later reference in this batch. All values use real JSON types. Any error rolls back the whole batch; revision increases only once.",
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
          "name": "operations",
          "type": "string",
          "required": true,
          "description": "Operation[] JSON string"
        }
      ]
    }
  ]
}
*/
import {call,batch as applyBatch,json} from "./client";

/** 设置工程全局参数 JSON：name,bpm(40..240),bars(1..256),beatsPerBar(1..7),swing(0..0.65),masterGain(0..1),loop:{enabled,start,end}。缩短工程需同一batch处理越界音符/段落。 */
export async function configure(p: { projectId: string; revision: number; patch: string }): Promise<unknown> { return applyBatch(p,[{type:"project.set",patch:json(p.patch)}]); }

/** 生成可编辑音符，不是生成音频模型。options:{kind:four-floor/half-time/breakbeat/bass-pulse/arpeggio/chords/texture,start:0,bars:8,root:57,scale:minor/major/dorian/pentatonic,velocity:.7,seed:1}；默认替换，append=true追加。 */
export async function generate_pattern(p: { projectId: string; revision: number; trackId: string; options: string; append?: boolean }): Promise<unknown> { return applyBatch(p,[{type:"pattern.generate",trackId:p.trackId,options:json(p.options),append:p.append??false}]); }

/** 设置展示段落标记 JSON数组 [{name,start,length,color,id?}]；单位拍。 */
export async function sections(p: { projectId: string; revision: number; sections: string }): Promise<unknown> { return applyBatch(p,[{type:"sections.set",sections:json(p.sections)}]); }

/** 一次原子编曲事务(最多100操作)：project.set; track.add{preset,id?,name?}; track.set/remove/preset; synth.set; notes.set/add/remove/transform; pattern.generate; effect.add/set/remove; sections.set。所有轨道操作需trackId；set操作需patch(但notes.set用notes)。track.add可指定ID供本批后续引用。所有值按JSON真实类型。错误整批回滚；只增加一次revision。 */
export async function batch(p: { projectId: string; revision: number; operations: string }): Promise<unknown> { return applyBatch(p,json(p.operations) as unknown[]); }

/** Replace validated beat-based automation; empty lanes clears automation. */
export async function automation(p: { projectId: string; revision: number; trackId: string; lanes: string }): Promise<unknown> { return applyBatch(p,[{type:"automation.set",trackId:p.trackId,lanes:json(p.lanes)}]); }
