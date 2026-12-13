import { apiKey, dashscopeTaskUrl, endpoint, poll, referenceUrls, request, requiredString, saveRemote } from './shared';
import type { ProviderResult } from './shared';
import type { VideoRequest } from '../model';

interface Task { output?: { task_id?: string; task_status?: string; video_url?: string }; message?: string }

/**
 * Wan video through DashScope (DASHSCOPE_API_KEY, async video-synthesis).
 * wan2.7-t2v: text-to-video, 2-15 s, 720P/1080P, ratio 16:9/9:16/1:1/4:3/3:4,
 * negative prompt, seed, prompt_extend, watermark. wan2.7-i2v is used
 * automatically when a reference_image (first frame) is supplied; wan2.2
 * models are fixed at 5 s. A reference_video is not a Wan input: video
 * editing belongs to xAI or Veo/Omni.
 */
export async function generateVideo(input: VideoRequest & { model: string }): Promise<ProviderResult> {
  if (input.reference_video) throw new Error('Wan video generation does not support video as input; for video editing use xAI or Veo/Omni.');
  if (input.duration !== undefined && (!Number.isInteger(input.duration) || input.duration < 2 || input.duration > 15)) throw new Error('Wan video duration should be an integer from 2 to 15 seconds.');
  const isI2V = !!input.reference_image;
  const model = isI2V && input.model === 'wan2.7-t2v' ? 'wan2.7-i2v' : input.model;
  if (/wan2\.2/.test(model) && input.duration !== undefined && input.duration !== 5) throw new Error('wan2.2 video duration is fixed at 5 seconds.');
  const resolution = input.resolution ? input.resolution.toUpperCase() : undefined;
  if (resolution && !['720P', '1080P'].includes(resolution)) throw new Error('Wan video resolution only supports 720P or 1080P.');
  if (input.aspect_ratio && !['16:9', '9:16', '1:1', '4:3', '3:4'].includes(input.aspect_ratio)) throw new Error('Wan video ratio only supports 16:9, 9:16, 1:1, 4:3, 3:4.');
  const key = apiKey('DASHSCOPE_API_KEY');
  const url = endpoint('DASHSCOPE_API_BASE_URL', 'https://dashscope.aliyuncs.com', '/api/v1', 'services/aigc/video-generation/video-synthesis');
  const firstFrame = isI2V ? (await referenceUrls([input.reference_image!]))[0] : undefined;
  const created = await request<Task>(url, key, { model, input: { prompt: input.prompt, ...(input.negative_prompt ? { negative_prompt: input.negative_prompt } : {}), ...(firstFrame ? { media: [{ type: 'first_frame', url: firstFrame }] } : {}) }, parameters: { resolution: resolution ?? '1080P', ratio: input.aspect_ratio ?? '16:9', duration: input.duration ?? 5, ...(input.optimize_prompt !== undefined ? { prompt_extend: input.optimize_prompt } : {}), ...(input.watermark !== undefined ? { watermark: input.watermark } : {}), ...(input.seed !== undefined ? { seed: input.seed } : {}) } }, { 'X-DashScope-Async': 'enable' });
  const id = requiredString(created.output?.task_id, 'task_id');
  const completed = await poll(() => request<Task>(dashscopeTaskUrl(url, id), key), value => {
    switch (value.output?.task_status) {
      case 'SUCCEEDED': return 'done';
      case 'PENDING': case 'RUNNING': return 'pending';
      default: throw new Error(`Wan video task failed: ${JSON.stringify(value)}`);
    }
  }, 5000);
  const file = await saveRemote('wan', requiredString(completed.output?.video_url, 'video URL'), 'mp4', input.file_name);
  return { prompt: input.prompt, model, files: [file] };
}
