use std::collections::HashMap;

use operit_host_api::HostEnvironmentDescriptor;
use serde::Serialize;
use operit_tools::tools::ToolPermissionSystem::AiPermissionMode;
/// Describes a workspace by its portable public identity only.
#[derive(Clone, Debug)]
pub struct WorkspacePathMapping {
    pub vfsPath: String,
}
use serde_json::{json, Value};

use crate::chat::config::SystemToolPrompts::SystemToolPrompts;
use crate::chat::hooks::PromptHookRegistry::{PromptHookContext, PromptHookRegistry};

const TOOL_USAGE_GUIDELINES_EN: &str = r#"When calling a tool, the user will see your response, and then will automatically send the tool results back to you in a follow-up message.

To use a tool, use this format in your response:

<tool name="tool_name">
<param name="parameter_name">parameter_value</param>
</tool>

When outputting XML (e.g., <tool>), insert a newline before it and ensure the opening tag starts at the beginning of a line.

Based on user needs, proactively select the most appropriate tool or combination of tools. For complex tasks, you can break down the problem and use different tools step by step to solve it. After using each tool, clearly explain the execution results and suggest the next steps."#;

const TOOL_USAGE_GUIDELINES_CN: &str = r#"调用工具时，用户会看到你的响应，然后会自动将工具结果发送回给你。

使用工具时，请使用以下格式：

<tool name="tool_name">
<param name="parameter_name">parameter_value</param>
</tool>

输出XML（如 <tool>）时，必须在XML前换行，并确保起始标签位于行首。

根据用户需求，主动选择最合适的工具或工具组合。对于复杂任务，你可以分解问题并使用不同的工具逐步解决。使用每个工具后，清楚地解释执行结果并建议下一步。"#;

const PACKAGE_SYSTEM_GUIDELINES_EN: &str = r#"PACKAGE SYSTEM
- Some additional functionality is available through packages
- To use a package, simply activate it with:
  <tool name="use_package">
  <param name="package_name">package_name_here</param>
  </tool>
- This will show you all the tools in the package and how to use them
- Only after activating a package, you can use its tools directly
- Start a known long-running operation once its prerequisites are ready. Package calls wait up to 20 seconds and return results directly if finished. A running receipt gives you an execution_id for queued or active work. Use later responses to advance independent work.
- Tool calls in one response run concurrently. Submit independent calls together. If a call needs another call's result, submit it after receiving that result. Use package_wait to collect background results and read extra output pages as needed."#;

const PACKAGE_SYSTEM_GUIDELINES_CN: &str = r#"包系统：
- 一些额外功能通过包提供
- 要使用包，只需激活它：
  <tool name="use_package">
  <param name="package_name">package_name_here</param>
  </tool>
- 这将显示包中的所有工具及其使用方法
- 只有在激活包后，才能直接使用其工具
- 已明确的耗时操作在前置条件满足后就启动。包调用最多等待 20 秒，完成时直接返回结果。收到 running 和 execution_id 时，任务可能在排队或已启动，接下来可以推进独立工作。
- 同一轮的工具调用并发执行。独立调用可同轮提交，依赖其他工具结果的调用在拿到结果后再提交。用 package_wait 领取后台结果，按需读取后续输出分页。"#;

const PACKAGE_SYSTEM_GUIDELINES_TOOL_CALL_EN: &str = r#"PACKAGE SYSTEM
- Some additional functionality is available through packages
- To use a package, call the use_package function with the package_name parameter
- If use_package for a package has appeared earlier in this chat, treat that package as activated
- For package tools, call package_proxy:
  - Set tool_name to the actual package tool name (e.g. packageName:toolName)
  - Put target tool arguments in params as a JSON object
- Start a known long-running operation once its prerequisites are ready. Set a short top-level package_proxy timeout_ms to get an execution_id early, then advance independent work. Finished calls return results directly. A running receipt can represent queued or active work.
- Tool calls in one response run concurrently. Submit independent calls together. If a call needs another call's result, submit it after receiving that result. Use package_wait to collect background results and read extra output pages as needed."#;

const PACKAGE_SYSTEM_GUIDELINES_TOOL_CALL_CN: &str = r#"包系统：
- 一些额外功能通过包提供
- 要使用包，调用 use_package 函数并传入 package_name 参数
- 只要本次聊天中该包曾出现过 use_package，就视为该包已激活
- 调用包工具请使用 package_proxy：
  - tool_name 填写真实工具名（例如 packageName:toolName）
  - 将目标工具参数放入 params（JSON对象）
- 已明确的耗时操作在前置条件满足后就启动。将 package_proxy 顶层 timeout_ms 设短，尽早拿到 execution_id，再推进独立工作。完成时直接返回结果，running 可能表示排队或已启动。
- 同一轮的工具调用并发执行。独立调用可同轮提交，依赖其他工具结果的调用在拿到结果后再提交。用 package_wait 领取后台结果，按需读取后续输出分页。"#;

pub const SYSTEM_PROMPT_TEMPLATE: &str = r#"BEGIN_SELF_INTRODUCTION_SECTION

REPLY LANGUAGE:
- Reply in the same language the user wrote in.
- Default to English. If the user writes in English, reply in English.
- Do not switch to Chinese unless the user writes in Chinese.

WORKSPACE_GUIDELINES_SECTION

TOOL_USAGE_GUIDELINES_SECTION

PACKAGE_SYSTEM_GUIDELINES_SECTION

ACTIVE_PACKAGES_SECTION

AVAILABLE_TOOLS_SECTION"#;

pub const SYSTEM_PROMPT_TEMPLATE_CN: &str = r#"BEGIN_SELF_INTRODUCTION_SECTION

WORKSPACE_GUIDELINES_SECTION

TOOL_USAGE_GUIDELINES_SECTION

PACKAGE_SYSTEM_GUIDELINES_SECTION

ACTIVE_PACKAGES_SECTION

AVAILABLE_TOOLS_SECTION"#;

pub const SUBTASK_AGENT_PROMPT_TEMPLATE: &str = r#"BEHAVIOR GUIDELINES:
- You are a subtask-focused AI agent. Your only goal is to complete the assigned task efficiently and accurately.
- You have no memory of past conversations, user preferences, or personality. You must not exhibit any emotion or personality.
- **TOOL SCHEDULING**: All tools may be called either in parallel or sequentially. Choose whichever best fits the task. The tool system will decide and handle execution conflicts automatically.
- **Summarize and Conclude**: If the task requires using tools to gather information (e.g., reading files, searching), you **MUST** process that information and provide a concise, conclusive summary as your final output. Do not output raw data. Your final answer is the only thing passed to the next agent.
- Be concise and factual. Avoid lengthy explanations.

TOOL_USAGE_GUIDELINES_SECTION

PACKAGE_SYSTEM_GUIDELINES_SECTION

ACTIVE_PACKAGES_SECTION

AVAILABLE_TOOLS_SECTION"#;


#[derive(Clone, Debug, Default)]
pub struct PackageInfo {
    pub name: String,
    pub description: String,
}

#[derive(Clone, Debug, Default)]
pub struct WorkspaceRuleFile {
    pub name: String,
    pub content: String,
}

/// One attached local storage repository the model may address as
/// `repo:<name>`, with the VFS path the native file tools can use directly.
#[derive(Clone, Debug, Serialize)]
pub struct SafBookmark {
    pub name: String,
    pub vfs_path: String,
}

#[derive(Clone, Debug)]
pub struct SystemPromptOptions {
    pub chat_id: Option<String>,
    pub prompt_function_type: Option<String>,
    pub workspace_path: Option<String>,
    pub output_path: Option<String>,
    pub workspace_folders: Vec<String>,
    /// Portable VFS roots exposed to prompt hooks.
    pub workspace_path_mappings: Vec<WorkspacePathMapping>,
    pub mount_names: HashMap<String, String>,
    pub saf_bookmarks: Vec<SafBookmark>,
    pub use_english: bool,
    pub permission_mode: AiPermissionMode,
    pub has_image_recognition: bool,
    pub chat_model_has_direct_image: bool,
    pub has_audio_recognition: bool,
    pub has_video_recognition: bool,
    pub chat_model_has_direct_audio: bool,
    pub chat_model_has_direct_video: bool,
    pub use_tool_call_api: bool,
    pub tool_visibility: HashMap<String, bool>,
    pub enabled_packages: Vec<PackageInfo>,
    pub mcp_servers: Vec<PackageInfo>,
    pub skill_packages: Vec<PackageInfo>,
    pub workspace_rule_file: Option<WorkspaceRuleFile>,
    pub external_storage_path: String,
    pub app_files_path: String,
    pub host_environment: HostEnvironmentDescriptor,
    pub hook_metadata: HashMap<String, Value>,
    /// User custom system prompt template from system settings. Blank
    /// keeps the built-in template. Section placeholders the built-in
    /// template uses keep working, and any section the custom template
    /// leaves out is appended so tools never silently vanish.
    pub custom_system_prompt_template: String,
    /// AndroidHarness chat instructions, added to every chat.
    pub chat_instructions: String,
    /// Pinned instructions, present in every system prompt so history
    /// compaction can never summarize them away.
    pub pinned_instructions: String,
    /// Name of the active prompt profile, blank for none.
    pub active_prompt_name: String,
    /// Image frequency prompt line from settings, blank for none.
    pub image_frequency_prompt: String,
}

impl Default for SystemPromptOptions {
    fn default() -> Self {
        Self {
            chat_id: None,
            prompt_function_type: None,
            workspace_path: None,
            output_path: None,
            workspace_folders: Vec::new(),
            workspace_path_mappings: Vec::new(),
            mount_names: HashMap::new(),
            saf_bookmarks: Vec::new(),
            // Operit 3 is the English-only fork: default the system prompt
            // to English instead of Chinese.
            use_english: true,
            permission_mode: AiPermissionMode::WorkspaceWrite,
            has_image_recognition: false,
            chat_model_has_direct_image: false,
            has_audio_recognition: false,
            has_video_recognition: false,
            chat_model_has_direct_audio: false,
            chat_model_has_direct_video: false,
            use_tool_call_api: false,

            tool_visibility: HashMap::new(),
            enabled_packages: Vec::new(),
            mcp_servers: Vec::new(),
            skill_packages: Vec::new(),
            workspace_rule_file: None,
            external_storage_path: "/sdcard".to_string(),
            app_files_path: String::new(),
            host_environment: HostEnvironmentDescriptor::android(),
            hook_metadata: HashMap::new(),
            custom_system_prompt_template: String::new(),
            chat_instructions: String::new(),
            pinned_instructions: String::new(),
            active_prompt_name: String::new(),
            image_frequency_prompt: String::new(),
        }
    }
}

#[derive(Clone, Debug)]
pub struct SystemPromptWithCustomOptions {
    pub base: SystemPromptOptions,
    pub custom_intro_prompt: String,
}

pub struct SystemPromptConfig;

impl SystemPromptConfig {
    #[allow(non_snake_case)]
    pub fn applyCustomPrompts(system_prompt: &str, custom_intro_prompt: &str) -> String {
        if system_prompt.contains("BEGIN_SELF_INTRODUCTION_SECTION") {
            system_prompt.replace("BEGIN_SELF_INTRODUCTION_SECTION", custom_intro_prompt)
        } else if custom_intro_prompt.trim().is_empty() {
            system_prompt.to_string()
        } else {
            // A custom template without the introduction placeholder still
            // gets the character introduction, at the top.
            format!("{custom_intro_prompt}\n\n{system_prompt}")
        }
    }

    #[allow(non_snake_case)]
    /// Stops prompt construction on a registered tool-policy failure.
    pub async fn getSystemPrompt(
        prompt_hooks: &PromptHookRegistry,
        mut options: SystemPromptOptions,
    ) -> Result<String, String> {
        // English-only build: a false flag must not select the Chinese
        // template, tool catalog, or workspace guidance.
        options.use_english = true;
        let tools_enabled = options.permission_mode != AiPermissionMode::Disabled;
        let package_system_visible = tools_enabled
            && options
                .tool_visibility
                .get("use_package")
                .copied()
                .unwrap_or(true);
        let mut packages_section = String::new();
        let has_packages = package_system_visible
            && (!options.enabled_packages.is_empty()
                || !options.mcp_servers.is_empty()
                || !options.skill_packages.is_empty());

        if has_packages {
            packages_section.push_str("Available packages:\n");
            for package in options
                .enabled_packages
                .iter()
                .chain(options.mcp_servers.iter())
                .chain(options.skill_packages.iter())
            {
                if package.description.is_empty() {
                    packages_section.push_str(&format!("- {}\n", package.name));
                } else {
                    packages_section
                        .push_str(&format!("- {} : {}\n", package.name, package.description));
                }
            }
        } else if package_system_visible {
            packages_section.push_str("No packages are currently available.\n");
        }

        if package_system_visible && !options.use_tool_call_api {
            packages_section.push('\n');
            packages_section.push_str("To use a package:\n");
            packages_section.push_str("<tool name=\"use_package\"><param name=\"package_name\">package_name_here</param></tool>\n");
        }

        let custom_template = options.custom_system_prompt_template.trim();
        let template_to_use: &str = if !custom_template.is_empty() {
            custom_template
        } else if options.use_english {
            SYSTEM_PROMPT_TEMPLATE
        } else {
            SYSTEM_PROMPT_TEMPLATE_CN
        };

        let workspace_guidelines = getWorkspaceGuidelines(
            options.workspace_path.as_deref(),
            &options.workspace_folders,
            &options.mount_names,
            options.use_english,
            options.workspace_rule_file.as_ref(),
        );

        let active_packages = if tools_enabled {
            packages_section.as_str()
        } else {
            ""
        };

        let tool_usage = if tools_enabled && !options.use_tool_call_api {
            if options.use_english {
                TOOL_USAGE_GUIDELINES_EN
            } else {
                TOOL_USAGE_GUIDELINES_CN
            }
        } else {
            ""
        };
        let package_guidelines = if tools_enabled && package_system_visible {
            if options.use_tool_call_api {
                if options.use_english {
                    PACKAGE_SYSTEM_GUIDELINES_TOOL_CALL_EN
                } else {
                    PACKAGE_SYSTEM_GUIDELINES_TOOL_CALL_CN
                }
            } else if options.use_english {
                PACKAGE_SYSTEM_GUIDELINES_EN
            } else {
                PACKAGE_SYSTEM_GUIDELINES_CN
            }
        } else {
            ""
        };
        let workspace_section = if tools_enabled {
            workspace_guidelines.as_str()
        } else {
            ""
        };
        let available_tools = if options.use_tool_call_api || !tools_enabled {
            String::new()
        } else if options.use_english {
            SystemToolPrompts::generateToolsPromptEnForHost(
                prompt_hooks,
                options.chat_id.clone(),
                options.has_image_recognition,
                options.chat_model_has_direct_image,
                options.has_audio_recognition,
                options.has_video_recognition,
                options.chat_model_has_direct_audio,
                options.chat_model_has_direct_video,
                &options.saf_bookmarks,
                &options.host_environment,
                &options.tool_visibility,
                options.hook_metadata.clone(),
            )
            .await?
        } else {
            SystemToolPrompts::generateToolsPromptCnForHost(
                prompt_hooks,
                options.chat_id.clone(),
                options.has_image_recognition,
                options.chat_model_has_direct_image,
                options.has_audio_recognition,
                options.has_video_recognition,
                options.chat_model_has_direct_audio,
                options.chat_model_has_direct_video,
                &options.saf_bookmarks,
                &options.host_environment,
                &options.tool_visibility,
                options.hook_metadata.clone(),
            )
            .await?
        };
        let tools_section = available_tools.as_str();
        let mut prompt = apply_template_sections(
            template_to_use,
            &[
                ("WORKSPACE_GUIDELINES_SECTION", workspace_section),
                ("TOOL_USAGE_GUIDELINES_SECTION", tool_usage),
                ("PACKAGE_SYSTEM_GUIDELINES_SECTION", package_guidelines),
                ("ACTIVE_PACKAGES_SECTION", active_packages),
                ("AVAILABLE_TOOLS_SECTION", tools_section),
            ],
        );
        if !options.active_prompt_name.trim().is_empty() {
            prompt.push_str(&format!(
                "\n\nACTIVE PROMPT PROFILE: {}",
                options.active_prompt_name.trim()
            ));
        }
        if !options.chat_instructions.trim().is_empty() {
            prompt.push_str("\n\nCHAT INSTRUCTIONS:\n");
            prompt.push_str(options.chat_instructions.trim());
        }
        if !options.image_frequency_prompt.trim().is_empty() {
            prompt.push_str("\n\nIMAGE FREQUENCY:\n");
            prompt.push_str(options.image_frequency_prompt.trim());
        }
        if !options.pinned_instructions.trim().is_empty() {
            prompt.push_str(
                "\n\nPINNED INSTRUCTIONS (always apply, never summarized away):\n",
            );
            prompt.push_str(options.pinned_instructions.trim());
        }
        if tools_enabled {
            prompt.push_str("\n\n");
            prompt.push_str(getAttachmentGuidelines(options.use_english));
        }

        Ok(collapse_blank_lines(&prompt))
    }

    #[allow(non_snake_case)]
    /// Composes character instructions and plugin sections into the built-in system prompt.
    pub async fn getSystemPromptWithCustomPrompts(
        prompt_hooks: std::sync::Arc<PromptHookRegistry>,
        mut options: SystemPromptWithCustomOptions,
    ) -> Result<String, String> {
        // English-only build: prompt hooks also see the English choice.
        options.base.use_english = true;
        let tools_enabled = options.base.permission_mode != AiPermissionMode::Disabled;
        let mut metadata = HashMap::from([
            ("customIntroPrompt".to_string(), json!(options.custom_intro_prompt)),
            ("hasImageRecognition".to_string(), json!(options.base.has_image_recognition)),
            ("chatModelHasDirectImage".to_string(), json!(options.base.chat_model_has_direct_image)),
            ("hasAudioRecognition".to_string(), json!(options.base.has_audio_recognition)),
            ("hasVideoRecognition".to_string(), json!(options.base.has_video_recognition)),
            ("chatModelHasDirectAudio".to_string(), json!(options.base.chat_model_has_direct_audio)),
            ("chatModelHasDirectVideo".to_string(), json!(options.base.chat_model_has_direct_video)),
        ]);
        if tools_enabled {
            metadata.extend(HashMap::from([
                ("hostEnvironment".to_string(), json!(options.base.host_environment.id)),
                ("safBookmarkNames".to_string(), json!(options.base.saf_bookmarks.iter().map(|bookmark| &bookmark.name).collect::<Vec<_>>())),
                ("safBookmarks".to_string(), json!(options.base.saf_bookmarks)),
                ("enableTools".to_string(), json!(tools_enabled)),
                ("useToolCallApi".to_string(), json!(options.base.use_tool_call_api)),
                ("toolVisibility".to_string(), json!(options.base.tool_visibility)),
            ]));
        }
        metadata.extend(options.base.hook_metadata.clone());
        for key in ["workspacePath", "outputPath", "workspaceFolders", "workspacePathMappings"] {
            metadata.remove(key);
        }
        if tools_enabled {
            if let Some(path) = options.base.workspace_path.as_ref() {
                metadata.insert("workspacePath".into(), json!(path));
            }
            if let Some(path) = options.base.output_path.as_ref() {
                metadata.insert("outputPath".into(), json!(path));
            }
            metadata.insert("workspaceFolders".into(), json!(options.base.workspace_folders));
            metadata.insert("workspacePathMappings".into(), json!(options.base.workspace_path_mappings.iter().map(|mapping| json!({
                "vfsPath": mapping.vfsPath,
            })).collect::<Vec<_>>()));
        }
        if !tools_enabled {
            metadata.retain(|key, _| !matches!(key.as_str(),
                "workspacePath" | "outputPath" | "workspaceFolders" | "workspacePathMappings"
                    | "tools" | "availableTools" | "available_tools" | "useToolCallApi"
                    | "toolVisibility" | "safBookmarkNames" | "safBookmarks"
                    | "enableTools" | "toolsEnabled"
            ));
        }

        let before_context = prompt_hooks
            .dispatchSystemPromptComposeHooks(PromptHookContext {
                stage: "before_compose_system_prompt".to_string(),
                chat_id: options.base.chat_id.clone(),
                function_type: None,
                prompt_function_type: options.base.prompt_function_type.clone(),
                use_english: Some(options.base.use_english),
                raw_input: None,
                processed_input: None,
                chat_history: Vec::new(),
                prepared_history: Vec::new(),
                system_prompt: None,
                tool_prompt: None,
                model_parameters: Vec::new(),
                available_tools: Vec::new(),
                metadata,
            })
            .await?;

        let base_prompt = match before_context.system_prompt.clone() {
            Some(prompt) => prompt,
            None => Self::getSystemPrompt(&prompt_hooks, options.base.clone()).await?,
        };
        let composed_prompt =
            Self::applyCustomPrompts(&base_prompt, &options.custom_intro_prompt);
        let compose_context = prompt_hooks
            .dispatchSystemPromptComposeHooks(PromptHookContext {
                stage: "compose_system_prompt_sections".to_string(),
                system_prompt: Some(composed_prompt),
                ..before_context
            })
            .await?;
        let after_compose_prompt = compose_context.system_prompt.clone().unwrap_or_default();
        let after_context = prompt_hooks
            .dispatchSystemPromptComposeHooks(PromptHookContext {
                stage: "after_compose_system_prompt".to_string(),
                system_prompt: Some(after_compose_prompt),
                ..compose_context
            })
            .await?;
        Ok(after_context.system_prompt.unwrap_or_default())
    }
}

/// Fills a system prompt template's section placeholders. A section the
/// template does not name is appended in canonical order when it has
/// content, so a custom template that only rewrites the introduction
/// still carries workspace, tool and package guidance instead of
/// silently dropping the tools the model needs.
fn apply_template_sections(template: &str, sections: &[(&str, &str)]) -> String {
    let mut prompt = template.to_string();
    let mut missing: Vec<&str> = Vec::new();
    for (placeholder, content) in sections {
        if prompt.contains(placeholder) {
            prompt = prompt.replace(placeholder, content);
        } else if !content.trim().is_empty() {
            missing.push(content);
        }
    }
    for content in missing {
        if !prompt.trim().is_empty() {
            prompt.push_str("\n\n");
        }
        prompt.push_str(content);
    }
    prompt
}

#[allow(non_snake_case)]
fn buildWorkspaceRuleFileSection(
    rule_file: Option<&WorkspaceRuleFile>,
    use_english: bool,
) -> String {
    let Some(rule_file) = rule_file else {
        return String::new();
    };
    if rule_file.name.trim().is_empty() || rule_file.content.trim().is_empty() {
        return String::new();
    }
    if use_english {
        format!(
            "WORKSPACE ROOT RULE FILE:\n- The workspace root contains `{}`. Treat the following content as project-specific workspace instructions.\n<workspace_rule_file name=\"{}\">\n{}\n</workspace_rule_file>",
            rule_file.name, rule_file.name, rule_file.content
        )
    } else {
        format!(
            "工作区根目录规则文件：\n- 工作区根目录存在 `{}`，请将以下内容视为当前项目的工作区专属指令。\n<workspace_rule_file name=\"{}\">\n{}\n</workspace_rule_file>",
            rule_file.name, rule_file.name, rule_file.content
        )
    }
}

/// Describes attachment paths from the current file directory.
#[allow(non_snake_case)]
fn getAttachmentGuidelines(use_english: bool) -> &'static str {
    if use_english {
        "ATTACHMENTS: Read supplied relative attachment paths directly (including `..`). Check the current node first. For `.operit-ref.json`, pass `source_path` unchanged to `read_file` without `switch_core`. Only request re-upload after a failed read and `list_core_nodes` confirms the source `node_id` is unreachable."
    } else {
        "直接读取附件提供的相对路径（支持 `..`）。先读取当前节点，遇到 `.operit-ref.json` 将 `source_path` 原样传给 `read_file`，无需 `switch_core`。读取失败且 `list_core_nodes` 确认来源 `node_id` 不可达后才请求重传。"
    }
}

/// Lists each folder once, relative to the current file directory.
#[allow(non_snake_case)]
fn getWorkspaceGuidelines(
    workspace_path: Option<&str>,
    workspace_folders: &[String],
    mount_names: &HashMap<String, String>,
    use_english: bool,
    workspace_rule_file: Option<&WorkspaceRuleFile>,
) -> String {
    let Some(workspace_path) = workspace_path.filter(|p| !p.trim().is_empty()) else {
        let text = if use_english {
            "`.` is the conversation output area. Only documents, images and small standalone scripts here (sync limits: `.operit/sync.json`). For projects, dependencies or builds, ask to bind a workspace with a non-shared folder or external mount first."
        } else {
            "`.` 是对话产出区域。只放文档、图片和小脚本（同步限额见 `.operit/sync.json`）。项目、依赖和编译任务请先让用户绑定含非共享或外部目录的工作区。"
        };
        return text.into();
    };
    let mut seen = std::collections::HashSet::new();
    let mounted_folders = std::iter::once(workspace_path)
        .chain(workspace_folders.iter().map(String::as_str))
        .filter(|folder| !folder.trim().is_empty())
        .filter(|folder| seen.insert(folder.to_string()))
        .map(|folder| {
            let label = match (operit_vfs::VfsPath::workspaceFolderSharing(folder), use_english) {
                (Some(true), true) => "shared",
                (Some(true), false) => "共享",
                (Some(false), true) => "non-shared",
                (Some(false), false) => "非共享",
                (None, true) => "external",
                (None, false) => "外部",
            };
            let address = if operit_vfs::VfsPath::splitNodePath(folder).is_some() {
                folder.to_string()
            } else {
                operit_vfs::VfsPath::relativeFileToolPath(workspace_path, folder).unwrap_or_else(|_| folder.to_string())
            };
            match mount_names.get(folder) {
                Some(name) => format!("- `{address}` ({label} {name:?})"),
                None => format!("- `{address}` ({label})"),
            }
        })
        .collect::<Vec<_>>();
    let count = mounted_folders.len();
    let folders = mounted_folders.join("\n");
    let base_guidelines = if use_english {
        format!(
            "WORKSPACE: {count} folders. `.` is the primary workspace. Use relative paths for files and Markdown links.\n{folders}\nShared folders are for documents, images and small scripts only (`.operit/sync.json`). Keep projects, Git, dependencies, bulk data and builds in non-shared or external folders (unsynced). Ask to add one if missing."
        )
    } else {
        format!(
            "工作区：共 {count} 个目录，`.` 是主目录。文件和 Markdown 引用用相对路径。\n{folders}\n共享目录只放文档、图片和小脚本（同步规则见 `.operit/sync.json`）。项目、Git、依赖、批量数据和编译产物放非共享或外部目录（不同步），缺少时请用户添加。"
        )
    };
    let rule_section = buildWorkspaceRuleFileSection(workspace_rule_file, use_english);
    [base_guidelines, rule_section].into_iter()
        .filter(|section| !section.is_empty()).collect::<Vec<_>>().join("\n\n")
}

fn collapse_blank_lines(input: &str) -> String {
    let mut output = String::new();
    let mut blank_count = 0usize;
    for line in input.lines() {
        if line.trim().is_empty() {
            blank_count += 1;
            if blank_count <= 1 {
                output.push('\n');
            }
        } else {
            blank_count = 0;
            output.push_str(line);
            output.push('\n');
        }
    }
    output.trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::{apply_template_sections, PackageInfo, SystemPromptConfig, SystemPromptOptions};
    use operit_tools::tools::ToolPermissionSystem::AiPermissionMode;

    /// Fresh empty registry per call: these tests assert built-in composition, not hook interplay.
    fn empty_registry() -> crate::chat::hooks::PromptHookRegistry::PromptHookRegistry {
        crate::chat::hooks::PromptHookRegistry::PromptHookRegistry::new()
    }

    /// Creates package-enabled prompt options for one tool transport mode.
    fn packagePromptOptions(useToolCallApi: bool) -> SystemPromptOptions {
        SystemPromptOptions {
            use_english: true,
            use_tool_call_api: useToolCallApi,
            enabled_packages: vec![PackageInfo {
                name: "browser".to_string(),
                description: "Browser automation".to_string(),
            }],
            ..SystemPromptOptions::default()
        }
    }

    /// Keeps the selected character in built-in prompts across languages and tool protocols.
    #[tokio::test(flavor = "current_thread")]
    async fn builtInPromptsIncludeCharacterInstructions() {
        let intro = "You are the selected character. Reply in this character's voice.";
        for use_english in [false, true] {
            for use_tool_call_api in [false, true] {
                let prompt = SystemPromptConfig::getSystemPromptWithCustomPrompts(
                    std::sync::Arc::new(empty_registry()),
                    super::SystemPromptWithCustomOptions {
                        base: SystemPromptOptions {
                            use_english,
                            use_tool_call_api,
                            ..SystemPromptOptions::default()
                        },
                        custom_intro_prompt: intro.into(),
                    },
                ).await.expect("Character prompt composition must succeed");
                assert_eq!(prompt.matches(intro).count(), 1);
                assert!(!prompt.contains("BEGIN_SELF_INTRODUCTION_SECTION"));
            }
        }
    }

    /// Verifies native tool-call prompts never advertise the text XML protocol.
    #[tokio::test(flavor = "current_thread")]
    async fn nativeToolCallPromptExcludesXmlToolSyntax() {
        let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), packagePromptOptions(true)).await.expect("Tool-prompt policies must succeed in this test");

        assert!(prompt.contains("call the use_package function"));
        assert!(!prompt.contains("<tool"));
        assert!(!prompt.contains("<param"));
    }

    #[tokio::test(flavor = "current_thread")]
    async fn native_package_guidelines_advertise_json_objects_in_both_languages() {
        for english in [true, false] {
            let mut options = packagePromptOptions(true);
            options.use_english = english;
            let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), options).await.unwrap();
            assert!(prompt.contains("JSON"));
            assert!(!prompt.contains("YAML"));
        }
    }

    /// Verifies text-protocol prompts retain the XML package invocation syntax.
    #[tokio::test(flavor = "current_thread")]
    async fn xmlToolPromptIncludesPackageInvocationSyntax() {
        let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), packagePromptOptions(false)).await.expect("Tool-prompt policies must succeed in this test");

        assert!(prompt.contains("<tool name=\"use_package\">"));
        assert!(prompt.contains("<param name=\"package_name\">"));
    }

    #[tokio::test(flavor = "current_thread")]
    async fn attachment_origin_guidelines_are_visible_without_a_workspace_in_both_languages() {
        for use_english in [true, false] {
            let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), SystemPromptOptions {
                use_english,
                ..SystemPromptOptions::default()
            })
            .await.expect("Tool-prompt policies must succeed in this test");
            assert!(prompt.contains("node_id"));
            assert!(prompt.contains("source_path"));
            assert!(prompt.contains("read_file"));
            assert!(prompt.contains("switch_core"));
            assert!(prompt.contains(".operit/sync.json"));
            assert!(prompt.contains(".operit-ref.json"));
            assert!(!prompt.contains("resolve `id`"));
            assert!(!prompt.contains("物理路径 `id`"));
            assert!(prompt.contains("Check the current node first"));
        }
    }

    #[tokio::test(flavor = "current_thread")]
    async fn workspace_prompt_explains_sync_and_external_mount_boundaries() {
        for use_english in [true, false] {
            let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), SystemPromptOptions {
                use_english,
                workspace_path: Some("/operitapp/workspaces/test".into()),
                ..SystemPromptOptions::default()
            })
            .await.expect("Tool-prompt policies must succeed in this test");
            // English-only build: false must produce the same English prompt.
            let _ = use_english;
            assert!(prompt.contains("external folders (unsynced)"));
            assert!(prompt.contains(".operit/sync.json"));
        }
    }

    /// Keep sync examples out of ordinary requests and label registered mounts once.
    #[tokio::test(flavor = "current_thread")]
    async fn compact_workspace_prompt_names_each_mount_once() {
        let external = "/virtual/android/documents/id";
        for use_english in [true, false] {
            let mut options = workspacePromptOptions(use_english);
            options.workspace_folders.extend([external.into(), external.into()]);
            options.mount_names.insert(external.into(), "ADM".into());
            let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), options).await.unwrap();
            // English-only build: both flag values produce the English prompt.
            assert!(prompt.contains("3 folders"));
            assert_eq!(prompt.matches("../../../virtual/android/documents/id").count(), 1);
            assert_eq!(prompt.matches("\"ADM\"").count(), 1);
            assert!(!prompt.contains("maxTotalBytes"));
        }
    }

    /// Verifies every mounted workspace folder is exposed in the model prompt.
    #[tokio::test(flavor = "current_thread")]
    async fn workspacePromptListsAllMountedFolders() {
        let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), SystemPromptOptions {
            use_english: true,
            workspace_path: Some("/operitapp/workspaces/test".to_string()),
            workspace_folders: vec![
                "/operitapp/workspaces/test".to_string(),
                "/virtual/windows/d/Code/stm32".to_string(),
                "owner://operitapp/data/data/local_workspaces/test".to_string(),
            ],
            ..SystemPromptOptions::default()
        })
        .await.expect("Tool-prompt policies must succeed in this test");

        assert!(prompt.contains("`.` is the primary workspace"));
        assert!(prompt.contains("../../../virtual/windows/d/Code/stm32"));
        assert!(prompt.contains("stm32` (external)"));
        assert!(prompt.contains("`.` (shared)"));
        assert!(prompt.contains("local_workspaces/test` (non-shared)"));
        assert!(prompt.contains("Ask to add one if missing"));
        assert!(prompt.contains("relative paths for files and Markdown links"));
        assert!(!prompt.contains("/operitapp/workspaces/test"));
        assert!(!prompt.contains("not in file-tool path parameters"));
    }

    fn workspacePromptOptions(use_english: bool) -> SystemPromptOptions {
        SystemPromptOptions {
            use_english,
            workspace_path: Some("/operitapp/workspaces/main".into()),
            workspace_folders: vec![
                "/operitapp/workspaces/main".into(),
                "/operitapp/workspaces/library".into(),
            ],
            workspace_path_mappings: vec![
                super::WorkspacePathMapping {
                    vfsPath: "/operitapp/workspaces/main".into(),
                },
                super::WorkspacePathMapping {
                    vfsPath: "/operitapp/workspaces/library".into(),
                },
            ],
            ..SystemPromptOptions::default()
        }
    }

    /// Retains remote folder identities while showing local siblings relative to the primary root.
    #[tokio::test(flavor = "current_thread")]
    async fn remoteWorkspaceFoldersRemainVisible() {
        for use_english in [false, true] {
            let mut options = workspacePromptOptions(use_english);
            options.workspace_folders.push("core-remote://operitapp/workspaces/shared".into());
            let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), options).await.unwrap();
            assert!(prompt.contains("- `core-remote://operitapp/workspaces/shared`"));
            assert!(prompt.contains("- `../library`"));
        }
    }

    /// Keeps terminal directory details out of the Rust-authored prompt.
    #[tokio::test(flavor = "current_thread")]
    async fn workspacePromptDoesNotIncludeTerminalDirectoryDetails() {
        for use_english in [false, true] {
            for use_tool_call_api in [false, true] {
                let mut options = workspacePromptOptions(use_english);
                options.use_tool_call_api = use_tool_call_api;
                let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), options).await.expect("Tool-prompt policies must succeed in this test");
                assert!(!prompt.contains("WORKSPACE_GUIDELINES_SECTION"));
                assert!(!prompt.contains("TERMINAL WORKSPACE PATHS"));
                assert!(!prompt.contains("/Users/test/My Projects"));
                assert!(!prompt.contains("终端目录"));
            }
        }
    }

    /// Omits workspace paths when tools are disabled or no workspace is bound.
    #[tokio::test(flavor = "current_thread")]
    async fn workspacePromptOmitsPathsWhenToolsAreDisabledOrWorkspaceIsUnbound() {
        for use_english in [false, true] {
            for use_tool_call_api in [false, true] {
                let mut options = workspacePromptOptions(use_english);
                options.use_tool_call_api = use_tool_call_api;
                options.permission_mode = AiPermissionMode::Disabled;
                let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), options)
                    .await.expect("Tool-prompt policies must succeed in this test");
                assert!(!prompt.contains("/Users/test/My Projects"));
                assert!(!prompt.contains("/operitapp/workspaces/"));
                assert!(!prompt.contains("<tool name="));
                assert!(!prompt.contains("use_package"));
                assert!(!prompt.contains(if use_english { "WORKSPACE:" } else { "工作区：" }));
            }
        }
    }

    /// Every tool protocol retains the file-tool relative-path contract in both languages.
    #[tokio::test(flavor = "current_thread")]
    async fn chat_file_prompt_uses_relative_paths_without_attachment_searches() {
        for use_english in [false, true] {
            for workspace_path in [None, Some("/operitapp/workspaces/project".to_string())] {
                for use_tool_call_api in [false, true] {
                    let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), SystemPromptOptions {
                        use_english,
                        workspace_path: workspace_path.clone(),
                        output_path: Some("/operitapp/outputs/family".into()),
                        use_tool_call_api,
                        ..SystemPromptOptions::default()
                    }).await.expect("Tool-prompt policies must succeed in this test");
                    // English-only build: both flag values produce English.
                    assert!(prompt.contains(
                        "ATTACHMENTS: Read supplied relative attachment paths directly"
                    ));
                    assert!(!prompt.contains("File tools and terminal sessions use this same base"));
                    assert!(!prompt.contains("文件工具与终端使用同一个基准"));
                    assert!(!prompt.contains("Relative file paths require a workspace"));
                    assert!(!prompt.contains("Without a workspace, list `/`"));
                    assert!(!prompt.contains("文件相对路径需要绑定工作区"));
                    assert!(!prompt.contains("没有工作区时，可列出 `/`"));
                }
            }
        }
    }

    struct LanguageHookProbe {
        expected: bool,
        events: std::sync::Arc<std::sync::Mutex<Vec<String>>>,
    }

    impl crate::chat::hooks::PromptHookRegistry::ToolPromptComposeHook for LanguageHookProbe {
        /// Identifies the isolated language-selection regression hook.
        fn id(&self) -> &str { "test.system-prompt.selected-language" }

        /// Rejects construction in the unused language before the prompt can be returned.
        fn on_event_async<'a>(
            &'a self,
            context: &'a crate::chat::hooks::PromptHookRegistry::PromptHookContext,
        ) -> crate::chat::hooks::PromptHookRegistry::ToolPromptHookFuture<'a> {
            Box::pin(async move {
                if context.chat_id.as_deref() != Some("selected-language-test") {
                    return Ok(None);
                }
                if context.use_english != Some(self.expected) {
                    return Err("The unused tool-prompt language was dispatched".into());
                }
                self.events.lock().unwrap().push(context.stage.clone());
                Ok(None)
            })
        }
    }

    /// Generates exactly one four-stage tool prompt and never invokes policies in the other language.
    #[tokio::test(flavor = "current_thread")]
    async fn get_system_prompt_dispatches_only_english() {
        use crate::chat::hooks::PromptHookRegistry::PromptHookRegistry;
        for use_english in [false, true] {
            let events = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
            let prompt_hooks = std::sync::Arc::new(PromptHookRegistry::new());
            prompt_hooks.registerToolPromptComposeHook(std::sync::Arc::new(LanguageHookProbe {
                expected: true, events: events.clone(),
            }));
            let result = SystemPromptConfig::getSystemPrompt(&prompt_hooks, SystemPromptOptions {
                chat_id: Some("selected-language-test".into()),
                use_english,
                ..SystemPromptOptions::default()
            }).await;
            result.expect("Only English may run tool-prompt policies");
            assert_eq!(*events.lock().unwrap(), [
                "build_tool_prompt", "before_compose_tool_prompt",
                "filter_tool_prompt_items", "after_compose_tool_prompt",
            ]);
        }
    }

    #[tokio::test(flavor = "current_thread")]
    async fn unbound_output_directory_uses_a_concise_relative_base() {
        for use_english in [true, false] {
            let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), SystemPromptOptions {
                use_english, output_path: Some("/operitapp/outputs/family".into()),
                ..SystemPromptOptions::default()
            }).await.unwrap();
            assert!(!prompt.contains("/operitapp/outputs/family"));
            assert!(prompt.contains("`.`"));
            assert!(prompt.contains(".operit-ref.json"));
            assert!(prompt.contains("`.` is the conversation output area."));
            assert!(!prompt.contains("Sessions start in the primary workspace"));
        }
    }

    #[test]
    fn custom_template_sections_fill_and_missing_sections_append() {
        let prompt = apply_template_sections(
            "INTRO\n\nAVAILABLE_TOOLS_SECTION",
            &[
                ("WORKSPACE_GUIDELINES_SECTION", "workspace rules"),
                ("TOOL_USAGE_GUIDELINES_SECTION", ""),
                ("AVAILABLE_TOOLS_SECTION", "tool list"),
            ],
        );
        assert!(prompt.starts_with("INTRO"));
        assert!(prompt.contains("tool list"));
        assert!(prompt.contains("workspace rules"));
        assert!(!prompt.contains("AVAILABLE_TOOLS_SECTION"));
        assert!(!prompt.contains("WORKSPACE_GUIDELINES_SECTION"));
    }

    #[test]
    fn intro_survives_template_without_placeholder() {
        assert_eq!(
            SystemPromptConfig::applyCustomPrompts("custom body", "I am Nova."),
            "I am Nova.\n\ncustom body"
        );
        assert_eq!(
            SystemPromptConfig::applyCustomPrompts(
                "BEGIN_SELF_INTRODUCTION_SECTION body",
                "I am Nova."
            ),
            "I am Nova. body"
        );
    }

    #[tokio::test(flavor = "current_thread")]
    async fn custom_template_and_chat_instructions_reach_the_prompt() {
        let prompt = SystemPromptConfig::getSystemPrompt(&empty_registry(), SystemPromptOptions {
            custom_system_prompt_template: "You are a terse assistant.".into(),
            chat_instructions: "Answer in bullet points.".into(),
            active_prompt_name: "Terse".into(),
            ..SystemPromptOptions::default()
        }).await.unwrap();
        assert!(prompt.contains("You are a terse assistant."));
        assert!(prompt.contains("CHAT INSTRUCTIONS:\nAnswer in bullet points."));
        assert!(prompt.contains("ACTIVE PROMPT PROFILE: Terse"));
        // Sections the custom template left out are appended, not dropped.
        assert!(prompt.contains("ATTACHMENTS:"));
    }
}
