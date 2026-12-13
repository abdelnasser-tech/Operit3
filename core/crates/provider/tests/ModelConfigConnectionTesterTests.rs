use super::ModelConfigConnectionTester;
use crate::chat::llmprovider::AIService::{response_stream_from_chunks, AiServiceError, AIService, SendMessageRequest};
use operit_model::AiResponseStream::{AiResponseEvent, AiResponseStream, ColdAiResponseStream, TerminalFailureState};
use operit_util::stream::Stream::FnStream;
use operit_model::ModelConfigData::{ApiProviderType, ModelCapabilities};
use operit_model::ModelParameter::{ModelParameter, ParameterValueType};
use operit_model::PromptTurn::PromptTurnKind;
use serde_json::json;
use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

/// Records actual probe requests and rejects a response mode the gateway does not support.
struct ModeCheckingService {
    expected_stream: bool,
    requests: Arc<Mutex<Vec<bool>>>,
}

#[async_trait::async_trait]
impl AIService for ModeCheckingService {
    /// Models a gateway that accepts only the selected streaming or buffered response mode.
    async fn send_provider_message(
        &mut self,
        request: SendMessageRequest,
    ) -> Result<Box<dyn AiResponseStream>, AiServiceError> {
        self.requests.lock().unwrap().push(request.stream);
        if request.stream != self.expected_stream {
            return Err(AiServiceError::RequestFailed("HTTP 503: unsupported response mode".into()));
        }
        let last_content = request.chat_history.last().map(|turn| turn.content.clone()).unwrap_or_default();
        // Media probes ask for a closed-form code, so a well-behaved fake
        // answers with the code, like a model that actually saw the media.
        if !request.available_tools.is_empty() && request.chat_history.last().unwrap().kind == PromptTurnKind::USER {
            Ok(crate::chat::llmprovider::AIService::response_stream_from_events(vec![echo_call("echo", json!({"text":"ping"}))]))
        } else {
            let response = if last_content.contains("short code is shown in this image") {
                "7K2Q"
            } else if last_content.contains("says three digits in English") {
                "375"
            } else if last_content.contains("short code is shown on screen") {
                "M4XP"
            } else {
                "OK"
            };
            Ok(response_stream_from_chunks(vec![response.into()]))
        }
    }
}

/// Every capability probe must use the selected mode, including gateways that require streaming.
#[tokio::test]
async fn connection_probe_honors_selected_mode_for_all_capabilities() {
    let capabilities = ModelCapabilities {
        directImage: true,
        directAudio: true,
        directVideo: true,
        toolCall: true,
    };
    for stream in [true, false] {
        let requests = Arc::new(Mutex::new(Vec::new()));
        let service = Box::new(ModeCheckingService {
            expected_stream: stream,
            requests: requests.clone(),
        });
        let items = ModelConfigConnectionTester::testService(
            service,
            &capabilities,
            ModelConfigConnectionTester::testParameters(&ApiProviderType::OPENAI, Vec::new()),
            stream,
            None,
        ).await;
        assert_eq!(items.len(), 5);
        assert!(items.iter().all(|item| item.success), "probe failures: {items:?}");
        assert_eq!(*requests.lock().unwrap(), vec![stream; 6]);
    }
}

/// Captures probe history and returns scripted provider responses without a network dependency.
struct ToolProbeService {
    requests: Arc<Mutex<Vec<SendMessageRequest>>>,
    responses: VecDeque<Result<Vec<AiResponseEvent>, AiServiceError>>,
}

#[async_trait::async_trait]
impl AIService for ToolProbeService {
    /// Records each request before delivering the next response or transport failure.
    async fn send_provider_message(
        &mut self,
        request: SendMessageRequest,
    ) -> Result<Box<dyn AiResponseStream>, AiServiceError> {
        self.requests.lock().unwrap().push(request);
        self.responses.pop_front().expect("unexpected probe request").map(crate::chat::llmprovider::AIService::response_stream_from_events)
    }
}

/// Creates a native tool fixture with explicit typed arguments.
fn echo_call(name: &str, arguments: serde_json::Value) -> AiResponseEvent {
    crate::chat::llmprovider::ProviderResponse::native_tool_call("echo-id", name, arguments).unwrap()
}

/// Retains signed provider metadata and exact result identities in both transport modes.
#[tokio::test]
async fn tool_probe_replays_real_signed_response_before_sending_result() {
    let mut call = match echo_call("echo", json!({"text":"ping"})) { AiResponseEvent::Part(part) => part, _ => unreachable!() };
    call.providerData.geminiThoughtSignature = Some("opaque-signature".into());
    for stream in [true, false] {
        let requests = Arc::new(Mutex::new(Vec::new()));
        let mut service: Box<dyn AIService> = Box::new(ToolProbeService { requests: requests.clone(), responses: VecDeque::from([Ok(vec![AiResponseEvent::Part(call.clone())]), Ok(vec![AiResponseEvent::text("ping")])]) });
        ModelConfigConnectionTester::testToolCall(&mut service, &[], stream).await.unwrap();
        let requests = requests.lock().unwrap();
        assert_eq!(requests.len(), 2);
        let history = &requests[1].chat_history;
        let call = history[2].parts.iter().find(|part| part.toolName.as_deref() == Some("echo")).unwrap();
        assert_eq!(call.providerData.geminiThoughtSignature.as_deref(), Some("opaque-signature"));
        assert_eq!(history[3].parts[0].toolCallId, call.toolCallId);
        assert_eq!(history[3].parts[0].content, "ping");
        assert!(requests.iter().all(|request| request.stream == stream && !request.enable_retry));
    }
}

/// Rejects missing, unexpected, malformed and repeated semantic calls before continuation.
#[tokio::test]
async fn tool_probe_rejects_invalid_calls_before_continuation() {
    for response in [vec![AiResponseEvent::text("I cannot call tools.")], vec![echo_call("other", json!({"text":"ping"}))], vec![echo_call("echo", json!({"text":"wrong"}))], vec![echo_call("echo", json!({}))], vec![echo_call("echo", json!({"text":"ping"})), crate::chat::llmprovider::ProviderResponse::native_tool_call("second", "echo", json!({"text":"ping"})).unwrap()]] {
        let requests = Arc::new(Mutex::new(Vec::new()));
        let mut service: Box<dyn AIService> = Box::new(ToolProbeService { requests: requests.clone(), responses: VecDeque::from([Ok(response)]) });
        assert!(ModelConfigConnectionTester::testToolCall(&mut service, &[], false).await.is_err());
        assert_eq!(requests.lock().unwrap().len(), 1);
    }
}

/// Reports failures from either request rather than accepting an incomplete tool round trip.
#[tokio::test]
async fn tool_probe_propagates_errors_from_both_requests() {
    for fail_first in [true, false] {
        let error = AiServiceError::RequestFailed("probe failed".into());
        let mut responses = VecDeque::new();
        if !fail_first {
            responses.push_back(Ok(vec![echo_call("echo", json!({"text":"ping"}))]));
        }
        responses.push_back(Err(error.clone()));
        let requests = Arc::new(Mutex::new(Vec::new()));
        let mut service: Box<dyn AIService> = Box::new(ToolProbeService {
            requests: requests.clone(),
            responses,
        });
        assert_eq!(
            ModelConfigConnectionTester::testToolCall(&mut service, &[], true).await,
            Err(error.to_string()),
        );
        assert_eq!(requests.lock().unwrap().len(), if fail_first { 1 } else { 2 });
    }
}

#[test]
fn connection_probe_sets_one_output_limit_for_each_protocol() {
    for (provider, field) in [
        (ApiProviderType::OPENAI, "max_completion_tokens"),
        (ApiProviderType::OPENAI_RESPONSES, "max_output_tokens"),
        (ApiProviderType::OPENAI_RESPONSES_GENERIC, "max_output_tokens"),
        (ApiProviderType::DEEPSEEK, "max_tokens"),
        (ApiProviderType::GOOGLE, "max_tokens"),
        (ApiProviderType::ANTHROPIC, "max_tokens"),
    ] {
        let parameters = ModelConfigConnectionTester::testParameters(&provider, Vec::new());
        assert_eq!(parameters.len(), 1);
        assert_eq!(parameters[0].apiName, field);
        assert_eq!(parameters[0].currentValue, json!(1024));
        assert!(parameters[0].isEnabled);
    }
}

#[test]
fn connection_probe_replaces_large_limits_without_changing_model_parameters() {
    let mut configured = Vec::new();
    for field in ["max_tokens", "max_output_tokens", "max_completion_tokens", "maxOutputTokens"] {
        configured.push(ModelParameter::new(
            field.to_string(),
            field.to_string(),
            field.to_string(),
            json!(943716),
            json!(943716),
            true,
            ParameterValueType::INT,
        ));
    }
    let temperature = ModelParameter::new(
        "temperature".to_string(),
        "Temperature".to_string(),
        "temperature".to_string(),
        json!(1.0),
        json!(0.2),
        true,
        ParameterValueType::FLOAT,
    );
    configured.push(temperature.clone());
    let parameters = ModelConfigConnectionTester::testParameters(
        &ApiProviderType::OPENAI_RESPONSES,
        configured.clone(),
    );
    assert_eq!(parameters.len(), 2);
    assert_eq!(parameters[0], temperature);
    assert_eq!(parameters[1].apiName, "max_output_tokens");
    assert_eq!(parameters[1].currentValue, json!(1024));
    assert_eq!(configured.len(), 5);
    assert_eq!(configured[0].currentValue, json!(943716));
}

#[test]
fn responses_connection_probe_serializes_its_output_budget() {
    use crate::chat::llmprovider::AIService::SendMessageRequest;
    use crate::chat::llmprovider::OpenAIProvider::OpenAIProvider;
    use crate::chat::llmprovider::OpenAIResponsesProvider::OpenAIResponsesPayloadAdapter;
    use crate::chat::llmprovider::ThinkingDialect::RequestThinking;
    use operit_model::PromptTurn::{PromptTurn, PromptTurnKind};

    let provider = OpenAIProvider::new(
        "https://example.test/v1".to_string(),
        String::new().into(),
        "test-model".to_string(),
        "OPENAI".to_string(),
        Vec::new(),
        false,
    );
    let request = SendMessageRequest {
        chat_history: vec![PromptTurn::new(PromptTurnKind::USER, "Hi")],
        model_parameters: ModelConfigConnectionTester::testParameters(
            &ApiProviderType::OPENAI_RESPONSES,
            Vec::new(),
        ),
        thinking: RequestThinking::default(),
        stream: false,
        available_tools: Vec::new(),
        preserve_think_in_history: false,
        enable_retry: false,
        on_non_fatal_error: None,
        on_tool_invocation: None,
    };
    let body = OpenAIResponsesPayloadAdapter::to_responses_request(
        provider.create_request_body(&request).unwrap(),
    );
    assert_eq!(body["max_output_tokens"], json!(1024));
    assert!(body.get("max_tokens").is_none());
    assert!(body.get("max_completion_tokens").is_none());
}

/// Rejects deferred producer failures even when partial text arrived without an error callback.
#[tokio::test]
async fn connection_probe_rejects_failure_reported_during_collection() {
    for chunks in [Vec::new(), vec!["unfinished answer".to_string()]] {
        let failure = TerminalFailureState::new();
        let producer_failure = failure.clone();
        let error = AiServiceError::ConnectionFailed("transport closed".to_string());
        let producer_error = error.to_string();
        let stream = FnStream::new(move |emit| {
            let chunks = chunks.clone();
            let failure = producer_failure.clone();
            let error = producer_error.clone();
            Box::pin(async move {
                for chunk in chunks {
                    emit(AiResponseEvent::text(chunk));
                }
                failure.set(error);
            })
        });
        let response = Box::new(ColdAiResponseStream::new(stream, failure));

        assert_eq!(
            ModelConfigConnectionTester::verifyTestResponse(response).await,
            Err(error.to_string()),
        );
    }
}

/// Accepts successful completion for both empty responses and responses with text.
#[tokio::test]
async fn connection_probe_accepts_successful_completion() {
    for chunks in [Vec::new(), vec!["answer".to_string()]] {
        let expected = chunks.concat();
        let parts = ModelConfigConnectionTester::verifyTestResponse(response_stream_from_chunks(chunks)).await.unwrap();
        assert_eq!(operit_model::MessagePartCodec::MessagePartCodec::visibleText(&parts), expected);
    }
}

use super::ModelConnectionTestOutcome;
use crate::chat::llmprovider::MediaCapabilityProbe::MediaCapabilityProbe;

/// A verbose answer to a closed-form probe is UNVERIFIED, not a pass, and a
/// digit-word answer to the audio probe passes.
#[tokio::test]
async fn media_probe_returns_unverified_when_the_code_does_not_match() {
    let capabilities = ModelCapabilities {
        directImage: true,
        directAudio: true,
        directVideo: true,
        toolCall: false,
    };
    let requests = Arc::new(Mutex::new(Vec::new()));
    let service: Box<dyn AIService> = Box::new(ToolProbeService {
        requests: requests.clone(),
        responses: VecDeque::from([
            Ok(vec!["OK".into()]),
            Ok(vec!["The code is 7K2Q.".into()]),
            Ok(vec!["three seven five".into()]),
            Ok(vec!["M4XP".into()]),
        ]),
    });
    let items = ModelConfigConnectionTester::testService(
        service,
        &capabilities,
        ModelConfigConnectionTester::testParameters(&ApiProviderType::OPENAI, Vec::new()),
        false,
        None,
    )
    .await;
    assert_eq!(items.len(), 4);
    assert_eq!(items[0].r#type, super::ModelConnectionTestType::CHAT);
    assert_eq!(items[0].outcome, ModelConnectionTestOutcome::PASSED);
    assert!(items[0].success);
    assert_eq!(items[1].r#type, super::ModelConnectionTestType::IMAGE);
    assert_eq!(items[1].outcome, ModelConnectionTestOutcome::UNVERIFIED);
    assert!(!items[1].success);
    assert_eq!(items[2].r#type, super::ModelConnectionTestType::AUDIO);
    assert_eq!(items[2].outcome, ModelConnectionTestOutcome::PASSED);
    assert_eq!(items[3].r#type, super::ModelConnectionTestType::VIDEO);
    assert_eq!(items[3].outcome, ModelConnectionTestOutcome::PASSED);

    let requests = requests.lock().unwrap();
    assert!(requests[1].chat_history[0]
        .content
        .contains(MediaCapabilityProbe::IMAGE_PROMPT));
    assert!(requests[2].chat_history[0]
        .content
        .contains(MediaCapabilityProbe::AUDIO_PROMPT));
    assert!(requests[3].chat_history[0]
        .content
        .contains(MediaCapabilityProbe::VIDEO_PROMPT));
}

/// A function test forces the media probe even when the bound model does not
/// declare direct media capability.
#[tokio::test]
async fn media_probe_is_forced_for_function_tests() {
    let capabilities = ModelCapabilities {
        directImage: false,
        directAudio: false,
        directVideo: false,
        toolCall: false,
    };
    let requests = Arc::new(Mutex::new(Vec::new()));
    let service: Box<dyn AIService> = Box::new(ToolProbeService {
        requests: requests.clone(),
        responses: VecDeque::from([Ok(vec!["OK".into()]), Ok(vec!["7K2Q".into()])]),
    });
    let items = ModelConfigConnectionTester::testService(
        service,
        &capabilities,
        ModelConfigConnectionTester::testParameters(&ApiProviderType::OPENAI, Vec::new()),
        false,
        Some(super::ModelConnectionTestType::IMAGE),
    )
    .await;
    assert_eq!(items.len(), 2);
    assert_eq!(items[1].r#type, super::ModelConnectionTestType::IMAGE);
    assert_eq!(items[1].outcome, ModelConnectionTestOutcome::PASSED);
    assert!(items[1].success);
}
