import { generateMultimodalImage } from './dashscope';
import type { ProviderResult, ResolvedImageRequest } from './shared';

/**
 * Qwen Image Edit through DashScope (DASHSCOPE_API_KEY, sync multimodal-generation).
 * qwen-image-edit-plus / qwen-image-edit require at least one reference image;
 * text-only generation is not an edit-model capability, so generateImage rejects
 * a request without reference_images before any paid call.
 */
export async function generateImage(input: ResolvedImageRequest): Promise<ProviderResult> {
  if (!input.reference_images || input.reference_images.length === 0) throw new Error('Qwen Image Edit needs at least one reference image; fill reference_images.');
  return generateMultimodalImage({ provider: 'qwen_edit', model: input.model, prompt: input.prompt, size: input.size, count: input.count, negative_prompt: input.negative_prompt, optimize_prompt: input.optimize_prompt, watermark: input.watermark, reference_images: input.reference_images, file_name: input.file_name });
}

/** Edits one image with the same Qwen Image Edit call used for generation. */
export async function editImage(input: { prompt: string; image: string; model?: string; count?: number; file_name?: string }): Promise<ProviderResult> {
  return generateMultimodalImage({ provider: 'qwen_edit', model: input.model ?? 'qwen-image-edit-plus', prompt: input.prompt, count: input.count, reference_images: [input.image], file_name: input.file_name });
}
