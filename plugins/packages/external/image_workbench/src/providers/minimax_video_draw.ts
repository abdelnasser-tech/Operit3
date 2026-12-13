import { apiKey, imageDataUri, poll, request, requiredString, saveRemote } from './shared';
import type { ProviderResult } from './shared';
import type { VideoRequest } from '../model';

interface CreateResponse { task_id?: string; base_resp?: { status_code: number; status_msg: string } }
interface QueryResponse { status?: string; file_id?: string; base_resp?: { status_code: number; status_msg: string } }
interface RetrieveResponse { file?: { download_url?: string } }

/**
 * MiniMax video through the Hailuo API (MINIMAX_API_KEY, Bearer).
 * POST /v1/video_generation, poll GET /v1/query/video_generation, then
 * GET /v1/files/retrieve for the download URL. Models: MiniMax-Hailuo-02
 * (6 or 10 s), Video-01 (6 s), T2V-01. Resolution 768P/1080P. First frame
 * via first_frame_image (URL or local file as data URI). The video base
 * defaults to https://api.minimax.chat and can be overridden separately from
 * the image base via MINIMAX_VIDEO_API_BASE_URL.
 */
export async function generateVideo(input: VideoRequest & { model: string }): Promise<ProviderResult> {
  if (input.reference_video) throw new Error('MiniMax video does not support video as input; for video editing use xAI or Veo/Omni.');
  if (input.model === 'Video-01' && input.duration !== undefined && input.duration !== 6) throw new Error('Video-01 video duration is fixed at 6 seconds.');
  if (input.duration !== undefined && ![6, 10].includes(input.duration)) throw new Error('MiniMax video duration only supports 6 or 10 seconds.');
  const resolution = input.resolution ? input.resolution.toUpperCase() : undefined;
  if (resolution && !['768P', '1080P'].includes(resolution)) throw new Error('MiniMax video resolution only supports 768P or 1080P.');
  const key = apiKey('MINIMAX_API_KEY');
  const base = (getEnv('MINIMAX_VIDEO_API_BASE_URL')?.trim() || 'https://api.minimax.chat').replace(/\/+$/, '');
  const firstFrame = input.reference_image ? await imageDataUri(input.reference_image) : undefined;
  const created = await request<CreateResponse>(`${base}/v1/video_generation`, key, { model: input.model, prompt: input.prompt, duration: input.duration ?? 6, resolution: resolution ?? '768P', ...(input.optimize_prompt !== undefined ? { prompt_optimizer: input.optimize_prompt } : {}), ...(firstFrame ? { first_frame_image: firstFrame } : {}) });
  if (created.base_resp && created.base_resp.status_code !== 0) throw new Error(`MiniMax video: ${created.base_resp.status_msg}`);
  const taskId = requiredString(created.task_id, 'task_id');
  const completed = await poll(() => request<QueryResponse>(`${base}/v1/query/video_generation?task_id=${encodeURIComponent(taskId)}`, key), value => {
    if (value.base_resp && value.base_resp.status_code !== 0) throw new Error(`MiniMax video: ${value.base_resp.status_msg}`);
    switch (value.status) {
      case 'Success': return 'done';
      case 'Queueing': case 'Preparing': case 'Processing': return 'pending';
      default: throw new Error(`MiniMax video task failed: ${JSON.stringify(value)}`);
    }
  }, 10000);
  const fileId = requiredString(completed.file_id, 'file_id');
  const retrieved = await request<RetrieveResponse>(`${base}/v1/files/retrieve?file_id=${encodeURIComponent(fileId)}`, key);
  const file = await saveRemote('minimax_video', requiredString(retrieved.file?.download_url, 'video download address'), 'mp4', input.file_name);
  return { prompt: input.prompt, model: input.model, files: [file] };
}
