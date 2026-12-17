use std::collections::{BTreeMap, BTreeSet};
use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

use operit_plugin_sdk::js_sdk::tool_types::BuiltinToolName;
use operit_store::PreferencesDataStore::{
    stringPreferencesKey, PreferencesDataStore, PreferencesDataStoreError,
};

use operit_tools::ToolExecutionManager::{AITool, ToolEffect};

/// Per-tool permission override. It takes precedence over the global
/// [`AiPermissionMode`]: `Allow` runs the tool without the global approval
/// prompt, `Ask` always asks first, and `Forbid` blocks the tool outright.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum ToolPermission {
    Allow,
    Ask,
    Forbid,
}

impl ToolPermission {
    /// Parses a stored per-tool permission, accepting the serialized form
    /// (`Allow`) and the upper-case form (`ALLOW`).
    pub fn fromString(value: &str) -> Option<Self> {
        match value {
            "Allow" | "ALLOW" | "allow" => Some(Self::Allow),
            "Ask" | "ASK" | "ask" => Some(Self::Ask),
            "Forbid" | "FORBID" | "forbid" => Some(Self::Forbid),
            _ => None,
        }
    }

    /// Returns the serialized form stored in preferences.
    pub fn name(&self) -> &'static str {
        match self {
            Self::Allow => "Allow",
            Self::Ask => "Ask",
            Self::Forbid => "Forbid",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum AiPermissionMode {
    Disabled,
    ReadOnly,
    WorkspaceWrite,
    Full,
}

impl AiPermissionMode {
    pub fn fromString(value: Option<&str>) -> Result<Self, PreferencesDataStoreError> {
        match value {
            None => Ok(Self::WorkspaceWrite),
            Some("Disabled") | Some("DISABLED") => Ok(Self::Disabled),
            Some("ReadOnly") | Some("READ_ONLY") => Ok(Self::ReadOnly),
            Some("WorkspaceWrite") | Some("WORKSPACE_WRITE") => Ok(Self::WorkspaceWrite),
            Some("Full") | Some("FULL") => Ok(Self::Full),
            Some(value) => Err(PreferencesDataStoreError::Message(format!(
                "unknown AI permission mode: {value}"
            ))),
        }
    }

    pub fn name(&self) -> &'static str {
        match self {
            Self::Disabled => "Disabled",
            Self::ReadOnly => "ReadOnly",
            Self::WorkspaceWrite => "WorkspaceWrite",
            Self::Full => "Full",
        }
    }

    pub fn allowsEffect(&self, effect: ToolEffect) -> bool {
        match (self, effect) {
            (Self::Disabled, _) => false,
            (Self::ReadOnly, ToolEffect::READ) => true,
            (Self::ReadOnly, ToolEffect::WRITE) => false,
            (Self::WorkspaceWrite | Self::Full, _) => true,
        }
    }
}

/// Global trust mode for project tools: MCP server tools and package
/// tools, meaning every non-built-in public tool. Stored by the Dart
/// settings UI in system_settings_v1 under workspaceDefaults, enforced
/// here in the tool execution preflight. This replaces the
/// AndroidHarness behavior of asking to trust workspace tools again for
/// every new chat: approval is remembered globally, once per tool.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum ProjectToolsTrustMode {
    /// Ask once per tool, and again when its shape changed. Default.
    #[default]
    AskNewAndChanged,
    /// Ask the first time a tool runs, never again for changes.
    AskNewOnly,
    /// Never ask, including tools added later. Explicit user choice.
    TrustEverything,
    /// Project tools never run.
    NeverRun,
}

impl ProjectToolsTrustMode {
    /// Parses the Dart enum name stored in settings. Unknown or missing
    /// values fall back to the default, ask about new and changed.
    pub fn fromSettingsName(value: Option<&str>) -> Self {
        match value {
            Some("askNewOnly") => Self::AskNewOnly,
            Some("trustEverything") => Self::TrustEverything,
            Some("neverRun") => Self::NeverRun,
            _ => Self::AskNewAndChanged,
        }
    }

    /// Dart enum name stored in settings.
    pub fn settingsName(&self) -> &'static str {
        match self {
            Self::AskNewAndChanged => "askNewAndChanged",
            Self::AskNewOnly => "askNewOnly",
            Self::TrustEverything => "trustEverything",
            Self::NeverRun => "neverRun",
        }
    }
}

/// What the project tools trust gate decides for one tool call.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProjectToolTrustDecision {
    /// Run without a trust prompt.
    Run,
    /// Ask the user first, record the tool when approved.
    Ask,
    /// Block the tool without asking.
    Block,
}

/// Decides the trust gate for one project tool. Mirrors the Dart
/// decideProjectToolTrust exactly; this side is the enforcer.
pub fn decideProjectToolTrust(
    mode: ProjectToolsTrustMode,
    knownFingerprint: Option<&str>,
    fingerprint: &str,
) -> ProjectToolTrustDecision {
    match mode {
        ProjectToolsTrustMode::NeverRun => ProjectToolTrustDecision::Block,
        ProjectToolsTrustMode::TrustEverything => ProjectToolTrustDecision::Run,
        ProjectToolsTrustMode::AskNewOnly => {
            if knownFingerprint.is_none() {
                ProjectToolTrustDecision::Ask
            } else {
                ProjectToolTrustDecision::Run
            }
        }
        ProjectToolsTrustMode::AskNewAndChanged => {
            if knownFingerprint == Some(fingerprint) {
                ProjectToolTrustDecision::Run
            } else {
                ProjectToolTrustDecision::Ask
            }
        }
    }
}

/// Stable shape fingerprint for one project tool call: the tool name
/// plus its sorted parameter names. A tool that gains or loses a
/// parameter after an update or a git pull reads as changed.
pub fn projectToolFingerprint(tool: &AITool) -> String {
    let mut names: Vec<&str> = tool
        .parameters
        .iter()
        .map(|parameter| parameter.name.as_str())
        .collect();
    names.sort_unstable();
    names.dedup();
    format!("{}({})", tool.name, names.join(","))
}

/// Whether a tool name is a project tool for the trust gate. Built-in
/// tools are never trust gated; MCP server tools and package tools are.
pub fn isProjectTool(toolName: &str) -> bool {
    BuiltinToolName::from_name(toolName).is_none()
}

/// Result returned by an interactive permission requester.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PermissionRequestResult {
    /// Allow only the current tool request.
    ALLOW,
    /// Deny the current tool request.
    DENY,
    /// Allow matching tool requests until this runtime session ends.
    ALLOW_SESSION,
    /// Allow this request and remember it for the current workspace.
    /// Only exact shell commands are remembered, and only when the
    /// command is not an install, push, pull request, or open-ended.
    /// Anything else degrades to a session approval.
    ALLOW_ALWAYS,
    /// Report a failed approval request without claiming that the user denied it.
    ERROR(String),
}

/// Outcome of one interactive approval, richer than a bool so the
/// caller can persist a remembered workspace permission.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ApprovalOutcome {
    Approved,
    Denied,
    /// Approved, and the user asked to remember it for this workspace.
    ApprovedAlways,
}

impl ApprovalOutcome {
    pub fn isApproved(&self) -> bool {
        !matches!(self, Self::Denied)
    }
}

type AsyncPermissionRequestFuture =
    Pin<Box<dyn Future<Output = PermissionRequestResult> + Send + 'static>>;
type AsyncPermissionRequester = Arc<
    dyn Fn(AITool, String, Option<String>) -> AsyncPermissionRequestFuture + Send + Sync + 'static,
>;
type OperationDescriptionGenerator = Arc<dyn Fn(&AITool) -> String + Send + Sync + 'static>;

/// Persists tool permission policy and mediates interactive permission checks.
#[derive(Clone)]
pub struct ToolPermissionSystem {
    dataStore: PreferencesDataStore,
    /// Extra settings file holding system_settings_v1, where the Dart
    /// settings UI stores the project tools trust mode.
    extraSettingsStore: PreferencesDataStore,
    operationDescriptionRegistry: Arc<Mutex<BTreeMap<String, OperationDescriptionGenerator>>>,
    asyncPermissionRequester: Arc<Mutex<Option<AsyncPermissionRequester>>>,
    sessionApprovedTools: Arc<Mutex<BTreeSet<String>>>,
    overridesMutex: Arc<Mutex<()>>,
}

impl ToolPermissionSystem {
    /// Shares policy and session approvals only within the explicitly supplied storage owner.
    pub fn withStorage(storage: Arc<dyn operit_host_api::RuntimeStorageHost>) -> Self {
        type Systems = Vec<(std::sync::Weak<dyn operit_host_api::RuntimeStorageHost>, ToolPermissionSystem)>;
        static SYSTEMS: std::sync::OnceLock<Mutex<Systems>> = std::sync::OnceLock::new();
        let owner = Arc::downgrade(&storage);
        let mut systems = SYSTEMS.get_or_init(Default::default).lock().expect("Permission systems poisoned");
        if let Some((_, system)) = systems.iter().find(|(key, _)| std::sync::Weak::ptr_eq(key, &owner)) {
            return system.clone();
        }
        let system = Self {
            dataStore: PreferencesDataStore::newWithStorage(
                storage.clone(), operit_util::RuntimeStorageLayout::TOOL_PERMISSIONS_PREFERENCES_PATH,
            ),
            extraSettingsStore: PreferencesDataStore::newWithStorage(
                storage, operit_util::RuntimeStorageLayout::EXTRA_SETTINGS_PREFERENCES_PATH,
            ),
            operationDescriptionRegistry: Arc::new(Mutex::new(BTreeMap::new())),
            asyncPermissionRequester: Arc::new(Mutex::new(None)),
            sessionApprovedTools: Arc::new(Mutex::new(BTreeSet::new())),
            overridesMutex: Arc::new(Mutex::new(())),
        };
        systems.push((owner, system.clone()));
        system
    }

    /// Returns the preferences key used for the global tool permission setting.
    #[allow(non_snake_case)]
    fn AI_PERMISSION_MODE() -> operit_store::PreferencesDataStore::PreferencesKey {
        stringPreferencesKey("ai_permission_mode")
    }

    /// Returns the preferences key used for per-tool permission overrides.
    #[allow(non_snake_case)]
    fn TOOL_PERMISSION_OVERRIDES() -> operit_store::PreferencesDataStore::PreferencesKey {
        stringPreferencesKey("tool_permission_overrides")
    }

    /// Lists every built-in tool name, in canonical registration order.
    /// Package and MCP tools are not registered here; their overrides are
    /// still stored and enforced by name through
    /// [`Self::getToolPermissionOverrides`].
    pub fn listBuiltinToolNames(&self) -> Vec<String> {
        BuiltinToolName::ALL
            .iter()
            .map(|tool| tool.as_str().to_string())
            .collect()
    }

    /// Reads the stored per-tool overrides, skipping malformed entries
    /// instead of failing the whole map, so one bad entry never hides the
    /// rest of the user's per-tool policy.
    pub fn getToolPermissionOverrides(
        &self,
    ) -> Result<BTreeMap<String, ToolPermission>, PreferencesDataStoreError> {
        let preferences = self.dataStore.data()?;
        Ok(Self::parseToolPermissionOverrides(
            preferences.get(&Self::TOOL_PERMISSION_OVERRIDES()),
        ))
    }

    /// Returns the stored override for one tool, or `None` when the tool
    /// has no explicit override and the global mode decides instead.
    pub(crate) fn toolPermissionOverride(
        &self,
        toolName: &str,
    ) -> Result<Option<ToolPermission>, PreferencesDataStoreError> {
        Ok(self.getToolPermissionOverrides()?.remove(toolName))
    }

    /// Returns the effective per-tool permission for one tool: the stored
    /// override when present, otherwise `Ask`, the neutral default shown
    /// in settings for tools without an override.
    pub fn getToolPermission(
        &self,
        toolName: String,
    ) -> Result<ToolPermission, PreferencesDataStoreError> {
        Ok(self
            .toolPermissionOverride(&toolName)?
            .unwrap_or(ToolPermission::Ask))
    }

    /// Saves one per-tool permission override.
    pub fn setToolPermission(
        &self,
        toolName: String,
        permission: ToolPermission,
    ) -> Result<(), PreferencesDataStoreError> {
        let toolName = toolName.trim().to_string();
        if toolName.is_empty() {
            return Err(PreferencesDataStoreError::Message(
                "tool name must not be blank".to_string(),
            ));
        }
        let _guard = self.overridesMutex.lock().expect("tool permission overrides mutex poisoned");
        let mut overrides = self.getToolPermissionOverrides()?;
        overrides.insert(toolName, permission);
        self.saveToolPermissionOverrides(overrides)
    }

    /// Replaces the complete per-tool override map, dropping blank names.
    pub fn saveToolPermissionOverrides(
        &self,
        overrides: BTreeMap<String, ToolPermission>,
    ) -> Result<(), PreferencesDataStoreError> {
        let overrides: BTreeMap<String, ToolPermission> = overrides
            .into_iter()
            .filter(|(toolName, _)| !toolName.trim().is_empty())
            .collect();
        // Setting a tool to Ask revokes any earlier allow-for-session
        // grant, so Ask actually asks again.
        {
            let mut approved = self.sessionApprovedTools.lock()
                .expect("tool permission session approvals mutex poisoned");
            for (toolName, permission) in &overrides {
                if matches!(permission, ToolPermission::Ask) {
                    approved.remove(toolName);
                }
            }
        }
        let encoded = serde_json::to_value(&overrides)
            .map_err(|error| PreferencesDataStoreError::Message(error.to_string()))?;
        self.dataStore.edit(|preferences| {
            preferences.set(&Self::TOOL_PERMISSION_OVERRIDES(), encoded);
        })
    }

    /// Removes the override for one tool, returning it to global-mode control.
    pub fn resetToolPermission(
        &self,
        toolName: String,
    ) -> Result<(), PreferencesDataStoreError> {
        let _guard = self.overridesMutex.lock().expect("tool permission overrides mutex poisoned");
        let mut overrides = self.getToolPermissionOverrides()?;
        overrides.remove(&toolName);
        self.saveToolPermissionOverrides(overrides)
    }

    /// Removes every per-tool override, returning all tools to global-mode control.
    pub fn resetToolPermissionOverrides(&self) -> Result<(), PreferencesDataStoreError> {
        self.dataStore.edit(|preferences| {
            preferences.remove(&Self::TOOL_PERMISSION_OVERRIDES());
        })
    }

    /// Parses a stored override map leniently: unknown permission values
    /// and blank tool names are skipped, valid entries are kept.
    fn parseToolPermissionOverrides(
        value: Option<&serde_json::Value>,
    ) -> BTreeMap<String, ToolPermission> {
        let Some(value) = value else {
            return BTreeMap::new();
        };
        let Ok(raw) = serde_json::from_value::<BTreeMap<String, serde_json::Value>>(value.clone())
        else {
            return BTreeMap::new();
        };
        raw.into_iter()
            .filter(|(toolName, _)| !toolName.trim().is_empty())
            .filter_map(|(toolName, value)| {
                value
                    .as_str()
                    .and_then(ToolPermission::fromString)
                    .map(|permission| (toolName, permission))
            })
            .collect()
    }

    /// Registers a human-readable operation description generator for a tool.
    #[allow(non_snake_case)]
    pub fn registerOperationDescription<F>(&self, toolName: &str, descriptionGenerator: F)
    where
        F: Fn(&AITool) -> String + Send + Sync + 'static,
    {
        self.operationDescriptionRegistry
            .lock()
            .expect("tool permission registry mutex poisoned")
            .insert(toolName.to_string(), Arc::new(descriptionGenerator));
    }

    /// Installs the asynchronous callback used when a tool requires user approval.
    #[allow(non_snake_case)]
    pub fn setAsyncPermissionRequester<F, TFuture>(&self, requester: F)
    where
        F: Fn(AITool, String, Option<String>) -> TFuture + Send + Sync + 'static,
        TFuture: Future<Output = PermissionRequestResult> + Send + 'static,
    {
        *self
            .asyncPermissionRequester
            .lock()
            .expect("tool async permission requester mutex poisoned") =
            Some(Arc::new(move |tool, description, chatId| {
                Box::pin(requester(tool, description, chatId))
            }));
    }

    /// Removes the active interactive permission requester.
    #[allow(non_snake_case)]
    pub fn clearAsyncPermissionRequester(&self) {
        *self
            .asyncPermissionRequester
            .lock()
            .expect("tool async permission requester mutex poisoned") = None;
    }

    /// Clears approvals that were granted for the current runtime session.
    #[allow(non_snake_case)]
    pub fn clearSessionApprovals(&self) {
        self.sessionApprovedTools
            .lock()
            .expect("tool permission session approvals mutex poisoned")
            .clear();
    }

    /// Saves the global AI permission mode used to allow or block tool effects.
    #[allow(non_snake_case)]
    pub fn saveAiPermissionMode(
        &self,
        mode: AiPermissionMode,
    ) -> Result<(), PreferencesDataStoreError> {
        self.dataStore.edit(|preferences| {
            preferences.set(&Self::AI_PERMISSION_MODE(), mode.name().to_string());
        })
    }

    /// Reads the global AI permission mode used to allow or block tool effects.
    #[allow(non_snake_case)]
    pub fn getAiPermissionMode(&self) -> Result<AiPermissionMode, PreferencesDataStoreError> {
        let preferences = self.dataStore.data()?;
        AiPermissionMode::fromString(preferences.getTyped::<String>(&Self::AI_PERMISSION_MODE())?.as_deref())
    }

    /// Reads the workspaceDefaults object from system_settings_v1.
    /// Missing or malformed settings read as defaults, never an error,
    /// so a corrupt settings file cannot block every project tool.
    fn workspaceDefaultsSettings(&self) -> serde_json::Value {
        self.extraSettingsStore
            .data()
            .ok()
            .and_then(|preferences| {
                preferences
                    .get(&stringPreferencesKey("system_settings_v1"))
                    .cloned()
            })
            .and_then(|root| root.get("workspaceDefaults").cloned())
            .unwrap_or_else(|| serde_json::json!({}))
    }

    /// Effective trust mode for a chat primary workspace: the
    /// per-workspace override when set, otherwise the global mode.
    pub fn projectToolsTrustMode(
        &self,
        workspaceId: Option<&str>,
    ) -> ProjectToolsTrustMode {
        let settings = self.workspaceDefaultsSettings();
        if let Some(workspaceId) = workspaceId {
            if let Some(mode) = settings
                .get("perWorkspaceTrust")
                .and_then(|overrides| overrides.get(workspaceId))
                .and_then(serde_json::Value::as_str)
            {
                return ProjectToolsTrustMode::fromSettingsName(Some(mode));
            }
        }
        ProjectToolsTrustMode::fromSettingsName(
            settings.get("trustMode").and_then(serde_json::Value::as_str),
        )
    }

    /// Approved fingerprint recorded for one project tool, if any.
    pub fn knownProjectToolFingerprint(&self, toolName: &str) -> Option<String> {
        self.workspaceDefaultsSettings()
            .get("knownProjectTools")
            .and_then(|known| known.get(toolName))
            .and_then(serde_json::Value::as_str)
            .map(str::to_string)
    }

    /// Records one approved project tool fingerprint, preserving every
    /// other setting in system_settings_v1. Recording is best effort:
    /// a failed write means the user is asked again next time, which is
    /// the safe direction.
    pub fn recordKnownProjectTool(&self, toolName: &str, fingerprint: &str) {
        let _ = self.extraSettingsStore.edit(|preferences| {
            let key = stringPreferencesKey("system_settings_v1");
            let mut root = preferences
                .get(&key)
                .and_then(serde_json::Value::as_object)
                .cloned()
                .unwrap_or_default();
            let mut defaults = root
                .get("workspaceDefaults")
                .and_then(serde_json::Value::as_object)
                .cloned()
                .unwrap_or_default();
            let mut known = defaults
                .get("knownProjectTools")
                .and_then(serde_json::Value::as_object)
                .cloned()
                .unwrap_or_default();
            known.insert(
                toolName.to_string(),
                serde_json::Value::String(fingerprint.to_string()),
            );
            defaults.insert(
                "knownProjectTools".to_string(),
                serde_json::Value::Object(known),
            );
            root.insert(
                "workspaceDefaults".to_string(),
                serde_json::Value::Object(defaults),
            );
            preferences.set(&key, serde_json::Value::Object(root));
        });
    }

    /// Builds the description shown to the requester for a tool invocation.
    #[allow(non_snake_case)]
    pub fn getOperationDescription(&self, tool: &AITool) -> String {
        self.operationDescriptionRegistry
            .lock()
            .expect("tool permission registry mutex poisoned")
            .get(&tool.name)
            .map(|generator| generator(tool))
            .unwrap_or_else(|| format!("Tool operation: {}", tool.name))
    }

    /// Asynchronously requests approval for a tool invocation that can escape the sandbox boundary.
    #[allow(non_snake_case)]
    pub async fn checkSandboxEscapeApprovalAsync(
        &self,
        tool: &AITool,
        chatId: Option<String>,
    ) -> Result<ApprovalOutcome, PreferencesDataStoreError> {
        self.requestPermissionAsync(tool, chatId).await
    }

    /// Refreshes permission request state exposed to front-end observers.
    #[allow(non_snake_case)]
    pub fn refreshPermissionRequestState(&self) -> bool {
        false
    }

    /// Awaits one registered approval callback and applies its result to session state.
    #[allow(non_snake_case)]
    async fn requestPermissionAsync(
        &self,
        tool: &AITool,
        chatId: Option<String>,
    ) -> Result<ApprovalOutcome, PreferencesDataStoreError> {
        if self
            .sessionApprovedTools
            .lock()
            .expect("tool permission session approvals mutex poisoned")
            .contains(&tool.name)
        {
            return Ok(ApprovalOutcome::Approved);
        }

        let description = self.getOperationDescription(tool);
        let requester = self
            .asyncPermissionRequester
            .lock()
            .expect("tool async permission requester mutex poisoned")
            .clone();
        let result = match requester {
            Some(callback) => callback(tool.clone(), description, chatId).await,
            None => PermissionRequestResult::ERROR("Tool approval requester is not installed.".into()),
        };

        self.applyPermissionResult(tool, result)
    }

    /// Applies an approval decision to the current tool request and session state.
    #[allow(non_snake_case)]
    fn applyPermissionResult(
        &self,
        tool: &AITool,
        result: PermissionRequestResult,
    ) -> Result<ApprovalOutcome, PreferencesDataStoreError> {
        match result {
            PermissionRequestResult::ALLOW => Ok(ApprovalOutcome::Approved),
            PermissionRequestResult::DENY => Ok(ApprovalOutcome::Denied),
            PermissionRequestResult::ERROR(error) => Err(PreferencesDataStoreError::Message(
                format!("Tool approval failed: {error}"),
            )),
            PermissionRequestResult::ALLOW_SESSION => {
                self.sessionApprovedTools
                    .lock()
                    .expect("tool permission session approvals mutex poisoned")
                    .insert(tool.name.clone());
                Ok(ApprovalOutcome::Approved)
            }
            PermissionRequestResult::ALLOW_ALWAYS => {
                // Session approval is the floor. The caller persists the
                // remembered exact command for the current workspace when
                // the command is rememberable, and reports when it is not.
                self.sessionApprovedTools
                    .lock()
                    .expect("tool permission session approvals mutex poisoned")
                    .insert(tool.name.clone());
                Ok(ApprovalOutcome::ApprovedAlways)
            }
        }
    }
}

#[cfg(test)]
mod owner_tests {
    use super::*;

    /// Reuses the owning runtime's callbacks and session grants without sharing another identity's state.
    #[test]
    fn permission_handles_share_only_with_their_storage_owner() {
        let root = std::env::temp_dir().join(format!("operit-permission-owners-{}", uuid::Uuid::new_v4()));
        let first: Arc<dyn operit_host_api::RuntimeStorageHost> = Arc::new(
            operit_host_native_storage::NativeRuntimeStorageHost::new(root.join("first"), root.join("first-workspaces")),
        );
        let second: Arc<dyn operit_host_api::RuntimeStorageHost> = Arc::new(
            operit_host_native_storage::NativeRuntimeStorageHost::new(root.join("second"), root.join("second-workspaces")),
        );
        let firstSystem = ToolPermissionSystem::withStorage(first.clone());
        let firstAgain = ToolPermissionSystem::withStorage(first);
        let secondSystem = ToolPermissionSystem::withStorage(second);
        assert!(Arc::ptr_eq(&firstSystem.asyncPermissionRequester, &firstAgain.asyncPermissionRequester));
        firstSystem.sessionApprovedTools.lock().unwrap().insert("write_file".into());
        assert!(firstAgain.sessionApprovedTools.lock().unwrap().contains("write_file"));
        assert!(secondSystem.sessionApprovedTools.lock().unwrap().is_empty());
    }

    /// Per-tool overrides persist across storage owners, default to Ask,
    /// and survive one malformed entry without losing the rest.
    #[test]
    fn per_tool_overrides_round_trip_and_skip_malformed_entries() {
        let root = std::env::temp_dir().join(format!("operit-per-tool-permissions-{}", uuid::Uuid::new_v4()));
        let host: Arc<dyn operit_host_api::RuntimeStorageHost> = Arc::new(
            operit_host_native_storage::NativeRuntimeStorageHost::new(root.join("runtime"), root.join("workspaces")),
        );
        let system = ToolPermissionSystem::withStorage(host.clone());
        assert_eq!(system.getToolPermission("write_file".into()).unwrap(), ToolPermission::Ask);
        assert!(system.getToolPermissionOverrides().unwrap().is_empty());

        system.setToolPermission("write_file".into(), ToolPermission::Forbid).unwrap();
        system.setToolPermission("read_file".into(), ToolPermission::Allow).unwrap();
        system.setToolPermission("clock_probe:get_current_date".into(), ToolPermission::Ask).unwrap();
        assert!(system.setToolPermission("   ".into(), ToolPermission::Allow).is_err());
        let overrides = system.getToolPermissionOverrides().unwrap();
        assert_eq!(overrides.len(), 3);
        assert_eq!(overrides["write_file"], ToolPermission::Forbid);
        assert_eq!(overrides["read_file"], ToolPermission::Allow);
        assert_eq!(system.getToolPermission("write_file".into()).unwrap(), ToolPermission::Forbid);

        // A fresh storage host over the same directory reads the same policy.
        let cold_host: Arc<dyn operit_host_api::RuntimeStorageHost> = Arc::new(
            operit_host_native_storage::NativeRuntimeStorageHost::new(root.join("runtime"), root.join("workspaces")),
        );
        let cold = ToolPermissionSystem::withStorage(cold_host);
        assert_eq!(cold.getToolPermissionOverrides().unwrap(), overrides);

        // One malformed entry must not hide the valid overrides.
        system.dataStore.edit(|preferences| {
            preferences.set(&ToolPermissionSystem::TOOL_PERMISSION_OVERRIDES(), serde_json::json!({
                "write_file": "Forbid",
                "bogus_tool": "Maybe",
                "": "Allow",
                "read_file": 42,
            }));
        }).unwrap();
        let lenient = system.getToolPermissionOverrides().unwrap();
        assert_eq!(lenient.len(), 1);
        assert_eq!(lenient["write_file"], ToolPermission::Forbid);

        system.resetToolPermission("write_file".into()).unwrap();
        assert_eq!(system.getToolPermission("write_file".into()).unwrap(), ToolPermission::Ask);
        system.resetToolPermissionOverrides().unwrap();
        assert!(system.getToolPermissionOverrides().unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&root);
    }

    /// The built-in tool list is the canonical registry: non-empty, unique,
    /// and covering the file, terminal, and package tools settings lists.
    #[test]
    fn builtin_tool_names_cover_the_registered_tools() {
        let root = std::env::temp_dir().join(format!("operit-per-tool-names-{}", uuid::Uuid::new_v4()));
        let host: Arc<dyn operit_host_api::RuntimeStorageHost> = Arc::new(
            operit_host_native_storage::NativeRuntimeStorageHost::new(root.join("runtime"), root.join("workspaces")),
        );
        let names = ToolPermissionSystem::withStorage(host).listBuiltinToolNames();
        assert!(!names.is_empty());
        let unique: BTreeSet<&str> = names.iter().map(String::as_str).collect();
        assert_eq!(unique.len(), names.len());
        for expected in ["write_file", "read_file", "execute_cli_command", "use_package", "grep_code"] {
            assert!(names.iter().any(|name| name == expected), "{expected} missing from {names:?}");
        }
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Parses every accepted spelling of a per-tool permission.
    #[test]
    fn tool_permission_parses_serialized_and_uppercase_forms() {
        assert_eq!(ToolPermission::fromString("Allow"), Some(ToolPermission::Allow));
        assert_eq!(ToolPermission::fromString("ASK"), Some(ToolPermission::Ask));
        assert_eq!(ToolPermission::fromString("forbid"), Some(ToolPermission::Forbid));
        assert_eq!(ToolPermission::fromString("Maybe"), None);
        assert_eq!(ToolPermission::Allow.name(), "Allow");
        assert_eq!(ToolPermission::Ask.name(), "Ask");
        assert_eq!(ToolPermission::Forbid.name(), "Forbid");
    }
}

#[cfg(test)]
mod project_tools_trust_tests {
    use super::*;

    fn tool(name: &str, params: &[&str]) -> AITool {
        AITool {
            name: name.to_string(),
            parameters: params
                .iter()
                .map(|name| operit_tools::ToolExecutionManager::ToolParameter {
                    name: name.to_string(),
                    value: String::new(),
                })
                .collect(),
        }
    }

    /// The decision matrix matches the Dart copy and the settings text:
    /// ask about new and changed by default, trust everything and never
    /// run are absolute, ask about new only ignores later changes.
    #[test]
    fn trust_decision_matrix() {
        use ProjectToolTrustDecision::*;
        use ProjectToolsTrustMode::*;
        assert_eq!(decideProjectToolTrust(AskNewAndChanged, None, "t(a)"), Ask);
        assert_eq!(decideProjectToolTrust(AskNewAndChanged, Some("t(a)"), "t(a)"), Run);
        assert_eq!(decideProjectToolTrust(AskNewAndChanged, Some("t(a)"), "t(a,b)"), Ask);
        assert_eq!(decideProjectToolTrust(AskNewOnly, None, "t(a)"), Ask);
        assert_eq!(decideProjectToolTrust(AskNewOnly, Some("t(a)"), "t(a,b)"), Run);
        assert_eq!(decideProjectToolTrust(TrustEverything, None, "t(a)"), Run);
        assert_eq!(decideProjectToolTrust(NeverRun, Some("t(a)"), "t(a)"), Block);
        assert_eq!(ProjectToolsTrustMode::default(), AskNewAndChanged);
        assert_eq!(
            ProjectToolsTrustMode::fromSettingsName(Some("trustEverything")),
            TrustEverything
        );
        assert_eq!(
            ProjectToolsTrustMode::fromSettingsName(Some("bogus")),
            AskNewAndChanged
        );
        assert_eq!(ProjectToolsTrustMode::fromSettingsName(None), AskNewAndChanged);
    }

    /// Fingerprints are order independent and change with the parameter
    /// shape; built-in tools are never project tools.
    #[test]
    fn fingerprint_and_project_tool_classification() {
        assert_eq!(
            projectToolFingerprint(&tool("mcp_tool", &["b", "a", "a"])),
            "mcp_tool(a,b)"
        );
        assert_ne!(
            projectToolFingerprint(&tool("mcp_tool", &["a"])),
            projectToolFingerprint(&tool("mcp_tool", &["a", "b"]))
        );
        assert!(isProjectTool("mcp_tool"));
        assert!(!isProjectTool("read_file"));
        assert!(!isProjectTool("execute_cli_command"));
    }

    /// Trust settings read from system_settings_v1, per-workspace
    /// overrides win over the global mode, and recording an approved
    /// tool preserves every other setting.
    #[test]
    fn trust_settings_round_trip_through_system_settings() {
        let root = std::env::temp_dir().join(format!("operit-project-trust-{}", uuid::Uuid::new_v4()));
        let host: Arc<dyn operit_host_api::RuntimeStorageHost> = Arc::new(
            operit_host_native_storage::NativeRuntimeStorageHost::new(root.join("runtime"), root.join("workspaces")),
        );
        let system = ToolPermissionSystem::withStorage(host);
        // No settings yet: global default, nothing known.
        assert_eq!(system.projectToolsTrustMode(None), ProjectToolsTrustMode::AskNewAndChanged);
        assert_eq!(system.knownProjectToolFingerprint("mcp_tool"), None);

        system.extraSettingsStore.edit(|preferences| {
            preferences.set(&stringPreferencesKey("system_settings_v1"), serde_json::json!({
                "display": {"startScreen": "chat"},
                "workspaceDefaults": {
                    "trustMode": "askNewOnly",
                    "perWorkspaceTrust": {"ws-1": "neverRun"},
                },
            }));
        }).unwrap();
        assert_eq!(system.projectToolsTrustMode(None), ProjectToolsTrustMode::AskNewOnly);
        assert_eq!(system.projectToolsTrustMode(Some("ws-1")), ProjectToolsTrustMode::NeverRun);
        assert_eq!(system.projectToolsTrustMode(Some("ws-2")), ProjectToolsTrustMode::AskNewOnly);

        system.recordKnownProjectTool("mcp_tool", "mcp_tool(path)");
        assert_eq!(
            system.knownProjectToolFingerprint("mcp_tool").as_deref(),
            Some("mcp_tool(path)")
        );
        // Other settings and the trust mode survive the record write.
        assert_eq!(system.projectToolsTrustMode(None), ProjectToolsTrustMode::AskNewOnly);
        let root_value = system.extraSettingsStore.data().unwrap()
            .get(&stringPreferencesKey("system_settings_v1")).cloned().unwrap();
        assert_eq!(root_value["display"]["startScreen"], "chat");
        let _ = std::fs::remove_dir_all(&root);
    }
}

#[cfg(test)]
mod permission_mode_tests {
    use super::AiPermissionMode;
    use operit_tools::ToolExecutionManager::ToolEffect;

    #[test]
    fn disabled_mode_has_a_stable_value_and_rejects_every_effect() {
        assert_eq!(AiPermissionMode::fromString(Some("Disabled")).unwrap(), AiPermissionMode::Disabled);
        assert_eq!(AiPermissionMode::Disabled.name(), "Disabled");
        assert_eq!(serde_json::to_string(&AiPermissionMode::Disabled).unwrap(), "\"Disabled\"");
        assert!(!AiPermissionMode::Disabled.allowsEffect(ToolEffect::READ));
        assert!(!AiPermissionMode::Disabled.allowsEffect(ToolEffect::WRITE));
    }
}
