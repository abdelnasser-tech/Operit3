use serde::{Deserialize, Serialize};

/// One source cited by an AI response, mirroring Operit 1's `AiReference`
/// (`text` + `url`) and the provider-side `ReferenceManager` shape
/// (`title` + `url`). The `title` is the link text shown on the chip;
/// the `url` is the address opened on tap.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AiReference {
    pub title: String,
    pub url: String,
}

/// Maximum references carried on one message. AI responses can link the
/// same source many times; the cap keeps the references row bounded.
const MAX_REFERENCES: usize = 50;

impl AiReference {
    /// Extracts references from message text, in first-seen order:
    ///
    /// * Markdown links `[title](https://…)` (image links `![…](…)` are
    ///   skipped, images already render inline).
    /// * Explicit `<reference text="…" url="…"/>` elements, self-closing
    ///   or paired, with either single or double quotes. `title` is
    ///   accepted as an alias for `text`.
    ///
    /// Only `http`/`https` URLs are kept, duplicates are removed by URL,
    /// and the result is capped at [`MAX_REFERENCES`].
    pub fn extract_from_markdown(content: &str) -> Vec<AiReference> {
        let mut refs: Vec<AiReference> = Vec::new();
        let mut push = |refs: &mut Vec<AiReference>, title: &str, url: &str| {
            let title = title.trim();
            let url = url.trim();
            if title.is_empty()
                || url.is_empty()
                || !(url.starts_with("http://") || url.starts_with("https://"))
                || refs.iter().any(|reference| reference.url == url)
            {
                return;
            }
            if refs.len() < MAX_REFERENCES {
                refs.push(AiReference {
                    title: title.to_string(),
                    url: url.to_string(),
                });
            }
        };

        // Markdown links: walk `[title](url)` pairs.
        let mut cursor = 0;
        while let Some(open_rel) = content[cursor..].find('[') {
            let open = cursor + open_rel;
            // An image link `![title](url)` is not a reference.
            if open > 0 && content.as_bytes()[open - 1] == b'!' {
                cursor = open + 1;
                continue;
            }
            let title_start = open + 1;
            let Some(close_rel) = content[title_start..].find("](") else {
                break;
            };
            let title_end = title_start + close_rel;
            let url_start = title_end + 2;
            let Some(url_end_rel) = content[url_start..].find(')') else {
                break;
            };
            let url_end = url_start + url_end_rel;
            push(
                &mut refs,
                &content[title_start..title_end],
                &content[url_start..url_end],
            );
            cursor = url_end + 1;
        }

        // Explicit `<reference …>` elements.
        let mut cursor = 0;
        while let Some(open_rel) = content[cursor..].find("<reference") {
            let open = cursor + open_rel;
            let after_tag = open + "<reference".len();
            let Some(tag_end_rel) = content[after_tag..].find('>') else {
                break;
            };
            let tag_end = after_tag + tag_end_rel;
            let tag = &content[after_tag..tag_end];
            let url = read_attribute(tag, "url");
            let title = read_attribute(tag, "text")
                .or_else(|| read_attribute(tag, "title"))
                .unwrap_or_default();
            if let Some(url) = url {
                push(&mut refs, &title, &url);
            }
            cursor = tag_end + 1;
        }

        refs
    }
}

/// Reads one `name="value"` or `name='value'` attribute from a tag body.
fn read_attribute(tag: &str, name: &str) -> Option<String> {
    let mut cursor = 0;
    while let Some(name_rel) = tag[cursor..].find(name) {
        let start = cursor + name_rel;
        let after_name = start + name.len();
        let rest = tag[after_name..].trim_start();
        if !rest.starts_with('=') {
            cursor = after_name;
            continue;
        }
        let value = rest[1..].trim_start();
        let quote = value.chars().next()?;
        if quote != '"' && quote != '\'' {
            return None;
        }
        let body = &value[1..];
        let end = body.find(quote)?;
        return Some(body[..end].to_string());
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_markdown_links_in_order() {
        let refs = AiReference::extract_from_markdown(
            "See [Rust](https://www.rust-lang.org) and [Docs](https://doc.rust-lang.org).",
        );
        assert_eq!(
            refs,
            vec![
                AiReference {
                    title: "Rust".to_string(),
                    url: "https://www.rust-lang.org".to_string(),
                },
                AiReference {
                    title: "Docs".to_string(),
                    url: "https://doc.rust-lang.org".to_string(),
                },
            ]
        );
    }

    #[test]
    fn deduplicates_by_url_and_skips_non_http_and_images() {
        let refs = AiReference::extract_from_markdown(
            "![Logo](https://example.com/logo.png) [A](https://example.com/a) \
             [again](https://example.com/a) [local](file:///tmp/x) [rel](/docs)",
        );
        assert_eq!(
            refs,
            vec![AiReference {
                title: "A".to_string(),
                url: "https://example.com/a".to_string(),
            }]
        );
    }

    #[test]
    fn extracts_reference_tags() {
        let refs = AiReference::extract_from_markdown(
            "Sources: <reference text=\"Rust Book\" url=\"https://doc.rust-lang.org/book/\"/> \
             and <reference title='Guide' url='https://example.com/guide'></reference>",
        );
        assert_eq!(refs.len(), 2);
        assert_eq!(refs[0].title, "Rust Book");
        assert_eq!(refs[0].url, "https://doc.rust-lang.org/book/");
        assert_eq!(refs[1].title, "Guide");
    }

    #[test]
    fn caps_at_fifty_references() {
        let content = (0..60)
            .map(|i| format!("[link {i}](https://example.com/{i})"))
            .collect::<Vec<_>>()
            .join(" ");
        assert_eq!(AiReference::extract_from_markdown(&content).len(), 50);
    }

    #[test]
    fn empty_content_has_no_references() {
        assert!(AiReference::extract_from_markdown("plain text, no links").is_empty());
    }
}
