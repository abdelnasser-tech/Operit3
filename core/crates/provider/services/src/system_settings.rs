//! Rust consumers for the system settings the Flutter settings screens write.
//!
//! The Dart side stores one JSON object under `system_settings_v1` in
//! `extra_settings.preferences.json` (see SystemSettings.dart) and the
//! per-provider proxy and structured header secrets under
//! `provider_network_v1` in the encrypted `provider_network.preferences.json`.
//! This module is the single parser for both shapes. Every clamp and default
//! here mirrors the Dart model so a hand-edited or synced value can never
//! widen a range the UI enforces. Unknown fields are ignored so older and
//! newer builds can share the same stored object.

use serde_json::Value;

use operit_model::ModelThinking::ThinkingLevel;

/// Prompt, summary, thinking, fallback and provider network settings.
#[derive(Clone, Debug, PartialEq)]
pub struct ProviderSystemSettings {
    pub prompt: PromptSystemSettings,
    pub thinking: ThinkingSystemSettings,
    pub fallback: FallbackSystemSettings,
    pub provider_network: ProviderNetworkSettings,
}

impl Default for ProviderSystemSettings {
    fn default() -> Self {
        Self {
            prompt: PromptSystemSettings::default(),
            thinking: ThinkingSystemSettings::default(),
            fallback: FallbackSystemSettings::default(),
            provider_network: ProviderNetworkSettings::default(),
        }
    }
}

/// Custom system prompt, chat instructions and context summary rules.
/// Defaults and ranges match PromptSettings in SystemSettings.dart, which
/// ported Operit 1 ApiPreferences and ContextSummarySettingsScreen and the
/// AndroidHarness 4000 character chatInstructions cap.
#[derive(Clone, Debug, PartialEq)]
pub struct PromptSystemSettings {
    pub custom_system_prompt_template: String,
    pub chat_instructions: String,
    pub personalization_enabled: bool,
    pub active_prompt_name: String,
    pub enable_summary_by_message_count: bool,
    pub summary_message_count_threshold: usize,
    pub custom_summary_rules: String,
    pub dialogue_review_enabled: bool,
    pub dialogue_review_title: String,
    pub max_image_history_user_turns: usize,
    pub max_media_history_user_turns: usize,
}

impl Default for PromptSystemSettings {
    fn default() -> Self {
        Self {
            custom_system_prompt_template: String::new(),
            chat_instructions: String::new(),
            personalization_enabled: true,
            active_prompt_name: String::new(),
            enable_summary_by_message_count: true,
            summary_message_count_threshold: 16,
            custom_summary_rules: String::new(),
            dialogue_review_enabled: false,
            dialogue_review_title: String::new(),
            max_image_history_user_turns: 2,
            max_media_history_user_turns: 1,
        }
    }
}

/// One user-authored thinking rule. The first enabled rule whose provider
/// and model pattern match wins. A blank provider matches every provider and
/// a blank model pattern matches every model. The pattern is a glob where
/// `*` matches any run of characters and `?` matches one character,
/// case-insensitive, so `gpt-5*`, `*sonnet*` and an exact model id all work.
#[derive(Clone, Debug, PartialEq)]
pub struct ThinkingRule {
    pub id: String,
    pub name: String,
    pub enabled: bool,
    pub provider_id: String,
    pub model_pattern: String,
    pub level: ThinkingLevel,
    /// Reasoning token budget override, 0 means no override. Only APIs that
    /// spell a budget read it; effort-only APIs keep the level.
    pub budget_tokens: i64,
}

impl ThinkingRule {
    pub fn matches(&self, provider_id: &str, model_id: &str) -> bool {
        self.enabled
            && (self.provider_id.trim().is_empty() || self.provider_id.trim() == provider_id)
            && glob_matches(&self.model_pattern, model_id)
    }
}

/// Global thinking switch, user rules and the reasoning level mapping.
/// The mapping remaps the level a request would ask for, after rules, so a
/// user can say every `high` request goes out as `medium` on their gateway.
#[derive(Clone, Debug, PartialEq)]
pub struct ThinkingSystemSettings {
    pub global_enabled: bool,
    pub rules: Vec<ThinkingRule>,
    pub reasoning_mapping: Vec<(ThinkingLevel, ThinkingLevel)>,
}

impl Default for ThinkingSystemSettings {
    fn default() -> Self {
        Self {
            global_enabled: true,
            rules: Vec::new(),
            reasoning_mapping: Vec::new(),
        }
    }
}

impl ThinkingSystemSettings {
    /// The first enabled rule matching this provider and model, if any.
    pub fn matching_rule(&self, provider_id: &str, model_id: &str) -> Option<&ThinkingRule> {
        self.rules
            .iter()
            .find(|rule| rule.matches(provider_id, model_id))
    }

    /// Remaps one level through the reasoning mapping. Unmapped levels and
    /// identity mappings pass through unchanged.
    pub fn map_level(&self, level: ThinkingLevel) -> ThinkingLevel {
        self.reasoning_mapping
            .iter()
            .find(|(from, _)| *from == level)
            .map(|(_, to)| *to)
            .unwrap_or(level)
    }
}

/// How the fallback chain is chosen, matching AndroidHarness FallbackPolicy.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FallbackMode {
    /// No fallback. A failed send surfaces its error.
    Off,
    /// Other configured models, same provider first, resolved at send time.
    Default,
    /// The user ordered chain below, at most four models.
    Custom,
}

/// One fallback target.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FallbackTarget {
    pub provider_id: String,
    pub model_id: String,
}

/// Provider fallback chain settings. Retries repeat the same target before
/// moving to the next one, 0 to 5 as in AndroidHarness.
#[derive(Clone, Debug, PartialEq)]
pub struct FallbackSystemSettings {
    pub mode: FallbackMode,
    pub retries: usize,
    pub same_provider_only: bool,
    pub chain: Vec<FallbackTarget>,
}

impl Default for FallbackSystemSettings {
    fn default() -> Self {
        Self {
            mode: FallbackMode::Off,
            retries: 0,
            same_provider_only: false,
            chain: Vec::new(),
        }
    }
}

impl FallbackSystemSettings {
    /// The custom chain cleaned for one send: blanks, the primary target and
    /// duplicates removed, same-provider filter applied, capped at four.
    pub fn custom_chain_for(
        &self,
        primary_provider_id: &str,
        primary_model_id: &str,
    ) -> Vec<FallbackTarget> {
        clean_chain(
            self.chain.clone(),
            primary_provider_id,
            primary_model_id,
            self.same_provider_only,
        )
    }
}

/// The attempt order for one send: the primary model first, then each
/// fallback target in order. Retries repeat the same target before
/// moving to the next one, so retries 2 with one fallback target tries
/// the primary three times, then the fallback three times. `None` is
/// the primary model the caller already resolved.
pub fn fallback_attempt_targets(
    targets: &[FallbackTarget],
    retries: usize,
) -> Vec<Option<FallbackTarget>> {
    let mut attempts = Vec::new();
    for _ in 0..=retries {
        attempts.push(None);
    }
    for target in targets {
        for _ in 0..=retries {
            attempts.push(Some(target.clone()));
        }
    }
    attempts
}

/// Cleans any candidate chain the same way, for custom and default modes.
pub fn clean_chain(
    candidates: Vec<FallbackTarget>,
    primary_provider_id: &str,
    primary_model_id: &str,
    same_provider_only: bool,
) -> Vec<FallbackTarget> {
    let mut chain: Vec<FallbackTarget> = Vec::new();
    for target in candidates {
        let provider_id = target.provider_id.trim().to_string();
        let model_id = target.model_id.trim().to_string();
        if provider_id.is_empty() || model_id.is_empty() {
            continue;
        }
        if provider_id == primary_provider_id && model_id == primary_model_id {
            continue;
        }
        if same_provider_only && provider_id != primary_provider_id {
            continue;
        }
        let target = FallbackTarget {
            provider_id,
            model_id,
        };
        if !chain.contains(&target) {
            chain.push(target);
        }
        if chain.len() >= 4 {
            break;
        }
    }
    chain
}

/// How one provider reaches the network, matching AndroidHarness
/// ProviderProxy: inherit the global proxy, go direct, or use its own.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProxyMode {
    Inherit,
    Direct,
    Custom,
}

/// One proxy endpoint. Credentials live only in the encrypted provider
/// network preference file and are percent-encoded into the proxy URL the
/// HTTP host receives, never logged.
#[derive(Clone, Debug, PartialEq)]
pub struct ProxySettings {
    pub mode: ProxyMode,
    /// http, https, socks5 or socks5h.
    pub scheme: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
}

impl Default for ProxySettings {
    fn default() -> Self {
        Self {
            mode: ProxyMode::Inherit,
            scheme: "http".to_string(),
            host: String::new(),
            port: 0,
            username: String::new(),
            password: String::new(),
        }
    }
}

impl ProxySettings {
    /// Validates the endpoint the way AndroidHarness does: host 1 to 253
    /// characters, port 1 to 65535, scheme one of the four. Returns a named
    /// error the settings UI and the send path can both surface.
    pub fn validate(&self) -> Result<(), String> {
        if !matches!(self.scheme.as_str(), "http" | "https" | "socks5" | "socks5h") {
            return Err(format!(
                "Proxy scheme must be http, https, socks5 or socks5h, not {}",
                self.scheme
            ));
        }
        let host = self.host.trim();
        if host.is_empty() || host.chars().count() > 253 {
            return Err("Proxy host must be 1 to 253 characters".to_string());
        }
        if host.chars().any(|c| c.is_whitespace() || c.is_control() || "/@:?#[]".contains(c)) {
            return Err("Proxy host contains characters a host name cannot have".to_string());
        }
        if self.port == 0 {
            return Err("Proxy port must be 1 to 65535".to_string());
        }
        Ok(())
    }

    /// The proxy URL for the HTTP host, or None when this endpoint is not a
    /// usable custom proxy. An invalid custom proxy is an error, never a
    /// silent direct connection, so traffic cannot leak around the proxy
    /// the user configured.
    pub fn proxy_url(&self) -> Result<Option<String>, String> {
        if self.mode != ProxyMode::Custom {
            return Ok(None);
        }
        self.validate()?;
        let auth = if self.username.is_empty() && self.password.is_empty() {
            String::new()
        } else {
            format!(
                "{}:{}@",
                percent_encode_userinfo(&self.username),
                percent_encode_userinfo(&self.password)
            )
        };
        Ok(Some(format!(
            "{}://{}{}:{}",
            self.scheme,
            auth,
            self.host.trim(),
            self.port
        )))
    }
}

/// One structured custom header row. Disabled rows are kept but not sent.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct StructuredHeader {
    pub name: String,
    pub value: String,
    pub enabled: bool,
}

/// Per-provider network overrides keyed by provider profile id.
#[derive(Clone, Debug, PartialEq)]
pub struct ProviderNetworkOverride {
    pub provider_id: String,
    pub proxy: ProxySettings,
    pub headers: Vec<StructuredHeader>,
}

/// Global proxy plus per-provider overrides, from the encrypted file.
#[derive(Clone, Debug, PartialEq)]
pub struct ProviderNetworkSettings {
    pub global_proxy: ProxySettings,
    pub providers: Vec<ProviderNetworkOverride>,
}

impl Default for ProviderNetworkSettings {
    fn default() -> Self {
        Self {
            // The global proxy itself defaults to direct. Inherit on a
            // provider therefore means direct until a global proxy is set.
            global_proxy: ProxySettings {
                mode: ProxyMode::Direct,
                ..ProxySettings::default()
            },
            providers: Vec::new(),
        }
    }
}

impl ProviderNetworkSettings {
    pub fn override_for(&self, provider_id: &str) -> Option<&ProviderNetworkOverride> {
        self.providers
            .iter()
            .find(|entry| entry.provider_id == provider_id)
    }

    /// Resolves the proxy URL one provider's requests must use. Inherit
    /// reads the global proxy, Direct forces no proxy even when a global
    /// proxy exists, Custom uses the provider's own endpoint.
    pub fn proxy_url_for(&self, provider_id: &str) -> Result<Option<String>, String> {
        let Some(entry) = self.override_for(provider_id) else {
            return self.global_proxy.proxy_url();
        };
        match entry.proxy.mode {
            ProxyMode::Direct => Ok(None),
            ProxyMode::Custom => entry.proxy.proxy_url(),
            ProxyMode::Inherit => self.global_proxy.proxy_url(),
        }
    }

    /// Enabled structured headers for one provider, validated. A header
    /// name must be a valid HTTP token and a value must not carry CR or LF,
    /// so a stored row can never smuggle a second header into a request.
    pub fn headers_for(&self, provider_id: &str) -> Result<Vec<(String, String)>, String> {
        let Some(entry) = self.override_for(provider_id) else {
            return Ok(Vec::new());
        };
        let mut headers = Vec::new();
        for header in &entry.headers {
            if !header.enabled {
                continue;
            }
            let name = header.name.trim();
            if name.is_empty() {
                continue;
            }
            if !name.bytes().all(is_header_name_byte) {
                return Err(format!("Custom header name is not a valid HTTP token: {name}"));
            }
            if header.value.contains(['\r', '\n']) {
                return Err(format!(
                    "Custom header value for {name} must not contain line breaks"
                ));
            }
            headers.push((name.to_string(), header.value.clone()));
        }
        Ok(headers)
    }
}

fn is_header_name_byte(byte: u8) -> bool {
    byte.is_ascii_alphanumeric()
        || matches!(
            byte,
            b'!' | b'#'
                | b'$'
                | b'%'
                | b'&'
                | b'\''
                | b'*'
                | b'+'
                | b'-'
                | b'.'
                | b'^'
                | b'_'
                | b'`'
                | b'|'
                | b'~'
        )
}

/// Percent-encodes proxy credentials for URL userinfo, RFC 3986 unreserved
/// characters pass through and everything else is encoded, so a password
/// containing @ or : cannot change which host the URL names.
pub fn percent_encode_userinfo(value: &str) -> String {
    let mut encoded = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~') {
            encoded.push(byte as char);
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    encoded
}

/// Case-insensitive glob match with `*` and `?`. An empty pattern matches
/// everything, which is how a rule says every model.
pub fn glob_matches(pattern: &str, value: &str) -> bool {
    let pattern = pattern.trim();
    if pattern.is_empty() {
        return true;
    }
    let pattern: Vec<char> = pattern.chars().flat_map(char::to_lowercase).collect();
    let value: Vec<char> = value.chars().flat_map(char::to_lowercase).collect();
    glob_match_here(&pattern, &value)
}

fn glob_match_here(pattern: &[char], value: &[char]) -> bool {
    if pattern.is_empty() {
        return value.is_empty();
    }
    if pattern[0] == '*' {
        // Collapse a run of stars, then try every split point.
        let rest = &pattern[pattern.iter().take_while(|c| **c == '*').count()..];
        if rest.is_empty() {
            return true;
        }
        return (0..=value.len()).any(|split| glob_match_here(rest, &value[split..]));
    }
    if value.is_empty() {
        return false;
    }
    if pattern[0] != '?' && pattern[0] != value[0] {
        return false;
    }
    glob_match_here(&pattern[1..], &value[1..])
}

/// Merges structured headers over the provider profile's legacy JSON
/// customHeaders string. Structured rows win on a case-insensitive name
/// match, so the settings UI is the authority and the legacy field keeps
/// working for providers the user never opened there. The result is the
/// same JSON object string every provider constructor already parses.
pub fn merge_custom_headers(
    legacy_json: &str,
    structured: &[(String, String)],
) -> Result<String, String> {
    if structured.is_empty() {
        return Ok(legacy_json.to_string());
    }
    let mut merged: Vec<(String, String)> = Vec::new();
    let legacy: Value = if legacy_json.trim().is_empty() {
        Value::Object(Default::default())
    } else {
        serde_json::from_str(legacy_json)
            .map_err(|error| format!("customHeaders is not valid JSON: {error}"))?
    };
    let object = legacy
        .as_object()
        .ok_or_else(|| "customHeaders is not a JSON object".to_string())?;
    for (name, value) in object {
        let value = value
            .as_str()
            .ok_or_else(|| format!("customHeaders value for {name} is not a string"))?;
        merged.push((name.clone(), value.to_string()));
    }
    for (name, value) in structured {
        merged.retain(|(existing, _)| !existing.eq_ignore_ascii_case(name));
        merged.push((name.clone(), value.clone()));
    }
    let object: serde_json::Map<String, Value> = merged
        .into_iter()
        .map(|(name, value)| (name, Value::String(value)))
        .collect();
    Ok(Value::Object(object).to_string())
}

/// Messages since the last summary that count toward the message-count
/// threshold. Only user and AI messages count, matching Operit 1, so tool
/// and system rows cannot trigger a summary on their own.
pub fn messages_since_last_summary<'a, I>(senders: I) -> usize
where
    I: IntoIterator<Item = &'a str>,
{
    let senders: Vec<&str> = senders.into_iter().collect();
    let start = senders
        .iter()
        .rposition(|sender| *sender == "summary")
        .map(|index| index + 1)
        .unwrap_or(0);
    senders[start..]
        .iter()
        .filter(|sender| matches!(**sender, "user" | "ai"))
        .count()
}

/// Whether the message-count rule fires for this history.
pub fn summary_by_message_count_due(prompt: &PromptSystemSettings, message_count: usize) -> bool {
    prompt.enable_summary_by_message_count
        && message_count >= prompt.summary_message_count_threshold
}

impl ProviderSystemSettings {
    /// Parses the two stored objects. Either may be missing, which reads as
    /// defaults, so a fresh install and a build without the settings screen
    /// behave exactly as before.
    pub fn from_stored(system_settings: Option<&Value>, provider_network: Option<&Value>) -> Self {
        let mut settings = ProviderSystemSettings::default();
        if let Some(root) = system_settings.and_then(Value::as_object) {
            if let Some(prompt) = root.get("prompt") {
                settings.prompt = parse_prompt(prompt);
            }
            if let Some(thinking) = root.get("thinking") {
                settings.thinking = parse_thinking(thinking);
            }
            if let Some(fallback) = root.get("fallback") {
                settings.fallback = parse_fallback(fallback);
            }
        }
        if let Some(network) = provider_network {
            settings.provider_network = parse_provider_network(network);
        }
        settings
    }
}

fn object(value: &Value) -> Option<&serde_json::Map<String, Value>> {
    value.as_object()
}

fn text(value: Option<&Value>, max_chars: usize) -> String {
    let Some(value) = value.and_then(Value::as_str) else {
        return String::new();
    };
    value.chars().take(max_chars).collect()
}

fn boolean(value: Option<&Value>, fallback: bool) -> bool {
    value.and_then(Value::as_bool).unwrap_or(fallback)
}

fn integer(value: Option<&Value>, fallback: i64, min: i64, max: i64) -> i64 {
    let parsed = value
        .and_then(|value| {
            value
                .as_i64()
                .or_else(|| value.as_f64().map(|number| number.round() as i64))
        })
        .unwrap_or(fallback);
    parsed.clamp(min, max)
}

fn parse_prompt(value: &Value) -> PromptSystemSettings {
    let Some(json) = object(value) else {
        return PromptSystemSettings::default();
    };
    let defaults = PromptSystemSettings::default();
    PromptSystemSettings {
        custom_system_prompt_template: text(json.get("customSystemPromptTemplate"), 32000),
        chat_instructions: text(json.get("chatInstructions"), 4000),
        personalization_enabled: boolean(
            json.get("personalizationEnabled"),
            defaults.personalization_enabled,
        ),
        active_prompt_name: text(json.get("activePromptName"), 120),
        enable_summary_by_message_count: boolean(
            json.get("enableSummaryByMessageCount"),
            defaults.enable_summary_by_message_count,
        ),
        summary_message_count_threshold: integer(
            json.get("summaryMessageCountThreshold"),
            defaults.summary_message_count_threshold as i64,
            2,
            200,
        ) as usize,
        custom_summary_rules: text(json.get("customSummaryRules"), 8000),
        dialogue_review_enabled: boolean(json.get("dialogueReviewEnabled"), false),
        dialogue_review_title: text(json.get("dialogueReviewTitle"), 120),
        max_image_history_user_turns: integer(json.get("maxImageHistoryUserTurns"), 2, 0, 20)
            as usize,
        max_media_history_user_turns: integer(json.get("maxMediaHistoryUserTurns"), 1, 0, 20)
            as usize,
    }
}

fn parse_thinking(value: &Value) -> ThinkingSystemSettings {
    let Some(json) = object(value) else {
        return ThinkingSystemSettings::default();
    };
    let mut settings = ThinkingSystemSettings {
        global_enabled: boolean(json.get("globalEnabled"), true),
        ..ThinkingSystemSettings::default()
    };
    if let Some(rules) = json.get("rules").and_then(Value::as_array) {
        for entry in rules.iter().take(64) {
            let Some(rule) = object(entry) else { continue };
            let Some(level) = ThinkingLevel::fromName(&text(rule.get("level"), 16)) else {
                continue;
            };
            settings.rules.push(ThinkingRule {
                id: text(rule.get("id"), 128),
                name: text(rule.get("name"), 120),
                enabled: boolean(rule.get("enabled"), true),
                provider_id: text(rule.get("providerId"), 256),
                model_pattern: text(rule.get("modelPattern"), 256),
                level,
                budget_tokens: integer(rule.get("budgetTokens"), 0, 0, 1_000_000),
            });
        }
    }
    if let Some(mapping) = json.get("reasoningMapping").and_then(Value::as_object) {
        for (from, to) in mapping {
            let (Some(from), Some(to)) = (
                ThinkingLevel::fromName(from),
                to.as_str().and_then(ThinkingLevel::fromName),
            ) else {
                continue;
            };
            if from != to {
                settings.reasoning_mapping.push((from, to));
            }
        }
    }
    settings
}

fn parse_fallback(value: &Value) -> FallbackSystemSettings {
    let Some(json) = object(value) else {
        return FallbackSystemSettings::default();
    };
    let mode = match text(json.get("mode"), 16).as_str() {
        "default" => FallbackMode::Default,
        "custom" => FallbackMode::Custom,
        _ => FallbackMode::Off,
    };
    let mut chain = Vec::new();
    if let Some(entries) = json.get("chain").and_then(Value::as_array) {
        for entry in entries.iter().take(64) {
            let Some(entry) = object(entry) else { continue };
            chain.push(FallbackTarget {
                provider_id: text(entry.get("providerId"), 256),
                model_id: text(entry.get("modelId"), 256),
            });
        }
    }
    FallbackSystemSettings {
        mode,
        retries: integer(json.get("retries"), 0, 0, 5) as usize,
        same_provider_only: boolean(json.get("sameProviderOnly"), false),
        chain,
    }
}

fn parse_proxy(value: Option<&Value>, default_mode: ProxyMode) -> ProxySettings {
    let Some(json) = value.and_then(object) else {
        return ProxySettings {
            mode: default_mode,
            ..ProxySettings::default()
        };
    };
    let mode = match text(json.get("mode"), 16).as_str() {
        "direct" => ProxyMode::Direct,
        "custom" => ProxyMode::Custom,
        _ => ProxyMode::Inherit,
    };
    let scheme = text(json.get("scheme"), 16).to_ascii_lowercase();
    ProxySettings {
        mode,
        scheme: if scheme.is_empty() {
            "http".to_string()
        } else {
            scheme
        },
        host: text(json.get("host"), 253),
        port: integer(json.get("port"), 0, 0, 65535) as u16,
        username: text(json.get("username"), 256),
        password: text(json.get("password"), 1024),
    }
}

fn parse_provider_network(value: &Value) -> ProviderNetworkSettings {
    let Some(json) = object(value) else {
        return ProviderNetworkSettings::default();
    };
    let mut settings = ProviderNetworkSettings {
        global_proxy: parse_proxy(json.get("globalProxy"), ProxyMode::Direct),
        providers: Vec::new(),
    };
    // A global proxy stored as inherit has nothing above it to inherit
    // from, so it reads as direct rather than looping.
    if settings.global_proxy.mode == ProxyMode::Inherit {
        settings.global_proxy.mode = ProxyMode::Direct;
    }
    if let Some(entries) = json.get("providers").and_then(Value::as_array) {
        for entry in entries.iter().take(256) {
            let Some(entry) = object(entry) else { continue };
            let provider_id = text(entry.get("providerId"), 256);
            if provider_id.trim().is_empty() {
                continue;
            }
            let mut headers = Vec::new();
            if let Some(rows) = entry.get("headers").and_then(Value::as_array) {
                for row in rows.iter().take(64) {
                    let Some(row) = object(row) else { continue };
                    headers.push(StructuredHeader {
                        name: text(row.get("name"), 256),
                        value: text(row.get("value"), 8192),
                        enabled: boolean(row.get("enabled"), true),
                    });
                }
            }
            settings.providers.push(ProviderNetworkOverride {
                provider_id,
                proxy: parse_proxy(entry.get("proxy"), ProxyMode::Inherit),
                headers,
            });
        }
    }
    settings
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn defaults_match_dart_prompt_settings() {
        let settings = ProviderSystemSettings::from_stored(None, None);
        assert_eq!(settings.prompt.summary_message_count_threshold, 16);
        assert!(settings.prompt.enable_summary_by_message_count);
        assert!(settings.prompt.personalization_enabled);
        assert_eq!(settings.prompt.max_image_history_user_turns, 2);
        assert_eq!(settings.prompt.max_media_history_user_turns, 1);
        assert!(settings.thinking.global_enabled);
        assert_eq!(settings.fallback.mode, FallbackMode::Off);
    }

    #[test]
    fn prompt_ranges_clamp_like_dart() {
        let stored = json!({"prompt": {
            "summaryMessageCountThreshold": 1,
            "chatInstructions": "x".repeat(5000),
            "maxImageHistoryUserTurns": 99
        }});
        let settings = ProviderSystemSettings::from_stored(Some(&stored), None);
        assert_eq!(settings.prompt.summary_message_count_threshold, 2);
        assert_eq!(settings.prompt.chat_instructions.chars().count(), 4000);
        assert_eq!(settings.prompt.max_image_history_user_turns, 20);
    }

    #[test]
    fn thinking_rules_match_provider_and_glob_in_order() {
        let stored = json!({"thinking": {
            "globalEnabled": true,
            "rules": [
                {"id": "a", "enabled": false, "providerId": "", "modelPattern": "*", "level": "max"},
                {"id": "b", "enabled": true, "providerId": "p1", "modelPattern": "gpt-5*", "level": "low", "budgetTokens": 4096},
                {"id": "c", "enabled": true, "providerId": "", "modelPattern": "*sonnet*", "level": "high"}
            ],
            "reasoningMapping": {"low": "medium", "high": "high", "bogus": "low"}
        }});
        let settings = ProviderSystemSettings::from_stored(Some(&stored), None);
        let rule = settings.thinking.matching_rule("p1", "gpt-5.2").unwrap();
        assert_eq!(rule.id, "b");
        assert_eq!(rule.budget_tokens, 4096);
        assert!(settings.thinking.matching_rule("p2", "gpt-5.2").is_none());
        assert_eq!(
            settings.thinking.matching_rule("p2", "claude-sonnet-4").unwrap().id,
            "c"
        );
        assert_eq!(
            settings.thinking.map_level(ThinkingLevel::Low),
            ThinkingLevel::Medium
        );
        assert_eq!(
            settings.thinking.map_level(ThinkingLevel::High),
            ThinkingLevel::High
        );
    }

    #[test]
    fn glob_matching_covers_star_question_and_case() {
        assert!(glob_matches("", "anything"));
        assert!(glob_matches("*", "anything"));
        assert!(glob_matches("GPT-?", "gpt-5"));
        assert!(!glob_matches("gpt-?", "gpt-55"));
        assert!(glob_matches("*mini*", "o4-mini-high"));
        assert!(!glob_matches("gpt-*", "claude-1"));
    }

    #[test]
    fn fallback_chain_cleans_primary_duplicates_and_cap() {
        let stored = json!({"fallback": {
            "mode": "custom", "retries": 99, "sameProviderOnly": false,
            "chain": [
                {"providerId": "p1", "modelId": "m1"},
                {"providerId": "p2", "modelId": "m2"},
                {"providerId": "p2", "modelId": "m2"},
                {"providerId": "", "modelId": "m3"},
                {"providerId": "p3", "modelId": "m3"},
                {"providerId": "p4", "modelId": "m4"},
                {"providerId": "p5", "modelId": "m5"}
            ]
        }});
        let settings = ProviderSystemSettings::from_stored(Some(&stored), None);
        assert_eq!(settings.fallback.retries, 5);
        let chain = settings.fallback.custom_chain_for("p1", "m1");
        assert_eq!(chain.len(), 4);
        assert_eq!(chain[0].provider_id, "p2");
        assert_eq!(chain[3].provider_id, "p5");
    }

    #[test]
    fn proxy_resolution_inherit_direct_custom_and_credentials() {
        let network = json!({
            "globalProxy": {"mode": "custom", "scheme": "socks5", "host": "proxy.local", "port": 1080, "username": "u@x", "password": "p:ss"},
            "providers": [
                {"providerId": "direct-one", "proxy": {"mode": "direct"}},
                {"providerId": "own", "proxy": {"mode": "custom", "scheme": "http", "host": "127.0.0.1", "port": 8080}},
                {"providerId": "inherit-one", "proxy": {"mode": "inherit"}}
            ]
        });
        let settings = ProviderSystemSettings::from_stored(None, Some(&network));
        assert_eq!(
            settings.provider_network.proxy_url_for("unknown").unwrap(),
            Some("socks5://u%40x:p%3Ass@proxy.local:1080".to_string())
        );
        assert_eq!(
            settings.provider_network.proxy_url_for("inherit-one").unwrap(),
            settings.provider_network.proxy_url_for("unknown").unwrap()
        );
        assert_eq!(
            settings.provider_network.proxy_url_for("direct-one").unwrap(),
            None
        );
        assert_eq!(
            settings.provider_network.proxy_url_for("own").unwrap(),
            Some("http://127.0.0.1:8080".to_string())
        );
    }

    #[test]
    fn invalid_custom_proxy_is_an_error_not_a_direct_connection() {
        let network = json!({"providers": [
            {"providerId": "bad", "proxy": {"mode": "custom", "scheme": "http", "host": "", "port": 8080}}
        ]});
        let settings = ProviderSystemSettings::from_stored(None, Some(&network));
        assert!(settings.provider_network.proxy_url_for("bad").is_err());
    }

    #[test]
    fn structured_headers_win_over_legacy_json_and_validate() {
        let merged = merge_custom_headers(
            r#"{"X-Old":"1","x-keep":"2"}"#,
            &[("X-Old".to_string(), "new".to_string())],
        )
        .unwrap();
        let parsed: Value = serde_json::from_str(&merged).unwrap();
        assert_eq!(parsed["X-Old"], "new");
        assert_eq!(parsed["x-keep"], "2");

        let network = json!({"providers": [{"providerId": "p", "headers": [
            {"name": "X-On", "value": "1", "enabled": true},
            {"name": "X-Off", "value": "2", "enabled": false}
        ]}]});
        let settings = ProviderSystemSettings::from_stored(None, Some(&network));
        assert_eq!(
            settings.provider_network.headers_for("p").unwrap(),
            vec![("X-On".to_string(), "1".to_string())]
        );

        let bad = json!({"providers": [{"providerId": "p", "headers": [
            {"name": "X-Bad", "value": "1\r\nInjected: 2", "enabled": true}
        ]}]});
        let settings = ProviderSystemSettings::from_stored(None, Some(&bad));
        assert!(settings.provider_network.headers_for("p").is_err());
    }

    #[test]
    fn message_count_counts_user_and_ai_since_last_summary() {
        assert_eq!(
            messages_since_last_summary(["user", "ai", "tool", "user"]),
            3
        );
        assert_eq!(
            messages_since_last_summary(["user", "ai", "summary", "user", "system"]),
            1
        );
        let prompt = PromptSystemSettings {
            summary_message_count_threshold: 3,
            ..PromptSystemSettings::default()
        };
        assert!(summary_by_message_count_due(&prompt, 3));
        assert!(!summary_by_message_count_due(&prompt, 2));
        let off = PromptSystemSettings {
            enable_summary_by_message_count: false,
            ..prompt
        };
        assert!(!summary_by_message_count_due(&off, 99));
    }
}
