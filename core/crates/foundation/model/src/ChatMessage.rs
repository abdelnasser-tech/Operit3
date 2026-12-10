use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::AiReference::AiReference;
use crate::ChatMessageDisplayMode::ChatMessageDisplayMode;
use crate::ChatMessageTimestampAllocator::ChatMessageTimestampAllocator;
use crate::MessagePart::MessagePart;
use crate::MessagePartCodec::MessagePartCodec;
use operit_link::CoreStream;
use operit_util::MarkdownRenderStream::MarkdownStreamEvent;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ChatMessage {
    pub sender: String,
    pub parts: Vec<MessagePart>,
    pub timestamp: i64,
    pub roleName: String,
    pub pluginExtensions: BTreeMap<String, serde_json::Value>,
    pub selectedVariantIndex: i32,
    pub variantCount: i32,
    pub provider: String,
    pub modelName: String,
    pub inputTokens: i64,
    pub outputTokens: i64,
    pub cachedInputTokens: i64,
    pub sentAt: i64,
    pub outputDurationMs: i64,
    pub waitDurationMs: i64,
    pub completedAt: i64,
    #[serde(skip)]
    pub completedExecutionGeneration: i64,
    pub displayMode: ChatMessageDisplayMode,
    pub isFavorite: bool,
    /// Sources cited by this message, carried on the message itself so the
    /// UI can render them under the message (Operit 1 `ReferencesDisplay`).
    /// Empty for messages stored before this field existed; `serde(default)`
    /// keeps old rows readable. Derived from the message text on load via
    /// [`ChatMessage::refresh_references`].
    #[serde(default)]
    pub references: Vec<AiReference>,
    #[serde(skip)]
    pub isVariantPreview: bool,
    pub contentStream: Option<CoreStream<MarkdownStreamEvent>>,
}

impl PartialEq for ChatMessage {
    fn eq(&self, other: &Self) -> bool {
        self.sender == other.sender
            && self.parts == other.parts
            && self.timestamp == other.timestamp
            && self.pluginExtensions == other.pluginExtensions
            && self.roleName == other.roleName
            && self.selectedVariantIndex == other.selectedVariantIndex
            && self.variantCount == other.variantCount
            && self.provider == other.provider
            && self.modelName == other.modelName
            && self.inputTokens == other.inputTokens
            && self.outputTokens == other.outputTokens
            && self.cachedInputTokens == other.cachedInputTokens
            && self.sentAt == other.sentAt
            && self.outputDurationMs == other.outputDurationMs
            && self.waitDurationMs == other.waitDurationMs
            && self.completedAt == other.completedAt
            && self.completedExecutionGeneration == other.completedExecutionGeneration
            && self.displayMode == other.displayMode
            && self.isFavorite == other.isFavorite
            && self.references == other.references
            && self.isVariantPreview == other.isVariantPreview
            && self.contentStream == other.contentStream
    }
}

impl ChatMessage {
    /// Returns text from parts rendered directly in the chat transcript.
    pub fn displayText(&self) -> String {
        MessagePartCodec::visibleText(&self.parts)
    }

    /// Serializes assistant parts at a text-only model protocol boundary.
    pub fn assistantProtocolMarkup(&self) -> String {
        MessagePartCodec::assistantMarkup(&self.parts)
    }

    /// Re-derives the carried references from the message's visible text.
    /// Called when a message is loaded from storage so messages stored
    /// before the field existed still show their sources.
    pub fn refresh_references(&mut self) {
        self.references = AiReference::extract_from_markdown(&self.displayText());
    }

    /// Creates an empty message with one canonical Markdown part.
    pub fn new(sender: String) -> Self {
        Self::new_with_parts(
            sender,
            vec![MessagePart::markdown(
                "part-0".to_string(),
                0,
                String::new(),
            )],
        )
    }

    /// Creates a message containing one markdown part.
    pub fn new_with_markdown(sender: String, content: String) -> Self {
        Self::new_with_parts(
            sender,
            vec![MessagePart::markdown("part-0".to_string(), 0, content)],
        )
    }

    /// Creates a timestamped message containing one markdown part.
    pub fn new_with_markdown_timestamp(sender: String, content: String, timestamp: i64) -> Self {
        Self::new_with_timestamp(
            sender,
            vec![MessagePart::markdown("part-0".to_string(), 0, content)],
            timestamp,
        )
    }

    /// Replaces a user-authored message with one explicit markdown part.
    pub fn replace_with_markdown(&mut self, content: String) {
        self.parts = vec![MessagePart::markdown("part-0".to_string(), 0, content)];
    }

    /// Creates a new message with the supplied structured parts.
    pub fn new_with_parts(sender: String, parts: Vec<MessagePart>) -> Self {
        Self::new_with_timestamp(sender, parts, ChatMessageTimestampAllocator::next())
    }

    /// Creates a timestamped message with the supplied structured parts.
    pub fn new_with_timestamp(sender: String, parts: Vec<MessagePart>, timestamp: i64) -> Self {
        ChatMessageTimestampAllocator::observe(timestamp);
        Self {
            sender,
            parts,
            timestamp,
            roleName: String::new(),
            pluginExtensions: BTreeMap::new(),
            selectedVariantIndex: 0,
            variantCount: 1,
            provider: String::new(),
            modelName: String::new(),
            inputTokens: 0,
            outputTokens: 0,
            cachedInputTokens: 0,
            sentAt: 0,
            outputDurationMs: 0,
            waitDurationMs: 0,
            completedAt: 0,
            completedExecutionGeneration: 0,
            displayMode: ChatMessageDisplayMode::NORMAL,
            isFavorite: false,
            references: Vec::new(),
            isVariantPreview: false,
            contentStream: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn references_round_trip_through_json() {
        let mut message = ChatMessage::new_with_markdown(
            "ai".to_string(),
            "See [Rust](https://www.rust-lang.org).".to_string(),
        );
        message.refresh_references();
        let json = serde_json::to_string(&message).expect("serialize message");
        let restored: ChatMessage = serde_json::from_str(&json).expect("parse message");
        assert_eq!(restored.references.len(), 1);
        assert_eq!(restored.references[0].title, "Rust");
        assert_eq!(restored.references[0].url, "https://www.rust-lang.org");
        assert_eq!(message, restored);
    }

    #[test]
    fn old_messages_without_references_still_parse() {
        let json = r#"{"sender":"ai","parts":[],"timestamp":1,"roleName":"",
            "pluginExtensions":{},"selectedVariantIndex":0,"variantCount":1,
            "provider":"","modelName":"","inputTokens":0,"outputTokens":0,
            "cachedInputTokens":0,"sentAt":0,"outputDurationMs":0,
            "waitDurationMs":0,"completedAt":0,"displayMode":"NORMAL",
            "isFavorite":false}"#;
        let message: ChatMessage = serde_json::from_str(json).expect("parse old message");
        assert!(message.references.is_empty());
    }

    #[test]
    fn refresh_references_derives_from_visible_text() {
        let mut message = ChatMessage::new_with_markdown(
            "ai".to_string(),
            "No links here.".to_string(),
        );
        message.refresh_references();
        assert!(message.references.is_empty());
    }
}
