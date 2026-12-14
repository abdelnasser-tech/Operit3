package app.operit

import android.content.Context
import android.content.pm.PackageManager
import app.operit.core.tools.system.AndroidRootExecutionMode
import app.operit.core.tools.system.AndroidRootExecutionSettings
import app.operit.core.tools.system.AndroidRootShell
import rikka.shizuku.Shizuku

/** Represents the current Shizuku authorization state for Android host features. */
enum class ShizukuAuthorizationStatus {
    Unavailable,
    Missing,
    Authorized,
}

/** Stores and reads optional Android host privilege authorizations. */
object AndroidPrivilegeAuthorization {
    private const val PREFERENCES_NAME = "android_privilege_authorization"
    private const val ROOT_AUTHORIZED_KEY = "root_authorized"
    private const val ROOT_EXECUTION_MODE_KEY = "root_execution_mode"
    private const val ROOT_SU_COMMAND_KEY = "root_su_command"
    private const val DEVICE_ACCESS_MODE_KEY = "device_access_mode"
    private const val DEVICE_AUTO_FALLBACK_KEY = "device_auto_fallback"
    private const val ROOT_SCOPE_KEY = "root_scope"
    private const val ROOT_CONSENT_AT_KEY = "root_consent_at_ms"
    private const val ROOT_CONSENT_CHAT_KEY = "root_consent_chat_id"

    /** Returns the current Shizuku availability and authorization state. */
    fun shizukuAuthorizationStatus(): ShizukuAuthorizationStatus {
        if (!Shizuku.pingBinder()) {
            return ShizukuAuthorizationStatus.Unavailable
        }
        return if (Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED) {
            ShizukuAuthorizationStatus.Authorized
        } else {
            ShizukuAuthorizationStatus.Missing
        }
    }

    /** Returns whether Shizuku is active and authorized for the host. */
    fun isShizukuAuthorized(): Boolean {
        return shizukuAuthorizationStatus() == ShizukuAuthorizationStatus.Authorized
    }

    /** Detects Root granted by the manager and records the verified identity. Call off the UI thread. */
    fun isRootAuthorized(context: Context): Boolean {
        val granted = AndroidRootShell.checkAccess(rootExecutionSettings(context), 10_000L).granted
        setRootAuthorized(context, granted)
        return granted
    }

    /** Root scope from Device settings: unlimited by default, narrower optional. */
    fun rootScope(context: Context): String {
        val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
        val stored = preferences.getString(ROOT_SCOPE_KEY, "unlimited") ?: "unlimited"
        // Pre-v3 "session" was the forced default, not a user choice.
        return if (stored == "session" && !preferences.getBoolean("root_scope_v3", false)) {
            "unlimited"
        } else {
            stored
        }
    }

    /**
     * Reads the last verified authorization without starting a su process
     * or prompt, honoring the root scope limit. Action scope consent is
     * single use: reading it consumes it, so the next root action needs
     * a fresh authorization. Chat scope consent only counts for the
     * chat that granted it when a chat id is supplied. Session and
     * projects keep consent until revoked or settings change.
     */
    fun hasRootConsent(context: Context, chatId: String? = null): Boolean {
        val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
        if (!preferences.getBoolean(ROOT_AUTHORIZED_KEY, false)) return false
        return when (rootScope(context)) {
            "action" -> {
                preferences.edit().putBoolean(ROOT_AUTHORIZED_KEY, false).apply()
                true
            }
            "chat" -> chatId == null ||
                preferences.getString(ROOT_CONSENT_CHAT_KEY, null) == chatId
            else -> true
        }
    }

    /** Reads the Root transport and executable used by both detection and commands. */
    fun rootExecutionSettings(context: Context): AndroidRootExecutionSettings {
        val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
        val mode = runCatching {
            AndroidRootExecutionMode.valueOf(
                preferences.getString(ROOT_EXECUTION_MODE_KEY, AndroidRootExecutionMode.Auto.name)!!,
            )
        }.getOrDefault(AndroidRootExecutionMode.Auto)
        return AndroidRootExecutionSettings(
            mode, preferences.getString(ROOT_SU_COMMAND_KEY, "su")?.trim().orEmpty().ifEmpty { "su" },
        )
    }

    /** Invalidates the last authorization when the executable or transport changes. */
    fun configureRootExecution(context: Context, settings: AndroidRootExecutionSettings) {
        settings.suArguments() // Validate before committing any preferences.
        if (settings == rootExecutionSettings(context)) return
        context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE).edit()
            .putString(ROOT_EXECUTION_MODE_KEY, settings.mode.name)
            .putString(ROOT_SU_COMMAND_KEY, settings.suCommand.trim().ifEmpty { "su" })
            .putBoolean(ROOT_AUTHORIZED_KEY, false)
            .apply()
    }

    /** Device settings access mode: auto, normal, shizuku, root, or both. */
    fun deviceAccessMode(context: Context): String =
        context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
            .getString(DEVICE_ACCESS_MODE_KEY, "auto") ?: "auto"

    /** Whether an unavailable chosen route may fall back to another authorized route. */
    fun deviceAutoFallback(context: Context): Boolean =
        context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
            .getBoolean(DEVICE_AUTO_FALLBACK_KEY, true)

    /** Records the Device settings access mode for native privileged consumers. */
    fun configureDeviceAccess(
        context: Context,
        mode: String,
        autoFallback: Boolean,
        rootScope: String = "unlimited",
    ) {
        require(mode in setOf("auto", "normal", "shizuku", "root", "both")) {
            "unsupported device access mode: $mode"
        }
        require(rootScope in setOf("unlimited", "session", "chat", "action", "projects")) {
            "unsupported root scope: $rootScope"
        }
        val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
        val editor = preferences.edit()
            .putString(DEVICE_ACCESS_MODE_KEY, mode)
            .putBoolean(DEVICE_AUTO_FALLBACK_KEY, autoFallback)
            .putString(ROOT_SCOPE_KEY, rootScope)
            .putBoolean("root_scope_v3", true)
        // Tightening the scope drops consent granted under the wider one.
        if (rootScope(context) != rootScope &&
            rootScope in setOf("action", "chat")
        ) {
            editor.putBoolean(ROOT_AUTHORIZED_KEY, false)
        }
        editor.apply()
    }

    /** Accessibility automation settings from the Accessibility panel. */
    fun configureAccessibilityAutomation(
        context: Context,
        uiAccessibilityMode: Boolean,
        readableStepsFirst: Boolean,
        cautiousAutoClick: Boolean,
    ) {
        context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE).edit()
            .putBoolean("a11y_ui_mode", uiAccessibilityMode)
            .putBoolean("a11y_readable_steps", readableStepsFirst)
            .putBoolean("a11y_cautious_click", cautiousAutoClick)
            .apply()
    }

    /** Readable operation steps first, on by default, or UI accessibility mode. */
    fun readableStepsFirst(context: Context): Boolean {
        val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
        return preferences.getBoolean("a11y_readable_steps", true) ||
            preferences.getBoolean("a11y_ui_mode", false)
    }

    /** Cautious auto-click, or UI accessibility mode which implies it. */
    fun cautiousAutoClick(context: Context): Boolean {
        val preferences = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
        return preferences.getBoolean("a11y_cautious_click", false) ||
            preferences.getBoolean("a11y_ui_mode", false)
    }

    /** Records verification for consumers that must not initiate an authorization probe. */
    fun setRootAuthorized(context: Context, authorized: Boolean = true, chatId: String? = null) {
        val editor = context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE).edit()
            .putBoolean(ROOT_AUTHORIZED_KEY, authorized)
            .putLong(ROOT_CONSENT_AT_KEY, if (authorized) System.currentTimeMillis() else 0L)
        if (chatId != null) editor.putString(ROOT_CONSENT_CHAT_KEY, chatId)
        editor.apply()
    }
}
