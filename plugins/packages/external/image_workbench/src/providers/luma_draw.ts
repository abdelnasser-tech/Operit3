import { apiKey, poll, referenceUrls, request, requiredString, saveRemote } from './shared';
import type { ProviderResult } from './shared';
import type { VideoRequest } from '../model';

interface LumaGeneration { id?: string; state?: string; failure_reason?: string | null; assets?: { video?: string } }

/**
 * Luma Dream Machine through the official API (LUMA_API_KEY, Bearer).
 * POST /dream-machine/v1/generations with prompt, model (ray-2 or
 * ray-flash-2), resolution 540p/720p/1080p/4k, duration 5s or 10s,
 * aspect_ratio, loop, and keyframes.frame0 for image-to-video. Luma only
 * accepts image URLs, so a local reference image is uploaded to Beeimg
 * first. Poll GET /dream-machine/v1/generations/{id} until state is
 * completed, then assets.video holds the MP4 URL.
 */
export async function generateVideo(input: VideoRequest & { model: string }): Promise<ProviderResult> {
  if (input.reference_video) throw new Error('Luma does not support video as input; for video editing use xAI, Veo/Omni or Seedance.');
  if (input.duration !== undefined && ![5, 10].includes(input.duration)) throw new Error('Luma video duration only supports 5 or 10 seconds.');
  if (input.resolution && !['540p', '720p', '1080p', '1080', '4k'].includes(input.resolution)) throw new Error('Luma video resolution only supports 540p, 720p, 1080p or 4k.');
  const key = apiKey('LUMA_API_KEY');
  const base = (getEnv('LUMA_API_BASE_URL')?.trim() || 'https://api.lumalabs.ai').replace(/\/+$/, '');
  const frame = input.reference_image ? (await referenceUrls([input.reference_image]))[0] : undefined;
  const created = await request<LumaGeneration>(`${base}/dream-machine/v1/generations`, key, { prompt: input.prompt, model: input.model, ...(input.resolution ? { resolution: input.resolution } : {}), ...(input.duration !== undefined ? { duration: `${input.duration}s` } : {}), ...(input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {}), ...(input.loop !== undefined ? { loop: input.loop } : {}), ...(frame ? { keyframes: { frame0: { type: 'image', url: frame } } } : {}) });
  const id = requiredString(created.id, 'generation id');
  const completed = await poll(() => request<LumaGeneration>(`${base}/dream-machine/v1/generations/${encodeURIComponent(id)}`, key), value => {
    switch (value.state) {
      case 'completed': return 'done';
      case 'queued': case 'dreaming': return 'pending';
      default: throw new Error(`Luma video task failed: ${value.failure_reason ?? JSON.stringify(value)}`);
    }
  }, 5000);
  const file = await saveRemote('luma', requiredString(completed.assets?.video, 'video URL'), 'mp4', input.file_name);
  return { prompt: input.prompt, model: input.model, files: [file] };
}
