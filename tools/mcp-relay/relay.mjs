// Operit 3 MCP relay: minimal self-hosted relay, no dependencies.
//
// The phone dials out over WebSocket (GET /device with
// Authorization: Bearer <device secret>), so it needs no inbound port
// and works behind CGNAT. External MCP clients POST JSON-RPC to
// /mcp/<deviceId> with Authorization: Bearer <client token>. The
// relay forwards the token and payload to the phone, which validates
// token scope itself. The relay cannot mint access, but it does see
// the client token and command plaintext in transit, so run it behind
// TLS (wss) and treat the host as trusted, like an SSH jump host.
//
// Registry file (JSON): { "devices": { "<deviceId>": "<sha256 hex of
// device secret>" } }. The hash comes from Operit 3 settings when the
// device secret is generated. Plaintext secrets never touch this file.
//
// Usage:
//   node relay.mjs --registry registry.json --port 8787 [--host 127.0.0.1]
// Put a TLS reverse proxy (Caddy, nginx) in front for wss/https.

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';

const MAX_BODY_BYTES = 262144;
const REQUEST_TIMEOUT_MS = 180000;
const RATE_LIMIT_PER_MINUTE = 120;

export function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function constantTimeEqual(a, b) {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function bearerToken(req) {
  const header = req.headers['authorization'] || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  if (header.startsWith('bearer ')) return header.slice(7).trim();
  return null;
}

// --- WebSocket framing (server side, RFC 6455 subset) ---

function acceptKey(key) {
  return crypto
    .createHash('sha1')
    .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    .digest('base64');
}

function encodeFrame(opcode, payload) {
  const length = payload.length;
  let header;
  if (length < 126) {
    header = Buffer.alloc(2);
    header[1] = length;
  } else if (length < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, payload]);
}

// Incremental frame parser. Calls onMessage(text) for complete text
// messages, onPing(payload), onClose(). Client frames must be masked.
export function createFrameParser(onMessage, onPing, onClose) {
  let buffer = Buffer.alloc(0);
  let fragments = [];
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 2) return;
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let length = buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (buffer.length < offset + 2) return;
        length = buffer.readUInt16BE(offset);
        offset += 2;
      } else if (length === 127) {
        if (buffer.length < offset + 8) return;
        length = Number(buffer.readBigUInt64BE(offset));
        offset += 8;
      }
      if (length > MAX_BODY_BYTES * 4) {
        onClose();
        return;
      }
      let mask = null;
      if (masked) {
        if (buffer.length < offset + 4) return;
        mask = buffer.subarray(offset, offset + 4);
        offset += 4;
      }
      if (buffer.length < offset + length) return;
      const payload = Buffer.from(buffer.subarray(offset, offset + length));
      buffer = buffer.subarray(offset + length);
      if (mask) {
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      }
      if (opcode === 0x8) {
        onClose();
        return;
      }
      if (opcode === 0x9) {
        onPing(payload);
        continue;
      }
      if (opcode === 0xa) continue;
      if (opcode === 0x1 || opcode === 0x0) {
        fragments.push(payload);
        if (fin) {
          const message = Buffer.concat(fragments).toString('utf8');
          fragments = [];
          onMessage(message);
        }
      }
    }
  };
}

export function createRelay({ registry, log = console.log }) {
  const devices = new Map(); // deviceId -> { socket, pending: Map }
  const rateWindows = new Map(); // key -> [timestamps]

  function rateLimited(key) {
    const now = Date.now();
    const window = (rateWindows.get(key) || []).filter((t) => now - t < 60000);
    window.push(now);
    rateWindows.set(key, window);
    return window.length > RATE_LIMIT_PER_MINUTE;
  }

  const server = http.createServer((req, res) => {
    const send = (status, value) => {
      const body = JSON.stringify(value);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(body);
    };
    const url = new URL(req.url, 'http://relay.local');
    const match = url.pathname.match(/^\/mcp\/([A-Za-z0-9_-]+)$/);
    if (req.method !== 'POST' || !match) {
      send(404, { error: 'Use POST /mcp/<deviceId>.' });
      return;
    }
    const deviceId = match[1];
    const peer = req.socket.remoteAddress || '';
    if (rateLimited(peer)) {
      send(429, { error: 'Rate limited.' });
      return;
    }
    const clientToken = bearerToken(req);
    if (!clientToken) {
      send(401, { error: 'Send Authorization: Bearer <client token>.' });
      return;
    }
    const device = devices.get(deviceId);
    if (!device) {
      send(503, { error: 'Device is not connected to the relay.' });
      return;
    }
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        send(413, { error: 'Request body too large.' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      let payload;
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        send(400, { error: 'Request body is not valid JSON.' });
        return;
      }
      const requestId = crypto.randomUUID();
      const started = Date.now();
      const timer = setTimeout(() => {
        device.pending.delete(requestId);
        log(`mcp device=${deviceId} status=504 ms=${Date.now() - started}`);
        send(504, { error: 'Device did not answer in time.' });
      }, REQUEST_TIMEOUT_MS);
      device.pending.set(requestId, (status, body) => {
        clearTimeout(timer);
        // Audit line only: device, status, timing. Never the token,
        // never the command.
        log(`mcp device=${deviceId} status=${status} ms=${Date.now() - started}`);
        send(status, body);
      });
      const envelope = JSON.stringify({
        type: 'mcp',
        requestId,
        clientToken,
        peer,
        payload,
      });
      device.socket.write(encodeFrame(0x1, Buffer.from(envelope, 'utf8')));
    });
  });

  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://relay.local');
    const deviceId = req.headers['x-operit-device-id'];
    const secret = bearerToken(req);
    const expectedHash = deviceId ? registry.devices[deviceId] : null;
    const authorized =
      url.pathname === '/device' &&
      expectedHash &&
      secret &&
      constantTimeEqual(sha256Hex(secret), expectedHash);
    if (!authorized) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      log(`device-connect rejected id=${deviceId || 'none'}`);
      return;
    }
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`,
    );
    const previous = devices.get(deviceId);
    if (previous) previous.socket.destroy();
    const device = { socket, pending: new Map() };
    devices.set(deviceId, device);
    log(`device-connected id=${deviceId}`);
    const cleanup = () => {
      if (devices.get(deviceId) === device) devices.delete(deviceId);
      for (const [requestId, respond] of device.pending) {
        device.pending.delete(requestId);
        respond(503, { error: 'Device disconnected.' });
      }
      socket.destroy();
    };
    const parse = createFrameParser(
      (text) => {
        let message;
        try {
          message = JSON.parse(text);
        } catch {
          return;
        }
        if (message.type !== 'mcp_result') return;
        const respond = device.pending.get(message.requestId);
        if (!respond) return;
        device.pending.delete(message.requestId);
        respond(message.status || 200, message.payload || {});
      },
      (payload) => socket.write(encodeFrame(0xa, payload)),
      cleanup,
    );
    socket.on('data', parse);
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  });

  return { server, devices };
}

function main() {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : fallback;
  };
  const registryPath = option('--registry', 'registry.json');
  const port = Number(option('--port', '8787'));
  const host = option('--host', '127.0.0.1');
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  if (!registry.devices || typeof registry.devices !== 'object') {
    console.error('Registry must be { "devices": { "<deviceId>": "<sha256 hex>" } }.');
    process.exit(1);
  }
  const { server } = createRelay({ registry });
  server.listen(port, host, () => {
    console.log(`Operit MCP relay listening on ${host}:${port}`);
    console.log('Put a TLS reverse proxy in front: wss for /device, https for /mcp/<deviceId>.');
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
