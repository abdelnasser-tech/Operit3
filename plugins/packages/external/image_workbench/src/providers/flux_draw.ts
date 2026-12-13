import { apiKey, imageDataUri, poll, requestCustom, requiredString, saveRemote } from './shared';
import type { ProviderResult, ResolvedImageRequest } from './shared';

const DEFAULT_BASE = 'https://api.bfl.ai';

type BflResult = { status?: string; result?: { sample?: string } };

/** Resolves the BFL API base, honouring an optional user-configured base URL. */
function baseUrl(): string {
  return (getEnv('BFL_API_BASE_URL')?.trim() || DEFAULT_BASE).replace(/\/+$/, '');
}

/** Maps a model name to its BFL endpoint path segment. */
function endpointFor(model: string): string {
  return model;
}

/** Polls a BFL polling_url until Ready, propagating moderation and failure states. */
async function awaitResult(key: string, pollingUrl: string): Promise<BflResult> {
  return poll(() => requestCustom<BflResult>(pollingUrl, undefined, { 'x-key': key }), value => {
    switch (value.status) {
      case 'Ready': return 'done';
      case 'Pending': return 'pending';
      default: throw new Error(`Flux generation task failed: ${JSON.stringify(value)}`);
    }
  }, 2000);
}

/** Submits one BFL job and saves its signed result URL (valid about 10 minutes). */
async function submit(key: string, model: string, body: Record<string, unknown>, input: ResolvedImageRequest): Promise<ProviderResult> {
  const created = await requestCustom<{ id?: string; polling_url?: string }>(`${baseUrl()}/v1/${endpointFor(model)}`, body, { 'x-key': key });
  const pollingUrl = requiredString(created.polling_url, 'polling address');
  requiredString(created.id, 'task ID');
  const completed = await awaitResult(key, pollingUrl);
  const file = await saveRemote('flux', requiredString(completed.result?.sample, 'image URL'), 'jpeg', input.file_name);
  return { prompt: input.prompt, model: input.model, files: [file] };
}

/**
 * Generates through the Black Forest Labs API (x-key auth, async poll).
 * flux-pro-1.1 / flux-pro / flux-dev / flux-schnell take width/height
 * (256-1440, multiples of 32); flux-pro-1.1-ultra takes aspect_ratio;
 * flux-kontext-pro/max and flux-2-pro take input_image and edit it.
 */
export async function generateImage(input: ResolvedImageRequest): Promise<ProviderResult> {
  const key = apiKey('BFL_API_KEY');
  const model = input.model;
  const body: Record<string, unknown> = { prompt: input.prompt, output_format: 'jpeg', safety_tolerance: 2 };
  if (input.seed !== undefined) body.seed = input.seed;
  if (input.optimize_prompt !== undefined) body.prompt_upsampling = input.optimize_prompt;
  const refs = input.reference_images ?? [];
  if (model === 'flux-pro-1.1-ultra') {
    if (input.aspect_ratio) body.aspect_ratio = input.aspect_ratio;
    if (refs.length) body.image_prompt = await imageDataUri(refs[0]);
  } else if (model === 'flux-kontext-pro' || model === 'flux-kontext-max' || model === 'flux-2-pro') {
    if (refs.length === 0) throw new Error(`${model} needs at least one reference image; fill reference_images.`);
    if (input.aspect_ratio) body.aspect_ratio = input.aspect_ratio;
    for (let index = 0; index < Math.min(refs.length, 4); index++) {
      body[index === 0 ? 'input_image' : `input_image_${index + 1}`] = await imageDataUri(refs[index]);
    }
  } else {
    if (input.aspect_ratio) throw new Error(`${model} uses pixel size (size) and does not support aspect_ratio; use flux-pro-1.1-ultra for ratio control.`);
    const [width, height] = (input.size ?? '1024x1024').split('x').map(Number);
    if ([width, height].some(value => !Number.isInteger(value) || value < 256 || value > 1440 || value % 32 !== 0)) throw new Error('Flux pixel size width and height must be multiples of 32 between 256 and 1440.');
    body.width = width;
    body.height = height;
    if (refs.length) body.image_prompt = await imageDataUri(refs[0]);
  }
  return submit(key, model, body, input);
}

/** Edits one image through FLUX.1 Kontext (text instruction plus the source image). */
export async function editImage(input: { prompt: string; image: string; model?: string; aspect_ratio?: string; seed?: number; file_name?: string }): Promise<ProviderResult> {
  const model = input.model ?? 'flux-kontext-pro';
  if (model !== 'flux-kontext-pro' && model !== 'flux-kontext-max' && model !== 'flux-2-pro') throw new Error(`Flux image editing only supports flux-kontext-pro, flux-kontext-max or flux-2-pro; current model is ${model}.`);
  return generateImage({ provider: 'flux', prompt: input.prompt, model, reference_images: [input.image], aspect_ratio: input.aspect_ratio, seed: input.seed, file_name: input.file_name });
}
