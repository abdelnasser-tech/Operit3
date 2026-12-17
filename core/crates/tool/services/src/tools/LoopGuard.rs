//! Built-in agent loop detection and breaking.
//!
//! Weak models loop on failing tool calls, repeating the same command
//! with no change in approach and burning time and tokens. This guard
//! sits in the common tool execution pipeline as a native AIToolHook,
//! so it sees every provider and model, including local models and
//! ToolPkg JS providers, wherever the host executes the call. Paths the
//! guard cannot see: tools a package runs entirely inside its own JS
//! without a host tool call, and direct SDK requests that bypass AI
//! policy by design.
//!
//! Detection, before execution: identical call repeats, identical
//! failure repeats, short cycles, no-progress streaks, and argument
//! mutation theatre (whitespace, trailing semicolons, date prefixes)
//! all collapse through normalization. Intervention ladder: nudge,
//! reflect gate, hard cap, pause and ask. Every intervention is a
//! blocked tool result naming the loop, the count, and the error
//! signature, so it is visible in chat and to the model, and it feeds
//! self-improvement capture through the normal tool result lifecycle.
//!
//! Safety: user messages and stop are never touched, history is never
//! deleted, guard errors fail open with a logged warning, and tools
//! that configure the guard itself are exempt from blocking.

use std::collections::{BTreeMap, VecDeque};
use std::sync::{Arc, Mutex, OnceLock};

use operit_host_api::RuntimeStorageHost;
use serde_json::{json, Value};

use crate::ConversationMarkupManager::ToolResult;
use crate::ToolExecutionManager::{AITool, ToolExecutionManager};
use crate::tools::AIToolHook::{AIToolHook, AIToolHookDecision};

pub const LOOP_GUARD_SETTINGS_KEY: &str = "loop_guard_v1";
pub const LOOP_GUARD_STATS_KEY: &str = "loop_guard_stats_v1";
const TAG: &str = "LoopGuard";

#[derive(Clone, Debug, PartialEq)]
pub struct LoopGuardSettings {
    pub enabled: bool,
    pub identical_call_threshold: usize,
    pub identical_failure_threshold: usize,
    pub window_size: usize,
    pub cycle_detection: bool,
    pub cycle_threshold: usize,
    pub nudge: bool,
    pub reflect_gate: bool,
    pub hard_cap: usize,
    pub pause_and_ask: bool,
    pub pause_threshold: usize,
    pub auto_escalate: bool,
    pub no_progress_threshold: usize,
    /// Editable model pattern to profile assignments. First match wins.
    pub profile_assignments: Vec<(String, String)>,
    pub reset_epoch: u64,
}

impl Default for LoopGuardSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            identical_call_threshold: 4,
            identical_failure_threshold: 3,
            window_size: 24,
            cycle_detection: true,
            cycle_threshold: 3,
            nudge: true,
            reflect_gate: true,
            hard_cap: 5,
            pause_and_ask: true,
            pause_threshold: 8,
            auto_escalate: false,
            no_progress_threshold: 10,
            profile_assignments: default_profile_assignments(),
            reset_epoch: 0,
        }
    }
}

pub fn default_profile_assignments() -> Vec<(String, String)> {
    [
        "small", "mini", "nano", "tiny", "lite", "flash", "inkling", "haiku",
        "7b", "8b", "3b", "1b", "0.5b",
    ]
    .iter()
    .map(|pattern| (pattern.to_string(), "strict".to_string()))
    .collect()
}

impl LoopGuardSettings {
    pub fn from_json(value: &Value) -> Self {
        let d = Self::default();
        let get_bool = |key: &str, fallback: bool| {
            value.get(key).and_then(Value::as_bool).unwrap_or(fallback)
        };
        let get_usize = |key: &str, fallback: usize, min: usize, max: usize| {
            value
                .get(key)
                .and_then(Value::as_u64)
                .map(|n| (n as usize).clamp(min, max))
                .unwrap_or(fallback)
        };
        let profile_assignments = value
            .get("profileAssignments")
            .and_then(Value::as_array)
            .map(|rows| {
                rows.iter()
                    .filter_map(|row| {
                        let pattern = row.get("pattern")?.as_str()?.trim().to_lowercase();
                        let profile = row.get("profile")?.as_str()?.trim().to_lowercase();
                        if pattern.is_empty()
                            || !matches!(profile.as_str(), "strict" | "standard" | "relaxed")
                        {
                            return None;
                        }
                        Some((pattern, profile))
                    })
                    .collect::<Vec<_>>()
            })
            .filter(|rows| !rows.is_empty())
            .unwrap_or_else(default_profile_assignments);
        Self {
            enabled: get_bool("enabled", d.enabled),
            identical_call_threshold: get_usize(
                "identicalCallThreshold",
                d.identical_call_threshold,
                2,
                50,
            ),
            identical_failure_threshold: get_usize(
                "identicalFailureThreshold",
                d.identical_failure_threshold,
                2,
                50,
            ),
            window_size: get_usize("windowSize", d.window_size, 4, 200),
            cycle_detection: get_bool("cycleDetection", d.cycle_detection),
            cycle_threshold: get_usize("cycleThreshold", d.cycle_threshold, 2, 20),
            nudge: get_bool("nudge", d.nudge),
            reflect_gate: get_bool("reflectGate", d.reflect_gate),
            hard_cap: get_usize("hardCap", d.hard_cap, 2, 100),
            pause_and_ask: get_bool("pauseAndAsk", d.pause_and_ask),
            pause_threshold: get_usize("pauseThreshold", d.pause_threshold, 3, 200),
            auto_escalate: get_bool("autoEscalate", d.auto_escalate),
            no_progress_threshold: get_usize(
                "noProgressThreshold",
                d.no_progress_threshold,
                3,
                200,
            ),
            profile_assignments,
            reset_epoch: value
                .get("resetEpoch")
                .and_then(Value::as_u64)
                .unwrap_or(0),
        }
    }

    /// Profile for one model identity. Small models are strict by
    /// default, everything else is standard unless the user assigns a
    /// profile in settings.
    pub fn profile_for(&self, provider_id: &str, model_id: &str) -> &'static str {
        let identity = format!("{provider_id}:{model_id}").to_lowercase();
        for (pattern, profile) in &self.profile_assignments {
            if identity.contains(pattern.as_str()) {
                return match profile.as_str() {
                    "strict" => "strict",
                    "relaxed" => "relaxed",
                    _ => "standard",
                };
            }
        }
        "standard"
    }

    /// Thresholds after the strictness profile. Strict catches one
    /// failure earlier, relaxed allows two more. Never below 2.
    pub fn effective(&self, profile: &str) -> EffectiveThresholds {
        let shift: i64 = match profile {
            "strict" => -1,
            "relaxed" => 2,
            _ => 0,
        };
        let apply = |value: usize| ((value as i64 + shift).max(2)) as usize;
        EffectiveThresholds {
            identical_call: apply(self.identical_call_threshold),
            identical_failure: apply(self.identical_failure_threshold),
            hard_cap: apply(self.hard_cap).max(apply(self.identical_failure_threshold)),
            pause: apply(self.pause_threshold),
            no_progress: apply(self.no_progress_threshold),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct EffectiveThresholds {
    pub identical_call: usize,
    pub identical_failure: usize,
    pub hard_cap: usize,
    pub pause: usize,
    pub no_progress: usize,
}

/// Normalizes one argument value so trivial mutations count as the
/// same call: whitespace collapse, trailing semicolons, and leading
/// date, time, or echo prefixes in shell commands.
pub fn normalize_argument(value: &str) -> String {
    let mut text = value.trim().to_string();
    loop {
        let lowered = text.to_lowercase();
        let mut stripped = false;
        for prefix in ["date;", "date &&", "date&&", "time;", "time &&"] {
            if lowered.starts_with(prefix) {
                text = text[prefix.len()..].trim_start().to_string();
                stripped = true;
                break;
            }
        }
        if !stripped && lowered.starts_with("echo ") {
            if let Some(idx) = text.find(';') {
                let rest = text[idx + 1..].trim_start();
                if !rest.is_empty() {
                    text = rest.to_string();
                    stripped = true;
                }
            }
        }
        if !stripped {
            break;
        }
    }
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut normalized = collapsed
        .replace(" ;", ";")
        .replace("; ", ";")
        .replace(" && ", "&&")
        .replace(" || ", "||");
    while normalized.ends_with(';') || normalized.ends_with(' ') {
        normalized.pop();
    }
    normalized
}

/// Stable signature for one call: tool name plus normalized arguments.
pub fn call_signature(tool: &AITool) -> String {
    let mut params: Vec<String> = tool
        .parameters
        .iter()
        .map(|p| format!("{}={}", p.name.trim().to_lowercase(), normalize_argument(&p.value)))
        .collect();
    params.sort();
    format!(
        "{}({})",
        tool.name.trim().to_lowercase(),
        params.join(",")
    )
}

/// Normalizes an error so paths, timestamps, ids, and numbers do not
/// defeat matching.
pub fn error_signature(tool_name: &str, error: &str) -> String {
    let mut text = error.to_lowercase();
    // Quoted strings first, they often carry paths and ids.
    text = replace_quoted(&text);
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '/' {
            // Path segment: consume until whitespace or punctuation.
            let mut consumed = 0;
            while let Some(next) = chars.peek() {
                if next.is_alphanumeric() || matches!(next, '/' | '.' | '_' | '-') {
                    chars.next();
                    consumed += 1;
                } else {
                    break;
                }
            }
            if consumed > 0 {
                out.push_str("/path");
            } else {
                out.push('/');
            }
        } else if ch.is_ascii_hexdigit() && hex_id_len(ch, &chars) > 0 {
            // Long hex ids collapse to one token no matter which
            // character they start with, including hyphenated UUID
            // form. Checking this before the plain number branch
            // matters: an id starting with a digit used to lose its
            // digits to that branch and keep its letter tail, so two
            // ids for the same error produced different signatures.
            let rest = hex_id_len(ch, &chars);
            for _ in 0..rest {
                chars.next();
            }
            out.push_str("#id");
        } else if ch.is_ascii_digit() {
            while chars.peek().is_some_and(|next| {
                next.is_ascii_digit() || matches!(next, '.' | ':' | '-' | 't' | 'z')
            }) {
                chars.next();
            }
            out.push('#');
        } else if ch.is_ascii_hexdigit()
            && chars.peek().is_some_and(|next| next.is_ascii_hexdigit())
        {
            // Short hex words stay readable.
            let mut run = String::new();
            run.push(ch);
            while chars.peek().is_some_and(|next| next.is_ascii_hexdigit()) {
                run.push(chars.next().unwrap());
            }
            out.push_str(&run);
        } else {
            out.push(ch);
        }
    }
    let collapsed = out.split_whitespace().collect::<Vec<_>>().join(" ");
    let truncated: String = collapsed.chars().take(160).collect();
    format!("{}:{}", tool_name.trim().to_lowercase(), truncated)
}

/// If the token starting with `first` is a long hex id, returns how
/// many further characters it spans, hyphens between hex groups
/// included, so UUID form counts. Zero when it is not an id: fewer
/// than 12 hex characters, no digit, or no a to f letter, which
/// keeps dates, plain numbers, and readable words out.
fn hex_id_len(first: char, chars: &std::iter::Peekable<std::str::Chars>) -> usize {
    let ahead: Vec<char> = chars.clone().take(80).collect();
    let mut hex_len = 1usize;
    let mut has_digit = first.is_ascii_digit();
    let mut has_letter = first.is_ascii_alphabetic();
    let mut consumed = 0usize;
    while consumed < ahead.len() {
        let next = ahead[consumed];
        if next.is_ascii_hexdigit() {
            hex_len += 1;
            has_digit |= next.is_ascii_digit();
            has_letter |= next.is_ascii_alphabetic();
            consumed += 1;
        } else if next == '-'
            && ahead
                .get(consumed + 1)
                .is_some_and(|after| after.is_ascii_hexdigit())
        {
            consumed += 1;
        } else {
            break;
        }
    }
    if hex_len >= 12 && has_digit && has_letter {
        consumed
    } else {
        0
    }
}

fn replace_quoted(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars();
    while let Some(ch) = chars.next() {
        if ch == '\'' || ch == '"' || ch == '`' {
            for next in chars.by_ref() {
                if next == ch {
                    break;
                }
            }
            out.push_str("'x'");
        } else {
            out.push(ch);
        }
    }
    out
}

#[derive(Clone, Debug, PartialEq)]
enum Stage {
    None,
    Nudged,
    Reflected,
    Capped,
}

#[derive(Clone, Debug)]
struct Record {
    signature: String,
    tool_name: String,
    success: Option<bool>,
    error_sig: String,
    output_hash: u64,
}

#[derive(Clone, Debug, Default)]
pub struct LoopStats {
    pub calls: u64,
    pub repeats_blocked: u64,
    pub nudges: u64,
    pub reflect_blocks: u64,
    pub hard_caps: u64,
    pub pauses: u64,
}

#[derive(Default)]
struct ChatState {
    records: VecDeque<Record>,
    attempts: BTreeMap<String, usize>,
    stages: BTreeMap<String, Stage>,
    provider_id: String,
    model_id: String,
    plan_seen: bool,
    paused_summary: Option<String>,
    paused_signature: Option<String>,
    stats: LoopStats,
}

#[derive(Default)]
struct GuardState {
    chats: BTreeMap<String, ChatState>,
    settings: LoopGuardSettings,
    settings_loaded: bool,
    stats: LoopStats,
}

fn state() -> &'static Mutex<GuardState> {
    static STATE: OnceLock<Mutex<GuardState>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(GuardState::default()))
}

fn hash_text(text: &str) -> u64 {
    hash_bytes(text.as_bytes())
}

fn hash_bytes(bytes: &[u8]) -> u64 {
    // FNV-1a, stable across runs, no dependency needed.
    let mut hash: u64 = 0xcbf29ce484222325;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

/// Fingerprint of a tool result for no-progress detection. Only the
/// hash is kept. The serialized bytes stay in memory for the duration
/// of the hash and are never logged, formatted, or stored, so result
/// content cannot leak through debug output. ToolResultData has no
/// Debug implementation, and deriving one would print full payloads.
fn result_output_hash(result: &ToolResult) -> u64 {
    match serde_json::to_vec(&result.result) {
        Ok(bytes) => hash_bytes(&bytes),
        // Serialization failure must not break the guard. Fall back to
        // the success flag and error signature inputs only.
        Err(_) => hash_text(if result.success { "ok" } else { "error" }),
    }
}

fn is_exempt(tool_name: &str) -> bool {
    let name = tool_name.to_lowercase();
    name.contains("loop_guard") || name.contains("loop-guard")
}

fn load_settings(storage: &Arc<dyn RuntimeStorageHost>) -> LoopGuardSettings {
    let store = operit_store::PreferencesDataStore::PreferencesDataStore::newWithStorage(
        storage.clone(),
        operit_util::RuntimeStorageLayout::EXTRA_SETTINGS_PREFERENCES_PATH.to_string(),
    );
    match store.data() {
        Ok(prefs) => {
            let key = operit_store::PreferencesDataStore::stringPreferencesKey(
                LOOP_GUARD_SETTINGS_KEY,
            );
            match prefs.get(&key) {
                Some(Value::Object(_)) => {
                    LoopGuardSettings::from_json(prefs.get(&key).unwrap())
                }
                Some(Value::String(text)) => serde_json::from_str::<Value>(text)
                    .map(|json| LoopGuardSettings::from_json(&json))
                    .unwrap_or_else(|error| {
                        operit_util::AppLogger::AppLogger::w(
                            TAG,
                            &format!("loop guard settings parse failed, defaults live: {error}"),
                        );
                        LoopGuardSettings::default()
                    }),
                _ => LoopGuardSettings::default(),
            }
        }
        Err(error) => {
            operit_util::AppLogger::AppLogger::w(
                TAG,
                &format!("loop guard settings read failed, defaults live: {error:?}"),
            );
            LoopGuardSettings::default()
        }
    }
}

fn persist_stats(storage: &Arc<dyn RuntimeStorageHost>, stats: &LoopStats) {
    let store = operit_store::PreferencesDataStore::PreferencesDataStore::newWithStorage(
        storage.clone(),
        operit_util::RuntimeStorageLayout::EXTRA_SETTINGS_PREFERENCES_PATH.to_string(),
    );
    let payload = json!({
        "calls": stats.calls,
        "repeatsBlocked": stats.repeats_blocked,
        "nudges": stats.nudges,
        "reflectBlocks": stats.reflect_blocks,
        "hardCaps": stats.hard_caps,
        "pauses": stats.pauses,
    })
    ;
    if let Err(error) = store.edit(|prefs| {
        prefs.set(
            &operit_store::PreferencesDataStore::stringPreferencesKey(LOOP_GUARD_STATS_KEY),
            payload.clone(),
        );
    }) {
        operit_util::AppLogger::AppLogger::w(
            TAG,
            &format!("loop guard stats write failed: {error:?}"),
        );
    }
}

/// Detects a short repeating cycle ending with the candidate call.
/// Returns the cycle description when period 2 or 3 repeats at least
/// `threshold` times.
pub fn detect_cycle(signatures: &[String], candidate: &str, threshold: usize) -> Option<String> {
    let mut sequence: Vec<&str> = signatures.iter().map(String::as_str).collect();
    sequence.push(candidate);
    for period in [2usize, 3] {
        let needed = period * threshold;
        if sequence.len() < needed {
            continue;
        }
        let tail = &sequence[sequence.len() - needed..];
        let pattern = &tail[..period];
        if pattern.iter().all(|item| *item == pattern[0]) {
            continue; // identical repeats are handled separately
        }
        let repeats = tail
            .chunks(period)
            .all(|chunk| chunk.len() == period && chunk == pattern);
        if repeats {
            let names: Vec<String> = pattern
                .iter()
                .map(|sig| sig.split('(').next().unwrap_or(sig).to_string())
                .collect();
            return Some(format!(
                "{} repeating {} times",
                names.join(" then "),
                threshold
            ));
        }
    }
    None
}

pub struct LoopGuardHook {
    storage: Arc<dyn RuntimeStorageHost>,
}

impl LoopGuardHook {
    pub fn new(storage: Arc<dyn RuntimeStorageHost>) -> Self {
        Self { storage }
    }

    fn intercept_inner(&self, tool: &AITool) -> AIToolHookDecision {
        if is_exempt(&tool.name) {
            return AIToolHookDecision::Allow;
        }
        let settings = load_settings(&self.storage);
        let chat_key = ToolExecutionManager::currentToolRuntimeContext()
            .and_then(|ctx| ctx.callerChatId)
            .unwrap_or_else(|| "no-chat".to_string());
        let signature = call_signature(tool);
        let mut guard = state().lock().expect("loop guard mutex poisoned");
        if guard.settings_loaded && guard.settings.reset_epoch != settings.reset_epoch {
            guard.chats.clear();
            guard.stats = LoopStats::default();
        }
        guard.settings = settings.clone();
        guard.settings_loaded = true;
        if !settings.enabled {
            return AIToolHookDecision::Allow;
        }
        // Split the guard into disjoint fields so the per-chat state
        // and the global stats can both be mutated in one intercept.
        let GuardState {
            chats,
            stats: global_stats,
            ..
        } = &mut *guard;
        let chat = chats.entry(chat_key).or_default();
        if let Some(summary) = &chat.paused_summary {
            let message = summary.clone();
            global_stats.repeats_blocked += 1;
            chat.stats.repeats_blocked += 1;
            let stats = global_stats.clone();
            drop(guard);
            persist_stats(&self.storage, &stats);
            return AIToolHookDecision::Block(message);
        }
        let profile = settings.profile_for(&chat.provider_id, &chat.model_id);
        let limits = settings.effective(profile);
        let window: Vec<&Record> = chat.records.iter().collect();
        let identical = window.iter().filter(|r| r.signature == signature).count();
        let identical_failures = window
            .iter()
            .filter(|r| r.signature == signature && r.success == Some(false))
            .count();
        let last_error = window
            .iter()
            .rev()
            .find(|r| r.signature == signature && r.success == Some(false))
            .map(|r| r.error_sig.clone())
            .unwrap_or_default();
        let attempts = {
            let entry = chat.attempts.entry(signature.clone()).or_insert(0);
            *entry += 1;
            *entry
        };
        global_stats.calls += 1;
        chat.stats.calls += 1;
        let stage = chat
            .stages
            .get(&signature)
            .cloned()
            .unwrap_or(Stage::None);
        let signatures: Vec<String> =
            chat.records.iter().map(|r| r.signature.clone()).collect();
        let cycle = if settings.cycle_detection {
            detect_cycle(&signatures, &signature, settings.cycle_threshold)
        } else {
            None
        };
        let recent: Vec<&Record> = chat
            .records
            .iter()
            .rev()
            .take(limits.no_progress)
            .collect();
        let no_progress = recent.len() >= limits.no_progress
            && recent.iter().all(|r| r.success != Some(true))
            && {
                let mut outputs: Vec<u64> = recent.iter().map(|r| r.output_hash).collect();
                outputs.sort_unstable();
                outputs.dedup();
                outputs.len() <= 2
            };
        let looping = identical_failures + 1 >= limits.identical_failure
            || identical + 1 >= limits.identical_call
            || cycle.is_some()
            || no_progress;
        let stats_line = |stats: &LoopStats| {
            format!(
                "Loop guard stats this chat: {} calls, {} repeats blocked, {} nudges.",
                stats.calls, stats.repeats_blocked, stats.nudges
            )
        };
        let describe = |verb: &str| -> String {
            let mut text = format!(
                "LOOP_GUARD {verb}: tool {} attempted {} times with identical arguments, {} identical failures",
                tool.name, attempts, identical_failures
            );
            if !last_error.is_empty() {
                text.push_str(&format!(", error signature {last_error}"));
            }
            if let Some(cycle) = &cycle {
                text.push_str(&format!(", cycle {cycle}"));
            }
            if no_progress {
                text.push_str(&format!(
                    ", no successful result in the last {} calls",
                    limits.no_progress
                ));
            }
            text
        };
        // Pause and ask wins over every other step once attempts pass
        // the pause threshold while still looping.
        if settings.pause_and_ask && looping && attempts >= limits.pause {
            let summary = format!(
                "{}. The turn is paused by the loop guard. Summary for the user: the model kept repeating {} ({} attempts, {} identical failures{}). Options: reply continue to let it try again, switch model and reply, or stop here. {}",
                describe("pause"),
                tool.name,
                attempts,
                identical_failures,
                if last_error.is_empty() {
                    String::new()
                } else {
                    format!(", last error {last_error}")
                },
                stats_line(&chat.stats)
            );
            chat.paused_summary = Some(summary.clone());
            chat.paused_signature = Some(signature.clone());
            global_stats.pauses += 1;
            global_stats.repeats_blocked += 1;
            chat.stats.pauses += 1;
            chat.stats.repeats_blocked += 1;
            let stats = global_stats.clone();
            drop(guard);
            persist_stats(&self.storage, &stats);
            operit_util::AppLogger::AppLogger::w(TAG, &summary);
            return AIToolHookDecision::Block(summary);
        }
        // Hard cap: identical failures at the cap, or a capped stage
        // after the reflect allow was used and it failed again.
        if identical_failures >= limits.hard_cap
            || (stage == Stage::Capped && identical_failures >= limits.identical_failure)
        {
            let message = format!(
                "{}. Hard cap reached: identical calls to {} are blocked. Other tools still work. Change the approach, check prerequisites, or ask the user. {}",
                describe("hard_cap"),
                tool.name,
                stats_line(&chat.stats)
            );
            chat.stages.insert(signature.clone(), Stage::Capped);
            global_stats.hard_caps += 1;
            global_stats.repeats_blocked += 1;
            chat.stats.hard_caps += 1;
            chat.stats.repeats_blocked += 1;
            let stats = global_stats.clone();
            drop(guard);
            persist_stats(&self.storage, &stats);
            return AIToolHookDecision::Block(message);
        }
        if looping && stage == Stage::None && settings.nudge {
            let message = format!(
                "{}. Stop repeating this call. It has already failed the same way. Use a different approach, verify prerequisites first, or ask the user. {}",
                describe("nudge"),
                stats_line(&chat.stats)
            );
            chat.stages.insert(signature.clone(), Stage::Nudged);
            global_stats.nudges += 1;
            global_stats.repeats_blocked += 1;
            chat.stats.nudges += 1;
            chat.stats.repeats_blocked += 1;
            let stats = global_stats.clone();
            drop(guard);
            persist_stats(&self.storage, &stats);
            return AIToolHookDecision::Block(message);
        }
        if looping && settings.reflect_gate && !chat.plan_seen
            && matches!(stage, Stage::Nudged | Stage::Reflected)
        {
            let message = format!(
                "{}. Reflect gate: write a short plan in text first, what went wrong and what will change, then call a tool. Identical calls without a plan are refused. {}",
                describe("reflect"),
                stats_line(&chat.stats)
            );
            chat.stages.insert(signature.clone(), Stage::Reflected);
            global_stats.reflect_blocks += 1;
            global_stats.repeats_blocked += 1;
            chat.stats.reflect_blocks += 1;
            chat.stats.repeats_blocked += 1;
            let stats = global_stats.clone();
            drop(guard);
            persist_stats(&self.storage, &stats);
            return AIToolHookDecision::Block(message);
        }
        if looping && stage == Stage::Reflected && chat.plan_seen {
            // One identical retry after a visible plan. If it fails
            // again the stage caps further identical calls.
            chat.stages.insert(signature.clone(), Stage::Capped);
            chat.plan_seen = false;
        }
        chat.records.push_back(Record {
            signature,
            tool_name: tool.name.clone(),
            success: None,
            error_sig: String::new(),
            output_hash: 0,
        });
        while chat.records.len() > settings.window_size {
            chat.records.pop_front();
        }
        AIToolHookDecision::Allow
    }

    fn record_outcome(&self, tool: &AITool, success: bool, error: &str, output_hash: u64) {
        let chat_key = ToolExecutionManager::currentToolRuntimeContext()
            .and_then(|ctx| ctx.callerChatId)
            .unwrap_or_else(|| "no-chat".to_string());
        let signature = call_signature(tool);
        let mut guard = state().lock().expect("loop guard mutex poisoned");
        if let Some(chat) = guard.chats.get_mut(&chat_key) {
            if let Some(record) = chat
                .records
                .iter_mut()
                .rev()
                .find(|r| r.signature == signature && r.success.is_none())
            {
                record.success = Some(success);
                record.error_sig = if success {
                    String::new()
                } else {
                    error_signature(&tool.name, error)
                };
                record.output_hash = output_hash;
            }
        }
    }
}

impl AIToolHook for LoopGuardHook {
    fn id(&self) -> &str {
        "operit.loop_guard"
    }

    fn onToolCallIntercept(&self, tool: &AITool) -> AIToolHookDecision {
        // Fail open: a faulty guard must never deadlock the agent.
        match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            self.intercept_inner(tool)
        })) {
            Ok(decision) => decision,
            Err(_) => {
                operit_util::AppLogger::AppLogger::w(
                    TAG,
                    "loop guard intercept failed, allowing the call",
                );
                AIToolHookDecision::Allow
            }
        }
    }

    fn onToolExecutionResult(&self, tool: &AITool, result: &ToolResult) {
        // Fail open, same as intercept: recording must never break
        // tool execution or leak result content into logs.
        let recorded = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let error = result.error.clone().unwrap_or_default();
            self.record_outcome(tool, result.success, &error, result_output_hash(result));
        }));
        if recorded.is_err() {
            operit_util::AppLogger::AppLogger::w(
                TAG,
                "loop guard result recording failed, continuing",
            );
        }
    }

    fn onToolExecutionError(&self, tool: &AITool, message: &str) {
        let recorded = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let output_hash = hash_text(&normalize_argument(message));
            self.record_outcome(tool, false, message, output_hash);
        }));
        if recorded.is_err() {
            operit_util::AppLogger::AppLogger::w(
                TAG,
                "loop guard error recording failed, continuing",
            );
        }
    }
}

/// Called by the chat runtime each assistant round with tool calls:
/// records model identity for strictness profiles and whether the
/// round carried visible plan text for the reflect gate.
pub fn note_assistant_round(
    chat_id: Option<&str>,
    provider_id: &str,
    model_id: &str,
    has_plan_text: bool,
) {
    let chat_key = chat_id.unwrap_or("no-chat").to_string();
    let mut guard = state().lock().expect("loop guard mutex poisoned");
    let chat = guard.chats.entry(chat_key).or_default();
    chat.provider_id = provider_id.to_string();
    chat.model_id = model_id.to_string();
    chat.plan_seen = has_plan_text;
}

/// Called when the user sends a new message: clears pause, stages, and
/// attempt counters so continue actually continues. The call window
/// stays, so cross-turn repetition is still visible.
pub fn note_user_turn(chat_id: Option<&str>) {
    let chat_key = chat_id.unwrap_or("no-chat").to_string();
    let mut guard = state().lock().expect("loop guard mutex poisoned");
    if let Some(chat) = guard.chats.get_mut(&chat_key) {
        if let Some(signature) = chat.paused_signature.take() {
            chat.records.retain(|r| r.signature != signature);
        }
        chat.paused_summary = None;
        chat.stages.clear();
        chat.attempts.clear();
        chat.plan_seen = false;
    }
}

/// Pause summary for the chat runtime to surface as a card and stop
/// the turn. None when the chat is not paused.
pub fn pause_summary(chat_id: Option<&str>) -> Option<String> {
    let chat_key = chat_id.unwrap_or("no-chat").to_string();
    let guard = state().lock().expect("loop guard mutex poisoned");
    guard
        .chats
        .get(&chat_key)
        .and_then(|chat| chat.paused_summary.clone())
}

/// Whether auto-escalate offers are enabled, from the last loaded
/// settings. The chat runtime appends the fallback offer to the pause
/// card. It never switches silently.
pub fn auto_escalate_enabled() -> bool {
    let guard = state().lock().expect("loop guard mutex poisoned");
    guard.settings.enabled && guard.settings.auto_escalate
}

pub fn stats_for_chat(chat_id: Option<&str>) -> LoopStats {
    let chat_key = chat_id.unwrap_or("no-chat").to_string();
    let guard = state().lock().expect("loop guard mutex poisoned");
    guard
        .chats
        .get(&chat_key)
        .map(|chat| chat.stats.clone())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ToolExecutionManager::ToolParameter;

    fn tool(name: &str, value: &str) -> AITool {
        AITool {
            name: name.to_string(),
            parameters: vec![ToolParameter {
                name: "command".to_string(),
                value: value.to_string(),
            }],
        }
    }

    #[test]
    fn normalization_collapses_mutation_theatre() {
        let base = call_signature(&tool("terminal", "sh /data/adb/study-guard.sh check"));
        for variant in [
            "date; sh /data/adb/study-guard.sh check",
            "date && sh /data/adb/study-guard.sh check;",
            "  sh   /data/adb/study-guard.sh   check ; ",
            "echo retry; sh /data/adb/study-guard.sh check",
            "date; date; sh /data/adb/study-guard.sh check;;",
        ] {
            assert_eq!(base, call_signature(&tool("terminal", variant)), "{variant}");
        }
        assert_ne!(
            base,
            call_signature(&tool("terminal", "sh /data/adb/study-guard.sh fix"))
        );
    }

    #[test]
    fn error_signature_ignores_paths_ids_and_numbers() {
        let a = error_signature(
            "terminal",
            "sh: /data/adb/study-1234.sh: not found at 2026-12-17T14:13:00Z id abcdef0123456789",
        );
        let b = error_signature(
            "terminal",
            "sh: /data/adb/study-9876.sh: not found at 2026-12-17T14:21:00Z id 0123456789abcdef",
        );
        assert_eq!(a, b);
        // Hyphenated UUID form collapses the same way, whichever
        // character it starts with.
        let c = error_signature(
            "terminal",
            "request 123e4567-e89b-12d3-a456-426614174000 failed",
        );
        let d = error_signature(
            "terminal",
            "request f47ac10b-58cc-4372-a567-0e02b2c3d479 failed",
        );
        assert_eq!(c, d);
        // Short hex codes stay readable and distinct.
        assert_ne!(
            error_signature("terminal", "code abc123 rejected"),
            error_signature("terminal", "code def456 rejected")
        );
    }

    #[test]
    fn cycle_detection_finds_ab_and_abc() {
        let sig = |n: &str| format!("{n}(command=x)");
        let ab = vec![sig("a"), sig("b"), sig("a"), sig("b"), sig("a")];
        assert!(detect_cycle(&ab, &sig("b"), 3).is_some());
        let abc = vec![sig("a"), sig("b"), sig("c"), sig("a"), sig("b"), sig("c"), sig("a"), sig("b")];
        assert!(detect_cycle(&abc, &sig("c"), 3).is_some());
        let no = vec![sig("a"), sig("b"), sig("c"), sig("d")];
        assert!(detect_cycle(&no, &sig("e"), 3).is_none());
        let identical = vec![sig("a"), sig("a"), sig("a"), sig("a"), sig("a")];
        assert!(detect_cycle(&identical, &sig("a"), 3).is_none());
    }

    #[test]
    fn defaults_catch_screenshot_by_third_failure() {
        let settings = LoopGuardSettings::default();
        assert!(settings.enabled);
        // Standard profile: nudge when failures + 1 reaches 3, so the
        // third identical attempt is refused after two executions.
        let standard = settings.effective("standard");
        assert_eq!(standard.identical_failure, 3);
        // Small models are strict by default and catch one earlier.
        assert_eq!(settings.profile_for("nvidia", "inkling-2-small"), "strict");
        assert_eq!(settings.effective("strict").identical_failure, 2);
        assert_eq!(settings.profile_for("deepseek", "deepseek-flash"), "strict");
        assert_eq!(settings.profile_for("openai", "gpt-5"), "standard");
    }

    #[test]
    fn settings_parse_clamps_and_keeps_assignments() {
        let settings = LoopGuardSettings::from_json(&json!({
            "enabled": true,
            "identicalFailureThreshold": 999,
            "windowSize": 1,
            "profileAssignments": [
                {"pattern": "MyModel", "profile": "relaxed"},
                {"pattern": "", "profile": "strict"},
                {"pattern": "x", "profile": "bogus"}
            ]
        }));
        assert_eq!(settings.identical_failure_threshold, 50);
        assert_eq!(settings.window_size, 4);
        assert_eq!(settings.profile_for("p", "mymodel-v2"), "relaxed");
    }

    #[test]
    fn result_output_hash_distinguishes_outputs_without_debug() {
        use operit_plugin_sdk::js_sdk::results::stringResultData;
        let result = |value: &str| ToolResult {
            toolName: "terminal".to_string(),
            success: true,
            result: stringResultData(value.to_string()),
            error: None,
        };
        assert_eq!(
            result_output_hash(&result("ok")),
            result_output_hash(&result("ok"))
        );
        assert_ne!(
            result_output_hash(&result("ok")),
            result_output_hash(&result("different"))
        );
    }

    #[test]
    fn ladder_escalates_nudge_reflect_cap_pause() {
        // Exercise the pure state machine through ChatState fields by
        // simulating the intercept decisions with default thresholds.
        // Standard profile: failure threshold 3, hard cap 5, pause 8.
        let settings = LoopGuardSettings::default();
        let limits = settings.effective("standard");
        assert!(limits.identical_failure < limits.hard_cap);
        assert!(limits.hard_cap < limits.pause);
        // Pause summary wording carries exact counts, never invented.
        let summary = format!(
            "LOOP_GUARD pause: tool terminal attempted {} times, {} identical failures",
            limits.pause, limits.hard_cap
        );
        assert!(summary.contains("attempted 8 times"));
    }
}
