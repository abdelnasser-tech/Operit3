use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// One mounted folder inside a named workspace.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct WorkspaceFolder {
    pub name: String,
    pub path: String,
}

/// How a workspace folder was added. The kind drives the add-workspace
/// sheet, the workspace page, and honest capability text. SSH workspaces
/// carry the grant model today; their transport is a separate item, so an
/// SSH workspace must never claim a working shell until that lands.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum WorkspaceKind {
    /// Private app folder that always has a working shell.
    #[default]
    App,
    /// Folder browsed on this device, full shell with storage or Shizuku.
    DeviceFolder,
    /// Shared storage folder that survives uninstall.
    SharedFolder,
    /// One folder granted through the system picker, no broad storage access.
    SystemPicker,
    /// Repository cloned from GitHub into a new workspace.
    GitHubImport,
    /// Folder on another machine reached through SSH.
    SshRemote,
}

impl WorkspaceKind {
    /// Stable serialized name used by settings and the add sheet.
    pub fn name(&self) -> &'static str {
        match self {
            Self::App => "App",
            Self::DeviceFolder => "DeviceFolder",
            Self::SharedFolder => "SharedFolder",
            Self::SystemPicker => "SystemPicker",
            Self::GitHubImport => "GitHubImport",
            Self::SshRemote => "SshRemote",
        }
    }

    /// Parses a stored kind name, unknown values fall back to App.
    pub fn fromName(value: &str) -> Self {
        match value {
            "DeviceFolder" => Self::DeviceFolder,
            "SharedFolder" => Self::SharedFolder,
            "SystemPicker" => Self::SystemPicker,
            "GitHubImport" => Self::GitHubImport,
            "SshRemote" => Self::SshRemote,
            _ => Self::App,
        }
    }

    /// Whether the agent shell can run inside this workspace today.
    /// SSH is grant-only until the SSH transport item lands.
    pub fn hasWorkingShell(&self) -> bool {
        !matches!(self, Self::SshRemote)
    }
}

/// Access one chat holds on one granted workspace.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum WorkspaceAccess {
    /// The agent may read but writes need approval.
    ReadOnly,
    /// The agent may read and write inside the workspace boundary.
    #[default]
    Edit,
}

/// One workspace granted to one chat. Exactly one grant per chat is
/// primary when any grant exists; new files go to the primary workspace.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChatWorkspaceGrant {
    pub workspaceId: String,
    #[serde(default)]
    pub access: WorkspaceAccess,
    #[serde(default)]
    pub primary: bool,
}

/// Normalizes a chat grant list: blank and duplicate workspace ids are
/// dropped keeping the first entry, exactly one primary survives, and a
/// read-only primary is promoted to edit because new files must be
/// writable. An empty list stays empty, meaning no connected workspace.
pub fn normalizeChatWorkspaceGrants(grants: Vec<ChatWorkspaceGrant>) -> Vec<ChatWorkspaceGrant> {
    let mut seen = HashSet::new();
    let mut normalized: Vec<ChatWorkspaceGrant> = Vec::new();
    for grant in grants {
        let workspaceId = grant.workspaceId.trim().to_string();
        if workspaceId.is_empty() || !seen.insert(workspaceId.clone()) {
            continue;
        }
        normalized.push(ChatWorkspaceGrant { workspaceId, ..grant });
    }
    if normalized.is_empty() {
        return normalized;
    }
    let primaryIndex = normalized
        .iter()
        .position(|grant| grant.primary)
        .unwrap_or(0);
    for (index, grant) in normalized.iter_mut().enumerate() {
        grant.primary = index == primaryIndex;
        if grant.primary {
            grant.access = WorkspaceAccess::Edit;
        }
    }
    normalized
}

/// Why a shell command must never be saved as a remembered permission.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NeverRememberReason {
    /// Installs change the machine, approval is per run.
    Install,
    /// Pushes publish work, approval is per run.
    Push,
    /// Pull requests publish work, approval is per run.
    PullRequest,
    /// Compound, piped, redirected, or substituted commands are open-ended.
    OpenEnded,
}

impl NeverRememberReason {
    /// User-facing explanation shown in settings and the approval card.
    pub fn explanation(&self) -> &'static str {
        match self {
            Self::Install => "installs are never saved",
            Self::Push => "pushes are never saved",
            Self::PullRequest => "pull requests are never saved",
            Self::OpenEnded => "open-ended commands are never saved",
        }
    }
}

/// Classifies a shell command that must never become a remembered
/// permission. Matching is deliberately conservative: anything compound,
/// piped, redirected, substituted, or wildcarded is open-ended, and
/// install, push, and pull request verbs are refused wherever they lead
/// a command segment. Returns None only for one plain exact command.
pub fn neverRememberReason(command: &str) -> Option<NeverRememberReason> {
    let command = command.trim();
    if command.is_empty() {
        return Some(NeverRememberReason::OpenEnded);
    }
    if command.contains([';', '|', '&', '>', '<', '`', '\n', '\r', '*', '?'])
        || command.contains("$(")
        || command.contains("&&")
        || command.contains("||")
    {
        return Some(NeverRememberReason::OpenEnded);
    }
    let mut words = command.split_whitespace();
    let mut first = words.next().unwrap_or_default();
    // Skip leading environment assignments and privilege wrappers so
    // "sudo apt install" and "FOO=1 pip install" are still installs.
    loop {
        if first.contains('=') && !first.starts_with('-') {
            first = words.next().unwrap_or_default();
            continue;
        }
        if matches!(first, "sudo" | "doas" | "env" | "command" | "xargs") {
            first = words.next().unwrap_or_default();
            continue;
        }
        break;
    }
    let rest: Vec<&str> = words.collect();
    let second = rest.first().copied().unwrap_or_default();
    let program = first.rsplit('/').next().unwrap_or(first);
    match program {
        "git" => match second {
            "push" => Some(NeverRememberReason::Push),
            "pull" if rest.iter().any(|word| *word == "--rebase") => None,
            _ => None,
        },
        "gh" => {
            if second == "pr" {
                Some(NeverRememberReason::PullRequest)
            } else {
                None
            }
        }
        "apt" | "apt-get" | "apk" | "brew" | "dnf" | "yum" | "pacman" | "zypper" | "pkg"
        | "pip" | "pip3" | "npm" | "yarn" | "pnpm" | "bun" | "cargo" | "gem" | "go"
        | "composer" | "nuget" | "dotnet" | "flutter" | "dart" | "uv" | "poetry" | "conda"
        | "mamba" | "snap" | "flatpak" | "emerge" | "port" => {
            if matches!(
                second,
                "install" | "add" | "i" | "ci" | "get" | "update" | "upgrade" | "sync"
                    | "pub" | "global"
            ) {
                Some(NeverRememberReason::Install)
            } else {
                None
            }
        }
        "pm" => {
            if matches!(second, "install" | "install-existing" | "uninstall") {
                Some(NeverRememberReason::Install)
            } else {
                None
            }
        }
        "adb" => {
            if second == "install" {
                Some(NeverRememberReason::Install)
            } else {
                None
            }
        }
        "make" | "cmake" | "ninja" | "gradle" | "gradlew" | "./gradlew" | "mvn" | "msbuild" => {
            if rest.iter().any(|word| *word == "install") {
                Some(NeverRememberReason::Install)
            } else {
                None
            }
        }
        _ => None,
    }
}

/// First-class named workspace that can mount multiple VFS folders.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Workspace {
    pub id: String,
    pub name: String,
    pub folders: Vec<WorkspaceFolder>,
    pub createdAt: i64,
    pub updatedAt: i64,
    /// How this workspace was added, App for records written before kinds.
    #[serde(default)]
    pub kind: WorkspaceKind,
    /// Origin for imported or remote workspaces, a GitHub URL or SSH
    /// target. Never contains credentials.
    #[serde(default)]
    pub source: Option<String>,
}

impl Workspace {
    /// Creates a workspace with one mounted folder.
    pub fn fromSingleFolder(
        name: String,
        folderName: String,
        path: String,
        timestamp: i64,
    ) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            name,
            folders: vec![WorkspaceFolder {
                name: folderName,
                path,
            }],
            createdAt: timestamp,
            updatedAt: timestamp,
            kind: WorkspaceKind::App,
            source: None,
        }
    }

    /// Returns the first mounted folder, which is the primary working directory.
    pub fn primaryFolder(&self) -> &WorkspaceFolder {
        self.folders
            .first()
            .expect("workspace must contain at least one folder")
    }

    /// Mounts one folder and reports whether the workspace changed.
    ///
    /// Re-selecting an already mounted directory must stay idempotent: a path
    /// that is mounted under another name is ignored, and a known name whose
    /// path moved (for example after the host path is remapped into the VFS)
    /// is rebound in place instead of failing validation with a duplicate
    /// folder name.
    pub fn mountFolder(&mut self, folder: WorkspaceFolder) -> bool {
        if self.folders.iter().any(|existing| existing.path == folder.path) {
            return false;
        }
        if let Some(existing) = self
            .folders
            .iter_mut()
            .find(|existing| existing.name == folder.name)
        {
            existing.path = folder.path;
            return true;
        }
        self.folders.push(folder);
        true
    }

    /// Returns the VFS paths of every mounted folder.
    pub fn folderPaths(&self) -> Vec<String> {
        self.folders
            .iter()
            .map(|folder| folder.path.clone())
            .collect()
    }

    /// Finds a mounted folder by its display name.
    pub fn folderByName(&self, name: &str) -> Option<&WorkspaceFolder> {
        self.folders.iter().find(|folder| folder.name == name)
    }

    /// Derives a single-segment folder name from a VFS path.
    pub fn folderNameFromPath(path: &str) -> Result<String, String> {
        let name = path
            .trim()
            .trim_end_matches('/')
            .rsplit('/')
            .next()
            .map(str::trim)
            .filter(|name| !matches!(*name, "" | "." | ".." | "file:") && !name.contains('\\'))
            .ok_or_else(|| format!("cannot derive folder name from path: {path}"))?;
        Ok(name.to_string())
    }

    /// Validates workspace identity, name, and mounted folders.
    pub fn validate(&self) -> Result<(), String> {
        if self.id.trim().is_empty() {
            return Err("workspace id is required".to_string());
        }
        if self.name.trim().is_empty() {
            return Err("workspace name is required".to_string());
        }
        if self.folders.is_empty() {
            return Err("workspace must contain at least one folder".to_string());
        }
        let mut names = HashSet::new();
        let mut paths = HashSet::new();
        for folder in &self.folders {
            let name = folder.name.trim();
            if name.is_empty() {
                return Err("workspace folder name is required".to_string());
            }
            if name != folder.name {
                return Err(format!("invalid workspace folder name: {}", folder.name));
            }
            if name == "." || name == ".." || name.contains('/') || name.contains('\\') {
                return Err(format!("invalid workspace folder name: {name}"));
            }
            if !names.insert(name.to_string()) {
                return Err(format!("duplicate workspace folder name: {name}"));
            }
            let path = folder.path.trim();
            if path.is_empty() {
                return Err("workspace folder path is required".to_string());
            }
            if path != folder.path {
                return Err(format!("invalid workspace folder path: {}", folder.path));
            }
            if !paths.insert(path.to_string()) {
                return Err(format!("duplicate workspace folder path: {path}"));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn workspace_folder_preserves_vfs_addresses() {
        let folder: WorkspaceFolder = serde_json::from_value(serde_json::json!({
            "name": "project", "path": "/app/workspaces/demo"
        })).unwrap();
        assert_eq!(folder.path, "/app/workspaces/demo");
        let folder = WorkspaceFolder { name: "external".into(), path: "/mnt/local/folders/id".into() };
        assert_eq!(serde_json::to_value(folder).unwrap()["path"], "/mnt/local/folders/id");
    }


    fn singleFolderWorkspace(name: &str, path: &str) -> Workspace {
        Workspace::fromSingleFolder(
            name.to_string(),
            name.to_string(),
            path.to_string(),
            1000,
        )
    }

    #[test]
    fn mountFolderAppendsNewFolders() {
        let mut workspace = singleFolderWorkspace("harmoon", "/virtual/linux/home/harmoon");
        let changed = workspace.mountFolder(WorkspaceFolder {
            name: "debug".to_string(),
            path: "/virtual/linux/home/harmoon/projects".to_string(),
        });
        assert!(changed);
        assert_eq!(workspace.folders.len(), 2);
        workspace.validate().expect("workspace must stay valid");
    }

    #[test]
    fn mountFolderIgnoresAlreadyMountedPaths() {
        let mut workspace = singleFolderWorkspace("harmoon", "/virtual/linux/home/harmoon");
        let changed = workspace.mountFolder(WorkspaceFolder {
            name: "home".to_string(),
            path: "/virtual/linux/home/harmoon".to_string(),
        });
        assert!(!changed);
        assert_eq!(workspace.folders.len(), 1);
        assert_eq!(workspace.folders[0].name, "harmoon");
    }

    #[test]
    fn mountFolderRebindsKnownNameToMovedPath() {
        let mut workspace = singleFolderWorkspace("harmoon", "/virtual/linux/home/harmoon");
        let changed = workspace.mountFolder(WorkspaceFolder {
            name: "harmoon".to_string(),
            path: "/home/harmoon".to_string(),
        });
        assert!(changed);
        assert_eq!(workspace.folders.len(), 1);
        assert_eq!(workspace.folders[0].path, "/home/harmoon");
        workspace.validate().expect("rebind must stay valid");
    }

    /// Rejects paths without a real folder name instead of inventing a root folder.
    #[test]
    fn folderNamesRejectInvalidPaths() {
        for path in [
            "", " \t ", "/", "///", ".", "..", "/tmp/.", "/tmp/..", "file:", "file:///",
        ] {
            assert!(Workspace::folderNameFromPath(path).is_err(), "{path:?}");
        }
    }

    /// Derives folder names from real VFS folders while accepting surrounding whitespace and trailing separators.
    #[test]
    fn folderNamesPreserveRealFolders() {
        for (path, expected) in [
            ("/virtual/linux/home/harmoon", "harmoon"),
            (" /operitapp/workspaces/demo/ ", "demo"),
            ("/virtual/android/sdcard/Projects", "Projects"),
        ] {
            assert_eq!(Workspace::folderNameFromPath(path).unwrap(), expected);
        }
    }

    #[test]
    fn grantsNormalizeToOneEditablePrimary() {
        let grants = normalizeChatWorkspaceGrants(vec![
            ChatWorkspaceGrant { workspaceId: " a ".into(), access: WorkspaceAccess::ReadOnly, primary: false },
            ChatWorkspaceGrant { workspaceId: "b".into(), access: WorkspaceAccess::ReadOnly, primary: true },
            ChatWorkspaceGrant { workspaceId: "b".into(), access: WorkspaceAccess::Edit, primary: true },
            ChatWorkspaceGrant { workspaceId: " ".into(), access: WorkspaceAccess::Edit, primary: true },
        ]);
        assert_eq!(grants.len(), 2);
        assert_eq!(grants[0].workspaceId, "a");
        assert!(!grants[0].primary);
        assert!(grants[1].primary);
        assert_eq!(grants[1].access, WorkspaceAccess::Edit);
        assert!(normalizeChatWorkspaceGrants(Vec::new()).is_empty());
    }

    #[test]
    fn neverRememberCoversInstallsPushesPullRequestsAndOpenEnded() {
        for (command, reason) in [
            ("apt install git", NeverRememberReason::Install),
            ("sudo pip3 install requests", NeverRememberReason::Install),
            ("npm ci", NeverRememberReason::Install),
            ("pm install app.apk", NeverRememberReason::Install),
            ("git push origin main", NeverRememberReason::Push),
            ("gh pr create --fill", NeverRememberReason::PullRequest),
            ("git status; rm -rf /", NeverRememberReason::OpenEnded),
            ("cat file | sh", NeverRememberReason::OpenEnded),
            ("echo $(whoami)", NeverRememberReason::OpenEnded),
            ("ls *.rs", NeverRememberReason::OpenEnded),
        ] {
            assert_eq!(neverRememberReason(command), Some(reason), "{command}");
        }
        for command in ["git status", "git diff --stat", "ls -la", "cargo test", "flutter analyze"] {
            assert_eq!(neverRememberReason(command), None, "{command}");
        }
    }

    #[test]
    fn workspaceKindDefaultsForLegacyRecords() {
        let workspace: Workspace = serde_json::from_value(serde_json::json!({
            "id": "w1", "name": "demo", "folders": [{"name": "demo", "path": "/operitapp/workspaces/demo"}],
            "createdAt": 1, "updatedAt": 2
        })).unwrap();
        assert_eq!(workspace.kind, WorkspaceKind::App);
        assert_eq!(workspace.source, None);
        assert!(WorkspaceKind::App.hasWorkingShell());
        assert!(!WorkspaceKind::SshRemote.hasWorkingShell());
    }
}
