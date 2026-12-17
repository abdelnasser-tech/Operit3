package app.operit

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.IBinder
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.util.DisplayMetrics
import android.view.Display
import app.operit.core.tools.system.MediaProjectionCaptureManager
import android.util.Base64
import java.io.ByteArrayOutputStream
import app.operit.accessibility.IUiAutomationProvider
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.json.JSONArray
import org.json.JSONObject

/** Selects the authorized Android UI provider behind the platform-neutral Host. */
internal class AndroidUiAutomation(
    private val context: Context,
    private val uiServer: AndroidUiServer,
    private val projection: () -> MediaProjectionCaptureManager,
    private val capturePrimary: () -> ByteArray,
) {
    private val lock = Any()
    private val operationLock = Any()
    private var connection: ProviderConnection? = null
    private var released = false
    private var selectedWindowId: String? = null
    private var selectedShowerSessionId: String? = null
    private var manualControl: String? = null
    @Volatile private var manualPrivileged: Boolean? = null
    private val videoLock = Any()
    private var videoProjection: MediaProjectionCaptureManager? = null
    private var displayVideo: AndroidDisplayVideo? = null
    private val shower by lazy {
        ShowerVirtualDisplayService(context, uiServer) { component -> launch(component) }
    }

    companion object {
        /** Operations gated by the Shower control plane on hosted windows. */
        private val SHOWER_GATED_OPERATIONS = setOf(
            "get_page_info", "capture_screenshot", "focus_window", "tap",
            "long_press", "swipe", "set_input_text", "press_key",
        )
    }

    /** Confirms that Android exposed the launched application on the exact hosted display. */
    fun launch(component: String) = synchronized(operationLock) {
        val window = uiServer.launch(component)
        val deadline = SystemClock.uptimeMillis() + 6000
        try {
            while (true) {
                val windows = readProviderResponse(JSONObject().put("operation", "list_windows").put("parameters", JSONObject()))
                    .getJSONArray("windows").objects()
                if (windows.any { it.getInt("displayId") == window.getInt("displayId") &&
                        it.getString("packageName") == window.getString("packageName") }) return@synchronized
                check(SystemClock.uptimeMillis() < deadline) { "Android did not expose the launched application on its requested display" }
                SystemClock.sleep(50)
            }
        } catch (error: Exception) {
            try { uiServer.closePackage(window.getString("packageName")) }
            catch (cleanupError: Exception) { error.addSuppressed(cleanupError) }
            throw error
        }
    }

    /** Associates every asynchronous service callback with its own binding. */
    private class ProviderConnection : ServiceConnection {
        val ready = CountDownLatch(1)
        @Volatile var service: IUiAutomationProvider? = null

        /** Publishes the companion's versioned Binder endpoint. */
        override fun onServiceConnected(name: ComponentName, binder: IBinder) {
            service = IUiAutomationProvider.Stub.asInterface(binder)
            ready.countDown()
        }

        /** Invalidates a disconnected endpoint. */
        override fun onServiceDisconnected(name: ComponentName) { service = null }

        /** Completes a rejected binding without waiting for the deadline. */
        override fun onNullBinding(name: ComponentName) { ready.countDown() }

        /** Invalidates a binding whose companion was replaced. */
        override fun onBindingDied(name: ComponentName) { service = null; ready.countDown() }
    }

    /** Connects to the Operit 3 companion and checks its explicit wire version. */
    private fun requireProvider(): IUiAutomationProvider {
        val binding = synchronized(lock) {
            check(!released) { "UI automation owner has been released" }
            connection?.service?.let { if (it.asBinder().isBinderAlive) return it }
            val pending = ProviderConnection()
            connection?.let { context.unbindService(it) }
            connection = null
            val intent = Intent().setComponent(ComponentName(BuildConfig.OPERIT_ACCESSIBILITY_PACKAGE, "app.operit.accessibility.UiAutomationBinderService"))
            check(context.bindService(intent, pending, Context.BIND_AUTO_CREATE)) {
                context.getString(app.operit.R.string.operit_enable_accessibility_in_settings)
            }
            connection = pending
            pending
        }
        try {
            check(binding.ready.await(5, TimeUnit.SECONDS)) { "Operit 3 Accessibility connection timed out" }
            return synchronized(lock) {
                check(!released && connection === binding) { "UI automation owner has been released" }
                val service = binding.service ?: error("Operit 3 Accessibility rejected the connection")
                check(service.protocolVersion == 4) { "Update Operit 3 Accessibility through the UI automation grant action" }
                service
            }
        } catch (error: Exception) {
            synchronized(lock) {
                if (connection === binding) { context.unbindService(binding); connection = null }
            }
            throw error
        }
    }

    /** Reads binary output while allowing close and feedback to acquire the owner lock. */
    fun nextVideo(id: String): ByteArray {
        val owners = synchronized(videoLock) { Pair(displayVideo, videoProjection) }
        return owners.first?.next(id) ?: checkNotNull(owners.second) { "Video session has ended" }.nextVideo(id)
    }

    /** Reads the full streamed response and preserves native provider failures. */
    fun execute(request: JSONObject): JSONObject {
        if (request.getString("operation").startsWith("shower_")) {
            return synchronized(operationLock) { shower.execute(request) }
        }
        if (request.getString("operation") == "list_displays") {
            if (uiServer.isAuthorized()) return uiServer.executeAutomation(request)
            val displays = JSONArray()
            for (display in context.getSystemService(DisplayManager::class.java).displays) {
                if (display.displayId != Display.DEFAULT_DISPLAY) continue
                val metrics = DisplayMetrics().also { display.getRealMetrics(it) }
                displays.put(JSONObject().put("displayId", display.displayId.toString()).put("title", display.name)
                    .put("width", metrics.widthPixels).put("height", metrics.heightPixels)
                    .put("isPrimary", true))
            }
            return JSONObject().put("displays", displays)
        }
        if (request.getString("operation") in setOf("open_surface_video", "update_surface_video", "close_surface_video")) {
            return executeVideo(request)
        }
        if (request.getString("operation") == "capture_surface") return executeSurfaceRequest(request)
        return executeOperation(request)
    }

    /** Routes native video work independently from accessibility input and AI selection locks. */
    private fun executeVideo(request: JSONObject): JSONObject = synchronized(videoLock) {
        val params = request.getJSONObject("parameters")
        when (request.getString("operation")) {
            "open_surface_video" -> {
                check(videoProjection?.hasActiveVideo() != true && displayVideo?.active != true) { "Another page streams this Android device" }
                displayVideo = null
                val target = if (params.isNull("target_window_id")) null else params.getString("target_window_id")
                val explicitDisplay = target?.startsWith("display:") == true
                val hosted = target?.let { id -> uiServer.windows().objects().singleOrNull { it.getString("windowId") == id } }
                if (hosted != null || uiServer.isAuthorized()) {
                    val source = hosted ?: uiServer.prepareVideo(target)
                    val video = try { AndroidDisplayVideo(context, uiServer, source, params.getJSONObject("config")) }
                    catch (error: Throwable) {
                        try { uiServer.detachVideoSurface(source.getString("windowId")) }
                        catch (cleanup: Throwable) { error.addSuppressed(cleanup) }
                        throw error
                    }
                    displayVideo = video
                    video.description()
                } else {
                    check(!explicitDisplay) { "Remote secondary display capture requires authorized shell or Root access" }
                    val bounds = target?.let { id ->
                        val frame = readProviderResponse(JSONObject().put("operation", "get_window_frame")
                            .put("parameters", JSONObject().put("window_id", id)))
                        Rect(frame.getInt("left"), frame.getInt("top"), frame.getInt("left") + frame.getInt("width"),
                            frame.getInt("top") + frame.getInt("height"))
                    }
                    val manager = projection()
                    val session = manager.openVideo(bounds, params.getJSONObject("config"))
                    videoProjection = manager
                    session
                }
            }
            "update_surface_video" -> {
                val id = params.getString("session_id"); val feedback = params.getJSONObject("feedback")
                val display = displayVideo
                if (display != null) display.update(id, feedback)
                else checkNotNull(videoProjection) { "Video session has ended" }.updateVideo(id, feedback)
                JSONObject()
            }
            "close_surface_video" -> {
                val id = params.getString("session_id")
                if (displayVideo != null) {
                    if (displayVideo?.id == id) { displayVideo?.close(); displayVideo = null }
                } else { videoProjection?.closeVideo(id); videoProjection = null }
                JSONObject()
            }
            else -> error("Unknown native video operation")
        }
    }

    /** Serializes selection, control acquisition and input without holding capture behind input. */
    private fun executeOperation(request: JSONObject): JSONObject = synchronized(operationLock) {
        val operation = request.getString("operation")
        val parameters = JSONObject(request.getJSONObject("parameters").toString())
        if (operation == "surface_capabilities") {
            check(Build.VERSION.SDK_INT >= 30) { "Remote device capture requires Android 11 or later" }
            return@synchronized JSONObject().put("maxFps", 60).put("physicalKeyboard", uiServer.isAuthorized())
                .put("systemKeys", JSONArray(listOf("BACK", "HOME", "RECENTS", "ENTER", "BACKSPACE", "DELETE", "LEFT", "RIGHT", "NOTIFICATIONS", "QUICK_SETTINGS"))).put("textMode", "insert")
        }
        if (operation == "begin_surface_control") {
            check(manualControl == null) { "Another page already controls this device" }
            val privileged = uiServer.isAuthorized()
            readSelectedProvider(JSONObject().put("operation", "release_surface_input").put("parameters", JSONObject()), privileged)
            manualPrivileged = privileged
            manualControl = java.util.UUID.randomUUID().toString()
            return@synchronized JSONObject().put("controlId", manualControl)
        }
        if (operation == "end_surface_control") {
            if (manualControl != parameters.getString("control_id")) return@synchronized JSONObject()
            try { readProviderResponse(JSONObject().put("operation", "release_surface_input").put("parameters", JSONObject())) }
            finally { manualControl = null; manualPrivileged = null }
            return@synchronized JSONObject()
        }
        if (operation == "capture_surface" || operation == "interact_surface") {
            if (operation == "interact_surface") {
                check(manualControl != null && manualControl == parameters.getString("control_id")) { "This manual control lease has ended" }
            }
            return@synchronized executeSurfaceRequest(request)
        }
        if (manualControl != null && operation !in setOf("list_windows", "get_page_info", "capture_screenshot")) {
            error("A user is controlling this device; release manual control before UI automation continues")
        }
        if (operation == "focus_window" && !parameters.has("window_id")) {
            if (parameters.optBoolean("close_windows", false)) uiServer.closeWindows()
            selectedWindowId = null
            selectedShowerSessionId = null
            return@synchronized JSONObject()
        }
        if (operation == "capture_screenshot" && selectedWindowId == null && !uiServer.isAuthorized()) {
            return@synchronized JSONObject().put("pngBase64", Base64.encodeToString(capturePrimary(), Base64.NO_WRAP))
        }
        val hosted = uiServer.windows().objects().associateBy { it.getInt("displayId") }
        if (operation == "list_windows") {
            val result = readProviderResponse(request)
            val native = result.getJSONArray("windows").objects()
            val windows = JSONArray()
            val chromeIds = hosted.values.map { it.getString("chromeWindowId") }.toSet()
            native.filter { !hosted.containsKey(it.getInt("displayId")) && it.getString("windowId") !in chromeIds }.forEach { window ->
                window.remove("displayId")
                windows.put(window)
            }
            hosted.forEach { (displayId, overlay) ->
                val active = native.filter { it.optInt("displayId", -1) == displayId }
                overlay.put("isActive", active.any { it.getBoolean("isActive") })
                    .put("isFocused", active.any { it.getBoolean("isFocused") })
                overlay.remove("displayId")
                overlay.remove("chromeWindowId")
                windows.put(overlay)
            }
            return@synchronized JSONObject().put("windows", windows)
        }
        if (operation != "focus_window" && !parameters.has("window_id")) {
            selectedWindowId?.let { parameters.put("window_id", it) }
        }
        val targetId = parameters.optString("window_id").takeIf { it.isNotEmpty() }
        // Shower control plane gate. A selected Shower session that died
        // never falls back to the main screen: the operation fails and the
        // selection clears so the next call starts from a known state.
        val explicitWindow = request.getJSONObject("parameters").has("window_id")
        if (!explicitWindow && selectedShowerSessionId != null &&
            operation in SHOWER_GATED_OPERATIONS
        ) {
            val selected = shower.sessionById(selectedShowerSessionId!!)
            val stillHosted = selected != null &&
                hosted.values.any { it.getString("windowId") == selected.optString("windowId") }
            if (selected == null || selected.optString("state") != "running" || !stillHosted) {
                val deadSession = selectedShowerSessionId
                selectedWindowId = null
                selectedShowerSessionId = null
                ShowerControlPlane.audit(
                    context, null, operation, selected?.optString("packageName") ?: "",
                    deadSession ?: "", "denied",
                    "Selected Shower session ended; input was not sent to the main screen",
                )
                error(
                    "Selected Shower session $deadSession has ended. The operation " +
                        "was not sent to the main screen. Launch or focus a session again"
                )
            }
        }
        val showerSession = targetId?.let { shower.sessionByWindowId(it) }
        val hostedTarget = hosted.values.singleOrNull { it.getString("windowId") == targetId }
        if (operation in SHOWER_GATED_OPERATIONS &&
            (showerSession != null || hostedTarget != null)
        ) {
            val sessionId = showerSession?.optString("sessionId")
                ?: ("window:" + targetId)
            val packageName = showerSession?.optString("packageName")
                ?: hostedTarget!!.optString("packageName")
            val agent = ShowerControlPlane.authenticate(
                context,
                parameters.optString("agent_token").takeIf { it.isNotBlank() },
            )
            val risk = parameters.optString("risk").takeIf { it.isNotBlank() }
            val riskLabel = parameters.optString("risk_label").takeIf { it.isNotBlank() }
            val baseClass = when (operation) {
                "get_page_info", "capture_screenshot" -> ShowerControlPlane.OpClass.OBSERVE
                "focus_window" -> ShowerControlPlane.OpClass.NAVIGATE
                "set_input_text" -> ShowerControlPlane.OpClass.TEXT
                else -> ShowerControlPlane.OpClass.INPUT
            }
            val highRisk = risk == "payment" || risk == "high" ||
                ShowerControlPlane.isHighRisk(packageName, riskLabel)
            val opClass = if (highRisk && baseClass != ShowerControlPlane.OpClass.OBSERVE) {
                ShowerControlPlane.OpClass.HIGH_RISK
            } else {
                baseClass
            }
            val decision = ShowerControlPlane.authorize(
                context, agent, sessionId, packageName, operation, opClass,
                parameters.optString("observation_id").takeIf { it.isNotBlank() },
                parameters.optString("confirmation_id").takeIf { it.isNotBlank() },
                riskLabel ?: risk,
            )
            if (decision is ShowerControlPlane.Decision.Denied) {
                error(decision.reason)
            }
            if (showerSession != null) {
                selectedShowerSessionId = sessionId
            }
        }
        if (operation == "focus_window" && showerSession == null && explicitWindow) {
            selectedShowerSessionId = null
        }
        // Auth and control parameters never reach the provider.
        parameters.remove("agent_token")
        parameters.remove("observation_id")
        parameters.remove("confirmation_id")
        parameters.remove("risk")
        parameters.remove("risk_label")
        if (operation == "capture_screenshot" && Build.VERSION.SDK_INT < 30) {
            val frame = readProviderResponse(JSONObject().put("operation", "get_window_frame").put("parameters", parameters))
            val bytes = capturePrimary()
            val bitmap = checkNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size)) { "Android returned an invalid primary screenshot" }
            try {
                val cropped = Bitmap.createBitmap(bitmap, frame.getInt("left"), frame.getInt("top"), frame.getInt("width"), frame.getInt("height"))
                try {
                    val output = ByteArrayOutputStream()
                    check(cropped.compress(Bitmap.CompressFormat.PNG, 100, output)) { "Android could not encode the selected window screenshot" }
                    return@synchronized JSONObject().put("pngBase64", Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP))
                } finally { if (cropped !== bitmap) cropped.recycle() }
            } finally { bitmap.recycle() }
        }
        val virtual = hosted.values.singleOrNull { it.getString("windowId") == targetId }
        if (virtual != null) {
            val displayId = virtual.getInt("displayId")
            parameters.remove("window_id")
            parameters.put("display_id", displayId)
        }
        if ((operation == "tap" || operation == "long_press") &&
            AndroidPrivilegeAuthorization.cautiousAutoClick(context)
        ) {
            cautiousClickCheck(operation, parameters)
        }
        val result = readProviderResponse(JSONObject().put("operation", operation).put("parameters", parameters))
        if (AndroidPrivilegeAuthorization.readableStepsFirst(context)) {
            readableStepFor(operation, parameters, result)?.let { result.put("readableStep", it) }
            if (operation == "get_page_info") {
                result.optJSONObject("uiElements")?.let { root ->
                    val steps = JSONArray()
                    collectReadableSteps(root, steps, 0)
                    result.put("readableSteps", steps)
                }
            }
        }
        if (operation == "focus_window") selectedWindowId = checkNotNull(targetId)
        if (virtual != null && operation == "get_page_info") result.put("windowId", targetId)
        if (operation == "get_page_info" && targetId != null) selectedWindowId = targetId
        if (operation == "get_page_info" && showerSession != null) {
            val observation = ShowerControlPlane.issueObservation(
                showerSession.getString("sessionId"),
                showerSession.optString("packageName"),
            )
            result.put("sessionId", observation.sessionId)
            result.put("observationId", observation.id)
            result.put(
                "observationDetail",
                "Pass observation_id with the next input operation on this " +
                    "session. Stale receipts are rejected and never sent",
            )
        }
        result.remove("displayId")
        result
    }

    /** Resolves explicit native/virtual targets without reading or mutating the AI selection. */
    private fun executeSurfaceRequest(request: JSONObject): JSONObject {
        val parameters = request.getJSONObject("parameters")
        val target = if (parameters.isNull("target_window_id")) null else parameters.getString("target_window_id")
        val mapped = JSONObject(parameters.toString()).apply {
            remove("target_window_id")
            if (target != null) {
                val hosted = uiServer.windows().objects().singleOrNull { it.getString("windowId") == target }
                if (target.startsWith("display:")) {
                    check(uiServer.isAuthorized()) { "Remote secondary display access requires authorized shell or Root access" }
                    put("display_id", target.substring(8).toInt())
                } else if (hosted != null) put("display_id", hosted.getInt("displayId")) else put("window_id", target)
            }
        }
        return readProviderResponse(JSONObject().put("operation", request.getString("operation")).put("parameters", mapped))
    }

    /** Iterates Android's JSON arrays without leaking platform metadata into shared contracts. */
    private fun JSONArray.objects(): List<JSONObject> = List(length()) { getJSONObject(it) }

    /** Selects one authorized provider before dispatch; a failed privileged call stays an error. */
    private fun readProviderResponse(request: JSONObject): JSONObject =
        readSelectedProvider(request, manualPrivileged ?: uiServer.isAuthorized())

    /** Keeps one manual lease on its selected backend and propagates its failures. */
    private fun readSelectedProvider(request: JSONObject, privileged: Boolean): JSONObject =
        if (privileged) uiServer.executeAutomation(request)
        else readResponse(requireProvider(), request)

    /** Reads a response from a specific binding without reconnecting mid-operation. */
    private fun readResponse(provider: IUiAutomationProvider, request: JSONObject): JSONObject {
        val descriptor = provider.execute(request.toString())
            ?: error("Operit 3 Accessibility returned no response stream")
        val response = ParcelFileDescriptor.AutoCloseInputStream(descriptor).bufferedReader(Charsets.UTF_8)
            .use { JSONObject(it.readText()) }
        check(response.getBoolean("success")) { response.getString("error") }
        return response.getJSONObject("data")
    }

    /** Releases only the binding owned by this adapter. */
    fun release() {
        shower.release()
        synchronized(videoLock) {
            try { displayVideo?.close() }
            finally { displayVideo = null; videoProjection?.release(); videoProjection = null }
        }
        synchronized(lock) {
            released = true
            connection?.let { context.unbindService(it); it.service = null; it.ready.countDown() }
            connection = null
        }
    }

    /**
     * Cautious auto-click: wait, re-read the page, and abort when the
     * target point no longer lands on any element. An unreadable or
     * empty tree does not block the click, only a proven miss does.
     */
    private fun cautiousClickCheck(operation: String, parameters: JSONObject) {
        Thread.sleep(600)
        val x = parameters.optDouble("x", Double.NaN)
        val y = parameters.optDouble("y", Double.NaN)
        if (x.isNaN() || y.isNaN()) return
        val page = runCatching {
            readProviderResponse(
                JSONObject().put("operation", "get_page_info")
                    .put("parameters", JSONObject(parameters.toString()).apply {
                        remove("x"); remove("y")
                    }),
            )
        }.getOrNull() ?: return
        val root = page.optJSONObject("uiElements") ?: return
        var elements = 0
        var hit = false
        fun visit(node: JSONObject) {
            val bounds = parseBounds(node.optString("bounds"))
            if (bounds != null) {
                elements++
                if (x >= bounds[0] && x <= bounds[2] && y >= bounds[1] && y <= bounds[3]) hit = true
            }
            val children = node.optJSONArray("children") ?: return
            for (index in 0 until children.length()) {
                children.optJSONObject(index)?.let(::visit)
            }
        }
        visit(root)
        check(elements == 0 || hit) {
            "Cautious auto-click aborted $operation at ($x, $y): no element there after re-check"
        }
    }

    /** Parses "[left,top][right,bottom]" or "left,top,right,bottom" bounds. */
    private fun parseBounds(raw: String?): IntArray? {
        if (raw.isNullOrBlank()) return null
        val numbers = Regex("-?\\d+").findAll(raw).map { it.value.toInt() }.toList()
        return if (numbers.size >= 4) numbers.take(4).toIntArray() else null
    }

    /** One readable sentence for an automation operation. */
    private fun readableStepFor(
        operation: String,
        parameters: JSONObject,
        result: JSONObject,
    ): String? = when (operation) {
        "tap" -> "Tap at (${parameters.optDouble("x")}, ${parameters.optDouble("y")})"
        "long_press" -> "Long press at (${parameters.optDouble("x")}, ${parameters.optDouble("y")})"
        "swipe" -> "Swipe from (${parameters.optDouble("start_x")}, ${parameters.optDouble("start_y")}) " +
            "to (${parameters.optDouble("end_x")}, ${parameters.optDouble("end_y")})"
        "set_input_text" -> "Type text: ${parameters.optString("text").take(80)}"
        "press_key" -> "Press key ${parameters.optString("key_code")}"
        "focus_window" -> "Focus window ${parameters.optString("window_id", "primary")}"
        "get_page_info" -> "Read page ${result.optString("packageName")} ${result.optString("activityName")}".trim()
        else -> null
    }

    /** Flattens clickable labeled elements into readable tap steps. */
    private fun collectReadableSteps(node: JSONObject, out: JSONArray, depth: Int) {
        if (depth > 40 || out.length() >= 200) return
        val label = node.optString("text").ifBlank { node.optString("contentDesc") }
        val bounds = parseBounds(node.optString("bounds"))
        if (label.isNotBlank() && bounds != null) {
            val kind = node.optString("className").substringAfterLast('.').ifBlank { "Element" }
            val centerX = (bounds[0] + bounds[2]) / 2
            val centerY = (bounds[1] + bounds[3]) / 2
            val action = if (node.optBoolean("isClickable")) "Tap" else "See"
            out.put("$action $kind '$label' at ($centerX, $centerY)")
        }
        val children = node.optJSONArray("children") ?: return
        for (index in 0 until children.length()) {
            children.optJSONObject(index)?.let { collectReadableSteps(it, out, depth + 1) }
        }
    }
}
