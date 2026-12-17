//! Agent settings-change gate for the operit_editor command executor.
//!
//! Harness behavior being matched, with a narrower default: the agent may
//! change settings from chat, every change captures before and after
//! values, an Undo card is shown in chat, and sensitive settings always
//! ask first. Operit 3 defaults to ask-first instead of Harness Allowed.
//!
//! The gate sits in the core command dispatch, so every path that reaches
//! the executor is covered: the operit_editor tool, Tools.SoftwareSettings
//! .exec from packages, and execute_cli_command. A settings change that
//! originates in tool output or web content still has to pass this gate;
//! in ask mode the question card in chat is the only approval channel, and
//! the model cannot answer it itself.
//!
//! Direct user invocation (the CLI, or the app calling runCoreCommand for
//! a button the user tapped) carries no chat caller context and is not
//! gated, but it is still journaled so Undo works the same way.
//!
//! Credential values are never captured: provider key commands journal a
//! masked placeholder, and undo for them is unavailable by design because
//! restoring would require storing the old secret.

use crate::output::CoreCommandOutput;
use operit_runtime::core::application::OperitApplication::OperitApplication;
use operit_runtime::data::preferences::ApiPreferences::ApiPreferences;
use operit_runtime::data::preferences::PreferenceStorageManager::PreferenceStorageManager;
use operit_runtime::data::preferences::UserPreferencesManager::UserPreferencesManager;
use operit_tools::tools::ToolPermissionSystem::ToolPermissionSystem;
use serde_json::{json, Value};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use super::catalog::BuiltinRoot;

/// Preference file shared with the Flutter settings panels.
pub const EXTRA_SETTINGS_FILE: &str = "extra_settings.preferences.json";
/// Access mode key, written by the Settings UI only.
pub const ACCESS_KEY: &str = "agent_settings_access_v1";
/// Change journal key, newest last, capped.
pub const CHANGES_KEY: &str = "agent_settings_changes_v1";
const JOURNAL_CAP: usize = 100;
/// Marker line prefix the chat UI parses into an Undo card.
pub const CARD_MARKER: &str = "SETTINGS_CHANGE_JSON:";

/// How freely the agent may change settings from chat.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AccessMode {
    /// The agent cannot change settings at all.
    Off,
    /// Every change asks on a card in chat. The default, narrower than
    /// Harness Allowed.
    AskFirst,
    /// Non-sensitive changes apply right away with an Undo card.
    /// Sensitive changes still ask.
    AllowedWithUndo,
}

impl AccessMode {
    pub fn name(&self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::AskFirst => "ask",
            Self::AllowedWithUndo => "allowed",
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::Off => "Off",
            Self::AskFirst => "Ask first",
            Self::AllowedWithUndo => "Allowed with Undo",
        }
    }

    fn parse(value: Option<&Value>) -> Self {
        match value
            .and_then(|value| value.get("mode"))
            .and_then(Value::as_str)
        {
            Some("off") => Self::Off,
            Some("allowed") => Self::AllowedWithUndo,
            // Unknown or missing values fail closed to ask-first.
            _ => Self::AskFirst,
        }
    }
}

/// Settings categories that always ask, in every mode. Listed verbatim in
/// the Settings UI so the user sees exactly what is protected.
pub const SENSITIVE_CATEGORIES: &[&str] = &[
    "App lock and biometric unlock",
    "API keys and provider credentials",
    "Provider endpoints, creation, deletion, import, and export",
    "Tool permissions and the global approval mode",
    "Root, Shizuku, accessibility, and device access",
    "Backup, export, storage migration, and sync state",
    "App updates",
    "The agent settings access mode itself",
];

/// One classified settings change, captured before execution.
#[derive(Clone, Debug)]
pub struct SettingsChange {
    pub id: String,
    pub setting: String,
    pub sensitive: bool,
    pub sensitive_reason: Option<String>,
    pub before: Value,
    pub after: Value,
    /// Full inverse command argv, when the change can be undone exactly.
    pub undo_args: Option<Vec<String>>,
    /// Masked command summary for the journal. Never carries secrets.
    pub command_summary: String,
    pub chat_id: Option<String>,
    pub source: &'static str,
}

impl SettingsChange {
    fn card_json(&self, status: &str) -> Value {
        json!({
            "id": self.id,
            "setting": self.setting,
            "sensitive": self.sensitive,
            "sensitiveReason": self.sensitive_reason,
            "before": self.before,
            "after": self.after,
            "undoAvailable": self.undo_args.is_some(),
            "status": status,
            "chatId": self.chat_id,
        })
    }
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

fn new_change_id() -> String {
    // Time plus a process counter is unique enough for a local journal and
    // avoids a uuid dependency in this crate.
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    format!(
        "chg-{}-{}",
        now_millis(),
        COUNTER.fetch_add(1, Ordering::Relaxed)
    )
}

fn storage(application: &OperitApplication) -> Option<PreferenceStorageManager> {
    application
        .hostManager
        .runtimeStorageHost
        .clone()
        .map(PreferenceStorageManager::withStorage)
}

/// Reads the access mode. Any storage failure fails closed to ask-first.
pub fn access_mode(application: &OperitApplication) -> AccessMode {
    let Some(store) = storage(application) else {
        return AccessMode::AskFirst;
    };
    match store.getPreference(EXTRA_SETTINGS_FILE, ACCESS_KEY) {
        Ok(value) => AccessMode::parse(value.as_ref()),
        Err(_) => AccessMode::AskFirst,
    }
}

fn journal(store: &PreferenceStorageManager) -> Vec<Value> {
    match store.getPreference(EXTRA_SETTINGS_FILE, CHANGES_KEY) {
        Ok(Some(Value::Array(entries))) => entries,
        _ => Vec::new(),
    }
}

fn write_journal(store: &PreferenceStorageManager, entries: Vec<Value>) {
    let mut entries = entries;
    if entries.len() > JOURNAL_CAP {
        entries.drain(..entries.len() - JOURNAL_CAP);
    }
    // Journaling must never fail the settings change itself.
    let _ = store.setPreference(EXTRA_SETTINGS_FILE, CHANGES_KEY, Value::Array(entries));
}

fn record(application: &OperitApplication, change: &SettingsChange, status: &str) {
    let Some(store) = storage(application) else {
        return;
    };
    let mut entries = journal(&store);
    let mut entry = change.card_json(status);
    if let Value::Object(map) = &mut entry {
        map.insert("command".into(), json!(change.command_summary));
        map.insert("source".into(), json!(change.source));
        map.insert("atMillis".into(), json!(now_millis()));
        map.insert(
            "undoArgs".into(),
            match &change.undo_args {
                Some(args) => json!(args),
                None => Value::Null,
            },
        );
    }
    entries.push(entry);
    write_journal(&store, entries);
}

/// Who is asking: agent in a chat, a package outside a chat, or the user
/// directly through the CLI or an app button.
enum Caller {
    Agent { chat_id: String },
    PackageOutsideChat,
    DirectUser,
}

fn caller() -> Caller {
    let Some(context) =
        operit_tools::ToolExecutionManager::ToolExecutionManager::currentToolRuntimeContext()
    else {
        return Caller::DirectUser;
    };
    if let Some(chat_id) = context.callerChatId.filter(|id| !id.trim().is_empty()) {
        return Caller::Agent { chat_id };
    }
    if context
        .callerParticipantId
        .as_deref()
        .is_some_and(|id| !id.trim().is_empty())
    {
        // A participant without a chat id cannot be shown a card.
        return Caller::PackageOutsideChat;
    }
    if context.extensionOwner.is_empty() || context.extensionOwner == "core:cli" {
        Caller::DirectUser
    } else {
        Caller::PackageOutsideChat
    }
}

fn on_off(enabled: bool) -> &'static str {
    if enabled {
        "on"
    } else {
        "off"
    }
}

fn parse_on_off(value: Option<&String>) -> Option<bool> {
    match value.map(String::as_str) {
        Some("on") => Some(true),
        Some("off") => Some(false),
        _ => None,
    }
}

/// Classifies one command as a settings change, capturing before values.
/// Returns None for reads and for non-settings commands.
fn classify(
    application: &OperitApplication,
    root: BuiltinRoot,
    args: &[String],
) -> Option<SettingsChange> {
    let storage_host = application.hostManager.runtimeStorageHost.clone()?;
    let base = |setting: &str,
                sensitive: bool,
                reason: Option<&str>,
                before: Value,
                after: Value,
                undo_args: Option<Vec<String>>,
                summary: String| SettingsChange {
        id: new_change_id(),
        setting: setting.to_string(),
        sensitive,
        sensitive_reason: reason.map(str::to_string),
        before,
        after,
        undo_args,
        command_summary: summary,
        chat_id: None,
        source: "agent",
    };
    let argv = |parts: &[&str]| parts.iter().map(|part| part.to_string()).collect::<Vec<_>>();

    match root {
        BuiltinRoot::Prefs => {
            let preferences = ApiPreferences::withStorage(storage_host.clone());
            let store = PreferenceStorageManager::withStorage(storage_host.clone());
            match args {
                [command, value] if command == "stream" => {
                    let after = parse_on_off(Some(value))?;
                    let before = !preferences.disableStreamOutputFlow().first().ok()?;
                    Some(base(
                        "Stream output",
                        false,
                        None,
                        json!(on_off(before)),
                        json!(on_off(after)),
                        Some(argv(&["prefs", "stream", on_off(before)])),
                        format!("prefs stream {}", on_off(after)),
                    ))
                }
                [command, image, media] if command == "media-history" => {
                    let before_image = preferences.maxImageHistoryUserTurnsFlow().first().ok()?;
                    let before_media = preferences.maxMediaHistoryUserTurnsFlow().first().ok()?;
                    Some(base(
                        "Media history turns",
                        false,
                        None,
                        json!({"image": before_image, "media": before_media}),
                        json!({"image": image, "media": media}),
                        Some(vec![
                            "prefs".into(),
                            "media-history".into(),
                            before_image.to_string(),
                            before_media.to_string(),
                        ]),
                        format!("prefs media-history {image} {media}"),
                    ))
                }
                [command, seconds] if command == "mcp-timeout" => {
                    let before = preferences.mcpStartupTimeoutSecondsFlow().first().ok()?;
                    Some(base(
                        "MCP startup timeout",
                        false,
                        None,
                        json!(format!("{before}s")),
                        json!(format!("{seconds}s")),
                        Some(vec![
                            "prefs".into(),
                            "mcp-timeout".into(),
                            before.to_string(),
                        ]),
                        format!("prefs mcp-timeout {seconds}"),
                    ))
                }
                [command, seconds] if command == "pre-hook-timeout" => {
                    let before = preferences.getToolPkgPreHookTimeoutSeconds().ok()?;
                    Some(base(
                        "ToolPkg pre-hook timeout",
                        false,
                        None,
                        json!(format!("{before}s")),
                        json!(format!("{seconds}s")),
                        Some(vec![
                            "prefs".into(),
                            "pre-hook-timeout".into(),
                            before.to_string(),
                        ]),
                        format!("prefs pre-hook-timeout {seconds}"),
                    ))
                }
                [command, value] if command == "tools" => {
                    let after = parse_on_off(Some(value))?;
                    let before = preferences.enableToolsFlow().first().ok()?;
                    Some(base(
                        "Tools enabled",
                        false,
                        None,
                        json!(on_off(before)),
                        json!(on_off(after)),
                        Some(argv(&["prefs", "tools", on_off(before)])),
                        format!("prefs tools {}", on_off(after)),
                    ))
                }
                [command, value] if command == "preference-description" => {
                    let after = parse_on_off(Some(value))?;
                    let before = !preferences
                        .disableUserPreferenceDescriptionFlow()
                        .first()
                        .ok()?;
                    Some(base(
                        "User preference description",
                        false,
                        None,
                        json!(on_off(before)),
                        json!(on_off(after)),
                        Some(argv(&[
                            "prefs",
                            "preference-description",
                            on_off(before),
                        ])),
                        format!("prefs preference-description {}", on_off(after)),
                    ))
                }
                [command, key, value] if command == "feature" => {
                    let after = parse_on_off(Some(value))?;
                    let before = preferences
                        .featureTogglesFlow()
                        .first()
                        .ok()?
                        .get(key)
                        .copied()
                        .unwrap_or(false);
                    Some(base(
                        &format!("Feature toggle {key}"),
                        false,
                        None,
                        json!(on_off(before)),
                        json!(on_off(after)),
                        Some(vec![
                            "prefs".into(),
                            "feature".into(),
                            key.clone(),
                            on_off(before).into(),
                        ]),
                        format!("prefs feature {key} {}", on_off(after)),
                    ))
                }
                [command, name, value] if command == "tool-visible" => {
                    let after = parse_on_off(Some(value))?;
                    let before = preferences
                        .getToolPromptVisibilityMap()
                        .ok()?
                        .get(name)
                        .copied()
                        .unwrap_or(true);
                    Some(base(
                        &format!("Tool visibility {name}"),
                        false,
                        None,
                        json!(on_off(before)),
                        json!(on_off(after)),
                        Some(vec![
                            "prefs".into(),
                            "tool-visible".into(),
                            name.clone(),
                            on_off(before).into(),
                        ]),
                        format!("prefs tool-visible {name} {}", on_off(after)),
                    ))
                }
                [command, language] if command == "language" => {
                    let before = UserPreferencesManager::withStorage(storage_host.clone())
                        .getCurrentLanguage()
                        .ok()?;
                    Some(base(
                        "App language",
                        false,
                        None,
                        json!(before),
                        json!(language),
                        Some(vec!["prefs".into(), "language".into(), before.clone()]),
                        format!("prefs language {language}"),
                    ))
                }
                [command, setting, value] if command == "input" && setting == "enter-send" => {
                    let before = store
                        .getPreference("user_preferences.preferences.json", "enter_sends_message")
                        .ok()
                        .flatten();
                    let before_label = match &before {
                        Some(Value::Bool(true)) => "on",
                        Some(Value::Bool(false)) => "off",
                        _ => "auto",
                    };
                    Some(base(
                        "Enter sends message",
                        false,
                        None,
                        json!(before_label),
                        json!(value),
                        Some(argv(&["prefs", "input", "enter-send", before_label])),
                        format!("prefs input enter-send {value}"),
                    ))
                }
                [command, setting, value, threshold]
                    if command == "input" && setting == "long-paste" =>
                {
                    let before_enabled = store
                        .getPreference(
                            "user_preferences.preferences.json",
                            "long_pasted_text_input_enabled",
                        )
                        .ok()
                        .flatten()
                        .and_then(|value| value.as_bool())
                        .unwrap_or(false);
                    let before_threshold = store
                        .getPreference(
                            "user_preferences.preferences.json",
                            "long_pasted_text_input_threshold",
                        )
                        .ok()
                        .flatten()
                        .and_then(|value| value.as_i64())
                        .unwrap_or(1000);
                    Some(base(
                        "Long paste input",
                        false,
                        None,
                        json!({"enabled": on_off(before_enabled), "threshold": before_threshold}),
                        json!({"enabled": value, "threshold": threshold}),
                        Some(vec![
                            "prefs".into(),
                            "input".into(),
                            "long-paste".into(),
                            on_off(before_enabled).into(),
                            before_threshold.to_string(),
                        ]),
                        format!("prefs input long-paste {value} {threshold}"),
                    ))
                }
                _ => None,
            }
        }
        BuiltinRoot::Approval => {
            let system = ToolPermissionSystem::withStorage(storage_host.clone());
            let reason = Some("Tool permissions and the global approval mode");
            match args {
                [mode]
                    if matches!(
                        mode.as_str(),
                        "disabled" | "read-only" | "workspace-write" | "full"
                    ) =>
                {
                    let before = system.getAiPermissionMode().ok()?;
                    let before_arg = match before.name() {
                        "Disabled" => "disabled",
                        "ReadOnly" => "read-only",
                        "Full" => "full",
                        _ => "workspace-write",
                    };
                    Some(base(
                        "Global approval mode",
                        true,
                        reason,
                        json!(before.name()),
                        json!(mode),
                        Some(argv(&["approval", before_arg])),
                        format!("approval {mode}"),
                    ))
                }
                [command, tool, permission] if command == "tool" => {
                    let overrides = system.getToolPermissionOverrides().ok()?;
                    let before = overrides.get(tool).map(|value| value.name());
                    let undo = match before {
                        Some(previous) => vec![
                            "approval".into(),
                            "tool".into(),
                            tool.clone(),
                            previous.to_lowercase(),
                        ],
                        None => vec!["approval".into(), "tool-reset".into(), tool.clone()],
                    };
                    Some(base(
                        &format!("Tool permission {tool}"),
                        true,
                        reason,
                        json!(before.unwrap_or("global mode")),
                        json!(permission),
                        Some(undo),
                        format!("approval tool {tool} {permission}"),
                    ))
                }
                [command] if command == "tool-reset" => Some(base(
                    "All per-tool permissions",
                    true,
                    reason,
                    json!("per-tool overrides"),
                    json!("global mode"),
                    None,
                    "approval tool-reset".into(),
                )),
                [command, tool] if command == "tool-reset" => {
                    let overrides = system.getToolPermissionOverrides().ok()?;
                    let before = overrides.get(tool).map(|value| value.name());
                    let undo = before.map(|previous| {
                        vec![
                            "approval".into(),
                            "tool".into(),
                            tool.clone(),
                            previous.to_lowercase(),
                        ]
                    });
                    Some(base(
                        &format!("Tool permission {tool}"),
                        true,
                        reason,
                        json!(before.unwrap_or("global mode")),
                        json!("global mode"),
                        undo,
                        format!("approval tool-reset {tool}"),
                    ))
                }
                _ => None,
            }
        }
        BuiltinRoot::Model => {
            let reason = Some("API keys and provider credentials");
            let (setting, summary): (String, String) = match args.first().map(String::as_str) {
                Some("provider-set-key") => (
                    "Provider API key".into(),
                    "model provider-set-key (key masked)".into(),
                ),
                Some("provider-set-endpoint") => (
                    "Provider endpoint".into(),
                    "model provider-set-endpoint".into(),
                ),
                Some("provider-create") => ("Create provider".into(), "model provider-create".into()),
                Some("provider-save") => (
                    "Save provider".into(),
                    "model provider-save (payload masked)".into(),
                ),
                Some("profile-save") => (
                    "Save model profile".into(),
                    "model profile-save (payload masked)".into(),
                ),
                Some("provider-delete") => {
                    ("Delete provider".into(), "model provider-delete".into())
                }
                Some("delete") => ("Delete model".into(), "model delete".into()),
                Some("providers-import") => (
                    "Import providers".into(),
                    "model providers-import (payload masked)".into(),
                ),
                Some("providers-export") => {
                    ("Export providers".into(), "model providers-export".into())
                }
                Some("codex-logout") => ("Codex sign out".into(), "model codex-logout".into()),
                Some("provider-key-failures-clear") => (
                    "Clear provider key failures".into(),
                    "model provider-key-failures-clear".into(),
                ),
                _ => return None,
            };
            Some(base(
                &setting,
                true,
                reason,
                json!("not captured for credential safety"),
                json!("requested change, values masked"),
                None,
                summary,
            ))
        }
        BuiltinRoot::Update => match args.first().map(String::as_str) {
            Some("run") => Some(base(
                "App update",
                true,
                Some("App updates"),
                json!("current build"),
                json!("update requested"),
                None,
                "update run".into(),
            )),
            _ => None,
        },
        BuiltinRoot::Storage => match args.first().map(String::as_str) {
            Some("migrate") => Some(base(
                "Storage migration",
                true,
                Some("Backup, export, storage migration, and sync state"),
                json!("current storage roots"),
                json!("migration requested"),
                None,
                "storage migrate".into(),
            )),
            _ => None,
        },
        BuiltinRoot::Sync => match args.first().map(String::as_str) {
            Some("reset-transactions") => Some(base(
                "Sync transactions",
                true,
                Some("Backup, export, storage migration, and sync state"),
                json!("recorded transactions"),
                json!("reset requested"),
                None,
                "sync reset-transactions".into(),
            )),
            _ => None,
        },
        BuiltinRoot::Theme => match args.first().map(String::as_str) {
            Some(command @ ("apply" | "appearance-save" | "appearance-patch" | "create"
            | "update" | "rename" | "delete")) => Some(base(
                "Theme and appearance",
                false,
                None,
                json!("current appearance"),
                json!(format!("theme {command} requested")),
                None,
                format!("theme {command}"),
            )),
            _ => None,
        },
        _ => None,
    }
}

/// Runs the gate before a settings command executes.
///
/// Ok(None) means not a settings change. Ok(Some(change)) means approved
/// or direct-user, execute and then call record_applied. Err means the
/// change was refused or denied and must not execute.
pub async fn prepare(
    application: &OperitApplication,
    root: BuiltinRoot,
    args: &[String],
) -> Result<Option<SettingsChange>, String> {
    let Some(mut change) = classify(application, root, args) else {
        return Ok(None);
    };
    match caller() {
        Caller::DirectUser => {
            change.source = "direct";
            Ok(Some(change))
        }
        Caller::PackageOutsideChat => {
            change.source = "package";
            let mode = access_mode(application);
            if mode == AccessMode::Off {
                record(application, &change, "denied");
                return Err(
                    "Agent settings access is off. The user can change this in Settings, Agent settings access."
                        .into(),
                );
            }
            if change.sensitive || mode == AccessMode::AskFirst {
                record(application, &change, "denied");
                return Err(format!(
                    "Settings change needs user approval in chat, but this call has no chat: {}. Ask the user in chat instead.",
                    change.setting
                ));
            }
            Ok(Some(change))
        }
        Caller::Agent { chat_id } => {
            change.chat_id = Some(chat_id.clone());
            let mode = access_mode(application);
            if mode == AccessMode::Off {
                record(application, &change, "denied");
                return Err(
                    "Agent settings access is off. Tell the user which setting to change in Settings, or ask them to enable Agent settings access."
                        .into(),
                );
            }
            if mode == AccessMode::AllowedWithUndo && !change.sensitive {
                return Ok(Some(change));
            }
            // Ask-first, or sensitive in any mode: the card is the gate.
            // No recommended option and no auto-continue, ever, so a
            // prompt-injected request cannot approve itself.
            let question = format!(
                "Agent wants to change a setting{}\n\n{}: {} -> {}\n\nApply this change?",
                if change.sensitive {
                    " (sensitive, always asks)"
                } else {
                    ""
                },
                change.setting,
                display_value(&change.before),
                display_value(&change.after),
            );
            let answer = operit_runtime::services::RuntimeHostInteractionService::requestChatQuestionAsync(
                &application.hostManager.ownerInteractionScope,
                chat_id,
                question,
                vec!["Apply change".to_string(), "Do not apply".to_string()],
                None,
                false,
                Duration::from_secs(12 * 60 * 60),
                None,
            )
            .await;
            match answer {
                Ok(answer) if answer.answer == "Apply change" && !answer.autoContinued => {
                    Ok(Some(change))
                }
                Ok(_) => {
                    record(application, &change, "denied");
                    Err(format!(
                        "User did not approve the settings change: {}. Do not retry it without the user asking.",
                        change.setting
                    ))
                }
                Err(error) => {
                    record(application, &change, "denied");
                    Err(format!(
                        "Settings change was not approved ({}): {}",
                        change.setting, error
                    ))
                }
            }
        }
    }
}

fn display_value(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        other => other.to_string(),
    }
}

/// Journals an applied change and appends the Undo card marker to output.
pub fn record_applied(
    application: &OperitApplication,
    change: &SettingsChange,
    output: &mut CoreCommandOutput,
) {
    record(application, change, "applied");
    let card = change.card_json("applied");
    output.push_stdout_line(format!(
        "Settings change applied: {} ({} -> {}).{}",
        change.setting,
        display_value(&change.before),
        display_value(&change.after),
        if change.undo_args.is_some() {
            format!(" Undo with: operit2 prefs undo {}", change.id)
        } else {
            " Undo is not available for this change.".to_string()
        }
    ));
    output.push_stdout_line(format!("{CARD_MARKER}{card}"));
    output.merge_json_stdout_field("settingsChange", card);
}

/// Handles `prefs access`, `prefs changes`, and `prefs undo`.
///
/// Returns None when the args are not gate commands. Mode changes are
/// refused for agent and package callers: the mode is set in the Settings
/// UI only, otherwise the agent could widen its own access.
pub fn run_gate_command(
    application: &OperitApplication,
    args: &[String],
    output: &mut CoreCommandOutput,
) -> Option<Result<(), String>> {
    match args {
        [command] if command == "access" => Some((|| {
            let mode = access_mode(application);
            output.push_stdout_line(format!(
                "Agent settings access: {} ({})",
                mode.label(),
                mode.name()
            ));
            output.push_stdout_line(
                "Change it in Settings, Agent settings access. Sensitive settings always ask:",
            );
            for category in SENSITIVE_CATEGORIES {
                output.push_stdout_line(format!("- {category}"));
            }
            output.setJsonStdout(json!({
                "mode": mode.name(),
                "label": mode.label(),
                "sensitiveCategories": SENSITIVE_CATEGORIES,
            }));
            Ok(())
        })()),
        [command, _mode] if command == "access" => Some(Err(
            "The agent settings access mode can only be changed in Settings, Agent settings access, not by command."
                .into(),
        )),
        [command] if command == "changes" => Some((|| {
            let Some(store) = storage(application) else {
                return Err("Preference commands require runtime storage".into());
            };
            let entries = journal(&store);
            output.push_stdout_line(format!("Agent settings changes: {}", entries.len()));
            for entry in entries.iter().rev().take(20) {
                output.push_stdout_line(format!(
                    "- {} {}: {} -> {} [{}]",
                    entry.get("id").and_then(Value::as_str).unwrap_or("?"),
                    entry.get("setting").and_then(Value::as_str).unwrap_or("?"),
                    entry
                        .get("before")
                        .map(display_value)
                        .unwrap_or_default(),
                    entry.get("after").map(display_value).unwrap_or_default(),
                    entry.get("status").and_then(Value::as_str).unwrap_or("?"),
                ));
            }
            output.setJsonStdout(json!({"changes": entries}));
            Ok(())
        })()),
        [command, id] if command == "undo" => Some(undo(application, id, output)),
        _ => None,
    }
}

/// Restores the exact before value by running the stored inverse command
/// through its owning handler, bypassing the gate. Undo is the user's
/// reversal action; the journal only contains agent and direct changes.
fn undo(
    application: &OperitApplication,
    id: &str,
    output: &mut CoreCommandOutput,
) -> Result<(), String> {
    let Some(store) = storage(application) else {
        return Err("Preference commands require runtime storage".into());
    };
    let mut entries = journal(&store);
    let Some(index) = entries
        .iter()
        .rposition(|entry| entry.get("id").and_then(Value::as_str) == Some(id))
    else {
        return Err(format!("No settings change with id {id}"));
    };
    if entries[index].get("status").and_then(Value::as_str) != Some("applied") {
        return Err(format!(
            "Settings change {id} is not applied, nothing to undo"
        ));
    }
    let undo_args: Vec<String> = entries[index]
        .get("undoArgs")
        .and_then(|value| serde_json::from_value(value.clone()).ok())
        .ok_or_else(|| format!("Undo is not available for settings change {id}"))?;
    let setting = entries[index]
        .get("setting")
        .and_then(Value::as_str)
        .unwrap_or("setting")
        .to_string();

    let mut inverse_output = CoreCommandOutput::new();
    match undo_args.first().map(String::as_str) {
        Some("prefs") => super::prefs::run_prefs_command(
            application.hostManager.clone(),
            &undo_args[1..],
            &mut inverse_output,
        )?,
        Some("approval") => super::approval::run_approval_command(
            application.hostManager.clone(),
            &undo_args[1..],
            &mut inverse_output,
        )?,
        _ => return Err(format!("Undo is not available for settings change {id}")),
    }

    if let Value::Object(map) = &mut entries[index] {
        map.insert("status".into(), json!("undone"));
        map.insert("undoneAtMillis".into(), json!(now_millis()));
    }
    let entry = entries[index].clone();
    write_journal(&store, entries);
    output.push_stdout_line(format!("Undone: {setting} restored to its previous value."));
    output.push_stdout_line(format!("{CARD_MARKER}{entry}"));
    output.setJsonStdout(json!({"undone": true, "change": entry}));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn access_mode_defaults_to_ask_first() {
        assert_eq!(AccessMode::parse(None), AccessMode::AskFirst);
        assert_eq!(
            AccessMode::parse(Some(&json!({"mode": "allowed"}))),
            AccessMode::AllowedWithUndo
        );
        assert_eq!(
            AccessMode::parse(Some(&json!({"mode": "off"}))),
            AccessMode::Off
        );
        assert_eq!(
            AccessMode::parse(Some(&json!({"mode": "nonsense"}))),
            AccessMode::AskFirst
        );
    }

    #[test]
    fn sensitive_categories_cover_the_required_list() {
        let joined = SENSITIVE_CATEGORIES.join(" ").to_lowercase();
        for term in [
            "app lock",
            "api keys",
            "permissions",
            "root",
            "accessibility",
            "backup",
            "export",
            "access mode itself",
        ] {
            assert!(joined.contains(term), "missing sensitive category: {term}");
        }
    }
}
