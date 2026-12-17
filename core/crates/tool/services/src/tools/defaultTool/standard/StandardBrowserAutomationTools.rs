use std::sync::Arc;

use operit_host_api::{BrowserAutomationHost, BrowserAutomationRequest};
use serde_json::{Map, Value};

use operit_tools::tools::ToolResultDataClasses::stringResultData;
use operit_tools::ConversationMarkupManager::ToolResult;
use operit_tools::ToolExecutionManager::{
    AITool, ToolAccessSpec, ToolBoundary, AsyncToolExecutor, ToolEffect, ToolInvocationContext, ToolInvocationFuture, ToolValidationResult,
};

#[derive(Clone)]
pub struct StandardBrowserAutomationTools {
    browserAutomationHost: Arc<dyn BrowserAutomationHost>,
}

pub struct BrowserAutomationToolExecutor {
    pub tools: StandardBrowserAutomationTools,
}

impl StandardBrowserAutomationTools {
    /// Creates browser tools bound to the configured browser automation host.
    pub fn new(browserAutomationHost: Arc<dyn BrowserAutomationHost>) -> Self {
        Self {
            browserAutomationHost,
        }
    }

    #[allow(non_snake_case)]
    /// Forwards a browser invocation without interpreting its operation parameters.
    pub async fn invoke(&self, tool: &AITool) -> ToolResult {
        let parametersJson = browserParametersJson(tool);
        let request = BrowserAutomationRequest {
            requestId: uuid::Uuid::new_v4().to_string(),
            toolName: tool.name.clone(),
            parametersJson,
        };
        match self.browserAutomationHost.executeBrowserTool(request).await {
            Ok(response) => ToolResult {
                toolName: tool.name.clone(),
                success: true,
                result: stringResultData(response.output),
                error: None,
            },
            Err(error) => toolError(tool, error.message),
        }
    }
}

impl AsyncToolExecutor for BrowserAutomationToolExecutor {
    /// Validates required fields and the exact upload-path array contract.
    fn validateParameters(&self, tool: &AITool) -> ToolValidationResult {
        let required = requiredParameters(tool.name.as_str());
        for name in required {
            if parameterValue(tool, name).trim().is_empty() {
                return invalid(&format!("{name} is required."));
            }
        }

        match tool.name.as_str() {
            "browser_dialog" => {
                let action = parameterValue(tool, "action");
                if !matches!(action.as_str(), "get" | "accept" | "dismiss") {
                    return invalid("action must be get, accept, or dismiss.");
                }
                if optionalParameterValue(tool, "promptText").is_some() && action != "accept" {
                    return invalid("promptText requires action accept.");
                }
            }
            "browser_file_upload" => {
                if let Err(error) = browserUploadPaths(tool) {
                    return invalid(&error);
                }
            }
            "browser_click" => {
                if parameterValue(tool, "ref").trim().is_empty()
                    && parameterValue(tool, "selector").trim().is_empty()
                {
                    return invalid("ref or selector is required.");
                }
            }
            "browser_scroll" => {
                for name in ["x", "y"] {
                    if let Some(value) = optionalParameterValue(tool, name) {
                        if value.trim().parse::<i64>().is_err() {
                            return invalid(&format!("{name} must be an integer pixel offset."));
                        }
                    }
                }
            }
            "browser_extract" => {
                if let Some(value) = optionalParameterValue(tool, "maxChars") {
                    match value.trim().parse::<i64>() {
                        Ok(max_chars) if max_chars > 0 => {}
                        _ => return invalid("maxChars must be a positive integer."),
                    }
                }
            }
            "browser_wait_for" => {
                if let Err(error) = validateBrowserWaitFor(tool) {
                    return invalid(&error);
                }
            }
            _ => {}
        }

        ToolValidationResult {
            valid: true,
            errorMessage: String::new(),
        }
    }

    fn accessSpec(&self, tool: &AITool) -> Result<ToolAccessSpec, String> {
        let effect = browserToolEffect(tool);
        Ok(ToolAccessSpec {
            effect,
            boundary: ToolBoundary::None,
        })
    }

    /// Executes an independent request through the owning resource services.
    fn invokeAndStreamAsync<'a>(&'a self, tool: &'a AITool, _: &'a ToolInvocationContext) -> ToolInvocationFuture<'a> {
        Box::pin(async move { vec![self.tools.invoke(tool).await] })
    }
}

/// Validates the full browser_wait_for parameter set the browser
/// package sends: a duration, text, textGone, selector, urlContains,
/// and networkIdle conditions, bounded by an optional timeout.
/// Unknown or malformed parameters are rejected by name instead of
/// being silently ignored by the host.
fn validateBrowserWaitFor(tool: &AITool) -> Result<(), String> {
    const KNOWN: [&str; 7] = [
        "time",
        "text",
        "textGone",
        "selector",
        "urlContains",
        "networkIdle",
        "timeout",
    ];
    for parameter in &tool.parameters {
        if !KNOWN.contains(&parameter.name.as_str()) {
            return Err(format!(
                "unknown browser_wait_for parameter: {}",
                parameter.name
            ));
        }
    }
    let mut has_condition = false;
    for name in ["text", "textGone", "selector", "urlContains"] {
        if let Some(value) = optionalParameterValue(tool, name) {
            if value.trim().is_empty() {
                return Err(format!("{name} must not be empty."));
            }
            has_condition = true;
        }
    }
    if let Some(value) = optionalParameterValue(tool, "networkIdle") {
        match value.trim() {
            "true" | "1" => has_condition = true,
            "false" | "0" => {}
            _ => return Err("networkIdle must be true or false.".to_string()),
        }
    }
    if let Some(value) = optionalParameterValue(tool, "time") {
        match value.trim().parse::<f64>() {
            Ok(seconds) if seconds.is_finite() && (0.0..=30.0).contains(&seconds) => {
                has_condition = true;
            }
            _ => {
                return Err(
                    "time must be a number of seconds between 0 and 30.".to_string(),
                );
            }
        }
    }
    if let Some(value) = optionalParameterValue(tool, "timeout") {
        match value.trim().parse::<f64>() {
            Ok(seconds) if seconds.is_finite() && seconds > 0.0 && seconds <= 60.0 => {}
            _ => {
                return Err(
                    "timeout must be a number of seconds greater than 0 and at most 60."
                        .to_string(),
                );
            }
        }
    }
    if !has_condition {
        return Err(
            "time, text, textGone, selector, urlContains, or networkIdle is required."
                .to_string(),
        );
    }
    Ok(())
}

fn browserToolEffect(tool: &AITool) -> ToolEffect {
    match tool.name.as_str() {
        "browser_dialog" if parameterValue(tool, "action") == "get" => ToolEffect::READ,
        "browser_console_messages"
        | "browser_network_requests"
        | "browser_snapshot"
        | "browser_take_screenshot"
        | "browser_status"
        | "browser_extract"
        | "browser_downloads"
        | "browser_wait_for" => ToolEffect::READ,
        "browser_tabs" => match parameterValue(tool, "action").trim() {
            "list" => ToolEffect::READ,
            _ => ToolEffect::WRITE,
        },
        _ => ToolEffect::WRITE,
    }
}

#[allow(non_snake_case)]
/// Serializes every browser operation's parameters without reading or adding data.
fn browserParametersJson(tool: &AITool) -> String {
    let object = tool
        .parameters
        .iter()
        .map(|parameter| {
            (
                parameter.name.clone(),
                Value::String(parameter.value.clone()),
            )
        })
        .collect::<Map<String, Value>>();
    Value::Object(object).to_string()
}

/// Parses upload paths without conflating cancellation with an empty selection.
fn browserUploadPaths(tool: &AITool) -> Result<Option<Vec<String>>, String> {
    let Some(raw) = optionalParameterValue(tool, "paths") else {
        return Ok(None);
    };
    let paths: Vec<String> = serde_json::from_str(&raw)
        .map_err(|error| format!("paths must be a JSON array of file paths: {error}"))?;
    if paths.iter().any(|path| path.trim().is_empty()) {
        return Err("Browser upload paths must not be empty".to_string());
    }
    Ok(Some(paths))
}

#[allow(non_snake_case)]
fn requiredParameters(toolName: &str) -> &'static [&'static str] {
    match toolName {
        "browser_navigate" => &["url"],
        "browser_drag" => &["startRef", "endRef"],
        "browser_evaluate" => &["function"],
        "browser_fill_form" => &["fields"],
        "browser_dialog" => &["action"],
        "browser_hover" => &["ref"],
        "browser_press_key" => &["key"],
        "browser_resize" => &["width", "height"],
        "browser_run_code" => &["code"],
        "browser_select_option" => &["ref", "values"],
        "browser_type" => &["ref", "text"],
        "browser_tabs" => &["action"],
        _ => &[],
    }
}

#[allow(non_snake_case)]
fn parameterValue(tool: &AITool, name: &str) -> String {
    optionalParameterValue(tool, name).unwrap_or_default()
}

#[allow(non_snake_case)]
fn optionalParameterValue(tool: &AITool, name: &str) -> Option<String> {
    tool.parameters
        .iter()
        .find(|parameter| parameter.name == name)
        .map(|parameter| parameter.value.clone())
}

fn invalid(message: &str) -> ToolValidationResult {
    ToolValidationResult {
        valid: false,
        errorMessage: message.to_string(),
    }
}

#[allow(non_snake_case)]
fn toolError(tool: &AITool, message: String) -> ToolResult {
    ToolResult {
        toolName: tool.name.clone(),
        success: false,
        result: stringResultData(""),
        error: Some(message),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ToolExecutionManager::ToolParameter;

    struct UnusedBrowserHost;

    impl operit_host_api::BrowserAutomationHost for UnusedBrowserHost {
        /// Validation tests never dispatch to a browser host.
        fn executeBrowserTool(
            &self,
            _request: operit_host_api::BrowserAutomationRequest,
        ) -> operit_host_api::HostOperationFuture<'_, operit_host_api::BrowserAutomationResponse> {
            Box::pin(async {
                Err(operit_host_api::HostError::new("unused in validation tests"))
            })
        }
    }

    /// Constructs an upload invocation with an explicitly optional paths parameter.
    fn upload_tool(paths: Option<&str>) -> AITool {
        AITool {
            name: "browser_file_upload".to_string(),
            parameters: paths
                .into_iter()
                .map(|value| ToolParameter {
                    name: "paths".to_string(),
                    value: value.to_string(),
                })
                .collect(),
        }
    }

    /// Serializes identical parameters identically regardless of the browser operation.
    #[test]
    fn browser_parameters_do_not_specialize_by_tool_name() {
        let mut tool = upload_tool(Some(r#"["/not-opened-by-the-serializer.txt"]"#));
        let expected = serde_json::json!({ "paths": r#"["/not-opened-by-the-serializer.txt"]"# });
        for name in ["browser_file_upload", "browser_click", "browser_snapshot"] {
            tool.name = name.to_string();
            let serialized: Value = serde_json::from_str(&browserParametersJson(&tool)).unwrap();
            assert_eq!(serialized, expected);
        }
    }

    /// Leaves cancellation and clearing in the public paths protocol for the host to interpret.
    #[test]
    fn browser_parameters_do_not_inject_upload_payloads() {
        let cancellation: Value =
            serde_json::from_str(&browserParametersJson(&upload_tool(None))).unwrap();
        let clearing: Value =
            serde_json::from_str(&browserParametersJson(&upload_tool(Some("[]")))).unwrap();
        assert_eq!(cancellation, serde_json::json!({}));
        assert_eq!(clearing, serde_json::json!({ "paths": "[]" }));
    }

    /// Preserves optional upload intent across the generated plugin host boundary.
    #[test]
    fn sdk_upload_options_preserve_absence() {
        use operit_plugin_sdk::js_sdk::network::NetHostBrowserFileUploadOptions;
        let cancellation = NetHostBrowserFileUploadOptions { paths: None };
        let clear_selection = NetHostBrowserFileUploadOptions {
            paths: Some(Vec::new()),
        };
        assert_eq!(
            serde_json::to_value(cancellation).unwrap(),
            serde_json::json!({})
        );
        assert_eq!(
            serde_json::to_value(clear_selection).unwrap(),
            serde_json::json!({ "paths": [] })
        );
    }

    /// Keeps cancellation distinct from an explicit empty selection.
    #[test]
    fn upload_paths_preserve_selection_intent() {
        assert_eq!(browserUploadPaths(&upload_tool(None)).unwrap(), None);
        assert_eq!(
            browserUploadPaths(&upload_tool(Some("[]"))).unwrap(),
            Some(Vec::new())
        );
    }

    /// Rejects malformed arrays and empty paths rather than interpreting them as cancellation.
    #[test]
    fn upload_paths_reject_invalid_parameters() {
        for raw in ["", "null", "{}", "42", r#"[1]"#, r#"[""]"#, r#"["  "]"#] {
            assert!(
                browserUploadPaths(&upload_tool(Some(raw))).is_err(),
                "{raw}"
            );
        }
    }

    /// Keeps read-only page inspection separate from navigation and scrolling writes.
    #[test]
    fn page_inspection_tools_are_read_only() {
        let tool = |name: &str| AITool {
            name: name.to_string(),
            parameters: Vec::new(),
        };
        for name in ["browser_status", "browser_extract", "browser_downloads"] {
            assert_eq!(browserToolEffect(&tool(name)), ToolEffect::READ, "{name}");
        }
        for name in [
            "browser_navigate_forward",
            "browser_reload",
            "browser_stop",
            "browser_scroll",
        ] {
            assert_eq!(browserToolEffect(&tool(name)), ToolEffect::WRITE, "{name}");
        }
    }

    /// Rejects fractional scroll offsets and non-positive extraction caps before dispatch.
    #[test]
    fn scroll_and_extract_parameters_are_validated() {
        let executor = BrowserAutomationToolExecutor {
            tools: StandardBrowserAutomationTools {
                browserAutomationHost: std::sync::Arc::new(UnusedBrowserHost),
            },
        };
        let tool = |name: &str, parameter: &str, value: &str| AITool {
            name: name.to_string(),
            parameters: vec![ToolParameter {
                name: parameter.to_string(),
                value: value.to_string(),
            }],
        };
        assert!(executor.validateParameters(&tool("browser_scroll", "y", "-600")).valid);
        assert!(!executor.validateParameters(&tool("browser_scroll", "y", "1.5")).valid);
        assert!(executor.validateParameters(&tool("browser_extract", "maxChars", "5000")).valid);
        assert!(!executor.validateParameters(&tool("browser_extract", "maxChars", "0")).valid);
        assert!(!executor.validateParameters(&tool("browser_extract", "maxChars", "many")).valid);
    }

    /// Accepts every wait condition the browser package sends, alone
    /// and combined, with a bounded timeout.
    #[test]
    fn wait_for_accepts_full_parameter_set() {
        let executor = BrowserAutomationToolExecutor {
            tools: StandardBrowserAutomationTools {
                browserAutomationHost: std::sync::Arc::new(UnusedBrowserHost),
            },
        };
        let tool = |parameters: Vec<(&str, &str)>| AITool {
            name: "browser_wait_for".to_string(),
            parameters: parameters
                .into_iter()
                .map(|(name, value)| ToolParameter {
                    name: name.to_string(),
                    value: value.to_string(),
                })
                .collect(),
        };
        for parameters in [
            vec![("time", "2")],
            vec![("text", "Ready")],
            vec![("textGone", "Loading")],
            vec![("selector", "#done")],
            vec![("urlContains", "/home")],
            vec![("networkIdle", "true")],
            vec![
                ("selector", "#done"),
                ("urlContains", "/home"),
                ("networkIdle", "true"),
                ("timeout", "25"),
            ],
            vec![("text", "Ready"), ("timeout", "0.5")],
        ] {
            assert!(
                executor.validateParameters(&tool(parameters.clone())).valid,
                "{parameters:?}"
            );
        }
    }

    /// Rejects missing conditions, unknown names, and malformed or
    /// out-of-bounds values by name.
    #[test]
    fn wait_for_rejects_unknown_and_malformed_parameters() {
        let executor = BrowserAutomationToolExecutor {
            tools: StandardBrowserAutomationTools {
                browserAutomationHost: std::sync::Arc::new(UnusedBrowserHost),
            },
        };
        let tool = |parameters: Vec<(&str, &str)>| AITool {
            name: "browser_wait_for".to_string(),
            parameters: parameters
                .into_iter()
                .map(|(name, value)| ToolParameter {
                    name: name.to_string(),
                    value: value.to_string(),
                })
                .collect(),
        };
        for parameters in [
            vec![],
            vec![("timeout", "10")],
            vec![("networkIdle", "false")],
            vec![("selector", "  ")],
            vec![("bogus", "x"), ("text", "Ready")],
            vec![("networkIdle", "yes")],
            vec![("time", "-1")],
            vec![("time", "31")],
            vec![("time", "soon")],
            vec![("text", "Ready"), ("timeout", "0")],
            vec![("text", "Ready"), ("timeout", "61")],
            vec![("text", "Ready"), ("timeout", "later")],
        ] {
            let result = executor.validateParameters(&tool(parameters.clone()));
            assert!(!result.valid, "{parameters:?}");
            assert!(!result.errorMessage.is_empty(), "{parameters:?}");
        }
    }

    /// Preserves path spelling, spaces, Unicode, and caller-defined file ordering.
    #[test]
    fn upload_paths_preserve_file_identity() {
        let paths = vec![
            "/tmp/中文 file.txt".to_string(),
            r"D:\uploads\second.bin".to_string(),
        ];
        let json = serde_json::to_string(&paths).unwrap();
        assert_eq!(
            browserUploadPaths(&upload_tool(Some(&json))).unwrap(),
            Some(paths)
        );
    }
}
