package app.operit

import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.provider.Settings
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

/** Reads a JSON array of objects without unchecked casts at call sites. */
private fun JSONArray.objects(): List<JSONObject> = List(length()) { getJSONObject(it) }

/**
 * Shower virtual display service, the Operit 1 Phone Agent surface on top of
 * the existing native window server.
 *
 * The virtual display itself is created by the privileged UI server
 * (DisplayWindow.createVirtualDisplay in tools/android-ui-server); this
 * service owns the named session registry and the honest capability report
 * around it. It never starts the server for a status query, never reports
 * authorized when Shizuku and Root are both unavailable, and closing a
 * session closes only that package hosted window, not every native window.
 * Input, trees and screenshots stay on the existing list_windows,
 * focus_window, get_page_info and input tools using the session windowId.
 */
internal class ShowerVirtualDisplayService(
    private val context: Context,
    private val uiServer: AndroidUiServer,
    private val launchVerified: (String) -> Unit,
) {
    private val sessions = LinkedHashMap<String, JSONObject>()

    /** Dispatches one shower_* operation from the unified Host boundary. */
    fun execute(request: JSONObject): JSONObject {
        val parameters = request.optJSONObject("parameters") ?: JSONObject()
        return when (request.getString("operation")) {
            "shower_status" -> status()
            "shower_launch" -> launch(
                parameters.optString("package_name").trim(),
                parameters.optString("component").trim().takeIf { it.isNotEmpty() },
            )
            "shower_close" -> close(
                parameters.optString("session_id").trim().takeIf { it.isNotEmpty() },
            )
            else -> throw IllegalArgumentException(
                "Unknown Shower operation: ${request.getString("operation")}"
            )
        }
    }

    /**
     * Reports capability without side effects: supported means this Android
     * build can host virtual displays, authorized means the privileged route
     * is already granted, and sessions are reconciled against live windows.
     */
    @Synchronized
    fun status(): JSONObject {
        val supported = Build.VERSION.SDK_INT >= 30
        val authorized = supported && uiServer.isAuthorized()
        val overlay = Settings.canDrawOverlays(context)
        val detail = when {
            !supported -> "Shower virtual displays require Android 11 or newer"
            !authorized -> "Shower requires authorized Shizuku or Root"
            !overlay -> "Shower requires the overlay permission for its hosted window"
            else -> "Shower virtual display service is ready"
        }
        return JSONObject()
            .put("supported", supported)
            .put("authorized", authorized)
            .put("overlayPermission", overlay)
            .put("sdkInt", Build.VERSION.SDK_INT)
            .put("sessions", JSONArray(reconciledSessions()))
            .put("detail", detail)
    }

    /**
     * Launches the package launcher activity, or an explicit component, on a
     * new virtual display and registers the session. A package that already
     * has a hosted window reuses that display, matching the window server.
     */
    @Synchronized
    fun launch(packageName: String, component: String?): JSONObject {
        require(packageName.isNotEmpty()) { "package_name is required" }
        check(Build.VERSION.SDK_INT >= 30) { "Shower virtual displays require Android 11 or newer" }
        check(uiServer.isAuthorized()) { "Shower requires authorized Shizuku or Root" }
        check(Settings.canDrawOverlays(context)) {
            "Shower requires the overlay permission for its hosted window"
        }
        val resolved = resolveComponent(packageName, component)
        launchVerified(resolved.flattenToString())
        val window = uiServer.windows().objects()
            .singleOrNull { it.optString("packageName") == packageName }
            ?: throw IllegalStateException(
                "Shower launched $packageName but its virtual display window is not listed"
            )
        val existing = sessions.values.singleOrNull {
            it.optString("packageName") == packageName && it.optString("state") == "running"
        }
        if (existing != null) return JSONObject(existing.toString())
        val session = JSONObject()
            .put("sessionId", "shower:" + UUID.randomUUID().toString())
            .put("windowId", window.getString("windowId"))
            .put("packageName", packageName)
            .put("component", resolved.flattenToString())
            .put("displayId", window.optInt("displayId"))
            .put("state", "running")
        sessions[session.getString("sessionId")] = session
        return JSONObject(session.toString())
    }

    /**
     * Closes one session by ID, or every Shower session when omitted.
     * Returns how many sessions were closed; unknown IDs are an error so a
     * stale ID never silently closes nothing.
     */
    @Synchronized
    fun close(sessionId: String?): JSONObject {
        val targets = if (sessionId == null) {
            sessions.values.filter { it.optString("state") == "running" }
        } else {
            listOf(
                sessions[sessionId]
                    ?: throw IllegalArgumentException("Unknown Shower session: $sessionId")
            )
        }
        var closed = 0
        for (session in targets) {
            if (session.optString("state") != "running") continue
            uiServer.closePackage(session.getString("packageName"))
            session.put("state", "closed")
            closed++
        }
        return JSONObject().put("closed", closed)
    }

    /** Drops the registry when the owning Host releases; windows close through the server. */
    @Synchronized
    fun release() {
        sessions.clear()
    }

    /** Resolves the launcher component, rejecting components of another package. */
    private fun resolveComponent(packageName: String, component: String?): ComponentName {
        if (component != null) {
            val parsed = ComponentName.unflattenFromString(component)
                ?: throw IllegalArgumentException("Invalid component: $component")
            require(parsed.packageName == packageName) {
                "component package ${parsed.packageName} does not match package_name $packageName"
            }
            return parsed
        }
        val intent = context.packageManager.getLaunchIntentForPackage(packageName)
            ?: throw IllegalStateException("No launchable activity found for $packageName")
        return intent.component
            ?: throw IllegalStateException("Launch intent for $packageName has no component")
    }

    /**
     * Marks sessions whose hosted window disappeared as closed. Reading the
     * window list never starts the server, so status stays side-effect free.
     */
    private fun reconciledSessions(): List<JSONObject> {
        val livePackages = try {
            uiServer.windows().objects().map { it.optString("packageName") }.toSet()
        } catch (error: Exception) {
            emptySet()
        }
        return sessions.values.map { session ->
            if (session.optString("state") == "running" &&
                session.optString("packageName") !in livePackages
            ) {
                session.put("state", "closed")
            }
            JSONObject(session.toString())
        }
    }
}
