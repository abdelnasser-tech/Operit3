//! Local AI servers: Ollama, LM Studio, llama.cpp server, LocalAI, GPT4All,
//! KoboldCpp, Jan, and Text Generation WebUI.
//!
//! This module owns the protocol facts for talking to a model server that runs
//! on the user's own machine or LAN, without owning any network transport:
//!
//! * normalizing a user-typed server address into a base URL,
//! * building OpenAI-compatible (`/v1/chat/completions`) and native Ollama
//!   (`/api/chat`) chat request bodies, including the Ollama `options`
//!   (`num_ctx`, `num_thread`, `num_gpu`) that llama.cpp-style servers take,
//! * building Ollama pull / delete / show requests,
//! * parsing Ollama `/api/tags` and OpenAI-compatible `/v1/models` listings,
//! * parsing one streamed line from either protocol,
//! * estimating VRAM (the "can I run it locally" check) from a model name,
//!   quantization, and context size,
//! * turning transport and HTTP failures into plain-language errors that say
//!   the server is unreachable instead of crashing the chat.
//!
//! The provider (`OllamaProvider`) owns the HTTP calls and delegates every
//! pure decision here, so all of this is unit-testable without a server.

use serde_json::{json, Value};

/// A local server product, identified by its well-known default port.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LocalServerKind {
    Ollama,
    LmStudio,
    LlamaCpp,
    LocalAi,
    Gpt4All,
    KoboldCpp,
    Jan,
    TextGen,
    GenericOpenAi,
}

impl LocalServerKind {
    /// Parses a kind from its stable id (`"ollama"`, `"lmstudio"`, ...).
    pub fn from_id(id: &str) -> Option<Self> {
        match id.trim().to_ascii_lowercase().as_str() {
            "ollama" => Some(Self::Ollama),
            "lmstudio" | "lm-studio" | "lm_studio" => Some(Self::LmStudio),
            "llamacpp" | "llama.cpp" | "llama-cpp" | "llama_cpp" => Some(Self::LlamaCpp),
            "localai" | "local-ai" | "local_ai" => Some(Self::LocalAi),
            "gpt4all" | "gpt4-all" => Some(Self::Gpt4All),
            "koboldcpp" | "kobold-cpp" => Some(Self::KoboldCpp),
            "jan" => Some(Self::Jan),
            "textgen" | "text-generation-webui" | "oobabooga" => Some(Self::TextGen),
            "generic" | "openai-local" | "openai_local" | "openai" => {
                Some(Self::GenericOpenAi)
            }
            _ => None,
        }
    }

    /// Maps a configured provider type to the local server behind it, if any.
    pub fn from_provider_type(
        provider_type: &operit_model::ModelConfigData::ApiProviderType,
    ) -> Option<Self> {
        use operit_model::ModelConfigData::ApiProviderType;
        match provider_type {
            ApiProviderType::OLLAMA => Some(Self::Ollama),
            ApiProviderType::LMSTUDIO => Some(Self::LmStudio),
            ApiProviderType::OPENAI_LOCAL => Some(Self::GenericOpenAi),
            _ => None,
        }
    }

    /// Stable id used by settings screens and logs.
    pub fn id(self) -> &'static str {
        match self {
            Self::Ollama => "ollama",
            Self::LmStudio => "lmstudio",
            Self::LlamaCpp => "llamacpp",
            Self::LocalAi => "localai",
            Self::Gpt4All => "gpt4all",
            Self::KoboldCpp => "koboldcpp",
            Self::Jan => "jan",
            Self::TextGen => "textgen",
            Self::GenericOpenAi => "openai-local",
        }
    }

    /// Display name shown in settings and the model picker.
    pub fn display_name(self) -> &'static str {
        match self {
            Self::Ollama => "Ollama",
            Self::LmStudio => "LM Studio",
            Self::LlamaCpp => "llama.cpp server",
            Self::LocalAi => "LocalAI",
            Self::Gpt4All => "GPT4All",
            Self::KoboldCpp => "KoboldCpp",
            Self::Jan => "Jan",
            Self::TextGen => "Text Generation WebUI",
            Self::GenericOpenAi => "OpenAI-compatible local server",
        }
    }

    /// Well-known default port for the server's HTTP API.
    pub fn default_port(self) -> u16 {
        match self {
            Self::Ollama => 11434,
            Self::LmStudio => 1234,
            Self::LlamaCpp => 8080,
            Self::LocalAi => 8080,
            Self::Gpt4All => 4891,
            Self::KoboldCpp => 5001,
            Self::Jan => 1337,
            Self::TextGen => 5000,
            Self::GenericOpenAi => 8000,
        }
    }

    /// Default base URL when the user has not typed an address yet.
    pub fn default_base_url(self) -> String {
        format!("http://localhost:{}", self.default_port())
    }

    /// Whether this server speaks the native Ollama API (`/api/tags`, `/api/pull`).
    pub fn has_native_ollama_api(self) -> bool {
        matches!(self, Self::Ollama)
    }
}

/// Runtime options a llama.cpp-style server takes per request.
///
/// These are server options, not model parameters: they control how the local
/// server loads and runs the model, and they travel inside the Ollama native
/// `options` object (or the equivalent OpenAI-compatible request).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct LocalServerOptions {
    /// Context window in tokens (`num_ctx`); `None` leaves the server default.
    pub context_size: Option<u32>,
    /// CPU threads (`num_thread`); `None` leaves the server default.
    pub threads: Option<u32>,
    /// GPU layers to offload (`num_gpu`); `None` leaves the server default.
    /// `-1` asks the server to offload every layer it can.
    pub gpu_layers: Option<i32>,
}

impl LocalServerOptions {
    /// True when no option is set, so no `options` object is sent at all.
    pub fn is_empty(self) -> bool {
        self.context_size.is_none() && self.threads.is_none() && self.gpu_layers.is_none()
    }
}

/// Everything needed to talk to one local server about one model.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LocalServerConfig {
    pub kind: LocalServerKind,
    /// User-typed server address; normalized on use (see [`Self::base_url`]).
    pub base_url: String,
    pub model: String,
    pub options: LocalServerOptions,
    /// HTTP timeout in seconds for one request (default 120).
    pub timeout_secs: u32,
    /// When true, list the server's models on connect instead of trusting the
    /// configured model name.
    pub auto_discover: bool,
}

impl LocalServerConfig {
    /// Default timeout in seconds for a local chat request.
    pub const DEFAULT_TIMEOUT_SECS: u32 = 120;

    pub fn new(kind: LocalServerKind, base_url: impl Into<String>, model: impl Into<String>) -> Self {
        Self {
            kind,
            base_url: base_url.into(),
            model: model.into(),
            options: LocalServerOptions::default(),
            timeout_secs: Self::DEFAULT_TIMEOUT_SECS,
            auto_discover: true,
        }
    }

    /// Derives the server base URL from a full chat-completions endpoint such
    /// as `http://localhost:11434/v1/chat/completions`.
    pub fn from_chat_endpoint(
        kind: LocalServerKind,
        chat_endpoint: &str,
        model: impl Into<String>,
    ) -> Self {
        Self::new(kind, normalize_base_url(chat_endpoint), model)
    }

    /// Normalized base URL: scheme added when missing, trailing slash and any
    /// API path suffix (`/v1/chat/completions`, `/v1`, `/api/chat`, ...) removed.
    pub fn base_url(&self) -> String {
        normalize_base_url(&self.base_url)
    }

    /// OpenAI-compatible chat endpoint (`POST /v1/chat/completions`).
    pub fn chat_completions_url(&self) -> String {
        format!("{}/v1/chat/completions", self.base_url())
    }

    /// OpenAI-compatible model list (`GET /v1/models`).
    pub fn models_url(&self) -> String {
        format!("{}/v1/models", self.base_url())
    }

    /// Ollama native model list (`GET /api/tags`).
    pub fn ollama_tags_url(&self) -> String {
        format!("{}/api/tags", self.base_url())
    }

    /// Ollama native version probe (`GET /api/version`).
    pub fn ollama_version_url(&self) -> String {
        format!("{}/api/version", self.base_url())
    }

    /// Ollama native chat endpoint (`POST /api/chat`).
    pub fn ollama_chat_url(&self) -> String {
        format!("{}/api/chat", self.base_url())
    }

    /// Ollama native pull endpoint (`POST /api/pull`).
    pub fn ollama_pull_url(&self) -> String {
        format!("{}/api/pull", self.base_url())
    }

    /// Ollama native delete endpoint (`DELETE /api/delete`).
    pub fn ollama_delete_url(&self) -> String {
        format!("{}/api/delete", self.base_url())
    }

    /// Ollama native show endpoint (`POST /api/show`).
    pub fn ollama_show_url(&self) -> String {
        format!("{}/api/show", self.base_url())
    }
}

/// Normalizes a user-typed server address to a bare base URL.
///
/// Accepts a bare host (`localhost:11434`), a host without a scheme
/// (`192.168.1.10:1234`), a full base URL, or a full API endpoint
/// (`http://localhost:11434/v1/chat/completions`), and always returns the
/// scheme + host + port with no path. An unparseable value is returned
/// trimmed, so the caller can still report it instead of crashing.
pub fn normalize_base_url(raw: &str) -> String {
    let mut url = raw.trim().to_string();
    if url.is_empty() {
        return url;
    }
    // Strip a trailing `#` escape hatch, matching the endpoint completer.
    url = url.trim_end_matches('#').trim_end().to_string();
    // Strip API path suffixes, longest first, so a chat endpoint collapses
    // to its server and a versioned base keeps working.
    for suffix in [
        "/v1/chat/completions",
        "/v1/completions",
        "/v1/models",
        "/v1/responses",
        "/v1/messages",
        "/api/chat",
        "/api/tags",
        "/api/version",
        "/api/pull",
        "/api/delete",
        "/api/show",
        "/v1",
        "/api",
    ] {
        if let Some(stripped) = url
            .trim_end_matches('/')
            .strip_suffix(suffix)
            .filter(|stripped| !stripped.is_empty())
        {
            url = stripped.to_string();
            break;
        }
    }
    url = url.trim_end_matches('/').to_string();
    if !url.contains("://") {
        url = format!("http://{url}");
    }
    url
}

/// Builds an OpenAI-compatible chat request body for a local server.
///
/// LM Studio, llama.cpp server, LocalAI, GPT4All, Jan, TextGen, and Ollama's
/// own `/v1` endpoint all accept this shape. `messages` is the already-built
/// `[{role, content}]` array.
pub fn build_openai_chat_body(config: &LocalServerConfig, messages: &Value, stream: bool) -> Value {
    json!({
        "model": config.model,
        "messages": messages,
        "stream": stream,
    })
}

/// Builds a native Ollama `/api/chat` request body, including the server
/// `options` (`num_ctx`, `num_thread`, `num_gpu`) when any are configured.
pub fn build_ollama_chat_body(config: &LocalServerConfig, messages: &Value, stream: bool) -> Value {
    let mut body = json!({
        "model": config.model,
        "messages": messages,
        "stream": stream,
        "keep_alive": "5m",
    });
    if !config.options.is_empty() {
        let mut options = serde_json::Map::new();
        if let Some(context_size) = config.options.context_size {
            options.insert("num_ctx".to_string(), json!(context_size));
        }
        if let Some(threads) = config.options.threads {
            options.insert("num_thread".to_string(), json!(threads));
        }
        if let Some(gpu_layers) = config.options.gpu_layers {
            options.insert("num_gpu".to_string(), json!(gpu_layers));
        }
        body["options"] = Value::Object(options);
    }
    body
}

/// Builds an Ollama `/api/pull` request body (`stream: false` waits for the
/// whole download instead of emitting progress lines).
pub fn build_pull_body(model: &str, stream: bool) -> Value {
    json!({"name": model, "stream": stream})
}

/// Builds an Ollama `/api/delete` request body.
pub fn build_delete_body(model: &str) -> Value {
    json!({"name": model})
}

/// Builds an Ollama `/api/show` request body.
pub fn build_show_body(model: &str) -> Value {
    json!({"name": model})
}

/// One model as a local server lists it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct LocalServerModel {
    pub name: String,
    /// On-disk size in bytes, when the server reports it (Ollama `/api/tags`).
    pub size_bytes: Option<u64>,
    /// Parameter size as reported, e.g. `"8.0B"`.
    pub parameter_size: Option<String>,
    /// Quantization as reported, e.g. `"Q4_K_M"`.
    pub quantization: Option<String>,
    /// Model family as reported, e.g. `"llama"`.
    pub family: Option<String>,
    /// Last modified timestamp as reported, e.g. `"2026-01-05T12:00:00Z"`.
    pub modified_at: Option<String>,
}

impl LocalServerModel {
    /// Size in GiB, when the server reported a size.
    pub fn size_gib(&self) -> Option<f64> {
        self.size_bytes.map(|size| size as f64 / 1_073_741_824.0)
    }
}

/// Parses an Ollama `/api/tags` response (`{"models": [...]}`).
///
/// Entries without a name are skipped; every other field is optional, so a
/// server that omits `details` still yields a usable name list.
pub fn parse_ollama_tags(response: &Value) -> Vec<LocalServerModel> {
    let Some(models) = response.get("models").and_then(Value::as_array) else {
        return Vec::new();
    };
    models
        .iter()
        .filter_map(|item| {
            let name = item.get("name")?.as_str()?.trim();
            if name.is_empty() {
                return None;
            }
            let details = item.get("details");
            Some(LocalServerModel {
                name: name.to_string(),
                size_bytes: item.get("size").and_then(Value::as_u64),
                parameter_size: details
                    .and_then(|details| details.get("parameter_size"))
                    .and_then(Value::as_str)
                    .map(str::to_string),
                quantization: details
                    .and_then(|details| details.get("quantization_level"))
                    .and_then(Value::as_str)
                    .map(str::to_string),
                family: details
                    .and_then(|details| details.get("family"))
                    .and_then(Value::as_str)
                    .map(str::to_string),
                modified_at: item
                    .get("modified_at")
                    .and_then(Value::as_str)
                    .map(str::to_string),
            })
        })
        .collect()
}

/// Parses an OpenAI-compatible `/v1/models` response (`{"data": [{"id": ...}]}`).
///
/// Order is preserved and duplicate ids are dropped, so a server that lists
/// the same model twice does not show it twice.
pub fn parse_openai_models(response: &Value) -> Vec<String> {
    let Some(models) = response.get("data").and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut seen = std::collections::HashSet::new();
    models
        .iter()
        .filter_map(|item| item.get("id")?.as_str())
        .map(str::trim)
        .filter(|id| !id.is_empty() && seen.insert(id.to_string()))
        .map(str::to_string)
        .collect()
}

/// Parses one Ollama `/api/chat` streamed line into its text delta.
///
/// Returns `None` for the terminal `{"done": true}` line, for keep-alive
/// empty lines, and for lines that are not JSON.
pub fn parse_ollama_chat_line(line: &str) -> Option<String> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }
    let value: Value = serde_json::from_str(trimmed).ok()?;
    if value.get("done").and_then(Value::as_bool) == Some(true) {
        return None;
    }
    let content = value
        .get("message")?
        .get("content")?
        .as_str()?;
    if content.is_empty() {
        None
    } else {
        Some(content.to_string())
    }
}

/// Parses one OpenAI-compatible SSE line (`data: {...}`) into its text delta.
///
/// Returns `None` for `[DONE]`, for SSE comments and empty lines, and for
/// lines that are not JSON.
pub fn parse_openai_sse_line(line: &str) -> Option<String> {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.starts_with(':') {
        return None;
    }
    let data = trimmed.strip_prefix("data:")?.trim();
    if data == "[DONE]" {
        return None;
    }
    let value: Value = serde_json::from_str(data).ok()?;
    let delta = value
        .get("choices")?
        .as_array()?
        .first()?
        .get("delta")
        .or_else(|| value.get("choices")?.as_array()?.first()?.get("message"))?;
    let content = delta.get("content")?.as_str()?;
    if content.is_empty() {
        None
    } else {
        Some(content.to_string())
    }
}

/// Reads the Ollama version from a `/api/version` response (`{"version": ...}`).
pub fn parse_ollama_version(response: &Value) -> Option<String> {
    response
        .get("version")
        .and_then(Value::as_str)
        .map(str::to_string)
}

/// Plain-language error for a server that cannot be reached at all.
///
/// Never includes a stack trace or a raw transport error; it tells the user
/// what to start and what address was tried.
pub fn unreachable_message(base_url: &str) -> String {
    format!(
        "Local server at {base_url} is unreachable. Start the local server \
         (for example Ollama or LM Studio) and check the server URL, then try again."
    )
}

/// Plain-language error for a local server HTTP failure.
pub fn http_error_message(status: u16, body: &str, model: Option<&str>) -> String {
    let body = body.trim();
    let body = if body.chars().count() > 300 {
        let truncated: String = body.chars().take(300).collect();
        format!("{truncated}...")
    } else {
        body.to_string()
    };
    match status {
        404 if model.is_some_and(|model| !model.is_empty()) => format!(
            "Model '{}' is not on the local server (HTTP 404). Pull or download it on the server first, then try again.",
            model.unwrap_or_default()
        ),
        401 | 403 => format!(
            "Local server refused the request (HTTP {status}). Check the server URL and whether the server needs an API key."
        ),
        _ if body.is_empty() => format!("Local server request failed (HTTP {status})."),
        _ => format!("Local server request failed (HTTP {status}): {body}"),
    }
}

// ---------------------------------------------------------------------------
// VRAM estimate ("can I run it locally")
//
// Weights dominate: parameters x bytes per parameter for the quantization.
// The KV cache is 2 (K and V) x layers x hidden size x 2 bytes (fp16) per
// token, which is the standard llama.cpp accounting. A fixed 0.5 GiB covers
// the runtime and CUDA context. The result is an estimate, not a guarantee:
// the server's actual allocation also depends on batch size and offloading.
// ---------------------------------------------------------------------------

/// Bytes per parameter for a GGUF quantization label (uppercased, `_` kept).
///
/// Unknown labels default to Q4_K_M (0.59), the most common local download,
/// rather than failing the estimate.
pub fn bytes_per_parameter_for_quant(quantization: &str) -> f64 {
    match quantization.trim().to_ascii_uppercase().as_str() {
        "F32" | "FP32" => 4.0,
        "F16" | "FP16" | "BF16" => 2.0,
        "Q8_0" => 1.05,
        "Q6_K" => 0.82,
        "Q5_K_M" | "Q5_K_S" | "Q5_0" | "Q5_1" => 0.68,
        "Q4_K_M" | "Q4_K_S" => 0.59,
        "Q4_0" | "Q4_1" => 0.56,
        "Q3_K_M" | "Q3_K_S" | "Q3_K_L" => 0.44,
        "Q2_K" => 0.37,
        _ => 0.59,
    }
}

/// Infers the quantization label embedded in a model name, if any.
///
/// Looks for a `Q<digit>...` token, e.g. `llama3.1:8b-instruct-q4_k_m`.
pub fn infer_quantization(model_name: &str) -> Option<String> {
    for token in model_name.split(|c: char| !c.is_ascii_alphanumeric() && c != '_') {
        let upper = token.to_ascii_uppercase();
        if upper.len() >= 3
            && upper.starts_with('Q')
            && upper.as_bytes().get(1).is_some_and(u8::is_ascii_digit)
            && upper.contains('_')
        {
            return Some(upper);
        }
    }
    None
}

/// Parses the parameter count in billions from a model name, if any.
///
/// Reads the first `<number>b` token, e.g. `llama3.1:8b` -> 8.0,
/// `qwen2.5:0.5b-instruct-q4_k_m` -> 0.5, `mistral-7b` -> 7.0.
pub fn parse_parameter_count_billions(model_name: &str) -> Option<f64> {
    let lower = model_name.to_ascii_lowercase();
    let bytes = lower.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'b' {
            // Walk back over the number directly before the `b`.
            let mut start = index;
            while start > 0 && (bytes[start - 1].is_ascii_digit() || bytes[start - 1] == b'.') {
                start -= 1;
            }
            // The number must not be part of a longer word (`web`, `lib`, `abc123b`).
            // A `-` or `:` separator before the number is fine (`mistral-7b`, `llama3.1:8b`).
            let before_ok = start == 0
                || !(bytes[start - 1].is_ascii_alphanumeric() || bytes[start - 1] == b'_');
            if start < index && before_ok {
                if let Ok(value) = lower[start..index].parse::<f64>() {
                    if value > 0.0 && value < 10_000.0 {
                        return Some(value);
                    }
                }
            }
        }
        index += 1;
    }
    None
}

/// Approximate (layers, hidden size) for a model of the given size, used only
/// for the KV-cache estimate when the server did not report a shape.
pub fn default_shape_for_params(parameter_billions: f64) -> (u32, u32) {
    if parameter_billions <= 2.0 {
        (28, 2048)
    } else if parameter_billions <= 9.0 {
        (32, 4096)
    } else if parameter_billions <= 15.0 {
        (40, 5120)
    } else if parameter_billions <= 35.0 {
        (48, 6144)
    } else {
        (80, 8192)
    }
}

/// KV-cache bytes for one token: K and V, one entry per layer, fp16 values.
pub fn kv_cache_bytes_per_token(layers: u32, hidden_size: u32) -> u64 {
    2u64.saturating_mul(u64::from(layers))
        .saturating_mul(u64::from(hidden_size))
        .saturating_mul(2)
}

/// Estimated memory footprint of running one model.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct VramEstimate {
    pub weights_bytes: u64,
    pub kv_cache_bytes: u64,
    /// Fixed runtime / CUDA-context allowance.
    pub overhead_bytes: u64,
    pub total_bytes: u64,
}

impl VramEstimate {
    /// Total in GiB.
    pub fn total_gib(&self) -> f64 {
        self.total_bytes as f64 / 1_073_741_824.0
    }

    /// Weights in GiB.
    pub fn weights_gib(&self) -> f64 {
        self.weights_bytes as f64 / 1_073_741_824.0
    }

    /// KV cache in GiB.
    pub fn kv_cache_gib(&self) -> f64 {
        self.kv_cache_bytes as f64 / 1_073_741_824.0
    }
}

/// Fixed runtime overhead allowance (0.5 GiB).
pub const VRAM_OVERHEAD_BYTES: u64 = 536_870_912;

/// Estimates VRAM for a model of known size, quantization, shape, and context.
pub fn estimate_vram(
    parameter_billions: f64,
    quantization: &str,
    context_tokens: u32,
    layers: u32,
    hidden_size: u32,
) -> VramEstimate {
    let weights_bytes =
        (parameter_billions * 1_000_000_000.0 * bytes_per_parameter_for_quant(quantization)) as u64;
    let kv_cache_bytes =
        kv_cache_bytes_per_token(layers, hidden_size).saturating_mul(u64::from(context_tokens));
    let total_bytes = weights_bytes
        .saturating_add(kv_cache_bytes)
        .saturating_add(VRAM_OVERHEAD_BYTES);
    VramEstimate {
        weights_bytes,
        kv_cache_bytes,
        overhead_bytes: VRAM_OVERHEAD_BYTES,
        total_bytes,
    }
}

/// Estimates VRAM from a model name alone, inferring size, quantization, and
/// shape. Returns `None` when the name carries no parameter count.
pub fn estimate_vram_for_model(
    model_name: &str,
    context_tokens: u32,
) -> Option<VramEstimate> {
    let parameter_billions = parse_parameter_count_billions(model_name)?;
    let quantization = infer_quantization(model_name).unwrap_or_else(|| "Q4_K_M".to_string());
    let (layers, hidden_size) = default_shape_for_params(parameter_billions);
    Some(estimate_vram(
        parameter_billions,
        &quantization,
        context_tokens,
        layers,
        hidden_size,
    ))
}

/// Outcome of the "can I run it" check.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CanRunVerdict {
    /// Fits in the reported VRAM.
    FitsVram,
    /// Does not fit in VRAM, but fits in system RAM (CPU / partial offload).
    FitsSystemRam,
    /// Fits in neither.
    TooLarge,
}

/// Result of the "can I run it" check, with a message the UI can show as-is.
#[derive(Clone, Debug, PartialEq)]
pub struct CanRunCheck {
    pub verdict: CanRunVerdict,
    pub message: String,
}

/// Checks an estimate against the available VRAM and system RAM.
///
/// `available_vram_gib` is `None` when the device reports no GPU (or the
/// server runs on CPU); `system_ram_gib` is `None` when unknown. RAM is only
/// counted at 80% of its size, leaving room for the OS and the app.
pub fn check_can_run(
    estimate: &VramEstimate,
    available_vram_gib: Option<f64>,
    system_ram_gib: Option<f64>,
) -> CanRunCheck {
    let total = estimate.total_gib();
    if let Some(vram) = available_vram_gib {
        if total <= vram {
            return CanRunCheck {
                verdict: CanRunVerdict::FitsVram,
                message: format!(
                    "Fits in VRAM: needs about {total:.1} GiB of the {vram:.1} GiB available."
                ),
            };
        }
    }
    if let Some(ram) = system_ram_gib {
        let usable_ram = ram * 0.8;
        if total <= usable_ram {
            return CanRunCheck {
                verdict: CanRunVerdict::FitsSystemRam,
                message: format!(
                    "Does not fit in VRAM, but fits in system RAM (about {total:.1} GiB of {usable_ram:.1} GiB usable). Expect slower CPU inference."
                ),
            };
        }
    }
    CanRunCheck {
        verdict: CanRunVerdict::TooLarge,
        message: format!(
            "Too large for this device: needs about {total:.1} GiB. Pick a smaller model or a smaller quantization."
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ollama_config() -> LocalServerConfig {
        LocalServerConfig::new(LocalServerKind::Ollama, "http://localhost:11434", "llama3.1:8b")
    }

    #[test]
    fn server_kinds_have_known_defaults() {
        assert_eq!(LocalServerKind::Ollama.default_port(), 11434);
        assert_eq!(LocalServerKind::LmStudio.default_port(), 1234);
        assert_eq!(LocalServerKind::LlamaCpp.default_port(), 8080);
        assert_eq!(LocalServerKind::Gpt4All.default_port(), 4891);
        assert_eq!(LocalServerKind::KoboldCpp.default_port(), 5001);
        assert_eq!(LocalServerKind::Jan.default_port(), 1337);
        assert_eq!(LocalServerKind::TextGen.default_port(), 5000);
        assert_eq!(LocalServerKind::Ollama.default_base_url(), "http://localhost:11434");
        assert_eq!(LocalServerKind::LmStudio.display_name(), "LM Studio");
        assert_eq!(LocalServerKind::from_id("lm-studio"), Some(LocalServerKind::LmStudio));
        assert_eq!(LocalServerKind::from_id("oobabooga"), Some(LocalServerKind::TextGen));
        assert_eq!(LocalServerKind::from_id("nope"), None);
        assert!(LocalServerKind::Ollama.has_native_ollama_api());
        assert!(!LocalServerKind::LmStudio.has_native_ollama_api());
    }

    #[test]
    fn base_url_normalization_strips_api_paths_and_adds_scheme() {
        assert_eq!(
            normalize_base_url("http://localhost:11434/v1/chat/completions"),
            "http://localhost:11434"
        );
        assert_eq!(
            normalize_base_url("localhost:11434/v1"),
            "http://localhost:11434"
        );
        assert_eq!(
            normalize_base_url("192.168.1.10:1234/"),
            "http://192.168.1.10:1234"
        );
        assert_eq!(
            normalize_base_url("http://localhost:11434/api/chat"),
            "http://localhost:11434"
        );
        assert_eq!(
            normalize_base_url("https://my-server.example.com:8080/v1/models"),
            "https://my-server.example.com:8080"
        );
        assert_eq!(normalize_base_url("  http://localhost:11434/  "), "http://localhost:11434");
        assert_eq!(normalize_base_url(""), "");
    }

    #[test]
    fn config_urls_derive_from_base_url() {
        let config = LocalServerConfig::from_chat_endpoint(
            LocalServerKind::Ollama,
            "http://localhost:11434/v1/chat/completions",
            "llama3.1:8b",
        );
        assert_eq!(config.base_url(), "http://localhost:11434");
        assert_eq!(
            config.chat_completions_url(),
            "http://localhost:11434/v1/chat/completions"
        );
        assert_eq!(config.models_url(), "http://localhost:11434/v1/models");
        assert_eq!(config.ollama_tags_url(), "http://localhost:11434/api/tags");
        assert_eq!(config.ollama_version_url(), "http://localhost:11434/api/version");
        assert_eq!(config.ollama_chat_url(), "http://localhost:11434/api/chat");
        assert_eq!(config.ollama_pull_url(), "http://localhost:11434/api/pull");
        assert_eq!(config.ollama_delete_url(), "http://localhost:11434/api/delete");
        assert_eq!(config.ollama_show_url(), "http://localhost:11434/api/show");
        assert_eq!(config.timeout_secs, LocalServerConfig::DEFAULT_TIMEOUT_SECS);
        assert!(config.auto_discover);
    }

    #[test]
    fn openai_chat_body_is_openai_compatible() {
        let config = ollama_config();
        let messages = json!([{"role": "user", "content": "Hello"}]);
        let body = build_openai_chat_body(&config, &messages, true);
        assert_eq!(body["model"], "llama3.1:8b");
        assert_eq!(body["messages"], messages);
        assert_eq!(body["stream"], true);
    }

    #[test]
    fn ollama_chat_body_carries_server_options_only_when_set() {
        let config = ollama_config();
        let messages = json!([{"role": "user", "content": "Hello"}]);
        let body = build_ollama_chat_body(&config, &messages, false);
        assert_eq!(body["model"], "llama3.1:8b");
        assert_eq!(body["stream"], false);
        assert_eq!(body["keep_alive"], "5m");
        assert!(body.get("options").is_none());

        let mut configured = ollama_config();
        configured.options = LocalServerOptions {
            context_size: Some(8192),
            threads: Some(8),
            gpu_layers: Some(-1),
        };
        let body = build_ollama_chat_body(&configured, &messages, true);
        assert_eq!(body["options"]["num_ctx"], 8192);
        assert_eq!(body["options"]["num_thread"], 8);
        assert_eq!(body["options"]["num_gpu"], -1);
        assert_eq!(body["stream"], true);
    }

    #[test]
    fn pull_delete_and_show_bodies_name_the_model() {
        assert_eq!(build_pull_body("llama3.1:8b", false)["name"], "llama3.1:8b");
        assert_eq!(build_pull_body("llama3.1:8b", false)["stream"], false);
        assert_eq!(build_delete_body("llama3.1:8b")["name"], "llama3.1:8b");
        assert_eq!(build_show_body("llama3.1:8b")["name"], "llama3.1:8b");
    }

    #[test]
    fn ollama_tags_parse_with_details_and_without() {
        let response = json!({
            "models": [
                {
                    "name": "llama3.1:8b",
                    "model": "llama3.1:8b",
                    "modified_at": "2026-01-05T12:00:00Z",
                    "size": 4_700_000_000u64,
                    "digest": "abc",
                    "details": {
                        "parent_model": "",
                        "format": "gguf",
                        "family": "llama",
                        "families": ["llama"],
                        "parameter_size": "8.0B",
                        "quantization_level": "Q4_K_M"
                    }
                },
                {"name": "tiny", "size": 1000u64},
                {"size": 5u64},
                {"name": "  "}
            ]
        });
        let models = parse_ollama_tags(&response);
        assert_eq!(models.len(), 2);
        assert_eq!(models[0].name, "llama3.1:8b");
        assert_eq!(models[0].size_bytes, Some(4_700_000_000));
        assert_eq!(models[0].parameter_size.as_deref(), Some("8.0B"));
        assert_eq!(models[0].quantization.as_deref(), Some("Q4_K_M"));
        assert_eq!(models[0].family.as_deref(), Some("llama"));
        assert_eq!(models[0].modified_at.as_deref(), Some("2026-01-05T12:00:00Z"));
        assert!(models[0].size_gib().unwrap() > 4.0);
        assert_eq!(models[1].name, "tiny");
        assert_eq!(models[1].quantization, None);
        assert_eq!(parse_ollama_tags(&json!({})), Vec::<LocalServerModel>::new());
    }

    #[test]
    fn openai_models_parse_preserves_order_and_dedupes() {
        let response = json!({
            "object": "list",
            "data": [
                {"id": "llama-3.1-8b", "object": "model"},
                {"id": " qwen2.5-7b ", "object": "model"},
                {"id": "llama-3.1-8b", "object": "model"},
                {"id": "", "object": "model"},
                {"object": "model"}
            ]
        });
        assert_eq!(
            parse_openai_models(&response),
            vec!["llama-3.1-8b".to_string(), "qwen2.5-7b".to_string()]
        );
        assert!(parse_openai_models(&json!({"data": "nope"})).is_empty());
    }

    #[test]
    fn streamed_lines_yield_text_deltas_only() {
        assert_eq!(
            parse_ollama_chat_line(
                r#"{"model":"llama3.1:8b","created_at":"2026-01-05T00:00:00Z","message":{"role":"assistant","content":"Hello"},"done":false}"#
            )
            .as_deref(),
            Some("Hello")
        );
        assert_eq!(
            parse_ollama_chat_line(r#"{"model":"llama3.1:8b","done":true}"#),
            None
        );
        assert_eq!(parse_ollama_chat_line(""), None);
        assert_eq!(parse_ollama_chat_line("not json"), None);
        assert_eq!(
            parse_openai_sse_line(
                r#"data: {"id":"x","choices":[{"delta":{"content":"Hi"}}]}"#
            )
            .as_deref(),
            Some("Hi")
        );
        assert_eq!(parse_openai_sse_line("data: [DONE]"), None);
        assert_eq!(parse_openai_sse_line(": keep-alive"), None);
        assert_eq!(parse_openai_sse_line(""), None);
        assert_eq!(
            parse_openai_sse_line(
                r#"data: {"choices":[{"delta":{"content":""}}]}"#
            ),
            None
        );
    }

    #[test]
    fn ollama_version_parses() {
        assert_eq!(
            parse_ollama_version(&json!({"version": "0.12.3"})).as_deref(),
            Some("0.12.3")
        );
        assert_eq!(parse_ollama_version(&json!({})), None);
    }

    #[test]
    fn model_name_parsing_reads_size_and_quantization() {
        assert_eq!(parse_parameter_count_billions("llama3.1:8b"), Some(8.0));
        assert_eq!(
            parse_parameter_count_billions("qwen2.5:0.5b-instruct-q4_k_m"),
            Some(0.5)
        );
        assert_eq!(parse_parameter_count_billions("mistral-7b"), Some(7.0));
        assert_eq!(parse_parameter_count_billions("deepseek-r1:70b"), Some(70.0));
        assert_eq!(parse_parameter_count_billions("gpt-oss:120b"), Some(120.0));
        assert_eq!(parse_parameter_count_billions("some-model"), None);
        assert_eq!(parse_parameter_count_billions("web-search"), None);
        assert_eq!(
            infer_quantization("llama3.1:8b-instruct-q4_k_m").as_deref(),
            Some("Q4_K_M")
        );
        assert_eq!(infer_quantization("llama3.1:8b"), None);
        assert_eq!(bytes_per_parameter_for_quant("Q4_K_M"), 0.59);
        assert_eq!(bytes_per_parameter_for_quant("f16"), 2.0);
        assert_eq!(bytes_per_parameter_for_quant("Q8_0"), 1.05);
        assert_eq!(bytes_per_parameter_for_quant("unknown"), 0.59);
    }

    #[test]
    fn vram_estimate_matches_weights_plus_kv_cache_plus_overhead() {
        // 8B Q4_K_M, 32 layers, 4096 hidden, 4096 context tokens:
        // weights 8e9 * 0.59 = 4.72 GB; KV 2*32*4096*2 bytes/token * 4096 = 2.0 GiB.
        let estimate = estimate_vram(8.0, "Q4_K_M", 4096, 32, 4096);
        assert!((estimate.weights_gib() - 4.72 * 1_000_000_000.0 / 1_073_741_824.0).abs() < 0.01);
        assert!((estimate.kv_cache_gib() - 2.0).abs() < 0.01);
        assert_eq!(estimate.overhead_bytes, VRAM_OVERHEAD_BYTES);
        assert!((estimate.total_gib() - (estimate.weights_gib() + 2.0 + 0.5)).abs() < 0.01);
        assert_eq!(kv_cache_bytes_per_token(32, 4096), 524_288);

        let from_name = estimate_vram_for_model("llama3.1:8b-instruct-q4_k_m", 4096).unwrap();
        assert!((from_name.total_gib() - estimate.total_gib()).abs() < 0.01);
        assert_eq!(estimate_vram_for_model("some-model", 4096), None);
    }

    #[test]
    fn can_run_verdicts_use_vram_first_then_ram() {
        let estimate = estimate_vram(8.0, "Q4_K_M", 4096, 32, 4096);
        let fits = check_can_run(&estimate, Some(16.0), Some(32.0));
        assert_eq!(fits.verdict, CanRunVerdict::FitsVram);
        assert!(fits.message.contains("Fits in VRAM"));

        let cpu = check_can_run(&estimate, Some(4.0), Some(32.0));
        assert_eq!(cpu.verdict, CanRunVerdict::FitsSystemRam);
        assert!(cpu.message.contains("system RAM"));

        let too_large = check_can_run(&estimate, Some(4.0), Some(8.0));
        assert_eq!(too_large.verdict, CanRunVerdict::TooLarge);
        assert!(too_large.message.contains("Too large"));

        let no_gpu = check_can_run(&estimate, None, Some(32.0));
        assert_eq!(no_gpu.verdict, CanRunVerdict::FitsSystemRam);
        let unknown = check_can_run(&estimate, None, None);
        assert_eq!(unknown.verdict, CanRunVerdict::TooLarge);
    }

    #[test]
    fn local_errors_name_the_server_and_the_missing_model() {
        let unreachable = unreachable_message("http://localhost:11434");
        assert!(unreachable.contains("http://localhost:11434"));
        assert!(unreachable.contains("unreachable"));
        assert!(unreachable.contains("Ollama"));

        let missing = http_error_message(404, "model 'x' not found", Some("x"));
        assert!(missing.contains("not on the local server"));
        assert!(missing.contains("Pull"));

        let denied = http_error_message(403, "", None);
        assert!(denied.contains("403"));

        let other = http_error_message(500, "boom", None);
        assert!(other.contains("500") && other.contains("boom"));
    }
}
