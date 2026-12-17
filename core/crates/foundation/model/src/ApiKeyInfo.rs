use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum ApiKeyAvailabilityStatus {
    UNTESTED,
    AVAILABLE,
    UNAVAILABLE,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct ApiKeyInfo {
    pub id: String,
    pub key: String,
    pub name: String,
    pub isEnabled: bool,
    pub availabilityStatus: ApiKeyAvailabilityStatus,
    pub usageCount: i64,
    pub lastUsed: i64,
    pub errorCount: i64,
    /// Relative share for WEIGHTED rotation. 1 is an equal share.
    /// Values below 1 are treated as 1 at selection time.
    #[serde(default = "default_weight")]
    pub weight: i32,
}

/// Default relative share for pool entries stored before weights existed.
fn default_weight() -> i32 {
    1
}

impl ApiKeyInfo {
    /// Creates an enabled, untested pool entry without usage history.
    pub fn new(id: String, key: String) -> Self {
        Self {
            id,
            key,
            name: String::new(),
            isEnabled: true,
            availabilityStatus: ApiKeyAvailabilityStatus::UNTESTED,
            usageCount: 0,
            lastUsed: 0,
            errorCount: 0,
            weight: 1,
        }
    }
}

/// Returns enabled, nonempty entries that have not been explicitly marked unavailable.
pub fn candidate_keys(pool: &[ApiKeyInfo]) -> Vec<&ApiKeyInfo> {
    pool.iter()
        .filter(|entry| {
            entry.isEnabled
                && !entry.key.trim().is_empty()
                && entry.availabilityStatus != ApiKeyAvailabilityStatus::UNAVAILABLE
        })
        .collect()
}
