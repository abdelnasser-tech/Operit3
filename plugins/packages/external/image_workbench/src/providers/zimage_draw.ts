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
  if (input.size && input.aspect_ratio) throw new Error('Z-Image 的像素尺寸与画面比例只能填写一种。');
  const size = input.size ?? (input.aspect_ratio ? ASPECT_SIZE[input.aspect_ratio] : '1024x1024');
  if (!input.size && input.aspect_ratio && !ASPECT_SIZE[input.aspect_ratio]) throw new Error('Z-Image 画面比例仅支持 1:1、4:3、3:4、16:9、9:16。');
  const [width, height] = size.split('x').map(Number);
  const pixels = width * height;
  if ([width, height].some(value => !Number.isInteger(value)) || pixels < 512 * 512 || pixels > 2048 * 2048) throw new Error('Z-Image 总像素需在 512x512 至 2048x2048 之间。');
  if (input.prompt.length > 800) throw new Error('Z-Image 提示词最多 800 个字符。');
  return generateMultimodalImage({ provider: 'zimage', model: input.model, prompt: input.prompt, size, seed: input.seed, optimize_prompt: input.optimize_prompt, file_name: input.file_name });
}
