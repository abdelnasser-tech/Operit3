package app.operit.accessibility

import org.junit.Assert.*
import org.junit.Test

/** Verifies that the risk acknowledgment requires the exact displayed text. */
class AccessibilityRiskConsentTest {
    /** Accepts only the complete English acknowledgment, with its punctuation. */
    @Test
    fun englishAcknowledgmentRequiresEveryCharacter() {
        val expected = AccessibilityRiskConsent.ENGLISH_ACKNOWLEDGMENT
        assertTrue(AccessibilityRiskConsent.matches(expected, expected))
        assertFalse(AccessibilityRiskConsent.matches(" $expected", expected))
        assertFalse(AccessibilityRiskConsent.matches("$expected ", expected))
        assertFalse(AccessibilityRiskConsent.matches(expected.replace(",", ";"), expected))
        assertFalse(AccessibilityRiskConsent.matches(expected.dropLast(1), expected))
        assertFalse(AccessibilityRiskConsent.matches("", expected))
    }

    /** Rejects case changes and spacing changes. */
    @Test
    fun englishAcknowledgmentRequiresExactCaseAndSpacing() {
        val expected = AccessibilityRiskConsent.ENGLISH_ACKNOWLEDGMENT
        assertTrue(AccessibilityRiskConsent.matches(expected, expected))
        assertFalse(AccessibilityRiskConsent.matches(expected.lowercase(), expected))
        assertFalse(AccessibilityRiskConsent.matches(expected.replaceFirst(" ", "  "), expected))
    }
}
