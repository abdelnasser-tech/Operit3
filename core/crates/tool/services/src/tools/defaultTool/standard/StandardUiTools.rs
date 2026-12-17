//! Accessibility tools shared by every host, without platform dispatch.
use operit_host_api::UiAutomation::{UiAction, UiAutomationHost, UiNode, UiScope};
use operit_tools::tools::ToolResultDataClasses::{
    stringResultData, JsonResultData, SimplifiedUINode, ToolResultData, UIActionResultData, UIPageResultData,
};
use operit_tools::ConversationMarkupManager::ToolResult;
use operit_tools::ToolExecutionManager::{
    AITool, ToolAccessSpec, ToolBoundary, ToolEffect, AsyncToolExecutor, ToolInvocationContext, ToolInvocationFuture, ToolValidationResult,
};
use serde_json::{Map, Value};
use std::sync::Arc;

/// Executes all UI operations against the owning host's accessibility provider.
pub struct UiToolExecutor {
    pub host: Option<Arc<dyn UiAutomationHost>>,
}

impl UiToolExecutor {
    /// Validates arguments and dispatches a snapshot or input command.
    async fn execute(&self, tool: &AITool) -> Result<ToolResultData, String> {
        let host = self
            .host
            .as_ref()
            .ok_or("This host does not support whole-device UI automation")?;
        if tool
            .parameters
            .iter()
            .any(|parameter| parameter.name == "display")
        {
            return Err("This UI interface addresses the active surface; explicit display selection is not supported".into());
        }
        if tool.name == "list_windows" {
            if !tool.parameters.is_empty() {
                return Err("list_windows accepts no parameters".into());
            }
            let windows = host.list_windows().await.map_err(|error| error.message)?;
            return Ok(ToolResultData::JsonResultData(JsonResultData {
                value: serde_json::json!({"windows": windows}),
            }));
        }
        if tool.name == "shower_status" {
            if !tool.parameters.is_empty() {
                return Err("shower_status accepts no parameters".into());
            }
            let status = host.shower_status().await.map_err(|error| error.message)?;
            return Ok(ToolResultData::JsonResultData(JsonResultData {
                value: serde_json::to_value(status).map_err(|error| error.to_string())?,
            }));
        }
        if tool.name == "shower_launch" {
            let mut package_name = None;
            let mut component = None;
            let mut agent_token = None;
            for parameter in &tool.parameters {
                match parameter.name.as_str() {
                    "package_name" => package_name = Some(parameter.value.trim().to_string()),
                    "component" => component = Some(parameter.value.trim().to_string()),
                    "agent_token" => agent_token = Some(parameter.value.trim().to_string()),
                    other => return Err(format!("Unexpected shower_launch parameter: {other}")),
                }
            }
            let agent_token = agent_token.filter(|value| !value.is_empty());
            let package_name = package_name
                .filter(|value| !value.is_empty())
                .ok_or("package_name is required")?;
            let component = component.filter(|value| !value.is_empty());
            let session = host
                .shower_launch(&package_name, component.as_deref(), agent_token.as_deref())
                .await
                .map_err(|error| error.message)?;
            return Ok(ToolResultData::JsonResultData(JsonResultData {
                value: serde_json::to_value(session).map_err(|error| error.to_string())?,
            }));
        }
        if tool.name == "shower_close" {
            let mut session_id = None;
            let mut agent_token = None;
            for parameter in &tool.parameters {
                match parameter.name.as_str() {
                    "session_id" => session_id = Some(parameter.value.trim().to_string()),
                    "agent_token" => agent_token = Some(parameter.value.trim().to_string()),
                    other => return Err(format!("Unexpected shower_close parameter: {other}")),
                }
            }
            let session_id = session_id.filter(|value| !value.is_empty());
            let agent_token = agent_token.filter(|value| !value.is_empty());
            let closed = host
                .shower_close(session_id.as_deref(), agent_token.as_deref())
                .await
                .map_err(|error| error.message)?;
            return Ok(ToolResultData::JsonResultData(JsonResultData {
                value: serde_json::json!({ "closed": closed }),
            }));
        }
        if tool.name == "shower_control" {
            let mut parameters = Map::new();
            for parameter in &tool.parameters {
                match parameter.name.as_str() {
                    "action" | "session_id" | "agent_token" => {
                        parameters.insert(
                            parameter.name.clone(),
                            Value::String(parameter.value.trim().to_string()),
                        );
                    }
                    "enabled" => {
                        let enabled = parameter
                            .value
                            .trim()
                            .parse::<bool>()
                            .map_err(|_| "enabled must be boolean")?;
                        parameters.insert("enabled".into(), Value::Bool(enabled));
                    }
                    other => return Err(format!("Unexpected shower_control parameter: {other}")),
                }
            }
            let action = parameters
                .get("action")
                .map(text)
                .filter(|value| !value.is_empty())
                .ok_or("action is required")?;
            match action.as_str() {
                "summary" | "lease" | "release" | "handoff" | "preview" => {}
                "create_agent" | "revoke_agent" | "update_settings" | "set_pin"
                | "takeover" | "resume_handoff" | "decide_confirmation" | "panel_state" => {
                    return Err(format!(
                        "Shower control action {action} is user-only in Settings, Shower control"
                    ));
                }
                other => {
                    return Err(format!(
                        "Unknown Shower control action: {other}. Use summary, lease, release, handoff, or preview"
                    ));
                }
            }
            if action != "summary"
                && parameters
                    .get("session_id")
                    .map(text)
                    .is_none_or(|value| value.is_empty())
            {
                return Err("session_id is required".into());
            }
            let value = host
                .shower_control(Value::Object(parameters))
                .await
                .map_err(|error| error.message)?;
            return Ok(ToolResultData::JsonResultData(JsonResultData { value }));
        }
        if tool.name == "get_page_info" {
            let mut window_id = None;
            let mut agent_token = None;
            for parameter in &tool.parameters {
                if parameter.value.trim().is_empty() {
                    return Err(format!("{} must not be empty", parameter.name));
                }
                match parameter.name.as_str() {
                    "window_id" => window_id = Some(parameter.value.as_str()),
                    "agent_token" => agent_token = Some(parameter.value.as_str()),
                    other => {
                        return Err(format!(
                            "get_page_info accepts only window_id and agent_token, not {other}"
                        ));
                    }
                }
            }
            let page = host
                .get_page_info(window_id, agent_token)
                .await
                .map_err(|error| error.message)?;
            let ui_elements = plugin_node(page.ui_elements);
            let mut summary = ui_elements.toTreeString(None);
            if let (Some(session_id), Some(observation_id)) =
                (&page.session_id, &page.observation_id)
            {
                summary.push_str(&format!(
                    "\nShower session {session_id}. Pass observation_id {observation_id} \
                     with the next input operation on this session; stale receipts \
                     are rejected and never sent to the main screen."
                ));
            }
            let data = UIPageResultData {
                window_id: page.window_id,
                summary,
                package_name: page.package_name,
                activity_name: page.activity_name,
                ui_elements,
                truncated: page.truncated,
                scope: match page.scope {
                    UiScope::Desktop => "desktop",
                    UiScope::Window => "window",
                }
                .into(),
            };
            return Ok(ToolResultData::UIPageResultData(data));
        }
        let mut parameters = Map::new();
        for parameter in &tool.parameters {
            parameters.insert(
                parameter.name.clone(),
                Value::String(parameter.value.clone()),
            );
        }
        let mut operation = tool.name.as_str();
        const AUTH: &[&str] = &[
            "agent_token",
            "observation_id",
            "confirmation_id",
            "risk",
            "risk_label",
        ];
        let allowed: Vec<&str> = match operation {
            "focus_window" => ["window_id", "close_windows"]
                .into_iter()
                .chain(AUTH.iter().copied())
                .collect(),
            "tap" | "long_press" => ["x", "y"].into_iter().chain(AUTH.iter().copied()).collect(),
            "swipe" => ["start_x", "start_y", "end_x", "end_y", "duration"]
                .into_iter()
                .chain(AUTH.iter().copied())
                .collect(),
            "set_input_text" => ["text", "resource_id"]
                .into_iter()
                .chain(AUTH.iter().copied())
                .collect(),
            "press_key" => ["key_code"].into_iter().chain(AUTH.iter().copied()).collect(),
            "click_element" => Vec::new(),
            _ => return Err(format!("Unknown UI operation: {operation}")),
        };
        if operation != "click_element" {
            for key in parameters.keys() {
                if !allowed.contains(&key.as_str()) {
                    return Err(format!("Unexpected {operation} parameter: {key}"));
                }
            }
        }
        if operation == "click_element" {
            let mut auth = Map::new();
            for key in AUTH {
                if let Some(value) = parameters.remove(*key) {
                    auth.insert((*key).into(), value);
                }
            }
            let criteria = click_criteria(&parameters)?;
            let agent_token = auth.get("agent_token").map(text);
            let page = host
                .get_page_info(None, agent_token.as_deref())
                .await
                .map_err(|error| error.message)?;
            let mut matches = Vec::new();
            collect_matches(&page.ui_elements, &criteria, &mut matches)?;
            let index = criteria
                .get("index")
                .map(parse_index)
                .transpose()?
                .unwrap_or(0);
            let node = matches
                .get(index)
                .ok_or("No accessible element matches the requested selector and index")?;
            let (x, y) = click_position(node)?;
            parameters =
                Map::from_iter([("x".into(), Value::from(x)), ("y".into(), Value::from(y))]);
            // The element label feeds high-risk keyword matching. Typed text
            // is never used as a label.
            if !auth.contains_key("risk_label") {
                if let Some(label) = node
                    .text
                    .clone()
                    .filter(|value| !value.trim().is_empty())
                    .or_else(|| node.content_desc.clone())
                {
                    auth.insert("risk_label".into(), Value::String(label));
                }
            }
            // A fresh observation from this read replaces a stale receipt
            // only when the caller did not pin one explicitly.
            if !auth.contains_key("observation_id") {
                if let Some(observation_id) = &page.observation_id {
                    auth.insert(
                        "observation_id".into(),
                        Value::String(observation_id.clone()),
                    );
                }
            }
            parameters.extend(auth);
            operation = "tap";
        }
        for key in match operation {
            "tap" | "long_press" => &["x", "y"][..],
            "swipe" => &["start_x", "start_y", "end_x", "end_y"][..],
            _ => &[],
        } {
            let number = text(
                parameters
                    .get(*key)
                    .ok_or_else(|| format!("{key} is required"))?,
            )
            .parse::<f64>()
            .map_err(|_| format!("Invalid coordinate: {key}"))?;
            if !number.is_finite() || number < i32::MIN as f64 || number > i32::MAX as f64 {
                return Err(format!("Coordinate out of range: {key}"));
            }
            parameters.insert((*key).into(), Value::from(number));
        }
        if operation == "swipe" {
            let duration = parameters
                .get("duration")
                .map(|v| text(v).parse::<u64>())
                .transpose()
                .map_err(|_| "duration must be an integer in milliseconds")?
                .unwrap_or(300);
            if duration == 0 {
                return Err("duration must be 1 ms or more".into());
            }
            parameters.insert("duration".into(), Value::from(duration));
        }
        if operation == "set_input_text" && !parameters.contains_key("text") {
            return Err("text is required".into());
        }
        if operation == "press_key" && !parameters.contains_key("key_code") {
            return Err("keyCode is required".into());
        }
        if operation == "focus_window" && parameters.get("window_id").is_some_and(|value| text(value).trim().is_empty()) {
            return Err("window_id must not be empty; omit it to return to the main screen".into());
        }
        if operation == "focus_window" {
            if let Some(value) = parameters.get("close_windows") {
                let close = text(value).parse::<bool>().map_err(|_| "close_windows must be boolean")?;
                if close && parameters.contains_key("window_id") {
                    return Err("close_windows requires clearing selection; omit window_id".into());
                }
                parameters.insert("close_windows".into(), Value::Bool(close));
            }
        }
        let coordinates = parameters
            .get("x")
            .and_then(Value::as_f64)
            .zip(parameters.get("y").and_then(Value::as_f64));
        let action: UiAction = serde_json::from_value(serde_json::json!({
            "operation": operation, "parameters": parameters,
        }))
        .map_err(|error| format!("Invalid UI action: {error}"))?;
        host.perform_action(&action).await
            .map_err(|error| error.message)?;
        Ok(ToolResultData::UIActionResultData(UIActionResultData {
            action_type: tool.name.clone(),
            action_description: format!("{} completed", tool.name),
            coordinates,
            element_id: None,
        }))
    }
}

/// Moves a host node into its public plugin representation without a JSON round trip.
fn plugin_node(node: UiNode) -> SimplifiedUINode {
    SimplifiedUINode {
        class_name: node.class_name,
        text: node.text,
        content_desc: node.content_desc,
        resource_id: node.resource_id,
        bounds: node.bounds,
        is_clickable: node.is_clickable,
        properties: node.properties,
        children: node.children.into_iter().map(plugin_node).collect(),
    }
}

impl AsyncToolExecutor for UiToolExecutor {
    /// Performs semantic validation before any input is sent to the host.
    fn validateParameters(&self, _tool: &AITool) -> ToolValidationResult {
        ToolValidationResult {
            valid: true,
            errorMessage: String::new(),
        }
    }
    /// Marks inspection as read access and every input action as write access.
    fn accessSpec(&self, tool: &AITool) -> Result<ToolAccessSpec, String> {
        Ok(ToolAccessSpec {
            effect: if matches!(tool.name.as_str(), "get_page_info" | "list_windows" | "shower_status") {
                ToolEffect::READ
            } else {
                ToolEffect::WRITE
            },
            boundary: ToolBoundary::None,
        })
    }
    /// Returns a typed result or an explicit provider error through the ordinary pipeline.
    fn invokeAndStreamAsync<'a>(&'a self, tool: &'a AITool, _: &'a ToolInvocationContext) -> ToolInvocationFuture<'a> {
        Box::pin(async move { vec![match self.execute(tool).await {
            Ok(result) => ToolResult {
                toolName: tool.name.clone(),
                success: true,
                result,
                error: None,
            },
            Err(error) => ToolResult {
                toolName: tool.name.clone(),
                success: false,
                result: stringResultData(""),
                error: Some(error),
            },
        }] })
    }
}

/// Reads a scalar without guessing whether a string contains serialized data.
fn text(value: &Value) -> String {
    match value {
        Value::String(value) => value.clone(),
        value => value.to_string(),
    }
}

/// Parses a nonnegative match index without truncating fractional input.
fn parse_index(value: &Value) -> Result<usize, String> {
    text(value)
        .parse()
        .map_err(|_| "index must be a nonnegative integer".into())
}

/// Normalizes the documented click overloads into one exact selector object.
fn click_criteria(parameters: &Map<String, Value>) -> Result<Map<String, Value>, String> {
    let mut criteria = parameters.clone();
    if let Some(param1) = criteria.remove("param1") {
        let first = text(&param1);
        let second = criteria.remove("param2");
        let third = criteria.remove("param3");
        match first.as_str() {
            "resourceId" | "className" | "bounds" => {
                criteria.insert(first, second.ok_or("Typed selector requires a value")?);
                if let Some(index) = third {
                    criteria.insert("index".into(), index);
                }
            }
            _ => {
                let key = if first.starts_with('[') {
                    bounds_center(&first)?;
                    "bounds"
                } else {
                    "resourceId"
                };
                criteria.insert(key.into(), Value::String(first));
                if let Some(index) = second {
                    criteria.insert("index".into(), index);
                }
            }
        }
    }
    if ![
        "resourceId",
        "className",
        "text",
        "contentDesc",
        "bounds",
        "isClickable",
    ]
    .iter()
    .any(|key| criteria.contains_key(*key))
    {
        return Err("An element selector is required".into());
    }
    for key in criteria.keys() {
        if ![
            "resourceId",
            "className",
            "text",
            "contentDesc",
            "bounds",
            "isClickable",
            "partialMatch",
            "index",
        ]
        .contains(&key.as_str())
        {
            return Err(format!("Unknown element selector: {key}"));
        }
    }
    Ok(criteria)
}

/// Collects matches in stable tree order with explicit exact or partial string matching.
fn collect_matches<'a>(
    node: &'a UiNode,
    criteria: &Map<String, Value>,
    output: &mut Vec<&'a UiNode>,
) -> Result<(), String> {
    let partial = criteria
        .get("partialMatch")
        .map(|v| text(v).parse::<bool>())
        .transpose()
        .map_err(|_| "partialMatch must be boolean")?
        .unwrap_or(false);
    let mut matched = true;
    for (key, expected) in criteria {
        let actual = match key.as_str() {
            "className" => node.class_name.as_deref(),
            "text" => node.text.as_deref(),
            "contentDesc" => node.content_desc.as_deref(),
            "resourceId" => node.resource_id.as_deref(),
            "bounds" => node.bounds.as_deref(),
            "isClickable" => {
                matched &= node.is_clickable
                    == text(expected)
                        .parse::<bool>()
                        .map_err(|_| "isClickable must be boolean")?;
                continue;
            }
            "index" | "partialMatch" => continue,
            _ => return Err(format!("Unknown selector: {key}")),
        };
        let expected = text(expected);
        matched &= actual.is_some_and(|actual| {
            if partial && key != "bounds" {
                actual.contains(&expected)
            } else {
                actual == expected
            }
        });
    }
    if matched {
        output.push(node);
    }
    for child in &node.children {
        collect_matches(child, criteria, output)?;
    }
    Ok(())
}

/// Rejects unavailable native elements before resolving their input coordinates.
fn click_position(node: &UiNode) -> Result<(f64, f64), String> {
    if node.properties.get("isVisible").and_then(Value::as_bool) == Some(false)
        || node.properties.get("isOffscreen").and_then(Value::as_bool) == Some(true)
    {
        return Err("Selected element is not visible; scroll it into view and read a fresh tree".into());
    }
    if node.properties.get("isEnabled").and_then(Value::as_bool) == Some(false) {
        return Err("Selected element is disabled".into());
    }
    bounds_center(node.bounds.as_deref().ok_or("Selected element has no bounds")?)
}

/// Parses canonical bounds and rejects inverted, empty or one-pixel clipped rectangles.
fn bounds_center(bounds: &str) -> Result<(f64, f64), String> {
    let pattern = regex::Regex::new(r"^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$")
        .expect("static bounds regex");
    let captures = pattern
        .captures(bounds)
        .ok_or("Invalid bounds; expected [x1,y1][x2,y2]")?;
    let values = (1..=4)
        .map(|index| {
            captures[index]
                .parse::<i32>()
                .map_err(|_| "Bounds coordinate out of range".to_string())
        })
        .collect::<Result<Vec<_>, _>>()?;
    if values[2] <= values[0] || values[3] <= values[1] {
        return Err("Element has empty or inverted bounds".into());
    }
    if i64::from(values[2]) - i64::from(values[0]) <= 1 || i64::from(values[3]) - i64::from(values[1]) <= 1 {
        return Err("Selected element has only a clipped edge visible; scroll it into view and read a fresh tree".into());
    }
    Ok((
        (values[0] as f64 + values[2] as f64) / 2.0,
        (values[1] as f64 + values[3] as f64) / 2.0,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use operit_host_api::{
        HostResult,
        UiAutomation::{UiPage, UiScope},
    };
    use operit_tools::ToolExecutionManager::ToolParameter;
    use std::sync::Mutex;

    struct FakeHost {
        actions: Mutex<Vec<(String, Value)>>,
    }
    #[operit_host_api::async_trait]
    impl UiAutomationHost for FakeHost {
        /// Rejects screenshots in tests that exercise only tree and input operations.
        async fn capture_screenshot(&self) -> HostResult<Vec<u8>> {
            Err(operit_host_api::HostError::new("Unexpected screenshot"))
        }
        /// Supplies a stable native window identity for discovery tests.
        async fn list_windows(&self) -> HostResult<Vec<operit_host_api::UiAutomation::UiWindow>> {
            Ok(vec![operit_host_api::UiAutomation::UiWindow {
                window_id: "editor:1".into(), title: "editor".into(), package_name: "test".into(),
                bounds: Some("[0,0][400,400]".into()), is_active: true, is_focused: true, is_minimized: false,
            }])
        }
        /// Supplies a real nested canonical snapshot to the common executor.
        async fn get_page_info(&self, window_id: Option<&str>, _agent_token: Option<&str>) -> HostResult<UiPage> {
            if window_id.is_some_and(|id| id != "editor:1") {
                return Err(operit_host_api::HostError::new("Window no longer exists"));
            }
            let node = |text: &str, bounds: &str| UiNode {
                class_name: Some("Button".into()),
                text: Some(text.into()),
                content_desc: None,
                resource_id: Some("save".into()),
                bounds: Some(bounds.into()),
                is_clickable: true,
                properties: std::collections::BTreeMap::from([("role".into(), Value::String("button".into()))]),
                children: vec![],
            };
            let mut root = node("Window", "[0,0][400,400]");
            root.children = vec![
                node("Save", "[10,20][30,40]"),
                node("Save copy", "[-20,40][0,60]"),
            ];
            Ok(UiPage {
                window_id: "editor:1".into(),
                package_name: "test".into(),
                activity_name: "editor".into(),
                ui_elements: root,
                scope: UiScope::Desktop,
                truncated: false,
                session_id: None,
                observation_id: None,
            })
        }
        /// Reports a supported, authorized Shower host with no sessions.
        async fn shower_status(&self) -> HostResult<operit_host_api::UiAutomation::ShowerStatus> {
            Ok(operit_host_api::UiAutomation::ShowerStatus {
                supported: true,
                authorized: true,
                overlay_permission: true,
                sdk_int: Some(35),
                sessions: Vec::new(),
                control: None,
                detail: "ready".into(),
            })
        }
        /// Returns the session the native owner would have created.
        async fn shower_launch(
            &self,
            package_name: &str,
            component: Option<&str>,
            _agent_token: Option<&str>,
        ) -> HostResult<operit_host_api::UiAutomation::ShowerSession> {
            Ok(operit_host_api::UiAutomation::ShowerSession {
                session_id: "shower:1".into(),
                window_id: "window:1".into(),
                package_name: package_name.into(),
                component: component.map(str::to_owned),
                display_id: Some(7),
                state: "running".into(),
                lease: None,
                handoff: false,
                preview: false,
            })
        }
        /// Closes one named session, or two when closing all.
        async fn shower_close(
            &self,
            session_id: Option<&str>,
            _agent_token: Option<&str>,
        ) -> HostResult<u32> {
            Ok(if session_id.is_some() { 1 } else { 2 })
        }
        /// Echoes the control action the native owner would have run.
        async fn shower_control(&self, parameters: Value) -> HostResult<Value> {
            Ok(serde_json::json!({ "action": parameters["action"] }))
        }
        /// Records input without touching the user's desktop.
        async fn perform_action(&self, action: &UiAction) -> HostResult<()> {
            let envelope = serde_json::to_value(action).unwrap();
            self.actions.lock().unwrap().push((
                envelope["operation"].as_str().unwrap().into(),
                envelope["parameters"].clone(),
            ));
            Ok(())
        }
    }

    /// Builds a legacy invocation exactly as the ordinary tool pipeline does.
    fn call(name: &str, parameters: &[(&str, &str)]) -> AITool {
        AITool {
            name: name.into(),
            parameters: parameters
                .iter()
                .map(|(name, value)| ToolParameter {
                    name: (*name).into(),
                    value: (*value).into(),
                })
                .collect(),
        }
    }

    /// Rejects every UI entry point when no whole-device provider is registered.
    #[tokio::test]
    async fn unavailable_system_provider_is_an_explicit_error() {
        let executor = UiToolExecutor { host: None };
        for name in [
            "list_windows",
            "focus_window",
            "get_page_info",
            "tap",
            "long_press",
            "swipe",
            "click_element",
            "set_input_text",
            "press_key",
            "shower_status",
            "shower_launch",
            "shower_close",
        ] {
            assert_eq!(
                executor.execute(&call(name, &[])).await.err().as_deref(),
                Some("This host does not support whole-device UI automation"),
            );
        }
    }

    /// Verifies scope metadata and recursive fields survive the host-to-plugin conversion.
    #[tokio::test]
    async fn snapshot_keeps_scope_and_hierarchy() {
        let host = Arc::new(FakeHost {
            actions: Mutex::new(vec![]),
        });
        let executor = UiToolExecutor { host: Some(host) };
        let ToolResultData::UIPageResultData(page) =
            executor.execute(&call("get_page_info", &[])).await.unwrap()
        else {
            panic!("page result")
        };
        assert_eq!(page.scope, "desktop");
        assert!(!page.truncated);
        assert_eq!(page.ui_elements.children.len(), 2);
        assert_eq!(page.ui_elements.children[0].text.as_deref(), Some("Save"));
        assert_eq!(page.ui_elements.children[0].properties["role"], "button");
        assert_eq!(page.window_id, "editor:1");
    }

    /// Keeps discovery read-only, forwards focus and rejects stale explicit targets.
    #[tokio::test]
    async fn windows_are_discoverable_focusable_and_explicitly_addressable() {
        let host = Arc::new(FakeHost { actions: Mutex::new(vec![]) });
        let executor = UiToolExecutor { host: Some(host.clone()) };
        let ToolResultData::JsonResultData(list) = executor.execute(&call("list_windows", &[])).await.unwrap() else {
            panic!("window list")
        };
        assert_eq!(list.value["windows"][0]["windowId"], "editor:1");
        assert_eq!(executor.accessSpec(&call("list_windows", &[])).unwrap().effect, ToolEffect::READ);
        executor.execute(&call("focus_window", &[("window_id", "editor:1")])).await.unwrap();
        assert_eq!(host.actions.lock().unwrap()[0], ("focus_window".into(), serde_json::json!({"window_id": "editor:1"})));
        assert!(executor.execute(&call("get_page_info", &[("window_id", "editor:1")])).await.is_ok());
        assert!(executor.execute(&call("get_page_info", &[("window_id", "closed")])).await.is_err());
        assert!(executor.execute(&call("focus_window", &[("window_id", "")])).await.is_err());
        assert!(executor.execute(&call("get_page_info", &[("window_id", "")])).await.is_err());
        assert!(executor.execute(&call("list_windows", &[("window_id", "editor:1")])).await.is_err());
        executor.execute(&call("focus_window", &[])).await.unwrap();
        assert_eq!(host.actions.lock().unwrap().last().unwrap(), &("focus_window".into(), serde_json::json!({})));
        executor.execute(&call("focus_window", &[("close_windows", "true")])).await.unwrap();
        assert_eq!(host.actions.lock().unwrap().last().unwrap(), &("focus_window".into(), serde_json::json!({"close_windows": true})));
        assert!(executor.execute(&call("focus_window", &[("window_id", "editor:1"), ("close_windows", "true")])).await.is_err());
        assert!(executor.execute(&call("focus_window", &[("close_windows", "invalid")])).await.is_err());
    }

    /// Shower status is read-only; launch requires a package; close counts sessions.
    #[tokio::test]
    async fn shower_tools_dispatch_and_validate() {
        let host = Arc::new(FakeHost { actions: Mutex::new(vec![]) });
        let executor = UiToolExecutor { host: Some(host) };
        assert_eq!(executor.accessSpec(&call("shower_status", &[])).unwrap().effect, ToolEffect::READ);
        assert_eq!(executor.accessSpec(&call("shower_launch", &[])).unwrap().effect, ToolEffect::WRITE);
        let ToolResultData::JsonResultData(status) =
            executor.execute(&call("shower_status", &[])).await.unwrap()
        else { panic!("status result") };
        assert_eq!(status.value["supported"], true);
        assert_eq!(status.value["sessions"], serde_json::json!([]));
        assert!(executor.execute(&call("shower_status", &[("x", "1")])).await.is_err());
        assert!(executor.execute(&call("shower_launch", &[])).await.is_err());
        assert!(executor.execute(&call("shower_launch", &[("package_name", "  ")])).await.is_err());
        let ToolResultData::JsonResultData(session) = executor
            .execute(&call("shower_launch", &[("package_name", "com.example.app")]))
            .await
            .unwrap()
        else { panic!("session result") };
        assert_eq!(session.value["sessionId"], "shower:1");
        assert_eq!(session.value["displayId"], 7);
        let ToolResultData::JsonResultData(closed) =
            executor.execute(&call("shower_close", &[])).await.unwrap()
        else { panic!("close result") };
        assert_eq!(closed.value["closed"], 2);
        // Control plane: agent actions dispatch, user actions are rejected
        // by name, unknown actions and missing session IDs fail closed.
        let ToolResultData::JsonResultData(summary) = executor
            .execute(&call("shower_control", &[("action", "summary")]))
            .await
            .unwrap()
        else { panic!("summary result") };
        assert_eq!(summary.value["action"], "summary");
        assert!(executor
            .execute(&call(
                "shower_control",
                &[("action", "lease"), ("session_id", "shower:1"), ("agent_token", "shw_x")],
            ))
            .await
            .is_ok());
        assert!(executor
            .execute(&call("shower_control", &[("action", "lease")]))
            .await
            .is_err());
        let takeover = executor
            .execute(&call(
                "shower_control",
                &[("action", "takeover"), ("session_id", "shower:1")],
            ))
            .await;
        assert!(takeover
            .err()
            .is_some_and(|error| error.contains("user-only")));
        assert!(executor
            .execute(&call("shower_control", &[("action", "explode")]))
            .await
            .is_err());
        assert!(executor
            .execute(&call(
                "shower_control",
                &[("action", "summary"), ("pin", "1234")],
            ))
            .await
            .is_err());
        // Auth parameters are accepted on input and forwarded to the host.
        executor
            .execute(&call(
                "tap",
                &[
                    ("x", "1"),
                    ("y", "2"),
                    ("agent_token", "shw_x"),
                    ("observation_id", "obs:1"),
                    ("risk", "payment"),
                ],
            ))
            .await
            .unwrap();
    }

    /// Exercises exact selection, partial matching, indexes and negative monitor coordinates.
    #[tokio::test]
    async fn click_selects_the_requested_match() {
        let host = Arc::new(FakeHost {
            actions: Mutex::new(vec![]),
        });
        let executor = UiToolExecutor {
            host: Some(host.clone()),
        };
        executor
            .execute(&call("click_element", &[("text", "Save")])).await
            .unwrap();
        executor
            .execute(&call(
                "click_element",
                &[("text", "Save"), ("partialMatch", "true"), ("index", "1")],
            )).await
            .unwrap();
        let actions = host.actions.lock().unwrap();
        assert_eq!(
            actions[0],
            ("tap".into(), serde_json::json!({"x":20.0,"y":30.0,"risk_label":"Save"}))
        );
        assert_eq!(
            actions[1],
            ("tap".into(), serde_json::json!({"x":-10.0,"y":50.0,"risk_label":"Save copy"}))
        );
    }

    /// Invalid input and unsupported display targets must never dispatch an action.
    #[tokio::test]
    async fn invalid_actions_do_not_reach_the_provider() {
        let host = Arc::new(FakeHost {
            actions: Mutex::new(vec![]),
        });
        let executor = UiToolExecutor {
            host: Some(host.clone()),
        };
        for tool in [
            call("tap", &[("x", "NaN"), ("y", "2")]),
            call("click_element", &[("text", "missing")]),
            call("click_element", &[("resourceId", "save"), ("index", "0.5")]),
            call("tap", &[("x", "1"), ("y", "2"), ("display", "7")]),
        ] {
            assert!(executor.execute(&tool).await.is_err());
        }
        assert!(host.actions.lock().unwrap().is_empty());
    }

    /// Rejects a one-pixel viewport remnant instead of tapping a clipped scrolling item.
    #[test]
    fn clipped_edges_are_not_click_targets() {
        assert!(bounds_center("[252,1907][419,1908]").unwrap_err().contains("scroll"));
        assert!(bounds_center("[10,20][11,50]").is_err());
        assert_eq!(bounds_center("[-20,40][0,60]").unwrap(), (-10.0, 50.0));
    }

    /// Uses native visibility and enabled flags without discarding nodes from inspection.
    #[test]
    fn unavailable_nodes_are_not_click_targets() {
        let mut node: UiNode = serde_json::from_value(serde_json::json!({
            "bounds": "[10,20][30,40]", "isClickable": true, "children": [],
        })).unwrap();
        assert_eq!(click_position(&node).unwrap(), (20.0, 30.0));
        for (key, value) in [("isVisible", false), ("isEnabled", false), ("isOffscreen", true)] {
            node.properties.clear();
            node.properties.insert(key.into(), Value::Bool(value));
            assert!(click_position(&node).is_err(), "{key}");
        }
    }

    /// Empty input remains a valid request to clear the selected text field.
    #[tokio::test]
    async fn text_can_be_cleared() {
        let host = Arc::new(FakeHost {
            actions: Mutex::new(vec![]),
        });
        let executor = UiToolExecutor {
            host: Some(host.clone()),
        };
        executor
            .execute(&call("set_input_text", &[("text", "")])).await
            .unwrap();
        assert_eq!(host.actions.lock().unwrap()[0].1["text"], "");
    }
}
