import { generateMultimodalImage } from './dashscope';
import type { ProviderResult, ResolvedImageRequest } from './shared';

const ASPECT_SIZE: Record<string, string> = { '1:1': '1024x1024', '16:9': '1280x720', '9:16': '720x1280', '4:3': '1152x864', '3:4': '864x1152' };

/**
 * Z-Image Turbo through DashScope (DASHSCOPE_API_KEY, sync multimodal-generation).
 * Model z-image-turbo: fast lightweight text-to-image, prompt max 800 chars,
 * total pixels 512x512 to 2048x2048, exactly one image per call. Size and
 * aspect_ratio are mutually exclusive; aspect_ratio maps to a fixed size.
 */
export async function generateImage(input: ResolvedImageRequest): Promise<ProviderResult> {
  if (input.size && input.aspect_ratio) throw new Error('Z-Image pixel size and aspect ratio can only use one of the two.');
  const size = input.size ?? (input.aspect_ratio ? ASPECT_SIZE[input.aspect_ratio] : '1024x1024');
  if (!input.size && input.aspect_ratio && !ASPECT_SIZE[input.aspect_ratio]) throw new Error('Z-Image aspect ratio only supports 1:1, 4:3, 3:4, 16:9, 9:16.');
  const [width, height] = size.split('x').map(Number);
  const pixels = width * height;
  if ([width, height].some(value => !Number.isInteger(value)) || pixels < 512 * 512 || pixels > 2048 * 2048) throw new Error('Z-Image total pixels must be between 512x512 and 2048x2048.');
  if (input.prompt.length > 800) throw new Error('Z-Image prompt is at most 800 characters.');
  return generateMultimodalImage({ provider: 'zimage', model: input.model, prompt: input.prompt, size, seed: input.seed, optimize_prompt: input.optimize_prompt, file_name: input.file_name });
}
