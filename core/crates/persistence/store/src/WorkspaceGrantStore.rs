//! Per-chat workspace grants and remembered shell permissions.
//!
//! Stored in extra_settings under `workspace_grants_v1`:
//! `{ "chats": { chatId: [ChatWorkspaceGrant] },
//!    "remembered": [RememberedShellPermission] }`.
//!
//! The chat row keeps `workspaceId` as the primary workspace for every
//! existing reader; grants add the secondary workspaces and the
//! read-only or edit access per workspace. Remembered permissions are
//! scoped to one workspace and match one exact command. Installs,
//! pushes, pull requests, and open-ended commands are refused here as
//! well as in the approval card, so no caller can save them.
#![allow(non_snake_case)]
use std::collections::BTreeMap;
use std::sync::Arc;

use operit_host_api::RuntimeStorageHost;
use operit_model::Workspace::{
    neverRememberReason, normalizeChatWorkspaceGrants, ChatWorkspaceGrant,
};
use serde::{Deserialize, Serialize};

use crate::PreferencesDataStore::{
    stringPreferencesKey, PreferencesDataStore, PreferencesDataStoreError,
};

/// Extra-settings key holding grants and remembered permissions.
pub const WORKSPACE_GRANTS_KEY: &str = "workspace_grants_v1";

/// One remembered exact shell command for one workspace.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct RememberedShellPermission {
    pub workspaceId: String,
    /// The exact command text, trimmed. Matching is exact, never a prefix.
    pub command: String,
    pub createdAt: i64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct WorkspaceGrantsState {
    #[serde(default)]
    chats: BTreeMap<String, Vec<ChatWorkspaceGrant>>,
    #[serde(default)]
    remembered: Vec<RememberedShellPermission>,
}

/// Reads and writes workspace grants and remembered shell permissions.
#[derive(Clone)]
pub struct WorkspaceGrantStore {
    dataStore: PreferencesDataStore,
}

impl WorkspaceGrantStore {
    pub fn new(storage: Arc<dyn RuntimeStorageHost>) -> Self {
        Self {
            dataStore: PreferencesDataStore::newWithStorage(
                storage,
                operit_util::RuntimeStorageLayout::EXTRA_SETTINGS_PREFERENCES_PATH,
            ),
        }
    }

    fn state(&self) -> Result<WorkspaceGrantsState, PreferencesDataStoreError> {
        let preferences = self.dataStore.data()?;
        Ok(preferences
            .get(&stringPreferencesKey(WORKSPACE_GRANTS_KEY))
            .and_then(|value| serde_json::from_value(value.clone()).ok())
            .unwrap_or_default())
    }

    fn save(&self, state: &WorkspaceGrantsState) -> Result<(), PreferencesDataStoreError> {
        let encoded = serde_json::to_value(state)
            .map_err(|error| PreferencesDataStoreError::Message(error.to_string()))?;
        self.dataStore.edit(|preferences| {
            preferences.set(&stringPreferencesKey(WORKSPACE_GRANTS_KEY), encoded);
        })
    }

    /// Grants stored for one chat, normalized. Empty when the chat has no
    /// stored grants; callers merge the chat row primary workspace.
    pub fn grantsForChat(
        &self,
        chatId: &str,
    ) -> Result<Vec<ChatWorkspaceGrant>, PreferencesDataStoreError> {
        Ok(normalizeChatWorkspaceGrants(
            self.state()?.chats.remove(chatId).unwrap_or_default(),
        ))
    }

    /// Replaces one chat grant list and returns the normalized result.
    /// An empty list removes the chat entry entirely.
    pub fn setGrantsForChat(
        &self,
        chatId: &str,
        grants: Vec<ChatWorkspaceGrant>,
    ) -> Result<Vec<ChatWorkspaceGrant>, PreferencesDataStoreError> {
        let normalized = normalizeChatWorkspaceGrants(grants);
        let mut state = self.state()?;
        if normalized.is_empty() {
            state.chats.remove(chatId);
        } else {
            state.chats.insert(chatId.to_string(), normalized.clone());
        }
        self.save(&state)?;
        Ok(normalized)
    }

    /// Drops every grant for one chat, used when the chat is deleted.
    pub fn clearGrantsForChat(&self, chatId: &str) -> Result<(), PreferencesDataStoreError> {
        let mut state = self.state()?;
        if state.chats.remove(chatId).is_some() {
            self.save(&state)?;
        }
        Ok(())
    }

    /// Remembered permissions, optionally limited to one workspace.
    pub fn rememberedPermissions(
        &self,
        workspaceId: Option<&str>,
    ) -> Result<Vec<RememberedShellPermission>, PreferencesDataStoreError> {
        Ok(self
            .state()?
            .remembered
            .into_iter()
            .filter(|entry| workspaceId.is_none_or(|id| entry.workspaceId == id))
            .collect())
    }

    /// Whether this exact command is remembered for this workspace.
    /// Never-remember commands never match, even if an old record exists.
    pub fn isRemembered(&self, workspaceId: &str, command: &str) -> bool {
        let command = command.trim();
        if neverRememberReason(command).is_some() {
            return false;
        }
        self.state()
            .map(|state| {
                state
                    .remembered
                    .iter()
                    .any(|entry| entry.workspaceId == workspaceId && entry.command == command)
            })
            .unwrap_or(false)
    }

    /// Saves one exact command for one workspace. Refuses installs,
    /// pushes, pull requests, and open-ended commands with the reason.
    pub fn remember(
        &self,
        workspaceId: &str,
        command: &str,
        createdAt: i64,
    ) -> Result<RememberedShellPermission, String> {
        let command = command.trim();
        if workspaceId.trim().is_empty() {
            return Err("Remembered permissions need a workspace".to_string());
        }
        if let Some(reason) = neverRememberReason(command) {
            return Err(format!(
                "This command cannot be remembered: {}",
                reason.explanation()
            ));
        }
        let entry = RememberedShellPermission {
            workspaceId: workspaceId.to_string(),
            command: command.to_string(),
            createdAt,
        };
        let mut state = self.state().map_err(|error| error.to_string())?;
        if !state
            .remembered
            .iter()
            .any(|existing| existing.workspaceId == entry.workspaceId && existing.command == entry.command)
        {
            state.remembered.push(entry.clone());
            self.save(&state).map_err(|error| error.to_string())?;
        }
        Ok(entry)
    }

    /// Revokes one remembered permission. Revoking asks again when
    /// approval is required; it cannot stop an action already approved.
    /// Returns whether an entry was removed.
    pub fn revoke(
        &self,
        workspaceId: &str,
        command: &str,
    ) -> Result<bool, PreferencesDataStoreError> {
        let command = command.trim();
        let mut state = self.state()?;
        let before = state.remembered.len();
        state
            .remembered
            .retain(|entry| !(entry.workspaceId == workspaceId && entry.command == command));
        let removed = state.remembered.len() != before;
        if removed {
            self.save(&state)?;
        }
        Ok(removed)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use operit_model::Workspace::WorkspaceAccess;

    fn store(name: &str) -> (WorkspaceGrantStore, std::path::PathBuf) {
        let root = std::env::temp_dir().join(format!("operit-workspace-grants-{name}-{}", uuid::Uuid::new_v4()));
        let host: Arc<dyn RuntimeStorageHost> = Arc::new(
            operit_host_native_storage::NativeRuntimeStorageHost::new(
                root.join("runtime"),
                root.join("workspaces"),
            ),
        );
        (WorkspaceGrantStore::new(host), root)
    }

    #[test]
    fn grantsRoundTripNormalizedAndClear() {
        let (store, root) = store("grants");
        let saved = store
            .setGrantsForChat(
                "chat-1",
                vec![
                    ChatWorkspaceGrant { workspaceId: "w1".into(), access: WorkspaceAccess::ReadOnly, primary: true },
                    ChatWorkspaceGrant { workspaceId: "w2".into(), access: WorkspaceAccess::ReadOnly, primary: false },
                ],
            )
            .unwrap();
        assert!(saved[0].primary);
        assert_eq!(saved[0].access, WorkspaceAccess::Edit);
        assert_eq!(store.grantsForChat("chat-1").unwrap(), saved);
        store.clearGrantsForChat("chat-1").unwrap();
        assert!(store.grantsForChat("chat-1").unwrap().is_empty());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn rememberedPermissionsAreExactScopedAndRevocable() {
        let (store, root) = store("remembered");
        store.remember("w1", "git status", 100).unwrap();
        assert!(store.isRemembered("w1", "git status"));
        assert!(store.isRemembered("w1", "  git status  "));
        assert!(!store.isRemembered("w1", "git status --short"));
        assert!(!store.isRemembered("w2", "git status"));
        assert!(store.remember("w1", "git push", 101).is_err());
        assert!(store.remember("w1", "apt install git", 101).is_err());
        assert!(store.remember("w1", "gh pr create", 101).is_err());
        assert!(store.remember("w1", "ls; rm x", 101).is_err());
        assert_eq!(store.rememberedPermissions(Some("w1")).unwrap().len(), 1);
        assert!(store.revoke("w1", "git status").unwrap());
        assert!(!store.isRemembered("w1", "git status"));
        assert!(!store.revoke("w1", "git status").unwrap());
        let _ = std::fs::remove_dir_all(root);
    }
}
