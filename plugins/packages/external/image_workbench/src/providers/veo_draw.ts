import { apiKey, imageDataUri, poll, requestCustom, requiredString, saveBase64 } from './shared';
import type { ProviderResult } from './shared';
import type { VideoRequest } from '../model';

interface Interaction {
  id?: string;
  status?: string;
  steps?: unknown[];
  output_video?: { data?: string };
}

/** Recursively finds inline base64 video data in a Gemini Interactions response. */
function findVideo(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findVideo(item);
      if (found) return found;
    }
    return undefined;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (record.type === 'video' && typeof record.data === 'string' && record.data) return record.data;
    if (typeof record.mime_type === 'string' && record.mime_type.startsWith('video/') && typeof record.data === 'string' && record.data) return record.data;
    if (record.output_video && typeof record.output_video === 'object' && typeof (record.output_video as Record<string, unknown>).data === 'string') return (record.output_video as Record<string, unknown>).data as string;
    for (const item of Object.values(record)) {
      const found = findVideo(item);
      if (found) return found;
    }
  }
  return undefined;
}

/** Maps a local video path to its media type for a data-URI upload. */
function videoMime(path: string): string {
  const match = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(path);
  const types: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mpeg: 'video/mpeg', mpg: 'video/mpeg' };
  const type = match && types[match[1].toLowerCase()];
  if (!type) throw new Error('参考视频需要带有受支持的视频扩展名（mp4、webm、mov、mpeg）。');
  return type;
}

/** Encodes a selected local video as a data URI and leaves public URLs unchanged. */
async function videoDataUri(uri: string): Promise<string> {
  if (/^https?:\/\//.test(uri)) return uri;
  const content = await Tools.Files.readBinary(uri);
  return `data:${videoMime(uri)};base64,${requiredString(content.contentBase64, '参考视频内容')}`;
}

/**
 * Google video through the Gemini Interactions API (GEMINI_API_KEY, x-goog-api-key).
 * Default model gemini-omni-1.2-flash: 3-15 s, native audio, 360p/720p/1080p/4k,
 * aspect 16:9 or 9:16, image-to-video and video editing in the same call.
 * Honest limit: Veo 3.1 preview models (veo-3.1-generate-preview and siblings)
 * were retired on 2026-10-22 and their predictLongRunning endpoint returns 404;
 * they are rejected here instead of failing at poll time. Google Flow is a web
 * app with no public API; Omni is its API successor.
 */
export async function generateVideo(input: VideoRequest & { model: string }): Promise<ProviderResult> {
  if (/^veo-/i.test(input.model)) throw new Error('Veo 3.1 预览模型已于 2026-10-22 退役，Gemini API 不再提供该模型；请使用默认模型 gemini-omni-1.2-flash。');
  if (input.duration !== undefined && (!Number.isInteger(input.duration) || input.duration < 3 || input.duration > 15)) throw new Error('Gemini Omni 视频时长应为 3–15 秒的整数。');
  if (input.aspect_ratio && !['16:9', '9:16'].includes(input.aspect_ratio)) throw new Error('Gemini Omni 视频比例仅支持 16:9 或 9:16。');
  if (input.resolution && !['360p', '720p', '1080p', '4k'].includes(input.resolution)) throw new Error('Gemini Omni 视频分辨率应为 360p、720p、1080p 或 4k。');
  if (input.reference_image && input.reference_video) throw new Error('参考图片和参考视频只能选择一种。');
  const key = apiKey('GEMINI_API_KEY');
  const headers = { 'x-goog-api-key': key };
  const url = 'https://generativelanguage.googleapis.com/v1beta/interactions';
  const parts: unknown[] = [];
  if (input.reference_image) parts.push({ type: 'input_image', image_url: await imageDataUri(input.reference_image) });
  if (input.reference_video) parts.push({ type: 'input_video', video_url: await videoDataUri(input.reference_video) });
  parts.push({ type: 'input_text', text: input.prompt });
  const body = { model: input.model, input: parts.length === 1 ? input.prompt : parts, response_format: { type: 'video', duration: `${input.duration ?? 10}s`, aspect_ratio: input.aspect_ratio ?? '16:9', resolution: input.resolution ?? '720p' } };
  const created = await requestCustom<Interaction>(url, body, headers);
  let video = findVideo(created);
  if (!video) {
    const id = created.id;
    if (!id) throw new Error('Gemini Omni 未返回视频，且无可轮询的 interaction ID。');
    const completed = await poll(() => requestCustom<Interaction>(`${url}/${encodeURIComponent(id)}`, undefined, headers), value => (findVideo(value) ? 'done' : 'pending'), 5000);
    video = findVideo(completed);
  }
  if (!video) throw new Error('Gemini Omni 未返回视频数据。');
  const file = await saveBase64('veo', video, 'mp4', input.file_name);
  return { prompt: input.prompt, model: input.model, files: [file] };
}
