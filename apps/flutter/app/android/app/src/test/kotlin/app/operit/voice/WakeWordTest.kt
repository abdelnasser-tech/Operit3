package app.operit.voice

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Operit 1 wake defaults, phrase matching, and keyword attachments. */
class WakeWordTest {
    @Test
    fun operit1Defaults() {
        assertFalse(WakeWordPreferences.DEFAULT_ALWAYS_LISTENING_ENABLED)
        assertEquals("Xiao Ou", WakeWordPreferences.DEFAULT_WAKE_PHRASE)
        assertFalse(WakeWordPreferences.DEFAULT_WAKE_PHRASE_REGEX_ENABLED)
        assertEquals("stt", WakeWordPreferences.DEFAULT_WAKE_RECOGNITION_MODE)
        assertEquals(5, WakeWordPreferences.DEFAULT_VOICE_CALL_INACTIVITY_TIMEOUT_SECONDS)
        assertTrue(WakeWordPreferences.DEFAULT_WAKE_GREETING_ENABLED)
        assertEquals("I'm here", WakeWordPreferences.DEFAULT_WAKE_GREETING_TEXT)
        assertFalse(WakeWordPreferences.DEFAULT_WAKE_CREATE_NEW_CHAT_ON_WAKE_ENABLED)
        assertEquals("Global Assistant", WakeWordPreferences.DEFAULT_AUTO_NEW_CHAT_GROUP)
        assertTrue(WakeWordPreferences.DEFAULT_VOICE_AUTO_ATTACH_ENABLED)
        assertEquals(0.865f, WakeWordPreferences.DEFAULT_SENSITIVITY, 0.0f)
        assertEquals("en-US", WakeWordPreferences.DEFAULT_LANGUAGE)
    }

    @Test
    fun defaultAutoAttachItemsMatchOperit1() {
        val items = WakeWordPreferences.defaultVoiceAutoAttachItems()
        assertEquals(4, items.size)
        assertEquals("screen_ocr", items[0].id)
        assertEquals("Screen", items[0].keywords)
        assertEquals("notifications", items[1].id)
        assertEquals("Notification", items[1].keywords)
        assertEquals("location", items[2].id)
        assertEquals("Which location", items[2].keywords)
        assertEquals("time", items[3].id)
        assertEquals("Time|What time", items[3].keywords)
        assertTrue(items.all { it.enabled })
    }

    @Test
    fun plainPhraseMatchingNormalizes() {
        assertTrue(WakePhraseMatcher.matches("Hey, Xiao Ou!", "Xiao Ou", false))
        assertTrue(WakePhraseMatcher.matches("小欧，你好", "小欧", false))
        assertFalse(WakePhraseMatcher.matches("hello there", "Xiao Ou", false))
        assertFalse(WakePhraseMatcher.matches("hello", "  ", false))
    }

    @Test
    fun regexPhraseMatching() {
        assertTrue(WakePhraseMatcher.matches("hey operit now", "operit|assistant", true))
        assertFalse(WakePhraseMatcher.matches("hey there", "operit|assistant", true))
        assertFalse(WakePhraseMatcher.matches("hey", "[invalid", true))
        assertFalse(WakePhraseMatcher.matches("hey", "", true))
    }

    @Test
    fun keywordMatchingSplits() {
        assertTrue(WakePhraseMatcher.matchesKeywords("what time is it", "Time|What time"))
        assertTrue(WakePhraseMatcher.matchesKeywords("show my Screen", "Screen"))
        assertFalse(WakePhraseMatcher.matchesKeywords("hello", "Screen"))
        assertFalse(WakePhraseMatcher.matchesKeywords("", "Screen"))
    }

    @Test
    fun featureExtractorProducesTemplateShape() {
        val sampleRate = 16000
        val pcm = ShortArray(sampleRate / 2) { index ->
            (kotlin.math.sin(index * 2 * Math.PI * 440 / sampleRate) * 12000).toInt().toShort()
        }
        val features = PersonalWakeFeatureExtractor.extractFeatures(pcm, pcm.size)
        assertTrue(features.isNotEmpty())
        assertEquals(0, features.size % (13 * 3))
    }
}
