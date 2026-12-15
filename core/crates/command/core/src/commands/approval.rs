use crate::output::CoreCommandOutput;
use operit_host_api::HostManager::HostManager;
use operit_tools::tools::ToolPermissionSystem::{AiPermissionMode, ToolPermission, ToolPermissionSystem};

/// Reads and writes approval policy through the command owner's runtime storage.
pub fn run_approval_command(
    context: HostManager,
    args: &[String],
    output: &mut CoreCommandOutput,
) -> Result<(), String> {
    if args.is_empty() {
        print_approval_usage(output);
        return Ok(());
    }
    let permissionSystem = ToolPermissionSystem::withStorage(context.runtimeStorageHost.clone().ok_or("Approval commands require runtime storage")?);
    match args[0].as_str() {
        "status" => {
            let mode = permissionSystem
                .getAiPermissionMode()
                .map_err(|error| error.to_string())?;
            output.push_stdout_line(format!("Approval mode: {}", mode.name()));
            output.setJsonStdout(serde_json::json!({"mode": mode.name()}));
            Ok(())
        }
        "disabled" | "read-only" | "workspace-write" | "full" => {
            let mode = parse_ai_permission_mode_arg(Some(args[0].as_str()))?;
            permissionSystem
                .saveAiPermissionMode(mode.clone())
                .map_err(|error| error.to_string())?;
            output.push_stdout_line(format!("Approval mode updated: {}", mode.name()));
            output.setJsonStdout(serde_json::json!({"mode": mode.name(), "updated": true}));
            Ok(())
        }
        "tools" if args.len() == 1 => {
            let overrides = permissionSystem
                .getToolPermissionOverrides()
                .map_err(|error| error.to_string())?;
            let mut tools = permissionSystem.listBuiltinToolNames();
            for toolName in overrides.keys() {
                if !tools.contains(toolName) {
                    tools.push(toolName.clone());
                }
            }
            tools.sort();
            output.push_stdout_line(format!("Tools: {}", tools.len()));
            for toolName in &tools {
                let permission = overrides
                    .get(toolName)
                    .copied()
                    .unwrap_or(ToolPermission::Ask);
                output.push_stdout_line(format!("- {toolName}: {}", permission.name()));
            }
            output.setJsonStdout(serde_json::json!({
                "tools": tools.iter().map(|toolName| serde_json::json!({
                    "tool": toolName,
                    "permission": overrides.get(toolName).copied().unwrap_or(ToolPermission::Ask).name(),
                    "overridden": overrides.contains_key(toolName),
                })).collect::<Vec<_>>(),
            }));
            Ok(())
        }
        "tool" if args.len() == 3 => {
            let permission = ToolPermission::fromString(&args[2])
                .ok_or_else(|| "expected allow, ask, or forbid".to_string())?;
            permissionSystem
                .setToolPermission(args[1].clone(), permission)
                .map_err(|error| error.to_string())?;
            output.push_stdout_line(format!("Tool {} permission: {}", args[1], permission.name()));
            output.setJsonStdout(serde_json::json!({
                "tool": args[1],
                "permission": permission.name(),
                "updated": true,
            }));
            Ok(())
        }
        "tool-reset" if args.len() == 1 || args.len() == 2 => {
            match args.get(1) {
                Some(toolName) => {
                    permissionSystem
                        .resetToolPermission(toolName.clone())
                        .map_err(|error| error.to_string())?;
                    output.push_stdout_line(format!("Tool {toolName} permission reset to global mode"));
                    output.setJsonStdout(serde_json::json!({"tool": toolName, "reset": true}));
                }
                None => {
                    permissionSystem
                        .resetToolPermissionOverrides()
                        .map_err(|error| error.to_string())?;
                    output.push_stdout_line("All per-tool permissions reset to global mode");
                    output.setJsonStdout(serde_json::json!({"resetAll": true}));
                }
            }
            Ok(())
        }
        _ => {
            print_approval_usage(output);
            Ok(())
        }
    }
}

/// Parses an AI permission mode from a command argument.
fn parse_ai_permission_mode_arg(value: Option<&str>) -> Result<AiPermissionMode, String> {
    match value {
        Some("disabled") | Some("DISABLED") | Some("Disabled") => Ok(AiPermissionMode::Disabled),
        Some("read-only") | Some("READ_ONLY") | Some("ReadOnly") => Ok(AiPermissionMode::ReadOnly),
        Some("workspace-write") | Some("WORKSPACE_WRITE") | Some("WorkspaceWrite") => {
            Ok(AiPermissionMode::WorkspaceWrite)
        }
        Some("full") | Some("FULL") | Some("Full") => Ok(AiPermissionMode::Full),
        _ => Err("expected disabled, read-only, workspace-write, or full".to_string()),
    }
}

/// Prints approval command usage.
fn print_approval_usage(output: &mut CoreCommandOutput) {
    let lines = vec![
        "operit2 approval status",
        "operit2 approval <disabled|read-only|workspace-write|full>",
        "operit2 approval tools",
        "operit2 approval tool <tool-name> <allow|ask|forbid>",
        "operit2 approval tool-reset [tool-name]",
    ];
    for line in &lines {
        output.push_stdout_line(line);
    }
    output.setJsonStdout(serde_json::json!({"usage": lines}));
}
