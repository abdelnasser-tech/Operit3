import assert from 'node:assert/strict';
import test from 'node:test';
import { createHmac } from 'node:crypto';
import { host, plain, toolRuntime } from './runtime.mjs';

const keys = { OPENAI_API_KEY: 'openai-secret', DASHSCOPE_API_KEY: 'qwen-secret', ZHIPU_API_KEY: 'zhipu-secret', XAI_API_KEY: 'xai-secret', MINIMAX_API_KEY: 'minimax-secret', NANOBANANA_API_KEY: 'nano-secret', BFL_API_KEY: 'flux-secret', RECRAFT_API_KEY: 'recraft-secret', GEMINI_API_KEY: 'gemini-secret', PIXVERSE_API_KEY: 'pixverse-secret', KLING_ACCESS_KEY: 'kling-access', KLING_SECRET_KEY: 'kling-secret', LUMA_API_KEY: 'luma-secret', RUNWAYML_API_SECRET: 'runway-secret', FAL_KEY: 'fal-secret', SEEDANCE_API_KEY: 'seedance-secret' };

const dashscopeImage = url => ({ output: { choices: [{ message: { content: [{ image: url }] } }] } });

for (const [provider, responses, input = {}] of [
  ['openai', [{ data: [{ b64_json: 'aW1hZ2U=' }] }]],
  ['qwen', [{ output: { task_id: 'qwen-job' } }, { output: { task_status: 'RUNNING' } }, { output: { task_status: 'SUCCEEDED', results: [{ url: 'https://images.test/qwen.png' }] } }]],
  ['zhipu', [{ data: [{ url: 'https://images.test/zhipu.png' }] }]],
  ['xai', [{ data: [{ url: 'https://images.test/xai.jpeg' }] }]],
  ['minimax', [{ base_resp: { status_code: 0 }, data: { image_base64: ['aW1hZ2U='] } }]],
  ['nanobanana', [{ code: 0, data: { id: 'nano-job' } }, { code: -22 }, { code: 0, data: { status: 'succeeded', results: [{ url: 'https://images.test/nano.png' }] } }]],
  ['flux', [{ id: 'flux-job', polling_url: 'https://api.bfl.ai/v1/get_result?id=flux-job' }, { status: 'Pending' }, { status: 'Ready', result: { sample: 'https://images.test/flux.jpeg' } }]],
  ['qwen_edit', [dashscopeImage('https://images.test/qwen-edit.png')], { reference_images: ['https://images.test/ref.png'] }],
  ['zimage', [dashscopeImage('https://images.test/zimage.png')]],
  ['recraft', [{ data: [{ b64_json: 'aW1hZ2U=' }] }]],
]) {
  test(`${provider} uses the unified public request and VFS asset response`, async () => {
    const io = host(structuredClone(responses), keys), tools = await toolRuntime(io);
    const output = plain(await tools.generate_image({ provider, prompt: '  a quiet garden  ', ...input }));
    assert.equal(output.success, true);
    assert.equal(output.data.provider, provider);
    assert.equal(output.data.prompt, 'a quiet garden');
    assert.equal(output.data.kind, 'image');
    assert.equal(output.data.assets.length, 1);
    assert.equal(io.writes.length, 1);
    assert.match(output.data.assets[0].uri, new RegExp(`^/operitapp/plugins/image_workbench/generations/${provider}/`));
    assert.equal(output.data.markdown, `![Generated image](${io.writes[0].path})`);
    assert.ok(!JSON.stringify(output).includes('-secret'));
    assert.ok(io.requests.filter(request => request.headers.Authorization).every(request => request.headers.Authorization.endsWith('-secret')));
    if (provider === 'flux') assert.equal(io.requests[0].headers['x-key'], 'flux-secret');
  });
}

test('count, dimensions and boolean controls map to service parameters and retain every output', async () => {
  const io = host([{ output: { task_id: 'batch' } }, { output: { task_status: 'SUCCEEDED', results: [{ url: 'https://images.test/1.png' }, { url: 'https://images.test/2.png' }] } }], keys);
  const output = await (await toolRuntime(io)).generate_image({ provider: 'qwen', prompt: 'garden', count: 2, size: '1024x1024', optimize_prompt: false, watermark: false, negative_prompt: 'text' });
  assert.deepEqual(io.requests[0].body.parameters, { n: 2, size: '1024*1024', prompt_extend: false, watermark: false, negative_prompt: 'text' });
  assert.equal(output.data.assets.length, 2);
  assert.equal(new Set(io.writes.map(file => file.path)).size, 2);
  const mini = host([{ data: { image_base64: ['aQ==', 'aQ=='] } }], keys);
  const result = await (await toolRuntime(mini)).generate_image({ provider: 'minimax', prompt: 'garden', size: '1024x768', count: 2, optimize_prompt: false, watermark: true });
  assert.equal(mini.requests[0].body.width, 1024);
  assert.equal(mini.requests[0].body.height, 768);
  assert.equal(mini.requests[0].body.prompt_optimizer, false);
  assert.equal(mini.requests[0].body.aigc_watermark, true);
  assert.equal(result.data.assets.length, 2);
});

test('reference inputs use the shared field and local uploads require an explicit credential', async () => {
  const env = { ...keys, BEEIMG_API_KEY: 'bee-key' };
  const io = host([{ data: { image_base64: ['aQ=='] } }], env);
  await (await toolRuntime(io)).generate_image({ provider: 'minimax', prompt: 'garden', reference_images: ['https://images.test/reference.png', '/selected/portrait.png'] });
  assert.equal(io.uploads[0].files[0].file_path, '/selected/portrait.png');
  assert.deepEqual(io.requests[0].body.subject_reference.map(item => item.image_file), ['https://images.test/reference.png', 'https://images.test/uploaded.png']);
  const missing = host([], keys), tools = await toolRuntime(missing);
  await assert.rejects(tools.generate_image({ provider: 'minimax', prompt: 'garden', reference_images: ['/selected/portrait.png'] }), /Beeimg/);
  assert.equal(missing.uploads.length, 0);
  assert.equal(missing.requests.length, 0);
});

test('capability validation rejects unsupported options before creating a paid generation', async () => {
  const io = host([], keys), tools = await toolRuntime(io);
  for (const input of [{ provider: 'openai', prompt: 'garden', count: 2 }, { provider: 'qwen', prompt: 'garden', count: 1.5 }, { provider: 'minimax', prompt: 'garden', size: '1024x1024', aspect_ratio: '1:1' }, { provider: 'nanobanana', prompt: 'garden', model: 'nano-banana', resolution: '4K' }]) await assert.rejects(tools.generate_image(input));
  assert.equal(io.requests.length, 0);
});

test('HTTP, malformed JSON, failed tasks and failed file writes propagate without another request', async () => {
  for (const response of [{ httpStatus: 401, error: 'bad credential' }, { raw: '{' }]) {
    const io = host([response], keys);
    await assert.rejects((await toolRuntime(io)).generate_image({ provider: 'openai', prompt: 'garden' }));
    assert.equal(io.requests.length, 1); assert.equal(io.writes.length, 0);
  }
  const failed = host([{ output: { task_id: 'failed' } }, { output: { task_status: 'FAILED' } }], keys);
  await assert.rejects((await toolRuntime(failed)).generate_image({ provider: 'qwen', prompt: 'garden' }), /failed/);
  assert.equal(failed.requests.length, 2);
  const disk = host([{ data: [{ b64_json: 'aQ==' }] }], keys);
  disk.tools.Files.writeBinary = async () => ({ successful: false, details: 'disk full' });
  await assert.rejects((await toolRuntime(disk)).generate_image({ provider: 'openai', prompt: 'garden' }), /disk full/);
});

test('only the selected credential is required and list_methods never returns credentials', async () => {
  const io = host([{ data: [{ b64_json: 'aQ==' }] }], { OPENAI_API_KEY: 'one-secret' });
  const tools = await toolRuntime(io), methods = plain(tools.list_methods());
  assert.equal(methods.data.length, 20);
  assert.deepEqual(methods.data.filter(item => item.configured).map(item => item.id), ['openai']);
  assert.deepEqual(methods.data.filter(item => item.kind === 'video').map(item => item.id), ['xai', 'veo', 'wan', 'pixverse', 'minimax_video', 'kling', 'luma', 'runway', 'fal', 'seedance']);
  assert.ok(!JSON.stringify(methods).includes('one-secret'));
  await tools.generate_image({ provider: 'openai', prompt: 'garden' });
  await assert.rejects(tools.generate_image({ provider: 'zhipu', prompt: 'garden' }), /API key/);
});

test('compatible endpoint configuration produces one canonical URL and supports explicit URL image responses', async () => {
  for (const base of ['https://compatible.test', 'https://compatible.test/v1/', 'https://compatible.test/v1/images/generations']) {
    const io = host([{ data: [{ url: 'https://images.test/result.png' }] }], { ...keys, OPENAI_API_BASE_URL: base });
    await (await toolRuntime(io)).generate_image({ provider: 'openai', prompt: 'garden' });
    assert.equal(io.requests[0].url, 'https://compatible.test/v1/images/generations');
    assert.equal(io.writes[0].url, 'https://images.test/result.png');
  }
});

test('OpenAI responses containing both encodings save base64 without downloading the URL', async () => {
  const io = host([{ data: [{ b64_json: 'aW1hZ2U=', url: 'https://images.test/result.png', revised_prompt: 'a quiet garden' }] }], keys);
  const output = await (await toolRuntime(io)).generate_image({ provider: 'openai', prompt: 'garden' });
  assert.equal(output.success, true);
  assert.equal(output.data.assets.length, 1);
  assert.equal(io.requests.length, 1);
  assert.equal(io.writes.length, 1);
  assert.equal(io.writes[0].data, 'aW1hZ2U=');
  assert.equal(io.writes[0].url, undefined);
  assert.equal(output.data.assets[0].uri, io.writes[0].path);
});

test('OpenAI responses without either encoding fail before writing a file', async () => {
  for (const response of [{}, { data: [] }, { data: [null] }, { data: [{}] }, { data: [{ b64_json: '', url: '' }] }]) {
    const io = host([response], keys);
    await assert.rejects((await toolRuntime(io)).generate_image({ provider: 'openai', prompt: 'garden' }), /b64_json or url/);
    assert.equal(io.requests.length, 1);
    assert.equal(io.writes.length, 0);
  }
});

test('xAI video shares assets while keeping image references inside the service request', async () => {
  const io = host([{ request_id: 'video-job' }, { status: 'processing' }, { status: 'done', video: { url: 'https://images.test/output.mp4' } }], keys);
  const output = await (await toolRuntime(io)).generate_video({ provider: 'xai', prompt: 'garden', reference_image: '/selected/reference.png', duration: 6 });
  assert.equal(output.data.kind, 'video');
  assert.match(io.requests[0].body.image.url, /^data:image\/png;base64,/);
  assert.equal(io.requests[0].body.duration, 6);
  assert.equal(io.uploads.length, 0);
  assert.match(output.data.assets[0].uri, /\.mp4$/);
});

test('new image providers map their options and reject provider-specific misuse before any paid call', async () => {
  const io = host([{ data: [{ b64_json: 'aQ==' }] }], keys);
  const tools = await toolRuntime(io);
  const recraft = await tools.generate_image({ provider: 'recraft', prompt: 'garden', count: 2, size: '1024x1024', style: 'realistic_image', negative_prompt: 'text' });
  assert.equal(recraft.data.assets.length, 1);
  assert.equal(io.requests[0].body.n, 2);
  assert.equal(io.requests[0].body.style, 'realistic_image');
  assert.equal(io.requests[0].body.negative_prompt, 'text');
  assert.equal(io.requests[0].url, 'https://external.api.recraft.ai/v1/images/generations');
  const flux = host([{ id: 'f1', polling_url: 'https://api.bfl.ai/v1/get_result?id=f1' }, { status: 'Ready', result: { sample: 'https://images.test/f.jpeg' } }], keys);
  await (await toolRuntime(flux)).generate_image({ provider: 'flux', prompt: 'garden', size: '1024x1024', seed: 7, optimize_prompt: true });
  assert.equal(flux.requests[0].body.width, 1024);
  assert.equal(flux.requests[0].body.seed, 7);
  assert.equal(flux.requests[0].body.prompt_upsampling, true);
  assert.equal(flux.requests[1].url, 'https://api.bfl.ai/v1/get_result?id=f1');
  const zimage = host([{ output: { choices: [{ message: { content: [{ image: 'https://images.test/z.png' }] } }] } }], keys);
  await (await toolRuntime(zimage)).generate_image({ provider: 'zimage', prompt: 'garden', aspect_ratio: '16:9', seed: 3 });
  assert.equal(zimage.requests[0].body.parameters.size, '1280*720');
  assert.equal(zimage.requests[0].body.parameters.seed, 3);
  assert.equal(zimage.requests[0].body.model, 'z-image-turbo');
  for (const input of [
    { provider: 'qwen_edit', prompt: 'garden' },
    { provider: 'flux', prompt: 'garden', aspect_ratio: '16:9' },
    { provider: 'recraft', prompt: 'garden', model: 'recraftv4_1', style: 'realistic_image' },
    { provider: 'zimage', prompt: 'garden', size: '1024x1024', aspect_ratio: '1:1' },
  ]) {
    const guarded = host([], keys);
    await assert.rejects((await toolRuntime(guarded)).generate_image(input));
    assert.equal(guarded.requests.length, 0);
  }
});

test('video providers share assets: Veo/Omni inline, Wan and MiniMax polled, PixVerse uploaded', async () => {
  const veo = host([{ steps: [{ type: 'model_output', content: [{ type: 'video', data: 'dmlkZW8=' }] }] }], keys);
  const veoOut = await (await toolRuntime(veo)).generate_video({ provider: 'veo', prompt: 'a marble rolling', duration: 5, aspect_ratio: '9:16', resolution: '720p' });
  assert.equal(veoOut.data.kind, 'video');
  assert.equal(veo.requests[0].headers['x-goog-api-key'], 'gemini-secret');
  assert.equal(veo.requests[0].body.model, 'gemini-omni-1.2-flash');
  assert.equal(veo.requests[0].body.response_format.duration, '5s');
  assert.match(veoOut.data.assets[0].uri, /\.mp4$/);
  const wan = host([{ output: { task_id: 'wan-job' } }, { output: { task_status: 'RUNNING' } }, { output: { task_status: 'SUCCEEDED', video_url: 'https://images.test/wan.mp4' } }], keys);
  const wanOut = await (await toolRuntime(wan)).generate_video({ provider: 'wan', prompt: 'a cat running', duration: 5, resolution: '720P', aspect_ratio: '16:9', negative_prompt: 'blurry', seed: 11 });
  assert.equal(wanOut.data.model, 'wan2.7-t2v');
  assert.equal(wan.requests[0].body.parameters.ratio, '16:9');
  assert.equal(wan.requests[0].body.parameters.seed, 11);
  assert.equal(wan.requests[1].url, 'https://dashscope.aliyuncs.com/api/v1/tasks/wan-job');
  const pix = host([{ ErrCode: 0, Resp: { video_id: 123 } }, { ErrCode: 0, Resp: { status: 5 } }, { ErrCode: 0, Resp: { status: 1, url: 'https://images.test/pix.mp4' } }], keys);
  const pixOut = await (await toolRuntime(pix)).generate_video({ provider: 'pixverse', prompt: 'a garden', duration: 5, resolution: '720p' });
  assert.equal(pixOut.data.kind, 'video');
  assert.equal(pix.requests[0].headers['API-KEY'], 'pixverse-secret');
  assert.ok(pix.requests[0].headers['Ai-trace-id']);
  assert.equal(pix.requests[0].body.model, 'v6');
  const pixImg = host([{ ErrCode: 0, Resp: { video_id: 124 } }, { ErrCode: 0, Resp: { status: 1, url: 'https://images.test/pix2.mp4' } }], keys);
  await (await toolRuntime(pixImg)).generate_video({ provider: 'pixverse', prompt: 'animate this', reference_image: '/selected/ref.png', duration: 8 });
  assert.equal(pixImg.uploads[0].files[0].file_path, '/selected/ref.png');
  assert.equal(pixImg.requests[0].body.img_id, 'pixverse-img-1');
  assert.equal(pixImg.requests[0].url, 'https://app-api.pixverse.ai/openapi/v2/video/img/generate');
  const mm = host([{ task_id: 'mm-job' }, { status: 'Processing' }, { status: 'Success', file_id: 'file-1' }, { file: { download_url: 'https://images.test/mm.mp4' } }], keys);
  const mmOut = await (await toolRuntime(mm)).generate_video({ provider: 'minimax_video', prompt: 'a garden', duration: 6, resolution: '1080P' });
  assert.equal(mmOut.data.model, 'MiniMax-Hailuo-02');
  assert.equal(mm.requests[0].body.model, 'MiniMax-Hailuo-02');
  assert.equal(mm.requests[2].url, 'https://api.minimax.chat/v1/query/video_generation?task_id=mm-job');
  assert.equal(mm.writes[0].url, 'https://images.test/mm.mp4');
});

test('video validation rejects retired Veo, wrong durations and unsupported reference video before any call', async () => {
  const io = host([], keys), tools = await toolRuntime(io);
  for (const input of [
    { provider: 'veo', prompt: 'garden', model: 'veo-3.1-generate-preview' },
    { provider: 'veo', prompt: 'garden', duration: 2 },
    { provider: 'wan', prompt: 'garden', duration: 16 },
    { provider: 'wan', prompt: 'garden', reference_video: 'https://images.test/in.mp4' },
    { provider: 'pixverse', prompt: 'garden', duration: 6 },
    { provider: 'minimax_video', prompt: 'garden', duration: 5 },
    { provider: 'minimax_video', prompt: 'garden', model: 'Video-01', duration: 10 },
    { provider: 'xai', prompt: 'garden', resolution: '1080p' },
  ]) await assert.rejects(tools.generate_video(input));
  assert.equal(io.requests.length, 0);
});

test('edit, outpaint, upscale, vectorize, remove-background and interrogate use their documented endpoints', async () => {
  const recraftEdit = host([{ data: [{ b64_json: 'aQ==' }] }], keys);
  const edited = await (await toolRuntime(recraftEdit)).edit_image({ provider: 'recraft', image: 'https://images.test/in.png', mask: 'https://images.test/mask.png', prompt: 'fill the masked area with grass' });
  assert.equal(recraftEdit.requests[0].url, 'https://external.api.recraft.ai/v1/images/inpaint');
  assert.equal(recraftEdit.requests[0].body.mask_url, 'https://images.test/mask.png');
  assert.equal(edited.data.assets.length, 1);
  const fluxEdit = host([{ id: 'k1', polling_url: 'https://api.bfl.ai/v1/get_result?id=k1' }, { status: 'Ready', result: { sample: 'https://images.test/edited.jpeg' } }], keys);
  await (await toolRuntime(fluxEdit)).edit_image({ provider: 'flux', image: '/selected/photo.png', prompt: 'change the jacket to dark green' });
  assert.equal(fluxEdit.requests[0].url, 'https://api.bfl.ai/v1/flux-kontext-pro');
  assert.match(fluxEdit.requests[0].body.input_image, /^data:image\/png;base64,/);
  const qwenEdit = host([{ output: { choices: [{ message: { content: [{ image: 'https://images.test/e.png' }] } }] } }], keys);
  await (await toolRuntime(qwenEdit)).edit_image({ provider: 'qwen_edit', image: 'https://images.test/in.png', prompt: 'make the dress red' });
  assert.equal(qwenEdit.requests[0].body.model, 'qwen-image-edit-plus');
  const outpaint = host([{ data: [{ b64_json: 'aQ==' }] }], keys);
  await (await toolRuntime(outpaint)).outpaint_image({ provider: 'recraft', image: 'https://images.test/in.png', prompt: 'continue the meadow', size: '1820x1024' });
  assert.equal(outpaint.requests[0].url, 'https://external.api.recraft.ai/v1/images/outpaint');
  assert.equal(outpaint.requests[0].body.size, '1820x1024');
  const upscale = host([{ image: { b64_json: 'aQ==' } }], keys);
  await (await toolRuntime(upscale)).upscale_image({ provider: 'recraft', image: 'https://images.test/in.png', mode: 'creative' });
  assert.equal(upscale.requests[0].url, 'https://external.api.recraft.ai/v1/images/creativeUpscale');
  const vectorize = host([{ image: { url: 'https://images.test/v.svg' } }], keys);
  const vector = await (await toolRuntime(vectorize)).vectorize_image({ provider: 'recraft', image: 'https://images.test/in.png', vectorizer: 'v1_pro' });
  assert.equal(vectorize.requests[0].url, 'https://external.api.recraft.ai/v1/images/vectorize');
  assert.equal(vectorize.requests[0].body.vectorizer, 'v1_pro');
  assert.match(vector.data.assets[0].uri, /\.svg$/);
  const removeBg = host([{ image: { b64_json: 'aQ==' } }], keys);
  await (await toolRuntime(removeBg)).remove_background_image({ provider: 'recraft', image: 'https://images.test/in.png' });
  assert.equal(removeBg.requests[0].url, 'https://external.api.recraft.ai/v1/images/removeBackground');
  const interrogate = host([{ choices: [{ message: { content: 'a red bicycle on a beach at sunset' } }] }], keys);
  const described = await (await toolRuntime(interrogate)).interrogate_image({ provider: 'openai', image: '/selected/photo.png', detail: 'short' });
  assert.equal(described.data.prompt, 'a red bicycle on a beach at sunset');
  assert.equal(described.data.model, 'gpt-4o-mini');
  assert.equal(interrogate.requests[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.match(interrogate.requests[0].body.messages[0].content[1].image_url.url, /^data:image\/png;base64,/);
  const guarded = host([], keys), tools = await toolRuntime(guarded);
  for (const call of [
    () => tools.edit_image({ provider: 'flux', image: 'https://images.test/in.png', mask: 'https://images.test/m.png', prompt: 'x' }),
    () => tools.upscale_image({ provider: 'flux', image: 'https://images.test/in.png' }),
    () => tools.vectorize_image({ provider: 'flux', image: 'https://images.test/in.png' }),
    () => tools.outpaint_image({ provider: 'recraft', image: 'https://images.test/in.png', expand_ratio: 4 }),
  ]) await assert.rejects(call());
  assert.equal(guarded.requests.length, 0);
});

test('test_key probes auth without a generation and rejects a 401 key', async () => {
  const io = host([{}], keys);
  const ok = await (await toolRuntime(io)).test_key({ provider: 'openai' });
  assert.equal(ok.data.authenticated, true);
  assert.equal(ok.data.probe_status, 200);
  assert.equal(ok.data.provider, 'openai');
  assert.ok(!JSON.stringify(ok).includes('-secret'));
  assert.equal(io.requests[0].url, 'https://api.openai.com/v1/models');
  const bad = host([{ httpStatus: 401, error: 'bad credential' }], keys);
  await assert.rejects((await toolRuntime(bad)).test_key({ provider: 'flux' }), /was rejected/);
  assert.equal(bad.requests[0].headers['x-key'], 'flux-secret');
  const missing = host([], {});
  await assert.rejects((await toolRuntime(missing)).test_key({ provider: 'recraft' }), /API key/);
});

test('Kling signs a verifiable HS256 JWT and polls text and image tasks', async () => {
  const io = host([{ code: 0, data: { task_id: 'k1' } }, { code: 0, data: { task_status: 'processing' } }, { code: 0, data: { task_status: 'succeed', task_result: { videos: [{ url: 'https://images.test/kling.mp4' }] } } }], keys);
  const out = await (await toolRuntime(io)).generate_video({ provider: 'kling', prompt: 'a cat', duration: 10, mode: 'pro', cfg_scale: 0.7, aspect_ratio: '9:16', negative_prompt: 'blur' });
  assert.equal(out.data.model, 'kling-v2-5-turbo');
  assert.equal(io.requests[0].url, 'https://api.klingai.com/v1/videos/text2video');
  assert.equal(io.requests[0].body.duration, '10');
  assert.equal(io.requests[0].body.mode, 'pro');
  assert.equal(io.requests[0].body.cfg_scale, 0.7);
  const token = io.requests[0].headers.Authorization.replace('Bearer ', '');
  const [header, payload, signature] = token.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url').toString()), { alg: 'HS256', typ: 'JWT' });
  assert.equal(JSON.parse(Buffer.from(payload, 'base64url').toString()).iss, 'kling-access');
  assert.equal(signature, createHmac('sha256', 'kling-secret').update(`${header}.${payload}`).digest('base64url'));
  assert.ok(!JSON.stringify(out).includes('kling-secret'));
  const img = host([{ code: 0, data: { task_id: 'k2' } }, { code: 0, data: { task_status: 'succeed', task_result: { videos: [{ url: 'https://images.test/k2.mp4' }] } } }], keys);
  await (await toolRuntime(img)).generate_video({ provider: 'kling', prompt: 'animate', reference_image: '/selected/ref.png' });
  assert.equal(img.requests[0].url, 'https://api.klingai.com/v1/videos/image2video');
  assert.equal(img.requests[0].body.image, Buffer.from('/selected/ref.png').toString('base64'));
  const noSecret = host([], { KLING_ACCESS_KEY: 'kling-access' });
  await assert.rejects((await toolRuntime(noSecret)).generate_video({ provider: 'kling', prompt: 'a cat' }), /KLING_SECRET_KEY/);
  assert.equal(noSecret.requests.length, 0);
});

test('Luma, Runway, fal and Seedance share assets through their documented transports', async () => {
  const luma = host([{ id: 'luma-1', state: 'dreaming' }, { id: 'luma-1', state: 'completed', assets: { video: 'https://images.test/luma.mp4' } }], keys);
  const lumaOut = await (await toolRuntime(luma)).generate_video({ provider: 'luma', prompt: 'a tiger', duration: 5, resolution: '720p', aspect_ratio: '16:9', loop: true });
  assert.equal(lumaOut.data.model, 'ray-2');
  assert.equal(luma.requests[0].url, 'https://api.lumalabs.ai/dream-machine/v1/generations');
  assert.equal(luma.requests[0].body.duration, '5s');
  assert.equal(luma.requests[0].body.loop, true);
  assert.equal(luma.requests[0].headers.Authorization, 'Bearer luma-secret');
  const lumaImg = host([{ id: 'luma-2' }, { id: 'luma-2', state: 'completed', assets: { video: 'https://images.test/luma2.mp4' } }], { ...keys, BEEIMG_API_KEY: 'bee-key' });
  await (await toolRuntime(lumaImg)).generate_video({ provider: 'luma', prompt: 'animate', reference_image: '/selected/ref.png' });
  assert.equal(lumaImg.requests[0].body.keyframes.frame0.url, 'https://images.test/uploaded.png');
  const runway = host([{ id: 'rw-1', status: 'PENDING' }, { id: 'rw-1', status: 'SUCCEEDED', output: ['https://images.test/runway.mp4'] }], keys);
  const runwayOut = await (await toolRuntime(runway)).generate_video({ provider: 'runway', prompt: 'mist over a valley', duration: 5, aspect_ratio: '9:16', seed: 42 });
  assert.equal(runwayOut.data.model, 'gen4.5');
  assert.equal(runway.requests[0].url, 'https://api.dev.runwayml.com/v1/text_to_video');
  assert.equal(runway.requests[0].body.ratio, '720:1280');
  assert.equal(runway.requests[0].headers['X-Runway-Version'], '2024-11-06');
  const runwayImg = host([{ id: 'rw-2' }, { id: 'rw-2', status: 'SUCCEEDED', output: ['https://images.test/rw2.mp4'] }], keys);
  await (await toolRuntime(runwayImg)).generate_video({ provider: 'runway', prompt: 'push in', reference_image: '/selected/ref.png', aspect_ratio: '1280:720' });
  assert.equal(runwayImg.requests[0].url, 'https://api.dev.runwayml.com/v1/image_to_video');
  assert.match(runwayImg.requests[0].body.promptImage, /^data:image\/png;base64,/);
  const fal = host([
    { request_id: 'fal-1', status_url: 'https://queue.fal.run/bytedance/seedance-2.5/requests/fal-1/status', response_url: 'https://queue.fal.run/bytedance/seedance-2.5/requests/fal-1' },
    { status: 'IN_PROGRESS' }, { status: 'COMPLETED' }, { video: { url: 'https://images.test/fal.mp4' } },
  ], keys);
  const falOut = await (await toolRuntime(fal)).generate_video({ provider: 'fal', prompt: 'a garden', duration: 5, resolution: '720p', aspect_ratio: '16:9', generate_audio: false, seed: 3 });
  assert.equal(falOut.data.model, 'bytedance/seedance-2.5/flash/text-to-video');
  assert.equal(fal.requests[0].url, 'https://queue.fal.run/bytedance/seedance-2.5/flash/text-to-video');
  assert.equal(fal.requests[0].headers.Authorization, 'Key fal-secret');
  assert.equal(fal.requests[0].body.generate_audio, false);
  assert.equal(fal.requests[3].url, 'https://queue.fal.run/bytedance/seedance-2.5/requests/fal-1');
  const falImg = host([
    { request_id: 'fal-2', status_url: 'https://queue.fal.run/bytedance/seedance-2.5/requests/fal-2/status', response_url: 'https://queue.fal.run/bytedance/seedance-2.5/requests/fal-2' },
    { status: 'COMPLETED' }, { video: { url: 'https://images.test/fal2.mp4' } },
  ], keys);
  const falImgOut = await (await toolRuntime(falImg)).generate_video({ provider: 'fal', prompt: 'animate', reference_image: 'https://images.test/ref.png' });
  assert.equal(falImg.requests[0].url, 'https://queue.fal.run/bytedance/seedance-2.5/flash/image-to-video');
  assert.equal(falImgOut.data.model, 'bytedance/seedance-2.5/flash/image-to-video');
  const seedance = host([{ id: 'sd-1', status: 'queued' }, { id: 'sd-1', status: 'succeeded', content: { video_url: 'https://images.test/seedance.mp4' } }], keys);
  const sdOut = await (await toolRuntime(seedance)).generate_video({ provider: 'seedance', prompt: 'a fox', duration: 5, resolution: '720p', aspect_ratio: '16:9', watermark: false, generate_audio: true, reference_image: 'https://images.test/ref.png' });
  assert.equal(sdOut.data.model, 'dreamina-seedance-2-5-260628');
  assert.equal(seedance.requests[0].url, 'https://ark.ap-southeast.bytepluses.com/api/v3/contents/generations/tasks');
  assert.deepEqual(seedance.requests[0].body.content[1], { type: 'image_url', image_url: { url: 'https://images.test/ref.png' }, role: 'first_frame' });
  assert.equal(seedance.requests[0].body.ratio, '16:9');
  assert.equal(seedance.requests[0].headers.Authorization, 'Bearer seedance-secret');
});

test('new video validation rejects bad options before any paid call', async () => {
  const io = host([], keys), tools = await toolRuntime(io);
  for (const input of [
    { provider: 'kling', prompt: 'garden', duration: 6 },
    { provider: 'kling', prompt: 'garden', mode: 'turbo' },
    { provider: 'kling', prompt: 'garden', cfg_scale: 2 },
    { provider: 'kling', prompt: 'garden', resolution: '720p' },
    { provider: 'luma', prompt: 'garden', duration: 6 },
    { provider: 'luma', prompt: 'garden', resolution: '360p' },
    { provider: 'runway', prompt: 'garden', duration: 11 },
    { provider: 'runway', prompt: 'x'.repeat(1001) },
    { provider: 'runway', prompt: 'garden', aspect_ratio: 'wide' },
    { provider: 'fal', prompt: 'garden', model: 'not-an-endpoint' },
    { provider: 'fal', prompt: 'garden', model: 'fal-ai/kling-video/v3/pro/text-to-video', loop: true },
    { provider: 'seedance', prompt: 'garden', duration: 31 },
    { provider: 'seedance', prompt: 'garden', aspect_ratio: '3:2' },
    { provider: 'seedance', prompt: 'garden', reference_video: '/selected/in.mp4' },
  ]) await assert.rejects(tools.generate_video(input));
  assert.equal(io.requests.length, 0);
  const falProbe = host([{ status: 'NOT_FOUND' }], keys);
  const probe = await (await toolRuntime(falProbe)).test_key({ provider: 'fal' });
  assert.equal(probe.data.authenticated, true);
  assert.equal(falProbe.requests[0].headers.Authorization, 'Key fal-secret');
});
