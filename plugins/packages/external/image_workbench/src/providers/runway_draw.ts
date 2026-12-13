import { apiKey, imageDataUri, poll, requestCustom, requiredString, saveRemote } from './shared';
import type { ProviderResult } from './shared';
import type { VideoRequest } from '../model';

const BASE = 'https://api.dev.runwayml.com/v1';
const RATIOS: Record<string, string> = { '16:9': '1280:720', '9:16': '720:1280', '1:1': '960:960', '4:3': '1104:832', '3:4': '832:1104', '21:9': '1584:672' };

/** Runway auth headers: Bearer secret plus the required version header. */
export function runwayHeaders(key: string): Record<string, string> {
  return { Authorization: `Bearer ${key}`, 'X-Runway-Version': '2024-11-06' };
}

interface RunwayTask { id?: string; status?: string; output?: string[]; failure?: string; failureCode?: string }

/**
 * Runway through the official developer API (RUNWAYML_API_SECRET, Bearer
 * plus X-Runway-Version: 2024-11-06). Text-to-video: POST /v1/text_to_video.
 * Image-to-video: POST /v1/image_to_video with promptImage as a public URL
 * or data URI. Default model gen4.5 (prompt up to 1000 characters, duration
 * 2 to 10 seconds); model can name another Runway video model, and its own
 * ratio, duration and negative prompt rules then apply server side. The
 * shared aspect_ratio is mapped to Runway pixel ratios, and a pixel ratio
 * such as 1280:720 is passed through unchanged. Poll GET /v1/tasks/{id}
 * until SUCCEEDED; output URLs expire, so the file is downloaded at once.
 */
export async function generateVideo(input: VideoRequest & { model: string }): Promise<ProviderResult> {
  if (input.reference_video) throw new Error('Runway 本工具不支持以视频作为输入；视频编辑请使用 xAI、Veo/Omni 或 Seedance。');
  if (input.duration !== undefined && (input.duration < 2 || input.duration > 15)) throw new Error('Runway 视频时长应为 2 到 15 秒的整数，具体上限取决于模型（gen4.5 为 10 秒）。');
  if (input.model === 'gen4.5' && input.duration !== undefined && input.duration > 10) throw new Error('gen4.5 视频时长上限为 10 秒。');
  if (input.model === 'gen4.5' && input.prompt.length > 1000) throw new Error('gen4.5 提示词上限为 1000 字符。');
  if (input.seed !== undefined && (input.seed < 0 || input.seed > 4294967295)) throw new Error('Runway seed 应为 0 到 4294967295。');
  const ratio = input.aspect_ratio ? (RATIOS[input.aspect_ratio] ?? (/^\d+:\d+$/.test(input.aspect_ratio) ? input.aspect_ratio : undefined)) : '1280:720';
  if (!ratio) throw new Error('Runway 比例请填写 16:9、9:16、1:1、4:3、3:4、21:9，或像素比例如 1280:720。');
  const key = apiKey('RUNWAYML_API_SECRET');
  const promptImage = input.reference_image ? await imageDataUri(input.reference_image) : undefined;
  const created = await requestCustom<RunwayTask>(`${BASE}/${promptImage ? 'image_to_video' : 'text_to_video'}`, { model: input.model, promptText: input.prompt, ratio, duration: input.duration ?? 5, ...(promptImage ? { promptImage } : {}), ...(input.negative_prompt ? { negativePrompt: input.negative_prompt } : {}), ...(input.seed !== undefined ? { seed: input.seed } : {}) }, runwayHeaders(key));
  const id = requiredString(created.id, 'task id');
  const completed = await poll(() => requestCustom<RunwayTask>(`${BASE}/tasks/${encodeURIComponent(id)}`, undefined, runwayHeaders(key)), value => {
    switch (value.status) {
      case 'SUCCEEDED': return 'done';
      case 'PENDING': case 'THROTTLED': case 'RUNNING': return 'pending';
      default: throw new Error(`Runway 视频任务失败：${value.failure ?? value.failureCode ?? JSON.stringify(value)}`);
    }
  }, 5000);
  const file = await saveRemote('runway', requiredString(completed.output?.[0], '视频 URL'), 'mp4', input.file_name);
  return { prompt: input.prompt, model: input.model, files: [file] };
}
