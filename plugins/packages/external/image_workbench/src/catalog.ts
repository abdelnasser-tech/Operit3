import type { EditRequest, InterrogateRequest, OutpaintRequest, Provider, ProviderId, ImageRequest, RemoveBackgroundRequest, UpscaleRequest, VectorizeRequest, VideoProvider, VideoProviderId, VideoRequest } from './model';

export const PACKAGE_NAME = 'image_workbench';
export const PROVIDERS: Provider[] = [
  { id: 'openai', title: 'OpenAI', description: 'OpenAI and compatible image APIs', model: 'gpt-image-1', apiKey: 'OPENAI_API_KEY', endpointKey: 'OPENAI_API_BASE_URL', endpoint: 'https://api.openai.com', options: ['size'] },
  { id: 'qwen', title: 'Qwen', description: 'Bailian / Wan, supports negative prompts', model: 'qwen-image-plus', apiKey: 'DASHSCOPE_API_KEY', endpointKey: 'DASHSCOPE_API_BASE_URL', endpoint: 'https://dashscope.aliyuncs.com', options: ['size', 'count', 'negative_prompt', 'optimize_prompt', 'watermark'] },
  { id: 'zhipu', title: 'Zhipu', description: 'GLM Image generation', model: 'glm-image', apiKey: 'ZHIPU_API_KEY', options: ['size'] },
  { id: 'xai', title: 'xAI / Grok', description: 'Image generation, can also switch to video', model: 'grok-2-image-1212', apiKey: 'XAI_API_KEY', options: ['size'] },
  { id: 'minimax', title: 'MiniMax', description: 'Text to image, reference images and batch generation', model: 'image-01', apiKey: 'MINIMAX_API_KEY', endpointKey: 'MINIMAX_API_BASE_URL', endpoint: 'https://api.minimaxi.com', options: ['size', 'aspect_ratio', 'count', 'optimize_prompt', 'watermark', 'seed', 'reference_images'] },
  { id: 'nanobanana', title: 'Nano Banana', description: 'Grsai API, supports reference images and high resolution', model: 'nano-banana-pro', apiKey: 'NANOBANANA_API_KEY', endpointKey: 'NANOBANANA_API_BASE_URL', endpoint: 'https://grsai.dakka.com.cn', options: ['aspect_ratio', 'resolution', 'reference_images'] },
  { id: 'flux', title: 'Flux', description: 'Black Forest Labs FLUX, x-key auth; Kontext models can edit images', model: 'flux-pro-1.1', apiKey: 'BFL_API_KEY', endpointKey: 'BFL_API_BASE_URL', endpoint: 'https://api.bfl.ai', options: ['size', 'aspect_ratio', 'seed', 'optimize_prompt', 'reference_images'] },
  { id: 'qwen_edit', title: 'Qwen Image Edit', description: 'Qwen Image Edit, needs a reference image; edit, change outfits, change text', model: 'qwen-image-edit-plus', apiKey: 'DASHSCOPE_API_KEY', endpointKey: 'DASHSCOPE_API_BASE_URL', endpoint: 'https://dashscope.aliyuncs.com', options: ['size', 'count', 'negative_prompt', 'optimize_prompt', 'watermark', 'reference_images'] },
  { id: 'zimage', title: 'Z-Image', description: 'Qwen Z-Image Turbo, lightweight fast text to image', model: 'z-image-turbo', apiKey: 'DASHSCOPE_API_KEY', endpointKey: 'DASHSCOPE_API_BASE_URL', endpoint: 'https://dashscope.aliyuncs.com', options: ['size', 'aspect_ratio', 'seed', 'optimize_prompt'] },
  { id: 'recraft', title: 'Recraft', description: 'Recraft V3/V4, styles, negative prompts and SVG vectors', model: 'recraftv3', apiKey: 'RECRAFT_API_KEY', options: ['size', 'count', 'negative_prompt', 'style', 'substyle', 'reference_images'] },
];

export const VIDEO_PROVIDERS: VideoProvider[] = [
  { id: 'xai', title: 'xAI / Grok', description: 'Grok video, text to video, image to video and video editing', model: 'grok-imagine-video', apiKey: 'XAI_API_KEY', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'reference_video'] },
  { id: 'veo', title: 'Google Veo / Omni', description: 'Gemini Omni 1.2 Flash video with native audio; Veo 3.1 preview is retired', model: 'gemini-omni-1.2-flash', apiKey: 'GEMINI_API_KEY', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'reference_video'] },
  { id: 'wan', title: 'Wan', description: 'Alibaba Wan 2.7 text and image to video, first frame optional', model: 'wan2.7-t2v', apiKey: 'DASHSCOPE_API_KEY', endpointKey: 'DASHSCOPE_API_BASE_URL', endpoint: 'https://dashscope.aliyuncs.com', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'negative_prompt', 'seed', 'optimize_prompt', 'watermark'] },
  { id: 'pixverse', title: 'PixVerse', description: 'PixVerse OpenAPI v2, text and image to video', model: 'v6', apiKey: 'PIXVERSE_API_KEY', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'negative_prompt', 'seed'] },
  { id: 'minimax_video', title: 'MiniMax Video', description: 'MiniMax Hailuo video, text to video and first-frame image to video', model: 'MiniMax-Hailuo-02', apiKey: 'MINIMAX_API_KEY', endpointKey: 'MINIMAX_VIDEO_API_BASE_URL', endpoint: 'https://api.minimax.chat', options: ['resolution', 'duration', 'reference_image', 'optimize_prompt'] },
  { id: 'kling', title: 'Kling', description: 'Kling official API, text and image to video; Access Key and Secret Key sign the JWT', model: 'kling-v2-5-turbo', apiKey: 'KLING_ACCESS_KEY', endpointKey: 'KLING_API_BASE_URL', endpoint: 'https://api.klingai.com', options: ['aspect_ratio', 'duration', 'reference_image', 'negative_prompt', 'mode', 'cfg_scale'] },
  { id: 'luma', title: 'Luma Dream Machine', description: 'Luma Ray text and first-frame image to video, can loop', model: 'ray-2', apiKey: 'LUMA_API_KEY', endpointKey: 'LUMA_API_BASE_URL', endpoint: 'https://api.lumalabs.ai', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'loop'] },
  { id: 'runway', title: 'Runway', description: 'Runway Gen-4.5 and other models, text and image to video; model can switch to other Runway video models', model: 'gen4.5', apiKey: 'RUNWAYML_API_SECRET', options: ['aspect_ratio', 'duration', 'reference_image', 'negative_prompt', 'seed'] },
  { id: 'fal', title: 'fal', description: 'fal queue API; model is the fal endpoint ID, default Seedance 2.5 Flash, any fal video model can be used', model: 'bytedance/seedance-2.5/flash/text-to-video', apiKey: 'FAL_KEY', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'negative_prompt', 'seed', 'generate_audio'] },
  { id: 'seedance', title: 'Seedance (BytePlus)', description: 'ByteDance Seedance direct to BytePlus ModelArk, text, first-frame image and reference video; BytePlus regions exclude the United States, US users should use Seedance on fal', model: 'dreamina-seedance-2-5-260628', apiKey: 'SEEDANCE_API_KEY', endpointKey: 'SEEDANCE_API_BASE_URL', endpoint: 'https://ark.ap-southeast.bytepluses.com/api/v3', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'reference_video', 'seed', 'watermark', 'generate_audio'] },
];

/** Resolves a provider by its exact public identifier. */
export function providerById(id: string): Provider {
  const provider = PROVIDERS.find(item => item.id === id);
  if (!provider) throw new Error(`Unknown image provider: ${id}`);
  return provider;
}

/** Resolves a video provider by its exact public identifier. */
export function videoProviderById(id: string): VideoProvider {
  const provider = VIDEO_PROVIDERS.find(item => item.id === id);
  if (!provider) throw new Error(`Unknown video provider: ${id}`);
  return provider;
}

/** Resolves any image or video provider for display (history cards, errors). */
export function displayProvider(id: string): { title: string; model: string } {
  return PROVIDERS.find(item => item.id === id) ?? VIDEO_PROVIDERS.find(item => item.id === id) ?? { title: id, model: '' };
}

const COUNT_LIMITS: Record<string, number> = { minimax: 9, recraft: 6 };

/** Rejects malformed shared strings and invalid output names before any paid request. */
function validateCommon(input: { prompt: string; model?: string; file_name?: string }): void {
  if (typeof input.prompt !== 'string' || !input.prompt.trim()) throw new Error('Enter a prompt.');
  if (input.model !== undefined && (typeof input.model !== 'string' || !input.model.trim())) throw new Error('Model name must not be empty.');
  if (input.file_name !== undefined && (typeof input.file_name !== 'string' || !input.file_name.trim() || /[\\/:*?"<>|]/.test(input.file_name) || ['.', '..'].includes(input.file_name.trim()))) throw new Error('Save name must not be empty or contain directories or special characters.');
}

/** Validates shared input before any provider can issue a request or upload a file. */
export function validateImageRequest(input: ImageRequest): Provider {
  const provider = providerById(input.provider);
  validateCommon(input);
  const allowed = new Set<string>(['provider', 'prompt', 'model', 'file_name', ...provider.options]);
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined && !allowed.has(key)) throw new Error(`${provider.title} does not support parameter ${key}.`);
  }
  for (const key of ['size', 'aspect_ratio', 'resolution', 'negative_prompt', 'style', 'substyle'] as const) {
    if (input[key] !== undefined && (typeof input[key] !== 'string' || !input[key]!.trim())) throw new Error(`${key} needs non-empty text.`);
  }
  const countLimit = COUNT_LIMITS[provider.id] ?? 4;
  if (input.count !== undefined && (!Number.isInteger(input.count) || input.count < 1 || input.count > countLimit)) throw new Error(`Image count is outside the range allowed by the selected provider (1-${countLimit}).`);
  if (input.seed !== undefined && !Number.isInteger(input.seed)) throw new Error('Seed must be an integer.');
  for (const key of ['optimize_prompt', 'watermark'] as const) {
    if (input[key] !== undefined && typeof input[key] !== 'boolean') throw new Error(`${key} must be a boolean.`);
  }
  if (input.size !== undefined && !/^\d+x\d+$/.test(input.size)) throw new Error('Size format should be 1024x1024.');
  if (input.reference_images !== undefined && (!Array.isArray(input.reference_images) || input.reference_images.some(uri => typeof uri !== 'string' || !uri.trim()))) throw new Error('Reference images must be an array of non-empty URLs or VFS paths.');
  if (provider.id === 'qwen_edit' && (!input.reference_images || input.reference_images.length === 0)) throw new Error('Qwen Image Edit needs at least one reference image; fill reference_images.');
  if (provider.id === 'flux' && input.aspect_ratio !== undefined) {
    const model = input.model ?? provider.model;
    if (!/ultra|kontext|flux-2/.test(model)) throw new Error(`${model} uses pixel size (size) and does not support aspect_ratio; use flux-pro-1.1-ultra for ratio control.`);
  }
  if (provider.id === 'zimage' && input.size !== undefined && input.aspect_ratio !== undefined) throw new Error('Z-Image pixel size and aspect ratio can only use one of the two.');
  return provider;
}

/** Applies the same validation boundary to workbench and assistant video requests. */
export function validateVideoRequest(input: VideoRequest): VideoProvider {
  const provider = videoProviderById(input.provider);
  validateCommon(input);
  const allowed = new Set(['provider', 'prompt', 'model', 'file_name', ...provider.options]);
  for (const [key, value] of Object.entries(input)) if (value !== undefined && !allowed.has(key)) throw new Error(`Video generation does not support parameter ${key}.`);
  for (const key of ['aspect_ratio', 'resolution', 'reference_image', 'reference_video', 'negative_prompt', 'mode'] as const) if (input[key] !== undefined && (typeof input[key] !== 'string' || !input[key]!.trim())) throw new Error(`${key} needs non-empty text.`);
  if (input.seed !== undefined && !Number.isInteger(input.seed)) throw new Error('Seed must be an integer.');
  if (input.cfg_scale !== undefined && (typeof input.cfg_scale !== 'number' || !Number.isFinite(input.cfg_scale))) throw new Error('cfg_scale must be a number.');
  for (const key of ['optimize_prompt', 'watermark', 'loop', 'generate_audio'] as const) {
    if (input[key] !== undefined && typeof input[key] !== 'boolean') throw new Error(`${key} must be a boolean.`);
  }
  if (input.reference_image && input.reference_video) throw new Error('Choose only one of reference image and reference video.');
  if (input.reference_video && !/^https?:\/\//.test(input.reference_video) && (provider.id === 'xai' || provider.id === 'seedance')) throw new Error('Reference video needs a public URL.');
  if (input.duration !== undefined && !Number.isInteger(input.duration)) throw new Error('Video duration should be whole seconds.');
  return provider;
}

/** Validates one image edit before any provider call. */
export function validateEditRequest(input: EditRequest): void {
  if (!['flux', 'qwen_edit', 'recraft'].includes(input.provider)) throw new Error(`Image editing does not support ${input.provider}.`);
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('Enter the image to edit (URL or VFS path).');
  validateCommon(input);
  if (input.mask !== undefined && input.provider !== 'recraft') throw new Error('Mask is only supported by Recraft inpaint; for Flux and Qwen, describe the region to change in the prompt.');
  if (input.seed !== undefined && !Number.isInteger(input.seed)) throw new Error('Seed must be an integer.');
}

/** Validates one outpaint request before any provider call. */
export function validateOutpaintRequest(input: OutpaintRequest): void {
  if (!['flux', 'qwen_edit', 'recraft'].includes(input.provider)) throw new Error(`Outpaint does not support ${input.provider}.`);
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('Enter the image to extend (URL or VFS path).');
  if (input.prompt !== undefined && (typeof input.prompt !== 'string' || !input.prompt.trim())) throw new Error('Extension description needs non-empty text.');
  if (input.model !== undefined && (typeof input.model !== 'string' || !input.model.trim())) throw new Error('Model name must not be empty.');
  if (input.direction !== undefined && !['left', 'right', 'top', 'bottom', 'all'].includes(input.direction)) throw new Error('Extension direction should be left, right, top, bottom or all.');
  if (input.expand_ratio !== undefined && (typeof input.expand_ratio !== 'number' || input.expand_ratio <= 1 || input.expand_ratio > 3)) throw new Error('Expand ratio should be a number greater than 1 and at most 3.');
  if (input.size !== undefined && !/^\d+x\d+$/.test(input.size)) throw new Error('Size format should be 1024x1024.');
  validateCommon({ prompt: input.prompt ?? 'extend', model: input.model, file_name: input.file_name });
}

/** Validates one upscale request: only Recraft exposes a hosted upscale endpoint. */
export function validateUpscaleRequest(input: UpscaleRequest): void {
  if (input.provider !== 'recraft') throw new Error('Upscale only supports Recraft (crispUpscale / creativeUpscale); Flux and Qwen have no hosted upscale API.');
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('Enter the image to upscale (URL or VFS path).');
  if (input.mode !== undefined && !['crisp', 'creative'].includes(input.mode)) throw new Error('Upscale mode should be crisp or creative.');
}

/** Validates one vectorize request: only Recraft exposes a hosted vectorize endpoint. */
export function validateVectorizeRequest(input: VectorizeRequest): void {
  if (input.provider !== 'recraft') throw new Error('Vectorize only supports Recraft.');
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('Enter the image to vectorize (URL or VFS path).');
  if (input.vectorizer !== undefined && !['v1', 'v1_pro'].includes(input.vectorizer)) throw new Error('Vectorizer should be v1 or v1_pro.');
}

/** Validates one background-removal request: only Recraft exposes it here. */
export function validateRemoveBackgroundRequest(input: RemoveBackgroundRequest): void {
  if (input.provider !== 'recraft') throw new Error('Background removal only supports Recraft.');
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('Enter the image to remove the background from (URL or VFS path).');
}

/** Validates one prompt-interrogation request. */
export function validateInterrogateRequest(input: InterrogateRequest): void {
  if (!['openai', 'qwen', 'xai'].includes(input.provider)) throw new Error(`Prompt interrogation does not support ${input.provider}.`);
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('Enter the image to describe (URL or VFS path).');
  if (input.detail !== undefined && !['short', 'detailed'].includes(input.detail)) throw new Error('detail should be short or detailed.');
}

/** Converts visible form values to the same typed request accepted by AI tool calls. */
export function imageRequestFromFields(provider: ProviderId, prompt: string, fields: Record<string, string>): ImageRequest {
  const request: Record<string, unknown> = { provider, prompt };
  for (const [key, value] of Object.entries(fields)) {
    if (!value.trim()) continue;
    if (key === 'count' || key === 'seed') request[key] = Number(value);
    else if (key === 'optimize_prompt' || key === 'watermark') {
      if (value !== 'true' && value !== 'false') throw new Error(`${key} choose on or off.`);
      request[key] = value === 'true';
    } else if (key === 'reference_images') request[key] = value.split('\n').map(uri => uri.trim()).filter(Boolean);
    else request[key] = value.trim();
  }
  const typed = request as unknown as ImageRequest;
  validateImageRequest(typed);
  return typed;
}
