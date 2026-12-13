//! External HTTP Chat and native A2A server configuration.
//!
//! One native host HTTP server serves both surfaces, like Operit 1:
//! the External HTTP Chat API (web page, `/api/chat`, and an
//! OpenAI-compatible `/v1/chat/completions` subset) and the A2A agent
//! (`/.well-known/agent-card.json` plus JSON-RPC `message/send` and
//! `tasks/get`). The server is off by default. Every field here is read
//! by `ExternalHttpChatService`; there are no dead toggles.
//!
//! The config, including the bearer token, is stored on this device
//! only (CoreNode ownership) and never syncs to a device space.

use std::net::IpAddr;
use std::sync::Arc;

use operit_host_api::RuntimeStorageHost;
use operit_store::PreferencesDataStore::{
    stringPreferencesKey, PreferencesDataStore, PreferencesDataStoreError,
};

/// Default port for the external HTTP chat and A2A server.
pub const DEFAULT_EXTERNAL_HTTP_PORT: i32 = 8765;
/// Lowest port the settings allow. Ports below 1024 need root on Android.
pub const MIN_EXTERNAL_HTTP_PORT: i32 = 1024;
/// Highest valid TCP port.
pub const MAX_EXTERNAL_HTTP_PORT: i32 = 65535;

/// Full server configuration. Field names are the stored JSON names and
/// the names the settings screen sends, so they stay camelCase.
#[derive(Clone, Debug, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
#[allow(non_snake_case)]
pub struct ExternalHttpApiConfig {
    /// Master switch. Default off; nothing listens until the user enables it.
    pub enabled: bool,
    /// TCP port, 1024 to 65535.
    pub port: i32,
    /// Bind address: `0.0.0.0` for every interface, `127.0.0.1` for this
    /// device only, or any other local IP address.
    pub bindAddress: String,
    /// Bearer token clients must send. Generated automatically when the
    /// server is enabled with auth required and no token is set.
    pub bearerToken: String,
    /// Require the bearer token on chat and A2A calls. Turning this off
    /// with a non-loopback bind lets anyone on the network use the model.
    pub requireAuth: bool,
    /// Serve the agent card without auth. The card never contains the token.
    pub agentCardPublic: bool,
    /// Serve the A2A JSON-RPC endpoint and agent card.
    pub a2aEnabled: bool,
    /// Serve `/api/chat` and `/v1/chat/completions`.
    pub externalChatEnabled: bool,
    /// Serve the built-in web chat page at `/`.
    pub webUiEnabled: bool,
    /// Answer CORS preflights and send CORS headers.
    pub corsEnabled: bool,
    /// Comma separated allowed CORS origins, or `*` for any origin.
    pub corsAllowedOrigins: String,
    /// Agent name shown on the agent card and web page.
    pub agentName: String,
    /// Agent description shown on the agent card.
    pub agentDescription: String,
    /// Agent version shown on the agent card.
    pub agentVersion: String,
    /// Provider organization on the agent card. Empty omits the provider.
    pub providerOrganization: String,
    /// Provider URL on the agent card.
    pub providerUrl: String,
    /// Documentation URL on the agent card. Empty omits it.
    pub documentationUrl: String,
    /// Public base URL for the agent card endpoint, for example behind a
    /// proxy. Empty derives it from the request Host header.
    pub publicBaseUrl: String,
    /// The one skill id advertised on the agent card.
    pub skillId: String,
    /// The one skill name advertised on the agent card.
    pub skillName: String,
    /// The one skill description advertised on the agent card.
    pub skillDescription: String,
    /// Comma separated skill tags advertised on the agent card.
    pub skillTags: String,
    /// Optional system prompt prepended to every external conversation.
    pub systemPrompt: String,
    /// Let the chat model think at the level set on the model.
    pub enableThinking: bool,
    /// Record token usage for external calls like in-app calls.
    pub recordTokenUsage: bool,
    /// Turns of history kept per conversation context, 0 to 200.
    /// 0 means every request is stateless unless it sends full messages.
    pub historyTurns: i32,
    /// Completed A2A tasks retained for `tasks/get`, 1 to 1000.
    pub maxTasks: i32,
    /// Minutes a finished A2A task is retained, 1 to 10080.
    pub taskRetentionMinutes: i32,
    /// Largest accepted request body in bytes, 1024 to 10485760.
    pub maxRequestBytes: i32,
    /// Model call timeout in seconds, 5 to 1800.
    pub requestTimeoutSeconds: i32,
    /// A2A `message/send` waits for completion when the caller does not
    /// say. Callers can still override per request.
    pub defaultBlocking: bool,
    /// Allow `tasks/cancel`. Cancellation marks the task canceled and
    /// discards the reply; the in-flight model call itself is not aborted.
    pub allowTaskCancel: bool,
}

impl Default for ExternalHttpApiConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            port: DEFAULT_EXTERNAL_HTTP_PORT,
            bindAddress: "0.0.0.0".to_string(),
            bearerToken: String::new(),
            requireAuth: true,
            agentCardPublic: true,
            a2aEnabled: true,
            externalChatEnabled: true,
            webUiEnabled: true,
            corsEnabled: false,
            corsAllowedOrigins: "*".to_string(),
            agentName: "Operit 3".to_string(),
            agentDescription:
                "Operit 3 assistant on this device. Send a message and get a reply from the configured chat model."
                    .to_string(),
            agentVersion: "2.0.0".to_string(),
            providerOrganization: "Operit 3".to_string(),
            providerUrl: String::new(),
            documentationUrl: String::new(),
            publicBaseUrl: String::new(),
            skillId: "chat".to_string(),
            skillName: "Chat".to_string(),
            skillDescription:
                "Answer questions and help with tasks using the configured chat model."
                    .to_string(),
            skillTags: "chat,assistant".to_string(),
            systemPrompt: String::new(),
            enableThinking: true,
            recordTokenUsage: true,
            historyTurns: 20,
            maxTasks: 100,
            taskRetentionMinutes: 60,
            maxRequestBytes: 262_144,
            requestTimeoutSeconds: 300,
            defaultBlocking: true,
            allowTaskCancel: true,
        }
    }
}

impl ExternalHttpApiConfig {
    /// Trims text fields and checks every range. Returns a plain error
    /// the settings screen can show as-is.
    pub fn validate(&mut self) -> Result<(), String> {
        self.bindAddress = self.bindAddress.trim().to_string();
        self.bearerToken = self.bearerToken.trim().to_string();
        self.corsAllowedOrigins = self.corsAllowedOrigins.trim().to_string();
        self.agentName = self.agentName.trim().to_string();
        self.agentDescription = self.agentDescription.trim().to_string();
        self.agentVersion = self.agentVersion.trim().to_string();
        self.providerOrganization = self.providerOrganization.trim().to_string();
        self.providerUrl = self.providerUrl.trim().to_string();
        self.documentationUrl = self.documentationUrl.trim().to_string();
        self.publicBaseUrl = self.publicBaseUrl.trim().trim_end_matches('/').to_string();
        self.skillId = self.skillId.trim().to_string();
        self.skillName = self.skillName.trim().to_string();
        self.skillDescription = self.skillDescription.trim().to_string();
        self.skillTags = self.skillTags.trim().to_string();
        self.systemPrompt = self.systemPrompt.trim().to_string();

        if !(MIN_EXTERNAL_HTTP_PORT..=MAX_EXTERNAL_HTTP_PORT).contains(&self.port) {
            return Err(format!(
                "Port must be between {MIN_EXTERNAL_HTTP_PORT} and {MAX_EXTERNAL_HTTP_PORT}. Ports below 1024 need root on Android."
            ));
        }
        if self.bindAddress.parse::<IpAddr>().is_err() {
            return Err(
                "Bind address must be an IP address, for example 0.0.0.0 for every interface or 127.0.0.1 for this device only."
                    .to_string(),
            );
        }
        if !self.bearerToken.is_empty() && self.bearerToken.chars().count() < 8 {
            return Err("Bearer token must be at least 8 characters, or empty to generate one.".to_string());
        }
        if self.agentName.is_empty() {
            return Err("Agent name must not be empty.".to_string());
        }
        if self.agentVersion.is_empty() {
            return Err("Agent version must not be empty.".to_string());
        }
        if self.skillId.is_empty() || self.skillName.is_empty() {
            return Err("Skill id and skill name must not be empty.".to_string());
        }
        if !self.publicBaseUrl.is_empty()
            && !self.publicBaseUrl.starts_with("http://")
            && !self.publicBaseUrl.starts_with("https://")
        {
            return Err("Public base URL must start with http:// or https://, or be empty.".to_string());
        }
        if !(0..=200).contains(&self.historyTurns) {
            return Err("History turns must be between 0 and 200.".to_string());
        }
        if !(1..=1000).contains(&self.maxTasks) {
            return Err("Max retained tasks must be between 1 and 1000.".to_string());
        }
        if !(1..=10_080).contains(&self.taskRetentionMinutes) {
            return Err("Task retention must be between 1 and 10080 minutes.".to_string());
        }
        if !(1024..=10_485_760).contains(&self.maxRequestBytes) {
            return Err("Max request size must be between 1024 and 10485760 bytes.".to_string());
        }
        if !(5..=1800).contains(&self.requestTimeoutSeconds) {
            return Err("Request timeout must be between 5 and 1800 seconds.".to_string());
        }
        if self.enabled && !self.a2aEnabled && !self.externalChatEnabled && !self.webUiEnabled {
            return Err(
                "Enable at least one of A2A, External HTTP Chat, or the web page, or turn the server off."
                    .to_string(),
            );
        }
        Ok(())
    }

    /// True when the bind address only reaches this device.
    pub fn isLoopbackBind(&self) -> bool {
        self.bindAddress
            .parse::<IpAddr>()
            .map(|ip| ip.is_loopback())
            .unwrap_or(false)
    }

    /// Socket address string the host listener binds.
    pub fn socketAddress(&self) -> String {
        match self.bindAddress.parse::<IpAddr>() {
            Ok(IpAddr::V6(ip)) => format!("[{ip}]:{}", self.port),
            _ => format!("{}:{}", self.bindAddress, self.port),
        }
    }
}

/// Generates a fresh bearer token. Two UUIDs give 244 bits of randomness
/// from the platform RNG behind `uuid`.
pub fn generateExternalHttpToken() -> String {
    format!(
        "operit-{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}

/// Persists the config as one JSON value in its device-only store.
pub struct ExternalHttpApiPreferences {
    store: PreferencesDataStore,
}

impl ExternalHttpApiPreferences {
    /// Opens the store through an explicit runtime storage host.
    pub fn withStorage(storage: Arc<dyn RuntimeStorageHost>) -> Self {
        Self {
            store: PreferencesDataStore::newWithStorage(
                storage,
                operit_util::RuntimeStorageLayout::EXTERNAL_HTTP_API_PREFERENCES_PATH,
            ),
        }
    }

    /// Reads the saved config, or defaults when nothing was saved.
    /// Unknown or missing fields fall back to defaults field by field.
    pub fn config(&self) -> Result<ExternalHttpApiConfig, String> {
        let preferences = self.store.data().map_err(|e| e.to_string())?;
        let key = stringPreferencesKey("config");
        match preferences.get(&key) {
            Some(value) => serde_json::from_value(value.clone())
                .map_err(|e| format!("Saved external HTTP config is invalid: {e}")),
            None => Ok(ExternalHttpApiConfig::default()),
        }
    }

    /// Validates and saves the config, returning the saved value.
    /// Generates a token when enabling with auth required and none set.
    pub fn save(
        &self,
        mut config: ExternalHttpApiConfig,
    ) -> Result<ExternalHttpApiConfig, String> {
        config.validate()?;
        if config.enabled && config.requireAuth && config.bearerToken.is_empty() {
            config.bearerToken = generateExternalHttpToken();
        }
        let value = serde_json::to_value(&config).map_err(|e| e.to_string())?;
        self.store
            .edit(|preferences| {
                preferences.set(&stringPreferencesKey("config"), value);
            })
            .map_err(|e: PreferencesDataStoreError| e.to_string())?;
        Ok(config)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_off_and_authenticated() {
        let config = ExternalHttpApiConfig::default();
        assert!(!config.enabled);
        assert!(config.requireAuth);
        assert_eq!(config.port, DEFAULT_EXTERNAL_HTTP_PORT);
        assert!(config.bearerToken.is_empty());
    }

    #[test]
    fn legacy_stub_fields_still_parse() {
        // The old stub struct only had enabled, port, bearerToken.
        let config: ExternalHttpApiConfig = serde_json::from_value(serde_json::json!({
            "enabled": true, "port": 9000, "bearerToken": "legacy-token"
        }))
        .unwrap();
        assert!(config.enabled);
        assert_eq!(config.port, 9000);
        assert_eq!(config.bearerToken, "legacy-token");
        assert_eq!(config.bindAddress, "0.0.0.0");
    }

    #[test]
    fn validation_rejects_bad_port_bind_and_token() {
        let mut config = ExternalHttpApiConfig { port: 80, ..Default::default() };
        assert!(config.validate().unwrap_err().contains("Port"));
        let mut config = ExternalHttpApiConfig {
            bindAddress: "not-an-ip".to_string(),
            ..Default::default()
        };
        assert!(config.validate().unwrap_err().contains("Bind address"));
        let mut config = ExternalHttpApiConfig {
            bearerToken: "short".to_string(),
            ..Default::default()
        };
        assert!(config.validate().unwrap_err().contains("Bearer token"));
    }

    #[test]
    fn validation_rejects_server_with_no_surface() {
        let mut config = ExternalHttpApiConfig {
            enabled: true,
            a2aEnabled: false,
            externalChatEnabled: false,
            webUiEnabled: false,
            ..Default::default()
        };
        assert!(config.validate().is_err());
    }

    #[test]
    fn socket_address_brackets_ipv6() {
        let config = ExternalHttpApiConfig {
            bindAddress: "::".to_string(),
            port: 8765,
            ..Default::default()
        };
        assert_eq!(config.socketAddress(), "[::]:8765");
        assert!(!config.isLoopbackBind());
    }

    #[test]
    fn generated_tokens_are_long_and_unique() {
        let a = generateExternalHttpToken();
        let b = generateExternalHttpToken();
        assert!(a.len() >= 40);
        assert_ne!(a, b);
    }
}
