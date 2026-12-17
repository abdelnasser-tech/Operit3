//! Context management parity with AndroidHarness: overflow learning from
//! provider context-length rejections, explicit auto-compact thresholds
//! (percent and absolute), and per-task token, cost, and time budgets.
//!
//! Everything here is pure decision logic. Callers own persistence and
//! UI. No cap is invented silently: a learned limit only ever lowers a
//! window the provider itself rejected, and the user can reset learned
//! limits in settings.

/// One provider context-length rejection, parsed from its error text.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ContextOverflow {
    /// The limit the provider stated, when it stated one.
    pub stated_limit_tokens: Option<i64>,
    /// The request size the provider stated, when it stated one.
    pub requested_tokens: Option<i64>,
}

/// Phrases that mark a context-length rejection across providers.
/// Matching is case-insensitive on the error text with any request
/// shape digest removed, so digest content can never trigger learning.
const OVERFLOW_MARKERS: &[&str] = &[
    "context_length_exceeded",
    "context length exceeded",
    "maximum context length",
    "max context length",
    "context window",
    "prompt is too long",
    "input is too long",
    "too many tokens",
    "exceeds the maximum number of tokens",
    "exceeds maximum",
    "token limit exceeded",
    "request too large for model",
    "input token count",
];

/// Removes a trailing request shape digest section, the same suffix
/// the fallback classifier strips before keyword matching.
fn strip_digest(error: &str) -> &str {
    match error.find("[request shape]") {
        Some(index) => error[..index].trim_end(),
        None => error,
    }
}

/// Extracts every integer of at least four digits, with thousands
/// separators removed, in order of appearance. Small numbers are
/// status codes and counts, never context limits.
fn large_numbers(text: &str) -> Vec<i64> {
    let mut numbers = Vec::new();
    let mut current = String::new();
    let flush = |current: &mut String, numbers: &mut Vec<i64>| {
        if current.len() >= 4 {
            if let Ok(value) = current.parse::<i64>() {
                numbers.push(value);
            }
        }
        current.clear();
    };
    for ch in text.chars() {
        if ch.is_ascii_digit() {
            current.push(ch);
        } else if ch == ',' && !current.is_empty() {
            // Thousands separator inside a number, keep scanning.
            continue;
        } else {
            flush(&mut current, &mut numbers);
        }
    }
    flush(&mut current, &mut numbers);
    numbers
}

/// Parses a provider error as a context-length rejection. Returns
/// None for every other error, so quota, auth, and rate limit errors
/// never teach a learned limit.
pub fn parse_context_overflow(error: &str) -> Option<ContextOverflow> {
    let text = strip_digest(error);
    let lower = text.to_ascii_lowercase();
    if !OVERFLOW_MARKERS.iter().any(|marker| lower.contains(marker)) {
        return None;
    }
    // "prompt is too long" alone can be a content policy phrase on
    // some gateways. Require a token or context word beside it.
    if lower.contains("prompt is too long")
        && !lower.contains("token")
        && !lower.contains("context")
    {
        return None;
    }
    let numbers = large_numbers(text);
    // Common shapes:
    // "maximum context length is 128000 tokens, however you requested 140000"
    // "prompt is too long: 213462 tokens > 200000 maximum"
    // "input token count (1050000) exceeds the maximum number of tokens allowed (1000000)"
    let (stated_limit_tokens, requested_tokens) = if lower.contains("requested")
        || lower.contains("maximum context length is")
        || lower.contains("max context length is")
    {
        (numbers.first().copied(), numbers.get(1).copied())
    } else if numbers.len() >= 2 {
        // Requested first, limit second in the remaining shapes. The
        // limit is the smaller of the two when both are present.
        let (a, b) = (numbers[0], numbers[1]);
        if a > b {
            (Some(b), Some(a))
        } else {
            (Some(a), Some(b))
        }
    } else {
        (numbers.first().copied(), None)
    };
    Some(ContextOverflow {
        stated_limit_tokens,
        requested_tokens,
    })
}

/// The window to remember for one provider and model after an
/// overflow. A stated limit wins. Without one, the attempted size
/// shrinks to 80 percent, matching the Harness overflow learning
/// step. Never raises a window and never goes below 1000 tokens.
pub fn learned_limit_tokens(
    overflow: &ContextOverflow,
    configured_window_tokens: i64,
    attempted_tokens: i64,
) -> Option<i64> {
    let candidate = match overflow.stated_limit_tokens {
        Some(limit) if limit >= 1000 => limit,
        _ => {
            let basis = if attempted_tokens > 0 {
                attempted_tokens
            } else {
                configured_window_tokens
            };
            if basis <= 0 {
                return None;
            }
            basis * 4 / 5
        }
    };
    let learned = candidate.max(1000);
    if configured_window_tokens > 0 && learned >= configured_window_tokens {
        // The provider rejected at or above the configured window.
        // Still learn the stated limit when it equals the window,
        // because compaction thresholds then use the real number.
        if overflow.stated_limit_tokens.is_some() {
            return Some(learned);
        }
        return None;
    }
    Some(learned)
}

/// Effective window for thresholds: the configured window capped by
/// any learned limit for this provider and model.
pub fn effective_window_tokens(configured: i64, learned: Option<i64>) -> i64 {
    match learned {
        Some(limit) if limit > 0 && (configured <= 0 || limit < configured) => limit,
        _ => configured,
    }
}

/// Whether auto-compaction is due. The percent threshold and the
/// absolute threshold are independent triggers, the earlier wins.
/// An absolute threshold of 0 is off. Percent is clamped to 1..=100.
pub fn auto_compact_due(
    current_tokens: i64,
    window_tokens: i64,
    percent: i64,
    absolute_tokens: i64,
    enabled: bool,
) -> bool {
    if !enabled || current_tokens <= 0 {
        return false;
    }
    if absolute_tokens > 0 && current_tokens >= absolute_tokens {
        return true;
    }
    if window_tokens <= 0 {
        return false;
    }
    let percent = percent.clamp(1, 100) as f64;
    current_tokens as f64 >= window_tokens as f64 * percent / 100.0
}

/// Per-task budgets. Zero means that budget is off. Defaults are all
/// zero, so nothing pauses until the user sets a budget.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct TaskBudgets {
    pub token_limit: i64,
    pub cost_limit_usd: f64,
    pub minute_limit: i64,
}

impl TaskBudgets {
    pub fn any_enabled(&self) -> bool {
        self.token_limit > 0 || self.cost_limit_usd > 0.0 || self.minute_limit > 0
    }
}

/// Why a task paused at a budget boundary.
#[derive(Clone, Debug, PartialEq)]
pub enum BudgetPause {
    Tokens { used: i64, limit: i64 },
    Cost { estimated_usd: f64, limit_usd: f64 },
    Time { elapsed_minutes: i64, limit_minutes: i64 },
}

impl BudgetPause {
    /// Visible chat note for the pause. Exact numbers, never invented.
    pub fn note(&self) -> String {
        match self {
            BudgetPause::Tokens { used, limit } => format!(
                "Task budget reached: {used} tokens used of the {limit} token budget. Send a message to continue, or raise the budget in Prompt settings."
            ),
            BudgetPause::Cost {
                estimated_usd,
                limit_usd,
            } => format!(
                "Task budget reached: estimated cost {estimated_usd:.4} USD of the {limit_usd:.4} USD budget. Send a message to continue, or raise the budget in Prompt settings."
            ),
            BudgetPause::Time {
                elapsed_minutes,
                limit_minutes,
            } => format!(
                "Task budget reached: {elapsed_minutes} minutes elapsed of the {limit_minutes} minute budget. Send a message to continue, or raise the budget in Prompt settings."
            ),
        }
    }
}

/// Estimated cost in USD from token counts and per-million pricing.
/// Returns None when pricing is unknown, so a cost budget never
/// pauses on an invented price.
pub fn estimate_cost_usd(
    input_tokens: i64,
    cached_input_tokens: i64,
    output_tokens: i64,
    input_price_per_million: Option<f64>,
    cached_input_price_per_million: Option<f64>,
    output_price_per_million: Option<f64>,
) -> Option<f64> {
    let input_price = input_price_per_million?;
    let output_price = output_price_per_million?;
    let cached = cached_input_tokens.clamp(0, input_tokens.max(0));
    let uncached = (input_tokens - cached).max(0);
    let cached_price = cached_input_price_per_million.unwrap_or(input_price);
    Some(
        (uncached as f64 * input_price
            + cached as f64 * cached_price
            + output_tokens.max(0) as f64 * output_price)
            / 1_000_000.0,
    )
}

/// Checks budgets at a round boundary. Token and time budgets use
/// exact counters. The cost budget only fires when an estimate from
/// known pricing exists.
pub fn budget_pause(
    budgets: &TaskBudgets,
    used_tokens: i64,
    estimated_cost_usd: Option<f64>,
    elapsed_ms: i64,
) -> Option<BudgetPause> {
    if budgets.token_limit > 0 && used_tokens >= budgets.token_limit {
        return Some(BudgetPause::Tokens {
            used: used_tokens,
            limit: budgets.token_limit,
        });
    }
    if budgets.cost_limit_usd > 0.0 {
        if let Some(estimated) = estimated_cost_usd {
            if estimated >= budgets.cost_limit_usd {
                return Some(BudgetPause::Cost {
                    estimated_usd: estimated,
                    limit_usd: budgets.cost_limit_usd,
                });
            }
        }
    }
    if budgets.minute_limit > 0 && elapsed_ms >= budgets.minute_limit * 60_000 {
        return Some(BudgetPause::Time {
            elapsed_minutes: elapsed_ms / 60_000,
            limit_minutes: budgets.minute_limit,
        });
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_openai_style_overflow() {
        let overflow = parse_context_overflow(
            "HTTP 400: This model's maximum context length is 128000 tokens. However, you requested 140000 tokens.",
        )
        .unwrap();
        assert_eq!(overflow.stated_limit_tokens, Some(128000));
        assert_eq!(overflow.requested_tokens, Some(140000));
    }

    #[test]
    fn parses_anthropic_style_overflow() {
        let overflow =
            parse_context_overflow("prompt is too long: 213462 tokens > 200000 maximum")
                .unwrap();
        assert_eq!(overflow.stated_limit_tokens, Some(200000));
        assert_eq!(overflow.requested_tokens, Some(213462));
    }

    #[test]
    fn parses_gemini_style_overflow_with_separators() {
        let overflow = parse_context_overflow(
            "The input token count (1,050,000) exceeds the maximum number of tokens allowed (1,000,000).",
        )
        .unwrap();
        assert_eq!(overflow.stated_limit_tokens, Some(1000000));
        assert_eq!(overflow.requested_tokens, Some(1050000));
    }

    #[test]
    fn non_overflow_errors_never_parse() {
        assert!(parse_context_overflow("HTTP 429: rate limit exceeded, retry after 30s").is_none());
        assert!(parse_context_overflow("HTTP 401: invalid api key").is_none());
        assert!(parse_context_overflow("HTTP 402: insufficient balance").is_none());
        // Digest content must not trigger learning.
        assert!(parse_context_overflow(
            "HTTP 500: upstream error [request shape] context length exceeded 128000"
        )
        .is_none());
    }

    #[test]
    fn learned_limit_uses_stated_then_shrinks() {
        let stated = ContextOverflow {
            stated_limit_tokens: Some(128000),
            requested_tokens: Some(140000),
        };
        assert_eq!(learned_limit_tokens(&stated, 200000, 140000), Some(128000));
        let unstated = ContextOverflow {
            stated_limit_tokens: None,
            requested_tokens: None,
        };
        assert_eq!(learned_limit_tokens(&unstated, 200000, 150000), Some(120000));
        assert_eq!(learned_limit_tokens(&unstated, 0, 0), None);
    }

    #[test]
    fn effective_window_caps_at_learned() {
        assert_eq!(effective_window_tokens(200000, Some(128000)), 128000);
        assert_eq!(effective_window_tokens(200000, Some(256000)), 200000);
        assert_eq!(effective_window_tokens(200000, None), 200000);
    }

    #[test]
    fn auto_compact_percent_and_absolute() {
        // Harness default 80 percent.
        assert!(auto_compact_due(160000, 200000, 80, 0, true));
        assert!(!auto_compact_due(159999, 200000, 80, 0, true));
        // Absolute presets fire regardless of window size.
        assert!(auto_compact_due(250000, 1000000, 80, 250000, true));
        assert!(auto_compact_due(350000, 1000000, 80, 350000, true));
        assert!(!auto_compact_due(249999, 1000000, 80, 250000, true));
        assert!(!auto_compact_due(999999, 1000000, 80, 0, false));
    }

    #[test]
    fn budgets_pause_only_when_set() {
        let off = TaskBudgets::default();
        assert!(!off.any_enabled());
        assert!(budget_pause(&off, 10_000_000, Some(999.0), 999_999_999).is_none());
        let budgets = TaskBudgets {
            token_limit: 100000,
            cost_limit_usd: 1.0,
            minute_limit: 30,
        };
        assert!(matches!(
            budget_pause(&budgets, 100000, None, 0),
            Some(BudgetPause::Tokens { .. })
        ));
        assert!(matches!(
            budget_pause(&budgets, 0, Some(1.5), 0),
            Some(BudgetPause::Cost { .. })
        ));
        // Unknown pricing never pauses on cost.
        assert!(budget_pause(&budgets, 0, None, 0).is_none());
        assert!(matches!(
            budget_pause(&budgets, 0, None, 31 * 60_000),
            Some(BudgetPause::Time { .. })
        ));
    }

    #[test]
    fn cost_estimate_uses_cached_price() {
        let cost = estimate_cost_usd(
            1_000_000,
            500_000,
            100_000,
            Some(2.0),
            Some(0.5),
            Some(10.0),
        )
        .unwrap();
        // 0.5M uncached at 2, 0.5M cached at 0.5, 0.1M output at 10.
        assert!((cost - 2.25).abs() < 1e-9);
        assert!(estimate_cost_usd(1000, 0, 1000, None, None, Some(10.0)).is_none());
    }
}
