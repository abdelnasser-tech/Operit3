use std::collections::HashMap;
use serde_json::{json, Map, Value};
use operit_model::MessagePart::{MessagePart, MessagePartKind};
use operit_model::MessagePartCodec::MessagePartCodec;
use operit_model::PromptTurn::{PromptTurn, PromptTurnKind};
use operit_model::ToolPrompt::ToolPrompt;
use super::ProviderResponse::is_tool_history_boundary;

/// Provider wire-format tool call id, max 64 chars.
///
/// Internal ids stay full-length and untouched (unlimited tools, thinking,
/// context, parameters). Only the id sent to a provider is normalized:
/// ids already within 64 chars pass through exactly; longer ids become a
/// sanitized head plus a deterministic 128-bit hash of the full id, so the
/// tool call and its tool result always map to the same wire id on every
/// request and retry. Dec 13, 2026: Meta via OpenRouter rejected
/// input[3].call_id length > 64 (scoped ids are uuid prefix + provider id).
pub fn wire_tool_call_id(raw: &str) -> String {
    // Composite "call_id|item_id" ids: the call_id is the first segment.
    let raw = raw.split('|').next().unwrap_or_default();
    let valid = !raw.is_empty()
        && raw.chars().count() <= 64
        && raw
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '-');
    if valid {
        return raw.to_string();
    }
    if raw.is_empty() {
        return "call_empty".to_string();
    }
    let head: String = raw
        .chars()
        .take(31)
        .map(|ch| {
            if (ch.is_ascii_alphanumeric() || ch == '_' || ch == '-') {
                ch
            } else {
                '_'
            }
        })
        .collect();
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(raw.as_bytes());
    let hash: String = digest.iter().take(16).map(|b| format!("{b:02x}")).collect();
    format!("{head}_{hash}")
}

/// Compiles provider-neutral semantic history once and maps fields into vendor requests.
pub struct StructuredToolCallBridge;

impl StructuredToolCallBridge {
    /// Serializes native tool declarations for token accounting.
    pub fn buildToolsJson(tools: Option<&[ToolPrompt]>) -> Option<String> {
        tools.filter(|tools| !tools.is_empty()).map(|tools| Self::buildToolDefinitions(tools).to_string())
    }

    /// Builds the shared native tool schema.
    pub fn buildToolsArray(tools: Option<&[ToolPrompt]>) -> Value {
        Self::buildToolDefinitions(tools.unwrap_or(&[]))
    }

    /// Reserves one adjacent result turn per native call batch, preserving result arrival order.
    pub fn compileHistoryForProvider(history: &[PromptTurn], native: bool) -> Vec<PromptTurn> {
        let mut compiled = Vec::with_capacity(history.len());
        let mut pending = HashMap::<&str, (usize, String)>::new();
        for turn in history {
            let boundary = is_tool_history_boundary(&turn.kind);
            if boundary { pending.clear(); }
            if turn.parts.is_empty() { compiled.push(turn.clone()); continue; }
            let mut current = (!turn.content.is_empty()).then(|| {
                let mut authored = turn.clone();
                authored.parts.clear();
                compiled.push(authored);
                compiled.len() - 1
            });
            for original in &turn.parts {
                if original.kind == MessagePartKind::ToolCall && !original.isValidatedToolCall() { continue; }
                let mut part = original.clone();
                let kind = if part.kind == MessagePartKind::ToolResult {
                    let Some(id) = original.toolCallId.as_deref().filter(|id| !id.is_empty() && !part.incomplete) else { continue; };
                    if let Some(content) = part.attributes.remove("model_content") { part.content = content; }
                    part.attributes.remove("display");
                    part.attributes.remove("result_data");
                    if let Some((slot, name)) = pending.remove(id) {
                        part.toolName = Some(name);
                        compiled[slot].parts.push(part);
                        current = None;
                        continue;
                    }
                    PromptTurnKind::TOOL_RESULT
                } else if boundary { turn.kind.clone() } else { PromptTurnKind::ASSISTANT };
                if current.is_none_or(|index| compiled[index].kind != kind) {
                    current = Some(compiled.len());
                    compiled.push(PromptTurn::from_parts(kind, Vec::new()));
                }
                let index = current.expect("current turn exists");
                if native && part.kind == MessagePartKind::ToolCall {
                    let slot = index + 1;
                    if slot == compiled.len() {
                        compiled.push(PromptTurn::from_parts(PromptTurnKind::TOOL_RESULT, Vec::new()));
                    }
                    let id = original.toolCallId.as_deref().expect("validated call has an ID");
                    pending.insert(id, (slot, Self::toolFunction(&part).0));
                }
                compiled[index].parts.push(part);
            }
        }
        if native {
            let mut afterResults = false;
            compiled.retain(|turn| {
                if turn.kind == PromptTurnKind::TOOL_RESULT && turn.parts.is_empty() { return false; }
                if afterResults && Self::isLayoutOnly(turn) { return false; }
                afterResults = turn.kind == PromptTurnKind::TOOL_RESULT;
                true
            });
        }
        compiled
    }

    /// Distinguishes layout between results from authored text, reasoning and provider metadata.
    fn isLayoutOnly(turn: &PromptTurn) -> bool {
        turn.kind == PromptTurnKind::ASSISTANT && turn.content.is_empty() && turn.metadata.is_empty()
            && !turn.parts.is_empty() && turn.parts.iter().all(|part| {
                part.kind == MessagePartKind::Markdown && part.content.trim().is_empty()
                    && part.attributes.is_empty() && part.providerData.is_empty()
            })
    }

    /// Maps canonical arguments to the provider-visible function schema, including package tools.
    pub fn toolCall(part: &MessagePart) -> Value {
        let (name, arguments) = Self::toolFunction(part);
        json!({"id": wire_tool_call_id(part.toolCallId.as_deref().unwrap_or_default()), "type": "function", "function": {"name": name, "arguments": arguments.to_string()}})
    }

    /// Resolves package proxy names while retaining the original argument value types.
    pub fn toolFunction(part: &MessagePart) -> (String, Value) {
        let name = part.toolName.as_deref().expect("tool call requires a name");
        let arguments = part.arguments.as_ref().expect("tool call requires typed arguments");
        let (name, arguments) = if name.contains(':') {
            ("package_proxy", json!({"tool_name": name, "params": arguments.to_provider()}))
        } else { (name, arguments.to_provider()) };
        (name.to_string(), arguments)
    }

    /// Maps semantic history to OpenAI chat fields or to the explicitly selected text protocol.
    pub fn buildMessagesValueForProvider(history: &[PromptTurn], preserveThinking: bool, native: bool) -> Value {
        Self::buildMessagesValueFromCompiled(Self::compileHistoryForProvider(history, native), preserveThinking, native)
    }

    /// Encodes already compiled semantic turns without another history normalization pass.
    pub fn buildMessagesValueFromCompiled(history: Vec<PromptTurn>, preserveThinking: bool, native: bool) -> Value {
        Self::encodeMessages(history, preserveThinking, native, false)
    }

    /// Replays reasoning in the required vendor field for either native or XML tool protocols.
    pub(crate) fn buildMessagesWithReasoning(history: Vec<PromptTurn>, preserveThinking: bool, native: bool) -> Value {
        Self::encodeMessages(history, preserveThinking, native, true)
    }

    /// Keeps thinking replay independent of the selected tool-call representation.
    fn encodeMessages(history: Vec<PromptTurn>, preserveThinking: bool, native: bool, reasoningField: bool) -> Value {
        let mut messages = Vec::new();
        for turn in history {
            let role = match turn.kind {
                PromptTurnKind::SYSTEM => "system",
                PromptTurnKind::ASSISTANT | PromptTurnKind::TOOL_CALL => "assistant",
                _ => "user",
            };
            if !native {
                let mut reasoning = String::new();
                let parts: Vec<_> = turn.parts.into_iter().filter(|part| {
                    if part.kind != MessagePartKind::Thinking { return true; }
                    if preserveThinking { reasoning.push_str(&part.content); }
                    preserveThinking && !reasoningField
                }).collect();
                let content = format!("{}{}", turn.content, MessagePartCodec::assistantMarkup(&parts));
                let mut message = json!({"role": role, "content": content});
                if reasoningField && role == "assistant" {
                    message["reasoning_content"] = json!(reasoning);
                    if content.trim().is_empty() { message["content"] = json!("[Empty]"); }
                }
                messages.push(message);
                continue;
            }
            if turn.kind == PromptTurnKind::TOOL_RESULT {
                for part in &turn.parts {
                    let id = part.toolCallId.as_deref().expect("tool results require the call identity");
                    messages.push(json!({"role": "tool", "tool_call_id": wire_tool_call_id(id), "content": part.content}));
                }
                continue;
            }
            let mut text = turn.content;
            let mut reasoning = String::new();
            let mut calls = Vec::new();
            let mut providerData = Vec::new();
            for part in turn.parts {
                if !part.providerData.is_empty() { providerData.push(part.providerData.clone()); }
                match part.kind {
                    MessagePartKind::Markdown | MessagePartKind::Status => text.push_str(&part.content),
                    MessagePartKind::Thinking if preserveThinking => reasoning.push_str(&part.content),
                    MessagePartKind::ToolCall if !part.incomplete => {
                        calls.push(Self::toolCall(&part));
                    }
                    _ => {}
                }
            }
            let mut message = json!({"role": role, "content": text});
            if role == "assistant" && text.is_empty() && reasoning.is_empty() && calls.is_empty() && providerData.is_empty() { continue; }
            if !reasoning.is_empty() { message["reasoning_content"] = json!(reasoning); }
            if !calls.is_empty() { message["tool_calls"] = json!(calls); }
            if !providerData.is_empty() { message["operit_provider_data"] = json!(providerData); }
            if reasoningField && role == "assistant" {
                message["reasoning_content"] = json!(reasoning);
                if text.trim().is_empty() {
                    message["content"] = if calls.is_empty() { json!("[Empty]") } else { Value::Null };
                }
            }
            messages.push(message);
        }
        Value::Array(messages)
    }

    /// Serializes provider fields only at a JSON request boundary.
    pub fn buildMessagesJsonForProvider(history: &[PromptTurn], thinking: bool, native: bool) -> String {
        Self::buildMessagesValueForProvider(history, thinking, native).to_string()
    }

    /// Serializes native provider history for diagnostic consumers.
    pub fn buildMessagesJson(history: &[PromptTurn], thinking: bool) -> String {
        Self::buildMessagesJsonForProvider(history, thinking, true)
    }

    /// Produces local-runtime history using the same canonical provider compiler.
    pub fn buildMnnChatHistory(history: &[PromptTurn], thinking: bool) -> Vec<(String, String)> {
        Self::buildMessagesValueForProvider(history, thinking, true).as_array().expect("messages are an array").iter().map(|message| {
            if message.as_object().expect("message is an object").len() == 2 {
                (message["role"].as_str().expect("role is text").into(), message["content"].as_str().expect("content is text").into())
            } else { ("json".into(), message.to_string()) }
        }).collect()
    }

    /// Encodes tool declarations with their existing structured parameter schemas.
    fn buildToolDefinitions(toolPrompts: &[ToolPrompt]) -> Value {
        Value::Array(
            toolPrompts
                .iter()
                .map(|tool| {
                    let fullDescription = if !tool.details.is_empty() {
                        format!("{}\n{}", tool.description, tool.details)
                    } else {
                        tool.description.clone()
                    };
                    json!({
                        "type": "function",
                        "function": {
                            "name": tool.name,
                            "description": fullDescription,
                            "parameters": Self::buildSchemaFromStructured(tool.parametersStructured.as_deref().unwrap_or(&[])),
                        }
                    })
                })
                .collect(),
        )
    }

    /// Retains declared parameter types, required fields and defaults.
    fn buildSchemaFromStructured(
        params: &[operit_model::ToolPrompt::ToolParameterSchema],
    ) -> Value {
        let mut properties = Map::new();
        let mut required = Vec::new();
        for param in params {
            let mut property = Map::new();
            property.insert("type".to_string(), json!(param.r#type));
            property.insert("description".to_string(), json!(param.description));
            if let Some(default) = &param.default {
                property.insert("default".to_string(), json!(default));
            }
            properties.insert(param.name.clone(), Value::Object(property));
            if param.required {
                required.push(Value::String(param.name.clone()));
            }
        }
        let mut schema = Map::new();
        schema.insert("type".to_string(), json!("object"));
        schema.insert("properties".to_string(), Value::Object(properties));
        schema.insert("required".to_string(), Value::Array(required));
        Value::Object(schema)
    }

}

#[cfg(test)]
mod wire_tool_call_id_tests {
    use super::wire_tool_call_id;

    #[test]
    fn short_ids_pass_through_exactly() {
        assert_eq!(wire_tool_call_id("call_1"), "call_1");
        let exact = "a".repeat(64);
        assert_eq!(wire_tool_call_id(&exact), exact);
    }

    #[test]
    fn long_ids_normalize_to_64_deterministically() {
        // Scoped id shape: 32-char uuid prefix + provider id, over 64.
        let raw = format!("{}_{}", "0123456789abcdef0123456789abcdef", "call_".to_string() + &"x".repeat(60));
        let wire = wire_tool_call_id(&raw);
        assert_eq!(wire.chars().count(), 64);
        assert_eq!(wire, wire_tool_call_id(&raw), "call and result must map identically");
        assert!(wire.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'));
    }

    #[test]
    fn distinct_long_ids_do_not_collide() {
        let a = wire_tool_call_id(&format!("{}_call_{}", "a".repeat(40), "1".repeat(60)));
        let b = wire_tool_call_id(&format!("{}_call_{}", "a".repeat(40), "2".repeat(60)));
        assert_ne!(a, b);
    }

    #[test]
    fn composite_id_uses_first_segment() {
        assert_eq!(wire_tool_call_id("call_abc|item_xyz"), "call_abc");
        assert_eq!(
            wire_tool_call_id("call_abc|item_xyz"),
            wire_tool_call_id("call_abc"),
            "call and result forms must map identically"
        );
    }

    #[test]
    fn invalid_chars_sanitize_within_pattern() {
        let wire = wire_tool_call_id("call.with:bad/chars and spaces");
        assert!(wire.chars().count() <= 64);
        assert!(wire.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-'));
    }

    #[test]
    fn huge_and_unicode_ids_never_panic() {
        for raw in ["x".repeat(100_000), "工具".repeat(100), String::new()] {
            assert!(wire_tool_call_id(&raw).chars().count() <= 64);
        }
    }
}
