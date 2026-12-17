//! External MCP relay and tunnel modes.
//!
//! One scoped MCP surface, two tools (`list_devices`, `run_shell`),
//! reachable four ways, every one explicit opt-in, default off:
//!
//! - Loopback, LAN, and Tailscale modes serve MCP JSON-RPC over HTTP
//!   `POST /mcp` on an inbound listener, filtered by peer address.
//! - Relay mode opens no inbound port. The phone dials out over
//!   WebSocket to a self-hosted relay (see `tools/mcp-relay`), which
//!   forwards client requests. This works behind CGNAT with no VPN.
//!   The relay forwards the client token and this device validates
//!   scope itself, so a compromised relay cannot mint access.
//!
//! A token with the `run_shell` scope effectively grants remote shell.
//! Tokens are hashed at rest, shown once, never logged, and every call
//! and denied attempt lands in the audit log with timing and exit code.

#![allow(non_snake_case)]

use std::sync::{Arc, Mutex};

use bytes::Bytes;
use futures_util::future::BoxFuture;
use http_body_util::{BodyExt, Full, Limited};
use operit_host_api::HostManager::HostManager;
use operit_host_api::HttpServer::{HttpServerHandler, RemoteAddress, ServerRequest, ServerResponse};
use serde_json::{json, Value};

use crate::data::preferences::McpRelayPreferences::{
    peer_allowed, McpRelayAuditEntry, McpRelayConfig, McpRelayMode, McpRelayPreferences,
    McpRelayToken, SCOPE_LIST_DEVICES, SCOPE_RUN_SHELL, SCOPE_RUN_SHELL_ROOT,
};

/// MCP protocol version this surface speaks.
pub const MCP_PROTOCOL_VERSION: &str = "2025-03-26";
/// Largest accepted MCP request body.
const MAX_REQUEST_BYTES: usize = 262_144;
/// Command characters kept in an audit entry.
const AUDIT_COMMAND_PREVIEW_CHARS: usize = 512;

/// Result of one shell command.
#[derive(Clone, Debug, PartialEq)]
pub struct ShellOutcome {
    pub exitCode: i32,
    pub output: String,
    pub timedOut: bool,
    pub truncated: bool,
}

/// Runs one shell command. Production uses the host terminal hidden
/// command route, so Android host routing (root, Shizuku shell, or app
/// identity) matches the in-app terminal. Tests use fakes.
pub trait ShellBackend: Send + Sync {
    fn run<'a>(
        &'a self,
        command: String,
        root: bool,
        timeoutSeconds: u64,
        maxOutputBytes: usize,
    ) -> BoxFuture<'a, Result<ShellOutcome, String>>;
}

/// Production shell backend over `TerminalHost::executeHiddenCommand`.
/// The call blocks, so it runs on the host runtime executor and the
/// result crosses back through a oneshot channel.
pub struct HostShellBackend {
    hostManager: HostManager,
    scheduler: Arc<dyn operit_host_api::HostRuntimeTaskSchedulerHost>,
}

impl ShellBackend for HostShellBackend {
    fn run<'a>(
        &'a self,
        command: String,
        root: bool,
        timeoutSeconds: u64,
        maxOutputBytes: usize,
    ) -> BoxFuture<'a, Result<ShellOutcome, String>> {
        let hostManager = self.hostManager.clone();
        let scheduler = self.scheduler.clone();
        Box::pin(async move {
            let (sender, receiver) = tokio::sync::oneshot::channel();
            scheduler
                .scheduleHostRuntimeBlockingAsyncTask(
                    "mcp-relay-shell",
                    Box::new(move || {
                        Box::pin(async move {
                            let result = (|| {
                                let terminal = hostManager.terminalHost.clone().ok_or(
                                    "This platform has no terminal host, so run_shell cannot run."
                                        .to_string(),
                                )?;
                                let effective = if root {
                                    // Single-quote escape for su -c.
                                    format!("su -c '{}'", command.replace('\'', "'\\''"))
                                } else {
                                    command.clone()
                                };
                                let output = terminal
                                    .executeHiddenCommand(
                                        &effective,
                                        "mcp-relay",
                                        timeoutSeconds.saturating_mul(1000),
                                    )
                                    .map_err(|e| e.to_string())?;
                                let (text, truncated) =
                                    truncate_output(&output.output, maxOutputBytes);
                                Ok(ShellOutcome {
                                    exitCode: output.exitCode,
                                    output: text,
                                    timedOut: output.timedOut,
                                    truncated,
                                })
                            })();
                            let _ = sender.send(result);
                        })
                    }),
                )
                .map_err(|e| e.to_string())?;
            receiver
                .await
                .map_err(|_| "Shell command was dropped before it finished.".to_string())?
        })
    }
}

/// Cuts output to a byte budget on a char boundary.
pub fn truncate_output(output: &str, maxBytes: usize) -> (String, bool) {
    if output.len() <= maxBytes {
        return (output.to_string(), false);
    }
    let mut end = maxBytes;
    while end > 0 && !output.is_char_boundary(end) {
        end -= 1;
    }
    (output[..end].to_string(), true)
}

/// Shared state for one applied config.
struct Shared {
    config: McpRelayConfig,
    backend: Arc<dyn ShellBackend>,
    preferences: Arc<McpRelayPreferences>,
    requestCount: Mutex<u64>,
    relayConnected: Mutex<bool>,
}

struct Running {
    config: McpRelayConfig,
    boundAddress: String,
    startedAtMs: i64,
    stop: tokio::sync::watch::Sender<bool>,
}

/// Owns the listener or outbound relay connection lifecycle.
pub struct McpRelayService {
    running: tokio::sync::Mutex<Option<Running>>,
    lastError: Mutex<Option<String>>,
    shared: Mutex<Option<Arc<Shared>>>,
}

impl Default for McpRelayService {
    fn default() -> Self {
        Self::new()
    }
}

impl McpRelayService {
    pub fn new() -> Self {
        Self {
            running: tokio::sync::Mutex::new(None),
            lastError: Mutex::new(None),
            shared: Mutex::new(None),
        }
    }

    /// Applies a saved config: stops the old surface, then starts the
    /// selected mode. Off stops everything and opens nothing.
    pub async fn apply(
        &self,
        config: McpRelayConfig,
        hostManager: &HostManager,
        preferences: Arc<McpRelayPreferences>,
    ) -> Result<Value, String> {
        self.stop(hostManager).await;
        if config.mode == McpRelayMode::Off {
            *self.lastError.lock().map_err(|e| e.to_string())? = None;
            *self.shared.lock().map_err(|e| e.to_string())? = None;
            return Ok(self.status_json(&config));
        }
        match self.start(config.clone(), hostManager, preferences).await {
            Ok(()) => Ok(self.status_json(&config)),
            Err(error) => {
                *self.lastError.lock().map_err(|e| e.to_string())? = Some(error.clone());
                Err(error)
            }
        }
    }

    async fn start(
        &self,
        config: McpRelayConfig,
        hostManager: &HostManager,
        preferences: Arc<McpRelayPreferences>,
    ) -> Result<(), String> {
        let scheduler = hostManager
            .hostRuntimeTaskSchedulerHost
            .clone()
            .ok_or("Host task scheduler is not installed, so the MCP relay cannot run.")?;
        let shared = Arc::new(Shared {
            config: config.clone(),
            backend: Arc::new(HostShellBackend {
                hostManager: hostManager.clone(),
                scheduler: scheduler.clone(),
            }),
            preferences,
            requestCount: Mutex::new(0),
            relayConnected: Mutex::new(false),
        });
        let (stop, stopped) = tokio::sync::watch::channel(false);
        let boundAddress = if config.mode.is_inbound() {
            let provider = hostManager
                .httpServerHost
                .clone()
                .ok_or("This platform has no HTTP server host, so inbound MCP modes cannot listen.")?;
            let listener = provider.bind(&config.socket_address()).await.map_err(|e| {
                format!(
                    "Could not listen on {}: {e}. The port may already be in use.",
                    config.socket_address()
                )
            })?;
            let bound = listener.localAddress().map_err(|e| e.to_string())?.to_string();
            let handler = handler_for(shared.clone());
            let mut stopped = stopped.clone();
            scheduler
                .scheduleHostRuntimeAsyncTask(
                    "mcp-relay-server",
                    Box::new(move || {
                        Box::pin(async move {
                            let _ = listener
                                .serve(
                                    handler,
                                    Box::pin(async move {
                                        let _ =
                                            stopped.wait_for(|stopped| *stopped).await;
                                    }),
                                )
                                .await;
                        })
                    }),
                )
                .map_err(|e| e.to_string())?;
            bound
        } else {
            // Relay mode: dial out, no inbound port.
            let webSocketHost = hostManager
                .webSocketHost
                .clone()
                .ok_or("This platform has no WebSocket host, so relay mode cannot dial out.")?;
            spawn_relay_loop(
                shared.clone(),
                webSocketHost,
                scheduler.clone(),
                stopped.clone(),
            );
            config.relayUrl.clone()
        };
        *self.shared.lock().map_err(|e| e.to_string())? = Some(shared);
        *self.lastError.lock().map_err(|e| e.to_string())? = None;
        *self.running.lock().await = Some(Running {
            config,
            boundAddress,
            startedAtMs: operit_host_api::TimeUtils::currentTimeMillis(),
            stop,
        });
        Ok(())
    }

    /// Stops the listener or relay loop and closes the relay socket.
    pub async fn stop(&self, hostManager: &HostManager) {
        let running = self.running.lock().await.take();
        if let Some(running) = running {
            let _ = running.stop.send(true);
            if running.config.mode == McpRelayMode::Relay {
                if let Some(host) = hostManager.webSocketHost.clone() {
                    let _ = host.closeWebSocket(&relay_stream_id(&running.config));
                }
            }
        }
    }

    /// Status for the settings screen. Never includes token material.
    pub fn status_json(&self, savedConfig: &McpRelayConfig) -> Value {
        let running = self.running.try_lock().ok().and_then(|guard| {
            guard.as_ref().map(|running| {
                json!({
                    "running": true,
                    "mode": running.config.mode.as_str(),
                    "boundAddress": running.boundAddress,
                    "startedAtMs": running.startedAtMs,
                    "port": running.config.port,
                })
            })
        });
        let shared = self.shared.lock().ok().and_then(|guard| guard.clone());
        let (requestCount, relayConnected) = match &shared {
            Some(shared) => (
                shared.requestCount.lock().map(|c| *c).unwrap_or(0),
                shared.relayConnected.lock().map(|c| *c).unwrap_or(false),
            ),
            None => (0, false),
        };
        let lastError = self.lastError.lock().ok().and_then(|guard| guard.clone());
        let mut status = running.unwrap_or_else(|| {
            json!({
                "running": false,
                "mode": savedConfig.mode.as_str(),
                "boundAddress": Value::Null,
                "startedAtMs": Value::Null,
                "port": savedConfig.port,
            })
        });
        status["enabled"] = json!(savedConfig.mode != McpRelayMode::Off);
        status["relayConnected"] = json!(relayConnected);
        status["requestCount"] = json!(requestCount);
        status["lastError"] = json!(lastError);
        status["mcpUrl"] = json!(mcp_url(savedConfig));
        status
    }
}

/// URL external clients use in inbound modes. Wildcard binds show a
/// placeholder the user replaces with the device address.
pub fn mcp_url(config: &McpRelayConfig) -> String {
    match config.mode {
        McpRelayMode::Off => String::new(),
        McpRelayMode::Loopback => format!("http://127.0.0.1:{}/mcp", config.port),
        McpRelayMode::Lan | McpRelayMode::Tailscale => {
            format!("http://<device-ip>:{}/mcp", config.port)
        }
        McpRelayMode::Relay => {
            // Clients talk to the relay, which routes by device id.
            let base = config
                .relayUrl
                .trim_end_matches("/device")
                .replacen("wss://", "https://", 1)
                .replacen("ws://", "http://", 1);
            format!("{base}/mcp/{}", config.deviceId)
        }
    }
}

fn relay_stream_id(config: &McpRelayConfig) -> String {
    format!("mcp-relay-{}", config.deviceId)
}

fn handler_for(shared: Arc<Shared>) -> HttpServerHandler {
    Arc::new(move |request| {
        let shared = shared.clone();
        Box::pin(async move { handle_http(shared, request).await })
    })
}

async fn handle_http(shared: Arc<Shared>, request: ServerRequest) -> ServerResponse {
    if let Ok(mut count) = shared.requestCount.lock() {
        *count += 1;
    }
    let config = &shared.config;
    let method = request.method().as_str().to_ascii_uppercase();
    let path = request.uri().path().to_string();
    let peer = request
        .extensions()
        .get::<RemoteAddress>()
        .map(|address| address.0);
    // Peer filtering first, before auth or body reads. A missing peer
    // address fails closed in every inbound mode.
    let peer_ip = peer.map(|address| address.ip());
    if !peer_ip.map(|ip| peer_allowed(config.mode, ip)).unwrap_or(false) {
        record_audit(
            &shared,
            audit_entry(
                config,
                None,
                config.mode.as_str(),
                &peer.map(|a| a.to_string()).unwrap_or_default(),
                "",
                "",
                0,
                None,
                "denied_peer",
                "Peer address is not allowed in this tunnel mode.",
            ),
        );
        return json_response(403, json!({"error": "Peer address is not allowed in this tunnel mode."}));
    }
    if path != "/mcp" {
        return json_response(404, json!({"error": "Unknown endpoint. Use POST /mcp."}));
    }
    if method != "POST" {
        return json_response(405, json!({"error": "Use POST for MCP JSON-RPC."}));
    }
    let token = bearer_token(&request);
    let body = match read_body(request, MAX_REQUEST_BYTES).await {
        Ok(body) => body,
        Err((status, message)) => {
            return json_response(status, json!({"error": message}));
        }
    };
    let payload: Value = match serde_json::from_slice(&body) {
        Ok(payload) => payload,
        Err(error) => {
            return json_response(
                400,
                json!({"error": format!("Request body is not valid JSON: {error}")}),
            );
        }
    };
    let peer_text = peer.map(|a| a.to_string()).unwrap_or_default();
    match handle_mcp(&shared, token.as_deref(), config.mode.as_str(), &peer_text, &payload).await {
        McpReply::Json(value) => json_response(200, value),
        McpReply::Notification => json_response(202, json!({})),
        McpReply::Unauthorized => {
            let mut response = json_response(
                401,
                json!({"error": "Unauthorized. Send Authorization: Bearer <token> with an MCP relay token from settings."}),
            );
            if let Ok(value) = http::HeaderValue::from_str("Bearer") {
                response.headers_mut().insert(http::header::WWW_AUTHENTICATE, value);
            }
            response
        }
    }
}

fn bearer_token(request: &ServerRequest) -> Option<String> {
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(|v| v.trim().to_string())
    };
    if let Some(auth) = header("authorization") {
        if let Some(token) = auth
            .strip_prefix("Bearer ")
            .or_else(|| auth.strip_prefix("bearer "))
        {
            return Some(token.trim().to_string());
        }
    }
    header("x-api-key")
}

async fn read_body(request: ServerRequest, maxBytes: usize) -> Result<Vec<u8>, (u16, String)> {
    let limited = Limited::new(request.into_body(), maxBytes);
    match limited.collect().await {
        Ok(collected) => Ok(collected.to_bytes().to_vec()),
        Err(error) => Err((
            413,
            format!("Request body is too large or unreadable (limit {maxBytes} bytes): {error}"),
        )),
    }
}

fn json_response(status: u16, value: Value) -> ServerResponse {
    let body = serde_json::to_vec(&value).unwrap_or_else(|_| b"{}".to_vec());
    http::Response::builder()
        .status(status)
        .header(http::header::CONTENT_TYPE, "application/json")
        .body(
            http_body_util::combinators::UnsyncBoxBody::new(
                Full::new(Bytes::from(body))
                    .map_err(|never| match never {}),
            ),
        )
        .unwrap_or_else(|_| {
            http::Response::new(http_body_util::combinators::UnsyncBoxBody::new(
                Full::new(Bytes::new()).map_err(|never| match never {}),
            ))
        })
}

/// Outcome of one MCP message.
enum McpReply {
    Json(Value),
    Notification,
    Unauthorized,
}

/// Handles one MCP JSON-RPC message after transport checks. Auth and
/// scope are validated here for every transport, including relay, so
/// the relay is never trusted to mint access.
async fn handle_mcp(
    shared: &Arc<Shared>,
    tokenPlaintext: Option<&str>,
    transport: &str,
    peer: &str,
    payload: &Value,
) -> McpReply {
    let config = &shared.config;
    let id = payload.get("id").cloned().unwrap_or(Value::Null);
    let method = payload.get("method").and_then(|m| m.as_str()).unwrap_or("");
    let token_index = tokenPlaintext.and_then(|plaintext| config.find_token(plaintext));
    let Some(token_index) = token_index else {
        record_audit(
            shared,
            audit_entry(
                config,
                None,
                transport,
                peer,
                method,
                "",
                0,
                None,
                "auth_failed",
                "Missing, unknown, or revoked token.",
            ),
        );
        return McpReply::Unauthorized;
    };
    let token = &config.tokens[token_index];
    touch_token(shared, token_index);
    if method.starts_with("notifications/") {
        return McpReply::Notification;
    }
    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": MCP_PROTOCOL_VERSION,
            "capabilities": { "tools": { "listChanged": false } },
            "serverInfo": { "name": "operit-mcp-relay", "version": "1.0.0" },
            "instructions": "Scoped device access. list_devices names this device; run_shell runs one shell command when the token scope allows it.",
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": tool_definitions(config, token) })),
        "tools/call" => {
            return McpReply::Json(
                call_tool(shared, token, transport, peer, &id, payload).await,
            );
        }
        _ => Err((-32601, format!("Unknown MCP method: {method}"))),
    };
    match result {
        Ok(value) => McpReply::Json(json!({ "jsonrpc": "2.0", "id": id, "result": value })),
        Err((code, message)) => McpReply::Json(json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": code, "message": message },
        })),
    }
}

/// Tool definitions visible to this token. Tools outside the token
/// scope are not listed and cannot be called.
fn tool_definitions(config: &McpRelayConfig, token: &McpRelayToken) -> Vec<Value> {
    let mut tools = Vec::new();
    if token.allows(SCOPE_LIST_DEVICES) {
        tools.push(json!({
            "name": "list_devices",
            "description": "List devices reachable through this MCP relay. Returns this device only.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false },
        }));
    }
    if token.allows(SCOPE_RUN_SHELL) {
        let root_note = if config.allowRootShell && token.allows(SCOPE_RUN_SHELL_ROOT) {
            " Set root to true for a root shell."
        } else {
            ""
        };
        tools.push(json!({
            "name": "run_shell",
            "description": format!(
                "Run one shell command on this device and return exit code and output. \
                 Commands time out after {} seconds and output is capped at {} bytes.{root_note}",
                config.commandTimeoutSeconds, config.maxOutputBytes
            ),
            "inputSchema": {
                "type": "object",
                "properties": {
                    "command": { "type": "string", "description": "Shell command to run." },
                    "root": { "type": "boolean", "description": "Request a root shell. Needs the root scope and the root setting.", "default": false },
                    "timeoutSeconds": { "type": "integer", "description": "Per-command timeout, capped by settings." }
                },
                "required": ["command"],
                "additionalProperties": false
            },
        }));
    }
    tools
}

async fn call_tool(
    shared: &Arc<Shared>,
    token: &McpRelayToken,
    transport: &str,
    peer: &str,
    id: &Value,
    payload: &Value,
) -> Value {
    let config = &shared.config;
    let params = payload.get("params").cloned().unwrap_or_else(|| json!({}));
    let name = params.get("name").and_then(|n| n.as_str()).unwrap_or("");
    let arguments = params
        .get("arguments")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let started = operit_host_api::TimeUtils::currentTimeMillis();
    let finish = |shared: &Arc<Shared>,
                  command: &str,
                  exitCode: Option<i32>,
                  outcome: &str,
                  detail: &str,
                  value: Value|
     -> Value {
        record_audit(
            shared,
            audit_entry(
                config,
                Some(token),
                transport,
                peer,
                name,
                command,
                operit_host_api::TimeUtils::currentTimeMillis() - started,
                exitCode,
                outcome,
                detail,
            ),
        );
        value
    };
    let tool_error = |message: String| {
        json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "content": [{ "type": "text", "text": message }],
                "isError": true,
            },
        })
    };
    match name {
        "list_devices" => {
            if !token.allows(SCOPE_LIST_DEVICES) {
                return finish(
                    shared,
                    "",
                    None,
                    "denied_scope",
                    "Token lacks the list_devices scope.",
                    tool_error("This token does not have the list_devices scope.".to_string()),
                );
            }
            let devices = json!([{
                "id": config.deviceId,
                "name": config.deviceName,
                "transport": transport,
                "tools": tool_definitions(config, token)
                    .iter()
                    .filter_map(|tool| tool.get("name").and_then(|n| n.as_str()))
                    .collect::<Vec<_>>(),
            }]);
            finish(
                shared,
                "",
                Some(0),
                "ok",
                "",
                json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "content": [{ "type": "text", "text": devices.to_string() }],
                        "structuredContent": { "devices": devices },
                        "isError": false,
                    },
                }),
            )
        }
        "run_shell" => {
            let command = arguments
                .get("command")
                .and_then(|c| c.as_str())
                .unwrap_or("")
                .to_string();
            if !token.allows(SCOPE_RUN_SHELL) {
                return finish(
                    shared,
                    &command,
                    None,
                    "denied_scope",
                    "Token lacks the run_shell scope.",
                    tool_error("This token does not have the run_shell scope.".to_string()),
                );
            }
            if command.trim().is_empty() {
                return finish(
                    shared,
                    &command,
                    None,
                    "invalid",
                    "Empty command.",
                    tool_error("command must not be empty.".to_string()),
                );
            }
            if command.chars().count() > config.maxCommandChars as usize {
                return finish(
                    shared,
                    &command,
                    None,
                    "invalid",
                    "Command exceeds the size limit.",
                    tool_error(format!(
                        "command is longer than the {} character limit in MCP relay settings.",
                        config.maxCommandChars
                    )),
                );
            }
            let root = arguments
                .get("root")
                .and_then(|r| r.as_bool())
                .unwrap_or(false);
            if root && !(config.allowRootShell && token.allows(SCOPE_RUN_SHELL_ROOT)) {
                return finish(
                    shared,
                    &command,
                    None,
                    "denied_scope",
                    "Root shell needs the root scope and the root setting.",
                    tool_error(
                        "Root shell is not allowed for this token. It needs the \
                         run_shell_root scope and Allow root shell in MCP relay settings."
                            .to_string(),
                    ),
                );
            }
            let timeout = arguments
                .get("timeoutSeconds")
                .and_then(|t| t.as_u64())
                .map(|t| t.min(config.commandTimeoutSeconds as u64).max(1))
                .unwrap_or(config.commandTimeoutSeconds as u64);
            match shared
                .backend
                .run(
                    command.clone(),
                    root,
                    timeout,
                    config.maxOutputBytes as usize,
                )
                .await
            {
                Ok(outcome) => {
                    let outcome_name = if outcome.timedOut { "timeout" } else { "ok" };
                    let text = format!(
                        "exitCode: {}\ntimedOut: {}\ntruncated: {}\n{}",
                        outcome.exitCode, outcome.timedOut, outcome.truncated, outcome.output
                    );
                    finish(
                        shared,
                        &command,
                        Some(outcome.exitCode),
                        outcome_name,
                        "",
                        json!({
                            "jsonrpc": "2.0",
                            "id": id,
                            "result": {
                                "content": [{ "type": "text", "text": text }],
                                "structuredContent": {
                                    "exitCode": outcome.exitCode,
                                    "output": outcome.output,
                                    "timedOut": outcome.timedOut,
                                    "truncated": outcome.truncated,
                                },
                                "isError": outcome.exitCode != 0 || outcome.timedOut,
                            },
                        }),
                    )
                }
                Err(error) => finish(
                    shared,
                    &command,
                    None,
                    "error",
                    &error,
                    tool_error(format!("Shell command failed to run: {error}")),
                ),
            }
        }
        _ => finish(
            shared,
            "",
            None,
            "invalid",
            "Unknown tool.",
            json!({
                "jsonrpc": "2.0",
                "id": id,
                "error": { "code": -32602, "message": format!("Unknown tool: {name}") },
            }),
        ),
    }
}

#[allow(clippy::too_many_arguments)]
fn audit_entry(
    _config: &McpRelayConfig,
    token: Option<&McpRelayToken>,
    transport: &str,
    peer: &str,
    tool: &str,
    command: &str,
    durationMs: i64,
    exitCode: Option<i32>,
    outcome: &str,
    detail: &str,
) -> McpRelayAuditEntry {
    McpRelayAuditEntry {
        atMs: operit_host_api::TimeUtils::currentTimeMillis(),
        tokenId: token.map(|t| t.id.clone()).unwrap_or_default(),
        tokenLabel: token.map(|t| t.label.clone()).unwrap_or_default(),
        transport: transport.to_string(),
        peer: peer.to_string(),
        tool: tool.to_string(),
        command: command.chars().take(AUDIT_COMMAND_PREVIEW_CHARS).collect(),
        durationMs: durationMs.max(0),
        exitCode,
        outcome: outcome.to_string(),
        detail: detail.chars().take(512).collect(),
    }
}

fn record_audit(shared: &Arc<Shared>, entry: McpRelayAuditEntry) {
    // Audit persistence must never break or block the call path beyond
    // one bounded store write. Failures are logged without token or
    // command content.
    if let Err(error) = shared
        .preferences
        .append_audit(entry, shared.config.auditRetention as usize)
    {
        operit_util::AppLogger::AppLogger::e(
            "McpRelay",
            &format!("Could not persist MCP relay audit entry: {error}"),
        );
    }
}

fn touch_token(shared: &Arc<Shared>, token_index: usize) {
    // Best effort last-used stamp. The in-memory config is the applied
    // snapshot; the stored config is updated so settings show it.
    let Ok(mut stored) = shared.preferences.config() else {
        return;
    };
    let token_id = shared.config.tokens[token_index].id.clone();
    if let Some(token) = stored.tokens.iter_mut().find(|t| t.id == token_id) {
        token.lastUsedAtMs = operit_host_api::TimeUtils::currentTimeMillis();
        let _ = shared.preferences.save(stored);
    }
}

/// Outbound relay loop: dial, serve forwarded requests, reconnect with
/// capped backoff until stopped. The device secret travels in the
/// Authorization header over wss; SSL verification is never disabled.
fn spawn_relay_loop(
    shared: Arc<Shared>,
    webSocketHost: Arc<dyn operit_host_api::WebSocketHost>,
    scheduler: Arc<dyn operit_host_api::HostRuntimeTaskSchedulerHost>,
    stopped: tokio::sync::watch::Receiver<bool>,
) {
    let config = shared.config.clone();
    let stream_id = relay_stream_id(&config);
    let loop_scheduler = scheduler.clone();
    let _ = loop_scheduler.scheduleHostRuntimeAsyncTask(
        "mcp-relay-outbound",
        Box::new(move || {
            Box::pin(async move {
                let mut backoff_seconds = 1u64;
                loop {
                    if *stopped.borrow() {
                        break;
                    }
                    let (closed_tx, closed_rx) = tokio::sync::oneshot::channel::<()>();
                    let closed_tx = Arc::new(Mutex::new(Some(closed_tx)));
                    let opened_shared = shared.clone();
                    let message_shared = shared.clone();
                    let message_host = webSocketHost.clone();
                    let message_stream = stream_id.clone();
                    let message_scheduler = scheduler.clone();
                    let open_result = webSocketHost.openWebSocket(
                        stream_id.clone(),
                        operit_host_api::WebSocketRequestData {
                            url: config.relayUrl.clone(),
                            headers: vec![
                                (
                                    "Authorization".to_string(),
                                    format!("Bearer {}", config.relayDeviceSecret),
                                ),
                                ("X-Operit-Device-Id".to_string(), config.deviceId.clone()),
                            ],
                            connectTimeoutSeconds: 30,
                            ignoreSsl: false,
                        },
                        Arc::new(move || {
                            if let Ok(mut connected) = opened_shared.relayConnected.lock() {
                                *connected = true;
                            }
                        }),
                        Arc::new(move |bytes: Vec<u8>| {
                            let shared = message_shared.clone();
                            let host = message_host.clone();
                            let stream = message_stream.clone();
                            let _ = message_scheduler.scheduleHostRuntimeAsyncTask(
                                "mcp-relay-request",
                                Box::new(move || {
                                    Box::pin(async move {
                                        if let Some(reply) =
                                            handle_relay_envelope(&shared, &bytes).await
                                        {
                                            let _ = host.sendWebSocketText(&stream, reply);
                                        }
                                    })
                                }),
                            );
                        }),
                        Arc::new(move |_result| {
                            if let Ok(mut sender) = closed_tx.lock() {
                                if let Some(sender) = sender.take() {
                                    let _ = sender.send(());
                                }
                            }
                        }),
                    );
                    match open_result {
                        Ok(()) => {
                            backoff_seconds = 1;
                            let mut stopped_wait = stopped.clone();
                            tokio::select! {
                                _ = closed_rx => {}
                                _ = stopped_wait.wait_for(|stopped| *stopped) => {}
                            }
                        }
                        Err(error) => {
                            operit_util::AppLogger::AppLogger::e(
                                "McpRelay",
                                &format!("Relay dial failed: {}", error.message),
                            );
                        }
                    }
                    if let Ok(mut connected) = shared.relayConnected.lock() {
                        *connected = false;
                    }
                    if *stopped.borrow() {
                        break;
                    }
                    let mut stopped_wait = stopped.clone();
                    tokio::select! {
                        _ = tokio::time::sleep(std::time::Duration::from_secs(backoff_seconds)) => {}
                        _ = stopped_wait.wait_for(|stopped| *stopped) => {}
                    }
                    backoff_seconds = (backoff_seconds * 2).min(60);
                }
            })
        }),
    );
}

/// Handles one relay envelope: `{type:"mcp", requestId, clientToken,
/// peer, payload}`. Replies `{type:"mcp_result", requestId, status,
/// payload}`. The client token is validated on this device.
async fn handle_relay_envelope(shared: &Arc<Shared>, bytes: &[u8]) -> Option<String> {
    if bytes.len() > MAX_REQUEST_BYTES {
        return None;
    }
    let envelope: Value = serde_json::from_slice(bytes).ok()?;
    if envelope.get("type").and_then(|t| t.as_str()) != Some("mcp") {
        return None;
    }
    let request_id = envelope
        .get("requestId")
        .and_then(|r| r.as_str())
        .unwrap_or("")
        .to_string();
    if request_id.is_empty() {
        return None;
    }
    if let Ok(mut count) = shared.requestCount.lock() {
        *count += 1;
    }
    let client_token = envelope
        .get("clientToken")
        .and_then(|t| t.as_str())
        .map(|t| t.to_string());
    let peer = envelope
        .get("peer")
        .and_then(|p| p.as_str())
        .unwrap_or("")
        .to_string();
    let payload = envelope.get("payload").cloned().unwrap_or_else(|| json!({}));
    let reply = handle_mcp(shared, client_token.as_deref(), "relay", &peer, &payload).await;
    let (status, body) = match reply {
        McpReply::Json(value) => (200, value),
        McpReply::Notification => (202, json!({})),
        McpReply::Unauthorized => (
            401,
            json!({"error": "Unauthorized. Send Authorization: Bearer <token> with an MCP relay token from settings."}),
        ),
    };
    Some(
        json!({
            "type": "mcp_result",
            "requestId": request_id,
            "status": status,
            "payload": body,
        })
        .to_string(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::data::preferences::McpRelayPreferences::{
        generate_client_token, hash_token, SCOPE_LIST_DEVICES, SCOPE_RUN_SHELL,
        SCOPE_RUN_SHELL_ROOT,
    };

    struct FakeBackend;
    impl ShellBackend for FakeBackend {
        fn run<'a>(
            &'a self,
            command: String,
            _root: bool,
            _timeoutSeconds: u64,
            _maxOutputBytes: usize,
        ) -> BoxFuture<'a, Result<ShellOutcome, String>> {
            Box::pin(async move {
                Ok(ShellOutcome {
                    exitCode: 0,
                    output: format!("ran: {command}"),
                    timedOut: false,
                    truncated: false,
                })
            })
        }
    }

    fn config_with_token(scopes: Vec<String>) -> (McpRelayConfig, String) {
        // Tests assert on MCP behavior against a plain config value;
        // no shared service state or preferences writes are involved.
        let plaintext = generate_client_token();
        let mut config = McpRelayConfig {
            mode: McpRelayMode::Loopback,
            deviceId: "device-test".to_string(),
            ..Default::default()
        };
        config.tokens.push(McpRelayToken {
            id: "token-1".to_string(),
            label: "laptop".to_string(),
            prefix: plaintext.chars().take(18).collect(),
            hashHex: hash_token(&plaintext),
            scopes,
            createdAtMs: 1,
            lastUsedAtMs: 0,
            revoked: false,
        });
        (config, plaintext)
    }

    #[test]
    fn tool_list_is_scoped() {
        let (config, _) = config_with_token(vec![SCOPE_LIST_DEVICES.to_string()]);
        let names: Vec<String> = tool_definitions(&config, &config.tokens[0])
            .iter()
            .filter_map(|tool| tool["name"].as_str().map(|n| n.to_string()))
            .collect();
        assert_eq!(names, vec!["list_devices".to_string()]);
        let (config, _) = config_with_token(vec![
            SCOPE_LIST_DEVICES.to_string(),
            SCOPE_RUN_SHELL.to_string(),
        ]);
        let names: Vec<String> = tool_definitions(&config, &config.tokens[0])
            .iter()
            .filter_map(|tool| tool["name"].as_str().map(|n| n.to_string()))
            .collect();
        assert_eq!(
            names,
            vec!["list_devices".to_string(), "run_shell".to_string()]
        );
    }

    #[test]
    fn output_truncation_respects_char_boundaries() {
        let (text, truncated) = truncate_output("hello world", 5);
        assert_eq!(text, "hello");
        assert!(truncated);
        let (text, truncated) = truncate_output("hi", 5);
        assert_eq!(text, "hi");
        assert!(!truncated);
    }

    #[test]
    fn mcp_urls_by_mode() {
        let mut config = McpRelayConfig::default();
        assert_eq!(mcp_url(&config), "");
        config.mode = McpRelayMode::Loopback;
        assert_eq!(mcp_url(&config), "http://127.0.0.1:8770/mcp");
        config.mode = McpRelayMode::Relay;
        config.relayUrl = "wss://relay.example.com/device".to_string();
        config.deviceId = "device-abc".to_string();
        assert_eq!(
            mcp_url(&config),
            "https://relay.example.com/mcp/device-abc"
        );
    }

    #[test]
    fn root_scope_alone_does_not_list_shell() {
        let (config, _) = config_with_token(vec![SCOPE_RUN_SHELL_ROOT.to_string()]);
        assert!(tool_definitions(&config, &config.tokens[0]).is_empty());
    }
}
