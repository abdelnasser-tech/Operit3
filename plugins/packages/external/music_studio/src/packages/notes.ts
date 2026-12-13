/* METADATA
{
    "api_version": "2.0.0",
  "name": "music_notes",
  "display_name": {
    "zh": "音符与钢琴卷帘",
    "en": "Notes and Piano Roll"
  },
  "description": {
    "zh": "Operit音乐工作台：音符与钢琴卷帘。先 music_project.get/catalog 获取当前模型与限制。修改必须带 projectId 和 revision，默认仅作用于当前工程；播放命令不在后台创建音频设备。",
    "en": "AI-first synthesis studio. Query project and catalog before editing. Writes require projectId and revision."
  },
  "tools": [
    {
      "name": "set",
      "description": "Replace all notes on a track. notes is a JSON array, each item {pitch:0..127, start:beats, duration:beats, velocity:0.01..1, id?:string}. Beats are quarter notes starting at 0; must stay within the project length. Drum tracks follow GM mapping such as 36 kick, 38 snare, 42 closed hat, 46 open hat.",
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
          "name": "notes",
          "type": "string",
          "required": true,
          "description": "Notes JSON array"
        }
      ]
    },
    {
      "name": "add",
      "description": "Append notes without replacing existing notes; same format as set.",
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
          "name": "notes",
          "type": "string",
          "required": true,
          "description": "Notes JSON array"
        }
      ]
    },
    {
      "name": "remove",
      "description": "Delete by note ID; ids is a JSON string array.",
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
          "name": "ids",
          "type": "string",
          "required": true,
          "description": "Note ID JSON array"
        }
      ]
    },
    {
      "name": "transform",
      "description": "Batch transform notes: {transpose:semitones, shift:beats, quantize:beat grid, velocity:0..1, from:start beat, to:end beat}; range [from,to), fields optional, moving out of bounds fails the whole batch.",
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
          "description": "Transform JSON"
        }
      ]
    }
  ]
}
*/
import {call,batch,json} from "./client";

/** 替换轨道所有音符。notes JSON数组，每项 {pitch:0..127,start:拍,duration:拍,velocity:0.01..1,id?:字符串}。拍为四分音符，从0开始；须在工程长度内。鼓轨遵循36底鼓38军鼓42闭镲46开镲等GM映射。 */
export async function set(p: { projectId: string; revision: number; trackId: string; notes: string }): Promise<unknown> { return batch(p,[{type:"notes.set",trackId:p.trackId,notes:json(p.notes)}]); }

/** 追加音符，不替换已有音符；格式同 set。 */
export async function add(p: { projectId: string; revision: number; trackId: string; notes: string }): Promise<unknown> { return batch(p,[{type:"notes.add",trackId:p.trackId,notes:json(p.notes)}]); }

/** 按音符 ID 删除，ids 为 JSON字符串数组。 */
export async function remove(p: { projectId: string; revision: number; trackId: string; ids: string }): Promise<unknown> { return batch(p,[{type:"notes.remove",trackId:p.trackId,ids:json(p.ids)}]); }

/** 批量变换音符：{transpose:半音,shift:拍,quantize:拍网格,velocity:0..1,from:起拍,to:末拍}；范围[from,to)，字段可选，移出边界则整批失败。 */
export async function transform(p: { projectId: string; revision: number; trackId: string; patch: string }): Promise<unknown> { return batch(p,[{type:"notes.transform",trackId:p.trackId,patch:json(p.patch)}]); }
