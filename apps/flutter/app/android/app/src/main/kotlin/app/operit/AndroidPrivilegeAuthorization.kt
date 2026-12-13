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

    /** Reads the last verified authorization without starting a su process or prompt. */
    fun hasRootConsent(context: Context): Boolean =
        context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
            .getBoolean(ROOT_AUTHORIZED_KEY, false)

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
    fun configureDeviceAccess(context: Context, mode: String, autoFallback: Boolean) {
        require(mode in setOf("auto", "normal", "shizuku", "root", "both")) {
            "unsupported device access mode: $mode"
        }
        context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE).edit()
            .putString(DEVICE_ACCESS_MODE_KEY, mode)
            .putBoolean(DEVICE_AUTO_FALLBACK_KEY, autoFallback)
            .apply()
    }

    /** Records verification for consumers that must not initiate an authorization probe. */
    fun setRootAuthorized(context: Context, authorized: Boolean = true) {
        context.getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE).edit()
            .putBoolean(ROOT_AUTHORIZED_KEY, authorized)
            .apply()
    }
}
