# FMHY next pass inventory, Dec 12, 2026

Scope of this pass: Mage provider if its docs were reachable without guessing
endpoints, Kling, Luma, Runway, fal and Seedance video providers in Image
Workbench, the remaining FMHY sublinks inventoried only, and the
ai_providers_hub A2A server limit wording now that a native server exists.
No commit, push or build was done in this pass.

## Implemented in Image Workbench

- Kling: official API, Access Key plus Secret Key HS256 JWT, text2video and
  image2video, 5 or 10 seconds, std or pro, cfg_scale 0 to 1.
- Luma: official Dream Machine API, ray-2 default, keyframes first frame,
  loop, 540p to 4k, 5 or 10 seconds. Local reference images go through
  Beeimg because Luma only accepts image URLs.
- Runway: official developer API, gen4.5 default, model can name another
  Runway video model, aspect ratio mapped to Runway pixel ratios.
- fal: official queue API. The model field is the fal endpoint ID, so any
  fal video model works. Default is Seedance 2.5 Flash text-to-video, and a
  reference image switches the default to its image-to-video sibling.
- Seedance: direct BytePlus ModelArk, dreamina-seedance-2-5-260628 default,
  first frame image, reference video, seed, watermark, generate_audio.
  BytePlus is not offered in the United States, so the fal provider is the
  Seedance path there. This caveat is in the catalog, tool text and README.

Docs actually opened this pass: Luma video generation docs, BytePlus
ModelArk create video generation task docs, fal Inference API docs, and the
official Mage SDK package page on npm. Kling, Runway and fal model details
were corroborated through search results from their official docs domains
and multiple independent integrations. No endpoint was invented: every path,
header and field above appears in one of those sources.

## Mage: inventoried, not implemented

- Mage has an official API and official TypeScript and Python SDKs.
  A key is created under API, API Keys, and set as MAGE_API_KEY. The SDK
  base URL is https://api.mage.space. Image architecture id is mango, video
  is cherry, model_id selects a variant, aspect_ratio and a reference image
  URL or data URL are supported, submissions carry an Idempotency-Key, and
  a completed request exposes result.url. Results are kept 30 days.
- The documentation domain docs.mage.space was blocked by fetch policy in
  this pass, and the SDK page does not state the raw HTTP paths or the auth
  header format. Per the no guessing rule, no Mage provider was shipped.
  Next step: read the Mage API reference through a reachable route, confirm
  the generate and request read paths plus auth header, then add Mage as an
  image provider (mango) and optionally a video provider (cherry) with the
  same option surface.

## Remaining FMHY sublinks: inventoried only, not visited this pass

From the Dec 10 handoff, these were already known unvisited after 429 rate
limits or domain blocks, and this pass did not visit them either. They stay
unvisited until a later pass fetches them within rate limits:

- Coding and developer tools: ZCode, Ampcode, FreeBuff, jcode, omp, cmux,
  AI Web Coding entries, Developer Utilities entries, Machine Learning
  entries. Poolside was visited and integrated in ai_providers_hub on
  Dec 12, so it is off this list.
- Media: Wan Video and Bing Create were listed unvisited on Dec 10. Wan
  video is already integrated through DashScope, and Bing Create has no
  public API key path known; both still need an individual visit before any
  claim either way. Suno and ElevenLabs were domain blocked on Dec 10;
  ElevenLabs Music was integrated in Voice Studio on Dec 12 through its
  documented API, Suno remains unvisited.
- Mage: see above, docs domain blocked this pass, SDK page visited.

Nothing in this file claims a link was visited unless it is listed under
docs actually opened or integrated with a date.

## Dec 13, 2026 pass: unvisited links visited, verdicts

Visited this pass: the FMHY developer-tools page itself (AI Web Coding,
Developer Utilities, and Machine Learning sections read in full), ZCode docs
(code.z.ai Connect Models and FAQ), Amp SDK and CLI pages, FreeBuff pages,
jcode, omp, and cmux listings, Mage SDK pages on npm and PyPI plus its MCP
connector listing, Suno API status pages, and Bing Image Creator API status
pages. No commit, push, or build was done in this pass.

Implemented in AI Providers Hub:

- GLM via Z.ai and BigModel, the provider surface behind ZCode. Access
  methods: zai_coding (https://api.z.ai/api/coding/paas/v4, OpenAI protocol),
  zai_anthropic (https://api.z.ai/api/anthropic), bigmodel_coding
  (https://open.bigmodel.cn/api/coding/paas/v4), bigmodel_anthropic
  (https://open.bigmodel.cn/api/anthropic), and custom with any base URL and
  either protocol. Default model glm-5.4. API key, model, temperature, max
  tokens, system prompt, and extra_body_json are all options. Coding Plan,
  Team, and pay-as-you-go keys are not interchangeable; that caveat is in the
  tool text, settings text, and the missing-key error.
- mcp_preset tool with import-ready remote MCP config for the two official
  keyless connectors: Mage https://mcp.mage.space/mcp and Suno
  https://api.suno.com/mcp, both streamable-http with account sign-in.

Visited, not implemented, with reasons:

- Amp (Ampcode): coding agent CLI and desktop app. Its API key
  (AMP_API_KEY) drives the Amp CLI and SDKs on a computer; there is no hosted
  chat endpoint to call from a phone ToolPkg. Agent Harness already ported
  Amp automations and Spaces ideas on Dec 12.
- FreeBuff: free ad-funded coding agent, desktop and CLI, no API key by
  design. Nothing to integrate; model access is inside its own app.
- jcode, omp (Oh My Pi), cmux: terminal coding agents and a macOS terminal.
  No provider API. Agent Harness already ported jcode confidence stepping,
  omp stream rules and hashline edits, and cmux parallel workspaces on Dec 12.
- AI Web Coding entries (Arena, Intelligence, Z.ai chat, Kimi, Google AI
  Studio, Qwen, MiniMax, v0, Bolt.new, app builders): web chat and app
  builder sites, no new API key surface beyond providers already integrated.
  Z.ai chat is covered by the GLM provider above.
- Developer Utilities entries: indexes (Awesome AI Coding Tools, MCP Market,
  Skills), CodeRabbit and PR-Agent, token savers, 9Router, CC Switch,
  Langfuse, Ccusage, Querit (already integrated), Repomix, Pieces,
  HyperFrames. Agent Harness already ported PR-Agent, 9Router, Langfuse, and
  ccusage ideas on Dec 12. No new key-based API found in this pass.
- Machine Learning entries: framework and resource indexes, Hugging Face
  (already integrated), ModelScope, Unsloth, DeepSpeed, Netron, MMDeploy.
  Training and framework tooling, no phone-callable API.
- Wan Video: already integrated through DashScope (wan_draw).
- Bing Create: no public API or API key. Consumer web tool only; unofficial
  cookie wrappers are not integrated.
- Suno: no public self-serve API key as of Dec 2026. Developer API is a
  partner beta; the official route for assistants is Suno MCP, now a preset.
  Third-party Suno keys are not Suno keys and are not integrated.
- Mage: official API and SDKs exist and a key is created under API, API Keys,
  but the raw HTTP paths and auth header are still not confirmed from a
  reachable source in this pass. The SDK tarball downloaded for inspection
  was flagged by an execution-risk check and was not extracted or run. Per
  the no guessing rule, no direct HTTP Mage provider is shipped; the official
  Mage MCP connector is integrated as a preset instead. Next step remains:
  read the Mage API reference through a reachable route, confirm generate and
  request read paths plus auth header, then add Mage image (mango) and video
  (cherry) providers with the full option surface.

Settings remaining items closed in this pass:

- Extension catalog summary log line: snapshot now logs installed, enabled,
  bundled available, diagnostics, and counts by kind and scope, so a
  screenshot total can be reconciled against device records.
- Subpackage state persistence trap: saving subpackage states no longer
  drops a stored state whose name is not in the record members list (legacy
  or renamed child). It stays on the record that already holds it.
- Settings search profile and control index failures from the systematic
  bug gate already pass at this head (20 of 20), verified by running the
  gate. No change needed.
