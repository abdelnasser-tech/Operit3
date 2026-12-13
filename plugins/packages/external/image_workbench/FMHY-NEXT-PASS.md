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
