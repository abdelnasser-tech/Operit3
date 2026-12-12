/// Closed-form media probes for model-config / function-config tests.
///
/// Ported from Operit 1 `MediaCapabilityProbe`: the expected codes live in
/// the test assets, not in the prompt. Chat analysis prompts are left
/// unchanged; only these probes ask for the marker. A probe passes only on
/// an exact code match, otherwise the result is UNVERIFIED, never a pass.
pub struct MediaCapabilityProbe;

impl MediaCapabilityProbe {
    pub const IMAGE_ASSET_PATH: &'static str = "test/1.jpg";
    pub const AUDIO_ASSET_PATH: &'static str = "test/1.mp3";
    pub const VIDEO_ASSET_PATH: &'static str = "test/1.mp4";

    pub const IMAGE_CODE: &'static str = "7K2Q";
    pub const AUDIO_CODE: &'static str = "375";
    pub const VIDEO_CODE: &'static str = "M4XP";

    pub const IMAGE_PROMPT: &'static str =
        "A short code is shown in this image. Reply with only that code. Do not describe the image.";
    pub const AUDIO_PROMPT: &'static str =
        "This audio says three digits in English, one after another. Reply with only those three digits and nothing else.";
    pub const VIDEO_PROMPT: &'static str =
        "A short code is shown on screen throughout this video. Reply with only that code. Do not describe the video.";

    const DIGIT_WORDS: [(&'static str, char); 10] = [
        ("zero", '0'),
        ("one", '1'),
        ("two", '2'),
        ("three", '3'),
        ("four", '4'),
        ("five", '5'),
        ("six", '6'),
        ("seven", '7'),
        ("eight", '8'),
        ("nine", '9'),
    ];

    pub fn matches_image(response: &str) -> bool {
        Self::alnum_upper(response) == Self::IMAGE_CODE
    }

    pub fn matches_video(response: &str) -> bool {
        Self::alnum_upper(response) == Self::VIDEO_CODE
    }

    pub fn matches_audio(response: &str) -> bool {
        if Self::alnum_upper(response) == Self::AUDIO_CODE {
            return true;
        }
        Self::extract_strict_digit_words(response).as_deref() == Some(Self::AUDIO_CODE)
    }

    /// Keeps only ASCII letters and digits, uppercased, so a verbose answer
    /// such as "The code is 7K2Q." never matches the bare code.
    fn alnum_upper(text: &str) -> String {
        text.chars()
            .filter(|ch| ch.is_ascii_alphanumeric())
            .map(|ch| ch.to_ascii_uppercase())
            .collect()
    }

    /// Reads digits and English digit words in order, and rejects the
    /// response when any letter run is not a digit word.
    fn extract_strict_digit_words(text: &str) -> Option<String> {
        let lower: Vec<char> = text.to_lowercase().chars().collect();
        let mut result = String::new();
        let mut index = 0;
        while index < lower.len() {
            let ch = lower[index];
            if ch.is_ascii_digit() {
                result.push(ch);
                index += 1;
                continue;
            }
            if !ch.is_ascii_alphabetic() {
                index += 1;
                continue;
            }
            let mut matched = false;
            for (word, digit) in Self::DIGIT_WORDS {
                let word_chars: Vec<char> = word.chars().collect();
                let end = index + word_chars.len();
                if end <= lower.len() && lower[index..end] == word_chars[..] {
                    let boundary_ok =
                        end == lower.len() || !lower[end].is_ascii_alphabetic();
                    if boundary_ok {
                        result.push(digit);
                        index = end;
                        matched = true;
                        break;
                    }
                }
            }
            if !matched {
                return None;
            }
        }
        Some(result)
    }
}

#[cfg(test)]
mod tests {
    use super::MediaCapabilityProbe;

    #[test]
    fn image_probe_matches_only_the_bare_code() {
        assert!(MediaCapabilityProbe::matches_image("7K2Q"));
        assert!(MediaCapabilityProbe::matches_image(" 7k2q\n"));
        assert!(!MediaCapabilityProbe::matches_image("The code is 7K2Q."));
        assert!(!MediaCapabilityProbe::matches_image("7K2R"));
        assert!(!MediaCapabilityProbe::matches_image(""));
    }

    #[test]
    fn video_probe_matches_only_the_bare_code() {
        assert!(MediaCapabilityProbe::matches_video("M4XP"));
        assert!(MediaCapabilityProbe::matches_video("m4xp"));
        assert!(!MediaCapabilityProbe::matches_video("The code is M4XP."));
        assert!(!MediaCapabilityProbe::matches_video("M4XQ"));
    }

    #[test]
    fn audio_probe_matches_digits_and_digit_words() {
        assert!(MediaCapabilityProbe::matches_audio("375"));
        assert!(MediaCapabilityProbe::matches_audio("three seven five"));
        assert!(MediaCapabilityProbe::matches_audio("Three, seven, five."));
        assert!(!MediaCapabilityProbe::matches_audio("three seven six"));
        assert!(!MediaCapabilityProbe::matches_audio("The code is 375."));
        assert!(!MediaCapabilityProbe::matches_audio("three seven five please"));
        assert!(!MediaCapabilityProbe::matches_audio(""));
    }
}
