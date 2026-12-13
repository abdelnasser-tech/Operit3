/* METADATA
{
    "api_version": "2.0.0",
  "name": "image_workbench",
  "display_name": {
    "zh": "生图工作台",
    "en": "Image Workbench"
  },
  "description": {
    "zh": "统一生图与视频工具。通过provider选择服务；可先调用list_methods查询支持的参数。生成结果统一返回assets文件列表和markdown引用。图片：OpenAI、Qwen、智谱、xAI、MiniMax、Nano Banana、Flux、Qwen 图片编辑、Z-Image、Recraft。视频：xAI、Google Veo/Omni、Wan、PixVerse、MiniMax、Kling、Luma、Runway、fal、Seedance。另有图片编辑、扩展画布、放大、向量化、去背景、反推提示词与密钥探测。",
    "en": "Unified image and video generation. Select a provider and inspect list_methods for supported options. All methods return assets and Markdown. Images: OpenAI, Qwen, Zhipu, xAI, MiniMax, Nano Banana, Flux, Qwen Image Edit, Z-Image, Recraft. Video: xAI, Google Veo/Omni, Wan, PixVerse, MiniMax, Kling, Luma, Runway, fal, Seedance. Also image editing, outpaint, upscale, vectorize, background removal, prompt interrogation and key testing."
  },
  "category": "Draw",
  "env": [
    { "name": "OPENAI_API_KEY", "description": { "zh": "OPENAI_API_KEY", "en": "OPENAI_API_KEY" }, "required": false },
    { "name": "OPENAI_API_BASE_URL", "description": { "zh": "OPENAI_API_BASE_URL", "en": "OPENAI_API_BASE_URL" }, "required": false },
    { "name": "DASHSCOPE_API_KEY", "description": { "zh": "DASHSCOPE_API_KEY", "en": "DASHSCOPE_API_KEY" }, "required": false },
    { "name": "DASHSCOPE_API_BASE_URL", "description": { "zh": "DASHSCOPE_API_BASE_URL", "en": "DASHSCOPE_API_BASE_URL" }, "required": false },
    { "name": "ZHIPU_API_KEY", "description": { "zh": "ZHIPU_API_KEY", "en": "ZHIPU_API_KEY" }, "required": false },
    { "name": "XAI_API_KEY", "description": { "zh": "XAI_API_KEY", "en": "XAI_API_KEY" }, "required": false },
    { "name": "MINIMAX_API_KEY", "description": { "zh": "MINIMAX_API_KEY", "en": "MINIMAX_API_KEY" }, "required": false },
    { "name": "MINIMAX_API_BASE_URL", "description": { "zh": "MINIMAX_API_BASE_URL", "en": "MINIMAX_API_BASE_URL" }, "required": false },
    { "name": "MINIMAX_VIDEO_API_BASE_URL", "description": { "zh": "MINIMAX_VIDEO_API_BASE_URL", "en": "MINIMAX_VIDEO_API_BASE_URL" }, "required": false },
    { "name": "NANOBANANA_API_KEY", "description": { "zh": "NANOBANANA_API_KEY", "en": "NANOBANANA_API_KEY" }, "required": false },
    { "name": "NANOBANANA_API_BASE_URL", "description": { "zh": "NANOBANANA_API_BASE_URL", "en": "NANOBANANA_API_BASE_URL" }, "required": false },
    { "name": "BFL_API_KEY", "description": { "zh": "BFL_API_KEY（Black Forest Labs Flux）", "en": "BFL_API_KEY (Black Forest Labs Flux)" }, "required": false },
    { "name": "BFL_API_BASE_URL", "description": { "zh": "BFL_API_BASE_URL", "en": "BFL_API_BASE_URL" }, "required": false },
    { "name": "RECRAFT_API_KEY", "description": { "zh": "RECRAFT_API_KEY（Recraft API Token）", "en": "RECRAFT_API_KEY (Recraft API token)" }, "required": false },
    { "name": "GEMINI_API_KEY", "description": { "zh": "GEMINI_API_KEY（Google Gemini API Key，用于 Veo/Omni 视频）", "en": "GEMINI_API_KEY (Google Gemini API key, for Veo/Omni video)" }, "required": false },
    { "name": "PIXVERSE_API_KEY", "description": { "zh": "PIXVERSE_API_KEY", "en": "PIXVERSE_API_KEY" }, "required": false },
    { "name": "KLING_ACCESS_KEY", "description": { "zh": "KLING_ACCESS_KEY（Kling Access Key，与 Secret Key 一起签发 JWT）", "en": "KLING_ACCESS_KEY (Kling Access Key, paired with the Secret Key to sign a JWT)" }, "required": false },
    { "name": "KLING_SECRET_KEY", "description": { "zh": "KLING_SECRET_KEY（Kling Secret Key）", "en": "KLING_SECRET_KEY (Kling Secret Key)" }, "required": false },
    { "name": "KLING_API_BASE_URL", "description": { "zh": "KLING_API_BASE_URL", "en": "KLING_API_BASE_URL" }, "required": false },
    { "name": "LUMA_API_KEY", "description": { "zh": "LUMA_API_KEY（Luma Dream Machine）", "en": "LUMA_API_KEY (Luma Dream Machine)" }, "required": false },
    { "name": "LUMA_API_BASE_URL", "description": { "zh": "LUMA_API_BASE_URL", "en": "LUMA_API_BASE_URL" }, "required": false },
    { "name": "RUNWAYML_API_SECRET", "description": { "zh": "RUNWAYML_API_SECRET（Runway API 密钥）", "en": "RUNWAYML_API_SECRET (Runway API secret)" }, "required": false },
    { "name": "FAL_KEY", "description": { "zh": "FAL_KEY（fal API Key）", "en": "FAL_KEY (fal API key)" }, "required": false },
    { "name": "SEEDANCE_API_KEY", "description": { "zh": "SEEDANCE_API_KEY（BytePlus ModelArk API Key，Seedance 直连）", "en": "SEEDANCE_API_KEY (BytePlus ModelArk API key for direct Seedance)" }, "required": false },
    { "name": "SEEDANCE_API_BASE_URL", "description": { "zh": "SEEDANCE_API_BASE_URL", "en": "SEEDANCE_API_BASE_URL" }, "required": false },
    { "name": "BEEIMG_API_KEY", "description": { "zh": "BEEIMG_API_KEY", "en": "BEEIMG_API_KEY" }, "required": false }
  ],
  "tools": [
    { "name": "list_methods", "description": { "zh": "列出生图与视频方式、支持参数、默认模型和密钥配置状态，不返回密钥。", "en": "List supported image and video providers, options, default models and credential readiness without secrets." }, "parameters": [] },
    {
      "name": "generate_image",
      "description": { "zh": "统一生成图片。通过provider选择方式，使用统一参数。返回已保存的VFS文件列表assets和markdown图片引用。", "en": "Generate images with shared parameters and return saved VFS assets and Markdown references." },
      "parameters": [
        { "name": "provider", "description": { "zh": "生图方式：openai、qwen、zhipu、xai、minimax、nanobanana、flux、qwen_edit、zimage、recraft", "en": "Image provider: openai, qwen, zhipu, xai, minimax, nanobanana, flux, qwen_edit, zimage, recraft" }, "type": "string", "required": true },
        { "name": "prompt", "description": { "zh": "提示词 / Prompt", "en": "Prompt" }, "type": "string", "required": true },
        { "name": "model", "description": { "zh": "模型名（可选，默认模型见 list_methods）", "en": "Model name (optional, see list_methods for the default model)" }, "type": "string", "required": false },
        { "name": "file_name", "description": { "zh": "输出文件名，不包含目录或扩展名", "en": "Output file name, without directory or extension" }, "type": "string", "required": false },
        { "name": "size", "description": { "zh": "像素尺寸，格式为宽x高，如1024x1024；OpenAI、Qwen、智谱、xAI、MiniMax、Flux、Z-Image、Recraft支持", "en": "Pixel size as widthxheight, such as 1024x1024; supported by OpenAI, Qwen, Zhipu, xAI, MiniMax, Flux, Z-Image, Recraft" }, "type": "string", "required": false },
        { "name": "aspect_ratio", "description": { "zh": "画面比例，例如16:9；MiniMax、Nano Banana、Flux Ultra/Kontext、Z-Image支持", "en": "Aspect ratio, such as 16:9; supported by MiniMax, Nano Banana, Flux Ultra/Kontext, Z-Image" }, "type": "string", "required": false },
        { "name": "resolution", "description": { "zh": "Nano Banana分辨率：1K、2K、4K", "en": "Nano Banana resolution: 1K, 2K, 4K" }, "type": "string", "required": false },
        { "name": "count", "description": { "zh": "图片数量；Qwen为1-4，MiniMax为1-9，Recraft为1-6", "en": "Image count; Qwen 1-4, MiniMax 1-9, Recraft 1-6" }, "type": "number", "required": false },
        { "name": "negative_prompt", "description": { "zh": "负面提示词；Qwen、Qwen 图片编辑、Recraft支持", "en": "Negative prompt; supported by Qwen, Qwen Image Edit, Recraft" }, "type": "string", "required": false },
        { "name": "optimize_prompt", "description": { "zh": "提示词优化；Qwen、MiniMax、Flux（prompt_upsampling）、Z-Image（prompt_extend）支持", "en": "Prompt optimization; supported by Qwen, MiniMax, Flux (prompt_upsampling), Z-Image (prompt_extend)" }, "type": "boolean", "required": false },
        { "name": "watermark", "description": { "zh": "是否添加水印；Qwen、MiniMax支持", "en": "Whether to add a watermark; supported by Qwen, MiniMax" }, "type": "boolean", "required": false },
        { "name": "seed", "description": { "zh": "随机种子；MiniMax、Flux、Z-Image支持", "en": "Seed; supported by MiniMax, Flux, Z-Image" }, "type": "number", "required": false },
        { "name": "style", "description": { "zh": "风格；仅 Recraft V2/V3 模型支持，如 realistic_image、digital_illustration、vector_illustration", "en": "Style; Recraft V2/V3 models only, such as realistic_image, digital_illustration, vector_illustration" }, "type": "string", "required": false },
        { "name": "substyle", "description": { "zh": "子风格；仅 Recraft V2/V3 模型支持", "en": "Substyle; Recraft V2/V3 models only" }, "type": "string", "required": false },
        { "name": "reference_images", "description": { "zh": "参考图片URL或VFS路径数组；MiniMax、Nano Banana、Flux、Qwen 图片编辑、Recraft支持。本地文件会上传到Beeimg，需要BEEIMG_API_KEY（Flux 除外，使用 data URL）", "en": "Reference image URL or VFS path array; supported by MiniMax, Nano Banana, Flux, Qwen Image Edit, Recraft. Local files upload to Beeimg and need BEEIMG_API_KEY (except Flux, which uses a data URL)" }, "type": "array", "required": false }
      ]
    },
    {
      "name": "generate_video",
      "description": { "zh": "生成或编辑视频：xAI、Google Veo/Omni、Wan、PixVerse、MiniMax、Kling、Luma、Runway、fal、Seedance。结果使用与图片相同的assets文件列表结构。fal 的 model 是 fal 端点 ID，可用任意 fal 视频模型；Seedance 直连 BytePlus（服务地区不含美国，美国请用 fal）。", "en": "Generate or edit a video through xAI, Google Veo/Omni, Wan, PixVerse, MiniMax, Kling, Luma, Runway, fal or Seedance with the shared asset result structure. For fal, model is the fal endpoint ID, so any fal video model works. Direct Seedance uses BytePlus ModelArk, which is not offered in the United States; use fal there." },
      "parameters": [
        { "name": "provider", "description": { "zh": "视频方式：xai、veo、wan、pixverse、minimax_video、kling、luma、runway、fal、seedance", "en": "Video provider: xai, veo, wan, pixverse, minimax_video, kling, luma, runway, fal, seedance" }, "type": "string", "required": true },
        { "name": "prompt", "description": { "zh": "提示词 / Prompt", "en": "Prompt" }, "type": "string", "required": true },
        { "name": "model", "description": { "zh": "模型名（可选，默认模型见 list_methods）", "en": "Model name (optional, see list_methods for the default model)" }, "type": "string", "required": false },
        { "name": "file_name", "description": { "zh": "输出文件名，不包含目录或扩展名", "en": "Output file name, without directory or extension" }, "type": "string", "required": false },
        { "name": "aspect_ratio", "description": { "zh": "画面比例；xAI 为 1:1/16:9/9:16/4:3/3:4/3:2/2:3，Veo/Omni 为 16:9/9:16，Wan 与 PixVerse 为 16:9/9:16/1:1/4:3/3:4，Kling 为 16:9/9:16/1:1，Runway 另可填像素比例如 1280:720，Seedance 另可填 21:9/adaptive，Luma 与 fal 按模型支持填写", "en": "Aspect ratio; xAI 1:1/16:9/9:16/4:3/3:4/3:2/2:3, Veo/Omni 16:9/9:16, Wan and PixVerse 16:9/9:16/1:1/4:3/3:4, Kling 16:9/9:16/1:1, Runway also accepts pixel ratios such as 1280:720, Seedance also accepts 21:9/adaptive, Luma and fal follow model support" }, "type": "string", "required": false },
        { "name": "resolution", "description": { "zh": "分辨率；xAI 为 480p/720p，Veo/Omni 为 360p/720p/1080p/4k，Wan 为 720P/1080P，PixVerse 为 360p/540p/720p/1080p，MiniMax 为 768P/1080P，Luma 为 540p/720p/1080p/4k，Seedance 为 480p/720p/1080p/4k，fal 按模型支持填写", "en": "Resolution; xAI 480p/720p, Veo/Omni 360p/720p/1080p/4k, Wan 720P/1080P, PixVerse 360p/540p/720p/1080p, MiniMax 768P/1080P, Luma 540p/720p/1080p/4k, Seedance 480p/720p/1080p/4k, fal follows model support" }, "type": "string", "required": false },
        { "name": "duration", "description": { "zh": "视频时长（秒）；xAI 1-15，Veo/Omni 3-15，Wan 2-15（wan2.2 固定 5），PixVerse 仅 5 或 8，MiniMax 仅 6 或 10（Video-01 固定 6），Kling 与 Luma 仅 5 或 10，Runway 2-15（gen4.5 上限 10），Seedance 4-30（2.0 系列上限 15），fal 按模型支持填写", "en": "Video duration in seconds; xAI 1-15, Veo/Omni 3-15, Wan 2-15 (wan2.2 fixed 5), PixVerse only 5 or 8, MiniMax only 6 or 10 (Video-01 fixed 6), Kling and Luma only 5 or 10, Runway 2-15 (gen4.5 cap 10), Seedance 4-30 (2.0 series cap 15), fal follows model support" }, "type": "number", "required": false },
        { "name": "reference_image", "description": { "zh": "图生视频输入图片URL或VFS路径；xAI、Veo/Omni、Wan（首帧）、PixVerse、MiniMax（首帧）、Kling、Luma（首帧，本地图经 Beeimg 上传）、Runway、fal（自动切到 image-to-video 端点）、Seedance（首帧）支持", "en": "Image-to-video input image URL or VFS path; supported by xAI, Veo/Omni, Wan (first frame), PixVerse, MiniMax (first frame), Kling, Luma (first frame, local images upload through Beeimg), Runway, fal (switches to the image-to-video endpoint automatically), Seedance (first frame)" }, "type": "string", "required": false },
        { "name": "reference_video", "description": { "zh": "视频编辑或参考输入视频公网URL，与reference_image互斥；xAI、Veo/Omni、Seedance（参考视频）支持，其余不支持", "en": "Video editing or reference input video public URL, mutually exclusive with reference_image; supported by xAI, Veo/Omni, Seedance (reference video), not by the rest" }, "type": "string", "required": false },
        { "name": "negative_prompt", "description": { "zh": "负面提示词；Wan、PixVerse、Kling、Runway（视模型）、fal（视模型）支持", "en": "Negative prompt; supported by Wan, PixVerse, Kling, Runway (model dependent), fal (model dependent)" }, "type": "string", "required": false },
        { "name": "seed", "description": { "zh": "随机种子；Wan、PixVerse、Runway、fal、Seedance支持", "en": "Seed; supported by Wan, PixVerse, Runway, fal, Seedance" }, "type": "number", "required": false },
        { "name": "optimize_prompt", "description": { "zh": "提示词优化；Wan（prompt_extend）、MiniMax（prompt_optimizer）支持", "en": "Prompt optimization; supported by Qwen, MiniMax, Flux (prompt_upsampling), Z-Image (prompt_extend)" }, "type": "boolean", "required": false },
        { "name": "watermark", "description": { "zh": "是否添加水印；Wan、Seedance支持", "en": "Whether to add a watermark; supported by Wan, Seedance" }, "type": "boolean", "required": false }
      ]
    },
    {
      "name": "edit_image",
      "description": { "zh": "按提示词编辑一张图片：Flux Kontext、Qwen 图片编辑或 Recraft。Recraft 可传 mask 做 inpaint；Flux 与 Qwen 不支持 mask，请把区域写进提示词。", "en": "Edit one image by prompt with Flux Kontext, Qwen Image Edit or Recraft. Recraft accepts a mask for inpaint." },
      "parameters": [
        { "name": "provider", "description": { "zh": "编辑方式：flux、qwen_edit、recraft", "en": "Edit provider: flux, qwen_edit, recraft" }, "type": "string", "required": true },
        { "name": "image", "description": { "zh": "要编辑的图片URL或VFS路径", "en": "Image to edit, URL or VFS path" }, "type": "string", "required": true },
        { "name": "prompt", "description": { "zh": "编辑指令，如把外套换成深绿色，保持人脸和背景不变", "en": "Edit instruction, such as change the coat to dark green and keep the face and background unchanged" }, "type": "string", "required": true },
        { "name": "model", "description": { "zh": "模型名；Flux 默认 flux-kontext-pro，Qwen 默认 qwen-image-edit-plus，Recraft 默认 recraftv3", "en": "Model name; Flux defaults to flux-kontext-pro, Qwen to qwen-image-edit-plus, Recraft to recraftv3" }, "type": "string", "required": false },
        { "name": "mask", "description": { "zh": "遮罩图片URL或VFS路径，仅 Recraft 支持", "en": "Mask image URL or VFS path, Recraft only" }, "type": "string", "required": false },
        { "name": "aspect_ratio", "description": { "zh": "画面比例，仅 Flux Kontext 支持", "en": "Aspect ratio, Flux Kontext only" }, "type": "string", "required": false },
        { "name": "seed", "description": { "zh": "随机种子，仅 Flux 支持", "en": "Seed, Flux only" }, "type": "number", "required": false },
        { "name": "file_name", "description": { "zh": "输出文件名，不包含目录或扩展名", "en": "Output file name, without directory or extension" }, "type": "string", "required": false }
      ]
    },
    {
      "name": "outpaint_image",
      "description": { "zh": "扩展图片画布：Recraft 使用原生 outpaint 接口；Flux 与 Qwen 为提示词驱动的扩展（方向与倍率写入编辑指令，服务端决定画布）。", "en": "Extend an image beyond its borders. Recraft uses its native outpaint endpoint; Flux and Qwen do prompt-driven expansion." },
      "parameters": [
        { "name": "provider", "description": { "zh": "扩展方式：flux、qwen_edit、recraft", "en": "Outpaint provider: flux, qwen_edit, recraft" }, "type": "string", "required": true },
        { "name": "image", "description": { "zh": "要扩展的图片URL或VFS路径", "en": "Image to extend, URL or VFS path" }, "type": "string", "required": true },
        { "name": "prompt", "description": { "zh": "扩展区域的描述（可选）", "en": "Description of the extended area (optional)" }, "type": "string", "required": false },
        { "name": "model", "description": { "zh": "模型名（可选）", "en": "Model name (optional)" }, "type": "string", "required": false },
        { "name": "direction", "description": { "zh": "扩展方向：left、right、top、bottom、all", "en": "Extension direction: left, right, top, bottom, all" }, "type": "string", "required": false },
        { "name": "expand_ratio", "description": { "zh": "扩展倍率，大于 1、不超过 3（仅 Flux/Qwen 的提示词驱动扩展使用）", "en": "Expand ratio, greater than 1 and at most 3 (only used by Flux/Qwen prompt-driven expansion)" }, "type": "number", "required": false },
        { "name": "size", "description": { "zh": "目标尺寸，格式为宽x高，仅 Recraft 支持", "en": "Target size as widthxheight, Recraft only" }, "type": "string", "required": false },
        { "name": "file_name", "description": { "zh": "输出文件名，不包含目录或扩展名", "en": "Output file name, without directory or extension" }, "type": "string", "required": false }
      ]
    },
    {
      "name": "upscale_image",
      "description": { "zh": "放大一张图片，仅 Recraft：crisp 保持结构、creative 再生细节。", "en": "Upscale one image, Recraft only: crisp preserves structure, creative regenerates details." },
      "parameters": [
        { "name": "provider", "description": { "zh": "固定为 recraft", "en": "Fixed to recraft" }, "type": "string", "required": true },
        { "name": "image", "description": { "zh": "要放大的图片URL或VFS路径", "en": "Image to upscale, URL or VFS path" }, "type": "string", "required": true },
        { "name": "mode", "description": { "zh": "放大模式：crisp 或 creative，默认 crisp", "en": "Upscale mode: crisp or creative, default crisp" }, "type": "string", "required": false },
        { "name": "file_name", "description": { "zh": "输出文件名，不包含目录或扩展名", "en": "Output file name, without directory or extension" }, "type": "string", "required": false }
      ]
    },
    {
      "name": "vectorize_image",
      "description": { "zh": "把一张位图转为 SVG 向量图，仅 Recraft。", "en": "Convert a raster image to SVG, Recraft only." },
      "parameters": [
        { "name": "provider", "description": { "zh": "固定为 recraft", "en": "Fixed to recraft" }, "type": "string", "required": true },
        { "name": "image", "description": { "zh": "要向量化的图片URL或VFS路径", "en": "Image to vectorize, URL or VFS path" }, "type": "string", "required": true },
        { "name": "vectorizer", "description": { "zh": "向量化器：v1 或 v1_pro，默认 v1", "en": "Vectorizer: v1 or v1_pro, default v1" }, "type": "string", "required": false },
        { "name": "file_name", "description": { "zh": "输出文件名，不包含目录或扩展名", "en": "Output file name, without directory or extension" }, "type": "string", "required": false }
      ]
    },
    {
      "name": "remove_background_image",
      "description": { "zh": "去掉一张图片的背景，仅 Recraft。", "en": "Remove the background of one image, Recraft only." },
      "parameters": [
        { "name": "provider", "description": { "zh": "固定为 recraft", "en": "Fixed to recraft" }, "type": "string", "required": true },
        { "name": "image", "description": { "zh": "要去背景的图片URL或VFS路径", "en": "Image to remove the background from, URL or VFS path" }, "type": "string", "required": true },
        { "name": "file_name", "description": { "zh": "输出文件名，不包含目录或扩展名", "en": "Output file name, without directory or extension" }, "type": "string", "required": false }
      ]
    },
    {
      "name": "interrogate_image",
      "description": { "zh": "把一张图片反推成文生图提示词：使用所选服务的视觉聊天模型（OpenAI gpt-4o-mini、Qwen qwen-vl-max、xAI grok-2-vision-1212），返回 data.prompt。", "en": "Describe an image back into a text-to-image prompt using the selected provider's vision chat model." },
      "parameters": [
        { "name": "provider", "description": { "zh": "反推方式：openai、qwen、xai", "en": "Interrogation provider: openai, qwen, xai" }, "type": "string", "required": true },
        { "name": "image", "description": { "zh": "要描述的图片URL或VFS路径", "en": "Image to describe, URL or VFS path" }, "type": "string", "required": true },
        { "name": "model", "description": { "zh": "视觉模型名（可选）", "en": "Vision model name (optional)" }, "type": "string", "required": false },
        { "name": "detail", "description": { "zh": "详细程度：short 或 detailed，默认 detailed", "en": "Detail level: short or detailed, default detailed" }, "type": "string", "required": false }
      ]
    },
    {
      "name": "test_key",
      "description": { "zh": "探测一个方式的 API Key 是否被服务端接受，不产生生成费用：401/403 表示密钥被拒绝，其他状态表示密钥已接受。返回 probe_status 与说明，不返回密钥。", "en": "Probe whether one provider's API key is accepted, without spending a generation. 401/403 means rejected." },
      "parameters": [
        { "name": "provider", "description": { "zh": "方式：任一图片或视频 provider id", "en": "Provider: any image or video provider id" }, "type": "string", "required": true }
      ]
    }
  ]
}
*/

import { editImage, generateImage, generateVideo, interrogateImage, listMethods, outpaintImage, removeBackgroundImage, testKey, upscaleImage, vectorizeImage } from './service';
import type { EditRequest, ImageRequest, InterrogateRequest, OutpaintRequest, RemoveBackgroundRequest, UpscaleRequest, VectorizeRequest, VideoRequest } from './model';

/** Lists real provider capabilities and credential readiness without submitting generation requests. */
export function list_methods() {
  return { success: true, message: 'Available image and video providers', data: listMethods() };
}

/** Generates images through the shared service used by the workbench. */
export async function generate_image(params: ImageRequest) {
  return { success: true, message: 'Image generated and saved.', data: await generateImage(params) };
}

/** Generates or edits a video through the selected provider. */
export async function generate_video(params: VideoRequest) {
  return { success: true, message: 'Video generated and saved.', data: await generateVideo(params) };
}

/** Edits one image by prompt through Flux Kontext, Qwen Image Edit or Recraft. */
export async function edit_image(params: EditRequest) {
  return { success: true, message: 'Image edited and saved.', data: await editImage(params) };
}

/** Extends an image beyond its borders. */
export async function outpaint_image(params: OutpaintRequest) {
  return { success: true, message: 'Canvas extended and saved.', data: await outpaintImage(params) };
}

/** Upscales one image through Recraft. */
export async function upscale_image(params: UpscaleRequest) {
  return { success: true, message: 'Image upscaled and saved.', data: await upscaleImage(params) };
}

/** Converts one raster image to SVG through Recraft. */
export async function vectorize_image(params: VectorizeRequest) {
  return { success: true, message: 'Image vectorized and saved.', data: await vectorizeImage(params) };
}

/** Removes the background of one image through Recraft. */
export async function remove_background_image(params: RemoveBackgroundRequest) {
  return { success: true, message: 'Background removed and saved.', data: await removeBackgroundImage(params) };
}

/** Describes an image back into a text-to-image prompt. */
export async function interrogate_image(params: InterrogateRequest) {
  return { success: true, message: 'Image prompt interrogated.', data: await interrogateImage(params) };
}

/** Probes one provider's API key without spending a generation. */
export async function test_key(params: { provider: string }) {
  return { success: true, message: 'Key probe complete.', data: await testKey(params.provider) };
}
