package app.operit.voice

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import app.operit.OperitCoreService
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/**
 * Dart bridge for wake word settings, personal template enrollment, and the
 * voice floating window. Registered on the main engine and on floating
 * window child engines. Permission requests need an activity and are only
 * available on the main engine.
 */
class WakeWordChannel(
    private val context: Context,
    private val activity: Activity?,
) : MethodChannel.MethodCallHandler {
    private val appContext = context.applicationContext
    private val prefs = WakeWordPreferences(appContext)
    private val handler = Handler(Looper.getMainLooper())

    fun configure(messenger: BinaryMessenger) {
        MethodChannel(messenger, CHANNEL).setMethodCallHandler(this)
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        try {
            when (call.method) {
                "getSettings" -> result.success(settingsMap(prefs.settings()))
                "saveSettings" -> {
                    val map = call.arguments as? Map<*, *>
                        ?: throw IllegalArgumentException("Settings map is required")
                    val updated = settingsFromMap(map)
                    prefs.save(updated)
                    if (updated.alwaysListeningEnabled) {
                        // Make sure the foreground service is alive to apply it.
                        // The controller also observes the preference store.
                        OperitCoreService.start(appContext)
                    }
                    result.success(settingsMap(prefs.settings()))
                }
                "status" -> result.success(
                    mapOf(
                        "alwaysListeningEnabled" to
                            prefs.settings().alwaysListeningEnabled,
                        "voiceWindowOpen" to VoiceFloatingWindowLauncher.isOpen(),
                        "microphonePermission" to hasMicrophonePermission(),
                        "overlayPermission" to Settings.canDrawOverlays(appContext),
                    ),
                )
                "openVoiceWindow" -> {
                    val wakeLaunched = call.argument<Boolean>("wakeLaunched") ?: false
                    result.success(
                        VoiceFloatingWindowLauncher.open(appContext, wakeLaunched),
                    )
                }
                "enrollTemplate" -> enrollTemplate(result)
                "saveTemplates" -> {
                    val raw = call.argument<List<*>>("templates").orEmpty()
                    val templates = raw.map { entry ->
                        val values = entry as? List<*>
                            ?: throw IllegalArgumentException("Template must be a list")
                        FloatArray(values.size) { index ->
                            (values[index] as? Number)?.toFloat()
                                ?: throw IllegalArgumentException(
                                    "Template features must be numbers",
                                )
                        }
                    }
                    prefs.savePersonalWakeTemplates(templates)
                    result.success(settingsMap(prefs.settings()))
                }
                "clearTemplates" -> {
                    prefs.savePersonalWakeTemplates(emptyList())
                    result.success(settingsMap(prefs.settings()))
                }
                "hasMicrophonePermission" -> result.success(hasMicrophonePermission())
                "requestMicrophonePermission" -> {
                    val host = activity
                    if (host == null) {
                        result.error(
                            "NO_ACTIVITY",
                            "Microphone permission can only be requested from the app",
                            null,
                        )
                    } else {
                        host.requestPermissions(
                            arrayOf(Manifest.permission.RECORD_AUDIO),
                            REQUEST_MICROPHONE,
                        )
                        result.success(hasMicrophonePermission())
                    }
                }
                "hasOverlayPermission" ->
                    result.success(Settings.canDrawOverlays(appContext))
                "requestOverlayPermission" -> {
                    if (!Settings.canDrawOverlays(appContext)) {
                        val intent = Intent(
                            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:${appContext.packageName}"),
                        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        appContext.startActivity(intent)
                    }
                    result.success(Settings.canDrawOverlays(appContext))
                }
                else -> result.notImplemented()
            }
        } catch (error: Exception) {
            result.error("WAKE_WORD_ERROR", error.message, null)
        }
    }

    private fun hasMicrophonePermission(): Boolean =
        appContext.checkSelfPermission(Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    /** Records one template off the main thread, Operit 1 enrollment timing. */
    private fun enrollTemplate(result: MethodChannel.Result) {
        if (!hasMicrophonePermission()) {
            result.error(
                "MICROPHONE_PERMISSION",
                "Microphone permission is required to record wake templates",
                null,
            )
            return
        }
        Thread({
            val features = runCatching { PersonalWakeEnrollment.recordOneTemplate() }
            handler.post {
                features.fold(
                    onSuccess = { recorded ->
                        if (recorded == null) {
                            result.error(
                                "NO_SPEECH",
                                "No speech was recorded. Say the wake phrase and try again.",
                                null,
                            )
                        } else {
                            result.success(recorded.map { it.toDouble() })
                        }
                    },
                    onFailure = { error ->
                        result.error("ENROLL_FAILED", error.message, null)
                    },
                )
            }
        }, "operit-wake-enroll").start()
    }

    private fun settingsMap(settings: WakeWordPreferences.Settings): Map<String, Any?> =
        mapOf(
            "alwaysListeningEnabled" to settings.alwaysListeningEnabled,
            "wakePhrase" to settings.wakePhrase,
            "wakePhraseRegexEnabled" to settings.wakePhraseRegexEnabled,
            "wakeRecognitionMode" to when (settings.wakeRecognitionMode) {
                WakeWordPreferences.WakeRecognitionMode.STT -> "stt"
                WakeWordPreferences.WakeRecognitionMode.PERSONAL_TEMPLATE ->
                    "personal_template"
            },
            "personalTemplateCount" to settings.personalTemplateCount,
            "voiceCallInactivityTimeoutSeconds" to
                settings.voiceCallInactivityTimeoutSeconds,
            "wakeGreetingEnabled" to settings.wakeGreetingEnabled,
            "wakeGreetingText" to settings.wakeGreetingText,
            "wakeCreateNewChatOnWakeEnabled" to
                settings.wakeCreateNewChatOnWakeEnabled,
            "autoNewChatGroup" to settings.autoNewChatGroup,
            "voiceAutoAttachEnabled" to settings.voiceAutoAttachEnabled,
            "voiceAutoAttachItems" to settings.voiceAutoAttachItems.map { item ->
                mapOf(
                    "id" to item.id,
                    "type" to item.type.name,
                    "enabled" to item.enabled,
                    "keywords" to item.keywords,
                    "params" to item.params,
                )
            },
            "sensitivity" to settings.sensitivity.toDouble(),
            "language" to settings.language,
        )

    private fun settingsFromMap(map: Map<*, *>): WakeWordPreferences.Settings {
        val current = prefs.settings()
        fun bool(key: String, fallback: Boolean): Boolean =
            (map[key] as? Boolean) ?: fallback
        fun text(key: String, fallback: String): String =
            (map[key] as? String) ?: fallback
        val items = (map["voiceAutoAttachItems"] as? List<*>)?.mapNotNull { entry ->
            val item = entry as? Map<*, *> ?: return@mapNotNull null
            val type = runCatching {
                WakeWordPreferences.VoiceAutoAttachType.valueOf(
                    item["type"] as String,
                )
            }.getOrNull() ?: return@mapNotNull null
            val params = (item["params"] as? Map<*, *>)?.entries
                ?.associate { it.key.toString() to it.value.toString() }
                .orEmpty()
            WakeWordPreferences.VoiceAutoAttachItem(
                id = item["id"] as? String ?: type.name.lowercase(),
                type = type,
                enabled = item["enabled"] as? Boolean ?: true,
                keywords = item["keywords"] as? String ?: "",
                params = params,
            )
        } ?: current.voiceAutoAttachItems
        return current.copy(
            alwaysListeningEnabled = bool(
                "alwaysListeningEnabled", current.alwaysListeningEnabled,
            ),
            wakePhrase = text("wakePhrase", current.wakePhrase),
            wakePhraseRegexEnabled = bool(
                "wakePhraseRegexEnabled", current.wakePhraseRegexEnabled,
            ),
            wakeRecognitionMode = when (map["wakeRecognitionMode"] as? String) {
                "personal_template" ->
                    WakeWordPreferences.WakeRecognitionMode.PERSONAL_TEMPLATE
                "stt" -> WakeWordPreferences.WakeRecognitionMode.STT
                else -> current.wakeRecognitionMode
            },
            voiceCallInactivityTimeoutSeconds =
                (map["voiceCallInactivityTimeoutSeconds"] as? Number)?.toInt()
                    ?: current.voiceCallInactivityTimeoutSeconds,
            wakeGreetingEnabled = bool(
                "wakeGreetingEnabled", current.wakeGreetingEnabled,
            ),
            wakeGreetingText = text("wakeGreetingText", current.wakeGreetingText),
            wakeCreateNewChatOnWakeEnabled = bool(
                "wakeCreateNewChatOnWakeEnabled",
                current.wakeCreateNewChatOnWakeEnabled,
            ),
            autoNewChatGroup = text("autoNewChatGroup", current.autoNewChatGroup),
            voiceAutoAttachEnabled = bool(
                "voiceAutoAttachEnabled", current.voiceAutoAttachEnabled,
            ),
            voiceAutoAttachItems = items,
            sensitivity = (map["sensitivity"] as? Number)?.toFloat()
                ?: current.sensitivity,
            language = text("language", current.language),
        )
    }

    companion object {
        const val CHANNEL = "operit/wake_word"
        private const val REQUEST_MICROPHONE = 9417
    }
}
