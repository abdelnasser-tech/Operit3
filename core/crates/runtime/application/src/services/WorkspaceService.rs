use std::sync::Arc;

use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use operit_store::RuntimeStorePaths::RuntimeStorePaths;
use operit_util::RuntimeStorageLayout::WORKSPACE_DIR_PATH;
use serde::{Deserialize, Serialize};

use crate::ui::features::chat::webview::workspace::process::GitIgnoreFilter::GitIgnoreFilter;
use operit_host_api::HostManager::HostManager;
use operit_model::Workspace::{
    ChatWorkspaceGrant, Workspace, WorkspaceFolder, WorkspaceKind,
};
use operit_store::dao::ChatDao::ChatDao;
use operit_store::db::AppDatabase::AppDatabase;
use operit_store::repository::WorkspacePreferenceStore::WorkspacePreferenceStore;
use operit_tools::tools::AIToolHandler::AIToolHandler;
use operit_tools::tools::ToolResultDataClasses::{FileExistsData, FileEntry, ToolResultData};
use operit_tools::ToolExecutionManager::{AITool, ToolParameter};
use operit_tools::files::RemoteFileGateway::{FILE_SOURCE_NODE, FILE_LOCAL_ONLY, FILE_PREFER_LOCAL};
use operit_util::FileUtils::FileUtils;
use operit_vfs::VfsPath;

const MAX_MENTION_FILE_SUGGESTIONS: usize = 10;

/// File metadata returned when browsing a chat workspace.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceFileEntry {
    pub name: String,
    pub path: String,
    pub relativePath: String,
    pub isDirectory: bool,
    pub size: i64,
    pub lastModified: String,
}

/// Base64-encoded file bytes returned through the workspace bridge.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceFileBytes {
    pub base64Content: String,
}

/// Runtime workspace entry shown in workspace management views.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceManagementEntry {
    pub name: String,
    pub fullPath: String,
    pub size: i64,
}

/// Aggregate workspace-management state for bound and unbound workspaces.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceManagementSummary {
    pub chatHistoryCount: i32,
    pub boundChatCount: i32,
    pub workspaceRoot: String,
    pub unboundWorkspaces: Vec<WorkspaceManagementEntry>,
}

/// Provides chat-bound workspace file operations through the virtual file system.
#[derive(Clone)]
pub struct WorkspaceService {
    chatDao: ChatDao,
    workspaceStore: WorkspacePreferenceStore,
    toolHandler: AIToolHandler,
    runtimeStorageHost: Arc<dyn operit_host_api::RuntimeStorageHost>,
    runtimeSqliteHost: Arc<dyn operit_host_api::RuntimeSqliteHost>,
    taskSchedulerHost: Option<Arc<dyn operit_host_api::HostRuntimeTaskSchedulerHost>>,
}

impl WorkspaceService {
    /// Observes local managed-file materialization without contacting source peers.
    pub fn materializedFilesRevisionFlow(&self) -> operit_store::PreferencesDataStore::StateFlow<i64> {
        self.workspaceSyncStore().materializedFilesRevisionFlow()
    }

    /// Reads an address through the same routing and VFS as all file operations.
    /// Received files are local; sourceNode is only a fallback for absent content.
    pub fn readFileBytes(&self, path: String, directory: Option<String>, sourceNode: Option<String>, localOnly: bool, preferLocal: bool)
        -> impl std::future::Future<Output = Result<operit_link::CoreBuffer, String>> + 'static {
        let service = self.clone();
        async move {
            let path = VfsPath::resolveAddress(directory.as_deref(), &path)?;
            let parameters = [("path", path.as_str()), (FILE_SOURCE_NODE, sourceNode.as_deref().unwrap_or("")),
                (FILE_LOCAL_ONLY, if localOnly { "true" } else { "false" }),
                (FILE_PREFER_LOCAL, if preferLocal { "true" } else { "false" })];
            let ToolResultData::BinaryFileContentData(bytes) = service.fileTool("read_file_binary", &parameters).await? else {
                return Err("File service returned invalid binary content".into());
            };
            STANDARD.decode(bytes.contentBase64).map(|bytes| operit_link::CoreBuffer(bytes.into())).map_err(|e| e.to_string())
        }
    }

    /// Reports whether the current peer still needs to materialize received file content.
    pub fn fileNeedsDownload(&self, path: String) -> Result<bool, String> {
        let address = VfsPath::normalizeAddress(&path)?;
        let path = VfsPath::splitNodePath(&address).map(|(_, path)| path).unwrap_or(&address);
        match VfsPath::managedStoragePath(path) {
            Some(path) => self.workspaceSyncStore().downloadPending(&path),
            None => Ok(false),
        }
    }

    /// Address arithmetic belongs to the file interface, including message-relative links.
    pub fn resolveFileAddress(&self, path: String, directory: Option<String>) -> Result<String, String> {
        VfsPath::resolveAddress(directory.as_deref(), &path)
    }

    /// Opens a file through the shared routing chain on a host task.
    pub fn openFile(&self, path: String, directory: Option<String>, sourceNode: Option<String>, preferLocal: bool)
        -> impl std::future::Future<Output = Result<(), String>> + 'static {
        let service = self.clone();
        let scheduler = self.taskSchedulerHost.clone();
        async move {
            let filePath = VfsPath::resolveAddress(directory.as_deref(), &path)?;
            let scheduler = scheduler.ok_or_else(|| {
                "HostRuntimeTaskSchedulerHost is not registered for workspace file opening"
                    .to_string()
            })?;
            let (sender, receiver) = tokio::sync::oneshot::channel();
            scheduler
                .scheduleHostRuntimeBlockingAsyncTask(
                    "workspace-file-open",
                    Box::new(move || Box::pin(async move {
                        let result = service.fileTool("open_file", &[("path", &filePath),
                            (FILE_SOURCE_NODE, sourceNode.as_deref().unwrap_or("")),
                            (FILE_PREFER_LOCAL, if preferLocal { "true" } else { "false" })]).await.map(|_| ());
                        let _ = sender.send(result);
                    })),
                )
                .map_err(|error| error.message)?;
            receiver
                .await
                .map_err(|error| format!("workspace file opener task stopped: {error}"))?
        }
    }

    /// Previews this device's first download without reading any remote file body.
    #[allow(non_snake_case)]
    pub fn chatDownloadSummary(&self, chatId: String) -> Result<operit_store::WorkspaceFileSyncStore::WorkspaceDownloadSummary, String> {
        self.workspaceSyncStore().downloadSummary(&self.chatSyncRoots(&chatId)?)
    }

    /// Opens this chat's local file sync, automatically activating small downloads.
    /// The returned summary requests confirmation only when activation is still needed.
    #[allow(non_snake_case)]
    pub fn prepareChatFileDownload(&self, chatId: String) -> Result<operit_store::WorkspaceFileSyncStore::WorkspaceDownloadSummary, String> {
        self.workspaceSyncStore().prepareDownload(&self.chatSyncRoots(&chatId)?)
    }

    /// Consent is local to this device and shared by chats using the same roots.
    #[allow(non_snake_case)]
    pub fn enableChatFileSync(&self, chatId: String) -> Result<(), String> {
        self.workspaceSyncStore().subscribe(&self.chatSyncRoots(&chatId)?)
    }

    /// Used by Core handoff after metadata exchange, before committing the Binding.
    #[allow(non_snake_case)]
    pub(crate) fn prepareChatFileSync(&self, chatId: String) -> Result<usize, String> {
        let roots = self.chatSyncRoots(&chatId)?;
        let store = self.workspaceSyncStore();
        store.subscribe(&roots)?;
        store.scan()?;
        store.pendingFileCount(&roots)
    }

    pub(crate) fn chatFileSyncBoundary(&self, chatId: String) -> Result<serde_json::Value, String> {
        serde_json::to_value(self.workspaceSyncStore().fileReceipt(&self.chatSyncRoots(&chatId)?)?)
            .map_err(|e|e.to_string())
    }

    fn workspaceSyncStore(&self) -> operit_store::WorkspaceFileSyncStore::WorkspaceFileSyncStore {
        operit_store::WorkspaceFileSyncStore::WorkspaceFileSyncStore::new(self.runtimeStorageHost.clone(),
            operit_util::RuntimeStorageLayout::RUNTIME_SYNC_DIR_PATH)
    }

    /// Includes every managed mount, fixed outputs and historical attachments;
    /// external host folders are deliberately absent from byte replication.
    #[allow(non_snake_case)]
    fn chatSyncRoots(&self, chatId: &str) -> Result<Vec<String>, String> {
        let workspace = self.boundWorkspace(chatId)?;
        let mut roots = std::collections::BTreeSet::new();
        if let Some(workspace) = workspace {
            for folder in workspace.folders {
                if let Some(storage) = VfsPath::managedStoragePath(&folder.path) {
                    roots.insert(operit_store::WorkspaceFileSyncStore::managedDirectory(&format!("{storage}/file"))?);
                }
            }
        }
        let manager = operit_store::repository::ChatHistoryManager::ChatHistoryManager::getInstanceWithStorage(
            self.runtimeStorageHost.clone(), self.runtimeSqliteHost.clone(), RuntimeStorePaths::default(),
        ).map_err(|e| e.to_string())?;
        let output = manager.ensureOutputDirectory(chatId).map_err(|e| e.to_string())?;
        roots.insert(operit_store::ChatOutputStore::ChatOutputStore::storagePath(&output)?);
        roots.insert(format!("{}/{chatId}", operit_util::RuntimeStorageLayout::LEGACY_CHAT_ATTACHMENTS_DIR_PATH));
        Ok(roots.into_iter().collect())
    }

    /// Creates a workspace service from the configured application context.
    #[allow(non_snake_case)]
    pub fn new(context: &HostManager, toolHandler: AIToolHandler) -> Self {
        let runtimeStorageHost = context
            .runtimeStorageHost
            .clone()
            .expect("RuntimeStorageHost must be configured for WorkspaceService");
        let runtimeSqliteHost = context
            .runtimeSqliteHost
            .clone()
            .expect("RuntimeSqliteHost must be configured for WorkspaceService");
        let database =
            AppDatabase::getDatabaseWithStorage(runtimeSqliteHost.clone(), RuntimeStorePaths::default())
                .expect("AppDatabase must initialize for WorkspaceService");
        Self {
            chatDao: database.chatDao(),
            workspaceStore: WorkspacePreferenceStore::withStorage(
                runtimeStorageHost.clone()),
            toolHandler,
            runtimeStorageHost,
            runtimeSqliteHost,
            taskSchedulerHost: context.hostRuntimeTaskSchedulerHost.clone(),
        }
    }

    /// Lists files under a chat-bound workspace relative path.
    #[allow(non_snake_case)]
    pub async fn listWorkspaceFiles(
        &self,
        chatId: String,
        relativePath: String,
    ) -> Result<Vec<WorkspaceFileEntry>, String> {
        let workspace = self.boundWorkspace(&chatId)?;
        let relativePath = VfsPath::normalizeRelativePath(&relativePath)?;
        if let Some(workspace) = workspace.as_ref().filter(|_| relativePath.is_empty()) {
            let mut workspaceEntries = workspace
                .folders
                .iter()
                .map(|folder| WorkspaceFileEntry {
                    name: folder.name.clone(),
                    path: folder.path.clone(),
                    relativePath: folder.name.clone(),
                    isDirectory: true,
                    size: 0,
                    lastModified: String::new(),
                })
                .collect::<Vec<_>>();
            workspaceEntries
                .sort_by(|left, right| left.name.to_lowercase().cmp(&right.name.to_lowercase()));
            return Ok(workspaceEntries);
        }
        let directoryPath = self.filePathForChat(&chatId, &relativePath)?;
        self.listBrowserEntries(&directoryPath, Some(&relativePath)).await
    }

    /// Lists ranked file suggestions from the bound workspace or the chat output directory.
    #[allow(non_snake_case)]
    pub async fn listMentionWorkspaceSuggestions(
        &self,
        chatId: String,
        searchQuery: String,
    ) -> Result<Vec<WorkspaceFileEntry>, String> {
        let roots = match self.boundWorkspace(&chatId)? {
            Some(workspace) => workspace.folders.into_iter()
                .map(|folder| (folder.path, folder.name)).collect::<Vec<_>>(),
            None => vec![(self.filePathForChat(&chatId, "")?, String::new())],
        };
        let normalizedQuery = searchQuery.trim().to_ascii_lowercase();
        let recursive = !normalizedQuery.is_empty();
        let mut suggestions = Vec::<MentionWorkspaceSuggestion>::new();
        for (root, relativeRoot) in roots {
            let gitignorePath = joinFilePath(&root, ".gitignore")?;
            let info = self.fileExists(&gitignorePath).await?;
            let rules = if info.exists && !info.isDirectory {
                GitIgnoreFilter::buildRulesFromContent(&self.readText(&gitignorePath).await?)
            } else {
                GitIgnoreFilter::defaultRules()
            };
            let mut directories = vec![(root, relativeRoot)];
            while let Some((directory, relative)) = directories.pop() {
                for entry in self.listFiles(&directory).await? {
                    let childRelative = joinRelativePath(&relative, &entry.name)?;
                    if GitIgnoreFilter::shouldIgnore(&childRelative, &entry.name, entry.isDirectory, &rules) {
                        continue;
                    }
                    let childPath = joinFilePath(&directory, &entry.name)?;
                    if let Some(score) = scoreMentionWorkspaceEntry(
                        &childRelative, &entry.name, &parentRelativePath(&childRelative), entry.isDirectory, &normalizedQuery,
                    ).filter(|_| entry.isDirectory || isTextBasedFileName(&entry.name)) {
                        suggestions.push(MentionWorkspaceSuggestion {
                            score,
                            entry: WorkspaceFileEntry {
                                name: entry.name, path: childPath.clone(), relativePath: childRelative.clone(),
                                isDirectory: entry.isDirectory, size: entry.size, lastModified: entry.lastModified,
                            },
                        });
                    }
                    if recursive && entry.isDirectory {
                        directories.push((childPath, childRelative));
                    }
                }
            }
        }
        suggestions.sort_by(|left, right| {
            left.score.cmp(&right.score).then_with(|| {
                left.entry
                    .relativePath
                    .to_ascii_lowercase()
                    .cmp(&right.entry.relativePath.to_ascii_lowercase())
            })
        });
        Ok(suggestions
            .into_iter()
            .take(MAX_MENTION_FILE_SUGGESTIONS)
            .map(|suggestion| suggestion.entry)
            .collect())
    }

    /// Lists the contents of a directory in the workspace binding browser.
    #[allow(non_snake_case)]
    pub async fn listWorkspaceBindingDirectories(
        &self,
        path: String,
    ) -> Result<Vec<WorkspaceFileEntry>, String> {
        let directoryPath = match VfsPath::splitNodePath(&path) {
            Some((node, path)) => VfsPath::nodePath(node, &VfsPath::normalizeVfsPath(path)?),
            None => VfsPath::nodePath(
                &operit_store::CoreNodeIdentityStore::CoreNodeIdentityStore::new(self.runtimeStorageHost.clone()).identity()?.nodeId,
                &match path.trim() {
                    "/" => "/".into(),
                    path => VfsPath::storageLocationPath(path)?,
                },
            ),
        };
        self.listBrowserEntries(&directoryPath, None).await
    }

    /// Builds browser entries with workspace-relative paths or full binding addresses.
    async fn listBrowserEntries(&self, directory: &str, workspaceRelative: Option<&str>) -> Result<Vec<WorkspaceFileEntry>, String> {
        let entries = self.listFiles(directory).await?;
        let mut browserEntries = Vec::with_capacity(entries.len());
        for entry in entries {
            let path = joinFilePath(directory, &entry.name)?;
            let relativePath = match workspaceRelative {
                Some(parent) => joinRelativePath(parent, &entry.name)?,
                None => path.clone(),
            };
            browserEntries.push(WorkspaceFileEntry {
                name: entry.name,
                path,
                relativePath,
                isDirectory: entry.isDirectory,
                size: entry.size,
                lastModified: entry.lastModified,
            });
        }
        browserEntries.sort_by(|left, right| {
            right.isDirectory.cmp(&left.isDirectory)
                .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
        });
        Ok(browserEntries)
    }

    /// Chat history manager sharing this service storage owners.
    fn chatHistoryManager(
        &self,
    ) -> Result<operit_store::repository::ChatHistoryManager::ChatHistoryManager, String> {
        operit_store::repository::ChatHistoryManager::ChatHistoryManager::getInstanceWithStorage(
            self.runtimeStorageHost.clone(),
            self.runtimeSqliteHost.clone(),
            RuntimeStorePaths::default(),
        )
        .map_err(|error| error.to_string())
    }

    /// Every workspace granted to one chat, primary first in effect:
    /// exactly one grant is primary and new files go there.
    #[allow(non_snake_case)]
    pub fn chatWorkspaceGrants(
        &self,
        chatId: String,
    ) -> Result<Vec<ChatWorkspaceGrant>, String> {
        self.chatHistoryManager()?
            .workspaceGrantsForChat(&chatId)
            .map_err(|error| error.to_string())
    }

    /// Replaces the workspaces granted to one chat with per-workspace
    /// read-only or edit access and one primary. Returns normalized
    /// grants. Empty disconnects every workspace, files untouched.
    #[allow(non_snake_case)]
    pub fn setChatWorkspaceGrants(
        &self,
        chatId: String,
        grants: Vec<ChatWorkspaceGrant>,
    ) -> Result<Vec<ChatWorkspaceGrant>, String> {
        self.chatHistoryManager()?
            .setWorkspaceGrantsForChat(chatId, grants)
            .map_err(|error| error.to_string())
    }

    /// Remembered exact shell commands, optionally for one workspace.
    #[allow(non_snake_case)]
    pub fn rememberedShellPermissions(
        &self,
        workspaceId: Option<String>,
    ) -> Result<Vec<operit_store::WorkspaceGrantStore::RememberedShellPermission>, String> {
        operit_store::WorkspaceGrantStore::WorkspaceGrantStore::new(
            self.runtimeStorageHost.clone(),
        )
        .rememberedPermissions(workspaceId.as_deref())
        .map_err(|error| error.to_string())
    }

    /// Revokes one remembered exact command. Revoking asks again when
    /// approval is required; it cannot stop an action already approved.
    #[allow(non_snake_case)]
    pub fn revokeRememberedShellPermission(
        &self,
        workspaceId: String,
        command: String,
    ) -> Result<bool, String> {
        operit_store::WorkspaceGrantStore::WorkspaceGrantStore::new(
            self.runtimeStorageHost.clone(),
        )
        .revoke(&workspaceId, &command)
        .map_err(|error| error.to_string())
    }

    /// Registers a workspace from an add-sheet source: device folder,
    /// shared folder surviving uninstall, system picker folder, app
    /// workspace, or SSH target. SSH records the grant model and source
    /// only; its transport is a separate item and no shell is claimed.
    /// The source never contains credentials.
    #[allow(non_snake_case)]
    pub fn createWorkspaceFromSource(
        &self,
        name: String,
        kind: String,
        path: String,
        source: Option<String>,
    ) -> Result<Workspace, String> {
        let name = name.trim().to_string();
        if name.is_empty() {
            return Err("Workspace name is required".to_string());
        }
        let kind = WorkspaceKind::fromName(kind.trim());
        let path = path.trim().to_string();
        if path.is_empty() && kind != WorkspaceKind::SshRemote {
            return Err("Workspace folder path is required".to_string());
        }
        let folderPath = if path.is_empty() {
            // SSH grant placeholder until transport lands; the source
            // carries user, host, and remote path without credentials.
            format!("/operitapp/workspaces/{name}")
        } else {
            path
        };
        self.chatHistoryManager()?
            .createWorkspaceWithKind(
                name.clone(),
                vec![WorkspaceFolder { name, path: folderPath }],
                kind,
                source.map(|value| value.trim().to_string()).filter(|value| !value.is_empty()),
            )
            .map_err(|error| error.to_string())
    }

    /// Imports a GitHub repository by cloning it into a new app
    /// workspace. Only plain https github.com owner and repo URLs are
    /// accepted, credentials in the URL are refused, and the clone runs
    /// through the terminal tool so the Linux git toolchain is used.
    /// Depth 0 clones full history. The workspace is registered only
    /// after the clone succeeds, so a failed import leaves no record.
    #[allow(non_snake_case)]
    pub async fn importGitHubWorkspace(
        &self,
        repositoryUrl: String,
        name: Option<String>,
        depth: i32,
    ) -> Result<Workspace, String> {
        let (owner, repo) = parseGitHubRepositoryUrl(&repositoryUrl)?;
        let name = name
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| repo.clone());
        if self
            .listWorkspaces()?
            .iter()
            .any(|workspace| workspace.name.eq_ignore_ascii_case(&name))
        {
            return Err(format!("Workspace already exists: {name}"));
        }
        let workspacePath = VfsPath::workspacePath(&name)?;
        if self.fileExists(&workspacePath).await?.exists {
            return Err(format!("Workspace folder already exists: {name}"));
        }
        let cloneUrl = format!("https://github.com/{owner}/{repo}.git");
        let depthArg = if depth > 0 {
            format!(" --depth {depth}")
        } else {
            String::new()
        };
        // Owner, repo, and name are validated to shell-safe characters
        // by parseGitHubRepositoryUrl and workspacePath.
        let command = format!("git clone{depthArg} {cloneUrl} {name}");
        let parent = VfsPath::workspaceCollectionPath().to_string();
        let result = Box::pin(self.toolHandler.clone().executeTool(AITool {
            name: "super_admin:terminal".to_string(),
            parameters: vec![
                ToolParameter { name: "command".to_string(), value: command },
                ToolParameter { name: "cwd".to_string(), value: parent },
            ],
        }))
        .await;
        if !result.success {
            return Err(format!(
                "GitHub clone failed: {}",
                result.error.unwrap_or_else(|| "terminal tool failed".to_string())
            ));
        }
        self.chatHistoryManager()?
            .createWorkspaceWithKind(
                name.clone(),
                vec![WorkspaceFolder { name, path: workspacePath }],
                WorkspaceKind::GitHubImport,
                Some(format!("https://github.com/{owner}/{repo}")),
            )
            .map_err(|error| error.to_string())
    }

    /// Lists every persisted workspace independently from chat history.
    #[allow(non_snake_case)]
    pub fn listWorkspaces(&self) -> Result<Vec<Workspace>, String> {
        self.workspaceStore.getAll().map_err(|error| error.to_string())
    }

    /// Deletes, copies or moves an entry within the chat's workspace roots.
    #[allow(non_snake_case)]
    pub async fn mutateWorkspaceFile(
        &self,
        chatId: String,
        operation: String,
        relativePath: String,
        destinationPath: Option<String>,
    ) -> Result<(), String> {
        if !matches!(operation.as_str(), "delete" | "copy" | "move") {
            return Err("Unsupported workspace file operation".to_string());
        }
        let relativePath = VfsPath::normalizeRelativePath(&relativePath)?;
        let workspace = self.boundWorkspace(&chatId)?;
        validateMutableEntryPath(&relativePath, workspace.is_some(), operation != "copy")?;
        let source = self.filePathForChat(&chatId, &relativePath)?;
        let info = self.fileExists(&source).await?;
        if !info.exists {
            return Err("File or folder no longer exists".to_string());
        }
        if operation == "delete" {
            return self.fileTool("delete_file", &[("path", &source), ("recursive", &info.isDirectory.to_string())]).await.map(|_| ());
        }
        let destinationRelative = VfsPath::normalizeRelativePath(
            destinationPath.as_deref().ok_or("Destination path is required")?,
        )?;
        validateMutableEntryPath(&destinationRelative, workspace.is_some(), true)?;
        let destination = self.filePathForChat(&chatId, &destinationRelative)?;
        if self.fileExists(&destination).await?.exists {
            return Err("A file or folder with this name already exists".to_string());
        }
        self.fileTool(&format!("{operation}_file"), &[
            ("source", &source), ("destination", &destination), ("recursive", &info.isDirectory.to_string()),
        ]).await.map(|_| ())
    }

    /// Reads a text file from a chat-bound workspace.
    #[allow(non_snake_case)]
    pub async fn readWorkspaceTextFile(
        &self,
        chatId: String,
        relativePath: String,
    ) -> Result<String, String> {
        let filePath = self.previewFilePathForChat(&chatId, &relativePath)?;
        self.readText(&filePath).await
    }

    /// Reads a binary file from a chat-bound workspace as base64.
    #[allow(non_snake_case)]
    pub async fn readWorkspaceFileBytes(
        &self,
        chatId: String,
        relativePath: String,
    ) -> Result<WorkspaceFileBytes, String> {
        let filePath = self.previewFilePathForChat(&chatId, &relativePath)?;
        let ToolResultData::BinaryFileContentData(bytes) = self.fileTool("read_file_binary", &[("path", &filePath)]).await? else {
            return Err("File tool returned invalid binary content".into());
        };
        Ok(WorkspaceFileBytes {
            base64Content: bytes.contentBase64,
        })
    }

    /// Writes a text file into a chat-bound workspace.
    #[allow(non_snake_case)]
    pub async fn writeWorkspaceTextFile(
        &self,
        chatId: String,
        relativePath: String,
        content: String,
    ) -> Result<(), String> {
        self.writeWorkspaceFileBytes(chatId, relativePath, STANDARD.encode(content.as_bytes())).await
    }

    /// Writes base64-decoded bytes into a chat-bound workspace file.
    #[allow(non_snake_case)]
    pub async fn writeWorkspaceFileBytes(
        &self,
        chatId: String,
        relativePath: String,
        base64Content: String,
    ) -> Result<(), String> {
        let filePath = self.previewFilePathForChat(&chatId, &relativePath)?;
        self.fileTool("write_file_binary", &[("path", &filePath), ("base64Content", &base64Content)]).await.map(|_| ())
    }

    /// Resolves chat context before using the common file opener.
    #[allow(non_snake_case)]
    pub fn openWorkspaceFile(&self, chatId: String, relativePath: String)
        -> impl std::future::Future<Output = Result<(), String>> + 'static {
        let path = self.previewFilePathForChat(&chatId, &relativePath);
        let service = self.clone();
        async move { service.openFile(path?, None, None, false).await }
    }

    /// Reads .operit/config.json for one workspace folder through the VFS.
    ///
    /// The settings editor must never open a VFS address such as
    /// /operitapp/workspaces/web as a native path: that root does not exist
    /// on the host filesystem and Android reports it read-only (errno 30).
    /// Routing through the file tools maps app-private workspaces, the
    /// sdcard Download mount, Linux mounts and SAF document mounts to their
    /// real writable backends. Returns None when no config exists yet.
    #[allow(non_snake_case)]
    pub async fn readWorkspaceConfigFile(
        &self,
        workspacePath: String,
    ) -> Result<Option<String>, String> {
        let filePath = workspaceConfigFilePath(&workspacePath)?;
        let info = self.fileExists(&filePath).await.map_err(|error| {
            format!("Could not check workspace config at {filePath}: {error}")
        })?;
        if !info.exists {
            return Ok(None);
        }
        if info.isDirectory {
            return Err(format!(
                "Workspace config path is a folder, not a file: {filePath}"
            ));
        }
        self.readText(&filePath).await.map(Some).map_err(|error| {
            format!("Could not read workspace config at {filePath}: {error}")
        })
    }

    /// Writes .operit/config.json for one workspace folder through the VFS,
    /// creating the workspace folder and its .operit directory as needed.
    /// Returns the config file address that was written.
    #[allow(non_snake_case)]
    pub async fn writeWorkspaceConfigFile(
        &self,
        workspacePath: String,
        content: String,
    ) -> Result<String, String> {
        let filePath = workspaceConfigFilePath(&workspacePath)?;
        if content.len() > 1024 * 1024 {
            return Err("Workspace config is larger than 1 MB".to_string());
        }
        match serde_json::from_str::<serde_json::Value>(&content) {
            Ok(serde_json::Value::Object(_)) => {}
            Ok(_) => return Err("Workspace config must be a JSON object".to_string()),
            Err(error) => return Err(format!("Workspace config is not valid JSON: {error}")),
        }
        let base64Content = STANDARD.encode(content.as_bytes());
        self.fileTool(
            "write_file_binary",
            &[("path", &filePath), ("base64Content", &base64Content)],
        )
        .await
        .map(|_| filePath.clone())
        .map_err(|error| {
            format!(
                "Could not save workspace config at {filePath}: {error}. \
                 Pick a writable workspace folder, for example an app workspace, \
                 a Download/Operit folder, or a folder granted through the system folder picker."
            )
        })
    }

    /// Builds the workspace-management summary for chat bindings and stored workspace folders.
    #[allow(non_snake_case)]
    pub fn workspaceManagementSummary(&self) -> Result<WorkspaceManagementSummary, String> {
        let chats = self
            .chatDao
            .getAllChatsDirectly()
            .map_err(|error| error.to_string())?;
        let workspaceRootText = VfsPath::workspaceCollectionPath().to_string();
        let mut boundWorkspaceNames = std::collections::HashSet::new();
        let mut boundChatCount = 0i32;

        for chat in &chats {
            let Some(workspaceId) = chat.workspaceId.as_ref() else {
                continue;
            };
            boundChatCount += 1;
            let Some(workspace) = self
                .workspaceStore
                .getById(workspaceId)
                .map_err(|error| error.to_string())?
            else {
                continue;
            };
            for folder in &workspace.folders {
                // Compare folder paths within the shared workspace namespace.
                let path = VfsPath::splitNodePath(&folder.path)
                    .map_or(folder.path.as_str(), |(_, path)| path);
                if let Some(name) = VfsPath::relativePath(&workspaceRootText, path)?
                    .filter(|name| !name.is_empty() && !name.contains('/'))
                {
                    boundWorkspaceNames.insert(name);
                }
            }
        }

        let mut unboundWorkspaces = Vec::new();
        for entry in self.runtimeStorageHost
            .list(WORKSPACE_DIR_PATH)
            .map_err(|error| error.to_string())?
        {
            if !entry.isDirectory {
                continue;
            }
            let name = workspaceNameFromRuntimeStoragePath(&entry.path)?;
            if boundWorkspaceNames.contains(&name) {
                continue;
            }
            unboundWorkspaces.push(WorkspaceManagementEntry {
                fullPath: VfsPath::workspacePath(&name)?,
                name,
                size: entry.size,
            });
        }
        unboundWorkspaces.sort_by(|left, right| left.name.cmp(&right.name));

        Ok(WorkspaceManagementSummary {
            chatHistoryCount: chats.len() as i32,
            boundChatCount,
            workspaceRoot: workspaceRootText,
            unboundWorkspaces,
        })
    }

    /// Deletes workspace folders that are not bound to any chat.
    #[allow(non_snake_case)]
    pub fn deleteUnboundWorkspaces(&self, workspaceNames: Vec<String>) -> Result<i32, String> {
        let summary = self.workspaceManagementSummary()?;
        let unboundNames = summary
            .unboundWorkspaces
            .into_iter()
            .map(|workspace| workspace.name)
            .collect::<std::collections::HashSet<_>>();
        let storage = self.runtimeStorageHost.clone();
        let mut deletedCount = 0i32;
        for workspaceName in workspaceNames {
            validateWorkspaceName(&workspaceName)?;
            if !unboundNames.contains(&workspaceName) {
                return Err(format!(
                    "workspace is not an unbound runtime workspace: {workspaceName}"
                ));
            }
            let path = format!("{WORKSPACE_DIR_PATH}/{workspaceName}");
            self.workspaceSyncStore().trackPaths(&[path.as_str()], || {
                storage.delete(&path, true).map_err(|error| error.to_string())
            })?;
            deletedCount += 1;
        }
        Ok(deletedCount)
    }

    /// Returns the named workspace bound to a chat.
    #[allow(non_snake_case)]
    fn boundWorkspace(&self, chatId: &str) -> Result<Option<Workspace>, String> {
        let chat = self
            .chatDao
            .getChatById(chatId)
            .map_err(|error| error.to_string())?
            .ok_or_else(|| format!("Chat does not exist: {chatId}"))?;
        match chat.workspaceId {
            Some(id) => self.workspaceStore.getById(&id).map_err(|error| error.to_string()),
            None => Ok(None),
        }
    }

    /// Accepts resolved Markdown file addresses without changing tree mutation paths.
    #[allow(non_snake_case)]
    fn previewFilePathForChat(&self, chatId: &str, path: &str) -> Result<String, String> {
        if VfsPath::splitNodePath(path).is_some() || path.trim().starts_with('/') {
            return VfsPath::normalizeAddress(path);
        }
        self.filePathForChat(chatId, path)
    }

    /// Reuses the same persisted base as file tools when this chat has no workspace.
    #[allow(non_snake_case)]
    fn filePathForChat(&self, chatId: &str, relativePath: &str) -> Result<String, String> {
        if let Some(workspace) = self.boundWorkspace(chatId)? {
            return resolveWorkspaceRelativePath(&workspace, relativePath);
        }
        let manager =
            operit_store::repository::ChatHistoryManager::ChatHistoryManager::getInstanceWithStorage(
                self.runtimeStorageHost.clone(),
                self.runtimeSqliteHost.clone(),
                RuntimeStorePaths::default(),
            )
            .map_err(|error| error.to_string())?;
        let directory = manager.fileDirectoryForChat(chatId).map_err(|error| error.to_string())?;
        VfsPath::joinVfsPath(&directory, relativePath)
    }

    /// Executes through the existing file tools, including node routing and synchronization.
    async fn fileTool(&self, name: &str, parameters: &[(&str, &str)]) -> Result<ToolResultData, String> {
        let result = Box::pin(self.toolHandler.clone().executeTool(AITool {
            name: name.to_owned(),
            parameters: parameters.iter().map(|(name, value)| ToolParameter {
                name: (*name).to_owned(), value: (*value).to_owned(),
            }).collect(),
        })).await;
        match (result.success, result.error) {
            (true, _) => Ok(result.result),
            (false, Some(error)) => Err(error),
            (false, None) => Err("File tool failed without reporting an error".into()),
        }
    }

    /// Reads directory entries from the VFS on the addressed node.
    async fn listFiles(&self, path: &str) -> Result<Vec<FileEntry>, String> {
        match self.fileTool("list_files", &[("path", path)]).await? {
            ToolResultData::DirectoryListingData(listing) => Ok(listing.entries),
            _ => Err("File tool returned invalid directory entries".into()),
        }
    }

    /// Reads existence metadata without interpreting a foreign mount locally.
    async fn fileExists(&self, path: &str) -> Result<FileExistsData, String> {
        match self.fileTool("file_exists", &[("path", path)]).await? {
            ToolResultData::FileExistsData(info) => Ok(info),
            _ => Err("File tool returned invalid existence metadata".into()),
        }
    }

    /// Reads UTF-8 content through the same binary transport used by file previews.
    async fn readText(&self, path: &str) -> Result<String, String> {
        let ToolResultData::BinaryFileContentData(bytes) = self.fileTool("read_file_binary", &[("path", path)]).await? else {
            return Err("File tool returned invalid binary content".into());
        };
        String::from_utf8(STANDARD.decode(bytes.contentBase64).map_err(|error| error.to_string())?)
            .map_err(|error| error.to_string())
    }

    /// Builds a mention on the mounted folder's addressed node using the preview file service.
    pub(crate) async fn workspaceMentionContent(&self, chatId: &str, relativePath: &str) -> Result<(String, String), String> {
        let path = self.filePathForChat(chatId, relativePath)?;
        let info = self.fileExists(&path).await?;
        if !info.exists { return Err("Workspace path does not exist".into()); }
        if info.isDirectory {
            let entries = self.listWorkspaceFiles(chatId.to_owned(), relativePath.to_owned()).await?;
            let text = if entries.is_empty() { "(empty)\n".to_owned() } else {
                entries.into_iter().map(|entry| format!("{} {}", if entry.isDirectory { "[DIR]" } else { "[FILE]" }, entry.name))
                    .collect::<Vec<_>>().join("\n")
            };
            Ok(("application/vnd.workspace-directory+plain".into(), format!(
                "Selected workspace directory: {relativePath}\nThis directory was referenced via @ mention.\n\nDirectory entries:\n{text}"
            )))
        } else {
            let text = self.readText(&path).await?;
            Ok(("text/plain".into(), format!(
                "Selected workspace file: {relativePath}\nThis file was referenced via @ mention.\n\nFile content:\n{text}"
            )))
        }
    }
}

/// Joins inside a mounted folder without losing its addressed node.
pub(crate) fn joinFilePath(path: &str, relative: &str) -> Result<String, String> {
    VfsPath::resolveAddress(Some(path), relative)
}

/// Resolves a workspace-relative path against one of the mounted folders.
fn resolveWorkspaceRelativePath(
    workspace: &Workspace,
    relativePath: &str,
) -> Result<String, String> {
    let relativePath = VfsPath::normalizeRelativePath(relativePath)?;
    if relativePath.is_empty() {
        return Err("workspace-relative path must include a folder name".to_string());
    }
    let (folderName, rest) = match relativePath.split_once('/') {
        Some((folderName, rest)) => (folderName, rest),
        None => (relativePath.as_str(), ""),
    };
    let folder = workspace
        .folderByName(folderName)
        .ok_or_else(|| format!("workspace folder not found: {folderName}"))?;
    joinFilePath(&folder.path, rest)
}

/// Joins two workspace-relative path segments.
#[allow(non_snake_case)]
fn joinRelativePath(parent: &str, child: &str) -> Result<String, String> {
    let parent = VfsPath::normalizeRelativePath(parent)?;
    let child = VfsPath::normalizeRelativePath(child)?;
    if parent.is_empty() {
        Ok(child)
    } else {
        Ok(format!("{parent}/{child}"))
    }
}

struct MentionWorkspaceSuggestion {
    entry: WorkspaceFileEntry,
    score: i32,
}

/// Scores one workspace entry against the active mention query.
#[allow(non_snake_case)]
fn scoreMentionWorkspaceEntry(
    relativePath: &str,
    displayName: &str,
    parentPath: &str,
    isDirectory: bool,
    query: &str,
) -> Option<i32> {
    let normalizedName = displayName.to_ascii_lowercase();
    let normalizedPath = relativePath.to_ascii_lowercase();
    let normalizedParentPath = parentPath.to_ascii_lowercase();
    let depth = relativePath
        .chars()
        .filter(|character| *character == '/')
        .count() as i32;

    if query.is_empty() {
        return Some(if isDirectory { depth } else { 20 + depth });
    }

    let baseScore = if normalizedName == query {
        0
    } else if normalizedPath == query {
        1
    } else if normalizedName.starts_with(query) {
        2
    } else if normalizedPath.starts_with(query) {
        3
    } else if normalizedParentPath.find(query).is_some() {
        4
    } else if normalizedName.find(query).is_some() {
        5
    } else if normalizedPath.find(query).is_some() {
        6
    } else {
        return None;
    };

    Some(if isDirectory {
        baseScore * 2
    } else {
        baseScore * 2 + 1
    })
}

/// Builds the parent path shown for a workspace mention suggestion.
#[allow(non_snake_case)]
fn parentRelativePath(relativePath: &str) -> String {
    relativePath
        .rsplit_once('/')
        .map(|(parent, _)| parent.to_string())
        .unwrap_or_default()
}

/// Reports whether a file name is suitable for text mention attachments.
#[allow(non_snake_case)]
fn isTextBasedFileName(fileName: &str) -> bool {
    let lower = fileName.to_ascii_lowercase();
    let extension = lower
        .rsplit_once('.')
        .map(|(_, extension)| extension)
        .unwrap_or("");
    matches!(
        extension,
        "txt"
            | "md"
            | "markdown"
            | "rs"
            | "kt"
            | "kts"
            | "java"
            | "js"
            | "jsx"
            | "ts"
            | "tsx"
            | "dart"
            | "py"
            | "json"
            | "json5"
            | "toml"
            | "yaml"
            | "yml"
            | "xml"
            | "html"
            | "css"
            | "scss"
            | "gradle"
            | "properties"
            | "ini"
            | "csv"
            | "sh"
            | "bash"
            | "zsh"
            | "ps1"
            | "bat"
            | "cmd"
            | "c"
            | "cc"
            | "cpp"
            | "h"
            | "hpp"
            | "go"
            | "swift"
            | "sql"
            | "lock"
    ) || lower.find('.').is_none()
}

/// Extracts a workspace directory name from a runtime storage path.
#[allow(non_snake_case)]
fn workspaceNameFromRuntimeStoragePath(path: &str) -> Result<String, String> {
    let prefix = format!("{WORKSPACE_DIR_PATH}/");
    let relative = path
        .strip_prefix(&prefix)
        .ok_or_else(|| format!("runtime workspace entry is outside workspace root: {path}"))?;
    validateWorkspaceName(relative)?;
    Ok(relative.to_string())
}

/// Validates a single runtime workspace directory name.
#[allow(non_snake_case)]
fn validateWorkspaceName(workspaceName: &str) -> Result<(), String> {
    let trimmed = workspaceName.trim();
    if trimmed.is_empty() {
        return Err("workspace name is required".to_string());
    }
    if trimmed != workspaceName {
        return Err(format!("invalid workspace name: {workspaceName}"));
    }
    let mut segments = trimmed.split('/');
    let first = segments
        .next()
        .ok_or_else(|| "workspace name is required".to_string())?;
    if segments.next().is_some() {
        return Err(format!("invalid workspace name: {workspaceName}"));
    }
    if first == "." || first == ".." {
        return Err(format!("invalid workspace name: {workspaceName}"));
    }
    if first.chars().any(|character| character == '\\') {
        return Err(format!("invalid workspace name: {workspaceName}"));
    }
    Ok(())
}

/// Resolves a workspace folder typed or picked in settings to its config
/// file address. Native absolute paths enter their host mount (for example
/// /sdcard/Download/Operit/web on Android or /home/user/project on Linux),
/// VFS addresses stay virtual, and bare roots are rejected so a config can
/// never land in a read-only or collection root.
fn workspaceConfigFilePath(workspacePath: &str) -> Result<String, String> {
    let text = workspacePath.trim();
    if text.is_empty() {
        return Err("Workspace path is required".to_string());
    }
    if text.to_ascii_lowercase().starts_with("content://") {
        return Err(
            "A content:// URI cannot be typed as a workspace path. \
             Use Pick folder so the system grants access to that folder."
                .to_string(),
        );
    }
    // A user may paste the config file itself instead of its folder.
    let folder = text
        .strip_suffix("/.operit/config.json")
        .unwrap_or(text)
        .trim_end_matches('/');
    let folder = if folder.is_empty() { "/" } else { folder };
    let normalized = VfsPath::normalizeWorkspaceBindingPath(folder).map_err(|error| {
        format!(
            "{error}. Use a workspace folder such as /operitapp/workspaces/web, \
             /virtual/android/sdcard/Download/Operit/web, a Linux mount such as \
             /virtual/linux/home/user/project, or Pick folder."
        )
    })?;
    let segments: Vec<&str> = normalized
        .trim_matches('/')
        .split('/')
        .filter(|segment| !segment.is_empty())
        .collect();
    let isBareRoot = matches!(
        segments.as_slice(),
        []
            | ["operitapp"]
            | ["app"]
            | ["operitapp", "workspaces"]
            | ["app", "workspaces"]
            | ["virtual"]
            | ["mnt"]
            | ["virtual", "android"]
            | ["mnt", "android"]
            | ["virtual", "android", "root"]
            | ["mnt", "android", "root"]
            | ["virtual", "android", "sdcard"]
            | ["mnt", "android", "sdcard"]
            | ["virtual", "linux"]
            | ["mnt", "linux"]
            | ["virtual", "macos"]
            | ["virtual", "ios"]
            | ["virtual", "ohos"]
            | ["virtual", "windows", _]
            | ["mnt", "windows", _]
    );
    if isBareRoot {
        return Err(format!(
            "{normalized} is a storage root, not a workspace folder. \
             Add a folder name, for example {normalized}/web, or use Pick folder."
        ));
    }
    VfsPath::joinVfsPath(&normalized, ".operit/config.json")
}

/// Mounted folder roots are managed through workspace binding, not file actions.
fn validateMutableEntryPath(path: &str, bound: bool, modifying: bool) -> Result<(), String> {
    if path.is_empty() || (bound && modifying && !path.contains('/')) {
        return Err("Workspace roots cannot be renamed, deleted or replaced".to_string());
    }
    Ok(())
}

#[cfg(test)]
mod file_mutation_tests {
    use super::*;

    #[test]
    fn protects_roots_but_allows_files_and_root_copies() {
        assert!(validateMutableEntryPath("", false, true).is_err());
        assert!(validateMutableEntryPath("project", true, true).is_err());
        assert!(validateMutableEntryPath("project", true, false).is_ok());
        assert!(validateMutableEntryPath("project/file.txt", true, true).is_ok());
        assert!(validateMutableEntryPath("file.txt", false, true).is_ok());
    }

    #[test]
    fn workspace_config_path_maps_writable_mounts_and_rejects_roots() {
        for (folder, expected) in [
            (
                "/operitapp/workspaces/web",
                "/operitapp/workspaces/web/.operit/config.json",
            ),
            (
                "/operitapp/workspaces/web/.operit/config.json",
                "/operitapp/workspaces/web/.operit/config.json",
            ),
            (
                "/virtual/android/sdcard/Download/Operit/web",
                "/virtual/android/sdcard/Download/Operit/web/.operit/config.json",
            ),
            (
                "/virtual/linux/home/user/project",
                "/virtual/linux/home/user/project/.operit/config.json",
            ),
            (
                "/virtual/android/documents/MyProject",
                "/virtual/android/documents/MyProject/.operit/config.json",
            ),
        ] {
            assert_eq!(workspaceConfigFilePath(folder).unwrap(), expected, "{folder}");
        }
        for root in [
            "",
            "/",
            "/operitapp",
            "/operitapp/workspaces",
            "/virtual",
            "/virtual/android",
            "/virtual/android/root",
            "/virtual/android/sdcard",
            "/virtual/linux",
            "/virtual/windows/c",
            "relative/project",
            "content://com.android.externalstorage.documents/tree/primary%3ADownload",
        ] {
            assert!(workspaceConfigFilePath(root).is_err(), "{root}");
        }
    }

}

/// Parses a plain https://github.com/owner/repo URL. Credentials,
/// query strings, and non-GitHub hosts are refused so the stored
/// source and the clone command never carry secrets or shell syntax.
fn parseGitHubRepositoryUrl(url: &str) -> Result<(String, String), String> {
    let url = url.trim().trim_end_matches('/');
    let rest = url
        .strip_prefix("https://github.com/")
        .ok_or_else(|| "Only https://github.com/owner/repo URLs can be imported".to_string())?;
    if rest.contains(['@', '?', '#', ' ', ';', '|', '&', '$', '`', '\\']) {
        return Err("Repository URL must not contain credentials or shell syntax".to_string());
    }
    let mut parts = rest.split('/');
    let owner = parts.next().unwrap_or_default();
    let repo = parts.next().unwrap_or_default().trim_end_matches(".git");
    if parts.next().is_some() || owner.is_empty() || repo.is_empty() {
        return Err("Repository URL must be https://github.com/owner/repo".to_string());
    }
    let safe = |value: &str| {
        value
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.'))
            && !value.starts_with('.')
    };
    if !safe(owner) || !safe(repo) {
        return Err("Repository owner and name contain unsupported characters".to_string());
    }
    Ok((owner.to_string(), repo.to_string()))
}

#[cfg(test)]
mod github_import_tests {
    use super::parseGitHubRepositoryUrl;

    #[test]
    fn parsesPlainGitHubUrlsAndRefusesCredentials() {
        assert_eq!(
            parseGitHubRepositoryUrl("https://github.com/AAswordman/Operit").unwrap(),
            ("AAswordman".to_string(), "Operit".to_string())
        );
        assert_eq!(
            parseGitHubRepositoryUrl("https://github.com/Sanuu7/AndroidHarness.git/").unwrap().1,
            "AndroidHarness"
        );
        for url in [
            "https://token@github.com/a/b",
            "git@github.com:a/b.git",
            "https://gitlab.com/a/b",
            "https://github.com/a/b/tree/main",
            "https://github.com/a/b;rm -rf x",
        ] {
            assert!(parseGitHubRepositoryUrl(url).is_err(), "{url}");
        }
    }
}
