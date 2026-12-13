# 生图工作台

官方额外插件 `com.operit.image_workbench` 将原先六个独立绘图包收为内部适配器，
并扩展为 10 个图片方式与 10 个视频方式。在“更多插件”中添加并启用后，侧边栏和
工具箱均可打开原生 Compose 工作台，界面与 AI 调用同一个公共工具。插件随应用
附带，默认不启用。

## 统一工具

- `image_workbench:list_methods`：列出生图与视频方式、默认模型、支持的选项与密钥配置状态，不返回密钥。
- `image_workbench:generate_image`：通过 `provider` 选择 `openai`、`qwen`、`zhipu`、`xai`、`minimax`、`nanobanana`、`flux`、`qwen_edit`、`zimage`、`recraft`。
- `image_workbench:generate_video`：通过 `provider` 选择 `xai`、`veo`、`wan`、`pixverse`、`minimax_video`、`kling`、`luma`、`runway`、`fal`、`seedance`。
- `image_workbench:edit_image`：按提示词编辑图片，`flux`（Kontext）、`qwen_edit`、`recraft`（可传 mask 做 inpaint）。
- `image_workbench:outpaint_image`：扩展画布；Recraft 用原生 outpaint 接口，Flux/Qwen 为提示词驱动扩展。
- `image_workbench:upscale_image`：放大，仅 Recraft（crisp/creative）。
- `image_workbench:vectorize_image`：位图转 SVG，仅 Recraft。
- `image_workbench:remove_background_image`：去背景，仅 Recraft。
- `image_workbench:interrogate_image`：把图片反推成文生图提示词，使用所选服务的视觉聊天模型。
- `image_workbench:test_key`：探测一个方式的 API Key 是否被服务端接受，不产生生成费用（401/403 表示密钥被拒绝）。

所有图片请求共用 `prompt`、`model`、`file_name`。数量使用 `count`（MiniMax 1-9，
Recraft 1-6，其余 1-4），参考图片使用 `reference_images`（公网 URL 或 VFS 路径
数组），提示词优化使用 `optimize_prompt`。尺寸统一为 `宽x高`，MiniMax 内部转换
为宽高参数；Nano Banana 的 `resolution` 为 `1K`、`2K` 或 `4K`。不支持的参数会
报错，避免用户以为某个选项已经生效。`list_methods` 返回各方式实际支持的字段。

结果统一为 `{success, message, data: {provider, kind, prompt, model, assets, markdown, created_at}}`。
每个 asset 有 `uri` 和 `markdown`，文件通过现有 Host 文件工具写入插件 VFS 目录。
工作台预览、路径和复制引用均使用这些结果。页面会话保留最近 20 次成功结果；文件独立保存。

OpenAI 兼容响应支持 `b64_json`、`url` 或同时返回两个字段。同时存在时使用 `b64_json`
写入 VFS；仅返回 `url` 时下载该图片；两者均缺失或为空时会报错。

## 各方式的真实接口与限制

图片（全部需要用户在工作台配置自己的 API Key，密钥只存在设置里，不进代码）：

- OpenAI：`POST /v1/images/generations`，`gpt-image-1`。
- Qwen：DashScope 异步 `image-synthesis`，`qwen-image-plus`。
- 智谱：`POST /api/paas/v4/images/generations`，`glm-image`。
- xAI：`POST /v1/images/generations`，`grok-2-image-1212`。
- MiniMax：`POST /v1/image_generation`，`image-01`。
- Nano Banana：Grsai 异步任务，`nano-banana-pro`。
- Flux：Black Forest Labs API（`x-key` 认证，非 Bearer），`flux-pro-1.1`；
  `flux-pro-1.1-ultra` 用 `aspect_ratio`，`flux-kontext-pro/max` 与 `flux-2-pro`
  用 `input_image` 编辑；结果为 10 分钟有效的签名 URL，立即下载保存。
- Qwen 图片编辑：DashScope 同步 `multimodal-generation`，`qwen-image-edit-plus`，
  必须有参考图，纯文生图请用 `qwen`。
- Z-Image：DashScope 同步 `multimodal-generation`，`z-image-turbo`；提示词最多
  800 字符，总像素 512x512 至 2048x2048，每次 1 张；`size` 与 `aspect_ratio` 二选一。
- Recraft：`POST /v1/images/generations`，`recraftv3`；`style`/`substyle` 仅
  V2/V3 模型支持，`recraftv3_vector` 等向量模型返回 SVG；`n` 为 1-6。

视频（全部异步任务、轮询后下载保存，同样需要用户自己的 API Key）：

- xAI：`POST /v1/videos/generations`，`grok-imagine-video`，1-15 秒，480p/720p，
  图生视频与视频编辑。
- Google Veo/Omni：Gemini Interactions API（`GEMINI_API_KEY`，`x-goog-api-key`），
  默认 `gemini-omni-1.2-flash`，3-15 秒，360p/720p/1080p/4k，16:9/9:16，带原生
  音频，视频以 base64 内联返回。Veo 3.1 预览模型（`veo-3.1-generate-preview` 等）
  已于 2026-10-22 退役，`predictLongRunning` 返回 404，本插件直接拒绝该模型，
  不假装可用；Google Flow 是网页应用，没有公开 API，Omni 是其 API 后继。
- Wan：DashScope 异步 `video-generation/video-synthesis`，`wan2.7-t2v`，2-15 秒，
  720P/1080P；有参考图时自动用 `wan2.7-i2v`（首帧）；`wan2.2` 时长固定 5 秒。
  不支持以视频作为输入。
- PixVerse：官方 OpenAPI v2（`PIXVERSE_API_KEY`，`API-KEY` + 每次新鲜的
  `Ai-trace-id`），`v6`，时长仅 5 或 8 秒；图生视频需先上传图片取 `img_id`，
  公网图片 URL 会先下载到 VFS 再上传，因为 PixVerse 不接受图片 URL 输入。
- MiniMax 视频：Hailuo API（`MINIMAX_API_KEY`），`MiniMax-Hailuo-02`，6 或 10 秒
  （`Video-01` 固定 6 秒），768P/1080P；视频接口默认 `https://api.minimax.chat`，
  可用 `MINIMAX_VIDEO_API_BASE_URL` 单独覆盖，与图片的 `MINIMAX_API_BASE_URL` 分开。
- Kling 可灵：官方 API（`KLING_ACCESS_KEY` 与 `KLING_SECRET_KEY` 一起签发
  HS256 JWT，缺一不可），默认 `kling-v2-5-turbo`，文生 `text2video` 与图生
  `image2video`，时长仅 5 或 10 秒，比例 16:9/9:16/1:1，`mode` 为 std/pro，
  `cfg_scale` 为 0 到 1；本地参考图以原始 base64 发送，不经过 Beeimg。
- Luma Dream Machine：官方 API（`LUMA_API_KEY`），默认 `ray-2`（另有
  `ray-flash-2`），540p/720p/1080p/4k，时长 5 或 10 秒，可 `loop`；首帧图生
  视频走 `keyframes.frame0`，Luma 只接受图片 URL，本地参考图经 Beeimg 上传。
- Runway：官方开发者 API（`RUNWAYML_API_SECRET`，另带
  `X-Runway-Version: 2024-11-06`），默认 `gen4.5`（提示词上限 1000 字符，
  2 到 10 秒），`model` 可换 Runway 上的其他视频模型，其比例、时长与负面
  提示词规则由服务端按模型校验；共享 `aspect_ratio` 映射为 Runway 像素比，
  也可直接填像素比例如 `1280:720`；输出 URL 会过期，生成后立即下载保存。
- fal：官方队列 API（`FAL_KEY`，`Authorization: Key ...`），`model` 是 fal
  端点 ID，默认 `bytedance/seedance-2.5/flash/text-to-video`，可换任意 fal
  视频模型；带参考图时默认端点自动切到其 `image-to-video` 兄弟端点，自定义
  模型需本身是 image-to-video 或 reference-to-video 端点；提交后轮询服务端
  返回的 `status_url`，完成后再取 `response_url`，不自行拼 URL。
- Seedance：ByteDance 直连 BytePlus ModelArk（`SEEDANCE_API_KEY`），默认
  `dreamina-seedance-2-5-260628`，4 到 30 秒（2.0 系列上限 15 秒），
  480p/720p/1080p/4k，比例含 21:9 与 adaptive，支持首帧图、参考视频
  （公网 URL）、`seed`、`watermark` 与 `generate_audio`。BytePlus 服务地区
  不含美国，美国用户请用上面的 fal 方式调用 Seedance。

图片编辑：

- 编辑（inpaint/remove）：Flux Kontext（提示词定位，无 mask 参数）、Qwen 图片
  编辑（提示词）、Recraft `imageToImage`，Recraft 传 `mask` 时用 `inpaint`。
- 扩展画布：Recraft 原生 `outpaint`；Flux/Qwen 没有画布几何参数，方向与倍率
  写入编辑提示词，由模型决定扩展，README 与工具说明均如实写明。
- 放大：仅 Recraft 有托管放大接口（`crispUpscale`/`creativeUpscale`）；Flux 与
  Qwen 没有，调用其他方式会直接报错而不是假装放大。
- 向量化与去背景：仅 Recraft（`vectorize`/`removeBackground`）。
- 反推提示词：视觉聊天模型调用，不是生图调用；OpenAI `gpt-4o-mini`、Qwen
  `qwen-vl-max`（DashScope compatible-mode）、xAI `grok-2-vision-1212`。

未接入（诚实限制，不假装可用）：FramePack 与 IOPaint 是本地/自托管工具，没有
可直接用 API Key 调用的托管接口；Civitai 是模型库，不是生成 API；Google Flow
没有公开 API（见上）；Nano Banana 3（Gemini 原生图片模型）需 Gemini API 的
图片生成权限，不在本插件的 DashScope/Grsai 路径内；Mage（mage.space）有官方
API 与 SDK（`MAGE_API_KEY`，图片架构 `mango`），但其文档域名在本轮抓取中被
策略拦截，原始 HTTP 路径与认证头格式未能核实，因此没有凭猜测接入，详见
`FMHY-NEXT-PASS.md` 的清单。

## 配置

在工作台中选择方式后展开“配置 API Key 与接口”。配置保存在统一的 `image_workbench`
环境变量命名空间，原独立包命名空间中的配置需要在这里重新保存。各方式分别配置，
使用一种方式无需填写其他方式的密钥。支持自定义地址的方式可配置对应接口地址。
`test_key` 可在生成前探测密钥是否被接受。

MiniMax、Nano Banana、Qwen 图片编辑和 Recraft 的本地参考图会上传到 Beeimg，
因此需要配置 `BEEIMG_API_KEY`；工作台会在参考图输入旁显示此行为。使用公网图片
URL 不需要上传本地文件。Flux、xAI 图生视频与 Veo/Omni 通过 data URL 直接发送
本地图片，不经过 Beeimg；Wan 的首帧与 PixVerse 的图生视频按上节方式处理。

## 检查与打包

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm run check
corepack pnpm test
corepack pnpm run pack:toolpkg
```

标准插件同步器会打包本目录，并从 external 附带资源中移除已经删除的六个独立入口。
服务端真实生成需要有效密钥，自动测试使用可检查请求与文件写入的 HTTP/Host 夹具，
测试密钥均为假密钥（如 `flux-secret`），不含真实凭据。
