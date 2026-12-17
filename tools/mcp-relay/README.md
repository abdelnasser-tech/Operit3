# Operit 3 MCP relay

Minimal self-hosted relay for the External MCP relay in Operit 3
settings (Access links). No dependencies, Node 18 or newer.

The phone dials out over WebSocket, so it needs no inbound port, no
VPN, and works behind CGNAT. External MCP clients get scoped
`list_devices` and `run_shell` tools. The phone validates every
client token and scope itself; the relay only routes.

## Security, read first

- A client token with the `run_shell` scope effectively grants remote
  shell on the phone. Treat it like an SSH private key.
- The relay sees the client token and command plaintext in transit.
  It cannot mint access, but a compromised relay can replay a captured
  client token while it stays valid. Run the relay on a host you
  trust, behind TLS, and rotate or revoke tokens in Operit 3 settings
  if the relay host is ever in doubt.
- The device secret authenticates the phone to the relay. Only its
  SHA-256 hash goes in the registry file. Never put the plaintext in
  the registry.
- Relay logs contain device id, status, and timing only. Tokens and
  commands are never logged.

## Setup

1. In Operit 3, open Settings, Access links, External MCP relay.
2. Create a client token with the scopes you want. Copy it once; it
   is shown only at creation or rotation.
3. Tap Generate device secret. Copy the device id and the secret hash
   it shows. The plaintext secret stays on the phone.
4. Create `registry.json` next to `relay.mjs`:

   ```json
   { "devices": { "<deviceId>": "<sha256 hex from settings>" } }
   ```

5. Run the relay:

   ```sh
   node relay.mjs --registry registry.json --port 8787 --host 127.0.0.1
   ```

6. Put a TLS reverse proxy in front (Caddy example):

   ```
   relay.example.com {
       reverse_proxy 127.0.0.1:8787
   }
   ```

7. In Operit 3 settings, set Tunnel mode to Relay outbound and Relay
   URL to `wss://relay.example.com/device`, then Save. Status should
   show Relay connected.

## Client configuration

Point any MCP client that supports streamable HTTP at
`https://relay.example.com/mcp/<deviceId>` with header
`Authorization: Bearer <client token>`.

## Other tunnel modes

Loopback, LAN, and Tailscale modes in Operit 3 settings need no
relay: the phone listens on `POST /mcp` and filters peers by address
(loopback only; private LAN only; tailnet ranges plus loopback).
Relay mode is the one that works from anywhere with no inbound port.

## Tests

```sh
node --test tools/mcp-relay/relay.test.mjs
```
