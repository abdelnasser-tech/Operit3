import type { EditRequest, InterrogateRequest, OutpaintRequest, Provider, ProviderId, ImageRequest, RemoveBackgroundRequest, UpscaleRequest, VectorizeRequest, VideoProvider, VideoProviderId, VideoRequest } from './model';

export const PACKAGE_NAME = 'image_workbench';
export const PROVIDERS: Provider[] = [
  { id: 'openai', title: 'OpenAI', description: 'OpenAI 与兼容图像接口', model: 'gpt-image-1', apiKey: 'OPENAI_API_KEY', endpointKey: 'OPENAI_API_BASE_URL', endpoint: 'https://api.openai.com', options: ['size'] },
  { id: 'qwen', title: '通义千问', description: '百炼 / 通义万相，支持负面提示词', model: 'qwen-image-plus', apiKey: 'DASHSCOPE_API_KEY', endpointKey: 'DASHSCOPE_API_BASE_URL', endpoint: 'https://dashscope.aliyuncs.com', options: ['size', 'count', 'negative_prompt', 'optimize_prompt', 'watermark'] },
  { id: 'zhipu', title: '智谱', description: 'GLM Image 图像生成', model: 'glm-image', apiKey: 'ZHIPU_API_KEY', options: ['size'] },
  { id: 'xai', title: 'xAI / Grok', description: '图像生成，也可切换到视频', model: 'grok-2-image-1212', apiKey: 'XAI_API_KEY', options: ['size'] },
  { id: 'minimax', title: 'MiniMax', description: '文生图、参考图与批量生成', model: 'image-01', apiKey: 'MINIMAX_API_KEY', endpointKey: 'MINIMAX_API_BASE_URL', endpoint: 'https://api.minimaxi.com', options: ['size', 'aspect_ratio', 'count', 'optimize_prompt', 'watermark', 'seed', 'reference_images'] },
  { id: 'nanobanana', title: 'Nano Banana', description: 'Grsai 接口，支持参考图与高分辨率', model: 'nano-banana-pro', apiKey: 'NANOBANANA_API_KEY', endpointKey: 'NANOBANANA_API_BASE_URL', endpoint: 'https://grsai.dakka.com.cn', options: ['aspect_ratio', 'resolution', 'reference_images'] },
  { id: 'flux', title: 'Flux', description: 'Black Forest Labs FLUX，x-key 认证；Kontext 模型可编辑图片', model: 'flux-pro-1.1', apiKey: 'BFL_API_KEY', endpointKey: 'BFL_API_BASE_URL', endpoint: 'https://api.bfl.ai', options: ['size', 'aspect_ratio', 'seed', 'optimize_prompt', 'reference_images'] },
  { id: 'qwen_edit', title: 'Qwen 图片编辑', description: 'Qwen Image Edit，需参考图；编辑、换装、改文字', model: 'qwen-image-edit-plus', apiKey: 'DASHSCOPE_API_KEY', endpointKey: 'DASHSCOPE_API_BASE_URL', endpoint: 'https://dashscope.aliyuncs.com', options: ['size', 'count', 'negative_prompt', 'optimize_prompt', 'watermark', 'reference_images'] },
  { id: 'zimage', title: 'Z-Image', description: '通义 Z-Image Turbo，轻量快速文生图', model: 'z-image-turbo', apiKey: 'DASHSCOPE_API_KEY', endpointKey: 'DASHSCOPE_API_BASE_URL', endpoint: 'https://dashscope.aliyuncs.com', options: ['size', 'aspect_ratio', 'seed', 'optimize_prompt'] },
  { id: 'recraft', title: 'Recraft', description: 'Recraft V3/V4，风格、负面提示词与 SVG 向量', model: 'recraftv3', apiKey: 'RECRAFT_API_KEY', options: ['size', 'count', 'negative_prompt', 'style', 'substyle', 'reference_images'] },
];

export const VIDEO_PROVIDERS: VideoProvider[] = [
  { id: 'xai', title: 'xAI / Grok', description: 'Grok 视频，文生、图生与视频编辑', model: 'grok-imagine-video', apiKey: 'XAI_API_KEY', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'reference_video'] },
  { id: 'veo', title: 'Google Veo / Omni', description: 'Gemini Omni 1.2 Flash 视频，带原生音频；Veo 3.1 预览已退役', model: 'gemini-omni-1.2-flash', apiKey: 'GEMINI_API_KEY', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'reference_video'] },
  { id: 'wan', title: 'Wan 万相', description: '阿里 Wan 2.7 文生与图生视频，首帧可选', model: 'wan2.7-t2v', apiKey: 'DASHSCOPE_API_KEY', endpointKey: 'DASHSCOPE_API_BASE_URL', endpoint: 'https://dashscope.aliyuncs.com', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'negative_prompt', 'seed', 'optimize_prompt', 'watermark'] },
  { id: 'pixverse', title: 'PixVerse', description: 'PixVerse OpenAPI v2，文生与图生视频', model: 'v6', apiKey: 'PIXVERSE_API_KEY', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'negative_prompt', 'seed'] },
  { id: 'minimax_video', title: 'MiniMax 视频', description: 'MiniMax Hailuo 视频，文生与首帧图生视频', model: 'MiniMax-Hailuo-02', apiKey: 'MINIMAX_API_KEY', endpointKey: 'MINIMAX_VIDEO_API_BASE_URL', endpoint: 'https://api.minimax.chat', options: ['resolution', 'duration', 'reference_image', 'optimize_prompt'] },
  { id: 'kling', title: 'Kling 可灵', description: 'Kling 官方 API，文生与图生视频；需 Access Key 与 Secret Key 签发 JWT', model: 'kling-v2-5-turbo', apiKey: 'KLING_ACCESS_KEY', endpointKey: 'KLING_API_BASE_URL', endpoint: 'https://api.klingai.com', options: ['aspect_ratio', 'duration', 'reference_image', 'negative_prompt', 'mode', 'cfg_scale'] },
  { id: 'luma', title: 'Luma Dream Machine', description: 'Luma Ray 文生与首帧图生视频，可循环', model: 'ray-2', apiKey: 'LUMA_API_KEY', endpointKey: 'LUMA_API_BASE_URL', endpoint: 'https://api.lumalabs.ai', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'loop'] },
  { id: 'runway', title: 'Runway', description: 'Runway Gen-4.5 等模型，文生与图生视频；model 可换 Runway 上的其他视频模型', model: 'gen4.5', apiKey: 'RUNWAYML_API_SECRET', options: ['aspect_ratio', 'duration', 'reference_image', 'negative_prompt', 'seed'] },
  { id: 'fal', title: 'fal', description: 'fal 队列 API；model 是 fal 端点 ID，默认 Seedance 2.5 Flash，可换任意 fal 视频模型', model: 'bytedance/seedance-2.5/flash/text-to-video', apiKey: 'FAL_KEY', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'negative_prompt', 'seed', 'generate_audio'] },
  { id: 'seedance', title: 'Seedance (BytePlus)', description: 'ByteDance Seedance 直连 BytePlus ModelArk，文生、首帧图生与参考视频；BytePlus 服务地区不含美国，美国用户请用 fal 的 Seedance', model: 'dreamina-seedance-2-5-260628', apiKey: 'SEEDANCE_API_KEY', endpointKey: 'SEEDANCE_API_BASE_URL', endpoint: 'https://ark.ap-southeast.bytepluses.com/api/v3', options: ['aspect_ratio', 'resolution', 'duration', 'reference_image', 'reference_video', 'seed', 'watermark', 'generate_audio'] },
];

/** Resolves a provider by its exact public identifier. */
export function providerById(id: string): Provider {
  const provider = PROVIDERS.find(item => item.id === id);
  if (!provider) throw new Error(`未知生图方式：${id}`);
  return provider;
}

/** Resolves a video provider by its exact public identifier. */
export function videoProviderById(id: string): VideoProvider {
  const provider = VIDEO_PROVIDERS.find(item => item.id === id);
  if (!provider) throw new Error(`未知视频方式：${id}`);
  return provider;
}

/** Resolves any image or video provider for display (history cards, errors). */
export function displayProvider(id: string): { title: string; model: string } {
  return PROVIDERS.find(item => item.id === id) ?? VIDEO_PROVIDERS.find(item => item.id === id) ?? { title: id, model: '' };
}

const COUNT_LIMITS: Record<string, number> = { minimax: 9, recraft: 6 };

/** Rejects malformed shared strings and invalid output names before any paid request. */
function validateCommon(input: { prompt: string; model?: string; file_name?: string }): void {
  if (typeof input.prompt !== 'string' || !input.prompt.trim()) throw new Error('请填写提示词。');
  if (input.model !== undefined && (typeof input.model !== 'string' || !input.model.trim())) throw new Error('模型名称不能为空。');
  if (input.file_name !== undefined && (typeof input.file_name !== 'string' || !input.file_name.trim() || /[\\/:*?"<>|]/.test(input.file_name) || ['.', '..'].includes(input.file_name.trim()))) throw new Error('保存名称不能为空或包含目录与特殊字符。');
}

/** Validates shared input before any provider can issue a request or upload a file. */
export function validateImageRequest(input: ImageRequest): Provider {
  const provider = providerById(input.provider);
  validateCommon(input);
  const allowed = new Set<string>(['provider', 'prompt', 'model', 'file_name', ...provider.options]);
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined && !allowed.has(key)) throw new Error(`${provider.title} 不支持参数 ${key}。`);
  }
  for (const key of ['size', 'aspect_ratio', 'resolution', 'negative_prompt', 'style', 'substyle'] as const) {
    if (input[key] !== undefined && (typeof input[key] !== 'string' || !input[key]!.trim())) throw new Error(`${key} 需要填写非空文字。`);
  }
  const countLimit = COUNT_LIMITS[provider.id] ?? 4;
  if (input.count !== undefined && (!Number.isInteger(input.count) || input.count < 1 || input.count > countLimit)) throw new Error(`图片数量超出所选方式允许的范围（1–${countLimit}）。`);
  if (input.seed !== undefined && !Number.isInteger(input.seed)) throw new Error('随机种子必须为整数。');
  for (const key of ['optimize_prompt', 'watermark'] as const) {
    if (input[key] !== undefined && typeof input[key] !== 'boolean') throw new Error(`${key} 必须是布尔值。`);
  }
  if (input.size !== undefined && !/^\d+x\d+$/.test(input.size)) throw new Error('尺寸格式应为 1024x1024。');
  if (input.reference_images !== undefined && (!Array.isArray(input.reference_images) || input.reference_images.some(uri => typeof uri !== 'string' || !uri.trim()))) throw new Error('参考图必须是非空 URL 或 VFS 路径的数组。');
  if (provider.id === 'qwen_edit' && (!input.reference_images || input.reference_images.length === 0)) throw new Error('Qwen 图片编辑需要至少一张参考图片，请填写 reference_images。');
  if (provider.id === 'flux' && input.aspect_ratio !== undefined) {
    const model = input.model ?? provider.model;
    if (!/ultra|kontext|flux-2/.test(model)) throw new Error(`${model} 使用像素尺寸（size），不支持 aspect_ratio；请使用 flux-pro-1.1-ultra 获得比例控制。`);
  }
  if (provider.id === 'zimage' && input.size !== undefined && input.aspect_ratio !== undefined) throw new Error('Z-Image 的像素尺寸与画面比例只能填写一种。');
  return provider;
}

/** Applies the same validation boundary to workbench and assistant video requests. */
export function validateVideoRequest(input: VideoRequest): VideoProvider {
  const provider = videoProviderById(input.provider);
  validateCommon(input);
  const allowed = new Set(['provider', 'prompt', 'model', 'file_name', ...provider.options]);
  for (const [key, value] of Object.entries(input)) if (value !== undefined && !allowed.has(key)) throw new Error(`视频生成不支持参数 ${key}。`);
  for (const key of ['aspect_ratio', 'resolution', 'reference_image', 'reference_video', 'negative_prompt', 'mode'] as const) if (input[key] !== undefined && (typeof input[key] !== 'string' || !input[key]!.trim())) throw new Error(`${key} 需要填写非空文字。`);
  if (input.seed !== undefined && !Number.isInteger(input.seed)) throw new Error('随机种子必须为整数。');
  if (input.cfg_scale !== undefined && (typeof input.cfg_scale !== 'number' || !Number.isFinite(input.cfg_scale))) throw new Error('cfg_scale 必须是数字。');
  for (const key of ['optimize_prompt', 'watermark', 'loop', 'generate_audio'] as const) {
    if (input[key] !== undefined && typeof input[key] !== 'boolean') throw new Error(`${key} 必须是布尔值。`);
  }
  if (input.reference_image && input.reference_video) throw new Error('参考图片和参考视频只能选择一种。');
  if (input.reference_video && !/^https?:\/\//.test(input.reference_video) && (provider.id === 'xai' || provider.id === 'seedance')) throw new Error('参考视频需要填写公网 URL。');
  if (input.duration !== undefined && !Number.isInteger(input.duration)) throw new Error('视频时长应为整数秒。');
  return provider;
}

/** Validates one image edit before any provider call. */
export function validateEditRequest(input: EditRequest): void {
  if (!['flux', 'qwen_edit', 'recraft'].includes(input.provider)) throw new Error(`图片编辑不支持 ${input.provider}。`);
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('请填写要编辑的图片（URL 或 VFS 路径）。');
  validateCommon(input);
  if (input.mask !== undefined && input.provider !== 'recraft') throw new Error('遮罩（mask）仅 Recraft 的 inpaint 支持；Flux 与 Qwen 请把要改的区域写进提示词。');
  if (input.seed !== undefined && !Number.isInteger(input.seed)) throw new Error('随机种子必须为整数。');
}

/** Validates one outpaint request before any provider call. */
export function validateOutpaintRequest(input: OutpaintRequest): void {
  if (!['flux', 'qwen_edit', 'recraft'].includes(input.provider)) throw new Error(`扩展画布不支持 ${input.provider}。`);
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('请填写要扩展的图片（URL 或 VFS 路径）。');
  if (input.prompt !== undefined && (typeof input.prompt !== 'string' || !input.prompt.trim())) throw new Error('扩展描述需要填写非空文字。');
  if (input.model !== undefined && (typeof input.model !== 'string' || !input.model.trim())) throw new Error('模型名称不能为空。');
  if (input.direction !== undefined && !['left', 'right', 'top', 'bottom', 'all'].includes(input.direction)) throw new Error('扩展方向应为 left、right、top、bottom 或 all。');
  if (input.expand_ratio !== undefined && (typeof input.expand_ratio !== 'number' || input.expand_ratio <= 1 || input.expand_ratio > 3)) throw new Error('扩展倍率应为大于 1、不超过 3 的数字。');
  if (input.size !== undefined && !/^\d+x\d+$/.test(input.size)) throw new Error('尺寸格式应为 1024x1024。');
  validateCommon({ prompt: input.prompt ?? 'extend', model: input.model, file_name: input.file_name });
}

/** Validates one upscale request: only Recraft exposes a hosted upscale endpoint. */
export function validateUpscaleRequest(input: UpscaleRequest): void {
  if (input.provider !== 'recraft') throw new Error('放大仅支持 Recraft（crispUpscale / creativeUpscale）；Flux 与 Qwen 没有托管放大接口。');
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('请填写要放大的图片（URL 或 VFS 路径）。');
  if (input.mode !== undefined && !['crisp', 'creative'].includes(input.mode)) throw new Error('放大模式应为 crisp 或 creative。');
}

/** Validates one vectorize request: only Recraft exposes a hosted vectorize endpoint. */
export function validateVectorizeRequest(input: VectorizeRequest): void {
  if (input.provider !== 'recraft') throw new Error('向量化仅支持 Recraft。');
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('请填写要向量化的图片（URL 或 VFS 路径）。');
  if (input.vectorizer !== undefined && !['v1', 'v1_pro'].includes(input.vectorizer)) throw new Error('向量化器应为 v1 或 v1_pro。');
}

/** Validates one background-removal request: only Recraft exposes it here. */
export function validateRemoveBackgroundRequest(input: RemoveBackgroundRequest): void {
  if (input.provider !== 'recraft') throw new Error('去背景仅支持 Recraft。');
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('请填写要去背景的图片（URL 或 VFS 路径）。');
}

/** Validates one prompt-interrogation request. */
export function validateInterrogateRequest(input: InterrogateRequest): void {
  if (!['openai', 'qwen', 'xai'].includes(input.provider)) throw new Error(`反推提示词不支持 ${input.provider}。`);
  if (typeof input.image !== 'string' || !input.image.trim()) throw new Error('请填写要描述的图片（URL 或 VFS 路径）。');
  if (input.detail !== undefined && !['short', 'detailed'].includes(input.detail)) throw new Error('detail 应为 short 或 detailed。');
}

/** Converts visible form values to the same typed request accepted by AI tool calls. */
export function imageRequestFromFields(provider: ProviderId, prompt: string, fields: Record<string, string>): ImageRequest {
  const request: Record<string, unknown> = { provider, prompt };
  for (const [key, value] of Object.entries(fields)) {
    if (!value.trim()) continue;
    if (key === 'count' || key === 'seed') request[key] = Number(value);
    else if (key === 'optimize_prompt' || key === 'watermark') {
      if (value !== 'true' && value !== 'false') throw new Error(`${key} 请选择开启或关闭。`);
      request[key] = value === 'true';
    } else if (key === 'reference_images') request[key] = value.split('\n').map(uri => uri.trim()).filter(Boolean);
    else request[key] = value.trim();
  }
  const typed = request as unknown as ImageRequest;
  validateImageRequest(typed);
  return typed;
}
