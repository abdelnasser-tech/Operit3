import { apiKey, referenceUrls, request, requiredString, saveBase64, saveRemote } from './shared';
import type { ProviderResult, ResolvedImageRequest, SavedFile } from './shared';

const BASE = 'https://external.api.recraft.ai/v1';

type RecraftImage = { b64_json?: string; url?: string };
type GenerationResponse = { data?: RecraftImage[] };
type ProcessResponse = { image?: RecraftImage };

/** Saves one Recraft image payload, preferring base64 when the service returns it. */
async function saveImage(payload: RecraftImage | undefined, extension: 'png' | 'svg', fileName?: string): Promise<SavedFile> {
  if (!payload || (!payload.b64_json && !payload.url)) throw new Error('Recraft returned no image.');
  return payload.b64_json ? saveBase64('recraft', payload.b64_json, extension, fileName) : saveRemote('recraft', payload.url!, extension, fileName);
}

/** Resolves a local image to a public URL through the shared Beeimg upload, leaving URLs unchanged. */
async function imageUrl(image: string): Promise<string> {
  if (/^https?:\/\//.test(image)) return image;
  return (await referenceUrls([image]))[0];
}

/**
 * Generates through the Recraft API (RECRAFT_API_KEY, Bearer, sync).
 * recraftv3 supports style/substyle and negative_prompt; recraftv4* models do
 * not accept style/substyle. Models ending in _vector return SVG; raster
 * models return PNG (image_format png, n 1-6).
 */
export async function generateImage(input: ResolvedImageRequest): Promise<ProviderResult> {
  if ((input.style || input.substyle) && /^recraftv4/.test(input.model)) throw new Error('style/substyle only apply to Recraft V2/V3 models; for V4 models use style_id or a reference image, or switch to recraftv3.');
  const isVector = /vector/i.test(input.model);
  const body: Record<string, unknown> = { prompt: input.prompt, model: input.model, size: input.size ?? '1024x1024', n: input.count ?? 1, response_format: 'b64_json' };
  if (!isVector) body.image_format = 'png';
  if (input.style) body.style = input.style;
  if (input.substyle) body.substyle = input.substyle;
  if (input.negative_prompt) body.negative_prompt = input.negative_prompt;
  if (input.reference_images?.length) body.style_reference_urls = await referenceUrls(input.reference_images);
  const response = await request<GenerationResponse>(`${BASE}/images/generations`, apiKey('RECRAFT_API_KEY'), body);
  if (!Array.isArray(response.data) || response.data.length === 0) throw new Error('Recraft returned no generated image.');
  const files: SavedFile[] = [];
  for (const item of response.data) files.push(await saveImage(item, isVector ? 'svg' : 'png', input.file_name));
  return { prompt: input.prompt, model: input.model, files };
}

/** Edits an image with Recraft imageToImage, or inpaint when a mask image is supplied. */
export async function editImage(input: { prompt: string; image: string; model?: string; mask?: string; file_name?: string }): Promise<ProviderResult> {
  const key = apiKey('RECRAFT_API_KEY');
  const model = input.model ?? 'recraftv3';
  const url = await imageUrl(input.image);
  let payload: RecraftImage | undefined;
  if (input.mask) {
    const response = await request<GenerationResponse>(`${BASE}/images/inpaint`, key, { image_url: url, mask_url: await imageUrl(input.mask), prompt: input.prompt, model, response_format: 'b64_json' });
    payload = response.data?.[0];
  } else {
    const response = await request<GenerationResponse>(`${BASE}/images/imageToImage`, key, { image_url: url, prompt: input.prompt, model, response_format: 'b64_json' });
    payload = response.data?.[0];
  }
  return { prompt: input.prompt, model, files: [await saveImage(payload, /vector/i.test(model) ? 'svg' : 'png', input.file_name)] };
}

/** Extends an image beyond its borders through the Recraft outpaint endpoint. */
export async function outpaintImage(input: { image: string; prompt?: string; model?: string; size?: string; file_name?: string }): Promise<ProviderResult> {
  const model = input.model ?? 'recraftv3';
  const response = await request<GenerationResponse>(`${BASE}/images/outpaint`, apiKey('RECRAFT_API_KEY'), { image_url: await imageUrl(input.image), prompt: input.prompt ?? 'Extend the image beyond its borders, continuing the scene seamlessly.', model, ...(input.size ? { size: input.size } : {}), response_format: 'b64_json' });
  return { prompt: input.prompt ?? 'Extend the image beyond its borders.', model, files: [await saveImage(response.data?.[0], /vector/i.test(model) ? 'svg' : 'png', input.file_name)] };
}

/** Upscales an image: crisp preserves structure, creative regenerates details. */
export async function upscaleImage(input: { image: string; mode?: 'crisp' | 'creative'; file_name?: string }): Promise<ProviderResult> {
  const mode = input.mode ?? 'crisp';
  const response = await request<ProcessResponse>(`${BASE}/images/${mode === 'creative' ? 'creativeUpscale' : 'crispUpscale'}`, apiKey('RECRAFT_API_KEY'), { image_url: await imageUrl(input.image), response_format: 'b64_json' });
  return { prompt: `Upscale (${mode}): ${input.image}`, model: 'recraftv3', files: [await saveImage(response.image, 'png', input.file_name)] };
}

/** Converts a raster image to SVG through the Recraft vectorize endpoint. */
export async function vectorizeImage(input: { image: string; vectorizer?: 'v1' | 'v1_pro'; file_name?: string }): Promise<ProviderResult> {
  const response = await request<ProcessResponse>(`${BASE}/images/vectorize`, apiKey('RECRAFT_API_KEY'), { image_url: await imageUrl(input.image), vectorizer: input.vectorizer ?? 'v1' });
  return { prompt: `Vectorize: ${input.image}`, model: 'recraftv3', files: [await saveImage(response.image, 'svg', input.file_name)] };
}

/** Removes the background of an image through the Recraft removeBackground endpoint. */
export async function removeBackgroundImage(input: { image: string; file_name?: string }): Promise<ProviderResult> {
  const response = await request<ProcessResponse>(`${BASE}/images/removeBackground`, apiKey('RECRAFT_API_KEY'), { image_url: await imageUrl(input.image), response_format: 'b64_json' });
  return { prompt: `Remove background: ${input.image}`, model: 'recraftv3', files: [await saveImage(response.image, 'png', input.file_name)] };
}
