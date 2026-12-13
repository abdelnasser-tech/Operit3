/* METADATA
{
    "api_version": "2.0.0",
  "name": "music_tracks",
  "display_name": {
    "zh": "轨道与混音",
    "en": "Tracks and Mixing"
  },
  "description": {
    "zh": "Operit音乐工作台：轨道与混音。先 music_project.get/catalog 获取当前模型与限制。修改必须带 projectId 和 revision，默认仅作用于当前工程；播放命令不在后台创建音频设备。",
    "en": "AI-first synthesis studio. Query project and catalog before editing. Writes require projectId and revision."
  },
  "tools": [
    {
      "name": "add",
      "description": "Add a purely synthesized track. Check catalog for presets first; returns the created track ID.",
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
          "name": "preset",
          "type": "string",
          "required": true,
          "description": "For example analog-kit / sub-bass / aurora-pad / fm-keys"
        },
        {
          "name": "name",
          "type": "string",
          "required": false,
          "description": "Track name"
        }
      ]
    },
    {
      "name": "set",
      "description": "Edit track JSON: name, color (#RRGGBB), gain (0..1.5 linear), pan (-1..1), mute, solo.",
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
          "description": "Partial fields JSON"
        }
      ]
    },
    {
      "name": "remove",
      "description": "Remove the track with all its notes and effects; can be undone.",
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
        }
      ]
    }
  ]
}
*/
import {call,batch,json} from "./client";

/** 添加纯合成轨道。先 catalog 查看 preset；返回创建的轨道 ID。 */
export async function add(p: { projectId: string; revision: number; preset: string; name?: string }): Promise<unknown> { return batch(p,[{type:"track.add",preset:p.preset,...(p.name?{name:p.name}:{})}]); }

/** 修改轨道 JSON：name,color(#RRGGBB),gain(0..1.5线性),pan(-1..1),mute,solo。 */
export async function set(p: { projectId: string; revision: number; trackId: string; patch: string }): Promise<unknown> { return batch(p,[{type:"track.set",trackId:p.trackId,patch:json(p.patch)}]); }

/** 移除轨道及其所有音符与效果器，可 undo。 */
export async function remove(p: { projectId: string; revision: number; trackId: string }): Promise<unknown> { return batch(p,[{type:"track.remove",trackId:p.trackId}]); }
