import assert from 'node:assert/strict';
import test from 'node:test';
import { host, plain, toolRuntime } from './runtime.mjs';

const keys = { OPENAI_API_KEY: 'openai-secret', DASHSCOPE_API_KEY: 'qwen-secret', ZHIPU_API_KEY: 'zhipu-secret', XAI_API_KEY: 'xai-secret', MINIMAX_API_KEY: 'minimax-secret', NANOBANANA_API_KEY: 'nano-secret', BFL_API_KEY: 'flux-secret', RECRAFT_API_KEY: 'recraft-secret', GEMINI_API_KEY: 'gemini-secret', PIXVERSE_API_KEY: 'pixverse-secret' };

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
    assert.equal(output.data.markdown, `![生成的图片](${io.writes[0].path})`);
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
  await assert.rejects((await toolRuntime(failed)).generate_image({ provider: 'qwen', prompt: 'garden' }), /失败/);
  assert.equal(failed.requests.length, 2);
  const disk = host([{ data: [{ b64_json: 'aQ==' }] }], keys);
  disk.tools.Files.writeBinary = async () => ({ successful: false, details: 'disk full' });
  await assert.rejects((await toolRuntime(disk)).generate_image({ provider: 'openai', prompt: 'garden' }), /disk full/);
});

test('only the selected credential is required and list_methods never returns credentials', async () => {
  const io = host([{ data: [{ b64_json: 'aQ==' }] }], { OPENAI_API_KEY: 'one-secret' });
  const tools = await toolRuntime(io), methods = plain(tools.list_methods());
  assert.equal(methods.data.length, 15);
  assert.deepEqual(methods.data.filter(item => item.configured).map(item => item.id), ['openai']);
  assert.deepEqual(methods.data.filter(item => item.kind === 'video').map(item => item.id), ['xai', 'veo', 'wan', 'pixverse', 'minimax_video']);
  assert.ok(!JSON.stringify(methods).includes('one-secret'));
  await tools.generate_image({ provider: 'openai', prompt: 'garden' });
  await assert.rejects(tools.generate_image({ provider: 'zhipu', prompt: 'garden' }), /API Key/);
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
    await assert.rejects((await toolRuntime(io)).generate_image({ provider: 'openai', prompt: 'garden' }), /b64_json 或 url/);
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
  await assert.rejects((await toolRuntime(bad)).test_key({ provider: 'flux' }), /被拒绝/);
  assert.equal(bad.requests[0].headers['x-key'], 'flux-secret');
  const missing = host([], {});
  await assert.rejects((await toolRuntime(missing)).test_key({ provider: 'recraft' }), /API Key/);
});
