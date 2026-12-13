import { apiKey, imageDataUri, poll, request, requiredString, saveRemote } from './shared';
import type { ProviderResult } from './shared';
import type { VideoRequest } from '../model';

interface SeedanceTask { id?: string; status?: string; content?: { video_url?: string }; error?: { message?: string } }

/**
 * Seedance direct through BytePlus ModelArk (SEEDANCE_API_KEY, Bearer).
 * POST /contents/generations/tasks with model, a content array (text, plus
 * image_url with role first_frame, or video_url with role reference_video),
 * ratio, resolution, duration, seed, watermark and generate_audio. Poll
 * GET /contents/generations/tasks/{id} until succeeded, then
 * content.video_url holds the MP4. Default model is Seedance 2.5
 * (4 to 30 seconds, 480p to 4k); Seedance 2.0 models cap at 15 seconds.
 * BytePlus ModelArk is not offered in the United States; the fal provider
 * reaches Seedance there with a fal key instead.
 */
export async function generateVideo(input: VideoRequest & { model: string }): Promise<ProviderResult> {
  if (input.duration !== undefined && (input.duration < 4 || input.duration > 30)) throw new Error('Seedance video duration should be an integer from 4 to 30 seconds (2.0 series cap 15 seconds).');
  if (input.resolution && !['480p', '720p', '1080p', '4k'].includes(input.resolution)) throw new Error('Seedance video resolution only supports 480p, 720p, 1080p or 4k.');
  if (input.aspect_ratio && !['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive'].includes(input.aspect_ratio)) throw new Error('Seedance video ratio only supports 16:9, 4:3, 1:1, 3:4, 9:16, 21:9 or adaptive.');
  if (input.seed !== undefined && (input.seed < -1 || input.seed > 2147483647)) throw new Error('Seedance seed should be -1 to 2147483647.');
  const key = apiKey('SEEDANCE_API_KEY');
  const base = (getEnv('SEEDANCE_API_BASE_URL')?.trim() || 'https://ark.ap-southeast.bytepluses.com/api/v3').replace(/\/+$/, '');
  const content: Record<string, unknown>[] = [{ type: 'text', text: input.prompt }];
  if (input.reference_image) content.push({ type: 'image_url', image_url: { url: await imageDataUri(input.reference_image) }, role: 'first_frame' });
  if (input.reference_video) content.push({ type: 'video_url', video_url: { url: input.reference_video }, role: 'reference_video' });
  const created = await request<SeedanceTask>(`${base}/contents/generations/tasks`, key, { model: input.model, content, ratio: input.aspect_ratio ?? 'adaptive', ...(input.resolution ? { resolution: input.resolution } : {}), ...(input.duration !== undefined ? { duration: input.duration } : {}), ...(input.seed !== undefined ? { seed: input.seed } : {}), ...(input.watermark !== undefined ? { watermark: input.watermark } : {}), ...(input.generate_audio !== undefined ? { generate_audio: input.generate_audio } : {}) });
  const id = requiredString(created.id, 'task id');
  const completed = await poll(() => request<SeedanceTask>(`${base}/contents/generations/tasks/${encodeURIComponent(id)}`, key), value => {
    switch (value.status) {
      case 'succeeded': return 'done';
      case 'queued': case 'running': return 'pending';
      default: throw new Error(`Seedance video task failed: ${value.error?.message ?? JSON.stringify(value)}`);
    }
  }, 5000);
  const file = await saveRemote('seedance', requiredString(completed.content?.video_url, 'video URL'), 'mp4', input.file_name);
  return { prompt: input.prompt, model: input.model, files: [file] };
}
