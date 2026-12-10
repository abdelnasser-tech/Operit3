use serde_json::json;

use super::ModelParameter::{ModelParameter, ParameterCategory, ParameterValueType};

#[derive(Clone, Debug, PartialEq)]
pub struct ParameterDefinition {
    pub id: &'static str,
    pub name: &'static str,
    pub apiName: &'static str,
    pub description: &'static str,
    pub defaultValue: serde_json::Value,
    pub valueType: ParameterValueType,
    pub category: ParameterCategory,
    pub minValue: Option<serde_json::Value>,
    pub maxValue: Option<serde_json::Value>,
}

pub struct StandardModelParameters;

impl StandardModelParameters {
    pub const DEFAULT_MAX_TOKENS: i32 = 4096;
    pub const DEFAULT_TEMPERATURE: f32 = 1.0;
    pub const DEFAULT_TOP_P: f32 = 1.0;
    pub const DEFAULT_TOP_K: i32 = 0;
    pub const DEFAULT_PRESENCE_PENALTY: f32 = 0.0;
    pub const DEFAULT_FREQUENCY_PENALTY: f32 = 0.0;
    pub const DEFAULT_REPETITION_PENALTY: f32 = 1.0;
    pub const DEFAULT_SEED: i64 = 0;
    /// OpenAI-compatible chat APIs accept at most four stop sequences.
    pub const MAX_STOP_SEQUENCES: usize = 4;
    pub const MAX_SEED: i64 = 2_147_483_647;

    pub fn DEFINITIONS() -> Vec<ParameterDefinition> {
        vec![
            ParameterDefinition {
                id: "max_tokens",
                name: "Max tokens",
                apiName: "max_tokens",
                description: "Maximum number of tokens to generate in one response",
                defaultValue: json!(Self::DEFAULT_MAX_TOKENS),
                valueType: ParameterValueType::INT,
                category: ParameterCategory::GENERATION,
                minValue: Some(json!(1)),
                maxValue: None,
            },
            ParameterDefinition {
                id: "temperature",
                name: "Temperature",
                apiName: "temperature",
                description: "Controls randomness: lower is more deterministic, higher is more random",
                defaultValue: json!(Self::DEFAULT_TEMPERATURE),
                valueType: ParameterValueType::FLOAT,
                category: ParameterCategory::CREATIVITY,
                minValue: Some(json!(0.0)),
                maxValue: Some(json!(2.0)),
            },
            ParameterDefinition {
                id: "top_p",
                name: "Top-p sampling",
                apiName: "top_p",
                description: "Alternative to temperature: consider only tokens within cumulative probability top-p",
                defaultValue: json!(Self::DEFAULT_TOP_P),
                valueType: ParameterValueType::FLOAT,
                category: ParameterCategory::CREATIVITY,
                minValue: Some(json!(0.0)),
                maxValue: Some(json!(1.0)),
            },
            ParameterDefinition {
                id: "top_k",
                name: "Top-k sampling",
                apiName: "top_k",
                description: "Consider only the top-k tokens by probability. 0 disables",
                defaultValue: json!(Self::DEFAULT_TOP_K),
                valueType: ParameterValueType::INT,
                category: ParameterCategory::CREATIVITY,
                minValue: Some(json!(0)),
                maxValue: Some(json!(100)),
            },
            ParameterDefinition {
                id: "presence_penalty",
                name: "Presence penalty",
                apiName: "presence_penalty",
                description: "Encourages new topics: higher values reduce repetition of existing tokens",
                defaultValue: json!(Self::DEFAULT_PRESENCE_PENALTY),
                valueType: ParameterValueType::FLOAT,
                category: ParameterCategory::REPETITION,
                minValue: Some(json!(-2.0)),
                maxValue: Some(json!(2.0)),
            },
            ParameterDefinition {
                id: "frequency_penalty",
                name: "Frequency penalty",
                apiName: "frequency_penalty",
                description: "Reduces repetition: higher values penalize tokens based on frequency",
                defaultValue: json!(Self::DEFAULT_FREQUENCY_PENALTY),
                valueType: ParameterValueType::FLOAT,
                category: ParameterCategory::REPETITION,
                minValue: Some(json!(-2.0)),
                maxValue: Some(json!(2.0)),
            },
            ParameterDefinition {
                id: "repetition_penalty",
                name: "Repetition penalty",
                apiName: "repetition_penalty",
                description: "Further reduces repetition: 1.0 means no penalty; values > 1.0 discourage repetition",
                defaultValue: json!(Self::DEFAULT_REPETITION_PENALTY),
                valueType: ParameterValueType::FLOAT,
                category: ParameterCategory::REPETITION,
                minValue: Some(json!(0.0)),
                maxValue: Some(json!(2.0)),
            },
            ParameterDefinition {
                id: "stop",
                name: "Stop sequences",
                apiName: "stop",
                description: "Stop generating when any of these sequences appears, up to 4 sequences",
                defaultValue: json!([]),
                valueType: ParameterValueType::OBJECT,
                category: ParameterCategory::GENERATION,
                minValue: None,
                maxValue: None,
            },
            ParameterDefinition {
                id: "seed",
                name: "Seed",
                apiName: "seed",
                description: "Fixed seed for reproducible sampling. 0 means no fixed seed is requested",
                defaultValue: json!(Self::DEFAULT_SEED),
                valueType: ParameterValueType::INT,
                category: ParameterCategory::GENERATION,
                minValue: Some(json!(0)),
                maxValue: Some(json!(Self::MAX_SEED)),
            },
        ]
    }

    /// Returns the definition for one parameter id, if it is a standard parameter.
    pub fn definition_for(id: &str) -> Option<ParameterDefinition> {
        Self::DEFINITIONS()
            .into_iter()
            .find(|definition| definition.id == id)
    }

    /// Whether this id is a standard parameter with a known definition.
    pub fn is_standard_id(id: &str) -> bool {
        Self::definition_for(id).is_some()
    }

    /// Builds one standard parameter at its default value, disabled until the user turns it on.
    /// Parameters start disabled so a model that was never configured keeps the provider's
    /// own defaults instead of silently gaining a 4096-token cap or a fixed temperature.
    pub fn default_parameter(definition: &ParameterDefinition) -> ModelParameter<serde_json::Value> {
        ModelParameter {
            id: definition.id.to_string(),
            name: definition.name.to_string(),
            apiName: definition.apiName.to_string(),
            description: definition.description.to_string(),
            defaultValue: definition.defaultValue.clone(),
            currentValue: definition.defaultValue.clone(),
            isEnabled: false,
            valueType: definition.valueType.clone(),
            minValue: definition.minValue.clone(),
            maxValue: definition.maxValue.clone(),
            category: definition.category.clone(),
            isCustom: false,
        }
    }

    /// Every standard parameter at its default value, disabled.
    pub fn default_parameters() -> Vec<ModelParameter<serde_json::Value>> {
        Self::DEFINITIONS()
            .iter()
            .map(Self::default_parameter)
            .collect()
    }

    /// Validates and repairs stored parameters: drops entries without an id or API name,
    /// coerces values to their declared type, clamps numbers into their definition range,
    /// and normalizes stop sequences to a list of at most [`Self::MAX_STOP_SEQUENCES`] strings.
    /// Custom parameters keep their values; only their declared numeric range is enforced.
    pub fn normalize_parameters(
        parameters: &[ModelParameter<serde_json::Value>],
    ) -> Vec<ModelParameter<serde_json::Value>> {
        let mut normalized = Vec::with_capacity(parameters.len());
        for parameter in parameters {
            if parameter.id.trim().is_empty() || parameter.apiName.trim().is_empty() {
                continue;
            }
            let mut parameter = parameter.clone();
            if let Some(definition) = Self::definition_for(&parameter.id) {
                parameter.name = definition.name.to_string();
                parameter.apiName = definition.apiName.to_string();
                parameter.description = definition.description.to_string();
                parameter.defaultValue = definition.defaultValue.clone();
                parameter.valueType = definition.valueType.clone();
                parameter.minValue = definition.minValue.clone();
                parameter.maxValue = definition.maxValue.clone();
                parameter.category = definition.category.clone();
                parameter.isCustom = false;
                parameter.currentValue =
                    Self::coerce_value(&parameter.currentValue, &definition);
                parameter.currentValue = Self::clamp_value(
                    &parameter.currentValue,
                    &parameter.valueType,
                    parameter.minValue.as_ref(),
                    parameter.maxValue.as_ref(),
                    &parameter.defaultValue,
                );
            } else if parameter.valueType == ParameterValueType::OBJECT {
                // Custom object parameters keep their raw value; providers parse
                // JSON strings at request time, so normalization must not drop them.
            } else {
                parameter.currentValue = Self::coerce_value(
                    &parameter.currentValue,
                    &ParameterDefinition {
                        id: "",
                        name: "",
                        apiName: "",
                        description: "",
                        defaultValue: parameter.defaultValue.clone(),
                        valueType: parameter.valueType.clone(),
                        category: parameter.category.clone(),
                        minValue: parameter.minValue.clone(),
                        maxValue: parameter.maxValue.clone(),
                    },
                );
            }
            if parameter.valueType == ParameterValueType::INT
                || parameter.valueType == ParameterValueType::FLOAT
            {
                parameter.currentValue = Self::clamp_value(
                    &parameter.currentValue,
                    &parameter.valueType,
                    parameter.minValue.as_ref(),
                    parameter.maxValue.as_ref(),
                    &parameter.defaultValue,
                );
            }
            normalized.push(parameter);
        }
        normalized
    }

    /// Fills every standard parameter missing from a stored list with its disabled default,
    /// keeping stored values (normalized) for the rest. Custom parameters keep their order
    /// after the standard ones.
    pub fn ensure_standard_parameters(
        parameters: &[ModelParameter<serde_json::Value>],
    ) -> Vec<ModelParameter<serde_json::Value>> {
        let normalized = Self::normalize_parameters(parameters);
        let mut ensured: Vec<ModelParameter<serde_json::Value>> = Vec::new();
        for definition in Self::DEFINITIONS() {
            match normalized
                .iter()
                .find(|parameter| parameter.id == definition.id)
            {
                Some(parameter) => ensured.push(parameter.clone()),
                None => ensured.push(Self::default_parameter(&definition)),
            }
        }
        for parameter in normalized {
            if !Self::is_standard_id(&parameter.id) {
                ensured.push(parameter);
            }
        }
        ensured
    }

    /// Layers per-chat overrides over model-level parameters: an override entry replaces
    /// the entry with the same id, entries that only exist in the override are appended,
    /// and the result is normalized so the request path never sees an out-of-range value.
    pub fn merge_parameters(
        base: &[ModelParameter<serde_json::Value>],
        overrides: &[ModelParameter<serde_json::Value>],
    ) -> Vec<ModelParameter<serde_json::Value>> {
        let mut merged = Self::normalize_parameters(base);
        for override_parameter in Self::normalize_parameters(overrides) {
            match merged
                .iter()
                .position(|parameter| parameter.id == override_parameter.id)
            {
                Some(index) => merged[index] = override_parameter,
                None => merged.push(override_parameter),
            }
        }
        merged
    }

    fn coerce_value(
        value: &serde_json::Value,
        definition: &ParameterDefinition,
    ) -> serde_json::Value {
        match definition.valueType {
            ParameterValueType::INT => {
                if let Some(number) = value.as_i64() {
                    return json!(number);
                }
                if let Some(number) = value.as_f64() {
                    if number.is_finite() && number.fract() == 0.0 {
                        return json!(number as i64);
                    }
                }
                if let Some(text) = value.as_str() {
                    if let Ok(number) = text.trim().parse::<i64>() {
                        return json!(number);
                    }
                }
                definition.defaultValue.clone()
            }
            ParameterValueType::FLOAT => {
                if let Some(number) = value.as_f64() {
                    if number.is_finite() {
                        return json!(number);
                    }
                }
                if let Some(text) = value.as_str() {
                    if let Ok(number) = text.trim().parse::<f64>() {
                        if number.is_finite() {
                            return json!(number);
                        }
                    }
                }
                definition.defaultValue.clone()
            }
            ParameterValueType::STRING => match value.as_str() {
                Some(text) => json!(text),
                None => definition.defaultValue.clone(),
            },
            ParameterValueType::BOOLEAN => match value.as_bool() {
                Some(flag) => json!(flag),
                None => definition.defaultValue.clone(),
            },
            ParameterValueType::OBJECT => {
                if definition.id == "stop" {
                    return Self::coerce_stop_sequences(value);
                }
                if value.is_object() || value.is_array() {
                    return value.clone();
                }
                if let Some(raw) = value.as_str() {
                    let trimmed = raw.trim();
                    if trimmed.starts_with('{') || trimmed.starts_with('[') {
                        if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(trimmed)
                        {
                            return parsed;
                        }
                    }
                }
                definition.defaultValue.clone()
            }
        }
    }

    fn coerce_stop_sequences(value: &serde_json::Value) -> serde_json::Value {
        let mut sequences: Vec<serde_json::Value> = Vec::new();
        match value {
            serde_json::Value::Array(items) => {
                for item in items {
                    if let Some(text) = item.as_str() {
                        let text = text.trim();
                        if !text.is_empty() {
                            sequences.push(json!(text));
                        }
                    }
                    if sequences.len() >= Self::MAX_STOP_SEQUENCES {
                        break;
                    }
                }
            }
            serde_json::Value::String(text) => {
                let text = text.trim();
                if !text.is_empty() {
                    sequences.push(json!(text));
                }
            }
            _ => {}
        }
        json!(sequences)
    }

    fn clamp_value(
        value: &serde_json::Value,
        value_type: &ParameterValueType,
        min_value: Option<&serde_json::Value>,
        max_value: Option<&serde_json::Value>,
        default_value: &serde_json::Value,
    ) -> serde_json::Value {
        let (Some(number), Some(min), Some(max)) = (
            value.as_f64(),
            min_value.and_then(serde_json::Value::as_f64),
            max_value.and_then(serde_json::Value::as_f64),
        ) else {
            if let (Some(number), Some(min), None) =
                (value.as_f64(), min_value.and_then(serde_json::Value::as_f64), max_value)
            {
                let clamped = number.max(min);
                return Self::number_as(value_type, clamped, default_value);
            }
            if let (Some(number), None, Some(max)) =
                (value.as_f64(), min_value, max_value.and_then(serde_json::Value::as_f64))
            {
                let clamped = number.min(max);
                return Self::number_as(value_type, clamped, default_value);
            }
            return value.clone();
        };
        if !number.is_finite() {
            return default_value.clone();
        }
        Self::number_as(value_type, number.clamp(min, max), default_value)
    }

    fn number_as(
        value_type: &ParameterValueType,
        number: f64,
        default_value: &serde_json::Value,
    ) -> serde_json::Value {
        match value_type {
            ParameterValueType::INT => {
                if number.is_finite() {
                    json!(number as i64)
                } else {
                    default_value.clone()
                }
            }
            ParameterValueType::FLOAT => {
                if number.is_finite() {
                    json!(number)
                } else {
                    default_value.clone()
                }
            }
            _ => default_value.clone(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn parameter(id: &str, value: serde_json::Value) -> ModelParameter<serde_json::Value> {
        let definition = StandardModelParameters::definition_for(id).unwrap();
        ModelParameter {
            id: definition.id.to_string(),
            name: definition.name.to_string(),
            apiName: definition.apiName.to_string(),
            description: definition.description.to_string(),
            defaultValue: definition.defaultValue.clone(),
            currentValue: value,
            isEnabled: true,
            valueType: definition.valueType.clone(),
            minValue: definition.minValue.clone(),
            maxValue: definition.maxValue.clone(),
            category: definition.category.clone(),
            isCustom: false,
        }
    }

    fn custom_parameter() -> ModelParameter<serde_json::Value> {
        ModelParameter {
            id: "logit_bias".to_string(),
            name: "Logit bias".to_string(),
            apiName: "logit_bias".to_string(),
            description: String::new(),
            defaultValue: json!({}),
            currentValue: json!({"123": -5}),
            isEnabled: true,
            valueType: ParameterValueType::OBJECT,
            minValue: None,
            maxValue: None,
            category: ParameterCategory::OTHER,
            isCustom: true,
        }
    }

    #[test]
    fn defaults_cover_every_standard_parameter_disabled() {
        let defaults = StandardModelParameters::default_parameters();
        let ids: Vec<&str> = defaults.iter().map(|parameter| parameter.id.as_str()).collect();
        assert_eq!(
            ids,
            vec![
                "max_tokens",
                "temperature",
                "top_p",
                "top_k",
                "presence_penalty",
                "frequency_penalty",
                "repetition_penalty",
                "stop",
                "seed",
            ]
        );
        assert!(defaults.iter().all(|parameter| !parameter.isEnabled));
        assert_eq!(defaults[1].currentValue, json!(1.0));
        assert_eq!(defaults[0].currentValue, json!(4096));
        assert_eq!(defaults[7].currentValue, json!([]));
        assert_eq!(defaults[8].currentValue, json!(0));
    }

    #[test]
    fn normalize_clamps_numbers_into_definition_ranges() {
        let normalized = StandardModelParameters::normalize_parameters(&[
            parameter("temperature", json!(5.0)),
            parameter("top_p", json!(-0.5)),
            parameter("max_tokens", json!(0)),
            parameter("top_k", json!(250)),
            parameter("presence_penalty", json!(-3.0)),
            parameter("seed", json!(-1)),
        ]);
        assert_eq!(normalized[0].currentValue, json!(2.0));
        assert_eq!(normalized[1].currentValue, json!(0.0));
        assert_eq!(normalized[2].currentValue, json!(1));
        assert_eq!(normalized[3].currentValue, json!(100));
        assert_eq!(normalized[4].currentValue, json!(-2.0));
        assert_eq!(normalized[5].currentValue, json!(0));
    }

    #[test]
    fn normalize_repairs_wrong_types_and_drops_invalid_entries() {
        let mut wrong_type = parameter("temperature", json!("0.7"));
        wrong_type.currentValue = json!("0.7");
        let mut no_id = parameter("temperature", json!(0.5));
        no_id.id = String::new();
        let mut no_api = parameter("temperature", json!(0.5));
        no_api.apiName = String::new();
        let normalized = StandardModelParameters::normalize_parameters(&[
            wrong_type,
            parameter("top_p", json!(1)),
            no_id,
            no_api,
            custom_parameter(),
        ]);
        assert_eq!(normalized.len(), 3);
        assert_eq!(normalized[0].currentValue, json!(0.7));
        assert_eq!(normalized[1].currentValue, json!(1.0));
        assert_eq!(normalized[2].currentValue, json!({"123": -5}));
    }

    #[test]
    fn normalize_stop_sequences_keeps_at_most_four_strings() {
        let from_array = parameter("stop", json!(["a", "", "b", 7, "c", "d", "e"]));
        let from_string = parameter("stop", json!("END"));
        let normalized =
            StandardModelParameters::normalize_parameters(&[from_array, from_string]);
        assert_eq!(normalized[0].currentValue, json!(["a", "b", "c", "d"]));
        assert_eq!(normalized[1].currentValue, json!(["END"]));
    }

    #[test]
    fn ensure_fills_missing_standard_parameters_with_disabled_defaults() {
        let ensured = StandardModelParameters::ensure_standard_parameters(&[
            parameter("temperature", json!(0.3)),
            custom_parameter(),
        ]);
        assert_eq!(ensured.len(), 10);
        assert_eq!(ensured[1].currentValue, json!(0.3));
        assert!(ensured[1].isEnabled);
        assert!(
            ensured
                .iter()
                .filter(|p| p.id != "temperature" && p.id != "logit_bias")
                .all(|p| !p.isEnabled)
        );
        assert_eq!(ensured[9].id, "logit_bias");
        assert!(ensured[9].isEnabled);
    }

    #[test]
    fn merge_overrides_replace_by_id_and_append_new_entries() {
        let base = StandardModelParameters::ensure_standard_parameters(&[]);
        let merged = StandardModelParameters::merge_parameters(
            &base,
            &[parameter("temperature", json!(0.2)), custom_parameter()],
        );
        assert_eq!(merged.len(), 10);
        let temperature = merged.iter().find(|p| p.id == "temperature").unwrap();
        assert_eq!(temperature.currentValue, json!(0.2));
        assert!(temperature.isEnabled);
        assert!(merged.iter().find(|p| p.id == "logit_bias").is_some());
    }

    #[test]
    fn merge_with_disabled_override_turns_the_parameter_off() {
        let mut enabled = parameter("temperature", json!(0.2));
        enabled.isEnabled = true;
        let mut disabled = parameter("temperature", json!(0.2));
        disabled.isEnabled = false;
        let merged = StandardModelParameters::merge_parameters(&[enabled], &[disabled]);
        assert_eq!(merged.len(), 1);
        assert!(!merged[0].isEnabled);
    }
}
