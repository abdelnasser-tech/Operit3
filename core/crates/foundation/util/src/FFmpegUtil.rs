/// One stream reported by a media probe, mirroring FFmpegKit stream information.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct MediaStream {
    /// Stream type as reported by the probe, for example "audio" or "video".
    pub stream_type: String,
}

/// Media information for one audio or video file, mirroring FFmpegKit
/// MediaInformation: format name, duration, bitrate, and stream list.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct MediaInfo {
    /// Container format name, for example "mp3" or "mp4".
    pub format: String,
    /// Duration as reported by the probe, for example "00:03:12".
    pub duration: String,
    /// Bitrate as reported by the probe.
    pub bitrate: String,
    /// Streams present in the file.
    pub streams: Vec<MediaStream>,
}

#[derive(Debug, Clone, Default)]
pub struct FFmpegUtil;

impl FFmpegUtil {
    /// Probes one audio or video file for format, duration, bitrate, and
    /// stream counts, mirroring Operit 1 FFmpegUtil.getMediaInfo, which uses
    /// FFprobeKit.getMediaInformation.
    ///
    /// The Rust core has no FFprobeKit binding yet, so no probe is available
    /// in-core and this returns None. Callers must treat None exactly as
    /// Operit 1 does: omit the format, duration, bitrate, and stream lines
    /// and return the file-info text. A host ffprobe or
    /// MediaMetadataRetriever binding plugs in here without changing callers.
    pub fn get_media_info(_file_path: &str) -> Option<MediaInfo> {
        None
    }
}
