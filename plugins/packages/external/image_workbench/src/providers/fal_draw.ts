import { apiKey, imageDataUri, poll, requestCustom, requiredString, saveRemote } from './shared';
import type { ProviderResult } from './shared';
import type { VideoRequest } from '../model';

interface FalSubmit { request_id?: string; status_url?: string; response_url?: string }
interface FalStatus { status?: string }
interface FalResult { video?: { url?: string }; video_url?: string; output?: { video?: { url?: string } } }

/** fal queue URLs returned by submit are used exactly as returned. */
function queueUrl(value: unknown, label: string): string {
  const url = requiredString(value, label);
  if (!/^https:\/\/(queue\.fal\.run|queue\.falrun\.com)\//.test(url)) throw new Error(`fal returned an invalid ${label}.`);
  return url;
}

/**
 * fal through the official queue API (FAL_KEY, Authorization: Key ...).
 * The model field is the full fal endpoint ID, so any fal video model works,
 * not only the default Seedance 2.5 Flash text-to-video endpoint. With a
 * reference image the default endpoint switches to its documented
 * image-to-video sibling; a custom model must already name an
 * image-to-video or reference endpoint. Submit POST
 * https://queue.fal.run/{model}, poll the returned status_url until
 * COMPLETED, then GET the returned response_url for video.url. Shared
 * fields are sent only when set, because each fal model has its own schema
 * and the server validates it.
 */
export async function generateVideo(input: VideoRequest & { model: string }): Promise<ProviderResult> {
  if (input.reference_video) throw new Error('This fal tool does not support video as input; switch model to an endpoint that supports reference video and explain in chat, or use Seedance.');
  if (!/^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)+$/i.test(input.model)) throw new Error('fal model should be an endpoint ID, such as bytedance/seedance-2.5/flash/text-to-video.');
  let model = input.model;
  if (input.reference_image) {
    if (model.endsWith('/text-to-video')) model = `${model.slice(0, -'/text-to-video'.length)}/image-to-video`;
    else if (!/(image-to-video|reference-to-video)/.test(model)) throw new Error('With a reference image, fal model needs to be an image-to-video or reference-to-video endpoint.');
  }
  const key = apiKey('FAL_KEY');
  const headers = { Authorization: `Key ${key}` };
  const imageUrl = input.reference_image ? await imageDataUri(input.reference_image) : undefined;
  const body: Record<string, unknown> = { prompt: input.prompt, ...(input.aspect_ratio ? { aspect_ratio: input.aspect_ratio } : {}), ...(input.resolution ? { resolution: input.resolution } : {}), ...(input.duration !== undefined ? { duration: input.duration } : {}), ...(input.negative_prompt ? { negative_prompt: input.negative_prompt } : {}), ...(input.seed !== undefined ? { seed: input.seed } : {}), ...(input.generate_audio !== undefined ? { generate_audio: input.generate_audio } : {}), ...(imageUrl ? { image_url: imageUrl } : {}) };
  const submitted = await requestCustom<FalSubmit>(`https://queue.fal.run/${model}`, body, headers);
  const statusUrl = queueUrl(submitted.status_url, 'status_url');
  const responseUrl = queueUrl(submitted.response_url, 'response_url');
  await poll(() => requestCustom<FalStatus>(statusUrl, undefined, headers), value => {
    switch (value.status) {
      case 'COMPLETED': return 'done';
      case 'IN_QUEUE': case 'IN_PROGRESS': return 'pending';
      default: throw new Error(`fal video task status is abnormal: ${JSON.stringify(value)}`);
    }
  }, 5000);
  const result = await requestCustom<FalResult>(responseUrl, undefined, headers);
  const url = result.video?.url ?? result.video_url ?? result.output?.video?.url;
  const file = await saveRemote('fal', requiredString(url, 'video URL'), 'mp4', input.file_name);
  return { prompt: input.prompt, model, files: [file] };
}
