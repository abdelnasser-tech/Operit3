use std::collections::{HashMap, HashSet};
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
        if native { Self::sanitizeToolMessagePairs(Value::Array(messages)) } else { Value::Array(messages) }
    }

    /// Enforces the OpenAI-compatible tool protocol on the final message array so no
    /// provider can reject a request for tool pairing: every assistant message with
    /// tool_calls is followed by exactly one tool message per call id. Missing results
    /// get a placeholder, duplicate call ids collapse to the first occurrence, and any
    /// stray tool message becomes a labelled user note instead of an orphan tool turn.
    pub fn sanitizeToolMessagePairs(messages: Value) -> Value {
        let list = match messages.as_array() {
            Some(list) => list.clone(),
            None => return messages,
        };
        let mut out: Vec<Value> = Vec::with_capacity(list.len());
        let mut usedIds: HashSet<String> = HashSet::new();
        let mut i = 0usize;
        while i < list.len() {
            let message = &list[i];
            let role = message.get("role").and_then(Value::as_str).unwrap_or("");
            if role == "assistant" {
                let calls = message.get("tool_calls").and_then(Value::as_array).cloned().unwrap_or_default();
                if calls.is_empty() {
                    out.push(message.clone());
                    i += 1;
                    continue;
                }
                // Original ids match the following tool block. Final ids are
                // unique across the whole request, so a repeated id from a
                // variant, branch switch, or import is renamed with its result
                // instead of colliding with the earlier call.
                let mut ids: Vec<(String, String)> = Vec::new();
                let mut uniqueCalls: Vec<Value> = Vec::new();
                for call in &calls {
                    let id = call.get("id").and_then(Value::as_str).unwrap_or("");
                    if id.is_empty() || ids.iter().any(|(existing, _)| existing.as_str() == id) { continue; }
                    let finalId = Self::uniqueWireId(id, &mut usedIds);
                    let mut call = call.clone();
                    call["id"] = json!(finalId);
                    ids.push((id.to_string(), finalId));
                    uniqueCalls.push(call);
                }
                let mut block: Vec<Value> = Vec::new();
                let mut j = i + 1;
                while j < list.len() && list[j].get("role").and_then(Value::as_str) == Some("tool") {
                    block.push(list[j].clone());
                    j += 1;
                }
                let mut orderedTools: Vec<Value> = Vec::new();
                let mut used = vec![false; block.len()];
                for (originalId, finalId) in &ids {
                    let mut matched = false;
                    for (index, tool) in block.iter().enumerate() {
                        if used[index] { continue; }
                        if tool.get("tool_call_id").and_then(Value::as_str) == Some(originalId.as_str()) {
                            used[index] = true;
                            let mut tool = tool.clone();
                            tool["tool_call_id"] = json!(finalId);
                            orderedTools.push(tool);
                            matched = true;
                            break;
                        }
                    }
                    if !matched {
                        orderedTools.push(json!({"role": "tool", "tool_call_id": finalId, "content": "[tool result unavailable]"}));
                    }
                }
                let mut leftovers: Vec<Value> = Vec::new();
                for (index, tool) in block.iter().enumerate() {
                    if !used[index] { leftovers.push(tool.clone()); }
                }
                let mut assistant = message.clone();
                if let Some(object) = assistant.as_object_mut() {
                    if uniqueCalls.is_empty() { object.remove("tool_calls"); } else { object.insert("tool_calls".to_string(), Value::Array(uniqueCalls)); }
                }
                let hasCalls = assistant.get("tool_calls").is_some();
                let emptyAssistant = assistant.get("content").and_then(Value::as_str).is_none_or(|text| text.trim().is_empty())
                    && assistant.get("reasoning_content").and_then(Value::as_str).is_none_or(|text| text.is_empty());
                if hasCalls || !emptyAssistant { out.push(assistant); }
                out.extend(orderedTools);
                for tool in leftovers {
                    let id = tool.get("tool_call_id").and_then(Value::as_str).unwrap_or("");
                    let content = tool.get("content").map(|value| value.as_str().map(str::to_string).unwrap_or_else(|| value.to_string())).unwrap_or_default();
                    out.push(json!({"role": "user", "content": format!("[previous tool result {}]\n{}", id, content)}));
                }
                i = j;
                continue;
            }
            if role == "tool" {
                let id = message.get("tool_call_id").and_then(Value::as_str).unwrap_or("");
                let content = message.get("content").map(|value| value.as_str().map(str::to_string).unwrap_or_else(|| value.to_string())).unwrap_or_default();
                out.push(json!({"role": "user", "content": format!("[previous tool result {}]\n{}", id, content)}));
                i += 1;
                continue;
            }
            out.push(message.clone());
            i += 1;
        }
        Value::Array(out)
    }

    /// Returns the id unchanged when unused, else a suffixed variant within 64 chars.
    fn uniqueWireId(id: &str, used: &mut HashSet<String>) -> String {
        if used.insert(id.to_string()) { return id.to_string(); }
        for ordinal in 2usize.. {
            let suffix = format!("_{ordinal}");
            let head: String = id.chars().take(64usize.saturating_sub(suffix.len())).collect();
            let candidate = format!("{head}{suffix}");
            if used.insert(candidate.clone()) { return candidate; }
        }
        unreachable!("ordinal space is unbounded")
    }

    /// Extracts plain text from a Claude tool_result content value for note conversion.
    fn claudeResultText(content: Option<&Value>) -> String {
        match content {
            Some(Value::String(text)) => text.clone(),
            Some(Value::Array(blocks)) => blocks.iter()
                .filter_map(|block| block.get("text").and_then(Value::as_str))
                .collect::<Vec<_>>().join("\n"),
            Some(value) => value.to_string(),
            None => String::new(),
        }
    }

    /// Enforces Anthropic tool pairing on the final message array: every tool_use
    /// block is answered by exactly one tool_result block at the start of the next
    /// user message. Missing results get a placeholder, duplicate ids are renamed
    /// with their result, and stray tool_result blocks become labelled text.
    pub fn sanitizeClaudeToolPairs(messages: Vec<Value>) -> Vec<Value> {
        let mut out: Vec<Value> = Vec::with_capacity(messages.len());
        let mut usedIds: HashSet<String> = HashSet::new();
        let mut i = 0usize;
        while i < messages.len() {
            let message = &messages[i];
            let role = message.get("role").and_then(Value::as_str).unwrap_or("");
            let blocks = message.get("content").and_then(Value::as_array).cloned();
            let Some(blocks) = blocks else { out.push(message.clone()); i += 1; continue; };
            if role == "assistant" {
                let mut calls: Vec<(String, String)> = Vec::new();
                let mut kept: Vec<Value> = Vec::new();
                for block in &blocks {
                    if block.get("type").and_then(Value::as_str) == Some("tool_use") {
                        let id = block.get("id").and_then(Value::as_str).unwrap_or("");
                        if id.is_empty() || calls.iter().any(|(existing, _)| existing.as_str() == id) { continue; }
                        let finalId = Self::uniqueWireId(id, &mut usedIds);
                        let mut block = block.clone();
                        block["id"] = json!(finalId);
                        calls.push((id.to_string(), finalId));
                        kept.push(block);
                    } else { kept.push(block.clone()); }
                }
                if calls.is_empty() {
                    if !kept.is_empty() { out.push(json!({"role": role, "content": kept})); }
                    i += 1;
                    continue;
                }
                out.push(json!({"role": role, "content": kept}));
                let mut results: Vec<Value> = Vec::new();
                let mut rest: Vec<Value> = Vec::new();
                let mut consumedNext = false;
                if i + 1 < messages.len() && messages[i + 1].get("role").and_then(Value::as_str) == Some("user") {
                    if let Some(nextBlocks) = messages[i + 1].get("content").and_then(Value::as_array) {
                        consumedNext = true;
                        let mut pool: Vec<Value> = Vec::new();
                        for block in nextBlocks {
                            if block.get("type").and_then(Value::as_str) == Some("tool_result") { pool.push(block.clone()); }
                            else { rest.push(block.clone()); }
                        }
                        let mut used = vec![false; pool.len()];
                        for (originalId, finalId) in &calls {
                            let mut matched = false;
                            for (index, block) in pool.iter().enumerate() {
                                if used[index] { continue; }
                                if block.get("tool_use_id").and_then(Value::as_str) == Some(originalId.as_str()) {
                                    used[index] = true;
                                    let mut block = block.clone();
                                    block["tool_use_id"] = json!(finalId);
                                    results.push(block);
                                    matched = true;
                                    break;
                                }
                            }
                            if !matched {
                                results.push(json!({"type": "tool_result", "tool_use_id": finalId, "content": [{"type": "text", "text": "[tool result unavailable]"}], "is_error": true}));
                            }
                        }
                        for (index, block) in pool.iter().enumerate() {
                            if !used[index] {
                                let id = block.get("tool_use_id").and_then(Value::as_str).unwrap_or("");
                                rest.push(json!({"type": "text", "text": format!("[previous tool result {}]\n{}", id, Self::claudeResultText(block.get("content")))}));
                            }
                        }
                    }
                }
                if !consumedNext {
                    for (_, finalId) in &calls {
                        results.push(json!({"type": "tool_result", "tool_use_id": finalId, "content": [{"type": "text", "text": "[tool result unavailable]"}], "is_error": true}));
                    }
                }
                results.extend(rest);
                out.push(json!({"role": "user", "content": results}));
                i += if consumedNext { 2 } else { 1 };
                continue;
            }
            if role == "user" {
                let kept: Vec<Value> = blocks.iter().map(|block| {
                    if block.get("type").and_then(Value::as_str) == Some("tool_result") {
                        let id = block.get("tool_use_id").and_then(Value::as_str).unwrap_or("");
                        json!({"type": "text", "text": format!("[previous tool result {}]\n{}", id, Self::claudeResultText(block.get("content")))})
                    } else { block.clone() }
                }).collect();
                if !kept.is_empty() { out.push(json!({"role": role, "content": kept})); }
                i += 1;
                continue;
            }
            out.push(message.clone());
            i += 1;
        }
        out
    }

    /// Enforces Gemini function pairing on the final contents array: every
    /// functionCall part in a model content is answered by exactly one
    /// functionResponse part in the next user content, matched by id when
    /// present and by name otherwise. Missing responses get a placeholder,
    /// duplicate ids are renamed with their response, a response with no
    /// name takes the call name, and stray responses become labelled text.
    /// Other parts keep their place so role alternation is preserved.
    pub fn sanitizeGeminiToolPairs(contents: Vec<Value>) -> Vec<Value> {
        let mut out: Vec<Value> = Vec::with_capacity(contents.len());
        let mut usedIds: HashSet<String> = HashSet::new();
        let mut i = 0usize;
        while i < contents.len() {
            let content = &contents[i];
            let role = content.get("role").and_then(Value::as_str).unwrap_or("");
            let parts = content.get("parts").and_then(Value::as_array).cloned();
            let Some(parts) = parts else { out.push(content.clone()); i += 1; continue; };
            if role == "model" {
                // (original id, final id, name)
                let mut calls: Vec<(Option<String>, Option<String>, String)> = Vec::new();
                let mut kept: Vec<Value> = Vec::new();
                for part in &parts {
                    if let Some(call) = part.get("functionCall") {
                        let id = call.get("id").and_then(Value::as_str).filter(|id| !id.is_empty()).map(str::to_string);
                        if let Some(id) = &id {
                            if calls.iter().any(|(existing, _, _)| existing.as_deref() == Some(id.as_str())) { continue; }
                        }
                        let name = call.get("name").and_then(Value::as_str).unwrap_or("").to_string();
                        let finalId = id.as_deref().map(|id| Self::uniqueWireId(id, &mut usedIds));
                        let mut part = part.clone();
                        if let Some(finalId) = &finalId { part["functionCall"]["id"] = json!(finalId); }
                        calls.push((id, finalId, name));
                        kept.push(part);
                    } else { kept.push(part.clone()); }
                }
                if calls.is_empty() {
                    if !kept.is_empty() { out.push(json!({"role": role, "parts": kept})); }
                    i += 1;
                    continue;
                }
                out.push(json!({"role": role, "parts": kept}));
                let placeholder = |finalId: &Option<String>, name: &str| {
                    let mut response = json!({"name": name, "response": {"result": "[tool result unavailable]"}});
                    if let Some(finalId) = finalId { response["id"] = json!(finalId); }
                    json!({"functionResponse": response})
                };
                let mut consumedNext = false;
                if i + 1 < contents.len() && contents[i + 1].get("role").and_then(Value::as_str) == Some("user") {
                    if let Some(nextParts) = contents[i + 1].get("parts").and_then(Value::as_array) {
                        consumedNext = true;
                        let mut pool: Vec<Value> = Vec::new();
                        let mut rest: Vec<Value> = Vec::new();
                        for part in nextParts {
                            if part.get("functionResponse").is_some() { pool.push(part.clone()); }
                            else { rest.push(part.clone()); }
                        }
                        let mut used = vec![false; pool.len()];
                        let mut responses: Vec<Value> = Vec::new();
                        for (originalId, finalId, name) in &calls {
                            let mut matched = false;
                            for (index, part) in pool.iter().enumerate() {
                                if used[index] { continue; }
                                let response = &part["functionResponse"];
                                let responseId = response.get("id").and_then(Value::as_str).filter(|id| !id.is_empty());
                                let responseName = response.get("name").and_then(Value::as_str).unwrap_or("");
                                let idMatches = match (originalId.as_deref(), responseId) {
                                    (Some(callId), Some(resultId)) => callId == resultId,
                                    _ => responseName == name.as_str(),
                                };
                                if idMatches {
                                    used[index] = true;
                                    let mut part = part.clone();
                                    if let Some(finalId) = finalId { part["functionResponse"]["id"] = json!(finalId); }
                                    if responseName.is_empty() { part["functionResponse"]["name"] = json!(name); }
                                    responses.push(part);
                                    matched = true;
                                    break;
                                }
                            }
                            if !matched { responses.push(placeholder(finalId, name)); }
                        }
                        for (index, part) in pool.iter().enumerate() {
                            if !used[index] {
                                let response = &part["functionResponse"];
                                let id = response.get("id").and_then(Value::as_str).unwrap_or("");
                                let text = response.pointer("/response/result").and_then(Value::as_str).unwrap_or("");
                                rest.push(json!({"text": format!("[previous tool result {}]\n{}", id, text)}));
                            }
                        }
                        responses.extend(rest);
                        out.push(json!({"role": "user", "parts": responses}));
                    }
                }
                if !consumedNext {
                    let responses: Vec<Value> = calls.iter().map(|(_, finalId, name)| placeholder(finalId, name)).collect();
                    out.push(json!({"role": "user", "parts": responses}));
                }
                i += if consumedNext { 2 } else { 1 };
                continue;
            }
            if role == "user" {
                let kept: Vec<Value> = parts.iter().map(|part| {
                    if let Some(response) = part.get("functionResponse") {
                        let id = response.get("id").and_then(Value::as_str).unwrap_or("");
                        let text = response.pointer("/response/result").and_then(Value::as_str).unwrap_or("");
                        json!({"text": format!("[previous tool result {}]\n{}", id, text)})
                    } else { part.clone() }
                }).collect();
                if !kept.is_empty() { out.push(json!({"role": role, "parts": kept})); }
                i += 1;
                continue;
            }
            out.push(content.clone());
            i += 1;
        }
        out
    }

    /// Enforces Responses function pairing on the final input array: every
    /// function_call item is answered by exactly one function_call_output
    /// with the same call_id before the next user, developer, or system
    /// message. Missing outputs get a placeholder, duplicate call ids are
    /// renamed with their output, a call with no id gets a recovered id,
    /// and stray outputs become labelled user notes. Assistant message and
    /// reasoning items between a call and its output are left in place.
    pub fn sanitizeResponsesToolPairs(input: Vec<Value>) -> Vec<Value> {
        let mut out: Vec<Value> = Vec::with_capacity(input.len());
        let mut usedIds: HashSet<String> = HashSet::new();
        // (original id, final id) in call order.
        let mut pending: Vec<(String, String)> = Vec::new();
        let mut recovered = 0usize;
        for item in input {
            let itemType = item.get("type").and_then(Value::as_str).unwrap_or("");
            match itemType {
                "function_call" => {
                    let originalId = item.get("call_id").and_then(Value::as_str).filter(|id| !id.is_empty())
                        .map(str::to_string)
                        .unwrap_or_else(|| { recovered += 1; format!("call_recovered_{recovered}") });
                    let finalId = Self::uniqueWireId(&originalId, &mut usedIds);
                    let mut item = item.clone();
                    item["call_id"] = json!(finalId);
                    pending.push((originalId, finalId));
                    out.push(item);
                }
                "function_call_output" => {
                    let originalId = item.get("call_id").and_then(Value::as_str).unwrap_or("");
                    if let Some(position) = pending.iter().position(|(existing, _)| existing.as_str() == originalId) {
                        let (_, finalId) = pending.remove(position);
                        let mut item = item.clone();
                        item["call_id"] = json!(finalId);
                        out.push(item);
                    } else {
                        let text = item.get("output").map(|value| value.as_str().map(str::to_string).unwrap_or_else(|| value.to_string())).unwrap_or_default();
                        out.push(json!({"type": "message", "role": "user", "content": format!("[previous tool result {}]\n{}", originalId, text)}));
                    }
                }
                "message" if matches!(item.get("role").and_then(Value::as_str), Some("user" | "developer" | "system")) => {
                    for (_, finalId) in pending.drain(..) {
                        out.push(json!({"type": "function_call_output", "call_id": finalId, "output": "[tool result unavailable]"}));
                    }
                    out.push(item);
                }
                _ => out.push(item),
            }
        }
        for (_, finalId) in pending.drain(..) {
            out.push(json!({"type": "function_call_output", "call_id": finalId, "output": "[tool result unavailable]"}));
        }
        out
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

#[cfg(test)]
mod sanitize_tool_message_pairs_tests {
    use super::StructuredToolCallBridge;
    use serde_json::json;

    #[test]
    fn missing_tool_result_gets_placeholder() {
        let messages = json!([
            {"role": "user", "content": "hi"},
            {"role": "assistant", "content": "", "tool_calls": [
                {"id": "c1", "type": "function", "function": {"name": "a", "arguments": "{}"}},
                {"id": "c2", "type": "function", "function": {"name": "b", "arguments": "{}"}}
            ]},
            {"role": "tool", "tool_call_id": "c1", "content": "ok"}
        ]);
        let out = StructuredToolCallBridge::sanitizeToolMessagePairs(messages);
        let list = out.as_array().expect("array");
        assert_eq!(list.len(), 4);
        assert_eq!(list[1]["tool_calls"].as_array().expect("calls").len(), 2);
        assert_eq!(list[2]["tool_call_id"], json!("c1"));
        assert_eq!(list[3]["tool_call_id"], json!("c2"));
        assert_eq!(list[3]["role"], json!("tool"));
    }

    #[test]
    fn duplicate_call_id_and_orphan_tool_are_normalized() {
        let messages = json!([
            {"role": "assistant", "content": "", "tool_calls": [
                {"id": "c1", "type": "function", "function": {"name": "a", "arguments": "{}"}},
                {"id": "c1", "type": "function", "function": {"name": "b", "arguments": "{}"}}
            ]},
            {"role": "tool", "tool_call_id": "c1", "content": "ok"},
            {"role": "tool", "tool_call_id": "c1", "content": "stray"},
            {"role": "tool", "tool_call_id": "zz", "content": "orphan"}
        ]);
        let out = StructuredToolCallBridge::sanitizeToolMessagePairs(messages);
        let list = out.as_array().expect("array");
        assert_eq!(list[0]["tool_calls"].as_array().expect("calls").len(), 1);
        assert_eq!(list[1]["role"], json!("tool"));
        assert_eq!(list[1]["tool_call_id"], json!("c1"));
        assert_eq!(list[2]["role"], json!("user"));
        assert_eq!(list[3]["role"], json!("user"));
    }

    #[test]
    fn duplicate_call_id_across_messages_is_renamed_with_its_result() {
        let messages = json!([
            {"role": "assistant", "content": "", "tool_calls": [
                {"id": "c1", "type": "function", "function": {"name": "a", "arguments": "{}"}}
            ]},
            {"role": "tool", "tool_call_id": "c1", "content": "first"},
            {"role": "assistant", "content": "", "tool_calls": [
                {"id": "c1", "type": "function", "function": {"name": "a", "arguments": "{}"}}
            ]},
            {"role": "tool", "tool_call_id": "c1", "content": "second"}
        ]);
        let out = StructuredToolCallBridge::sanitizeToolMessagePairs(messages);
        let list = out.as_array().expect("array");
        assert_eq!(list[0]["tool_calls"][0]["id"], json!("c1"));
        assert_eq!(list[1]["tool_call_id"], json!("c1"));
        assert_eq!(list[2]["tool_calls"][0]["id"], json!("c1_2"));
        assert_eq!(list[3]["tool_call_id"], json!("c1_2"));
        assert_eq!(list[3]["content"], json!("second"));
    }

    #[test]
    fn valid_pairs_pass_through_unchanged() {
        let messages = json!([
            {"role": "assistant", "content": "", "tool_calls": [
                {"id": "c1", "type": "function", "function": {"name": "a", "arguments": "{}"}}
            ]},
            {"role": "tool", "tool_call_id": "c1", "content": "ok"}
        ]);
        assert_eq!(StructuredToolCallBridge::sanitizeToolMessagePairs(messages.clone()), messages);
    }
}

#[cfg(test)]
mod sanitize_vendor_tool_pairs_tests {
    use super::StructuredToolCallBridge;
    use serde_json::json;

    #[test]
    fn claude_missing_result_gets_placeholder_before_user_text() {
        let messages = vec![
            json!({"role": "assistant", "content": [
                {"type": "tool_use", "id": "t1", "name": "a", "input": {}},
                {"type": "tool_use", "id": "t2", "name": "b", "input": {}}
            ]}),
            json!({"role": "user", "content": [
                {"type": "text", "text": "continue"},
                {"type": "tool_result", "tool_use_id": "t1", "content": [{"type": "text", "text": "ok"}]}
            ]}),
        ];
        let out = StructuredToolCallBridge::sanitizeClaudeToolPairs(messages);
        assert_eq!(out.len(), 2);
        let blocks = out[1]["content"].as_array().expect("blocks");
        assert_eq!(blocks[0]["type"], json!("tool_result"));
        assert_eq!(blocks[0]["tool_use_id"], json!("t1"));
        assert_eq!(blocks[1]["type"], json!("tool_result"));
        assert_eq!(blocks[1]["tool_use_id"], json!("t2"));
        assert_eq!(blocks[2]["text"], json!("continue"));
    }

    #[test]
    fn claude_orphan_result_and_unanswered_call_are_normalized() {
        let messages = vec![
            json!({"role": "user", "content": [
                {"type": "tool_result", "tool_use_id": "zz", "content": [{"type": "text", "text": "stray"}]}
            ]}),
            json!({"role": "assistant", "content": [
                {"type": "tool_use", "id": "t1", "name": "a", "input": {}}
            ]}),
        ];
        let out = StructuredToolCallBridge::sanitizeClaudeToolPairs(messages);
        assert_eq!(out.len(), 3);
        assert_eq!(out[0]["content"][0]["type"], json!("text"));
        assert_eq!(out[2]["role"], json!("user"));
        assert_eq!(out[2]["content"][0]["tool_use_id"], json!("t1"));
    }

    #[test]
    fn claude_duplicate_id_across_messages_is_renamed_with_its_result() {
        let messages = vec![
            json!({"role": "assistant", "content": [{"type": "tool_use", "id": "t1", "name": "a", "input": {}}]}),
            json!({"role": "user", "content": [{"type": "tool_result", "tool_use_id": "t1", "content": "first"}]}),
            json!({"role": "assistant", "content": [{"type": "tool_use", "id": "t1", "name": "a", "input": {}}]}),
            json!({"role": "user", "content": [{"type": "tool_result", "tool_use_id": "t1", "content": "second"}]}),
        ];
        let out = StructuredToolCallBridge::sanitizeClaudeToolPairs(messages);
        assert_eq!(out[2]["content"][0]["id"], json!("t1_2"));
        assert_eq!(out[3]["content"][0]["tool_use_id"], json!("t1_2"));
    }

    #[test]
    fn gemini_missing_response_gets_placeholder_and_orphan_becomes_text() {
        let contents = vec![
            json!({"role": "user", "parts": [
                {"functionResponse": {"id": "zz", "name": "a", "response": {"result": "stray"}}}
            ]}),
            json!({"role": "model", "parts": [
                {"functionCall": {"id": "g1", "name": "a", "args": {}}},
                {"functionCall": {"id": "g2", "name": "b", "args": {}}}
            ]}),
            json!({"role": "user", "parts": [
                {"functionResponse": {"id": "g1", "name": "a", "response": {"result": "ok"}}},
                {"text": "continue"}
            ]}),
        ];
        let out = StructuredToolCallBridge::sanitizeGeminiToolPairs(contents);
        assert_eq!(out.len(), 3);
        assert!(out[0]["parts"][0].get("text").is_some());
        let parts = out[2]["parts"].as_array().expect("parts");
        assert_eq!(parts[0]["functionResponse"]["id"], json!("g1"));
        assert_eq!(parts[1]["functionResponse"]["id"], json!("g2"));
        assert_eq!(parts[1]["functionResponse"]["name"], json!("b"));
        assert_eq!(parts[2]["text"], json!("continue"));
    }

    #[test]
    fn gemini_response_without_name_takes_call_name() {
        let contents = vec![
            json!({"role": "model", "parts": [{"functionCall": {"id": "g1", "name": "echo", "args": {}}}]}),
            json!({"role": "user", "parts": [{"functionResponse": {"id": "g1", "name": null, "response": {"result": "ok"}}}]}),
        ];
        let out = StructuredToolCallBridge::sanitizeGeminiToolPairs(contents);
        assert_eq!(out[1]["parts"][0]["functionResponse"]["name"], json!("echo"));
    }

    #[test]
    fn responses_missing_output_placeholder_and_orphan_note() {
        let input = vec![
            json!({"type": "function_call", "call_id": "c1", "name": "a", "arguments": "{}"}),
            json!({"type": "message", "role": "assistant", "content": "working"}),
            json!({"type": "function_call_output", "call_id": "zz", "output": "stray"}),
            json!({"type": "message", "role": "user", "content": "next"}),
        ];
        let out = StructuredToolCallBridge::sanitizeResponsesToolPairs(input);
        assert_eq!(out.len(), 5);
        assert_eq!(out[2]["role"], json!("user"));
        assert_eq!(out[3]["type"], json!("function_call_output"));
        assert_eq!(out[3]["call_id"], json!("c1"));
        assert_eq!(out[4]["content"], json!("next"));
    }

    #[test]
    fn responses_duplicate_call_id_is_renamed_with_its_output() {
        let input = vec![
            json!({"type": "function_call", "call_id": "c1", "name": "a", "arguments": "{}"}),
            json!({"type": "function_call_output", "call_id": "c1", "output": "first"}),
            json!({"type": "function_call", "call_id": "c1", "name": "a", "arguments": "{}"}),
            json!({"type": "function_call_output", "call_id": "c1", "output": "second"}),
        ];
        let out = StructuredToolCallBridge::sanitizeResponsesToolPairs(input);
        assert_eq!(out[2]["call_id"], json!("c1_2"));
        assert_eq!(out[3]["call_id"], json!("c1_2"));
        assert_eq!(out[3]["output"], json!("second"));
    }

    #[test]
    fn responses_call_without_id_gets_recovered_id_and_placeholder() {
        let input = vec![json!({"type": "function_call", "name": "a", "arguments": "{}"})];
        let out = StructuredToolCallBridge::sanitizeResponsesToolPairs(input);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0]["call_id"], out[1]["call_id"]);
        assert_eq!(out[1]["type"], json!("function_call_output"));
    }
}
