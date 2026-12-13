//! Native External HTTP Chat and A2A server.
//!
//! A ToolPkg cannot listen on HTTP, so this host service owns the
//! listener through the platform `HttpServerHost`. One server serves:
//!
//! - `GET /.well-known/agent-card.json` (and `agent.json`): A2A card.
//! - `POST /` and `POST /a2a`: A2A JSON-RPC 2.0, legacy 0.3 method
//!   names (`message/send`, `tasks/get`, `tasks/cancel`) and modern
//!   names (`SendMessage`, `GetTask`, `CancelTask`). Streaming and push
//!   notifications are not implemented and the card says so.
//! - `POST /api/chat`: External HTTP Chat, `{message}` or
//!   `{messages:[{role,content}]}`, optional `contextId`.
//! - `POST /v1/chat/completions`: OpenAI-compatible subset, no streaming.
//! - `GET /api/health`, `GET /api/status`, `GET /`: web chat page.
//!
//! Replies come from the configured chat model through
//! `ToolRuntimeSupport::callChatModel`. That is a direct model call: no
//! tool execution, no character card, no memory, and nothing is written
//! into the in-app chat history. Conversation history for a context is
//! kept in memory only and is lost when the server stops.

#![allow(non_snake_case)]

use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex};

use bytes::Bytes;
use futures_util::future::BoxFuture;
use http_body_util::{BodyExt, Full, Limited};
use operit_host_api::HostManager::HostManager;
use operit_host_api::HttpServer::{HttpServerHandler, ServerRequest, ServerResponse};
use operit_model::FunctionType::FunctionType;
use operit_model::PromptTurn::{PromptTurn, PromptTurnKind};
use operit_tools::runtime_support::{RuntimeChatCallRequest, ToolRuntimeSupport};
use serde_json::{json, Value};

use crate::data::preferences::ExternalHttpApiPreferences::ExternalHttpApiConfig;

/// One model reply for a full turn list. Implemented by the runtime
/// chat support in production and by fakes in tests.
pub trait ExternalChatBackend: Send + Sync {
    fn reply<'a>(
        &'a self,
        turns: Vec<PromptTurn>,
        enableThinking: bool,
        recordTokenUsage: bool,
    ) -> BoxFuture<'a, Result<String, String>>;
}

/// Production backend. `callChatModel` returns a future that is not
/// `Send`, while HTTP handlers must be `Send`, so the call runs on the
/// host runtime executor (where local futures belong) and the reply
/// crosses back through a oneshot channel.
pub struct RuntimeChatBackend {
    support: Arc<crate::services::ToolRuntimeSupportService::RuntimeToolSupport>,
    scheduler: Arc<dyn operit_host_api::HostRuntimeTaskSchedulerHost>,
}

impl ExternalChatBackend for RuntimeChatBackend {
    fn reply<'a>(
        &'a self,
        turns: Vec<PromptTurn>,
        enableThinking: bool,
        recordTokenUsage: bool,
    ) -> BoxFuture<'a, Result<String, String>> {
        let support = self.support.clone();
        let scheduler = self.scheduler.clone();
        Box::pin(async move {
            let (sender, receiver) = tokio::sync::oneshot::channel();
            scheduler
                .scheduleHostRuntimeAsyncTask(
                    "external-http-chat-model-call",
                    Box::new(move || {
                        Box::pin(async move {
                            let result = support
                                .callChatModel(RuntimeChatCallRequest {
                                    functionType: FunctionType::CHAT,
                                    turns,
                                    recordTokenUsage,
                                    enableThinking,
                                })
                                .await;
                            let _ = sender.send(result);
                        })
                    }),
                )
                .map_err(|e| e.to_string())?;
            receiver
                .await
                .map_err(|_| "Chat model call was dropped before it replied.".to_string())?
        })
    }
}

#[derive(Clone, Debug, PartialEq)]
enum TaskState {
    Submitted,
    Working,
    Completed,
    Failed,
    Canceled,
}

impl TaskState {
    fn as_str(&self) -> &'static str {
        match self {
            TaskState::Submitted => "submitted",
            TaskState::Working => "working",
            TaskState::Completed => "completed",
            TaskState::Failed => "failed",
            TaskState::Canceled => "canceled",
        }
    }
    fn is_final(&self) -> bool {
        matches!(self, TaskState::Completed | TaskState::Failed | TaskState::Canceled)
    }
}

#[derive(Clone)]
struct TaskRecord {
    id: String,
    contextId: String,
    state: TaskState,
    history: Vec<Value>,
    reply: Option<String>,
    error: Option<String>,
    createdAtMs: i64,
    finishedAtMs: Option<i64>,
}

impl TaskRecord {
    fn to_json(&self, historyLength: Option<usize>) -> Value {
        let mut history = self.history.clone();
        if let Some(limit) = historyLength {
            if history.len() > limit {
                history = history.split_off(history.len() - limit);
            }
        }
        let mut status = json!({
            "state": self.state.as_str(),
            "timestamp": iso_from_ms(self.finishedAtMs.unwrap_or(self.createdAtMs)),
        });
        if let Some(reply) = &self.reply {
            status["message"] = agent_message(reply, &self.contextId, Some(&self.id));
        }
        if let Some(error) = &self.error {
            status["message"] = agent_message(error, &self.contextId, Some(&self.id));
        }
        let artifacts = match &self.reply {
            Some(reply) => json!([{
                "artifactId": format!("{}-reply", self.id),
                "name": "reply",
                "parts": [{ "kind": "text", "text": reply }],
            }]),
            None => json!([]),
        };
        json!({
            "id": self.id,
            "contextId": self.contextId,
            "kind": "task",
            "status": status,
            "history": history,
            "artifacts": artifacts,
            "metadata": { "createdAtMs": self.createdAtMs },
        })
    }
}

struct Shared {
    config: ExternalHttpApiConfig,
    backend: Arc<dyn ExternalChatBackend>,
    scheduler: Option<Arc<dyn operit_host_api::HostRuntimeTaskSchedulerHost>>,
    tasks: Mutex<HashMap<String, TaskRecord>>,
    taskOrder: Mutex<VecDeque<String>>,
    contexts: Mutex<HashMap<String, Vec<PromptTurn>>>,
    requestCount: Mutex<i64>,
}

struct Running {
    config: ExternalHttpApiConfig,
    boundAddress: String,
    startedAtMs: i64,
    stop: tokio::sync::watch::Sender<bool>,
    done: tokio::sync::watch::Receiver<Option<Result<(), String>>>,
}

/// Owns the listener lifecycle. One instance per application runtime.
pub struct ExternalHttpChatService {
    running: tokio::sync::Mutex<Option<Running>>,
    lastError: Mutex<Option<String>>,
    shared: Mutex<Option<Arc<Shared>>>,
}

impl Default for ExternalHttpChatService {
    fn default() -> Self {
        Self::new()
    }
}

impl ExternalHttpChatService {
    pub fn new() -> Self {
        Self {
            running: tokio::sync::Mutex::new(None),
            lastError: Mutex::new(None),
            shared: Mutex::new(None),
        }
    }

    /// Applies a saved config: stops the old listener, then starts a new
    /// one when enabled. Returns the status JSON the settings screen shows.
    pub async fn apply(
        &self,
        config: ExternalHttpApiConfig,
        hostManager: &HostManager,
        support: Arc<crate::services::ToolRuntimeSupportService::RuntimeToolSupport>,
    ) -> Result<Value, String> {
        self.stop().await;
        if !config.enabled {
            *self.lastError.lock().map_err(|e| e.to_string())? = None;
            *self.shared.lock().map_err(|e| e.to_string())? = None;
            return Ok(self.status_json(&config));
        }
        match self.start(config.clone(), hostManager, support).await {
            Ok(()) => Ok(self.status_json(&config)),
            Err(error) => {
                *self.lastError.lock().map_err(|e| e.to_string())? = Some(error.clone());
                Err(error)
            }
        }
    }

    async fn start(
        &self,
        config: ExternalHttpApiConfig,
        hostManager: &HostManager,
        support: Arc<crate::services::ToolRuntimeSupportService::RuntimeToolSupport>,
    ) -> Result<(), String> {
        let provider = hostManager
            .httpServerHost
            .clone()
            .ok_or("This platform has no HTTP server host, so the external server cannot listen.")?;
        let scheduler = hostManager
            .hostRuntimeTaskSchedulerHost
            .clone()
            .ok_or("Host task scheduler is not installed, so the external server cannot run.")?;
        let shared = Arc::new(Shared {
            config: config.clone(),
            backend: Arc::new(RuntimeChatBackend {
                support,
                scheduler: scheduler.clone(),
            }),
            scheduler: Some(scheduler.clone()),
            tasks: Mutex::new(HashMap::new()),
            taskOrder: Mutex::new(VecDeque::new()),
            contexts: Mutex::new(HashMap::new()),
            requestCount: Mutex::new(0),
        });
        let listener = provider
            .bind(&config.socketAddress())
            .await
            .map_err(|e| {
                format!(
                    "Could not listen on {}: {e}. The port may already be in use.",
                    config.socketAddress()
                )
            })?;
        let boundAddress = listener
            .localAddress()
            .map_err(|e| e.to_string())?
            .to_string();
        let (stop, mut stopped) = tokio::sync::watch::channel(false);
        let (doneTx, doneRx) = tokio::sync::watch::channel(None);
        let handler = handler_for(shared.clone());
        scheduler
            .scheduleHostRuntimeAsyncTask(
                "external-http-chat-server",
                Box::new(move || {
                    Box::pin(async move {
                        let result = listener
                            .serve(
                                handler,
                                Box::pin(async move {
                                    let _ = stopped.wait_for(|stopped| *stopped).await;
                                }),
                            )
                            .await
                            .map_err(|e| e.to_string());
                        doneTx.send_replace(Some(result));
                    })
                }),
            )
            .map_err(|e| e.to_string())?;
        *self.shared.lock().map_err(|e| e.to_string())? = Some(shared);
        *self.lastError.lock().map_err(|e| e.to_string())? = None;
        *self.running.lock().await = Some(Running {
            config,
            boundAddress,
            startedAtMs: operit_host_api::TimeUtils::currentTimeMillis(),
            stop,
            done: doneRx,
        });
        Ok(())
    }

    /// Stops the listener and waits briefly for the socket to release.
    pub async fn stop(&self) {
        let running = self.running.lock().await.take();
        if let Some(running) = running {
            let _ = running.stop.send(true);
            let mut done = running.done.clone();
            let _ = tokio::time::timeout(std::time::Duration::from_secs(5), async {
                let _ = done.wait_for(|result| result.is_some()).await;
            })
            .await;
        }
    }

    /// Status for the settings screen. Never includes the token.
    pub fn status_json(&self, savedConfig: &ExternalHttpApiConfig) -> Value {
        let running = self.running.try_lock().ok().and_then(|guard| {
            guard.as_ref().map(|running| {
                json!({
                    "running": true,
                    "boundAddress": running.boundAddress,
                    "startedAtMs": running.startedAtMs,
                    "port": running.config.port,
                    "bindAddress": running.config.bindAddress,
                })
            })
        });
        let shared = self.shared.lock().ok().and_then(|guard| guard.clone());
        let (taskCount, contextCount, requestCount) = match &shared {
            Some(shared) => (
                shared.tasks.lock().map(|t| t.len()).unwrap_or(0),
                shared.contexts.lock().map(|c| c.len()).unwrap_or(0),
                shared.requestCount.lock().map(|c| *c).unwrap_or(0),
            ),
            None => (0, 0, 0),
        };
        let lastError = self
            .lastError
            .lock()
            .ok()
            .and_then(|guard| guard.clone());
        let mut status = running.unwrap_or_else(|| {
            json!({
                "running": false,
                "boundAddress": Value::Null,
                "startedAtMs": Value::Null,
                "port": savedConfig.port,
                "bindAddress": savedConfig.bindAddress,
            })
        });
        status["enabled"] = json!(savedConfig.enabled);
        status["lastError"] = json!(lastError);
        status["taskCount"] = json!(taskCount);
        status["contextCount"] = json!(contextCount);
        status["requestCount"] = json!(requestCount);
        status["urls"] = json!(server_urls(savedConfig));
        status
    }
}

/// URLs the settings screen offers to copy. Uses the bind address, so a
/// `0.0.0.0` bind shows the placeholder the user replaces with the
/// device LAN address, unless a public base URL is set.
pub fn server_urls(config: &ExternalHttpApiConfig) -> Value {
    let base = if !config.publicBaseUrl.is_empty() {
        config.publicBaseUrl.clone()
    } else {
        let host = if config.bindAddress == "0.0.0.0" || config.bindAddress == "::" {
            "<device-ip>".to_string()
        } else if config.bindAddress.contains(':') {
            format!("[{}]", config.bindAddress)
        } else {
            config.bindAddress.clone()
        };
        format!("http://{host}:{}", config.port)
    };
    json!({
        "baseUrl": base,
        "webUrl": format!("{base}/"),
        "agentCardUrl": format!("{base}/.well-known/agent-card.json"),
        "a2aUrl": format!("{base}/a2a"),
        "chatUrl": format!("{base}/api/chat"),
        "openAiUrl": format!("{base}/v1/chat/completions"),
    })
}

fn handler_for(shared: Arc<Shared>) -> HttpServerHandler {
    Arc::new(move |request| {
        let shared = shared.clone();
        Box::pin(async move { handle(shared, request).await })
    })
}

async fn handle(shared: Arc<Shared>, request: ServerRequest) -> ServerResponse {
    if let Ok(mut count) = shared.requestCount.lock() {
        *count += 1;
    }
    let config = &shared.config;
    let method = request.method().as_str().to_ascii_uppercase();
    let uri = request.uri().clone();
    let path = uri.path().to_string();
    let hostHeader = request
        .headers()
        .get(http::header::HOST)
        .and_then(|v| v.to_str().ok())
        .map(|v| v.to_string());
    let origin = request
        .headers()
        .get(http::header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .map(|v| v.to_string());
    let authorized = is_authorized(config, &request);

    if method == "OPTIONS" {
        if config.corsEnabled {
            return respond(&shared, origin.as_deref(), 204, "text/plain", Vec::new());
        }
        return json_response(&shared, origin.as_deref(), 405, json!({"error": "CORS is disabled in External HTTP Chat settings."}));
    }

    let isCard = path == "/.well-known/agent-card.json"
        || path == "/.well-known/agent.json"
        || path == "/api/agent-card";
    if isCard {
        if !config.a2aEnabled {
            return json_response(&shared, origin.as_deref(), 404, json!({"error": "A2A is disabled in External HTTP Chat settings."}));
        }
        if !config.agentCardPublic && !authorized {
            return unauthorized(&shared, origin.as_deref());
        }
        if method != "GET" {
            return json_response(&shared, origin.as_deref(), 405, json!({"error": "Use GET for the agent card."}));
        }
        return json_response(&shared, origin.as_deref(), 200, agent_card(config, hostHeader.as_deref()));
    }

    if path == "/" && method == "GET" {
        if !config.webUiEnabled {
            return json_response(&shared, origin.as_deref(), 404, json!({"error": "The web chat page is disabled in External HTTP Chat settings."}));
        }
        return respond(&shared, origin.as_deref(), 200, "text/html; charset=utf-8", web_page(config).into_bytes());
    }

    if path == "/api/health" && method == "GET" {
        return json_response(&shared, origin.as_deref(), 200, json!({
            "ok": true,
            "agentName": config.agentName,
            "agentVersion": config.agentVersion,
            "a2aEnabled": config.a2aEnabled,
            "externalChatEnabled": config.externalChatEnabled,
            "webUiEnabled": config.webUiEnabled,
            "authRequired": config.requireAuth,
        }));
    }

    // Everything below needs auth when required.
    if !authorized {
        return unauthorized(&shared, origin.as_deref());
    }

    if path == "/api/status" && method == "GET" {
        return json_response(&shared, origin.as_deref(), 200, json!({
            "ok": true,
            "taskCount": shared.tasks.lock().map(|t| t.len()).unwrap_or(0),
            "contextCount": shared.contexts.lock().map(|c| c.len()).unwrap_or(0),
            "requestCount": shared.requestCount.lock().map(|c| *c).unwrap_or(0),
            "urls": server_urls(config),
        }));
    }

    if method != "POST" {
        return json_response(&shared, origin.as_deref(), 405, json!({"error": "Use POST for this endpoint."}));
    }

    let body = match read_body(request, config.maxRequestBytes as usize).await {
        Ok(body) => body,
        Err((status, message)) => {
            return json_response(&shared, origin.as_deref(), status, json!({"error": message}));
        }
    };
    let payload: Value = match serde_json::from_slice(&body) {
        Ok(payload) => payload,
        Err(error) => {
            return json_response(&shared, origin.as_deref(), 400, json!({"error": format!("Request body is not valid JSON: {error}")}));
        }
    };

    match path.as_str() {
        "/" | "/a2a" => {
            if !config.a2aEnabled {
                return json_response(&shared, origin.as_deref(), 404, json!({"error": "A2A is disabled in External HTTP Chat settings."}));
            }
            let (status, value) = a2a_rpc(&shared, &payload).await;
            json_response(&shared, origin.as_deref(), status, value)
        }
        "/api/chat" => {
            if !config.externalChatEnabled {
                return json_response(&shared, origin.as_deref(), 404, json!({"error": "External HTTP Chat is disabled in settings."}));
            }
            match external_chat(&shared, &payload).await {
                Ok(value) => json_response(&shared, origin.as_deref(), 200, value),
                Err((status, message)) => {
                    json_response(&shared, origin.as_deref(), status, json!({"error": message}))
                }
            }
        }
        "/v1/chat/completions" => {
            if !config.externalChatEnabled {
                return json_response(&shared, origin.as_deref(), 404, json!({"error": "External HTTP Chat is disabled in settings."}));
            }
            match openai_chat(&shared, &payload).await {
                Ok(value) => json_response(&shared, origin.as_deref(), 200, value),
                Err((status, message)) => json_response(
                    &shared,
                    origin.as_deref(),
                    status,
                    json!({"error": {"message": message, "type": "invalid_request_error"}}),
                ),
            }
        }
        _ => json_response(&shared, origin.as_deref(), 404, json!({
            "error": "Unknown endpoint. Use /.well-known/agent-card.json, /a2a, /api/chat, /v1/chat/completions, /api/health, or /."
        })),
    }
}

async fn read_body(
    request: ServerRequest,
    maxBytes: usize,
) -> Result<Vec<u8>, (u16, String)> {
    let limited = Limited::new(request.into_body(), maxBytes);
    match limited.collect().await {
        Ok(collected) => Ok(collected.to_bytes().to_vec()),
        Err(error) => Err((
            413,
            format!("Request body is too large or unreadable (limit {maxBytes} bytes): {error}"),
        )),
    }
}

fn is_authorized(config: &ExternalHttpApiConfig, request: &ServerRequest) -> bool {
    if !config.requireAuth {
        return true;
    }
    if config.bearerToken.is_empty() {
        // Enabled with auth but no token should not happen because save
        // generates one. Fail closed if it somehow does.
        return false;
    }
    let header = |name: &str| {
        request
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .map(|v| v.trim().to_string())
    };
    if let Some(auth) = header("authorization") {
        if let Some(token) = auth.strip_prefix("Bearer ").or_else(|| auth.strip_prefix("bearer ")) {
            return constant_time_eq(token.trim(), &config.bearerToken);
        }
    }
    if let Some(key) = header("x-api-key") {
        return constant_time_eq(&key, &config.bearerToken);
    }
    false
}

fn constant_time_eq(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for i in 0..a.len() {
        diff |= a[i] ^ b[i];
    }
    diff == 0
}

/// Builds the A2A agent card for this request. The endpoint URL comes
/// from the public base URL when set, else the Host header, else bind.
pub fn agent_card(config: &ExternalHttpApiConfig, hostHeader: Option<&str>) -> Value {
    let base = if !config.publicBaseUrl.is_empty() {
        config.publicBaseUrl.clone()
    } else if let Some(host) = hostHeader.filter(|h| !h.trim().is_empty()) {
        format!("http://{}", host.trim())
    } else {
        let host = if config.bindAddress.contains(':') && !config.bindAddress.starts_with('[') {
            format!("[{}]", config.bindAddress)
        } else {
            config.bindAddress.clone()
        };
        format!("http://{host}:{}", config.port)
    };
    let tags: Vec<String> = config
        .skillTags
        .split(',')
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .collect();
    let mut card = json!({
        "protocolVersion": "0.3.0",
        "name": config.agentName,
        "description": config.agentDescription,
        "url": format!("{base}/a2a"),
        "version": config.agentVersion,
        "capabilities": {
            "streaming": false,
            "pushNotifications": false,
            "stateTransitionHistory": true,
        },
        "defaultInputModes": ["text/plain"],
        "defaultOutputModes": ["text/plain"],
        "skills": [{
            "id": config.skillId,
            "name": config.skillName,
            "description": config.skillDescription,
            "tags": tags,
            "examples": ["Hello, what can you help with?"],
        }],
    });
    if !config.providerOrganization.is_empty() || !config.providerUrl.is_empty() {
        card["provider"] = json!({
            "organization": config.providerOrganization,
            "url": config.providerUrl,
        });
    }
    if !config.documentationUrl.is_empty() {
        card["documentationUrl"] = json!(config.documentationUrl);
    }
    if config.requireAuth {
        card["securitySchemes"] = json!({
            "bearer": { "type": "http", "scheme": "bearer" }
        });
        card["security"] = json!([{ "bearer": [] }]);
    }
    card
}

fn agent_message(text: &str, contextId: &str, taskId: Option<&str>) -> Value {
    let mut message = json!({
        "kind": "message",
        "role": "agent",
        "parts": [{ "kind": "text", "text": text }],
        "messageId": uuid::Uuid::new_v4().to_string(),
        "contextId": contextId,
    });
    if let Some(taskId) = taskId {
        message["taskId"] = json!(taskId);
    }
    message
}

fn user_message(text: &str, contextId: &str, taskId: &str, messageId: Option<&str>) -> Value {
    json!({
        "kind": "message",
        "role": "user",
        "parts": [{ "kind": "text", "text": text }],
        "messageId": messageId.map(|m| m.to_string()).unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
        "contextId": contextId,
        "taskId": taskId,
    })
}

/// Extracts text from A2A parts in either 0.3 (`kind: text`) or modern
/// (`{text: ...}`) shape. Non-text parts are rejected plainly.
fn extract_parts_text(message: &Value) -> Result<String, String> {
    let parts = message["parts"]
        .as_array()
        .ok_or("A2A message.parts must be an array.")?;
    let mut texts = Vec::new();
    for part in parts {
        if let Some(text) = part["text"].as_str() {
            texts.push(text.to_string());
        } else {
            return Err(
                "Only text parts are supported. File and data parts are not implemented."
                    .to_string(),
            );
        }
    }
    let text = texts.join("\n").trim().to_string();
    if text.is_empty() {
        return Err("A2A message text must not be empty.".to_string());
    }
    Ok(text)
}

async fn a2a_rpc(shared: &Arc<Shared>, payload: &Value) -> (u16, Value) {
    let id = payload.get("id").cloned().unwrap_or(Value::Null);
    let rpc_error = |code: i64, message: String| {
        (
            200,
            json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}}),
        )
    };
    if payload["jsonrpc"].as_str() != Some("2.0") {
        return rpc_error(-32600, "Invalid Request: jsonrpc must be \"2.0\".".to_string());
    }
    let method = payload["method"].as_str().unwrap_or("");
    let params = payload.get("params").cloned().unwrap_or(json!({}));
    match method {
        "message/send" | "SendMessage" => match a2a_send(shared, &params).await {
            Ok(task) => (200, json!({"jsonrpc": "2.0", "id": id, "result": task})),
            Err(message) => rpc_error(-32602, message),
        },
        "tasks/get" | "GetTask" => {
            let taskId = params["id"].as_str().unwrap_or("");
            let historyLength = params["historyLength"].as_u64().map(|n| n as usize);
            prune_tasks(shared);
            match shared.tasks.lock().ok().and_then(|tasks| tasks.get(taskId).cloned()) {
                Some(task) => (
                    200,
                    json!({"jsonrpc": "2.0", "id": id, "result": task.to_json(historyLength)}),
                ),
                None => rpc_error(-32001, format!("Task not found: {taskId}")),
            }
        }
        "tasks/cancel" | "CancelTask" => {
            if !shared.config.allowTaskCancel {
                return rpc_error(
                    -32601,
                    "Task cancellation is disabled in External HTTP Chat settings.".to_string(),
                );
            }
            let taskId = params["id"].as_str().unwrap_or("").to_string();
            let mut tasks = match shared.tasks.lock() {
                Ok(tasks) => tasks,
                Err(e) => return rpc_error(-32603, e.to_string()),
            };
            match tasks.get_mut(&taskId) {
                Some(task) => {
                    if !task.state.is_final() {
                        task.state = TaskState::Canceled;
                        task.finishedAtMs =
                            Some(operit_host_api::TimeUtils::currentTimeMillis());
                    }
                    (
                        200,
                        json!({"jsonrpc": "2.0", "id": id, "result": task.to_json(None)}),
                    )
                }
                None => rpc_error(-32001, format!("Task not found: {taskId}")),
            }
        }
        "message/stream" | "SendStreamingMessage" | "tasks/resubscribe" => rpc_error(
            -32601,
            "Streaming is not implemented. Use message/send and poll tasks/get.".to_string(),
        ),
        _ => rpc_error(-32601, format!("Method not found: {method}")),
    }
}

async fn a2a_send(shared: &Arc<Shared>, params: &Value) -> Result<Value, String> {
    let message = params
        .get("message")
        .ok_or("A2A params.message is required.")?;
    let text = extract_parts_text(message)?;
    let contextId = message["contextId"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    // A caller taskId continues that task only when it exists; otherwise
    // a fresh task is created so ids never collide with retained tasks.
    let requestedTaskId = message["taskId"].as_str().filter(|s| !s.trim().is_empty());
    let taskId = match requestedTaskId {
        Some(existing)
            if shared
                .tasks
                .lock()
                .map(|tasks| tasks.contains_key(existing))
                .unwrap_or(false) =>
        {
            existing.to_string()
        }
        _ => uuid::Uuid::new_v4().to_string(),
    };
    let configuration = params.get("configuration").cloned().unwrap_or(json!({}));
    let blocking = if let Some(blocking) = configuration["blocking"].as_bool() {
        blocking
    } else if let Some(returnImmediately) = configuration["returnImmediately"].as_bool() {
        !returnImmediately
    } else {
        shared.config.defaultBlocking
    };
    let historyLength = configuration["historyLength"].as_u64().map(|n| n as usize);

    let now = operit_host_api::TimeUtils::currentTimeMillis();
    {
        let mut tasks = shared.tasks.lock().map_err(|e| e.to_string())?;
        let entry = tasks.entry(taskId.clone()).or_insert_with(|| TaskRecord {
            id: taskId.clone(),
            contextId: contextId.clone(),
            state: TaskState::Submitted,
            history: Vec::new(),
            reply: None,
            error: None,
            createdAtMs: now,
            finishedAtMs: None,
        });
        entry.contextId = contextId.clone();
        entry.state = TaskState::Working;
        entry.reply = None;
        entry.error = None;
        entry.finishedAtMs = None;
        entry.history.push(user_message(
            &text,
            &contextId,
            &taskId,
            message["messageId"].as_str(),
        ));
    }
    {
        let mut order = shared.taskOrder.lock().map_err(|e| e.to_string())?;
        if !order.contains(&taskId) {
            order.push_back(taskId.clone());
        }
    }
    prune_tasks(shared);

    if blocking {
        run_task(shared.clone(), taskId.clone(), contextId, text).await;
    } else {
        let shared = shared.clone();
        let taskIdForRun = taskId.clone();
        match shared.scheduler.clone() {
            Some(scheduler) => {
                scheduler
                    .scheduleHostRuntimeAsyncTask(
                        "external-http-a2a-task",
                        Box::new(move || {
                            Box::pin(async move {
                                run_task(shared, taskIdForRun, contextId, text).await;
                            })
                        }),
                    )
                    .map_err(|e| e.to_string())?;
            }
            None => {
                // Tests and hosts without a scheduler run inline; the
                // caller still gets a task it can poll, already finished.
                run_task(shared.clone(), taskId.clone(), contextId, text).await;
            }
        }
    }

    shared
        .tasks
        .lock()
        .map_err(|e| e.to_string())?
        .get(&taskId)
        .map(|task| task.to_json(historyLength))
        .ok_or_else(|| "Task disappeared before it could be returned.".to_string())
}

async fn run_task(shared: Arc<Shared>, taskId: String, contextId: String, text: String) {
    let result = reply_with_context(&shared, &contextId, &text, None).await;
    let now = operit_host_api::TimeUtils::currentTimeMillis();
    if let Ok(mut tasks) = shared.tasks.lock() {
        if let Some(task) = tasks.get_mut(&taskId) {
            if task.state == TaskState::Canceled {
                // Cancellation already reported; discard the reply.
                return;
            }
            match result {
                Ok(reply) => {
                    task.history
                        .push(agent_message(&reply, &contextId, Some(&taskId)));
                    task.reply = Some(reply);
                    task.state = TaskState::Completed;
                }
                Err(message) => {
                    task.error = Some(message);
                    task.state = TaskState::Failed;
                }
            }
            task.finishedAtMs = Some(now);
        }
    }
    prune_tasks(&shared);
}

fn prune_tasks(shared: &Shared) {
    let now = operit_host_api::TimeUtils::currentTimeMillis();
    let retentionMs = shared.config.taskRetentionMinutes as i64 * 60_000;
    let Ok(mut tasks) = shared.tasks.lock() else { return };
    let Ok(mut order) = shared.taskOrder.lock() else { return };
    // Drop finished tasks past retention.
    let expired: Vec<String> = tasks
        .values()
        .filter(|task| {
            task.state.is_final()
                && task.finishedAtMs.map(|finished| now - finished > retentionMs).unwrap_or(false)
        })
        .map(|task| task.id.clone())
        .collect();
    for id in expired {
        tasks.remove(&id);
    }
    // Evict oldest finished tasks beyond the cap. Running tasks stay.
    while tasks.len() > shared.config.maxTasks.max(1) as usize {
        let Some(oldest) = order.iter().find(|id| {
            tasks.get(*id).map(|task| task.state.is_final()).unwrap_or(true)
        }).cloned() else {
            break;
        };
        tasks.remove(&oldest);
        order.retain(|id| id != &oldest);
    }
    order.retain(|id| tasks.contains_key(id));
}

/// Builds turns from stored context history plus the new user text,
/// calls the model with the configured timeout, and stores the exchange.
async fn reply_with_context(
    shared: &Shared,
    contextId: &str,
    text: &str,
    systemOverride: Option<&str>,
) -> Result<String, String> {
    let config = &shared.config;
    let mut turns: Vec<PromptTurn> = Vec::new();
    let system = systemOverride
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| config.systemPrompt.clone());
    if !system.is_empty() {
        turns.push(PromptTurn::new(PromptTurnKind::SYSTEM, system));
    }
    if config.historyTurns > 0 {
        if let Ok(contexts) = shared.contexts.lock() {
            if let Some(history) = contexts.get(contextId) {
                turns.extend(history.iter().cloned());
            }
        }
    }
    turns.push(PromptTurn::new(PromptTurnKind::USER, text.to_string()));
    let reply = call_model(shared, turns).await?;
    if config.historyTurns > 0 {
        if let Ok(mut contexts) = shared.contexts.lock() {
            let history = contexts.entry(contextId.to_string()).or_default();
            history.push(PromptTurn::new(PromptTurnKind::USER, text.to_string()));
            history.push(PromptTurn::new(PromptTurnKind::ASSISTANT, reply.clone()));
            let max = config.historyTurns as usize;
            if history.len() > max {
                let excess = history.len() - max;
                history.drain(0..excess);
            }
        }
    }
    Ok(reply)
}

async fn call_model(shared: &Shared, turns: Vec<PromptTurn>) -> Result<String, String> {
    let config = &shared.config;
    let timeout = std::time::Duration::from_secs(config.requestTimeoutSeconds.max(1) as u64);
    match tokio::time::timeout(
        timeout,
        shared
            .backend
            .reply(turns, config.enableThinking, config.recordTokenUsage),
    )
    .await
    {
        Ok(Ok(reply)) => {
            let reply = reply.trim().to_string();
            if reply.is_empty() {
                Err("The chat model returned an empty reply.".to_string())
            } else {
                Ok(reply)
            }
        }
        Ok(Err(error)) => Err(error),
        Err(_) => Err(format!(
            "The chat model did not reply within {} seconds.",
            config.requestTimeoutSeconds
        )),
    }
}

fn messages_to_turns(payload: &Value) -> Result<Vec<PromptTurn>, String> {
    let messages = payload["messages"]
        .as_array()
        .ok_or("messages must be an array of {role, content}.")?;
    let mut turns = Vec::new();
    for message in messages {
        let role = message["role"].as_str().unwrap_or("user");
        let content = match &message["content"] {
            Value::String(text) => text.clone(),
            Value::Array(parts) => {
                let mut texts = Vec::new();
                for part in parts {
                    if let Some(text) = part["text"].as_str() {
                        texts.push(text.to_string());
                    } else {
                        return Err(
                            "Only text content parts are supported.".to_string()
                        );
                    }
                }
                texts.join("\n")
            }
            _ => return Err("Each message needs text content.".to_string()),
        };
        if content.trim().is_empty() {
            continue;
        }
        let kind = match role {
            "system" => PromptTurnKind::SYSTEM,
            "assistant" => PromptTurnKind::ASSISTANT,
            _ => PromptTurnKind::USER,
        };
        turns.push(PromptTurn::new(kind, content));
    }
    if turns.is_empty() {
        return Err("At least one non-empty message is required.".to_string());
    }
    Ok(turns)
}

async fn external_chat(shared: &Shared, payload: &Value) -> Result<Value, (u16, String)> {
    let contextId = payload["contextId"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let reply = if payload.get("messages").is_some() {
        // Full message list is stateless: the caller owns the history.
        let mut turns = messages_to_turns(payload).map_err(|e| (400, e))?;
        if !shared.config.systemPrompt.is_empty()
            && !turns.iter().any(|t| t.kind == PromptTurnKind::SYSTEM)
        {
            turns.insert(
                0,
                PromptTurn::new(PromptTurnKind::SYSTEM, shared.config.systemPrompt.clone()),
            );
        }
        call_model(shared, turns).await.map_err(|e| (502, e))?
    } else {
        let text = payload["message"]
            .as_str()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .ok_or((400, "Send {\"message\": \"...\"} or {\"messages\": [...]}.".to_string()))?;
        reply_with_context(
            shared,
            &contextId,
            &text,
            payload["systemPrompt"].as_str(),
        )
        .await
        .map_err(|e| (502, e))?
    };
    Ok(json!({
        "reply": reply,
        "contextId": contextId,
        "agentName": shared.config.agentName,
    }))
}

async fn openai_chat(shared: &Shared, payload: &Value) -> Result<Value, (u16, String)> {
    if payload["stream"].as_bool() == Some(true) {
        return Err((
            400,
            "Streaming is not implemented. Send stream: false.".to_string(),
        ));
    }
    let mut turns = messages_to_turns(payload).map_err(|e| (400, e))?;
    if !shared.config.systemPrompt.is_empty()
        && !turns.iter().any(|t| t.kind == PromptTurnKind::SYSTEM)
    {
        turns.insert(
            0,
            PromptTurn::new(PromptTurnKind::SYSTEM, shared.config.systemPrompt.clone()),
        );
    }
    let reply = call_model(shared, turns).await.map_err(|e| (502, e))?;
    let model = payload["model"]
        .as_str()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("operit-3")
        .to_string();
    Ok(json!({
        "id": format!("chatcmpl-{}", uuid::Uuid::new_v4().simple()),
        "object": "chat.completion",
        "created": operit_host_api::TimeUtils::currentTimeMillis() / 1000,
        "model": model,
        "choices": [{
            "index": 0,
            "message": { "role": "assistant", "content": reply },
            "finish_reason": "stop",
        }],
        "usage": Value::Null,
    }))
}

fn unauthorized(shared: &Shared, origin: Option<&str>) -> ServerResponse {
    let mut response = json_response(
        shared,
        origin,
        401,
        json!({"error": "Unauthorized. Send Authorization: Bearer <token> with the token from External HTTP Chat settings."}),
    );
    response.headers_mut().insert(
        http::header::WWW_AUTHENTICATE,
        http::HeaderValue::from_static("Bearer"),
    );
    response
}

fn json_response(shared: &Shared, origin: Option<&str>, status: u16, value: Value) -> ServerResponse {
    respond(
        shared,
        origin,
        status,
        "application/json; charset=utf-8",
        serde_json::to_vec(&value).unwrap_or_default(),
    )
}

fn respond(
    shared: &Shared,
    origin: Option<&str>,
    status: u16,
    contentType: &str,
    body: Vec<u8>,
) -> ServerResponse {
    let mut response = ServerResponse::new(
        Full::new(Bytes::from(body))
            .map_err(|never| match never {})
            .boxed_unsync(),
    );
    *response.status_mut() =
        http::StatusCode::from_u16(status).unwrap_or(http::StatusCode::INTERNAL_SERVER_ERROR);
    if let Ok(value) = http::HeaderValue::from_str(contentType) {
        response.headers_mut().insert(http::header::CONTENT_TYPE, value);
    }
    response.headers_mut().insert(
        http::header::CACHE_CONTROL,
        http::HeaderValue::from_static("no-store"),
    );
    if shared.config.corsEnabled {
        if let Some(allowed) = cors_origin(&shared.config, origin) {
            if let Ok(value) = http::HeaderValue::from_str(&allowed) {
                response
                    .headers_mut()
                    .insert(http::header::ACCESS_CONTROL_ALLOW_ORIGIN, value);
            }
            response.headers_mut().insert(
                http::header::ACCESS_CONTROL_ALLOW_METHODS,
                http::HeaderValue::from_static("GET, POST, OPTIONS"),
            );
            response.headers_mut().insert(
                http::header::ACCESS_CONTROL_ALLOW_HEADERS,
                http::HeaderValue::from_static("Authorization, Content-Type, X-API-Key"),
            );
        }
    }
    response
}

fn cors_origin(config: &ExternalHttpApiConfig, origin: Option<&str>) -> Option<String> {
    let allowed: Vec<&str> = config
        .corsAllowedOrigins
        .split(',')
        .map(|o| o.trim())
        .filter(|o| !o.is_empty())
        .collect();
    if allowed.contains(&"*") {
        // Echo the request origin when present so credentialed browser
        // calls work; otherwise the wildcard itself.
        return Some(origin.map(|o| o.to_string()).unwrap_or_else(|| "*".to_string()));
    }
    origin
        .filter(|origin| allowed.contains(origin))
        .map(|origin| origin.to_string())
}

fn iso_from_ms(ms: i64) -> String {
    chrono::DateTime::from_timestamp_millis(ms)
        .map(|time| time.to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
        .unwrap_or_default()
}

fn web_page(config: &ExternalHttpApiConfig) -> String {
    // The token is typed by the visitor and kept in sessionStorage only.
    // It is never embedded in the page.
    format!(
        r#"<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{name} - External HTTP Chat</title>
<style>
body {{ font-family: system-ui, sans-serif; margin: 0; background: #000; color: #fff; }}
main {{ max-width: 760px; margin: 0 auto; padding: 16px; }}
h1 {{ font-size: 20px; }} h1 span {{ color: #f00; }}
#log {{ display: flex; flex-direction: column; gap: 10px; margin: 16px 0; }}
.msg {{ padding: 10px 12px; border: 1px solid #333; border-radius: 12px; white-space: pre-wrap; word-break: break-word; }}
.user {{ align-self: flex-end; border-color: #f00; }}
.agent {{ align-self: flex-start; }}
form {{ display: flex; gap: 8px; }}
input, textarea, button {{ background: #111; color: #fff; border: 1px solid #444; border-radius: 10px; padding: 10px; font: inherit; }}
textarea {{ flex: 1; min-height: 44px; }}
button {{ border-color: #f00; cursor: pointer; }}
.small {{ color: #aaa; font-size: 13px; }}
</style>
</head>
<body>
<main>
<h1>{name} <span>External HTTP Chat</span></h1>
<p class="small">Replies come from the chat model configured in Operit 3 on this device. History for this page session is kept on the device while the server runs.</p>
<label class="small">Bearer token (from External HTTP Chat settings)
<input id="token" type="password" autocomplete="off" style="width:100%;box-sizing:border-box;margin-top:6px">
</label>
<div id="log"></div>
<form id="form">
<textarea id="input" placeholder="Message" required></textarea>
<button type="submit">Send</button>
</form>
<p class="small" id="status"></p>
</main>
<script>
const log = document.getElementById('log');
const status = document.getElementById('status');
const tokenInput = document.getElementById('token');
tokenInput.value = sessionStorage.getItem('operitToken') || '';
let contextId = sessionStorage.getItem('operitContext') || '';
function add(text, cls) {{
  const div = document.createElement('div');
  div.className = 'msg ' + cls;
  div.textContent = text;
  log.appendChild(div);
  div.scrollIntoView();
}}
document.getElementById('form').addEventListener('submit', async (event) => {{
  event.preventDefault();
  const input = document.getElementById('input');
  const message = input.value.trim();
  if (!message) return;
  input.value = '';
  add(message, 'user');
  status.textContent = 'Waiting for reply...';
  sessionStorage.setItem('operitToken', tokenInput.value);
  try {{
    const headers = {{ 'Content-Type': 'application/json' }};
    if (tokenInput.value) headers['Authorization'] = 'Bearer ' + tokenInput.value;
    const response = await fetch('/api/chat', {{
      method: 'POST',
      headers,
      body: JSON.stringify({{ message, contextId: contextId || undefined }}),
    }});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || ('HTTP ' + response.status));
    contextId = data.contextId || contextId;
    sessionStorage.setItem('operitContext', contextId);
    add(data.reply, 'agent');
    status.textContent = '';
  }} catch (error) {{
    status.textContent = String(error.message || error);
  }}
}});
</script>
</body>
</html>"#,
        name = html_escape(&config.agentName)
    )
}

fn html_escape(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

#[cfg(test)]
mod tests {
    use super::*;

    struct FakeBackend;
    impl ExternalChatBackend for FakeBackend {
        fn reply<'a>(
            &'a self,
            turns: Vec<PromptTurn>,
            _enableThinking: bool,
            _recordTokenUsage: bool,
        ) -> BoxFuture<'a, Result<String, String>> {
            Box::pin(async move {
                let last = turns
                    .iter()
                    .rev()
                    .find(|t| t.kind == PromptTurnKind::USER)
                    .map(|t| t.content.clone())
                    .unwrap_or_default();
                Ok(format!("echo: {last} ({} turns)", turns.len()))
            })
        }
    }

    fn shared(config: ExternalHttpApiConfig) -> Arc<Shared> {
        Arc::new(Shared {
            config,
            backend: Arc::new(FakeBackend),
            scheduler: None,
            tasks: Mutex::new(HashMap::new()),
            taskOrder: Mutex::new(VecDeque::new()),
            contexts: Mutex::new(HashMap::new()),
            requestCount: Mutex::new(0),
        })
    }

    fn config() -> ExternalHttpApiConfig {
        ExternalHttpApiConfig {
            enabled: true,
            bearerToken: "test-token-123".to_string(),
            ..Default::default()
        }
    }

    fn request(method: &str, path: &str, token: Option<&str>, body: &str) -> ServerRequest {
        let mut builder = http::Request::builder()
            .method(method)
            .uri(path)
            .header(http::header::HOST, "192.168.1.50:8765");
        if let Some(token) = token {
            builder = builder.header(http::header::AUTHORIZATION, format!("Bearer {token}"));
        }
        builder
            .body(
                Full::new(Bytes::from(body.to_string()))
                    .map_err(|never| match never {})
                    .boxed_unsync(),
            )
            .unwrap()
    }

    async fn body_json(response: ServerResponse) -> (u16, Value) {
        let status = response.status().as_u16();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
    }

    #[tokio::test]
    async fn agent_card_is_public_and_has_no_token() {
        let shared = shared(config());
        let (status, card) = body_json(
            handle(shared, request("GET", "/.well-known/agent-card.json", None, "")).await,
        )
        .await;
        assert_eq!(status, 200);
        assert_eq!(card["name"], "Operit 3");
        assert_eq!(card["url"], "http://192.168.1.50:8765/a2a");
        assert_eq!(card["capabilities"]["streaming"], false);
        assert!(!card.to_string().contains("test-token-123"));
    }

    #[tokio::test]
    async fn a2a_send_blocking_then_tasks_get() {
        let shared = shared(config());
        let payload = json!({
            "jsonrpc": "2.0", "id": 1, "method": "message/send",
            "params": { "message": {
                "role": "user",
                "parts": [{ "kind": "text", "text": "hello a2a" }],
                "messageId": "m1", "contextId": "ctx-1"
            }, "configuration": { "blocking": true } }
        });
        let (status, value) = body_json(
            handle(
                shared.clone(),
                request("POST", "/a2a", Some("test-token-123"), &payload.to_string()),
            )
            .await,
        )
        .await;
        assert_eq!(status, 200);
        let task = &value["result"];
        assert_eq!(task["status"]["state"], "completed");
        assert_eq!(task["contextId"], "ctx-1");
        assert!(task["artifacts"][0]["parts"][0]["text"]
            .as_str()
            .unwrap()
            .contains("echo: hello a2a"));
        let taskId = task["id"].as_str().unwrap().to_string();

        let payload = json!({
            "jsonrpc": "2.0", "id": 2, "method": "tasks/get",
            "params": { "id": taskId }
        });
        let (_, value) = body_json(
            handle(
                shared,
                request("POST", "/a2a", Some("test-token-123"), &payload.to_string()),
            )
            .await,
        )
        .await;
        assert_eq!(value["result"]["status"]["state"], "completed");
        assert_eq!(value["result"]["history"].as_array().unwrap().len(), 2);
    }

    #[tokio::test]
    async fn a2a_modern_names_and_non_blocking() {
        let shared = shared(config());
        let payload = json!({
            "jsonrpc": "2.0", "id": "x", "method": "SendMessage",
            "params": { "message": {
                "role": "ROLE_USER",
                "parts": [{ "text": "modern hello" }],
                "messageId": "m2"
            }, "configuration": { "returnImmediately": true } }
        });
        let (_, value) = body_json(
            handle(
                shared.clone(),
                request("POST", "/", Some("test-token-123"), &payload.to_string()),
            )
            .await,
        )
        .await;
        // No scheduler in tests, so the task already finished inline.
        assert_eq!(value["result"]["status"]["state"], "completed");
        let payload = json!({
            "jsonrpc": "2.0", "id": "y", "method": "message/stream", "params": {}
        });
        let (_, value) = body_json(
            handle(
                shared,
                request("POST", "/a2a", Some("test-token-123"), &payload.to_string()),
            )
            .await,
        )
        .await;
        assert_eq!(value["error"]["code"], -32601);
    }

    #[tokio::test]
    async fn unauthorized_and_wrong_token_rejected() {
        let shared = shared(config());
        let (status, _) = body_json(
            handle(
                shared.clone(),
                request("POST", "/api/chat", None, r#"{"message":"hi"}"#),
            )
            .await,
        )
        .await;
        assert_eq!(status, 401);
        let (status, _) = body_json(
            handle(
                shared,
                request("POST", "/api/chat", Some("wrong-token"), r#"{"message":"hi"}"#),
            )
            .await,
        )
        .await;
        assert_eq!(status, 401);
    }

    #[tokio::test]
    async fn external_chat_keeps_context_history() {
        let shared = shared(config());
        let (_, first) = body_json(
            handle(
                shared.clone(),
                request(
                    "POST",
                    "/api/chat",
                    Some("test-token-123"),
                    r#"{"message":"first","contextId":"c1"}"#,
                ),
            )
            .await,
        )
        .await;
        assert!(first["reply"].as_str().unwrap().contains("(1 turns)"));
        let (_, second) = body_json(
            handle(
                shared,
                request(
                    "POST",
                    "/api/chat",
                    Some("test-token-123"),
                    r#"{"message":"second","contextId":"c1"}"#,
                ),
            )
            .await,
        )
        .await;
        // user + assistant + user = 3 turns on the second call.
        assert!(second["reply"].as_str().unwrap().contains("(3 turns)"));
    }

    #[tokio::test]
    async fn openai_subset_and_stream_rejected() {
        let shared = shared(config());
        let (status, value) = body_json(
            handle(
                shared.clone(),
                request(
                    "POST",
                    "/v1/chat/completions",
                    Some("test-token-123"),
                    r#"{"model":"operit-3","messages":[{"role":"user","content":"hi there"}]}"#,
                ),
            )
            .await,
        )
        .await;
        assert_eq!(status, 200);
        assert!(value["choices"][0]["message"]["content"]
            .as_str()
            .unwrap()
            .contains("echo: hi there"));
        let (status, _) = body_json(
            handle(
                shared,
                request(
                    "POST",
                    "/v1/chat/completions",
                    Some("test-token-123"),
                    r#"{"stream":true,"messages":[{"role":"user","content":"hi"}]}"#,
                ),
            )
            .await,
        )
        .await;
        assert_eq!(status, 400);
    }

    #[tokio::test]
    async fn disabled_surfaces_return_404() {
        let mut cfg = config();
        cfg.a2aEnabled = false;
        cfg.externalChatEnabled = false;
        let shared = shared(cfg);
        let (status, _) = body_json(
            handle(shared.clone(), request("GET", "/.well-known/agent-card.json", None, "")).await,
        )
        .await;
        assert_eq!(status, 404);
        let (status, _) = body_json(
            handle(
                shared,
                request("POST", "/api/chat", Some("test-token-123"), r#"{"message":"hi"}"#),
            )
            .await,
        )
        .await;
        assert_eq!(status, 404);
    }

    #[tokio::test]
    async fn cors_preflight_only_when_enabled() {
        let sharedOff = shared(config());
        let response = handle(sharedOff, request("OPTIONS", "/api/chat", None, "")).await;
        assert_eq!(response.status().as_u16(), 405);
        let mut cfg = config();
        cfg.corsEnabled = true;
        let shared = shared(cfg);
        let mut req = request("OPTIONS", "/api/chat", None, "");
        req.headers_mut().insert(
            http::header::ORIGIN,
            http::HeaderValue::from_static("https://example.com"),
        );
        let response = handle(shared, req).await;
        assert_eq!(response.status().as_u16(), 204);
        assert_eq!(
            response
                .headers()
                .get(http::header::ACCESS_CONTROL_ALLOW_ORIGIN)
                .unwrap(),
            "https://example.com"
        );
    }

    #[tokio::test]
    async fn cancel_marks_task_and_unknown_task_errors() {
        let shared = shared(config());
        let payload = json!({
            "jsonrpc": "2.0", "id": 1, "method": "tasks/cancel",
            "params": { "id": "missing" }
        });
        let (_, value) = body_json(
            handle(
                shared,
                request("POST", "/a2a", Some("test-token-123"), &payload.to_string()),
            )
            .await,
        )
        .await;
        assert_eq!(value["error"]["code"], -32001);
    }

    #[test]
    fn urls_use_placeholder_for_wildcard_bind() {
        let urls = server_urls(&config());
        assert_eq!(
            urls["agentCardUrl"],
            "http://<device-ip>:8765/.well-known/agent-card.json"
        );
        let mut cfg = config();
        cfg.publicBaseUrl = "https://agent.example.com".to_string();
        assert_eq!(server_urls(&cfg)["a2aUrl"], "https://agent.example.com/a2a");
    }
}
