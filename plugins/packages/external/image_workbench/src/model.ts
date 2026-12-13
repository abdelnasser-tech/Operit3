export type ProviderId = 'openai' | 'qwen' | 'zhipu' | 'xai' | 'minimax' | 'nanobanana' | 'flux' | 'qwen_edit' | 'zimage' | 'recraft';
export type VideoProviderId = 'xai' | 'veo' | 'wan' | 'pixverse' | 'minimax_video' | 'kling' | 'luma' | 'runway' | 'fal' | 'seedance';
export type ImageOption = 'size' | 'aspect_ratio' | 'resolution' | 'count' | 'negative_prompt' | 'optimize_prompt' | 'watermark' | 'seed' | 'reference_images' | 'style' | 'substyle';
export type VideoOption = 'aspect_ratio' | 'resolution' | 'duration' | 'reference_image' | 'reference_video' | 'negative_prompt' | 'seed' | 'optimize_prompt' | 'watermark' | 'mode' | 'cfg_scale' | 'loop' | 'generate_audio';

export interface Provider {
  id: ProviderId;
  title: string;
  description: string;
  model: string;
  apiKey: string;
  endpointKey?: string;
  endpoint?: string;
  options: ImageOption[];
}

export interface VideoProvider {
  id: VideoProviderId;
  title: string;
  description: string;
  model: string;
  apiKey: string;
  endpointKey?: string;
  endpoint?: string;
  options: VideoOption[];
}

export interface ImageRequest {
  provider: ProviderId;
  prompt: string;
  model?: string;
  size?: string;
  aspect_ratio?: string;
  resolution?: string;
  count?: number;
  negative_prompt?: string;
  optimize_prompt?: boolean;
  watermark?: boolean;
  seed?: number;
  reference_images?: string[];
  style?: string;
  substyle?: string;
  file_name?: string;
}

export interface VideoRequest {
  provider: VideoProviderId;
  prompt: string;
  model?: string;
  aspect_ratio?: string;
  resolution?: string;
  duration?: number;
  reference_image?: string;
  reference_video?: string;
  negative_prompt?: string;
  seed?: number;
  optimize_prompt?: boolean;
  watermark?: boolean;
  mode?: string;
  cfg_scale?: number;
  loop?: boolean;
  generate_audio?: boolean;
  file_name?: string;
}

export type EditProviderId = 'flux' | 'qwen_edit' | 'recraft';

export interface EditRequest {
  provider: EditProviderId;
  image: string;
  prompt: string;
  model?: string;
  mask?: string;
  aspect_ratio?: string;
  seed?: number;
  file_name?: string;
}

export interface OutpaintRequest {
  provider: EditProviderId;
  image: string;
  prompt?: string;
  model?: string;
  direction?: 'left' | 'right' | 'top' | 'bottom' | 'all';
  expand_ratio?: number;
  size?: string;
  file_name?: string;
}

export interface UpscaleRequest {
  provider: 'recraft';
  image: string;
  mode?: 'crisp' | 'creative';
  file_name?: string;
}

export interface VectorizeRequest {
  provider: 'recraft';
  image: string;
  vectorizer?: 'v1' | 'v1_pro';
  file_name?: string;
}

export interface RemoveBackgroundRequest {
  provider: 'recraft';
  image: string;
  file_name?: string;
}

export type InterrogateProviderId = 'openai' | 'qwen' | 'xai';

export interface InterrogateRequest {
  provider: InterrogateProviderId;
  image: string;
  model?: string;
  detail?: 'short' | 'detailed';
}

export interface InterrogateResult {
  provider: InterrogateProviderId;
  model: string;
  image: string;
  prompt: string;
  detail: 'short' | 'detailed';
}

export interface GeneratedAsset {
  uri: string;
  markdown: string;
}

export interface GenerationResult {
  provider: ProviderId | VideoProviderId;
  kind: 'image' | 'video';
  prompt: string;
  model: string;
  assets: GeneratedAsset[];
  markdown: string;
  created_at: number;
}

export interface ToolResponse<T> {
  success: boolean;
  message: string;
  data?: T;
}
