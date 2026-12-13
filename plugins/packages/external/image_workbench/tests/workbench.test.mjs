import assert from 'node:assert/strict';
import test from 'node:test';
import { host, plain, screen, toolRuntime } from './runtime.mjs';

/** Finds a native action by its direct text or composed label. */
function button(page, text) {
  return page.nodes().find(node => ['Button', 'OutlinedButton', 'TextButton'].includes(node.type) && (node.props.text === text || [...node.children, ...Object.values(node.slots).flat()].some(child => child.props.text === text)));
}

/** Finds the full-width start action; its label now matches the mode choice. */
function startButton(page, text) {
  return page.nodes().find(node => node.type === 'Button' && node.props.fillMaxWidth === true && node.props.text === text);
}

/** Sends a controlled text edit through the actual compiled input callback. */
async function edit(page, label, value) {
  const node = page.nodes().find(node => node.type === 'TextField' && node.props.label === label);
  assert.ok(node, `Missing field: ${label}`);
  await page.dispatch(node, 'onValueChange', value);
}

test('production Compose renders the six-provider page and keeps provider form state separate', async () => {
  const io = host([], { OPENAI_API_KEY: 'configured' }), page = await screen(io);
  assert.ok(page.nodes().some(node => node.props.text === 'Image Workbench'));
  for (const title of ['OpenAI', 'Qwen', 'Zhipu', 'xAI / Grok', 'MiniMax', 'Nano Banana', 'Flux', 'Qwen Image Edit', 'Z-Image', 'Recraft']) assert.ok(button(page, title), title);
  await edit(page, 'Model', 'custom-openai-model');
  await page.dispatch(button(page, 'MiniMax'));
  assert.ok(page.nodes().some(node => node.type === 'TextField' && node.props.value === 'image-01'));
  assert.ok(page.nodes().some(node => node.props.text?.includes('Local reference images upload to Beeimg')));
  await page.dispatch(button(page, 'OpenAI'));
  assert.ok(page.nodes().some(node => node.type === 'TextField' && node.props.value === 'custom-openai-model'));
  assert.equal(page.fixture.errors.length, 0);
});

test('workbench uses the real unified tool service and renders its saved VFS image', async () => {
  const io = host([{ data: [{ b64_json: 'aQ==' }] }], { OPENAI_API_KEY: 'configured' });
  const tools = await toolRuntime(io), calls = [];
  const page = await screen(io, {}, async (name, input) => {
    calls.push({ name, input: plain(input) });
    assert.equal(name, 'image_workbench:generate_image');
    return tools.generate_image(input);
  });
  await edit(page, 'Prompt', 'a garden');
  await page.dispatch(startButton(page, 'Generate image'));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].input, { provider: 'openai', prompt: 'a garden', model: 'gpt-image-1' });
  assert.ok(page.nodes().some(node => node.type === 'Image' && node.props.uri === io.writes[0].path));
  await page.dispatch(button(page, 'Copy result reference'));
  assert.equal(io.clipboard[0], `![Generated image](${io.writes[0].path})`);
  assert.equal(page.fixture.errors.length, 0);
});

test('settings write the unified namespace and generation failures remain visible without an image', async () => {
  const io = host([]), page = await screen(io, {}, async () => { throw new Error('service rejected this request'); });
  await page.dispatch(button(page, 'Configure API Key and endpoint'));
  const secret = page.nodes().find(node => node.type === 'TextField' && node.props.label === 'OpenAI API Key');
  assert.equal(secret.props.isPassword, true);
  await edit(page, 'OpenAI API Key', 'saved-key');
  await page.dispatch(button(page, 'Save configuration'));
  assert.equal(io.environment.OPENAI_API_KEY, 'saved-key');
  await edit(page, 'Prompt', 'a garden');
  await page.dispatch(startButton(page, 'Generate image'));
  assert.ok(page.nodes().some(node => node.props.text?.endsWith('service rejected this request')));
  assert.equal(page.nodes().some(node => node.type === 'Image'), false);
});

test('video mode lists all ten video providers and keeps their form state separate', async () => {
  const io = host([], { XAI_API_KEY: 'configured', GEMINI_API_KEY: 'configured' });
  const page = await screen(io, {}, async () => { throw new Error('Unexpected tool call'); });
  await page.dispatch(button(page, 'Generate video'));
  for (const title of ['xAI / Grok', 'Google Veo / Omni', 'Wan', 'PixVerse', 'MiniMax Video', 'Kling', 'Luma Dream Machine', 'Runway', 'fal', 'Seedance (BytePlus)']) assert.ok(button(page, title), title);
  await page.dispatch(button(page, 'Wan'));
  assert.ok(page.nodes().some(node => node.type === 'TextField' && node.props.value === 'wan2.7-t2v'));
  await page.dispatch(button(page, 'PixVerse'));
  assert.ok(page.nodes().some(node => node.type === 'TextField' && node.props.value === 'v6'));
  await page.dispatch(button(page, 'Generate image'));
  assert.ok(startButton(page, 'Generate image'));
  assert.equal(page.fixture.errors.length, 0);
});

test('xAI video controls invoke the video tool and switching providers restores image mode', async () => {
  const io = host([], { XAI_API_KEY: 'configured' }), calls = [];
  const page = await screen(io, {}, async (name, input) => { calls.push({ name, input: plain(input) }); throw new Error('video fixture'); });
  await page.dispatch(button(page, 'xAI / Grok'));
  await page.dispatch(button(page, 'Generate video'));
  await edit(page, 'Prompt', 'a garden');
  await edit(page, 'Video duration (seconds)', '6');
  await page.dispatch(startButton(page, 'Generate video'));
  assert.equal(calls[0].name, 'image_workbench:generate_video');
  assert.equal(calls[0].input.duration, 6);
  await page.dispatch(button(page, 'Generate image'));
  assert.ok(startButton(page, 'Generate image'));
  assert.equal(page.nodes().some(node => node.type === 'TextField' && node.props.label === 'Video duration (seconds)'), false);
});

test('workbench renders English labels when the host language is not Chinese', async () => {
  const io = host([], { OPENAI_API_KEY: 'configured' }), page = await screen(io, {}, undefined, 'en');
  assert.ok(page.nodes().some(node => node.props.text === 'Image Workbench'));
  for (const title of ['OpenAI', 'Qwen', 'Zhipu', 'xAI / Grok', 'MiniMax', 'Nano Banana']) assert.ok(button(page, title), title);
  await page.dispatch(button(page, 'MiniMax'));
  assert.ok(page.nodes().some(node => node.props.text?.includes('Local reference images upload to Beeimg')));
  await page.dispatch(button(page, 'OpenAI'));
  await edit(page, 'Prompt', 'a garden');
  assert.equal(page.nodes().some(node => node.type === 'TextField' && node.props.label === 'Model'), true);
  assert.ok(startButton(page, 'Generate image'));
  assert.equal(page.fixture.errors.length, 0);
});
