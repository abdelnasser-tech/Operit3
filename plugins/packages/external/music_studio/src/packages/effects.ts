/* METADATA
{
    "api_version": "2.0.0",
  "name": "music_effects",
  "display_name": {
    "zh": "效果器机架",
    "en": "Effects Rack"
  },
  "description": {
    "zh": "Operit音乐工作台：效果器机架。先 music_project.get/catalog 获取当前模型与限制。修改必须带 projectId 和 revision，默认仅作用于当前工程；播放命令不在后台创建音频设备。",
    "en": "AI-first synthesis studio. Query project and catalog before editing. Writes require projectId and revision."
  },
  "tools": [
    {
      "name": "catalog",
      "description": "Get defaults and parameter ranges for eq/filter/drive/chorus/delay/reverb/compressor. At most 6 serial slots per track.",
      "parameters": []
    },
    {
      "name": "add",
      "description": "Add an effect. mix 0..1; params is partial parameter JSON. Delay beats are in beats; EQ gain is in dB; synthesized reverb needs no IR resource.",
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
          "name": "effectType",
          "type": "string",
          "required": true,
          "description": "Effect type"
        },
        {
          "name": "mix",
          "type": "number",
          "required": false,
          "description": "Dry/wet mix"
        },
        {
          "name": "params",
          "type": "string",
          "required": false,
          "description": "Parameters JSON"
        }
      ]
    },
    {
      "name": "set",
      "description": "Edit an effect: {enabled:boolean, mix:0..1, params:{...}}; omitted fields keep their current values.",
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
          "name": "effectId",
          "type": "string",
          "required": true,
          "description": "Effect ID"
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
      "description": "Remove the specified effect.",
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
          "name": "effectId",
          "type": "string",
          "required": true,
          "description": "Effect ID"
        }
      ]
    }
  ]
}
*/
import {call,batch,json} from "./client";

/** 获取 eq/filter/drive/chorus/delay/reverb/compressor 的默认值和参数范围。每轨最多6个串联插槽。 */
export async function catalog(): Promise<unknown> { return call({action:"catalog"}); }

/** 添加效果器。mix 0..1；params为部分参数JSON。延迟beats单位为拍；gain EQ单位dB；合成混响无需IR资源。 */
export async function add(p: { projectId: string; revision: number; trackId: string; effectType: string; mix?: number; params?: string }): Promise<unknown> { return batch(p,[{type:"effect.add",trackId:p.trackId,effectType:p.effectType,...(p.mix!==undefined?{mix:p.mix}:{}),...(p.params?{params:json(p.params)}:{})}]); }

/** 修改效果器：{enabled:boolean,mix:0..1,params:{...}}，不传字段保持原值。 */
export async function set(p: { projectId: string; revision: number; trackId: string; effectId: string; patch: string }): Promise<unknown> { return batch(p,[{type:"effect.set",trackId:p.trackId,effectId:p.effectId,patch:json(p.patch)}]); }

/** 移除指定效果器。 */
export async function remove(p: { projectId: string; revision: number; trackId: string; effectId: string }): Promise<unknown> { return batch(p,[{type:"effect.remove",trackId:p.trackId,effectId:p.effectId}]); }
