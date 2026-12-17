use std::sync::Arc;

use operit_host_api::RuntimeStorageHost;
use operit_store::ExtensionStore::ExtensionStore;
use serde_json::json;

const CHARACTERS: &str = "com.operit.character_cards";
const CODING: &str = "com.operit.coding_suite";

/// Seeds the requested environment after onboarding only when the installation has no package state.
pub(crate) fn initialize(storage: Arc<dyn RuntimeStorageHost>) -> Result<(), String> {
    let store = ExtensionStore::new(storage.clone());
    if !store.records("package")?.is_empty() {
        return Ok(());
    }
    for path in [
        operit_util::RuntimeStorageLayout::PACKAGE_MANAGER_PREFERENCES_PATH,
    ] {
        if storage.exists(path).map_err(|error| error.to_string())? {
            return Ok(());
        }
    }
    let onboarding = super::OnboardingPreferences::OnboardingPreferences::store(storage.clone());
    if onboarding
        .data()
        .map_err(|error| error.to_string())?
        .get(&operit_store::PreferencesDataStore::stringPreferencesKey(
            "ai_setup_guide_seen",
        ))
        .and_then(serde_json::Value::as_bool)
        != Some(true)
    {
        return Ok(());
    }
    // Coding Suite and Characters stay both enabled. They are independent
    // packages with no proven conflict, so first-run seeding enables both
    // instead of selecting one environment over the other.
    setEnabled(&store, CHARACTERS)?;
    setEnabled(&store, CODING)
}

/// Activates imported characters without changing the Coding Suite state.
/// An explicit user disable of Coding Suite survives a character import.
pub(crate) fn enableImportedCharacters(storage: Arc<dyn RuntimeStorageHost>) -> Result<(), String> {
    setEnabled(&ExtensionStore::new(storage), CHARACTERS)
}

/// Persists an explicit enabled flag while retaining installation ownership and child settings.
fn setEnabled(store: &ExtensionStore, id: &str) -> Result<(), String> {
    let records = store.activeRecords("package")?;
    let mut settings = match records.iter().find(|record| record.id == id) {
        Some(record) => record.settings.clone(),
        None => {
            store.registerDevice("package", id, "", json!({
                "builtin": true, "members": [id], "enabledNames": [], "disabledNames": [],
                "subpackageStates": {}, "order": 0,
                "installationId": uuid::Uuid::new_v4().simple().to_string(),
            }))?;
            store.record("package", id)?.settings
        }
    };
    for (field, active) in [("enabledNames", true), ("disabledNames", false)] {
        let mut names: Vec<String> = serde_json::from_value(settings[field].clone())
            .map_err(|error| error.to_string())?;
        names.retain(|name| name != id);
        if active {
            names.push(id.to_string());
        }
        settings[field] = json!(names);
    }
    store.setSettings("package", id, settings)
}
