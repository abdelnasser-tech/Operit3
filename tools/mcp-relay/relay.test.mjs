import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRelay, sha256Hex } from './relay.mjs';

async function startRelay() {
  const logs = [];
  const registry = { devices: { 'device-1': sha256Hex('device-secret') } };
  const { server } = createRelay({ registry, log: (line) => logs.push(line) });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return { server, port, logs };
}

function connectDevice(port, secret = 'device-secret', deviceId = 'device-1') {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/device`, {
      headers: {
        authorization: `Bearer ${secret}`,
        'x-operit-device-id': deviceId,
      },
    });
    socket.addEventListener('open', () => resolve(socket));
    socket.addEventListener('error', reject);
  });
}

test('forwards MCP request to device and returns its result', async () => {
  const { server, port, logs } = await startRelay();
  try {
    const device = await connectDevice(port);
    device.addEventListener('message', (event) => {
      const envelope = JSON.parse(event.data);
      assert.equal(envelope.type, 'mcp');
      assert.equal(envelope.clientToken, 'client-token-abc');
      assert.equal(envelope.payload.method, 'tools/list');
      device.send(
        JSON.stringify({
          type: 'mcp_result',
          requestId: envelope.requestId,
          status: 200,
          payload: { jsonrpc: '2.0', id: 1, result: { tools: [] } },
        }),
      );
    });
    const response = await fetch(`http://127.0.0.1:${port}/mcp/device-1`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer client-token-abc',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.result, { tools: [] });
    device.close();
    // Audit log must not contain token material.
    assert.ok(logs.every((line) => !line.includes('client-token-abc')));
    assert.ok(logs.every((line) => !line.includes('device-secret')));
  } finally {
    server.close();
  }
});

test('rejects device with wrong secret', async () => {
  const { server, port } = await startRelay();
  try {
    await assert.rejects(connectDevice(port, 'wrong-secret'));
  } finally {
    server.close();
  }
});

test('offline device returns 503 and missing token returns 401', async () => {
  const { server, port } = await startRelay();
  try {
    const offline = await fetch(`http://127.0.0.1:${port}/mcp/device-1`, {
      method: 'POST',
      headers: { authorization: 'Bearer client-token-abc' },
      body: '{}',
    });
    assert.equal(offline.status, 503);
    const noToken = await fetch(`http://127.0.0.1:${port}/mcp/device-1`, {
      method: 'POST',
      body: '{}',
    });
    assert.equal(noToken.status, 401);
  } finally {
    server.close();
  }
});
