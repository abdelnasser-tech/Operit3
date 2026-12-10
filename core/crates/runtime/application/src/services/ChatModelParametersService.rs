use crate::data::preferences::ModelConfigManager::ModelConfigManager;
use crate::services::ChatModelBindingService::ChatModelBindingService;
use operit_model::ModelParameter::ModelParameter;
use operit_model::PluginExtensionTarget::PluginExtensionTarget;
use operit_model::StandardModelParameters::StandardModelParameters;
use operit_store::repository::ChatHistoryManager::ChatHistoryManager;
use serde_json::Value;

/// Owns per-chat model-parameter overrides in the synchronized SQL chat record.
///
/// An override stores only the entries that differ from the chat model's own
/// parameters, so a later change to the model still flows through to the chat.
/// Absence means the chat inherits the model-level parameters unchanged.
pub(crate) struct ChatModelParametersService;

/// Keeps per-chat parameter overrides separate from model selection and plugin configuration.
const OWNER: &str = "host.chat.model.parameters";

impl ChatModelParametersService {
    /// Reads the saved override delta for a chat. A value that no longer parses
    /// is treated as absent so a corrupt override can never block sending.
    pub(crate) fn read(
        history: &ChatHistoryManager,
        chat_id: &str,
    ) -> Result<Option<Vec<ModelParameter<Value>>>, String> {
        let target = PluginExtensionTarget::Chat {
            chatId: chat_id.into(),
        };
        let Some(value) = history
            .readPluginExtension(OWNER, &target)
            .map_err(|error| error.to_string())?
        else {
            return Ok(None);
        };
        // The extension store only accepts JSON objects, so the delta list
        // is wrapped under "parameters".
        match value {
            Value::Object(mut object) => match object.remove("parameters") {
                Some(parameters) => {
                    match serde_json::from_value::<Vec<ModelParameter<Value>>>(parameters) {
                        Ok(parameters) => Ok(Some(
                            StandardModelParameters::normalize_parameters(&parameters),
                        )),
                        Err(_) => Ok(None),
                    }
                }
                None => Ok(None),
            },
            _ => Ok(None),
        }
    }

    /// Writes only the entries that differ from the chat model's parameters,
    /// or clears the override when nothing differs.
    pub(crate) fn write(
        history: &ChatHistoryManager,
        models: &ModelConfigManager,
        chat_id: &str,
        parameters: Vec<ModelParameter<Value>>,
    ) -> Result<(), String> {
        let target = PluginExtensionTarget::Chat {
            chatId: chat_id.into(),
        };
        let normalized = StandardModelParameters::normalize_parameters(&parameters);
        let binding = ChatModelBindingService::resolve(history, chat_id)?;
        let model_parameters = models
            .getModelParametersForModel(&binding.providerId, &binding.modelId)
            .map_err(|error| error.to_string())?;
        let delta: Vec<ModelParameter<Value>> = normalized
            .into_iter()
            .filter(|parameter| {
                model_parameters
                    .iter()
                    .find(|model_parameter| model_parameter.id == parameter.id)
                    .is_none_or(|model_parameter| {
                        model_parameter.isEnabled != parameter.isEnabled
                            || model_parameter.currentValue != parameter.currentValue
                    })
            })
            .collect();
        if delta.is_empty() {
            return history
                .deletePluginExtension(OWNER, &target)
                .map(|_| ())
                .map_err(|error| error.to_string());
        }
        let value = serde_json::json!({"parameters": delta});
        history
            .writePluginExtension(OWNER, &target, value)
            .map_err(|error| error.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use operit_host_native_storage::NativeRuntimeStorageHost;
    use operit_store::RuntimeStorePaths::RuntimeStorePaths;
    use std::sync::Arc;

    fn setup() -> (std::path::PathBuf, Arc<NativeRuntimeStorageHost>, ChatHistoryManager) {
        operit_host_api::HostManager::setDefaultHostRuntimeTaskSchedulerHost(Arc::new(
            operit_host_native_scheduler::NativeHostRuntimeTaskSchedulerHost::new(),
        ));
        let root =
            std::env::temp_dir().join(format!("chat-model-parameters-{}", uuid::Uuid::new_v4()));
        let storage = Arc::new(NativeRuntimeStorageHost::new(
            root.join("runtime"),
            root.join("workspaces"),
        ));
        let history = ChatHistoryManager::getInstanceWithStorage(
            storage.clone(),
            storage.clone(),
            RuntimeStorePaths::default(),
        )
        .unwrap();
        (root, storage, history)
    }

    fn temperature(value: serde_json::Value, enabled: bool) -> ModelParameter<Value> {
        let definition = StandardModelParameters::definition_for("temperature").unwrap();
        ModelParameter {
            id: definition.id.to_string(),
            name: definition.name.to_string(),
            apiName: definition.apiName.to_string(),
            description: definition.description.to_string(),
            defaultValue: definition.defaultValue.clone(),
            currentValue: value,
            isEnabled: enabled,
            valueType: definition.valueType.clone(),
            minValue: definition.minValue.clone(),
            maxValue: definition.maxValue.clone(),
            category: definition.category.clone(),
            isCustom: false,
        }
    }

    /// A chat without an override reads back empty, and saving parameters that
    /// match the model stores nothing.
    #[test]
    fn empty_override_and_matching_values_store_nothing() {
        let (root, storage, history) = setup();
        let models = ModelConfigManager::withStorage(storage.clone());
        let draft = history
            .newChatDraft("Override test".into(), Default::default(), None, None)
            .unwrap();
        let chat = history.commitChatDraft(draft, None).unwrap();

        assert_eq!(
            ChatModelParametersService::read(&history, &chat.id).unwrap(),
            None
        );

        // The default DeepSeek model ships with no stored parameters, so the
        // ensured model-level temperature is disabled at 1.0; saving the same
        // disabled value is not an override.
        ChatModelParametersService::write(
            &history,
            &models,
            &chat.id,
            vec![temperature(serde_json::json!(1.0), false)],
        )
        .unwrap();
        assert_eq!(
            ChatModelParametersService::read(&history, &chat.id).unwrap(),
            None
        );
        let target = PluginExtensionTarget::Chat {
            chatId: chat.id.clone(),
        };
        assert_eq!(
            history.readPluginExtension(OWNER, &target).unwrap(),
            None
        );
        let _ = std::fs::remove_dir_all(root);
    }

    /// Saving a value that differs from the model stores only that entry, and
    /// saving the model value again clears the override.
    #[test]
    fn differing_value_stores_delta_and_matching_value_clears_it() {
        use crate::data::preferences::FunctionalConfigManager::FunctionalConfigManager;
        use operit_model::FunctionType::FunctionType;

        let (root, storage, history) = setup();
        let draft = history
            .newChatDraft("Delta test".into(), Default::default(), None, None)
            .unwrap();
        let chat = history.commitChatDraft(draft, None).unwrap();
        let models = ModelConfigManager::withStorage(storage.clone());

        // Bind chat to the default DeepSeek model so the override delta is
        // computed against a real model profile.
        FunctionalConfigManager::withStorage(storage.clone())
            .setModelForFunction(
                FunctionType::CHAT,
                ModelConfigManager::DEFAULT_PROVIDER_ID.to_string(),
                operit_model::ModelConfigData::ModelConfigDefaults::DEFAULT_MODEL_ID
                    .to_string(),
            )
            .unwrap();

        ChatModelParametersService::write(
            &history,
            &models,
            &chat.id,
            vec![temperature(serde_json::json!(0.2), true)],
        )
        .unwrap();
        let saved = ChatModelParametersService::read(&history, &chat.id)
            .unwrap()
            .unwrap();
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].id, "temperature");
        assert_eq!(saved[0].currentValue, serde_json::json!(0.2));
        assert!(saved[0].isEnabled);

        ChatModelParametersService::write(
            &history,
            &models,
            &chat.id,
            vec![temperature(serde_json::json!(1.0), false)],
        )
        .unwrap();
        assert_eq!(
            ChatModelParametersService::read(&history, &chat.id).unwrap(),
            None
        );
        let _ = std::fs::remove_dir_all(root);
    }

    /// A stored override that no longer parses reads back as absent.
    #[test]
    fn unparsable_override_reads_as_absent() {
        let (root, storage, history) = setup();
        let draft = history
            .newChatDraft("Corrupt test".into(), Default::default(), None, None)
            .unwrap();
        let chat = history.commitChatDraft(draft, None).unwrap();
        let target = PluginExtensionTarget::Chat {
            chatId: chat.id.clone(),
        };
        history
            .writePluginExtension(OWNER, &target, serde_json::json!({"not": "a list"}))
            .unwrap();
        assert_eq!(
            ChatModelParametersService::read(&history, &chat.id).unwrap(),
            None
        );
        let _ = std::fs::remove_dir_all(root);
    }
}
