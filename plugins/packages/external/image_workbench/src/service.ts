import { PROVIDERS, VIDEO_PROVIDERS, validateEditRequest, validateImageRequest, validateInterrogateRequest, validateOutpaintRequest, validateRemoveBackgroundRequest, validateUpscaleRequest, validateVectorizeRequest, validateVideoRequest } from './catalog';
import type { EditRequest, GeneratedAsset, GenerationResult, ImageRequest, InterrogateRequest, InterrogateResult, OutpaintRequest, Provider, ProviderId, RemoveBackgroundRequest, UpscaleRequest, VectorizeRequest, VideoProvider, VideoProviderId, VideoRequest } from './model';
import { generateImage as openai } from './providers/openai_draw';
import { generateImage as qwen } from './providers/qwen_draw';
import { generateImage as zhipu } from './providers/zhipu_draw';
import { generateImage as xai, generateVideo as xaiVideo } from './providers/xai_draw';
import { generateImage as minimax } from './providers/minimax_draw';
import { generateImage as nanobanana } from './providers/nanobanana_draw';
import { editImage as fluxEdit, generateImage as flux } from './providers/flux_draw';
import { editImage as qwenEdit, generateImage as qwenEditImage } from './providers/qwen_edit_draw';
import { generateImage as zimage } from './providers/zimage_draw';
import { editImage as recraftEdit, generateImage as recraft, outpaintImage as recraftOutpaint, removeBackgroundImage as recraftRemoveBackground, upscaleImage as recraftUpscale, vectorizeImage as recraftVectorize } from './providers/recraft_draw';
import { generateVideo as veoVideo } from './providers/veo_draw';
import { generateVideo as wanVideo } from './providers/wan_draw';
import { generateVideo as pixverseVideo } from './providers/pixverse_draw';
import { generateVideo as minimaxVideo } from './providers/minimax_video_draw';
import { generateVideo as klingVideo, klingHeaders } from './providers/kling_draw';
import { generateVideo as lumaVideo } from './providers/luma_draw';
import { generateVideo as runwayVideo, runwayHeaders } from './providers/runway_draw';
import { generateVideo as falVideo } from './providers/fal_draw';
import { generateVideo as seedanceVideo } from './providers/seedance_draw';
import { interrogateImage as interrogateWithVision } from './providers/interrogate';
import { probe } from './providers/shared';
import type { ProviderResult, ResolvedImageRequest } from './providers/shared';

const ADAPTERS: Record<ImageRequest['provider'], (input: ResolvedImageRequest) => Promise<ProviderResult>> = { openai, qwen, zhipu, xai, minimax, nanobanana, flux, qwen_edit: qwenEditImage, zimage, recraft };
const VIDEO_ADAPTERS: Record<VideoProviderId, (input: VideoRequest & { model: string }) => Promise<ProviderResult>> = { xai: xaiVideo, veo: veoVideo, wan: wanVideo, pixverse: pixverseVideo, minimax_video: minimaxVideo, kling: klingVideo, luma: lumaVideo, runway: runwayVideo, fal: falVideo, seedance: seedanceVideo };
const VIDEO_DEFAULT_MODELS: Record<VideoProviderId, string> = { xai: 'grok-imagine-video', veo: 'gemini-omni-1.2-flash', wan: 'wan2.7-t2v', pixverse: 'v6', minimax_video: 'MiniMax-Hailuo-02', kling: 'kling-v2-5-turbo', luma: 'ray-2', runway: 'gen4.5', fal: 'bytedance/seedance-2.5/flash/text-to-video', seedance: 'dreamina-seedance-2-5-260628' };
/** Image providers whose reference images are uploaded through Beeimg. Flux, Qwen Edit video and xAI use data URIs instead. */
const BEEIMG_IMAGE_PROVIDERS: ProviderId[] = ['minimax', 'nanobanana', 'qwen_edit', 'recraft'];

/** Reports available generation methods and credential readiness without disclosing secrets. */
export function listMethods() {
  const image = PROVIDERS.map(provider => ({ kind: 'image' as const, ...provider, configured: !!getEnv(provider.apiKey)?.trim(), video: false }));
  const video = VIDEO_PROVIDERS.map(provider => ({ kind: 'video' as const, ...provider, configured: !!getEnv(provider.apiKey)?.trim(), video: true }));
  return [...image, ...video];
}

/** Requires only the selected provider's credential before starting network or file operations. */
function requireCredentials(provider: Provider | VideoProvider, references: string[] = []): void {
  if (!getEnv(provider.apiKey)?.trim()) throw new Error(`Configure the ${provider.title} API key in Image Workbench.`);
  if (provider.id === 'kling' && !getEnv('KLING_SECRET_KEY')?.trim()) throw new Error('Kling needs both KLING_ACCESS_KEY and KLING_SECRET_KEY configured; together they sign the JWT.');
  if (references.some(uri => !/^https?:\/\//.test(uri)) && !getEnv('BEEIMG_API_KEY')?.trim()) throw new Error('Using a local reference image needs a Beeimg API key configured first; the reference image is uploaded to Beeimg.');
}

/** Builds one stable asset contract for workbench previews and assistant responses. */
function result(provider: Provider | VideoProvider, kind: 'image' | 'video', raw: ProviderResult): GenerationResult {
  const paths = raw.files.map(file => file.file_path);
  if (paths.length === 0 || paths.some(path => typeof path !== 'string' || !path)) throw new Error('The generation service returned no valid file path.');
  const assets: GeneratedAsset[] = paths.map(uri => ({ uri, markdown: kind === 'image' ? `![Generated image](${uri})` : `<video controls src="${uri}"></video>` }));
  return { provider: provider.id, kind, prompt: raw.prompt, model: raw.model, assets, markdown: assets.map(asset => asset.markdown).join('\n\n'), created_at: Date.now() };
}

/** Translates the shared image request into the selected provider's transport exactly once. */
export async function generateImage(input: ImageRequest): Promise<GenerationResult> {
  const provider = validateImageRequest(input);
  requireCredentials(provider, BEEIMG_IMAGE_PROVIDERS.includes(provider.id) ? input.reference_images : []);
  const request = { ...input, prompt: input.prompt.trim(), model: input.model === undefined ? provider.model : input.model.trim() };
  return result(provider, 'image', await ADAPTERS[provider.id](request));
}

/** Dispatches video generation to the selected provider's async job transport. */
export async function generateVideo(input: VideoRequest): Promise<GenerationResult> {
  const provider = validateVideoRequest(input);
  requireCredentials(provider, provider.id === 'luma' && input.reference_image ? [input.reference_image] : []);
  const model = input.model === undefined ? VIDEO_DEFAULT_MODELS[provider.id] : input.model.trim();
  return result(provider, 'video', await VIDEO_ADAPTERS[provider.id]({ ...input, prompt: input.prompt.trim(), model }));
}

/** Edits one image: Flux Kontext, Qwen Image Edit, or Recraft imageToImage/inpaint. */
export async function editImage(input: EditRequest): Promise<GenerationResult> {
  validateEditRequest(input);
  const provider = PROVIDERS.find(item => item.id === input.provider)!;
  const local = [input.image, input.mask].filter((uri): uri is string => typeof uri === 'string' && !/^https?:\/\//.test(uri));
  requireCredentials(provider, (provider.id === 'qwen_edit' || provider.id === 'recraft') ? local : []);
  const prompt = input.prompt.trim();
  if (input.provider === 'flux') return result(provider, 'image', await fluxEdit({ prompt, image: input.image, model: input.model, aspect_ratio: input.aspect_ratio, seed: input.seed, file_name: input.file_name }));
  if (input.provider === 'qwen_edit') return result(provider, 'image', await qwenEdit({ prompt, image: input.image, model: input.model, file_name: input.file_name }));
  return result(provider, 'image', await recraftEdit({ prompt, image: input.image, model: input.model, mask: input.mask, file_name: input.file_name }));
}

/** Extends an image beyond its borders. Recraft has a native outpaint endpoint; Flux and Qwen do it as a prompt-driven edit. */
export async function outpaintImage(input: OutpaintRequest): Promise<GenerationResult> {
  validateOutpaintRequest(input);
  const provider = PROVIDERS.find(item => item.id === input.provider)!;
  const local = !/^https?:\/\//.test(input.image) ? [input.image] : [];
  requireCredentials(provider, (provider.id === 'qwen_edit' || provider.id === 'recraft') ? local : []);
  if (input.provider === 'recraft') return result(provider, 'image', await recraftOutpaint({ image: input.image, prompt: input.prompt, model: input.model, size: input.size, file_name: input.file_name }));
  const direction = input.direction ?? 'all';
  const prompt = `Outpaint: expand the canvas ${direction === 'all' ? 'in all directions' : `toward the ${direction}`}${input.expand_ratio ? ` by a factor of ${input.expand_ratio}` : ''} and continue the scene seamlessly, matching the original style, lighting and perspective. ${input.prompt ?? ''}`.trim();
  if (input.provider === 'flux') return result(provider, 'image', await fluxEdit({ prompt, image: input.image, model: input.model, file_name: input.file_name }));
  return result(provider, 'image', await qwenEdit({ prompt, image: input.image, model: input.model, file_name: input.file_name }));
}

/** Upscales one image through Recraft crisp (structure-preserving) or creative (detail-regenerating) upscale. */
export async function upscaleImage(input: UpscaleRequest): Promise<GenerationResult> {
  validateUpscaleRequest(input);
  const provider = PROVIDERS.find(item => item.id === 'recraft')!;
  requireCredentials(provider, !/^https?:\/\//.test(input.image) ? [input.image] : []);
  return result(provider, 'image', await recraftUpscale({ image: input.image, mode: input.mode, file_name: input.file_name }));
}

/** Converts one raster image to SVG through Recraft vectorize. */
export async function vectorizeImage(input: VectorizeRequest): Promise<GenerationResult> {
  validateVectorizeRequest(input);
  const provider = PROVIDERS.find(item => item.id === 'recraft')!;
  requireCredentials(provider, !/^https?:\/\//.test(input.image) ? [input.image] : []);
  return result(provider, 'image', await recraftVectorize({ image: input.image, vectorizer: input.vectorizer, file_name: input.file_name }));
}

/** Removes the background of one image through Recraft removeBackground. */
export async function removeBackgroundImage(input: RemoveBackgroundRequest): Promise<GenerationResult> {
  validateRemoveBackgroundRequest(input);
  const provider = PROVIDERS.find(item => item.id === 'recraft')!;
  requireCredentials(provider, !/^https?:\/\//.test(input.image) ? [input.image] : []);
  return result(provider, 'image', await recraftRemoveBackground({ image: input.image, file_name: input.file_name }));
}

/** Describes an image back into a text-to-image prompt through a vision chat model. */
export async function interrogateImage(input: InterrogateRequest): Promise<InterrogateResult> {
  validateInterrogateRequest(input);
  const provider = PROVIDERS.find(item => item.id === input.provider)!;
  requireCredentials(provider);
  return interrogateWithVision({ provider: input.provider, image: input.image, model: input.model, detail: input.detail });
}

/**
 * Tests one provider's API key without spending a generation: an authenticated
 * probe call. HTTP 401/403 means the key was rejected; any other status means
 * the key was accepted and the endpoint is reachable. This is an auth probe,
 * not a generation, and it never returns the key.
 */
export async function testKey(providerId: string): Promise<{ provider: string; authenticated: boolean; probe_status: number; note: string }> {
  const imageProvider = PROVIDERS.find(item => item.id === providerId);
  const videoProvider = imageProvider ? undefined : VIDEO_PROVIDERS.find(item => item.id === providerId);
  const provider = imageProvider ?? videoProvider;
  if (!provider) throw new Error(`Unknown provider: ${providerId}`);
  const key = getEnv(provider.apiKey)?.trim();
  if (!key) throw new Error(`Configure the ${provider.title} API key in Image Workbench.`);
  const base = (provider.endpointKey && getEnv(provider.endpointKey)?.trim()) || provider.endpoint || '';
  let url: string;
  let headers: Record<string, string>;
  switch (provider.id) {
    case 'openai': url = `${base.replace(/\/+$/, '')}/v1/models`; headers = { Authorization: `Bearer ${key}` }; break;
    case 'xai': url = 'https://api.x.ai/v1/models'; headers = { Authorization: `Bearer ${key}` }; break;
    case 'zhipu': url = 'https://open.bigmodel.cn/api/paas/v4/models'; headers = { Authorization: `Bearer ${key}` }; break;
    case 'flux': url = 'https://api.bfl.ai/v1/get_result?id=00000000-0000-0000-0000-000000000000'; headers = { 'x-key': key }; break;
    case 'recraft': url = 'https://external.api.recraft.ai/v1/images/generations'; headers = { Authorization: `Bearer ${key}` }; break;
    case 'veo': url = 'https://generativelanguage.googleapis.com/v1beta/models'; headers = { 'x-goog-api-key': key }; break;
    case 'pixverse': url = 'https://app-api.pixverse.ai/openapi/v2/video/result/0'; headers = { 'API-KEY': key, 'Ai-trace-id': `probe-${Date.now()}` }; break;
    case 'minimax_video': url = 'https://api.minimax.chat/v1/files/retrieve?file_id=probe'; headers = { Authorization: `Bearer ${key}` }; break;
    case 'qwen': case 'qwen_edit': case 'zimage': case 'wan': url = `${(base || 'https://dashscope.aliyuncs.com').replace(/\/+$/, '')}/api/v1/tasks/00000000-0000-0000-0000-000000000000`; headers = { Authorization: `Bearer ${key}` }; break;
    case 'minimax': url = 'https://api.minimax.chat/v1/files/retrieve?file_id=probe'; headers = { Authorization: `Bearer ${key}` }; break;
    case 'kling': url = `${(base || 'https://api.klingai.com').replace(/\/+$/, '')}/v1/videos/text2video/probe`; headers = klingHeaders(); break;
    case 'luma': url = `${(base || 'https://api.lumalabs.ai').replace(/\/+$/, '')}/dream-machine/v1/generations?limit=1`; headers = { Authorization: `Bearer ${key}` }; break;
    case 'runway': url = 'https://api.dev.runwayml.com/v1/tasks/probe'; headers = runwayHeaders(key); break;
    case 'fal': url = 'https://queue.fal.run/fal-ai/flux/requests/probe/status'; headers = { Authorization: `Key ${key}` }; break;
    case 'seedance': url = `${(base || 'https://ark.ap-southeast.bytepluses.com/api/v3').replace(/\/+$/, '')}/contents/generations/tasks/probe`; headers = { Authorization: `Bearer ${key}` }; break;
    default: url = `${(base || 'https://grsai.dakka.com.cn').replace(/\/+$/, '')}/v1/draw/nano-banana`; headers = { Authorization: `Bearer ${key}` }; break;
  }
  const { status } = await probe(url, headers);
  if (status === 401 || status === 403) throw new Error(`The ${provider.title} API key was rejected (HTTP ${status}); check that the key is correct, belongs to this service, and has enough balance.`);
  return { provider: provider.id, authenticated: true, probe_status: status, note: 'The key passed the auth probe (no generation cost); the probe does not guarantee generation will succeed, and balance and model permissions follow the service response.' };
}
