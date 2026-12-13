use super::ApiKeyProvider::KeyGetter;
use super::LocalServer::{
    build_delete_body, build_ollama_chat_body, build_pull_body, check_can_run,
    estimate_vram_for_model, http_error_message, parse_ollama_tags, parse_ollama_version,
    parse_openai_models, unreachable_message, CanRunCheck, LocalServerConfig,
    LocalServerKind, LocalServerOptions, VramEstimate,
};
use super::ProviderHttp;
use async_trait::async_trait;
use operit_model::OpenAIModels::ModelOption;
use serde_json::{json, Value};

use super::OpenAIProvider::OpenAIProvider;
use crate::chat::llmprovider::AIService::{AIService, AiServiceError, SendMessageRequest};
use operit_util::stream::RevisableTextStream::RevisableTextStreamLike;

/// Ollama server provider.
///
/// Chat itself goes through Ollama's OpenAI-compatible endpoint
/// (`POST /v1/chat/completions`) via the shared OpenAI provider, so streaming,
/// tool calls, and token counting behave like every other OpenAI-compatible
/// provider. Everything Ollama-specific lives here on top of that:
///
/// * connection test pings the native `GET /api/version` first (falling back
///   to `GET /v1/models`), and a dead server reports a plain-language
///   "server is unreachable" error instead of a crash;
/// * model listing reads the native `GET /api/tags` (with sizes), falling
///   back to `GET /v1/models`;
/// * `pull_model` / `delete_model` use the native `/api/pull` and
///   `/api/delete` endpoints;
/// * `create_native_chat_body` builds a native `/api/chat` request, including
///   the server `options` (`num_ctx`, `num_thread`, `num_gpu`) when set.
pub struct OllamaProvider {
    inner: OpenAIProvider,
    config: LocalServerConfig,
    proxy_url: Option<String>,
}

impl OllamaProvider {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        api_endpoint: String,
        key_getter: KeyGetter,
        model_name: String,
        provider_type: String,
        custom_headers: Vec<(String, String)>,
        supports_vision: bool,
        supports_audio: bool,
        supports_video: bool,
        enable_tool_call: bool,
    ) -> Self {
        let config = LocalServerConfig::from_chat_endpoint(
            LocalServerKind::Ollama,
            &api_endpoint,
            model_name.clone(),
        );
        Self {
            inner: OpenAIProvider::new_with_capabilities(
                api_endpoint,
                key_getter,
                model_name,
                provider_type,
                custom_headers,
                supports_vision,
                supports_audio,
                supports_video,
                enable_tool_call,
            ),
            config,
            proxy_url: None,
        }
    }

    /// Server address, model, and runtime options this provider talks to.
    pub fn server_config(&self) -> &LocalServerConfig {
        &self.config
    }

    /// Sets the llama.cpp-style server options (`num_ctx`, `num_thread`,
    /// `num_gpu`) used by the native `/api/chat` request body.
    pub fn set_runtime_options(&mut self, options: LocalServerOptions) {
        self.config.options = options;
    }

    /// Builds the OpenAI-compatible chat request body used for streaming chat
    /// against the server's `/v1/chat/completions` endpoint.
    pub fn create_request_body(
        &self,
        request: &SendMessageRequest,
    ) -> Result<Value, AiServiceError> {
        self.inner.create_request_body(request)
    }

    /// Builds a native Ollama `/api/chat` request body for the same chat,
    /// including server `options` when configured.
    pub fn create_native_chat_body(
        &self,
        request: &SendMessageRequest,
    ) -> Result<Value, AiServiceError> {
        let messages = Value::Array(
            request
                .chat_history
                .iter()
                .map(|turn| {
                    let role = match turn.kind {
                        operit_model::PromptTurn::PromptTurnKind::SYSTEM => "system",
                        operit_model::PromptTurn::PromptTurnKind::ASSISTANT
                        | operit_model::PromptTurn::PromptTurnKind::TOOL_CALL => "assistant",
                        _ => "user",
                    };
                    json!({"role": role, "content": turn.content})
                })
                .collect(),
        );
        Ok(build_ollama_chat_body(&self.config, &messages, request.stream))
    }

    /// Lists the server's models via native `/api/tags`, falling back to
    /// OpenAI-compatible `/v1/models` when the native endpoint is unavailable.
    async fn list_server_models(&self) -> Result<Vec<ModelOption>, AiServiceError> {
        let base_url = self.config.base_url();
        let tags = ProviderHttp::get(self.config.ollama_tags_url())
            .proxy_url(self.proxy_url.clone())
            .send()
            .await
            .map_err(|error| self.local_error(error))?;
        if tags.status().is_success() {
            let body: Value = tags.json().await?;
            let models = parse_ollama_tags(&body)
                .into_iter()
                .map(|model| ModelOption {
                    id: model.name.clone(),
                    name: model.name,
                    listed: Default::default(),
                })
                .collect::<Vec<_>>();
            if !models.is_empty() {
                return Ok(models);
            }
        }
        let models_response = ProviderHttp::get(self.config.models_url())
            .proxy_url(self.proxy_url.clone())
            .send()
            .await
            .map_err(|error| self.local_error(error))?;
        if !models_response.status().is_success() {
            let status = models_response.status().as_u16();
            let text = models_response.text().await.unwrap_or_default();
            return Err(AiServiceError::RequestFailed(http_error_message(
                status,
                &text,
                Some(&self.config.model),
            )));
        }
        let body: Value = models_response.json().await?;
        Ok(parse_openai_models(&body)
            .into_iter()
            .map(|id| ModelOption {
                id: id.clone(),
                name: id,
                listed: Default::default(),
            })
            .collect())
    }

    /// Downloads a model onto the server (`POST /api/pull`, non-streaming).
    pub async fn pull_model(&self, model: &str) -> Result<String, AiServiceError> {
        let response = ProviderHttp::post(self.config.ollama_pull_url())
            .json(&build_pull_body(model, false))
            .proxy_url(self.proxy_url.clone())
            .send()
            .await
            .map_err(|error| self.local_error(error))?;
        if response.status().is_success() {
            Ok(format!("Pulled {model} on {}", self.config.base_url()))
        } else {
            let status = response.status().as_u16();
            let text = response.text().await.unwrap_or_default();
            Err(AiServiceError::RequestFailed(http_error_message(
                status,
                &text,
                Some(model),
            )))
        }
    }

    /// Deletes a model from the server (`DELETE /api/delete`).
    pub async fn delete_model(&self, model: &str) -> Result<String, AiServiceError> {
        let response = ProviderHttp::delete(self.config.ollama_delete_url())
            .json(&build_delete_body(model))
            .proxy_url(self.proxy_url.clone())
            .send()
            .await
            .map_err(|error| self.local_error(error))?;
        if response.status().is_success() {
            Ok(format!("Deleted {model} from {}", self.config.base_url()))
        } else {
            let status = response.status().as_u16();
            let text = response.text().await.unwrap_or_default();
            Err(AiServiceError::RequestFailed(http_error_message(
                status,
                &text,
                Some(model),
            )))
        }
    }

    /// VRAM estimate for the configured model ("can I run it"), if the model
    /// name carries a parameter count.
    pub fn vram_estimate(&self, context_tokens: u32) -> Option<VramEstimate> {
        estimate_vram_for_model(&self.config.model, context_tokens)
    }

    /// "Can I run it" check for the configured model against the given VRAM
    /// and system RAM. Returns `None` when the model name carries no size.
    pub fn can_run(
        &self,
        context_tokens: u32,
        available_vram_gib: Option<f64>,
        system_ram_gib: Option<f64>,
    ) -> Option<CanRunCheck> {
        self.vram_estimate(context_tokens)
            .map(|estimate| check_can_run(&estimate, available_vram_gib, system_ram_gib))
    }

    /// Maps a transport failure to the plain-language unreachable message;
    /// any other provider error passes through unchanged.
    fn local_error(&self, error: AiServiceError) -> AiServiceError {
        match error {
            AiServiceError::ConnectionFailed(_) => {
                AiServiceError::ConnectionFailed(unreachable_message(&self.config.base_url()))
            }
            other => other,
        }
    }
}

#[cfg_attr(not(target_arch = "wasm32"), async_trait)]
#[cfg_attr(target_arch = "wasm32", async_trait(?Send))]
impl AIService for OllamaProvider {
    fn set_proxy_url(&mut self, proxy_url: Option<String>) {
        self.proxy_url = proxy_url.clone();
        self.inner.set_proxy_url(proxy_url);
    }

    /// Forwards server usage independently of the live display counters.
    fn reported_token_usage(&self) -> Option<operit_model::ProviderUsageSnapshot::ProviderUsageSnapshot> {
        self.inner.reported_token_usage()
    }

    fn input_token_count(&self) -> i64 {
        self.inner.input_token_count()
    }
    fn cached_input_token_count(&self) -> i64 {
        self.inner.cached_input_token_count()
    }
    fn output_token_count(&self) -> i64 {
        self.inner.output_token_count()
    }
    fn cache_write_input_token_count(&self) -> i64 {
        self.inner.cache_write_input_token_count()
    }
    fn reasoning_token_count(&self) -> i64 {
        self.inner.reasoning_token_count()
    }
    fn provider_model(&self) -> String {
        self.inner.provider_model()
    }
    fn reset_token_counts(&mut self) {
        self.inner.reset_token_counts();
    }
    fn cancel_streaming(&mut self) {
        self.inner.cancel_streaming();
    }

    /// Lists the server's models (native `/api/tags`, `/v1/models` fallback).
    async fn get_models_list(&self) -> Result<Vec<ModelOption>, AiServiceError> {
        self.list_server_models().await
    }

    async fn send_message(
        &mut self,
        request: SendMessageRequest,
    ) -> Result<Box<dyn RevisableTextStreamLike>, AiServiceError> {
        self.inner.send_message(request).await
    }

    /// Pings the native version endpoint first, so a test tells the user the
    /// server is up (and which Ollama version) without spending a chat call.
    /// Falls back to the model list when the version endpoint is unavailable.
    /// A dead server reports a plain-language unreachable error.
    async fn test_connection(&self) -> Result<String, AiServiceError> {
        let version = ProviderHttp::get(self.config.ollama_version_url())
            .proxy_url(self.proxy_url.clone())
            .send()
            .await
            .map_err(|error| self.local_error(error))?;
        if version.status().is_success() {
            let body: Value = version.json().await?;
            let detail = parse_ollama_version(&body)
                .map(|version| format!("Ollama {version}"))
                .unwrap_or_else(|| "Ollama".to_string());
            return Ok(format!("{} at {}", detail, self.config.base_url()));
        }
        let models = ProviderHttp::get(self.config.models_url())
            .proxy_url(self.proxy_url.clone())
            .send()
            .await
            .map_err(|error| self.local_error(error))?;
        if models.status().is_success() {
            return Ok(format!(
                "Local server reachable at {} (version endpoint unavailable)",
                self.config.base_url()
            ));
        }
        let status = models.status().as_u16();
        let text = models.text().await.unwrap_or_default();
        Err(AiServiceError::RequestFailed(http_error_message(
            status,
            &text,
            None,
        )))
    }

    async fn calculate_input_tokens(
        &self,
        chat_history: &[operit_model::PromptTurn::PromptTurn],
        available_tools: &[operit_model::ToolPrompt::ToolPrompt],
    ) -> Result<i64, AiServiceError> {
        self.inner
            .calculate_input_tokens(chat_history, available_tools)
            .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use operit_model::PromptTurn::{PromptTurn, PromptTurnKind};

    fn provider() -> OllamaProvider {
        OllamaProvider::new(
            "http://localhost:11434/v1/chat/completions".to_string(),
            String::new().into(),
            "llama3.1:8b".to_string(),
            "OLLAMA".to_string(),
            Vec::new(),
            false,
            false,
            false,
            false,
        )
    }

    #[test]
    fn provider_derives_its_server_config_from_the_chat_endpoint() {
        let provider = provider();
        assert_eq!(provider.server_config().base_url(), "http://localhost:11434");
        assert_eq!(provider.server_config().model, "llama3.1:8b");
        assert_eq!(
            provider.server_config().chat_completions_url(),
            "http://localhost:11434/v1/chat/completions"
        );
        assert_eq!(
            provider.server_config().ollama_tags_url(),
            "http://localhost:11434/api/tags"
        );
    }

    #[test]
    fn provider_builds_a_native_ollama_chat_request() {
        let mut provider = provider();
        provider.set_runtime_options(LocalServerOptions {
            context_size: Some(8192),
            threads: Some(8),
            gpu_layers: Some(-1),
        });
        let request = SendMessageRequest {
            chat_history: vec![
                PromptTurn::new(PromptTurnKind::SYSTEM, "Be brief."),
                PromptTurn::new(PromptTurnKind::USER, "Hello"),
                PromptTurn::new(PromptTurnKind::ASSISTANT, "Hi"),
            ],
            model_parameters: Vec::new(),
            thinking: Default::default(),
            stream: true,
            available_tools: Vec::new(),
            preserve_think_in_history: false,
            enable_retry: false,
            on_non_fatal_error: None,
            on_tool_invocation: None,
        };
        let body = provider.create_native_chat_body(&request).unwrap();
        assert_eq!(body["model"], "llama3.1:8b");
        assert_eq!(body["stream"], true);
        assert_eq!(body["messages"][0]["role"], "system");
        assert_eq!(body["messages"][0]["content"], "Be brief.");
        assert_eq!(body["messages"][1]["role"], "user");
        assert_eq!(body["messages"][2]["role"], "assistant");
        assert_eq!(body["options"]["num_ctx"], 8192);
        assert_eq!(body["options"]["num_thread"], 8);
        assert_eq!(body["options"]["num_gpu"], -1);
    }

    #[test]
    fn provider_openai_chat_body_matches_the_local_chat_request() {
        let provider = provider();
        let request = SendMessageRequest {
            chat_history: vec![PromptTurn::new(PromptTurnKind::USER, "Hello")],
            model_parameters: Vec::new(),
            thinking: Default::default(),
            stream: true,
            available_tools: Vec::new(),
            preserve_think_in_history: false,
            enable_retry: false,
            on_non_fatal_error: None,
            on_tool_invocation: None,
        };
        let body = provider.create_request_body(&request).unwrap();
        assert_eq!(body["model"], "llama3.1:8b");
        assert_eq!(body["stream"], true);
        assert_eq!(body["messages"][0]["role"], "user");
        assert_eq!(body["messages"][0]["content"], "Hello");
    }

    #[test]
    fn provider_vram_check_reads_the_configured_model() {
        let provider = provider();
        let estimate = provider.vram_estimate(4096).unwrap();
        assert!(estimate.total_gib() > 6.0 && estimate.total_gib() < 8.0);
        let check = provider.can_run(4096, Some(16.0), Some(32.0)).unwrap();
        assert_eq!(check.verdict, super::super::LocalServer::CanRunVerdict::FitsVram);
        let too_large = provider.can_run(4096, Some(4.0), Some(8.0)).unwrap();
        assert_eq!(
            too_large.verdict,
            super::super::LocalServer::CanRunVerdict::TooLarge
        );
    }
}
