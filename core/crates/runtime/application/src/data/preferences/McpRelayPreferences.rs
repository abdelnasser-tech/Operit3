//! External MCP relay configuration, client tokens, and audit log.
//!
//! The relay surface lets an external MCP client call two scoped tools on
//! this device, `list_devices` and `run_shell`. A token with the
//! `run_shell` scope effectively grants remote shell on this device, so
//! treat it like an SSH private key: tokens are shown once at creation,
//! only their SHA-256 hashes are stored, they are never logged, and the
//! whole config lives in an encrypted node-local store that never syncs
//! to a device space.
//!
//! Tunnel modes, every one explicit opt-in, default off:
//! - `loopback`: bind 127.0.0.1 only, peer must be loopback.
//! - `lan`: bind every interface, peer must be loopback or a private
//!   LAN address. Public peers are denied even if a port forward exists.
//! - `tailscale`: bind every interface, peer must be loopback or in the
//!   Tailscale ranges 100.64.0.0/10 and fd7a:115c:a1e0::/48.
//! - `relay`: no inbound port at all. The phone dials out over
//!   WebSocket to a self-hosted relay, which works behind CGNAT with no
//!   VPN. The relay forwards the client token and this device validates
//!   scope itself, so a compromised relay cannot mint access.

use std::net::IpAddr;
use std::sync::Arc;

use operit_host_api::RuntimeStorageHost;
use operit_store::PreferencesDataStore::{
    stringPreferencesKey, CoreNodeSecretStore, PreferencesDataStoreError,
};
use sha2::{Digest, Sha256};

/// Default port for the inbound MCP modes. Distinct from the External
/// HTTP Chat port (8765) and the trigger control port (8766).
pub const DEFAULT_MCP_RELAY_PORT: i32 = 8770;
/// Lowest port the settings allow. Ports below 1024 need root on Android.
pub const MIN_MCP_RELAY_PORT: i32 = 1024;
/// Highest valid TCP port.
pub const MAX_MCP_RELAY_PORT: i32 = 65535;

/// Scope that may call `list_devices`.
pub const SCOPE_LIST_DEVICES: &str = "list_devices";
/// Scope that may call `run_shell` as the app or Shizuku shell identity.
pub const SCOPE_RUN_SHELL: &str = "run_shell";
/// Scope that may additionally request a root shell. Only honored when
/// the config also allows root shell.
pub const SCOPE_RUN_SHELL_ROOT: &str = "run_shell_root";
/// Every scope a token may carry.
pub const ALL_SCOPES: [&str; 3] = [SCOPE_LIST_DEVICES, SCOPE_RUN_SHELL, SCOPE_RUN_SHELL_ROOT];

/// Tunnel mode. Serialized as the settings screen string.
#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum McpRelayMode {
    Off,
    Loopback,
    Lan,
    Tailscale,
    Relay,
}

impl Default for McpRelayMode {
    fn default() -> Self {
        Self::Off
    }
}

impl McpRelayMode {
    /// Settings screen string for this mode.
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::Loopback => "loopback",
            Self::Lan => "lan",
            Self::Tailscale => "tailscale",
            Self::Relay => "relay",
        }
    }

    /// True when this mode opens an inbound listener on this device.
    pub fn is_inbound(&self) -> bool {
        matches!(self, Self::Loopback | Self::Lan | Self::Tailscale)
    }
}

/// One client token. Only the hash is stored; the plaintext is returned
/// once by create and rotate and can never be read back.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
#[allow(non_snake_case)]
pub struct McpRelayToken {
    pub id: String,
    pub label: String,
    /// First characters of the plaintext, for telling tokens apart.
    pub prefix: String,
    /// SHA-256 of the plaintext, hex. Never sent to the settings screen.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub hashHex: String,
    pub scopes: Vec<String>,
    pub createdAtMs: i64,
    pub lastUsedAtMs: i64,
    pub revoked: bool,
}

impl Default for McpRelayToken {
    fn default() -> Self {
        Self {
            id: String::new(),
            label: String::new(),
            prefix: String::new(),
            hashHex: String::new(),
            scopes: Vec::new(),
            createdAtMs: 0,
            lastUsedAtMs: 0,
            revoked: false,
        }
    }
}

impl McpRelayToken {
    /// True when this token may use the named scope right now.
    pub fn allows(&self, scope: &str) -> bool {
        !self.revoked && self.scopes.iter().any(|held| held == scope)
    }

    /// Settings-safe view: no hash.
    pub fn public_json(&self) -> serde_json::Value {
        serde_json::json!({
            "id": self.id,
            "label": self.label,
            "prefix": self.prefix,
            "scopes": self.scopes,
            "createdAtMs": self.createdAtMs,
            "lastUsedAtMs": self.lastUsedAtMs,
            "revoked": self.revoked,
        })
    }
}

/// One audit entry. Every MCP tool call and every denied attempt is
/// recorded with timing and exit code. Token plaintext is never stored.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
#[allow(non_snake_case)]
pub struct McpRelayAuditEntry {
    pub atMs: i64,
    pub tokenId: String,
    pub tokenLabel: String,
    /// `loopback`, `lan`, `tailscale`, or `relay`.
    pub transport: String,
    /// Peer address for inbound modes, relay client address when known.
    pub peer: String,
    pub tool: String,
    /// Command preview, capped. Empty for non-shell tools.
    pub command: String,
    pub durationMs: i64,
    /// Null when the call never ran.
    pub exitCode: Option<i32>,
    /// `ok`, `error`, `denied_scope`, `denied_peer`, `auth_failed`,
    /// `timeout`, or `invalid`.
    pub outcome: String,
    pub detail: String,
}

impl Default for McpRelayAuditEntry {
    fn default() -> Self {
        Self {
            atMs: 0,
            tokenId: String::new(),
            tokenLabel: String::new(),
            transport: String::new(),
            peer: String::new(),
            tool: String::new(),
            command: String::new(),
            durationMs: 0,
            exitCode: None,
            outcome: String::new(),
            detail: String::new(),
        }
    }
}

/// Full relay configuration. Field names are the stored JSON names and
/// the names the settings screen sends, so they stay camelCase.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
#[allow(non_snake_case)]
pub struct McpRelayConfig {
    /// Tunnel mode. Default off; nothing listens or dials out.
    pub mode: McpRelayMode,
    /// TCP port for inbound modes, 1024 to 65535.
    pub port: i32,
    /// Name shown by `list_devices`.
    pub deviceName: String,
    /// Stable device id used in the relay URL. Generated on first save.
    pub deviceId: String,
    /// Relay WebSocket URL, for example `wss://relay.example.com/device`.
    /// Plain `ws://` is only accepted for loopback or when the private
    /// relay opt-in below is on.
    pub relayUrl: String,
    /// Device secret the phone presents to the relay. Generated on
    /// demand, shown once with its hash for the relay registry. Stored
    /// only in this encrypted node-local store, never logged, and never
    /// sent back to the settings screen after creation.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub relayDeviceSecret: String,
    /// Allow the relay URL to resolve to a private or loopback address.
    /// Off by default so a pasted URL cannot point the phone at LAN or
    /// loopback services (SSRF). Turn on only for a relay you host on
    /// your own LAN or tailnet.
    pub allowPrivateRelayUrl: bool,
    /// Allow tokens with the root scope to request a root shell.
    /// Default off; root also needs the per-token scope.
    pub allowRootShell: bool,
    /// Per-command timeout in seconds, 1 to 3600.
    pub commandTimeoutSeconds: i32,
    /// Largest command accepted, in characters.
    pub maxCommandChars: i32,
    /// Largest shell output returned, in bytes. Longer output is cut
    /// and marked truncated.
    pub maxOutputBytes: i32,
    /// Audit entries retained, newest first.
    pub auditRetention: i32,
    /// Client tokens, hashes only.
    pub tokens: Vec<McpRelayToken>,
}

impl Default for McpRelayConfig {
    fn default() -> Self {
        Self {
            mode: McpRelayMode::Off,
            port: DEFAULT_MCP_RELAY_PORT,
            deviceName: "Operit 3".to_string(),
            deviceId: String::new(),
            relayUrl: String::new(),
            relayDeviceSecret: String::new(),
            allowPrivateRelayUrl: false,
            allowRootShell: false,
            commandTimeoutSeconds: 120,
            maxCommandChars: 8192,
            maxOutputBytes: 262_144,
            auditRetention: 200,
            tokens: Vec::new(),
        }
    }
}

impl McpRelayConfig {
    /// Trims text fields and checks every range and mode requirement.
    /// Returns a plain error the settings screen can show as-is.
    pub fn validate(&mut self) -> Result<(), String> {
        self.deviceName = self.deviceName.trim().to_string();
        self.deviceId = self.deviceId.trim().to_string();
        self.relayUrl = self.relayUrl.trim().trim_end_matches('/').to_string();
        if !(MIN_MCP_RELAY_PORT..=MAX_MCP_RELAY_PORT).contains(&self.port) {
            return Err(format!(
                "Port must be between {MIN_MCP_RELAY_PORT} and {MAX_MCP_RELAY_PORT}. Ports below 1024 need root on Android."
            ));
        }
        if self.deviceName.is_empty() {
            return Err("Device name must not be empty.".to_string());
        }
        if !(1..=3600).contains(&self.commandTimeoutSeconds) {
            return Err("Command timeout must be between 1 and 3600 seconds.".to_string());
        }
        if self.maxCommandChars < 16 {
            return Err("Max command size must be at least 16 characters.".to_string());
        }
        if self.maxOutputBytes < 1024 {
            return Err("Max output size must be at least 1024 bytes.".to_string());
        }
        if !(1..=5000).contains(&self.auditRetention) {
            return Err("Audit retention must be between 1 and 5000 entries.".to_string());
        }
        for token in &self.tokens {
            for scope in &token.scopes {
                if !ALL_SCOPES.contains(&scope.as_str()) {
                    return Err(format!("Unknown token scope: {scope}."));
                }
            }
        }
        if self.mode != McpRelayMode::Off
            && !self.tokens.iter().any(|token| !token.revoked)
        {
            return Err(
                "Create at least one client token before turning a tunnel mode on. \
                 The token is the only credential external clients present."
                    .to_string(),
            );
        }
        if self.mode == McpRelayMode::Relay {
            validate_relay_url(&self.relayUrl, self.allowPrivateRelayUrl)?;
            if self.relayDeviceSecret.is_empty() {
                return Err(
                    "Generate a device secret before using relay mode, and put its \
                     hash in the relay registry."
                        .to_string(),
                );
            }
        }
        Ok(())
    }

    /// Bind address for inbound modes. Loopback mode never binds wide;
    /// LAN and Tailscale modes bind wide and filter by peer address.
    pub fn bind_address(&self) -> &'static str {
        match self.mode {
            McpRelayMode::Loopback => "127.0.0.1",
            _ => "0.0.0.0",
        }
    }

    /// Socket address string the host listener binds.
    pub fn socket_address(&self) -> String {
        format!("{}:{}", self.bind_address(), self.port)
    }

    /// Settings-safe view: token hashes and the device secret removed.
    pub fn public_json(&self) -> serde_json::Value {
        serde_json::json!({
            "mode": self.mode.as_str(),
            "port": self.port,
            "deviceName": self.deviceName,
            "deviceId": self.deviceId,
            "relayUrl": self.relayUrl,
            "relayDeviceSecretSet": !self.relayDeviceSecret.is_empty(),
            "allowPrivateRelayUrl": self.allowPrivateRelayUrl,
            "allowRootShell": self.allowRootShell,
            "commandTimeoutSeconds": self.commandTimeoutSeconds,
            "maxCommandChars": self.maxCommandChars,
            "maxOutputBytes": self.maxOutputBytes,
            "auditRetention": self.auditRetention,
            "tokens": self.tokens.iter().map(|token| token.public_json()).collect::<Vec<_>>(),
        })
    }

    /// Finds a live token by plaintext, comparing hashes in constant
    /// time. Returns the token index.
    pub fn find_token(&self, plaintext: &str) -> Option<usize> {
        let candidate = hash_token(plaintext);
        self.tokens.iter().position(|token| {
            !token.revoked && constant_time_eq(&candidate, &token.hashHex)
        })
    }
}

/// Checks a relay URL. `wss://` is required unless the host is loopback
/// or the user explicitly opted in to a private relay. IP-literal
/// private, loopback, and link-local hosts are denied by default so the
/// phone cannot be pointed at LAN or loopback services (SSRF). Hostname
/// resolution is checked again at connect time in the service.
pub fn validate_relay_url(url: &str, allowPrivate: bool) -> Result<(), String> {
    let parsed = url::Url::parse(url)
        .map_err(|_| "Relay URL must look like wss://relay.example.com/device.".to_string())?;
    let host = parsed
        .host_str()
        .ok_or("Relay URL must include a host.".to_string())?;
    let host_ip = host.parse::<IpAddr>().ok();
    let loopback = host == "localhost" || host_ip.map(|ip| ip.is_loopback()).unwrap_or(false);
    match parsed.scheme() {
        "wss" => {}
        "ws" if loopback || allowPrivate => {}
        "ws" => {
            return Err(
                "Relay URL must use wss:// so the device secret and commands are \
                 encrypted in transit. Plain ws:// is only allowed for loopback \
                 or with the private relay opt-in."
                    .to_string(),
            );
        }
        _ => return Err("Relay URL must start with wss:// or ws://.".to_string()),
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(
            "Relay URL must not embed a username or password. Use the device secret."
                .to_string(),
        );
    }
    if let Some(ip) = host_ip {
        if is_private_or_reserved(ip) && !loopback && !allowPrivate {
            return Err(
                "Relay URL points at a private or reserved address. Turn on the \
                 private relay opt-in only if you host the relay there yourself."
                    .to_string(),
            );
        }
    }
    Ok(())
}

/// True for addresses an external surface must deny by default: private,
/// loopback, link-local, CGNAT, documentation, and unspecified ranges.
pub fn is_private_or_reserved(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            ip.is_private()
                || ip.is_loopback()
                || ip.is_link_local()
                || ip.is_unspecified()
                || ip.is_broadcast()
                || ip.is_documentation()
                // CGNAT 100.64.0.0/10, which is also the Tailscale range.
                || (ip.octets()[0] == 100 && (64..=127).contains(&ip.octets()[1]))
        }
        IpAddr::V6(ip) => {
            ip.is_loopback()
                || ip.is_unspecified()
                || ip.is_unique_local()
                || ip.is_unicast_link_local()
        }
    }
}

/// True when the peer is in the Tailscale ranges or loopback.
pub fn is_tailscale_peer(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            ip.is_loopback()
                || (ip.octets()[0] == 100 && (64..=127).contains(&ip.octets()[1]))
        }
        IpAddr::V6(ip) => {
            ip.is_loopback()
                || ip.segments()[..3] == [0xfd7a, 0x115c, 0xa1e0]
        }
    }
}

/// True when the peer may use the given inbound mode. Relay mode has no
/// inbound peer; the relay connection itself is authenticated by the
/// device secret and each client token is validated on this device.
pub fn peer_allowed(mode: McpRelayMode, ip: IpAddr) -> bool {
    match mode {
        McpRelayMode::Off | McpRelayMode::Relay => false,
        McpRelayMode::Loopback => ip.is_loopback(),
        McpRelayMode::Lan => {
            ip.is_loopback()
                || match ip {
                    IpAddr::V4(ip) => ip.is_private() || ip.is_link_local(),
                    IpAddr::V6(ip) => ip.is_unique_local() || ip.is_unicast_link_local(),
                }
        }
        McpRelayMode::Tailscale => is_tailscale_peer(ip),
    }
}

/// SHA-256 of a token plaintext, hex. This is all that is ever stored.
pub fn hash_token(plaintext: &str) -> String {
    let digest = Sha256::digest(plaintext.as_bytes());
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Generates a fresh client token plaintext. Shown once, never stored.
pub fn generate_client_token() -> String {
    format!(
        "operit-mcp-{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}

/// Generates a fresh relay device secret plaintext. Shown once with its
/// hash for the relay registry; stored only in the encrypted store.
pub fn generate_device_secret() -> String {
    format!(
        "operit-device-{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}

/// Constant-time string equality for token hash comparison.
pub fn constant_time_eq(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for i in 0..a.len() {
        diff |= a[i] ^ b[i];
    }
    diff == 0
}

/// Persists config and audit log in one encrypted node-local store.
pub struct McpRelayPreferences {
    store: CoreNodeSecretStore,
}

impl McpRelayPreferences {
    /// Opens the store through an explicit runtime storage host.
    pub fn withStorage(storage: Arc<dyn RuntimeStorageHost>) -> Self {
        Self {
            store: CoreNodeSecretStore::newEncryptedWithStorage(
                storage,
                operit_util::RuntimeStorageLayout::MCP_RELAY_PREFERENCES_PATH,
            ),
        }
    }

    /// Reads the saved config, or defaults when nothing was saved.
    pub fn config(&self) -> Result<McpRelayConfig, String> {
        let preferences = self.store.data().map_err(|e| e.to_string())?;
        match preferences.get(&stringPreferencesKey("config")) {
            Some(value) => serde_json::from_value(value.clone())
                .map_err(|e| format!("Saved MCP relay config is invalid: {e}")),
            None => Ok(McpRelayConfig::default()),
        }
    }

    /// Validates and saves the config, generating a device id when the
    /// first save leaves it empty. Token hashes and the device secret in
    /// the saved value are preserved by the caller round-tripping the
    /// stored config; the settings screen never receives them.
    pub fn save(&self, mut config: McpRelayConfig) -> Result<McpRelayConfig, String> {
        if config.deviceId.trim().is_empty() {
            config.deviceId = format!("device-{}", uuid::Uuid::new_v4().simple());
        }
        config.validate()?;
        let value = serde_json::to_value(&config).map_err(|e| e.to_string())?;
        self.store
            .edit(|preferences| {
                preferences.set(&stringPreferencesKey("config"), value);
            })
            .map_err(|e: PreferencesDataStoreError| e.to_string())?;
        Ok(config)
    }

    /// Reads the audit log, newest first.
    pub fn audit(&self) -> Result<Vec<McpRelayAuditEntry>, String> {
        let preferences = self.store.data().map_err(|e| e.to_string())?;
        match preferences.get(&stringPreferencesKey("audit")) {
            Some(value) => serde_json::from_value(value.clone())
                .map_err(|e| format!("Saved MCP relay audit log is invalid: {e}")),
            None => Ok(Vec::new()),
        }
    }

    /// Appends one audit entry and trims to the retention limit.
    pub fn append_audit(
        &self,
        entry: McpRelayAuditEntry,
        retention: usize,
    ) -> Result<(), String> {
        let mut entries = self.audit()?;
        entries.insert(0, entry);
        entries.truncate(retention.max(1));
        let value = serde_json::to_value(&entries).map_err(|e| e.to_string())?;
        self.store
            .edit(|preferences| {
                preferences.set(&stringPreferencesKey("audit"), value);
            })
            .map_err(|e: PreferencesDataStoreError| e.to_string())?;
        Ok(())
    }

    /// Clears the audit log.
    pub fn clear_audit(&self) -> Result<(), String> {
        self.store
            .edit(|preferences| {
                preferences.set(
                    &stringPreferencesKey("audit"),
                    serde_json::json!([]),
                );
            })
            .map_err(|e: PreferencesDataStoreError| e.to_string())?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config_with_token() -> (McpRelayConfig, String) {
        let plaintext = generate_client_token();
        let mut config = McpRelayConfig::default();
        config.tokens.push(McpRelayToken {
            id: "token-1".to_string(),
            label: "laptop".to_string(),
            prefix: plaintext.chars().take(18).collect(),
            hashHex: hash_token(&plaintext),
            scopes: vec![SCOPE_LIST_DEVICES.to_string(), SCOPE_RUN_SHELL.to_string()],
            createdAtMs: 1,
            lastUsedAtMs: 0,
            revoked: false,
        });
        (config, plaintext)
    }

    #[test]
    fn defaults_are_off() {
        let config = McpRelayConfig::default();
        assert_eq!(config.mode, McpRelayMode::Off);
        assert!(!config.allowRootShell);
        assert!(!config.allowPrivateRelayUrl);
        assert!(config.tokens.is_empty());
    }

    #[test]
    fn enabling_without_a_token_is_rejected() {
        let mut config = McpRelayConfig {
            mode: McpRelayMode::Loopback,
            ..Default::default()
        };
        assert!(config.validate().unwrap_err().contains("token"));
    }

    #[test]
    fn token_lookup_uses_hash_and_revocation() {
        let (mut config, plaintext) = config_with_token();
        assert_eq!(config.find_token(&plaintext), Some(0));
        assert_eq!(config.find_token("operit-mcp-wrong"), None);
        config.tokens[0].revoked = true;
        assert_eq!(config.find_token(&plaintext), None);
        assert!(!config.tokens[0].allows(SCOPE_RUN_SHELL));
    }

    #[test]
    fn public_json_never_contains_hash_or_secret() {
        let (mut config, plaintext) = config_with_token();
        config.relayDeviceSecret = generate_device_secret();
        let public = config.public_json().to_string();
        assert!(!public.contains(&config.tokens[0].hashHex));
        assert!(!public.contains(&plaintext));
        assert!(!public.contains(&config.relayDeviceSecret));
        assert!(public.contains("\"relayDeviceSecretSet\":true"));
    }

    #[test]
    fn relay_url_rules() {
        assert!(validate_relay_url("wss://relay.example.com/device", false).is_ok());
        assert!(validate_relay_url("ws://relay.example.com/device", false).is_err());
        assert!(validate_relay_url("ws://127.0.0.1:8787/device", false).is_ok());
        assert!(validate_relay_url("wss://192.168.1.10/device", false).is_err());
        assert!(validate_relay_url("wss://192.168.1.10/device", true).is_ok());
        assert!(validate_relay_url("wss://100.101.102.103/device", false).is_err());
        assert!(validate_relay_url("https://relay.example.com/device", false).is_err());
        assert!(validate_relay_url("wss://user:pass@relay.example.com/device", false).is_err());
    }

    #[test]
    fn peer_filtering_by_mode() {
        let loopback: IpAddr = "127.0.0.1".parse().unwrap();
        let lan: IpAddr = "192.168.1.50".parse().unwrap();
        let tailnet: IpAddr = "100.101.102.103".parse().unwrap();
        let public: IpAddr = "8.8.8.8".parse().unwrap();
        assert!(peer_allowed(McpRelayMode::Loopback, loopback));
        assert!(!peer_allowed(McpRelayMode::Loopback, lan));
        assert!(peer_allowed(McpRelayMode::Lan, lan));
        assert!(peer_allowed(McpRelayMode::Lan, loopback));
        assert!(!peer_allowed(McpRelayMode::Lan, public));
        assert!(!peer_allowed(McpRelayMode::Lan, tailnet));
        assert!(peer_allowed(McpRelayMode::Tailscale, tailnet));
        assert!(peer_allowed(McpRelayMode::Tailscale, loopback));
        assert!(!peer_allowed(McpRelayMode::Tailscale, lan));
        assert!(!peer_allowed(McpRelayMode::Tailscale, public));
        assert!(peer_allowed(
            McpRelayMode::Tailscale,
            "fd7a:115c:a1e0::1".parse().unwrap()
        ));
    }
}
