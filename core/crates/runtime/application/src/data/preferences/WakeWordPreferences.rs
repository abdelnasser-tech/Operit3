//! Wake word and voice floating window preference defaults and matching.
//!
//! The Android foreground service owns the live store so it can listen
//! without a Flutter engine. This module is the shared contract: field
//! names, Operit 1 defaults and ranges, and phrase matching semantics.
//! Sensitivity and language were hardcoded in Operit 1 (similarity threshold
//! 0.865, recognition language zh-CN) and are settings here.

/// Always listening defaults off, Operit 1 `DEFAULT_ALWAYS_LISTENING_ENABLED`.
pub const DEFAULT_ALWAYS_LISTENING_ENABLED: bool = false;
/// English wake phrase. Operit 1 placeholder example, transliteration of its
/// Chinese default.
pub const DEFAULT_WAKE_PHRASE: &str = "Xiao Ou";
/// Regex matching defaults off, Operit 1 `DEFAULT_WAKE_PHRASE_REGEX_ENABLED`.
pub const DEFAULT_WAKE_PHRASE_REGEX_ENABLED: bool = false;
/// Recognition mode defaults to STT text matching.
pub const DEFAULT_WAKE_RECOGNITION_MODE: &str = "stt";
/// Voice call inactivity timeout default in seconds. Any value of 1 or more is kept.
pub const DEFAULT_VOICE_CALL_INACTIVITY_TIMEOUT_SECONDS: i32 = 5;
/// Wake greeting defaults on.
pub const DEFAULT_WAKE_GREETING_ENABLED: bool = true;
/// Wake greeting text, Operit 1 English string.
pub const DEFAULT_WAKE_GREETING_TEXT: &str = "I'm here";
/// Create new chat on wake defaults off.
pub const DEFAULT_WAKE_CREATE_NEW_CHAT_ON_WAKE_ENABLED: bool = false;
/// Default group for chats created on wake.
pub const DEFAULT_AUTO_NEW_CHAT_GROUP: &str = "Global Assistant";
/// Voice keyword auto attach defaults on.
pub const DEFAULT_VOICE_AUTO_ATTACH_ENABLED: bool = true;
/// Personal template similarity threshold, Operit 1 fixed value.
pub const DEFAULT_SENSITIVITY: f32 = 0.865;
/// Lowest sensitivity the settings slider allows.
pub const MIN_SENSITIVITY: f32 = 0.0;
/// Highest sensitivity the settings slider allows.
pub const MAX_SENSITIVITY: f32 = 1.0;
/// Recognition language tag. Operit 1 always listened in zh-CN.
pub const DEFAULT_LANGUAGE: &str = "en-US";

/// Owns the wake word preference contract.
pub struct WakeWordPreferences;

impl WakeWordPreferences {
/// Keeps any inactivity timeout of 1 second or more, with no upper cap.
pub fn clamp_inactivity_timeout_seconds(seconds: i32) -> i32 {
seconds.max(1)
}

/// Clamps sensitivity to the settings range.
pub fn clamp_sensitivity(sensitivity: f32) -> f32 {
sensitivity.clamp(MIN_SENSITIVITY, MAX_SENSITIVITY)
}

/// Normalizes wake text the Operit 1 way: lowercase, strip whitespace
/// and punctuation.
pub fn normalize_wake_text(text: &str) -> String {
text.to_lowercase()
.chars()
.filter(|c| {
!c.is_whitespace() &&!c.is_ascii_punctuation() &&!is_cjk_punctuation(*c)
})
.collect()
}

/// Plain phrase match. Regex mode is evaluated by the Android service,
/// which owns the recognizer; an invalid regex never matches there.
pub fn matches_wake_phrase(recognized: &str, phrase: &str) -> bool {
let target = Self::normalize_wake_text(phrase);
if target.is_empty() {
return false;
}
Self::normalize_wake_text(recognized).contains(&target)
}

/// Voice keyword attachment match: split on `|` or comma, substring,
/// case insensitive. Ported from Operit 1.
pub fn matches_keywords(text: &str, keyword_config: &str) -> bool {
if text.trim().is_empty() || keyword_config.trim().is_empty() {
return false;
}
let haystack = text.to_lowercase();
keyword_config
.split(['|', ','])
.map(|keyword| keyword.trim().to_lowercase())
.filter(|keyword|!keyword.is_empty())
.any(|keyword| haystack.contains(&keyword))
}
}

fn is_cjk_punctuation(c: char) -> bool {
matches!(
c,
'，' | '。'
| '！'
| '？'
| '；'
| '：'
| '、'
| '“'
| '”'
| '‘'
| '’'
| '（'
| '）'
| '《'
| '》'
)
}

#[cfg(test)]
mod tests {
use super::*;

#[test]
fn operit1_defaults() {
assert!(!DEFAULT_ALWAYS_LISTENING_ENABLED);
assert_eq!(DEFAULT_WAKE_PHRASE, "Xiao Ou");
assert!(!DEFAULT_WAKE_PHRASE_REGEX_ENABLED);
assert_eq!(DEFAULT_WAKE_RECOGNITION_MODE, "stt");
assert_eq!(DEFAULT_VOICE_CALL_INACTIVITY_TIMEOUT_SECONDS, 5);
assert!(DEFAULT_WAKE_GREETING_ENABLED);
assert_eq!(DEFAULT_WAKE_GREETING_TEXT, "I'm here");
assert!(!DEFAULT_WAKE_CREATE_NEW_CHAT_ON_WAKE_ENABLED);
assert_eq!(DEFAULT_AUTO_NEW_CHAT_GROUP, "Global Assistant");
assert!(DEFAULT_VOICE_AUTO_ATTACH_ENABLED);
assert_eq!(DEFAULT_SENSITIVITY, 0.865);
}

#[test]
fn ranges_have_no_artificial_caps() {
assert_eq!(WakeWordPreferences::clamp_inactivity_timeout_seconds(0), 1);
assert_eq!(
WakeWordPreferences::clamp_inactivity_timeout_seconds(9999),
9999
);
assert_eq!(WakeWordPreferences::clamp_sensitivity(0.1), 0.1);
assert_eq!(WakeWordPreferences::clamp_sensitivity(2.0), 1.0);
}

#[test]
fn phrase_matching_normalizes() {
assert!(WakeWordPreferences::matches_wake_phrase(
"Hey, Xiao Ou!",
"Xiao Ou"
));
assert!(WakeWordPreferences::matches_wake_phrase("小欧，你好", "小欧"));
assert!(!WakeWordPreferences::matches_wake_phrase(
"hello there",
"Xiao Ou"
));
assert!(!WakeWordPreferences::matches_wake_phrase("hello", " "));
}

#[test]
fn keyword_matching_splits() {
assert!(WakeWordPreferences::matches_keywords(
"what time is it",
"Time|What time"
));
assert!(WakeWordPreferences::matches_keywords(
"show my Screen",
"Screen"
));
assert!(!WakeWordPreferences::matches_keywords("hello", "Screen"));
assert!(!WakeWordPreferences::matches_keywords("", "Screen"));
}
}
