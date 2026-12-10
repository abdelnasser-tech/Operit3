use operit_model::AiReference::AiReference as ModelAiReference;

#[derive(Clone, Debug, PartialEq, Eq)]
/// Reference marker extracted from assistant-visible text.
pub struct AiReference {
    pub title: String,
    pub url: String,
}

/// Extracts structured references from chat content.
pub struct ReferenceManager;

impl ReferenceManager {
    /// Extracts Markdown-style HTTP references embedded in the supplied content.
    /// Delegates to the shared model-crate extractor so the message field,
    /// the UI, and this manager all parse references the same way.
    pub fn extractReferences(content: &str) -> Vec<AiReference> {
        ModelAiReference::extract_from_markdown(content)
            .into_iter()
            .map(|reference| AiReference {
                title: reference.title,
                url: reference.url,
            })
            .collect()
    }
}
