package app.operit.voice

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Wake word and voice floating window settings.
 *
 * Field names, defaults, and ranges port Operit 1 WakeWordPreferences and its
 * AssistantConfigScreen exactly, with two settings Operit 1 hardcoded now
 * exposed: recognition language (Operit 1 always used zh-CN) and personal
 * template sensitivity (Operit 1 similarity threshold 0.865). The English
 * default wake phrase is Xiao Ou, the Operit 1 placeholder example and the
 * transliteration of its Chinese default.
 *
 * Storage is SharedPreferences so the foreground service can read the toggle
 * and phrase without a Flutter engine. The keep-alive notification presenter
 * reads [KEY_ALWAYS_LISTENING_ENABLED] from the same store for its label.
 */
class WakeWordPreferences(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(STORE_NAME, Context.MODE_PRIVATE)

    enum class WakeRecognitionMode { STT, PERSONAL_TEMPLATE }

    enum class VoiceAutoAttachType { SCREEN_OCR, NOTIFICATIONS, LOCATION, TIME }

    data class VoiceAutoAttachItem(
        val id: String,
        val type: VoiceAutoAttachType,
        val enabled: Boolean = true,
        val keywords: String = "",
        val params: Map<String, String> = emptyMap(),
    )

    data class Settings(
        val alwaysListeningEnabled: Boolean = DEFAULT_ALWAYS_LISTENING_ENABLED,
        val wakePhrase: String = DEFAULT_WAKE_PHRASE,
        val wakePhraseRegexEnabled: Boolean = DEFAULT_WAKE_PHRASE_REGEX_ENABLED,
        val wakeRecognitionMode: WakeRecognitionMode = WakeRecognitionMode.STT,
        val personalTemplateCount: Int = 0,
        val voiceCallInactivityTimeoutSeconds: Int =
            DEFAULT_VOICE_CALL_INACTIVITY_TIMEOUT_SECONDS,
        val wakeGreetingEnabled: Boolean = DEFAULT_WAKE_GREETING_ENABLED,
        val wakeGreetingText: String = DEFAULT_WAKE_GREETING_TEXT,
        val wakeCreateNewChatOnWakeEnabled: Boolean =
            DEFAULT_WAKE_CREATE_NEW_CHAT_ON_WAKE_ENABLED,
        val autoNewChatGroup: String = DEFAULT_AUTO_NEW_CHAT_GROUP,
        val voiceAutoAttachEnabled: Boolean = DEFAULT_VOICE_AUTO_ATTACH_ENABLED,
        val voiceAutoAttachItems: List<VoiceAutoAttachItem> = defaultVoiceAutoAttachItems(),
        val sensitivity: Float = DEFAULT_SENSITIVITY,
        val language: String = DEFAULT_LANGUAGE,
    )

    fun settings(): Settings = Settings(
        alwaysListeningEnabled = prefs.getBoolean(
            KEY_ALWAYS_LISTENING_ENABLED, DEFAULT_ALWAYS_LISTENING_ENABLED,
        ),
        wakePhrase = prefs.getString(KEY_WAKE_PHRASE, null)
            ?.takeIf { it.isNotBlank() } ?: DEFAULT_WAKE_PHRASE,
        wakePhraseRegexEnabled = prefs.getBoolean(
            KEY_WAKE_PHRASE_REGEX_ENABLED, DEFAULT_WAKE_PHRASE_REGEX_ENABLED,
        ),
        wakeRecognitionMode = when (
            prefs.getString(KEY_WAKE_RECOGNITION_MODE, DEFAULT_WAKE_RECOGNITION_MODE)
                ?.lowercase()
        ) {
            "personal_template" -> WakeRecognitionMode.PERSONAL_TEMPLATE
            else -> WakeRecognitionMode.STT
        },
        personalTemplateCount = personalWakeTemplates().size,
        voiceCallInactivityTimeoutSeconds = prefs.getInt(
            KEY_VOICE_CALL_INACTIVITY_TIMEOUT_SECONDS,
            DEFAULT_VOICE_CALL_INACTIVITY_TIMEOUT_SECONDS,
        ).coerceIn(1, 600),
        wakeGreetingEnabled = prefs.getBoolean(
            KEY_WAKE_GREETING_ENABLED, DEFAULT_WAKE_GREETING_ENABLED,
        ),
        wakeGreetingText = prefs.getString(KEY_WAKE_GREETING_TEXT, null)
            ?.takeIf { it.isNotBlank() } ?: DEFAULT_WAKE_GREETING_TEXT,
        wakeCreateNewChatOnWakeEnabled = prefs.getBoolean(
            KEY_WAKE_CREATE_NEW_CHAT_ON_WAKE_ENABLED,
            DEFAULT_WAKE_CREATE_NEW_CHAT_ON_WAKE_ENABLED,
        ),
        autoNewChatGroup = prefs.getString(KEY_AUTO_NEW_CHAT_GROUP, null)
            ?.takeIf { it.isNotBlank() } ?: DEFAULT_AUTO_NEW_CHAT_GROUP,
        voiceAutoAttachEnabled = prefs.getBoolean(
            KEY_VOICE_AUTO_ATTACH_ENABLED, DEFAULT_VOICE_AUTO_ATTACH_ENABLED,
        ),
        voiceAutoAttachItems = voiceAutoAttachItems(),
        sensitivity = prefs.getFloat(KEY_SENSITIVITY, DEFAULT_SENSITIVITY)
            .coerceIn(MIN_SENSITIVITY, MAX_SENSITIVITY),
        language = prefs.getString(KEY_LANGUAGE, null)
            ?.takeIf { it.isNotBlank() } ?: DEFAULT_LANGUAGE,
    )

    /** Saves every settings field except templates, which enroll separately. */
    fun save(settings: Settings) {
        prefs.edit()
            .putBoolean(KEY_ALWAYS_LISTENING_ENABLED, settings.alwaysListeningEnabled)
            .putString(
                KEY_WAKE_PHRASE,
                settings.wakePhrase.ifBlank { DEFAULT_WAKE_PHRASE },
            )
            .putBoolean(KEY_WAKE_PHRASE_REGEX_ENABLED, settings.wakePhraseRegexEnabled)
            .putString(
                KEY_WAKE_RECOGNITION_MODE,
                when (settings.wakeRecognitionMode) {
                    WakeRecognitionMode.STT -> "stt"
                    WakeRecognitionMode.PERSONAL_TEMPLATE -> "personal_template"
                },
            )
            .putInt(
                KEY_VOICE_CALL_INACTIVITY_TIMEOUT_SECONDS,
                settings.voiceCallInactivityTimeoutSeconds.coerceIn(1, 600),
            )
            .putBoolean(KEY_WAKE_GREETING_ENABLED, settings.wakeGreetingEnabled)
            .putString(
                KEY_WAKE_GREETING_TEXT,
                settings.wakeGreetingText.ifBlank { DEFAULT_WAKE_GREETING_TEXT },
            )
            .putBoolean(
                KEY_WAKE_CREATE_NEW_CHAT_ON_WAKE_ENABLED,
                settings.wakeCreateNewChatOnWakeEnabled,
            )
            .putString(
                KEY_AUTO_NEW_CHAT_GROUP,
                settings.autoNewChatGroup.ifBlank { DEFAULT_AUTO_NEW_CHAT_GROUP },
            )
            .putBoolean(KEY_VOICE_AUTO_ATTACH_ENABLED, settings.voiceAutoAttachEnabled)
            .putString(
                KEY_VOICE_AUTO_ATTACH_ITEMS_JSON,
                encodeVoiceAutoAttachItems(settings.voiceAutoAttachItems),
            )
            .putFloat(
                KEY_SENSITIVITY,
                settings.sensitivity.coerceIn(MIN_SENSITIVITY, MAX_SENSITIVITY),
            )
            .putString(KEY_LANGUAGE, settings.language.ifBlank { DEFAULT_LANGUAGE })
            .apply()
    }

    fun saveAlwaysListeningEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_ALWAYS_LISTENING_ENABLED, enabled).apply()
    }

    fun personalWakeTemplates(): List<FloatArray> {
        val raw = prefs.getString(KEY_PERSONAL_WAKE_TEMPLATES_JSON, null)
        if (raw.isNullOrBlank()) return emptyList()
        return runCatching {
            val array = JSONArray(raw)
            List(array.length()) { index ->
                val features = array.getJSONObject(index).getJSONArray("features")
                FloatArray(features.length()) { features.getDouble(it).toFloat() }
            }.filter { it.isNotEmpty() }
        }.getOrDefault(emptyList())
    }

    fun savePersonalWakeTemplates(templates: List<FloatArray>) {
        val array = JSONArray()
        for (template in templates) {
            val features = JSONArray()
            for (value in template) features.put(value.toDouble())
            array.put(JSONObject().put("features", features))
        }
        prefs.edit().putString(KEY_PERSONAL_WAKE_TEMPLATES_JSON, array.toString()).apply()
    }

    fun voiceAutoAttachItems(): List<VoiceAutoAttachItem> {
        val raw = prefs.getString(KEY_VOICE_AUTO_ATTACH_ITEMS_JSON, null)
        if (raw.isNullOrBlank()) return defaultVoiceAutoAttachItems()
        return runCatching {
            val array = JSONArray(raw)
            List(array.length()) { index ->
                val item = array.getJSONObject(index)
                val params = mutableMapOf<String, String>()
                val rawParams = item.optJSONObject("params")
                if (rawParams != null) {
                    for (key in rawParams.keys()) params[key] = rawParams.optString(key)
                }
                VoiceAutoAttachItem(
                    id = item.optString("id"),
                    type = VoiceAutoAttachType.valueOf(item.getString("type")),
                    enabled = item.optBoolean("enabled", true),
                    keywords = item.optString("keywords"),
                    params = params,
                )
            }
        }.getOrDefault(defaultVoiceAutoAttachItems())
    }

    /** Notifies on any wake setting change, including notification toggles. */
    fun registerListener(listener: SharedPreferences.OnSharedPreferenceChangeListener) {
        prefs.registerOnSharedPreferenceChangeListener(listener)
    }

    fun unregisterListener(listener: SharedPreferences.OnSharedPreferenceChangeListener) {
        prefs.unregisterOnSharedPreferenceChangeListener(listener)
    }

    companion object {
        const val STORE_NAME = "wake_word_preferences"
        const val KEY_ALWAYS_LISTENING_ENABLED = "always_listening_enabled"
        const val KEY_WAKE_PHRASE = "wake_phrase"
        const val KEY_WAKE_PHRASE_REGEX_ENABLED = "wake_phrase_regex_enabled"
        const val KEY_WAKE_RECOGNITION_MODE = "wake_recognition_mode"
        const val KEY_PERSONAL_WAKE_TEMPLATES_JSON = "personal_wake_templates_json"
        const val KEY_VOICE_CALL_INACTIVITY_TIMEOUT_SECONDS =
            "voice_call_inactivity_timeout_seconds"
        const val KEY_WAKE_GREETING_ENABLED = "wake_greeting_enabled"
        const val KEY_WAKE_GREETING_TEXT = "wake_greeting_text"
        const val KEY_WAKE_CREATE_NEW_CHAT_ON_WAKE_ENABLED =
            "wake_create_new_chat_on_wake_enabled"
        const val KEY_AUTO_NEW_CHAT_GROUP = "auto_new_chat_group"
        const val KEY_VOICE_AUTO_ATTACH_ENABLED = "voice_auto_attach_enabled"
        const val KEY_VOICE_AUTO_ATTACH_ITEMS_JSON = "voice_auto_attach_items_json"
        const val KEY_SENSITIVITY = "wake_sensitivity"
        const val KEY_LANGUAGE = "wake_language"

        const val DEFAULT_ALWAYS_LISTENING_ENABLED = false
        const val DEFAULT_WAKE_PHRASE = "Xiao Ou"
        const val DEFAULT_WAKE_PHRASE_REGEX_ENABLED = false
        const val DEFAULT_WAKE_RECOGNITION_MODE = "stt"
        const val DEFAULT_VOICE_CALL_INACTIVITY_TIMEOUT_SECONDS = 5
        const val DEFAULT_WAKE_GREETING_ENABLED = true
        const val DEFAULT_WAKE_GREETING_TEXT = "I'm here"
        const val DEFAULT_WAKE_CREATE_NEW_CHAT_ON_WAKE_ENABLED = false
        const val DEFAULT_AUTO_NEW_CHAT_GROUP = "Global Assistant"
        const val DEFAULT_VOICE_AUTO_ATTACH_ENABLED = true
        const val DEFAULT_SENSITIVITY = 0.865f
        const val MIN_SENSITIVITY = 0.50f
        const val MAX_SENSITIVITY = 0.99f
        const val DEFAULT_LANGUAGE = "en-US"

        /** Operit 1 default keyword attachment items, English keywords. */
        fun defaultVoiceAutoAttachItems(): List<VoiceAutoAttachItem> = listOf(
            VoiceAutoAttachItem(
                id = "screen_ocr",
                type = VoiceAutoAttachType.SCREEN_OCR,
                enabled = true,
                keywords = "Screen",
            ),
            VoiceAutoAttachItem(
                id = "notifications",
                type = VoiceAutoAttachType.NOTIFICATIONS,
                enabled = true,
                keywords = "Notification",
            ),
            VoiceAutoAttachItem(
                id = "location",
                type = VoiceAutoAttachType.LOCATION,
                enabled = true,
                keywords = "Which location",
            ),
            VoiceAutoAttachItem(
                id = "time",
                type = VoiceAutoAttachType.TIME,
                enabled = true,
                keywords = "Time|What time",
            ),
        )

        fun encodeVoiceAutoAttachItems(items: List<VoiceAutoAttachItem>): String {
            val array = JSONArray()
            for (item in items) {
                val params = JSONObject()
                for ((key, value) in item.params) params.put(key, value)
                array.put(
                    JSONObject()
                        .put("id", item.id)
                        .put("type", item.type.name)
                        .put("enabled", item.enabled)
                        .put("keywords", item.keywords)
                        .put("params", params),
                )
            }
            return array.toString()
        }
    }
}
