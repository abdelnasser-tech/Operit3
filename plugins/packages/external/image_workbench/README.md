# Image Workbench

The official extra plugin `com.operit.image_workbench` folds the former six independent drawing packages into internal adapters and extends them to 10 image methods and 10 video methods. After adding and enabling it in "More plugins", both the sidebar and toolbox can open the native Compose workbench. The interface and AI call the same public tools. The plugin ships with the app and is not enabled by default.

## Unified tools

- `image_workbench:list_methods`: lists image and video methods, default models, supported options, and key configuration status. Does not return keys.
- `image_workbench:generate_image`: select `openai`, `qwen`, `zhipu`, `xai`, `minimax`, `nanobanana`, `flux`, `qwen_edit`, `zimage`, or `recraft` through `provider`.
- `image_workbench:generate_video`: select `xai`, `veo`, `wan`, `pixverse`, `minimax_video`, `kling`, `luma`, `runway`, `fal`, or `seedance` through `provider`.
- `image_workbench:edit_image`: edits an image by prompt with `flux` (Kontext), `qwen_edit`, or `recraft` (can pass a mask for inpaint).
- `image_workbench:outpaint_image`: extends the canvas. Recraft uses its native outpaint interface; Flux/Qwen are prompt-driven extensions.
- `image_workbench:upscale_image`: upscales, Recraft only (crisp/creative).
- `image_workbench:vectorize_image`: bitmap to SVG, Recraft only.
- `image_workbench:remove_background_image`: removes background, Recraft only.
- `image_workbench:interrogate_image`: reverse-derives a text-to-image prompt from an image, using the selected service's vision chat model.
- `image_workbench:test_key`: probes whether a method's API Key is accepted by the server, without generation cost (401/403 means the key was rejected).

All image requests share `prompt`, `model`, and `file_name`. Count uses `count` (MiniMax 1-9, Recraft 1-6, others 1-4), reference images use `reference_images` (array of public URLs or VFS paths), and prompt optimization uses `optimize_prompt`. Size is uniformly `widthxheight`; MiniMax converts internally to width and height parameters. Nano Banana `resolution` is `1K`, `2K`, or `4K`. Unsupported parameters error, avoiding the user thinking an option took effect. `list_methods` returns the fields each method actually supports.

Results are uniformly `{success, message, data: {provider, kind, prompt, model, assets, markdown, created_at}}`. Each asset has `uri` and `markdown`, and files are written through the existing Host file tool into the plugin VFS directory. Workbench preview, paths, and copied references all use these results. The page session keeps the most recent 20 successful results; files are stored independently.

OpenAI-compatible responses support `b64_json`, `url`, or both fields returned at the same time. When both exist, `b64_json` is used to write VFS. When only `url` is returned, that image is downloaded. When both are missing or empty, it errors.

## Real interfaces and limits per method

Images (all need the user to configure their own API Key in the workbench. Keys exist only in settings, not in code):

- OpenAI: `POST /v1/images/generations`, `gpt-image-1`.
- Qwen: DashScope asynchronous `image-synthesis`, `qwen-image-plus`.
- Zhipu: `POST /api/paas/v4/images/generations`, `glm-image`.
- xAI: `POST /v1/images/generations`, `grok-2-image-1212`.
- MiniMax: `POST /v1/image_generation`, `image-01`.
- Nano Banana: Grsai asynchronous task, `nano-banana-pro`.
- Flux: Black Forest Labs API (`x-key` authentication, not Bearer), `flux-pro-1.1`. `flux-pro-1.1-ultra` uses `aspect_ratio`; `flux-kontext-pro/max` and `flux-2-pro` use `input_image` editing. The result is a signed URL valid for 10 minutes, downloaded and saved immediately.
- Qwen image editing: DashScope synchronous `multimodal-generation`, `qwen-image-edit-plus`. A reference image is required. For pure text-to-image, use `qwen`.
- Z-Image: DashScope synchronous `multimodal-generation`, `z-image-turbo`. Prompt at most 800 characters, total pixels 512x512 to 2048x2048, 1 image per request. Choose one of `size` and `aspect_ratio`.
- Recraft: `POST /v1/images/generations`, `recraftv3`. `style`/`substyle` are supported only by V2/V3 models. Vector models such as `recraftv3_vector` return SVG. `n` is 1-6.

Video (all asynchronous tasks, downloaded and saved after polling, also needing the user's own API Key):

- xAI: `POST /v1/videos/generations`, `grok-imagine-video`, 1-15 seconds, 480p/720p, image-to-video and video editing.
- Google Veo/Omni: Gemini Interactions API (`GEMINI_API_KEY`, `x-goog-api-key`), default `gemini-omni-1.2-flash`, 3-15 seconds, 360p/720p/1080p/4k, 16:9/9:16, with native audio, video returned inline as base64. Veo 3.1 preview models (`veo-3.1-generate-preview` and similar) retired on 2026-10-22, and `predictLongRunning` returns 404. This plugin directly rejects that model instead of pretending it is usable. Google Flow is a web app with no public API; Omni is its API successor.
- Wan: DashScope asynchronous `video-generation/video-synthesis`, `wan2.7-t2v`, 2-15 seconds, 720P/1080P. With a reference image it automatically uses `wan2.7-i2v` (first frame). `wan2.2` duration is fixed at 5 seconds. Video as input is not supported.
- PixVerse: official OpenAPI v2 (`PIXVERSE_API_KEY`, `API-KEY` plus a fresh `Ai-trace-id` each time), `v6`, duration only 5 or 8 seconds. Image-to-video needs the image uploaded first to get `img_id`. A public image URL is first downloaded to VFS, then uploaded, because PixVerse does not accept image URL input.
- MiniMax video: Hailuo API (`MINIMAX_API_KEY`), `MiniMax-Hailuo-02`, 6 or 10 seconds (`Video-01` fixed at 6 seconds), 768P/1080P. The video interface defaults to `https://api.minimax.chat` and can be overridden separately with `MINIMAX_VIDEO_API_BASE_URL`, separate from the image `MINIMAX_API_BASE_URL`.
- Kling: official API (`KLING_ACCESS_KEY` and `KLING_SECRET_KEY` together sign an HS256 JWT; neither can be missing), default `kling-v2-5-turbo`, text-to-video `text2video` and image-to-video `image2video`, duration only 5 or 10 seconds, ratios 16:9/9:16/1:1, `mode` is std/pro, `cfg_scale` is 0 to 1. Local reference images are sent as raw base64, not through Beeimg.
- Luma Dream Machine: official API (`LUMA_API_KEY`), default `ray-2` (also `ray-flash-2`), 540p/720p/1080p/4k, duration 5 or 10 seconds, can `loop`. First-frame image-to-video goes through `keyframes.frame0`. Luma accepts only image URLs, so local reference images are uploaded through Beeimg.
- Runway: official developer API (`RUNWAYML_API_SECRET`, plus `X-Runway-Version: 2024-11-06`), default `gen4.5` (prompt limit 1000 characters, 2 to 10 seconds). `model` can switch to other video models on Runway, whose ratio, duration, and negative prompt rules are validated by the server per model. The shared `aspect_ratio` maps to a Runway pixel ratio, and a pixel ratio such as `1280:720` can also be entered directly. Output URLs expire, so they are downloaded and saved immediately after generation.
- fal: official queue API (`FAL_KEY`, `Authorization: Key ...`). `model` is a fal endpoint ID, default `bytedance/seedance-2.5/flash/text-to-video`, and can switch to any fal video model. With a reference image, the default endpoint automatically switches to its `image-to-video` sibling endpoint. A custom model must itself be an image-to-video or reference-to-video endpoint. After submission, it polls the server-returned `status_url` and fetches `response_url` after completion, without assembling URLs itself.
- Seedance: ByteDance direct BytePlus ModelArk (`SEEDANCE_API_KEY`), default `dreamina-seedance-2-5-260628`, 4 to 30 seconds (2.0 series limit 15 seconds), 480p/720p/1080p/4k, ratios including 21:9 and adaptive, supporting first-frame image, reference video (public URL), `seed`, `watermark`, and `generate_audio`. BytePlus service regions do not include the United States. US users should call Seedance through the fal method above.

Image editing:

- Edit (inpaint/remove): Flux Kontext (prompt positioning, no mask parameter), Qwen image editing (prompt), Recraft `imageToImage`. When Recraft passes a `mask`, it uses `inpaint`.
- Canvas extension: Recraft native `outpaint`. Flux/Qwen have no canvas geometry parameters, so direction and multiplier are written into the edit prompt and the model decides the extension. The README and tool descriptions state this truthfully.
- Upscale: only Recraft has a hosted upscale interface (`crispUpscale`/`creativeUpscale`). Flux and Qwen do not. Calling other methods errors directly instead of pretending to upscale.
- Vectorize and background removal: Recraft only (`vectorize`/`removeBackground`).
- Reverse prompt: a vision chat model call, not an image generation call. OpenAI `gpt-4o-mini`, Qwen `qwen-vl-max` (DashScope compatible-mode), xAI `grok-2-vision-1212`.

Not connected (honest limits, not pretending to be usable): FramePack and IOPaint are local/self-hosted tools with no hosted interface directly callable with an API Key. Civitai is a model library, not a generation API. Google Flow has no public API (see above). Nano Banana 3 (Gemini native image model) needs Gemini API image generation permission and is not in this plugin's DashScope/Grsai path. Mage (mage.space) has an official API and SDK (`MAGE_API_KEY`, image architecture `mango`), but its documentation domain was blocked by policy in this round of fetching, and the raw HTTP path and authentication header format could not be verified, so it was not connected by guessing. See the list in `FMHY-NEXT-PASS.md`.

## Configuration

After selecting a method in the workbench, expand "Configure API Key and interface". Configuration is stored in the unified `image_workbench` environment variable namespace. Configuration in the former independent package namespaces needs to be saved again here. Each method is configured separately, and using one method does not require filling in other methods' keys. Methods supporting custom addresses can configure the corresponding interface address. `test_key` can probe whether a key is accepted before generation.

Local reference images for MiniMax, Nano Banana, Qwen image editing, and Recraft are uploaded to Beeimg, so `BEEIMG_API_KEY` needs to be configured. The workbench shows this behavior beside the reference image input. Using a public image URL does not need local file upload. Flux, xAI image-to-video, and Veo/Omni send local images directly through data URLs, not through Beeimg. Wan first frame and PixVerse image-to-video are handled as in the section above.

## Check and package

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm run check
corepack pnpm test
corepack pnpm run pack:toolpkg
```

The standard plugin synchronizer packages this directory and removes the already deleted six independent entries from external bundled resources. Real server generation needs a valid key. Automated tests use HTTP/Host fixtures that can inspect requests and file writes, and test keys are all fake keys (such as `flux-secret`), containing no real credentials.
