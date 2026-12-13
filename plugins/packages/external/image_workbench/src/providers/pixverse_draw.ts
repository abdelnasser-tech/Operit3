import { apiKey, imageMime, poll, requestCustom, requiredString, saveRemote, traceId } from './shared';
import type { ProviderResult } from './shared';
import type { VideoRequest } from '../model';

const BASE = 'https://app-api.pixverse.ai';

interface PixVerseResponse<T> { ErrCode?: number; ErrMsg?: string; Resp?: T }

/** Builds PixVerse headers; Ai-trace-id must be fresh for every request. */
function headers(key: string): Record<string, string> {
  return { 'API-KEY': key, 'Ai-trace-id': traceId() };
}

/**
 * PixVerse through the official OpenAPI v2 (PIXVERSE_API_KEY, API-KEY header).
 * Text-to-video: POST /openapi/v2/video/text/generate. Image-to-video needs an
 * img_id first: local files upload via POST /openapi/v2/image/upload, public
 * image URLs are downloaded to VFS first and then uploaded, because PixVerse
 * accepts no image URL input. Duration is 5 or 8 seconds; quality is
 * 360p/540p/720p/1080p. Poll GET /openapi/v2/video/result/{video_id} (status 1
 * done, 5 generating). A reference_video is not a PixVerse input.
 */
export async function generateVideo(input: VideoRequest & { model: string }): Promise<ProviderResult> {
  if (input.reference_video) throw new Error('PixVerse does not support video as input; for video editing use xAI or Veo/Omni.');
  if (input.duration !== undefined && ![5, 8].includes(input.duration)) throw new Error('PixVerse video duration only supports 5 or 8 seconds.');
  if (input.resolution && !['360p', '540p', '720p', '1080p'].includes(input.resolution)) throw new Error('PixVerse video resolution only supports 360p, 540p, 720p or 1080p.');
  if (input.aspect_ratio && !['16:9', '9:16', '1:1', '4:3', '3:4'].includes(input.aspect_ratio)) throw new Error('PixVerse video ratio only supports 16:9, 9:16, 1:1, 4:3, 3:4.');
  const key = apiKey('PIXVERSE_API_KEY');
  let imgId: string | undefined;
  if (input.reference_image) {
    let path = input.reference_image;
    if (/^https?:\/\//.test(path)) path = (await saveRemote('pixverse', path, 'png')).file_path;
    const upload = await Tools.Net.uploadFile({ url: `${BASE}/openapi/v2/image/upload`, method: 'POST', headers: headers(key), files: [{ field_name: 'image', file_path: path, content_type: imageMime(path) }] });
    if (upload.statusCode < 200 || upload.statusCode >= 300) throw new Error(`PixVerse image upload failed: HTTP ${upload.statusCode}`);
    const parsed = JSON.parse(upload.content) as PixVerseResponse<{ img_id?: string }>;
    if (parsed.ErrCode !== 0) throw new Error(`PixVerse image upload failed: ${parsed.ErrMsg ?? parsed.ErrCode}`);
    imgId = requiredString(parsed.Resp?.img_id, 'img_id');
  }
  const body: Record<string, unknown> = { model: input.model, prompt: input.prompt, duration: input.duration ?? 5, quality: input.resolution ?? '720p', ...(imgId ? { img_id: imgId } : { aspect_ratio: input.aspect_ratio ?? '16:9' }), ...(input.negative_prompt ? { negative_prompt: input.negative_prompt } : {}), ...(input.seed !== undefined ? { seed: input.seed } : {}) };
  const created = await requestCustom<PixVerseResponse<{ video_id?: number | string }>>(`${BASE}/openapi/v2/video/${imgId ? 'img' : 'text'}/generate`, body, headers(key));
  if (created.ErrCode !== 0) throw new Error(`PixVerse：${created.ErrMsg ?? created.ErrCode}`);
  const videoId = String(created.Resp?.video_id ?? '');
  if (!videoId) throw new Error('PixVerse returned no video_id.');
  const completed = await poll(() => requestCustom<PixVerseResponse<{ status?: number; url?: string }>>(`${BASE}/openapi/v2/video/result/${encodeURIComponent(videoId)}`, undefined, headers(key)), value => {
    if (value.ErrCode !== 0) throw new Error(`PixVerse：${value.ErrMsg ?? value.ErrCode}`);
    switch (value.Resp?.status) {
      case 1: return 'done';
      case 5: return 'pending';
      default: throw new Error(`PixVerse video task failed: ${JSON.stringify(value)}`);
    }
  }, 5000);
  const file = await saveRemote('pixverse', requiredString(completed.Resp?.url, 'video URL'), 'mp4', input.file_name);
  return { prompt: input.prompt, model: input.model, files: [file] };
}
