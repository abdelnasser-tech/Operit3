//! Rust consumers for the system settings the Flutter settings screens write.
//!
//! The Dart side stores one JSON object under `system_settings_v1` in
//! `extra_settings.preferences.json` (see SystemSettings.dart) and the
//! per-provider proxy and structured header secrets under
//! `provider_network_v1` in the encrypted `provider_network.preferences.json`.
//! This module is the single parser for both shapes. Every floor and default
//! here mirrors the Dart model. Counts, rounds, retries, chain length,
//! and text length have no ceiling: silent truncation corrupts prompts,
//! passwords, and ids, and invented caps made Operit 3 more limited
//! than Operit 1 and AndroidHarness. Unknown fields are ignored so older and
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
    pub prompt_order: PromptOrderSettings,
    pub saf_bookmarks: Vec<SafBookmarkSetting>,
    pub planning: PlanningSettings,
}

impl Default for ProviderSystemSettings {
    fn default() -> Self {
        Self {
            prompt: PromptSystemSettings::default(),
            thinking: ThinkingSystemSettings::default(),
            fallback: FallbackSystemSettings::default(),
            provider_network: ProviderNetworkSettings::default(),
            prompt_order: PromptOrderSettings::default(),
            saf_bookmarks: Vec::new(),
            planning: PlanningSettings::default(),
        }
    }
}

/// Persisted prompt ordering for tools, plugins and skills, matching
/// PromptOrderSettings in SystemSettings.dart and Operit 1
/// TOOL_PROMPT_ORDER_JSON, PLUGIN_ORDER_JSON and SKILL_ORDER_JSON.
/// Listed names come first in that order; the rest keep their
/// existing relative order.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct PromptOrderSettings {
    pub tool_order: Vec<String>,
    pub plugin_order: Vec<String>,
    pub skill_order: Vec<String>,
}

/// Sorts items so names in `order` come first in that order and the
/// rest keep their relative order. Unknown and duplicate order
/// entries are ignored.
pub fn sort_by_prompt_order<T, F>(items: &mut Vec<T>, order: &[String], name_of: F)
where
    F: Fn(&T) -> &str,
{
    if order.is_empty() || items.len() < 2 {
        return;
    }
    let mut rank: std::collections::HashMap<&str, usize> = std::collections::HashMap::new();
    for (index, name) in order.iter().enumerate() {
        rank.entry(name.trim()).or_insert(index);
    }
    let mut indexed: Vec<(usize, T)> = items.drain(..).enumerate().collect();
    indexed.sort_by(|left, right| {
        let left_rank = rank.get(name_of(&left.1).trim());
        let right_rank = rank.get(name_of(&right.1).trim());
        match (left_rank, right_rank) {
            (Some(left_rank), Some(right_rank)) => left_rank.cmp(right_rank),
            (Some(_), None) => std::cmp::Ordering::Less,
            (None, Some(_)) => std::cmp::Ordering::Greater,
            (None, None) => left.0.cmp(&right.0),
        }
    });
    items.extend(indexed.into_iter().map(|(_, item)| item));
}

/// One user SAF bookmark, matching SafBookmarkSetting in
/// SystemSettings.dart and Operit 1 SAF_BOOKMARKS_JSON.
#[derive(Clone, Debug, PartialEq)]
pub struct SafBookmarkSetting {
    pub name: String,
    pub uri: String,
    pub enabled: bool,
}

impl SafBookmarkSetting {
    pub fn is_usable(&self) -> bool {
        self.enabled
            && !self.name.trim().is_empty()
            && (self.uri.trim().starts_with("content://") || self.uri.trim().starts_with('/'))
    }
}

/// Planning and execution model split, matching PlanningSettings in
/// SystemSettings.dart and AndroidHarness planningModelsEnabled.
/// The first `planning_rounds` model rounds run on the planning
/// target, later tool-result rounds on the execution target. A
/// blank target keeps the chat model for that phase.
#[derive(Clone, Debug, PartialEq)]
pub struct PlanningSettings {
    pub enabled: bool,
    pub planning_provider_id: String,
    pub planning_model_id: String,
    pub execution_provider_id: String,
    pub execution_model_id: String,
    pub planning_rounds: usize,
    pub apply_to_subtasks: bool,
}

impl Default for PlanningSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            planning_provider_id: String::new(),
            planning_model_id: String::new(),
            execution_provider_id: String::new(),
            execution_model_id: String::new(),
            planning_rounds: 1,
            apply_to_subtasks: false,
        }
    }
}

impl PlanningSettings {
    pub fn planning_target(&self) -> Option<(String, String)> {
        target(&self.planning_provider_id, &self.planning_model_id)
    }

    pub fn execution_target(&self) -> Option<(String, String)> {
        target(&self.execution_provider_id, &self.execution_model_id)
    }

    /// The model target for one round, 0-based. Rounds before
    /// `planning_rounds` plan, the rest execute. Returns None when
    /// the split is off or that phase has no target, meaning the
    /// chat model runs the round.
    pub fn target_for_round(&self, round_index: usize) -> Option<(String, String)> {
        if !self.enabled {
            return None;
        }
        if round_index < self.planning_rounds {
            self.planning_target()
        } else {
            self.execution_target()
        }
    }
}

fn target(provider_id: &str, model_id: &str) -> Option<(String, String)> {
    let provider_id = provider_id.trim();
    let model_id = model_id.trim();
    if provider_id.is_empty() || model_id.is_empty() {
        return None;
    }
    Some((provider_id.to_string(), model_id.to_string()))
}

/// Custom system prompt, chat instructions and context summary rules.
/// Defaults and ranges match PromptSettings in SystemSettings.dart, which
/// ported Operit 1 ApiPreferences and ContextSummarySettingsScreen and the
/// AndroidHarness chatInstructions, with no length cap.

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
    /// Auto-compact percent threshold, earlier of this and the model
    /// summary ratio wins. Default 85, matching the model default.
    pub auto_compact_percent: i64,
    /// Auto-compact absolute token threshold, 0 is off. Harness
    /// presets are 250000, 350000, and 1000000.
    pub auto_compact_absolute_tokens: i64,
    /// Learn a lower window from provider context-length rejections.
    pub overflow_learning_enabled: bool,
    /// Hold generated summaries for edit and approval before applying.
    pub review_summary_before_apply: bool,
    /// Instructions injected in every system prompt, so compaction
    /// of history can never summarize them away.
    pub pinned_instructions: String,
    /// Per-task budgets, 0 is off for each.
    pub task_budget_tokens: i64,
    pub task_budget_cost_usd: f64,
    pub task_budget_minutes: i64,
    /// Learned context limits by "providerId:modelId", written by
    /// overflow learning, reset from settings.
    pub learned_context_limits: std::collections::HashMap<String, i64>,
    /// How often replies include pictures: none, lessOften,
    /// defaultLevel, moreOften, or always. Default defaultLevel.
    pub image_frequency: String,
    /// Per-chat chat-instruction overrides by chat id.
    pub chat_instruction_overrides:
        std::collections::HashMap<String, ChatInstructionOverride>,
}

/// Per-chat override of the global chat instructions. Mode keep
/// appends text after the global instructions, replace uses text
/// instead, off sends none in that chat.
#[derive(Clone, Debug, PartialEq)]
pub struct ChatInstructionOverride {
    pub mode: String,
    pub text: String,
}

impl PromptSystemSettings {
    /// Resolves the chat instructions for one chat, applying its
    /// override when present.
    pub fn chat_instructions_for(&self, chat_id: Option<&str>) -> String {
        let global = self.chat_instructions.trim();
        let Some(entry) = chat_id.and_then(|id| self.chat_instruction_overrides.get(id))
        else {
            return global.to_string();
        };
        match entry.mode.as_str() {
            "off" => String::new(),
            "replace" => entry.text.trim().to_string(),
            _ => {
                let extra = entry.text.trim();
                if global.is_empty() {
                    extra.to_string()
                } else if extra.is_empty() {
                    global.to_string()
                } else {
                    format!("{global}\n{extra}")
                }
            }
        }
    }

    /// Prompt line for the image frequency level. Empty only for an
    /// unknown stored value, which parsing already normalizes.
    pub fn image_frequency_prompt(&self) -> &'static str {
        match self.image_frequency.as_str() {
            "none" => "Do not add pictures to replies. Answer with text and links only.",
            "lessOften" => {
                "Add pictures only when the user asks, or when words are not enough."
            }
            "moreOften" => "Lean toward adding pictures for visual subjects.",
            "always" => "Add a relevant picture whenever one is available.",
            _ => "Decide yourself when pictures help the reply.",
        }
    }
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
            dialogue_review_enabled: true,
            dialogue_review_title: String::new(),
            max_image_history_user_turns: 2,
            max_media_history_user_turns: 1,
            auto_compact_percent: 85,
            auto_compact_absolute_tokens: 0,
            overflow_learning_enabled: true,
            review_summary_before_apply: false,
            pinned_instructions: String::new(),
            task_budget_tokens: 0,
            task_budget_cost_usd: 0.0,
            task_budget_minutes: 0,
            learned_context_limits: std::collections::HashMap::new(),
            image_frequency: "defaultLevel".to_string(),
            chat_instruction_overrides: std::collections::HashMap::new(),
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
    /// The user ordered chain below, unlimited length.
    Custom,
}

/// One fallback target.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FallbackTarget {
    pub provider_id: String,
    pub model_id: String,
}

/// How one chat overrides the global fallback settings, matching
/// AndroidHarness per-chat fallback: default, custom, or off.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FallbackChatMode {
    /// Use the global fallback settings for this chat.
    Default,
    /// Use this chat's own chain, retries, and same-provider flag.
    Custom,
    /// No fallback in this chat, whatever the global settings say.
    Off,
}

/// One chat's fallback override. Only read when mode is Custom, except
/// Off which disables fallback for the chat outright.
#[derive(Clone, Debug, PartialEq)]
pub struct FallbackChatOverride {
    pub mode: FallbackChatMode,
    pub retries: usize,
    pub same_provider_only: bool,
    pub chain: Vec<FallbackTarget>,
}

impl Default for FallbackChatOverride {
    fn default() -> Self {
        Self {
            mode: FallbackChatMode::Default,
            retries: 3,
            same_provider_only: false,
            chain: Vec::new(),
        }
    }
}

/// Provider fallback chain settings. Retries repeat the same target before
/// moving to the next one, 0 to 5, default 3. The chain has no length
/// cap, so it holds at least the 4 backup models AndroidHarness allows
/// and can be raised without a settings change. Mode defaults to Off,
/// matching AndroidHarness: fallback never switches models until the
/// user turns it on.
#[derive(Clone, Debug, PartialEq)]
pub struct FallbackSystemSettings {
    pub mode: FallbackMode,
    pub retries: usize,
    pub same_provider_only: bool,
    pub chain: Vec<FallbackTarget>,
    /// Per-chat overrides by chat id. A chat with no entry, or an entry
    /// in Default mode, uses the global settings above.
    pub chat_overrides: std::collections::HashMap<String, FallbackChatOverride>,
}

impl Default for FallbackSystemSettings {
    fn default() -> Self {
        Self {
            mode: FallbackMode::Off,
            retries: 3,
            same_provider_only: false,
            chain: Vec::new(),
            chat_overrides: std::collections::HashMap::new(),
        }
    }
}

impl FallbackSystemSettings {
    /// The custom chain cleaned for one send: blanks, the primary target and
    /// duplicates removed, same-provider filter applied, no length cap.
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

    /// The settings that govern one chat. A Custom override replaces the
    /// global mode, retries, same-provider flag, and chain for that chat
    /// only. An Off override disables fallback for that chat. Anything
    /// else returns the global settings unchanged. The returned value
    /// carries no chat overrides of its own.
    pub fn effective_for_chat(&self, chat_id: Option<&str>) -> FallbackSystemSettings {
        let Some(chat_id) = chat_id.map(str::trim).filter(|id| !id.is_empty()) else {
            return self.without_overrides();
        };
        match self.chat_overrides.get(chat_id) {
            Some(chat_override) if chat_override.mode == FallbackChatMode::Off => {
                FallbackSystemSettings {
                    mode: FallbackMode::Off,
                    ..self.without_overrides()
                }
            }
            Some(chat_override) if chat_override.mode == FallbackChatMode::Custom => {
                FallbackSystemSettings {
                    mode: FallbackMode::Custom,
                    retries: chat_override.retries.min(5),
                    same_provider_only: chat_override.same_provider_only,
                    chain: chat_override.chain.clone(),
                    chat_overrides: std::collections::HashMap::new(),
                }
            }
            _ => self.without_overrides(),
        }
    }

    fn without_overrides(&self) -> FallbackSystemSettings {
        FallbackSystemSettings {
            mode: self.mode,
            retries: self.retries.min(5),
            same_provider_only: self.same_provider_only,
            chain: self.chain.clone(),
            chat_overrides: std::collections::HashMap::new(),
        }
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
            if let Some(prompt_order) = root.get("promptOrder") {
                settings.prompt_order = parse_prompt_order(prompt_order);
            }
            if let Some(bookmarks) = root.get("safBookmarks") {
                settings.saf_bookmarks = parse_saf_bookmarks(bookmarks);
            }
            if let Some(planning) = root.get("planning") {
                settings.planning = parse_planning(planning);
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

/// Stored text verbatim, never truncated. Explicit validators
/// reject bad values with a message instead of a silent cut.
fn text(value: Option<&Value>) -> String {
    value.and_then(Value::as_str).unwrap_or_default().to_string()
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

fn parse_image_frequency(value: Option<&Value>) -> String {
    match value.and_then(Value::as_str) {
        Some(level @ ("none" | "lessOften" | "defaultLevel" | "moreOften" | "always")) => {
            level.to_string()
        }
        _ => "defaultLevel".to_string(),
    }
}

fn parse_chat_instruction_overrides(
    value: Option<&Value>,
) -> std::collections::HashMap<String, ChatInstructionOverride> {
    let mut overrides = std::collections::HashMap::new();
    if let Some(entries) = value.and_then(Value::as_object) {
        for (chat_id, entry) in entries {
            if chat_id.trim().is_empty() {
                continue;
            }
            let mode = entry
                .get("mode")
                .and_then(Value::as_str)
                .filter(|mode| matches!(*mode, "keep" | "replace" | "off"))
                .unwrap_or("keep")
                .to_string();
            overrides.insert(
                chat_id.clone(),
                ChatInstructionOverride {
                    mode,
                    text: text(entry.get("text")),
                },
            );
        }
    }
    overrides
}

fn parse_prompt(value: &Value) -> PromptSystemSettings {
    let Some(json) = object(value) else {
        return PromptSystemSettings::default();
    };
    let defaults = PromptSystemSettings::default();
    PromptSystemSettings {
        custom_system_prompt_template: text(json.get("customSystemPromptTemplate")),
        chat_instructions: text(json.get("chatInstructions")),
        personalization_enabled: boolean(
            json.get("personalizationEnabled"),
            defaults.personalization_enabled,
        ),
        active_prompt_name: text(json.get("activePromptName")),
        enable_summary_by_message_count: boolean(
            json.get("enableSummaryByMessageCount"),
            defaults.enable_summary_by_message_count,
        ),
        summary_message_count_threshold: integer(
            json.get("summaryMessageCountThreshold"),
            defaults.summary_message_count_threshold as i64,
            1,
            i64::MAX,
        ) as usize,
        custom_summary_rules: text(json.get("customSummaryRules")),
        dialogue_review_enabled: boolean(json.get("dialogueReviewEnabled"), true),
        dialogue_review_title: text(json.get("dialogueReviewTitle")),
        max_image_history_user_turns: integer(json.get("maxImageHistoryUserTurns"), 2, 0, i64::MAX)
            as usize,
        max_media_history_user_turns: integer(json.get("maxMediaHistoryUserTurns"), 1, 0, i64::MAX)
            as usize,
        auto_compact_percent: integer(json.get("autoCompactPercent"), 85, 1, 100),
        auto_compact_absolute_tokens: integer(
            json.get("autoCompactAbsoluteTokens"), 0, 0, i64::MAX,
        ),
        overflow_learning_enabled: boolean(json.get("overflowLearningEnabled"), true),
        review_summary_before_apply: boolean(json.get("reviewSummaryBeforeApply"), false),
        pinned_instructions: text(json.get("pinnedInstructions")),
        task_budget_tokens: integer(json.get("taskBudgetTokens"), 0, 0, i64::MAX),
        task_budget_cost_usd: json
            .get("taskBudgetCostUsd")
            .and_then(Value::as_f64)
            .filter(|value| value.is_finite() && *value >= 0.0)
            .unwrap_or(0.0),
        task_budget_minutes: integer(json.get("taskBudgetMinutes"), 0, 0, i64::MAX),
        learned_context_limits: parse_learned_context_limits(
            json.get("learnedContextLimits"),
        ),
        image_frequency: parse_image_frequency(json.get("imageFrequency")),
        chat_instruction_overrides: parse_chat_instruction_overrides(
            json.get("chatInstructionOverrides"),
        ),
    }
}

/// Learned limits keyed "providerId:modelId". Malformed entries and
/// non-positive limits are dropped, never guessed.
fn parse_learned_context_limits(
    value: Option<&Value>,
) -> std::collections::HashMap<String, i64> {
    let mut limits = std::collections::HashMap::new();
    if let Some(entries) = value.and_then(Value::as_object) {
        for (key, limit) in entries {
            let key = key.trim().to_string();
            let limit = limit.as_i64().unwrap_or(0);
            if !key.is_empty() && limit >= 1000 {
                limits.insert(key, limit);
            }
        }
    }
    limits
}

fn name_list(value: Option<&Value>) -> Vec<String> {
    let mut names = Vec::new();
    if let Some(entries) = value.and_then(Value::as_array) {
        for entry in entries.iter() {
            let Some(name) = entry.as_str().map(str::trim) else {
                continue;
            };
            if name.is_empty() {
                continue;
            }
            if !names.iter().any(|existing: &String| existing == name) {
                names.push(name.to_string());
            }
        }
    }
    names
}

fn parse_prompt_order(value: &Value) -> PromptOrderSettings {
    let Some(json) = object(value) else {
        return PromptOrderSettings::default();
    };
    PromptOrderSettings {
        tool_order: name_list(json.get("toolOrder")),
        plugin_order: name_list(json.get("pluginOrder")),
        skill_order: name_list(json.get("skillOrder")),
    }
}

fn parse_saf_bookmarks(value: &Value) -> Vec<SafBookmarkSetting> {
    let mut bookmarks = Vec::new();
    if let Some(entries) = value.as_array() {
        for entry in entries.iter() {
            let Some(entry) = object(entry) else { continue };
            let bookmark = SafBookmarkSetting {
                name: text(entry.get("name")),
                uri: text(entry.get("uri")),
                enabled: boolean(entry.get("enabled"), true),
            };
            if bookmark.is_usable() {
                bookmarks.push(bookmark);
            }
        }
    }
    bookmarks
}

fn parse_planning(value: &Value) -> PlanningSettings {
    let Some(json) = object(value) else {
        return PlanningSettings::default();
    };
    PlanningSettings {
        enabled: boolean(json.get("enabled"), false),
        planning_provider_id: text(json.get("planningProviderId")),
        planning_model_id: text(json.get("planningModelId")),
        execution_provider_id: text(json.get("executionProviderId")),
        execution_model_id: text(json.get("executionModelId")),
        planning_rounds: integer(json.get("planningRounds"), 1, 1, i64::MAX) as usize,
        apply_to_subtasks: boolean(json.get("applyToSubtasks"), false),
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
        for entry in rules.iter() {
            let Some(rule) = object(entry) else { continue };
            let Some(level) = ThinkingLevel::fromName(&text(rule.get("level"))) else {
                continue;
            };
            settings.rules.push(ThinkingRule {
                id: text(rule.get("id")),
                name: text(rule.get("name")),
                enabled: boolean(rule.get("enabled"), true),
                provider_id: text(rule.get("providerId")),
                model_pattern: text(rule.get("modelPattern")),
                level,
                budget_tokens: integer(rule.get("budgetTokens"), 0, 0, i64::MAX),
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
    let mode = match text(json.get("mode")).as_str() {
        "default" => FallbackMode::Default,
        "custom" => FallbackMode::Custom,
        _ => FallbackMode::Off,
    };
    let mut chat_overrides = std::collections::HashMap::new();
    if let Some(entries) = json.get("chatOverrides").and_then(Value::as_object) {
        for (chat_id, entry) in entries {
            let chat_id = chat_id.trim().to_string();
            let Some(entry) = object(entry) else { continue };
            if chat_id.is_empty() {
                continue;
            }
            let mode = match text(entry.get("mode")).as_str() {
                "custom" => FallbackChatMode::Custom,
                "off" => FallbackChatMode::Off,
                _ => FallbackChatMode::Default,
            };
            chat_overrides.insert(
                chat_id,
                FallbackChatOverride {
                    mode,
                    retries: integer(entry.get("retries"), 3, 0, 5) as usize,
                    same_provider_only: boolean(entry.get("sameProviderOnly"), false),
                    chain: parse_fallback_chain(entry.get("chain")),
                },
            );
        }
    }
    FallbackSystemSettings {
        mode,
        retries: integer(json.get("retries"), 3, 0, 5) as usize,
        same_provider_only: boolean(json.get("sameProviderOnly"), false),
        chain: parse_fallback_chain(json.get("chain")),
        chat_overrides,
    }
}

/// Parses one stored fallback chain. Blank and malformed entries are
/// kept here and cleaned at send time, same as before.
fn parse_fallback_chain(value: Option<&Value>) -> Vec<FallbackTarget> {
    let mut chain = Vec::new();
    if let Some(entries) = value.and_then(Value::as_array) {
        for entry in entries.iter() {
            let Some(entry) = object(entry) else { continue };
            chain.push(FallbackTarget {
                provider_id: text(entry.get("providerId")),
                model_id: text(entry.get("modelId")),
            });
        }
    }
    chain
}

fn parse_proxy(value: Option<&Value>, default_mode: ProxyMode) -> ProxySettings {
    let Some(json) = value.and_then(object) else {
        return ProxySettings {
            mode: default_mode,
            ..ProxySettings::default()
        };
    };
    let mode = match text(json.get("mode")).as_str() {
        "direct" => ProxyMode::Direct,
        "custom" => ProxyMode::Custom,
        _ => ProxyMode::Inherit,
    };
    let scheme = text(json.get("scheme")).to_ascii_lowercase();
    ProxySettings {
        mode,
        scheme: if scheme.is_empty() {
            "http".to_string()
        } else {
            scheme
        },
        host: text(json.get("host")),
        port: integer(json.get("port"), 0, 0, 65535) as u16,
        username: text(json.get("username")),
        password: text(json.get("password")),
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
        for entry in entries.iter() {
            let Some(entry) = object(entry) else { continue };
            let provider_id = text(entry.get("providerId"));
            if provider_id.trim().is_empty() {
                continue;
            }
            let mut headers = Vec::new();
            if let Some(rows) = entry.get("headers").and_then(Value::as_array) {
                for row in rows.iter() {
                    let Some(row) = object(row) else { continue };
                    headers.push(StructuredHeader {
                        name: text(row.get("name")),
                        value: text(row.get("value")),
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
        assert_eq!(settings.prompt.auto_compact_percent, 85);
        assert_eq!(settings.prompt.auto_compact_absolute_tokens, 0);
        assert!(settings.prompt.overflow_learning_enabled);
        assert!(!settings.prompt.review_summary_before_apply);
        assert_eq!(settings.prompt.task_budget_tokens, 0);
        assert!(settings.prompt.learned_context_limits.is_empty());
        assert!(settings.thinking.global_enabled);
        assert_eq!(settings.fallback.mode, FallbackMode::Off);
    }

    #[test]
    fn prompt_floors_apply_and_text_is_never_truncated() {
        let stored = json!({"prompt": {
            "summaryMessageCountThreshold": 1,
            "chatInstructions": "x".repeat(5000),
            "maxImageHistoryUserTurns": 99
        }});
        let settings = ProviderSystemSettings::from_stored(Some(&stored), None);
        assert_eq!(settings.prompt.summary_message_count_threshold, 1);
        assert_eq!(settings.prompt.chat_instructions.chars().count(), 5000);
        assert_eq!(settings.prompt.max_image_history_user_turns, 99);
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
    fn fallback_chain_cleans_primary_duplicates_without_cap() {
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
        // Retries are 0 to 5, so a stored 99 clamps to 5.
        assert_eq!(settings.fallback.retries, 5);
        let chain = settings.fallback.custom_chain_for("p1", "m1");
        assert_eq!(chain.len(), 4);
        assert_eq!(chain[0].provider_id, "p2");
        assert_eq!(chain[3].provider_id, "p5");
    }

    #[test]
    fn fallback_defaults_and_per_chat_overrides() {
        let settings = ProviderSystemSettings::from_stored(None, None);
        assert_eq!(settings.fallback.mode, FallbackMode::Off);
        assert_eq!(settings.fallback.retries, 3);
        assert!(!settings.fallback.same_provider_only);
        assert!(settings.fallback.chain.is_empty());

        let stored = json!({"fallback": {
            "mode": "custom", "retries": 2, "sameProviderOnly": false,
            "chain": [{"providerId": "p2", "modelId": "m2"}],
            "chatOverrides": {
                "chat-off": {"mode": "off"},
                "chat-custom": {
                    "mode": "custom", "retries": 1, "sameProviderOnly": true,
                    "chain": [{"providerId": "p1", "modelId": "m9"}]
                },
                "chat-default": {"mode": "default"},
                "": {"mode": "off"}
            }
        }});
        let settings = ProviderSystemSettings::from_stored(Some(&stored), None);
        let global = settings.fallback.effective_for_chat(Some("other-chat"));
        assert_eq!(global.mode, FallbackMode::Custom);
        assert_eq!(global.retries, 2);
        assert_eq!(global.chain.len(), 1);
        let off = settings.fallback.effective_for_chat(Some("chat-off"));
        assert_eq!(off.mode, FallbackMode::Off);
        let custom = settings.fallback.effective_for_chat(Some("chat-custom"));
        assert_eq!(custom.mode, FallbackMode::Custom);
        assert_eq!(custom.retries, 1);
        assert!(custom.same_provider_only);
        assert_eq!(custom.chain[0].model_id, "m9");
        let defaulted = settings.fallback.effective_for_chat(Some("chat-default"));
        assert_eq!(defaulted.retries, 2);
        let no_chat = settings.fallback.effective_for_chat(None);
        assert_eq!(no_chat.mode, FallbackMode::Custom);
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

    #[test]
    fn prompt_order_bookmarks_and_planning_parse_and_apply() {
        let stored = json!({
            "promptOrder": {
                "toolOrder": ["read_file", " read_file ", "", "search"],
                "pluginOrder": ["beta", "alpha"],
                "skillOrder": ["zeta"]
            },
            "safBookmarks": [
                {"name": "Docs", "uri": "content://com.android.externalstorage.documents/tree/primary%3ADocs", "enabled": true},
                {"name": "Off", "uri": "content://x/tree/y", "enabled": false},
                {"name": "Bad", "uri": "https://example.com", "enabled": true}
            ],
            "planning": {
                "enabled": true,
                "planningProviderId": "plan-provider",
                "planningModelId": "plan-model",
                "executionProviderId": "exec-provider",
                "executionModelId": "exec-model",
                "planningRounds": 2,
                "applyToSubtasks": true
            }
        });
        let settings = ProviderSystemSettings::from_stored(Some(&stored), None);
        assert_eq!(settings.prompt_order.tool_order, vec!["read_file", "search"]);
        assert_eq!(settings.saf_bookmarks.len(), 1);
        assert_eq!(settings.saf_bookmarks[0].name, "Docs");
        assert_eq!(
            settings.planning.target_for_round(0),
            Some(("plan-provider".to_string(), "plan-model".to_string()))
        );
        assert_eq!(
            settings.planning.target_for_round(1),
            Some(("plan-provider".to_string(), "plan-model".to_string()))
        );
        assert_eq!(
            settings.planning.target_for_round(2),
            Some(("exec-provider".to_string(), "exec-model".to_string()))
        );
        let mut names = vec!["alpha".to_string(), "gamma".to_string(), "beta".to_string()];
        sort_by_prompt_order(&mut names, &settings.prompt_order.plugin_order, |name| name);
        assert_eq!(names, vec!["beta", "alpha", "gamma"]);
        let off = PlanningSettings::default();
        assert_eq!(off.target_for_round(0), None);
    }

    #[test]
    fn image_frequency_and_chat_instruction_overrides_resolve() {
        let stored = json!({"prompt": {
            "chatInstructions": "Global rule.",
            "imageFrequency": "moreOften",
            "chatInstructionOverrides": {
                "keep-chat": {"mode": "keep", "text": "Extra rule."},
                "replace-chat": {"mode": "replace", "text": "Only this."},
                "off-chat": {"mode": "off", "text": "Ignored."},
                "bogus-chat": {"mode": "bogus", "text": "Kept."}
            }
        }});
        let settings = ProviderSystemSettings::from_stored(Some(&stored), None);
        assert_eq!(settings.prompt.image_frequency, "moreOften");
        assert!(settings
            .prompt
            .image_frequency_prompt()
            .contains("visual subjects"));
        assert_eq!(
            settings.prompt.chat_instructions_for(Some("keep-chat")),
            "Global rule.\nExtra rule."
        );
        assert_eq!(
            settings.prompt.chat_instructions_for(Some("replace-chat")),
            "Only this."
        );
        assert_eq!(settings.prompt.chat_instructions_for(Some("off-chat")), "");
        assert_eq!(
            settings.prompt.chat_instructions_for(Some("bogus-chat")),
            "Global rule.\nKept."
        );
        assert_eq!(
            settings.prompt.chat_instructions_for(Some("other")),
            "Global rule."
        );
        assert_eq!(settings.prompt.chat_instructions_for(None), "Global rule.");
        let defaults = PromptSystemSettings::default();
        assert_eq!(defaults.image_frequency, "defaultLevel");
        assert!(defaults.chat_instruction_overrides.is_empty());
    }
}
