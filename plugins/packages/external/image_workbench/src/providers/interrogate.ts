import { apiKey, endpoint, imageDataUri, request, requiredString } from './shared';
import type { InterrogateRequest, InterrogateResult } from '../model';

interface ChatResponse { choices?: { message?: { content?: string | { text?: string }[] } }[] }

/**
 * Describes an image back into a text-to-image prompt using a vision chat
 * model from a provider the user already configured. This is a chat/vision
 * call, not an image-generation call: OpenAI uses gpt-4o-mini, Qwen uses
 * qwen-vl-max through the DashScope compatible-mode chat endpoint, xAI uses
 * grok-2-vision-1212. Local images are sent as data URIs; URLs pass through.
 */
export async function interrogateImage(input: InterrogateRequest): Promise<InterrogateResult> {
  const detail = input.detail ?? 'detailed';
  const instruction = detail === 'short'
    ? 'Describe this image in one short text-to-image prompt, one sentence, naming subject, setting and style. Return only the prompt.'
    : 'Describe this image in detail as a text-to-image prompt: subject, composition, style, lighting, colours, background and mood. Return only the prompt, no preamble.';
  const imageUrl = await imageDataUri(input.image);
  let url: string;
  let key: string;
  let model: string;
  if (input.provider === 'openai') {
    model = input.model ?? 'gpt-4o-mini';
    url = endpoint('OPENAI_API_BASE_URL', 'https://api.openai.com', '/v1', 'chat/completions');
    key = apiKey('OPENAI_API_KEY');
  } else if (input.provider === 'qwen') {
    model = input.model ?? 'qwen-vl-max';
    url = endpoint('DASHSCOPE_API_BASE_URL', 'https://dashscope.aliyuncs.com', '/compatible-mode/v1', 'chat/completions');
    key = apiKey('DASHSCOPE_API_KEY');
  } else {
    model = input.model ?? 'grok-2-vision-1212';
    url = 'https://api.x.ai/v1/chat/completions';
    key = apiKey('XAI_API_KEY');
  }
  const response = await request<ChatResponse>(url, key, { model, messages: [{ role: 'user', content: [{ type: 'text', text: instruction }, { type: 'image_url', image_url: { url: imageUrl } }] }] });
  const content = response.choices?.[0]?.message?.content;
  const text = typeof content === 'string' ? content : content?.map(part => part.text ?? '').join('');
  const prompt = requiredString(text, 'image description');
  return { provider: input.provider, model, image: input.image, prompt: prompt.trim(), detail };
}
