import { apiKey, endpoint, referenceUrls, request, requiredString, saveRemote } from './shared';
import type { ProviderResult } from './shared';
import type { ProviderId } from '../model';

export interface MultimodalImageInput {
  provider: ProviderId;
  model: string;
  prompt: string;
  size?: string;
  seed?: number;
  count?: number;
  negative_prompt?: string;
  optimize_prompt?: boolean;
  watermark?: boolean;
  reference_images?: string[];
  file_name?: string;
}

interface MultimodalResponse {
  output?: {
    choices?: { message?: { content?: { image?: string; url?: string; text?: string }[] } }[];
    results?: { url?: string }[];
  };
  message?: string;
  code?: string;
}

/**
 * Calls the DashScope sync multimodal-generation endpoint used by Qwen Image
 * Edit and Z-Image (POST /api/v1/services/aigc/multimodal-generation/generation).
 * Reference images are sent first, then the text prompt, in one user message.
 * The legacy dashscope.aliyuncs.com domain still works; workspace domains can
 * be set through DASHSCOPE_API_BASE_URL.
 */
export async function generateMultimodalImage(input: MultimodalImageInput): Promise<ProviderResult> {
  const urls = await referenceUrls(input.reference_images);
  const key = apiKey('DASHSCOPE_API_KEY');
  const url = endpoint('DASHSCOPE_API_BASE_URL', 'https://dashscope.aliyuncs.com', '/api/v1', 'services/aigc/multimodal-generation/generation');
  const content: { image?: string; text?: string }[] = urls.map(image => ({ image }));
  content.push({ text: input.prompt });
  const parameters: Record<string, unknown> = {};
  if (input.count !== undefined) parameters.n = input.count;
  if (input.size) parameters.size = input.size.replace('x', '*');
  if (input.seed !== undefined) parameters.seed = input.seed;
  if (input.negative_prompt) parameters.negative_prompt = input.negative_prompt;
  if (input.optimize_prompt !== undefined) parameters.prompt_extend = input.optimize_prompt;
  if (input.watermark !== undefined) parameters.watermark = input.watermark;
  const response = await request<MultimodalResponse>(url, key, { model: input.model, input: { messages: [{ role: 'user', content }] }, parameters });
  const parts = response.output?.choices?.[0]?.message?.content ?? [];
  const images = parts.filter(part => part.image || part.url).map(part => part.image ?? part.url!);
  const fallback = response.output?.results ?? [];
  for (const item of fallback) if (item.url) images.push(item.url);
  if (images.length === 0) throw new Error(`DashScope multimodal generation returned no image: ${response.message ?? response.code ?? 'Unknown error'}`);
  const files = [];
  for (const image of images) files.push(await saveRemote(input.provider, requiredString(image, 'image URL'), 'png', input.file_name));
  return { prompt: input.prompt, model: input.model, files };
}
