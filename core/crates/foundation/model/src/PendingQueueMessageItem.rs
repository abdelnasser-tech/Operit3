use crate::AttachmentInfo::AttachmentInfo;
use serde::{Deserialize, Serialize};

/// Steering mode for one queued message.
///
/// Values are plain strings so older stored queues and generated proxies stay
/// compatible. Unknown values are treated as `afterTask` by consumers.
pub mod pending_queue_mode {
    /// Send automatically after the current task finishes. The default.
    pub const AFTER_TASK: &str = "afterTask";
    /// Steer the active turn after its current step, without interrupting it.
    pub const STEER: &str = "steer";
    /// Hold in the queue until the user sends it manually. Never auto-sends.
    pub const HOLD: &str = "hold";

    /// Normalizes a stored or caller-supplied mode to a known value.
    pub fn normalize(mode: &str) -> &'static str {
        match mode {
            STEER => STEER,
            HOLD => HOLD,
            _ => AFTER_TASK,
        }
    }
}

fn default_pending_queue_mode() -> String {
    pending_queue_mode::AFTER_TASK.to_string()
}

/// Identifies one user message waiting for the active chat turn to finish.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PendingQueueMessageItem {
    pub id: i64,
    pub text: String,
    /// Attachments captured from the composer when the draft was queued.
    /// Defaults to empty so entries serialized before this field existed still decode.
    #[serde(default)]
    pub attachments: Vec<AttachmentInfo>,
    /// Steering mode chosen for this message: afterTask, steer, or hold.
    /// Defaults to afterTask so entries serialized before this field existed
    /// keep the previous auto-send behavior.
    #[serde(default = "default_pending_queue_mode")]
    pub mode: String,
}

impl PendingQueueMessageItem {
    /// Returns the normalized steering mode for this item.
    pub fn normalized_mode(&self) -> &'static str {
        pending_queue_mode::normalize(&self.mode)
    }
}

#[cfg(test)]
mod tests {
    use super::{pending_queue_mode, PendingQueueMessageItem};
    use crate::AttachmentInfo::AttachmentInfo;

    #[test]
    fn legacy_queue_entry_without_attachments_still_decodes() {
        let item: PendingQueueMessageItem =
            serde_json::from_str(r#"{"id":7,"text":"queued text"}"#).unwrap();
        assert_eq!(item.id, 7);
        assert_eq!(item.text, "queued text");
        assert!(item.attachments.is_empty());
        assert_eq!(item.mode, pending_queue_mode::AFTER_TASK);
    }

    #[test]
    fn queue_entry_round_trips_attachments_and_mode() {
        let item = PendingQueueMessageItem {
            id: 3,
            text: "look at this".into(),
            attachments: vec![AttachmentInfo::new(
                "/tmp/image.png".into(),
                "image.png".into(),
                "image/png".into(),
                12,
            )],
            mode: pending_queue_mode::HOLD.into(),
        };
        let restored: PendingQueueMessageItem =
            serde_json::from_value(serde_json::to_value(&item).unwrap()).unwrap();
        assert_eq!(restored, item);
        assert_eq!(restored.normalized_mode(), pending_queue_mode::HOLD);
    }

    #[test]
    fn unknown_mode_normalizes_to_after_task() {
        assert_eq!(
            pending_queue_mode::normalize("whenever"),
            pending_queue_mode::AFTER_TASK
        );
        assert_eq!(
            pending_queue_mode::normalize(pending_queue_mode::STEER),
            pending_queue_mode::STEER
        );
    }
}
