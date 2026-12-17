//! Privacy-safe request shape digest for provider error diagnostics.
//!
//! When a provider rejects a request, the raw error body alone rarely shows
//! which message in a long history offended it. This module summarizes the
//! shape of the request that was sent: counts, the role sequence, hashed
//! tool call ids, and explicit tool pairing problems. It never reads
//! message contents, prompts, tool arguments, tool results, headers, or
//! credentials, so the digest is safe to log and to show to the user.

use std::collections::{BTreeMap, HashMap, HashSet};

use operit_util::AppLogger::AppLogger;
use serde_json::Value;
use sha2::{Digest, Sha256};

const LOG_TAG: &str = "ProviderTransport";
const MAX_SEQUENCE_TOKENS: usize = 80;
const MAX_FLAGGED_IDS: usize = 20;

/// Short stable hash label for one tool call id. The raw id is never shown.
fn id_label(raw: &str) -> String {
    let digest = Sha256::digest(raw.as_bytes());
    format!("#{:02x}{:02x}{:02x}", digest[0], digest[1], digest[2])
}

/// One tool call or tool result reference found in the request shape.
struct ToolRef {
    index: usize,
    /// Matching key: the raw id, or a name key for id-less Gemini parts.
    key: String,
    label: String,
}

/// Builds the digest for one serialized provider request body.
///
/// Handles the four wire shapes: OpenAI-compatible `messages` with
/// `tool_calls` and `tool` role messages, Claude `messages` with
/// `tool_use` and `tool_result` content blocks, Gemini `contents` with
/// `functionCall` and `functionResponse` parts, and Responses `input`
/// items with `function_call` and `function_call_output`. Never panics:
/// any internal failure degrades to a minimal digest.
pub(super) fn request_shape_digest(provider_model: &str, request_body: &Value) -> String {
    let provider_model_owned = provider_model.to_string();
    let body = request_body.clone();
    match std::panic::catch_unwind(move || build_digest(&provider_model_owned, &body)) {
        Ok(digest) => digest,
        Err(_) => format!("provider={provider_model} digest=unavailable"),
    }
}

/// Logs the digest and returns the user-visible error text: the provider
/// status and body first, then one clearly labelled digest line. Retry
/// progress text strips the digest line again, see AIService.
pub(super) fn provider_error_text(status: &str, response_body: &str, digest: &str) -> String {
    AppLogger::e(
        LOG_TAG,
        &format!("provider.request_shape_digest status={status} {digest}"),
    );
    format!("{status}: {response_body}\n[request shape] status={status} {digest}")
}

fn build_digest(provider_model: &str, body: &Value) -> String {
    let model = body
        .get("model")
        .and_then(Value::as_str)
        .filter(|model| !model.is_empty())
        .unwrap_or("unknown");
    let (items_key, items) = ["messages", "contents", "input"]
        .iter()
        .find_map(|key| {
            body.get(*key)
                .and_then(Value::as_array)
                .map(|items| (*key, items))
        })
        .unwrap_or(("none", &EMPTY_ITEMS));

    let mut role_counts: BTreeMap<String, usize> = BTreeMap::new();
    let mut sequence: Vec<String> = Vec::new();
    let mut calls: Vec<ToolRef> = Vec::new();
    let mut results: Vec<ToolRef> = Vec::new();

    for (index, item) in items.iter().enumerate() {
        let role = item
            .get("role")
            .and_then(Value::as_str)
            .unwrap_or_else(|| item.get("type").and_then(Value::as_str).unwrap_or("item"));
        *role_counts.entry(role.to_string()).or_insert(0) += 1;
        let mut token = role.to_string();

        // OpenAI-compatible assistant tool_calls.
        if let Some(tool_calls) = item.get("tool_calls").and_then(Value::as_array) {
            for call in tool_calls {
                if let Some(id) = call.get("id").and_then(Value::as_str) {
                    let label = id_label(id);
                    token.push_str(&format!("[call{label}]"));
                    calls.push(ToolRef {
                        index,
                        key: id.to_string(),
                        label,
                    });
                }
            }
        }
        // OpenAI-compatible tool result message.
        if let Some(id) = item.get("tool_call_id").and_then(Value::as_str) {
            let label = id_label(id);
            token.push_str(&format!("[result{label}]"));
            results.push(ToolRef {
                index,
                key: id.to_string(),
                label,
            });
        }
        // Responses function_call and function_call_output items.
        match item.get("type").and_then(Value::as_str) {
            Some("function_call") => {
                if let Some(id) = item.get("call_id").and_then(Value::as_str) {
                    let label = id_label(id);
                    token.push_str(&format!("[call{label}]"));
                    calls.push(ToolRef {
                        index,
                        key: id.to_string(),
                        label,
                    });
                }
            }
            Some("function_call_output") => {
                if let Some(id) = item.get("call_id").and_then(Value::as_str) {
                    let label = id_label(id);
                    token.push_str(&format!("[result{label}]"));
                    results.push(ToolRef {
                        index,
                        key: id.to_string(),
                        label,
                    });
                }
            }
            _ => {}
        }
        // Claude content blocks and Gemini parts. Only block and part
        // types, ids, and function names are read, never their content.
        for blocks_key in ["content", "parts"] {
            if let Some(blocks) = item.get(blocks_key).and_then(Value::as_array) {
                for block in blocks {
                    match block.get("type").and_then(Value::as_str) {
                        Some("tool_use") => {
                            if let Some(id) = block.get("id").and_then(Value::as_str) {
                                let label = id_label(id);
                                token.push_str(&format!("[call{label}]"));
                                calls.push(ToolRef {
                                    index,
                                    key: id.to_string(),
                                    label,
                                });
                            }
                        }
                        Some("tool_result") => {
                            if let Some(id) = block.get("tool_use_id").and_then(Value::as_str) {
                                let label = id_label(id);
                                token.push_str(&format!("[result{label}]"));
                                results.push(ToolRef {
                                    index,
                                    key: id.to_string(),
                                    label,
                                });
                            }
                        }
                        _ => {}
                    }
                    if let Some(call) = block.get("functionCall") {
                        let (key, label) = gemini_key_label(call);
                        token.push_str(&format!("[call{label}]"));
                        calls.push(ToolRef { index, key, label });
                    }
                    if let Some(response) = block.get("functionResponse") {
                        let (key, label) = gemini_key_label(response);
                        token.push_str(&format!("[result{label}]"));
                        results.push(ToolRef { index, key, label });
                    }
                }
            }
        }
        sequence.push(token);
    }

    let pairing = pairing_summary(&calls, &results);
    let roles = role_counts
        .iter()
        .map(|(role, count)| format!("{role}:{count}"))
        .collect::<Vec<_>>()
        .join(",");
    format!(
        "provider={provider_model} model={model} items={}({items_key}) roles{{{roles}}} toolCalls={} toolResults={} pairing={pairing} seq={}",
        items.len(),
        calls.len(),
        results.len(),
        compact_sequence(&sequence),
    )
}

static EMPTY_ITEMS: Vec<Value> = Vec::new();

/// Gemini parts may carry an id or only a function name. Match by id when
/// present, otherwise by name, and label by hash either way so function
/// names chosen by tools are not echoed either.
fn gemini_key_label(part: &Value) -> (String, String) {
    if let Some(id) = part.get("id").and_then(Value::as_str).filter(|id| !id.is_empty()) {
        (id.to_string(), id_label(id))
    } else {
        let name = part.get("name").and_then(Value::as_str).unwrap_or("");
        (format!("name:{name}"), id_label(&format!("name:{name}")))
    }
}

/// Flags pairing problems a strict provider would reject: a call with no
/// matching result after it, a result with no earlier unmatched call, and
/// duplicate call ids. Matching is first-in first-out per key.
fn pairing_summary(calls: &[ToolRef], results: &[ToolRef]) -> String {
    let mut problems: Vec<String> = Vec::new();

    let mut seen_call_keys: HashSet<&str> = HashSet::new();
    let mut duplicates: Vec<String> = Vec::new();
    for call in calls {
        if !seen_call_keys.insert(call.key.as_str()) {
            duplicates.push(format!("{}@{}", call.label, call.index));
        }
    }

    // Merge calls and results in request order and match greedily.
    let mut events: Vec<(usize, bool, &ToolRef)> = calls
        .iter()
        .map(|call| (call.index, true, call))
        .chain(results.iter().map(|result| (result.index, false, result)))
        .collect();
    events.sort_by_key(|(index, is_call, _)| (*index, !*is_call));
    let mut unmatched: HashMap<&str, Vec<&ToolRef>> = HashMap::new();
    let mut orphans: Vec<String> = Vec::new();
    for (_, is_call, tool_ref) in events {
        if is_call {
            unmatched.entry(tool_ref.key.as_str()).or_default().push(tool_ref);
        } else {
            match unmatched.get_mut(tool_ref.key.as_str()) {
                Some(queue) if !queue.is_empty() => {
                    queue.remove(0);
                }
                _ => orphans.push(format!("{}@{}", tool_ref.label, tool_ref.index)),
            }
        }
    }
    let mut missing: Vec<String> = unmatched
        .values()
        .flat_map(|queue| queue.iter().map(|call| format!("{}@{}", call.label, call.index)))
        .collect();
    missing.sort();

    if !missing.is_empty() {
        problems.push(format!("missingResult=[{}]", capped(&missing)));
    }
    if !orphans.is_empty() {
        problems.push(format!("orphanResult=[{}]", capped(&orphans)));
    }
    if !duplicates.is_empty() {
        problems.push(format!("duplicateCall=[{}]", capped(&duplicates)));
    }
    if problems.is_empty() {
        "ok".to_string()
    } else {
        format!("PROBLEM {}", problems.join(" "))
    }
}

fn capped(entries: &[String]) -> String {
    if entries.len() <= MAX_FLAGGED_IDS {
        entries.join(",")
    } else {
        format!(
            "{},...+{}more",
            entries[..MAX_FLAGGED_IDS].join(","),
            entries.len() - MAX_FLAGGED_IDS
        )
    }
}

/// Keeps the sequence readable on long histories: head and tail with the
/// omitted count named. Pairing flags always carry exact item indexes.
fn compact_sequence(sequence: &[String]) -> String {
    if sequence.len() <= MAX_SEQUENCE_TOKENS {
        return sequence.join(",");
    }
    let head = 30;
    let tail = MAX_SEQUENCE_TOKENS - head;
    format!(
        "{},...({} omitted)...,{}",
        sequence[..head].join(","),
        sequence.len() - MAX_SEQUENCE_TOKENS,
        sequence[sequence.len() - tail..].join(",")
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn digest_of_valid_paired_history() {
        let body = json!({
            "model": "deepseek-flash",
            "messages": [
                {"role": "system", "content": "secret system prompt"},
                {"role": "user", "content": "hello"},
                {"role": "assistant", "content": null, "tool_calls": [
                    {"id": "call_abc123", "type": "function",
                     "function": {"name": "search", "arguments": "{\"q\":\"secret\"}"}}
                ]},
                {"role": "tool", "tool_call_id": "call_abc123", "content": "secret result"},
                {"role": "assistant", "content": "done"}
            ]
        });
        let digest = request_shape_digest("DEEPSEEK:deepseek-flash", &body);
        assert!(digest.contains("provider=DEEPSEEK:deepseek-flash"), "{digest}");
        assert!(digest.contains("model=deepseek-flash"), "{digest}");
        assert!(digest.contains("items=5(messages)"), "{digest}");
        assert!(digest.contains("toolCalls=1 toolResults=1"), "{digest}");
        assert!(digest.contains("pairing=ok"), "{digest}");
        assert!(digest.contains("assistant[call#"), "{digest}");
        assert!(digest.contains("tool[result#"), "{digest}");
    }

    #[test]
    fn digest_flags_missing_tool_result() {
        let body = json!({
            "model": "m",
            "messages": [
                {"role": "user", "content": "hi"},
                {"role": "assistant", "tool_calls": [
                    {"id": "call_one", "type": "function", "function": {"name": "a", "arguments": "{}"}},
                    {"id": "call_two", "type": "function", "function": {"name": "b", "arguments": "{}"}}
                ]},
                {"role": "tool", "tool_call_id": "call_one", "content": "ok"},
                {"role": "user", "content": "next"}
            ]
        });
        let digest = request_shape_digest("P:m", &body);
        assert!(digest.contains("pairing=PROBLEM"), "{digest}");
        assert!(digest.contains("missingResult=["), "{digest}");
        assert!(digest.contains("@1]"), "{digest}");
        assert!(!digest.contains("orphanResult"), "{digest}");
    }

    #[test]
    fn digest_flags_orphan_tool_result() {
        let body = json!({
            "model": "m",
            "input": [
                {"role": "user", "content": "hi"},
                {"type": "function_call_output", "call_id": "call_ghost", "output": "secret"}
            ]
        });
        let digest = request_shape_digest("OPENAI:m", &body);
        assert!(digest.contains("items=2(input)"), "{digest}");
        assert!(digest.contains("pairing=PROBLEM"), "{digest}");
        assert!(digest.contains("orphanResult=["), "{digest}");
        assert!(digest.contains("@1]"), "{digest}");
    }

    #[test]
    fn digest_covers_claude_and_gemini_shapes() {
        let claude = json!({
            "model": "claude-x",
            "messages": [
                {"role": "user", "content": [{"type": "text", "text": "secret"}]},
                {"role": "assistant", "content": [
                    {"type": "tool_use", "id": "toolu_1", "name": "search", "input": {"q": "secret"}}
                ]},
                {"role": "user", "content": [
                    {"type": "tool_result", "tool_use_id": "toolu_1", "content": "secret"}
                ]}
            ]
        });
        let digest = request_shape_digest("CLAUDE:claude-x", &claude);
        assert!(digest.contains("toolCalls=1 toolResults=1"), "{digest}");
        assert!(digest.contains("pairing=ok"), "{digest}");

        let gemini = json!({
            "contents": [
                {"role": "user", "parts": [{"text": "secret"}]},
                {"role": "model", "parts": [
                    {"functionCall": {"name": "search", "args": {"q": "secret"}}}
                ]},
                {"role": "user", "parts": [
                    {"functionResponse": {"name": "search", "response": {"r": "secret"}}}
                ]}
            ]
        });
        let digest = request_shape_digest("GEMINI:g", &gemini);
        assert!(digest.contains("items=3(contents)"), "{digest}");
        assert!(digest.contains("toolCalls=1 toolResults=1"), "{digest}");
        assert!(digest.contains("pairing=ok"), "{digest}");
    }

    #[test]
    fn digest_contains_no_message_content_or_raw_ids() {
        let body = json!({
            "model": "m",
            "messages": [
                {"role": "system", "content": "TOPSECRET prompt"},
                {"role": "assistant", "tool_calls": [
                    {"id": "call_raw_id_value", "type": "function",
                     "function": {"name": "secret_tool", "arguments": "{\"key\":\"TOPSECRET\"}"}}
                ]},
                {"role": "tool", "tool_call_id": "call_raw_id_value", "content": "TOPSECRET result"}
            ]
        });
        let digest = request_shape_digest("P:m", &body);
        assert!(!digest.contains("TOPSECRET"), "{digest}");
        assert!(!digest.contains("call_raw_id_value"), "{digest}");
        assert!(!digest.contains("secret_tool"), "{digest}");
        let text = provider_error_text("400 Bad Request", "{\"error\":\"bad\"}", &digest);
        assert!(text.starts_with("400 Bad Request: {\"error\":\"bad\"}"), "{text}");
        assert!(text.contains("\n[request shape] status=400 Bad Request"), "{text}");
    }

    #[test]
    fn digest_degrades_on_unexpected_body() {
        let digest = request_shape_digest("P:m", &json!({"unexpected": true}));
        assert!(digest.contains("items=0(none)"), "{digest}");
        assert!(digest.contains("pairing=ok"), "{digest}");
    }
}
