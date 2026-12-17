//! Fallback decision policy for provider sends.
//!
//! The chain, retries, and per-chat overrides live in system settings.
//! This module only decides, from one failed attempt's error, whether
//! the same target deserves its remaining retries or the send should
//! switch to the next fallback target immediately.
//!
//! Rules, matching AndroidHarness fallback semantics:
//! - Quota, billing, and authentication errors switch immediately.
//!   Retrying the same model cannot fix an empty balance or a rejected
//!   credential, it only delays the backup model.
//! - Ordinary rate limits retry the same target first, because they
//!   clear on their own. A rate limit that is really a quota error in
//!   disguise still switches immediately.
//! - Everything else retries the same target first, then falls back.

use super::AIService::AiServiceError;

/// What one failed attempt means for the rest of the fallback plan.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FallbackErrorClass {
    /// Skip the remaining retries on this target, switch now.
    ImmediateSwitch,
    /// Use the remaining retries on this target before switching.
    RetryFirst,
}

impl FallbackErrorClass {
    /// Short stable label for logs and the visible switch note.
    pub fn label(&self) -> &'static str {
        match self {
            Self::ImmediateSwitch => "immediate_switch",
            Self::RetryFirst => "retry_first",
        }
    }
}

/// Classifies one provider error for the fallback plan. The request
/// shape digest suffix, when present, is ignored so tool ids in the
/// digest can never trigger a keyword match.
pub fn classify_fallback_error(error: &AiServiceError) -> FallbackErrorClass {
    let message = match error {
        AiServiceError::RequestFailed(value) | AiServiceError::ConnectionFailed(value) => {
            value.as_str()
        }
        _ => return FallbackErrorClass::RetryFirst,
    };
    let head = message
        .split_once("\n[request shape]")
        .map(|(head, _)| head)
        .unwrap_or(message);
    let lower = head.to_ascii_lowercase();
    let status = parse_status_code(&lower);

    if is_quota_error(status, &lower) || is_auth_error(status, &lower) {
        return FallbackErrorClass::ImmediateSwitch;
    }
    // Ordinary 429 rate limits and everything else retry first.
    FallbackErrorClass::RetryFirst
}

/// Extracts an HTTP status code from the error shapes providers emit:
/// "429 Too Many Requests: ...", "HTTP 429 ...", "status 429 ...".
/// Returns None when no plausible code is present.
fn parse_status_code(lower: &str) -> Option<u16> {
    let bytes = lower.as_bytes();
    let mut index = 0;
    while index + 3 <= bytes.len() {
        let window = &bytes[index..index + 3];
        if window.iter().all(u8::is_ascii_digit) {
            let before_ok = index == 0 || !bytes[index - 1].is_ascii_alphanumeric();
            let after_ok = index + 3 == bytes.len() || !bytes[index + 3].is_ascii_digit();
            if before_ok && after_ok {
                if let Ok(code) = lower[index..index + 3].parse::<u16>() {
                    if (400..=599).contains(&code) {
                        return Some(code);
                    }
                }
            }
        }
        index += 1;
    }
    None
}

/// Quota and billing failures: the balance or plan is the problem, so
/// the same model will keep failing until it changes.
fn is_quota_error(status: Option<u16>, lower: &str) -> bool {
    if status == Some(402) {
        return true;
    }
    const QUOTA_MARKERS: &[&str] = &[
        "insufficient_quota",
        "insufficient quota",
        "quota exceeded",
        "quota_exceeded",
        "exceeded your current quota",
        "billing",
        "payment required",
        "insufficient balance",
        "insufficient_balance",
        "insufficient credits",
        "out of credits",
        "credit balance",
        "plan limit",
        "usage limit reached",
    ];
    QUOTA_MARKERS.iter().any(|marker| lower.contains(marker))
}

/// Authentication failures: the credential was rejected, so retrying
/// the same provider and model with the same key pool state is waste.
/// Key pool recovery already tried other keys before this error
/// surfaced, so a switch to the backup model is the next step.
fn is_auth_error(status: Option<u16>, lower: &str) -> bool {
    if matches!(status, Some(401) | Some(403)) {
        return true;
    }
    const AUTH_MARKERS: &[&str] = &[
        "invalid api key",
        "invalid_api_key",
        "incorrect api key",
        "unauthorized",
        "authentication failed",
        "authentication_error",
        "permission denied",
        "access denied",
    ];
    AUTH_MARKERS.iter().any(|marker| lower.contains(marker))
}

/// The request shape digest line from an error, for switch logging.
/// Returns the digest text without the label, or None when the error
/// carries no digest. The digest contains no message content and no
/// credential material, only hashed tool call labels.
pub fn request_shape_digest(error: &AiServiceError) -> Option<String> {
    let message = match error {
        AiServiceError::RequestFailed(value) | AiServiceError::ConnectionFailed(value) => value,
        _ => return None,
    };
    message
        .split_once("\n[request shape] ")
        .map(|(_, digest)| digest.trim().to_string())
        .filter(|digest| !digest.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn failed(message: &str) -> AiServiceError {
        AiServiceError::RequestFailed(message.to_string())
    }

    #[test]
    fn quota_and_auth_switch_immediately() {
        for message in [
            "402 Payment Required: {}",
            "429 Too Many Requests: {\"error\":{\"code\":\"insufficient_quota\"}}",
            "400 Bad Request: You exceeded your current quota, please check your plan",
            "401 Unauthorized: invalid api key",
            "403 Forbidden: permission denied",
            "HTTP 401 authentication failed",
            "insufficient balance for this model",
        ] {
            assert_eq!(
                classify_fallback_error(&failed(message)),
                FallbackErrorClass::ImmediateSwitch,
                "{message}"
            );
        }
    }

    #[test]
    fn ordinary_rate_limit_and_transient_retry_first() {
        for message in [
            "429 Too Many Requests: rate limit exceeded, retry after 20s",
            "500 Internal Server Error: upstream unavailable",
            "503 Service Unavailable",
            "408 Request Timeout",
            "400 Bad Request: tool_calls must be followed by tool messages",
            "connection reset by peer",
        ] {
            assert_eq!(
                classify_fallback_error(&failed(message)),
                FallbackErrorClass::RetryFirst,
                "{message}"
            );
        }
        assert_eq!(
            classify_fallback_error(&AiServiceError::ConnectionFailed("dns failed".into())),
            FallbackErrorClass::RetryFirst
        );
        assert_eq!(
            classify_fallback_error(&AiServiceError::RequestCancelled),
            FallbackErrorClass::RetryFirst
        );
    }

    #[test]
    fn digest_keywords_never_trigger_a_switch() {
        // The word quota inside the digest suffix must not classify.
        let error = failed(
            "500 Internal Server Error: boom\n[request shape] status=500 provider=quota:model items=3",
        );
        assert_eq!(
            classify_fallback_error(&error),
            FallbackErrorClass::RetryFirst
        );
        assert_eq!(
            request_shape_digest(&error).as_deref(),
            Some("status=500 provider=quota:model items=3")
        );
        assert_eq!(request_shape_digest(&failed("500: boom")), None);
    }

    #[test]
    fn status_parse_ignores_model_numbers() {
        // A model name with digits is not an HTTP status.
        assert_eq!(parse_status_code("model gpt-4o-mini failed"), None);
        assert_eq!(parse_status_code("429 too many requests"), Some(429));
        assert_eq!(parse_status_code("error 1402 happened"), None);
    }
}
