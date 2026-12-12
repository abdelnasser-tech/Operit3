package app.operit.voice

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import android.widget.Toast
import dev.floating_windows.FloatingWindowsPlugin
import org.json.JSONObject

/**
 * Opens the voice floating window over other apps, like Operit 1
 * FloatingChatService in fullscreen voice mode.
 *
 * The window itself is a Flutter overlay surface from the floating windows
 * plugin, with a voice payload that FloatingWindowApp renders instead of a
 * plugin route. When overlay permission is missing, this opens the system
 * overlay permission screen and says why, instead of doing nothing.
 */
object VoiceFloatingWindowLauncher {
    private const val TAG = "VoiceFloatingWindow"

    fun isOpen(): Boolean = FloatingWindowsPlugin.isVoiceWindowOpen()

    /**
     * Shows the voice window. [wakeLaunched] plays the wake greeting and
     * applies create-new-chat-on-wake inside the window. Returns true when a
     * window is showing, including one that was already open.
     */
    fun open(context: Context, wakeLaunched: Boolean): Boolean {
        val appContext = context.applicationContext
        if (!Settings.canDrawOverlays(appContext)) {
            Log.w(TAG, "Voice floating window needs overlay permission")
            Toast.makeText(
                appContext,
                "Allow display over other apps to use the voice floating window",
                Toast.LENGTH_LONG,
            ).show()
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:${appContext.packageName}"),
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            runCatching { appContext.startActivity(intent) }
                .onFailure { Log.e(TAG, "Opening overlay permission failed", it) }
            return false
        }
        val payload = JSONObject()
            .put("kind", "voice")
            .put("route", "voice")
            .put("windowId", "voice-floating-window")
            .put("wakeLaunched", wakeLaunched)
            .put("locale", "en")
        val options = JSONObject()
            .put("alwaysOnTop", true)
            .put("clickThrough", false)
            .put("focusable", true)
            .put("draggable", false)
        val arguments = JSONObject()
            .put("kind", "floating_windows.window")
            .put("payload", payload)
            .put("options", options)
            .put("fill", true)
            .toString()
        val id = FloatingWindowsPlugin.openVoiceWindow(appContext, arguments)
        if (id == null) {
            // Engine configurer registers when MainActivity first runs. Until
            // then, bring the app forward so the user can retry from a live
            // process instead of tapping a dead action.
            Log.w(TAG, "Voice floating window engine is not ready, opening app")
            Toast.makeText(
                appContext,
                "Open Operit 3 once, then use the voice floating window",
                Toast.LENGTH_LONG,
            ).show()
            val launch = appContext.packageManager
                .getLaunchIntentForPackage(appContext.packageName)
                ?.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP,
                )
            if (launch != null) runCatching { appContext.startActivity(launch) }
            return false
        }
        Log.i(TAG, "Voice floating window open id=$id wakeLaunched=$wakeLaunched sdk=${Build.VERSION.SDK_INT}")
        return true
    }
}
