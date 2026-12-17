package app.operit

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import java.util.UUID
import org.json.JSONArray
import org.json.JSONObject

/** Reads a JSON array of objects without unchecked casts at call sites. */
private fun JSONArray.objects(): List<JSONObject> = List(length()) { getJSONObject(it) }

/**
 * Shower virtual display service, the Operit 1 Phone Agent surface on top of
 * the existing native window server, with the per-agent control plane.
 *
 * The virtual display itself is created by the privileged UI server
 * (DisplayWindow.createVirtualDisplay in tools/android-ui-server); this
 * service owns the named session registry and the honest capability report
 * around it. It never starts the server for a status query, never reports
 * authorized when Shizuku and Root are both unavailable, and closing a
 * session closes only that package hosted window, not every native window.
 * Input, trees and screenshots stay on the existing list_windows,
 * focus_window, get_page_info and input tools using the session windowId,
 * gated by ShowerControlPlane when they target a Shower session.
 *
 * Agent-facing operations authenticate with agent_token when required.
 * User operations (create or revoke agents, take-over, confirmation
 * decisions, PIN, settings) only run through the settings panel channel
 * with userInitiated true; an agent token can never reach them.
 */
internal class ShowerVirtualDisplayService(
    private val context: Context,
    private val uiServer: AndroidUiServer,
    private val launchVerified: (String) -> Unit,
) {
    companion object {
        /**
         * Process-wide session registry. The settings panel channel builds
         * its own service instance; sharing the registry keeps panel
         * take-over, resume, and session state on the same sessions the
         * agent path created. Leases live in ShowerControlPlane.
         */
        private val sessions = LinkedHashMap<String, JSONObject>()

        /** One lock for every service instance sharing the registry. */
        private val registryLock = Any()
    }

    /** Dispatches one shower_* operation from the unified Host boundary. */
    fun execute(request: JSONObject, userInitiated: Boolean = false): JSONObject =
        synchronized(registryLock) { executeLocked(request, userInitiated) }

    /** Dispatch body, always under the shared registry lock. */
    private fun executeLocked(request: JSONObject, userInitiated: Boolean): JSONObject {
        val parameters = request.optJSONObject("parameters") ?: JSONObject()
        return when (val operation = request.getString("operation")) {
            "shower_status" -> status()
            "shower_launch" -> launch(
                parameters.optString("package_name").trim(),
                parameters.optString("component").trim().takeIf { it.isNotEmpty() },
                parameters,
            )
            "shower_close" -> close(
                parameters.optString("session_id").trim().takeIf { it.isNotEmpty() },
                parameters,
            )
            "shower_control" -> control(parameters, userInitiated)
            else -> throw IllegalArgumentException("Unknown Shower operation: $operation")
        }
    }

    /** Session registry lookup by session ID for the automation gate. */
    @Synchronized
    fun sessionById(sessionId: String): JSONObject? =
        sessions[sessionId]?.let { JSONObject(it.toString()) }

    /** Session registry lookup by hosted window ID for the automation gate. */
    @Synchronized
    fun sessionByWindowId(windowId: String): JSONObject? =
        sessions.values.singleOrNull {
            it.optString("windowId") == windowId && it.optString("state") == "running"
        }?.let { JSONObject(it.toString()) }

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
            .put("control", ShowerControlPlane.publicSummary(context))
            .put("detail", detail)
    }

    /**
     * Launches the package launcher activity, or an explicit component, on a
     * new virtual display and registers the session. A package that already
     * has a hosted window reuses that display, matching the window server.
     * Blocked, read-only, allowed-list, and tier rules run before launch.
     */
    @Synchronized
    fun launch(packageName: String, component: String?, parameters: JSONObject): JSONObject {
        require(packageName.isNotEmpty()) { "package_name is required" }
        check(Build.VERSION.SDK_INT >= 30) { "Shower virtual displays require Android 11 or newer" }
        check(uiServer.isAuthorized()) { "Shower requires authorized Shizuku or Root" }
        check(Settings.canDrawOverlays(context)) {
            "Shower requires the overlay permission for its hosted window"
        }
        val agent = ShowerControlPlane.authenticate(
            context,
            parameters.optString("agent_token").takeIf { it.isNotBlank() },
        )
        val existing = sessions.values.singleOrNull {
            it.optString("packageName") == packageName && it.optString("state") == "running"
        }
        val decision = ShowerControlPlane.authorize(
            context, agent,
            existing?.optString("sessionId") ?: "",
            packageName, "shower_launch", ShowerControlPlane.OpClass.LAUNCH,
            null,
            parameters.optString("confirmation_id").takeIf { it.isNotBlank() },
            parameters.optString("risk").takeIf { it.isNotBlank() },
        )
        if (decision is ShowerControlPlane.Decision.Denied) {
            throw IllegalStateException(decision.reason)
        }
        val resolved = resolveComponent(packageName, component)
        launchVerified(resolved.flattenToString())
        val window = uiServer.windows().objects()
            .singleOrNull { it.optString("packageName") == packageName }
            ?: throw IllegalStateException(
                "Shower launched $packageName but its virtual display window is not listed. " +
                    "The operation does not fall back to the main screen"
            )
        if (existing != null) {
            if (agent != null) {
                ShowerControlPlane.acquireLease(context, agent, existing.getString("sessionId"))
            }
            return enriched(existing)
        }
        val session = JSONObject()
            .put("sessionId", "shower:" + UUID.randomUUID().toString())
            .put("windowId", window.getString("windowId"))
            .put("packageName", packageName)
            .put("component", resolved.flattenToString())
            .put("displayId", window.optInt("displayId"))
            .put("state", "running")
        sessions[session.getString("sessionId")] = session
        if (agent != null) {
            ShowerControlPlane.acquireLease(context, agent, session.getString("sessionId"))
        }
        if (ShowerControlPlane.currentSettings().pipPreview) {
            runCatching { uiServer.control("preview", window.getString("windowId")) }
                .onSuccess { ShowerControlPlane.setPreview(session.getString("sessionId"), true) }
        }
        return enriched(session)
    }

    /**
     * Closes one session by ID, or every Shower session when omitted.
     * Returns how many sessions were closed; unknown IDs are an error so a
     * stale ID never silently closes nothing. Leased sessions only close
     * for their lease holder or a legacy call when no lease exists.
     */
    @Synchronized
    fun close(sessionId: String?, parameters: JSONObject): JSONObject {
        val agent = ShowerControlPlane.authenticate(
            context,
            parameters.optString("agent_token").takeIf { it.isNotBlank() },
        )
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
            val decision = ShowerControlPlane.authorize(
                context, agent, session.getString("sessionId"),
                session.optString("packageName"), "shower_close",
                ShowerControlPlane.OpClass.CLOSE, null, null, null,
            )
            if (decision is ShowerControlPlane.Decision.Denied) {
                throw IllegalStateException(decision.reason)
            }
            uiServer.closePackage(session.getString("packageName"))
            session.put("state", "closed")
            ShowerControlPlane.forgetSession(session.getString("sessionId"))
            closed++
        }
        return JSONObject().put("closed", closed)
    }

    /**
     * Control plane operations. Agent actions authenticate with the token.
     * User actions require the settings panel channel and are rejected on
     * the agent tool path even with a valid full-tier token.
     */
    @Synchronized
    fun control(parameters: JSONObject, userInitiated: Boolean): JSONObject {
        val action = parameters.optString("action").trim()
        require(action.isNotEmpty()) { "action is required" }
        val userActions = setOf(
            "panel_state", "create_agent", "revoke_agent", "update_settings",
            "set_pin", "takeover", "resume_handoff", "decide_confirmation",
        )
        if (action in userActions) {
            check(userInitiated) {
                "Shower control action $action is user-only in Settings, Shower control"
            }
            return userControl(action, parameters)
        }
        val agent = ShowerControlPlane.authenticate(
            context,
            parameters.optString("agent_token").takeIf { it.isNotBlank() },
        )
        return when (action) {
            "summary" -> ShowerControlPlane.publicSummary(context)
            "lease" -> {
                val session = requireSession(parameters)
                checkNotNull(agent) { "lease requires an agent_token" }
                val decision = ShowerControlPlane.authorize(
                    context, agent, session.getString("sessionId"),
                    session.optString("packageName"), "shower_lease",
                    ShowerControlPlane.OpClass.NAVIGATE, null, null, null,
                )
                if (decision is ShowerControlPlane.Decision.Denied) {
                    throw IllegalStateException(decision.reason)
                }
                ShowerControlPlane.leaseJson(session.getString("sessionId"))
                    .put("sessionId", session.getString("sessionId"))
            }
            "release" -> {
                val session = requireSession(parameters)
                ShowerControlPlane.releaseLease(context, agent, session.getString("sessionId"))
            }
            "handoff" -> {
                val session = requireSession(parameters)
                val packageName = session.optString("packageName")
                val decision = ShowerControlPlane.authorize(
                    context, agent, session.getString("sessionId"), packageName,
                    "shower_handoff", ShowerControlPlane.OpClass.NAVIGATE, null, null, null,
                )
                if (decision is ShowerControlPlane.Decision.Denied) {
                    throw IllegalStateException(decision.reason)
                }
                ShowerControlPlane.beginHandoff(
                    context, agent, session.getString("sessionId"), packageName,
                )
                val intent = context.packageManager.getLaunchIntentForPackage(packageName)
                    ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                val opened = intent != null && runCatching {
                    context.startActivity(intent)
                }.isSuccess
                JSONObject()
                    .put("sessionId", session.getString("sessionId"))
                    .put("handoff", true)
                    .put("openedOnMainScreen", opened)
                    .put(
                        "detail",
                        "Session handed to the user on the main screen for passwords " +
                            "or codes. Agent input is blocked until the user resumes " +
                            "it in Settings, Shower control",
                    )
            }
            "preview" -> {
                val session = requireSession(parameters)
                val enabled = parameters.optBoolean("enabled", true)
                val decision = ShowerControlPlane.authorize(
                    context, agent, session.getString("sessionId"),
                    session.optString("packageName"), "shower_preview",
                    ShowerControlPlane.OpClass.NAVIGATE, null, null, null,
                )
                if (decision is ShowerControlPlane.Decision.Denied) {
                    throw IllegalStateException(decision.reason)
                }
                uiServer.control(
                    if (enabled) "preview" else "restore",
                    session.getString("windowId"),
                )
                ShowerControlPlane.setPreview(session.getString("sessionId"), enabled)
                JSONObject()
                    .put("sessionId", session.getString("sessionId"))
                    .put("preview", enabled)
                    .put(
                        "detail",
                        if (enabled) {
                            "Read-only preview docked. Take-over in Settings, Shower " +
                                "control revokes the agent lease instantly"
                        } else {
                            "Preview restored to the hosted window"
                        },
                    )
            }
            else -> throw IllegalArgumentException(
                "Unknown Shower control action: $action. Use summary, lease, release, " +
                    "handoff, or preview"
            )
        }
    }

    /** User-only control operations from the settings panel channel. */
    private fun userControl(action: String, parameters: JSONObject): JSONObject =
        when (action) {
            "panel_state" -> ShowerControlPlane.panelState(context)
                .put("sessions", JSONArray(reconciledSessions()))
            "create_agent" -> ShowerControlPlane.createAgent(
                context,
                parameters.optString("name", "agent"),
                ShowerControlPlane.Tier.parse(parameters.optString("tier", "steady")),
                parameters.optString("lifetime", "days"),
                parameters.optLong("amount", 30),
                stringList(parameters, "blocked_apps"),
                stringList(parameters, "read_only_apps"),
                stringList(parameters, "allowed_apps"),
            )
            "revoke_agent" -> ShowerControlPlane.revokeAgent(
                context,
                parameters.getString("agent_id"),
            )
            "update_settings" -> JSONObject()
                .put(
                    "settings",
                    ShowerControlPlane.updateSettings(
                        context,
                        parameters.getJSONObject("settings"),
                    ).toJson(),
                )
            "set_pin" -> ShowerControlPlane.setPin(
                context,
                parameters.optString("pin").takeIf { it.isNotBlank() },
            )
            "takeover" -> {
                val session = requireSession(parameters)
                runCatching { uiServer.control("restore", session.getString("windowId")) }
                ShowerControlPlane.takeover(context, session.getString("sessionId"))
                    .put("sessionId", session.getString("sessionId"))
            }
            "resume_handoff" -> {
                val session = requireSession(parameters)
                ShowerControlPlane.resumeHandoff(context, session.getString("sessionId"))
                    .put("sessionId", session.getString("sessionId"))
            }
            "decide_confirmation" -> ShowerControlPlane.decideConfirmation(
                context,
                parameters.getString("confirmation_id"),
                parameters.optBoolean("approve", false),
                parameters.optString("pin").takeIf { it.isNotBlank() },
            )
            else -> throw IllegalArgumentException("Unknown Shower user action: $action")
        }

    /** Resolves a session_id parameter to a running session or fails by name. */
    private fun requireSession(parameters: JSONObject): JSONObject {
        val sessionId = parameters.optString("session_id").trim()
        require(sessionId.isNotEmpty()) { "session_id is required" }
        val session = sessions[sessionId]
            ?: throw IllegalArgumentException("Unknown Shower session: $sessionId")
        check(session.optString("state") == "running") {
            "Shower session $sessionId is ${session.optString("state")}; it does not " +
                "fall back to the main screen"
        }
        return session
    }

    /** Reads a string list parameter sent as a JSON array or comma text. */
    private fun stringList(parameters: JSONObject, key: String): List<String> {
        val array = parameters.optJSONArray(key)
        if (array != null) {
            return List(array.length()) { array.optString(it).trim() }
                .filter { it.isNotEmpty() }
        }
        return parameters.optString(key).split(",")
            .map { it.trim() }.filter { it.isNotEmpty() }
    }

    /** Adds lease, handoff, and preview state to a session view. */
    private fun enriched(session: JSONObject): JSONObject {
        val sessionId = session.optString("sessionId")
        return JSONObject(session.toString())
            .put("lease", ShowerControlPlane.leaseJson(sessionId))
            .put("handoff", ShowerControlPlane.isHandoff(sessionId))
            .put("preview", ShowerControlPlane.isPreview(sessionId))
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
                ShowerControlPlane.forgetSession(session.getString("sessionId"))
            }
            enriched(session)
        }
    }
}
