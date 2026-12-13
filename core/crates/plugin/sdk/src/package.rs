use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Debug, Default, Serialize)]
/// Localized text value accepted from package manifests.
pub struct LocalizedText {
    pub values: HashMap<String, String>,
}

impl<'de> Deserialize<'de> for LocalizedText {
    /// Deserializes plain strings and legacy or wrapped locale maps.
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        let value = Value::deserialize(deserializer)?;
        if let Some(text) = value.as_str() {
            return Ok(LocalizedText {
                values: HashMap::from([("default".to_string(), text.to_string())]),
            });
        }
        if let Some(object) = value.as_object() {
            let source = object
                .get("values")
                .and_then(Value::as_object)
                .unwrap_or(object);
            let values = source
                .iter()
                .filter_map(|(key, value)| {
                    value.as_str().map(|text| (key.clone(), text.to_string()))
                })
                .collect::<HashMap<_, _>>();
            return Ok(LocalizedText { values });
        }
        Ok(LocalizedText::default())
    }
}

impl LocalizedText {
    /// Resolves localized text for the English-only build.
    ///
    /// The `useEnglish` flag is kept for call-site compatibility, but a
    /// false value used to mean Chinese, so any non-English app locale
    /// (for example French) showed Chinese plugin names, descriptions,
    /// and tool prompts. English always wins when present, then the
    /// manifest default, then any non-Chinese value. A Chinese-only
    /// value is still returned rather than blanking the entry, so
    /// market and extension lists never hide a plugin for its language.
    pub fn resolve(&self, _useEnglish: bool) -> String {
        if let Some(text) = self
            .values
            .get("en")
            .filter(|text| !text.trim().is_empty())
        {
            return text.clone();
        }
        if let Some(text) = self
            .values
            .get("default")
            .filter(|text| !text.trim().is_empty())
        {
            return text.clone();
        }
        let mut keys: Vec<&String> = self.values.keys().collect();
        keys.sort();
        for key in &keys {
            if !key.to_ascii_lowercase().starts_with("zh") {
                if let Some(text) = self.values.get(*key).filter(|t| !t.trim().is_empty()) {
                    return text.clone();
                }
            }
        }
        keys.iter()
            .find(|key| key.to_ascii_lowercase().starts_with("zh"))
            .and_then(|key| self.values.get(*key))
            .cloned()
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::LocalizedText;

    /// Verifies legacy locale objects always resolve English in this build.
    #[test]
    fn parses_operit1_locale_object() {
        let text: LocalizedText =
            serde_json::from_str(r#"{"zh":"每日生活","en":"Daily Life"}"#).unwrap();
        assert_eq!(text.resolve(false), "Daily Life");
        assert_eq!(text.resolve(true), "Daily Life");
    }

    /// A Chinese-only value stays visible instead of blanking the entry.
    #[test]
    fn chinese_only_value_stays_visible() {
        let text: LocalizedText =
            serde_json::from_str(r#"{"zh":"每日生活"}"#).unwrap();
        assert_eq!(text.resolve(true), "每日生活");
    }

    /// A blank English value falls through to the manifest default.
    #[test]
    fn blank_english_falls_through_to_default() {
        let text: LocalizedText =
            serde_json::from_str(r#"{"en":"  ","default":"Daily Life","zh":"每日生活"}"#).unwrap();
        assert_eq!(text.resolve(false), "Daily Life");
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
/// Environment variable declared by a tool package manifest.
pub struct EnvVar {
    pub name: String,
    pub description: LocalizedText,
    pub required: bool,
    pub default_value: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
/// Parsed package manifest containing metadata, tools, state, and environment needs.
pub struct ToolPackage {
    pub name: String,
    #[serde(default = "crate::toolpkg::ToolPkgApiVersion::defaultToolPkgApiVersionText")]
    pub api_version: String,
    pub description: LocalizedText,
    pub tools: Vec<PackageTool>,
    pub states: Vec<ToolPackageState>,
    pub env: Vec<EnvVar>,
    pub is_built_in: bool,
    pub enabled_by_default: bool,
    pub display_name: LocalizedText,
    pub category: String,
    pub author: Vec<String>,
}

impl Default for ToolPackage {
    /// Preserves the original API contract for packages without a version declaration.
    fn default() -> Self {
        Self {
            name: String::new(),
            api_version: crate::toolpkg::ToolPkgApiVersion::defaultToolPkgApiVersionText(),
            description: LocalizedText::default(),
            tools: Vec::new(),
            states: Vec::new(),
            env: Vec::new(),
            is_built_in: false,
            enabled_by_default: false,
            display_name: LocalizedText::default(),
            category: String::new(),
            author: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
/// Conditional package state that can adjust the package's available tools.
pub struct ToolPackageState {
    pub id: String,
    pub condition: String,
    pub inherit_tools: bool,
    pub exclude_tools: Vec<String>,
    pub tools: Vec<PackageTool>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
/// Executable tool declaration inside a package manifest.
pub struct PackageTool {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub display: Option<crate::js_sdk::tool_display::ToolDisplayDeclaration>,
    pub name: String,
    pub description: LocalizedText,
    pub parameters: Vec<PackageToolParameter>,
    pub script: String,
    pub advice: bool,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
/// Parameter declaration for a packaged tool.
pub struct PackageToolParameter {
    pub name: String,
    pub description: LocalizedText,
    pub parameter_type: String,
    pub required: bool,
}

/// Serializer marker retained for compatibility with package schema code.
pub struct LocalizedTextSerializer;

/// Serializer marker for fields accepted as either a string or a string list.
pub struct StringOrStringListSerializer;

/// Package source that can be published or exported from local package storage.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[allow(non_snake_case)]
pub struct PublishablePackageSource {
    pub packageName: String,
    pub displayName: String,
    pub description: String,
    pub author: Vec<String>,
    pub sourcePath: String,
    pub sourceFileName: String,
    pub fileExtension: String,
    pub isToolPkg: bool,
    pub inferredVersion: Option<String>,
    pub apiVersion: Option<String>,
}
