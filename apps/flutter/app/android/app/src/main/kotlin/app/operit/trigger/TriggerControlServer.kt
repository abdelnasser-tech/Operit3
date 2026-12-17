package app.operit.trigger

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Native direct control plane for background triggers. Dec 14, 2026 reply 20:
 * the agent-written import.json path failed on three builds in a row
 * (import regenerated, never consumed, schedulesArmed empty, zero alarms),
 * through broadcast, settings-open, resume and FileObserver wake paths.
 * Schedule creation therefore no longer depends on a file being noticed.
 *
 * This server binds loopback only (127.0.0.1:8766), starts with the app
 * process regardless of whether triggers have work, and requires a bearer
 * token from control.token in app-specific external storage, which only this
 * app and its agent ToolPkg can read. The ToolPkg POSTs definitions with
 * Tools.Net.http, native code merges, clears the Exit/Stop latches when
 * the payload actually enables something (an explicit create is an
 * explicit enable; a disable-only payload must not resurrect past
 * Exit/Stop), arms the exact alarm, starts the
 * foreground service and expedited work, and returns armed proof with the
 * next-fire time in the same response. No import file, no broadcast, no
 * polling for status.
 *
 * Endpoints:
 *   GET  /control/health       loopback liveness, no auth
 *   GET  /control/status       auth, full redacted status with proof fields
 *   POST /control/definitions  auth, merge routes/polls/schedules, arm, proof
 *   POST /control/ack          auth, ack deliveries by id, idempotent
 *   POST /control/test/{id}    auth, test delivery for a route
 *   GET  /control/schedules    auth, list schedules with enabled/next-fire
 *   GET  /control/schedules/{id}            auth, one schedule or 404
 *   POST /control/schedules/{id}/enable     auth, arm one schedule
 *   POST /control/schedules/{id}/disable    auth, cancel alarm, next-fire none
 *   POST /control/schedules/{id}/delete     auth, remove config/alarm/pending
 *   DELETE /control/schedules/{id}          auth, same as delete above
 *   POST /control/schedules/{id}/update     auth, partial field update
 *
 * Dec 15, 2026: create_schedule was create-or-replace only, so a
 * schedule could only be neutered with a DISABLED prompt stub that
 * could still fire. Disable and delete are now true operations.
 */
object TriggerControlServer {
    private const val TAG = "TriggerControl"
    const val PORT = 8766
    private val started = AtomicBoolean(false)
    @Volatile private var socket: ServerSocket? = null
    private val tokenFileLock = Any()
    private val pool = Executors.newFixedThreadPool(4) { runnable ->
        Thread(runnable, "operit-trigger-control").apply { isDaemon = true }
    }

    fun isListening(): Boolean = socket?.isClosed == false

    fun tokenFile(context: Context): File =
        File(TriggerStore.externalDir(context), "control.token")

    /**
     * Idempotent start. Safe from Application, MainActivity, the foreground
     * service, boot and the engine. A bind failure is logged loudly and
     * retried on the next start call, never silently swallowed: status.json
     * carries controlListening so the agent can see it.
     */
    fun ensureStarted(context: Context, source: String) {
        val appContext = context.applicationContext
        if (!TriggerStore.isUserUnlocked(appContext)) return
        // Rewrite control.token on every call, even when the server
        // is already listening: the global token can rotate (settings
        // regenerate, config restore) while this process lives, and
        // a stale file would lock the ToolPkg out with 401s until
        // the next process restart.
        runCatching { writeTokenFile(appContext) }
            .onFailure { Log.w(TAG, "control token rewrite failed source=$source", it) }
        if (isListening()) return
        if (!started.compareAndSet(false, true)) return
        Thread({
            try {
                writeTokenFile(appContext)
                val serverSocket = ServerSocket()
                serverSocket.reuseAddress = true
                serverSocket.bind(
                    java.net.InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT), 16,
                )
                socket = serverSocket
                Log.i(TAG, "control listening 127.0.0.1:$PORT source=$source")
                TriggerStore.writeStatus(appContext)
                while (!serverSocket.isClosed) {
                    try {
                        val client = serverSocket.accept()
                        pool.execute { handle(appContext, client) }
                    } catch (error: Exception) {
                        if (!serverSocket.isClosed) {
                            Log.w(TAG, "control accept failed", error)
                        }
                    }
                }
            } catch (error: Exception) {
                Log.e(TAG, "control server failed source=$source", error)
                runCatching {
                    TriggerStore.log(appContext, "-", "control", "server", "-",
                        "failed", error.message ?: error.javaClass.simpleName)
                }
            } finally {
                socket = null
                started.set(false)
            }
        }, "operit-trigger-control-accept").apply { isDaemon = true; start() }
    }

    private fun writeTokenFile(context: Context) {
        val token = TriggerStore.load(context).globalToken
        check(token.isNotBlank()) { "trigger token missing" }
        // Write-then-rename so a ToolPkg reading control.token during
        // a rewrite never sees a truncated token. Serialized: several
        // ensureStarted callers can race here.
        synchronized(tokenFileLock) {
            val target = tokenFile(context)
            val temp = File(target.parentFile, target.name + ".tmp")
            temp.writeText(token)
            if (!temp.renameTo(target)) {
                target.writeText(token)
                temp.delete()
            }
        }
    }

    private fun handle(context: Context, client: Socket) {
        client.use { socket ->
            socket.soTimeout = 15_000
            val input = BufferedInputStream(socket.getInputStream())
            val output = socket.getOutputStream()
            val requestLine = readLine(input) ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 2) {
                respond(output, 400, errorJson("bad request"))
                return
            }
            val method = parts[0].uppercase()
            val path = parts[1].substringBefore('?')
            val headers = mutableMapOf<String, String>()
            while (true) {
                val line = readLine(input) ?: break
                if (line.isEmpty()) break
                val colon = line.indexOf(':')
                if (colon > 0) {
                    headers[line.substring(0, colon).trim().lowercase()] =
                        line.substring(colon + 1).trim()
                }
            }
            if (method == "GET" && path == "/control/health") {
                respond(output, 200, JSONObject()
                    .put("ok", true).put("service", "operit3-trigger-control")
                    .put("port", PORT).toString())
                return
            }
            val config = TriggerStore.load(context)
            if (!TriggerCrypto.authorized(headers["authorization"], config.globalToken)) {
                respond(output, 401, errorJson("unauthorized"))
                TriggerStore.log(context, "-", "control", path, "-", "unauthorized")
                return
            }
            val contentLength = headers["content-length"]?.toLongOrNull() ?: 0
            if (contentLength > 1024 * 1024) {
                respond(output, 413, errorJson("body too large"))
                return
            }
            val body = readBody(input, contentLength)
            try {
                when {
                    method == "GET" && path == "/control/status" ->
                        respond(output, 200, statusJson(context).toString())
                    method == "POST" && path == "/control/definitions" -> {
                        val incoming = JSONObject(body.toString(Charsets.UTF_8))
                        val merged = applyAndArm(context, incoming)
                        respond(output, 200, proofJson(context, merged).toString())
                    }
                    method == "POST" && path == "/control/ack" -> {
                        // Native ack, Dec 17, 2026: ack.json written
                        // through Tools.Files landed in a mis-resolved
                        // sandbox path, so pending never drained and
                        // deliveries replayed forever. The ToolPkg now
                        // acks over loopback HTTP with the same bearer
                        // auth; the ack.json file stays as a fallback.
                        val ids = parseAckIds(body.toString(Charsets.UTF_8))
                        val removed = TriggerStore.ack(context, ids)
                        val pendingCount = TriggerStore.pending(context).size
                        TriggerStore.log(context, "-", "control", "ack", "-",
                            "ok", "requested=${ids.size} removed=$removed " +
                                "pending=$pendingCount")
                        respond(output, 200, JSONObject()
                            .put("ok", true)
                            .put("requested", ids.size)
                            .put("removed", removed)
                            .put("pendingCount", pendingCount)
                            .toString())
                    }
                    method == "POST" && path.startsWith("/control/test/") -> {
                        val routeId = path.removePrefix("/control/test/")
                        val ok = TriggerChannel.testDelivery(context, routeId)
                        respond(output, if (ok) 200 else 404,
                            JSONObject().put("ok", ok).put("routeId", routeId).toString())
                    }
                    method == "GET" && path == "/control/schedules" -> {
                        val current = TriggerStore.load(context)
                        respond(output, 200, proofJson(context, current)
                            .put("schedules", JSONArray(current.schedules.map { it.toJson() }))
                            .toString())
                    }
                    path.startsWith("/control/schedules/") -> {
                        val rest = path.removePrefix("/control/schedules/")
                        val slash = rest.indexOf('/')
                        val scheduleId = percentDecode(
                            if (slash < 0) rest else rest.substring(0, slash),
                        )
                        val action = if (slash < 0) "" else rest.substring(slash + 1)
                        if (scheduleId.isBlank()) {
                            respond(output, 400, errorJson("schedule id is required"))
                        } else when {
                            method == "GET" && action.isEmpty() -> {
                                val schedule = TriggerStore.load(context).schedules
                                    .firstOrNull { it.id == scheduleId }
                                if (schedule == null) {
                                    respond(output, 404,
                                        errorJson("schedule not found: $scheduleId"))
                                } else {
                                    respond(output, 200, scheduleProof(context, schedule)
                                        .toString())
                                }
                            }
                            method == "POST" && action == "disable" -> {
                                val schedule = TriggerEngine.setScheduleEnabled(
                                    context, scheduleId, enabled = false,
                                )
                                if (schedule == null) {
                                    respond(output, 404,
                                        errorJson("schedule not found: $scheduleId"))
                                } else {
                                    respond(output, 200, scheduleProof(context, schedule)
                                        .put("disabled", true).toString())
                                }
                            }
                            method == "POST" && action == "enable" -> {
                                val schedule = TriggerEngine.setScheduleEnabled(
                                    context, scheduleId, enabled = true,
                                )
                                if (schedule == null) {
                                    respond(output, 404,
                                        errorJson("schedule not found: $scheduleId"))
                                } else {
                                    respond(output, 200, scheduleProof(context, schedule)
                                        .put("enabledSchedule", true).toString())
                                }
                            }
                            method == "POST" && action == "update" -> {
                                val fields = if (body.isEmpty()) JSONObject()
                                    else JSONObject(body.toString(Charsets.UTF_8))
                                val schedule = TriggerEngine.updateSchedule(
                                    context, scheduleId, fields,
                                )
                                if (schedule == null) {
                                    respond(output, 404,
                                        errorJson("schedule not found: $scheduleId"))
                                } else {
                                    respond(output, 200, scheduleProof(context, schedule)
                                        .put("updated", true).toString())
                                }
                            }
                            (method == "POST" && action == "delete") ||
                                (method == "DELETE" && action.isEmpty()) -> {
                                val (existed, pendingRemoved) =
                                    TriggerEngine.deleteSchedule(context, scheduleId)
                                val current = TriggerStore.load(context)
                                respond(output, 200, proofJson(context, current)
                                    .put("deleted", existed)
                                    .put("existed", existed)
                                    .put("scheduleId", scheduleId)
                                    .put("pendingRemoved", pendingRemoved)
                                    .put("pendingCount",
                                        TriggerStore.pending(context).size)
                                    .toString())
                            }
                            else -> respond(output, 404, errorJson("not found"))
                        }
                    }
                    else -> respond(output, 404, errorJson("not found"))
                }
            } catch (error: IllegalArgumentException) {
                respond(output, 400, errorJson(error.message ?: "bad request"))
            } catch (error: Exception) {
                Log.e(TAG, "control $method $path failed", error)
                TriggerStore.log(context, "-", "control", path, "-", "failed",
                    error.message ?: error.javaClass.simpleName)
                respond(output, 500, errorJson(error.message ?: "control failed"))
            }
        }
    }

    /**
     * True when [incoming] turns something on: the global enabled
     * flag, FCM, or any schedule/poll/route/ntfy entry that is
     * enabled (an entry with no enabled field defaults to enabled,
     * matching the model parsers). A payload that only disables or
     * edits definitions enables nothing and must not clear the
     * Exit/Stop latches. Routes are read from the raw JSON because
     * a payload with no routes key parses to the default route set,
     * which would otherwise always count as enabling something.
     */
    internal fun payloadEnablesSomething(incoming: JSONObject): Boolean {
        if (incoming.optBoolean("enabled", false)) return true
        if (incoming.optBoolean("fcmEnabled", false)) return true
        for (key in listOf("schedules", "polls", "routes", "ntfy")) {
            val entries = incoming.optJSONArray(key) ?: continue
            for (index in 0 until entries.length()) {
                val entry = entries.optJSONObject(index) ?: continue
                if (entry.optBoolean("enabled", true)) return true
            }
        }
        return false
    }

    /**
     * Merge definitions, arm every layer, and persist status. The
     * Exit/Stop latches clear only when the payload enables
     * something: an explicit create is an explicit enable, but a
     * disable-only or empty payload arriving after Exit/Stop merges
     * its definitions without resurrecting the engine.
     * Returns the merged config with next-fire times already stored.
     */
    fun applyAndArm(context: Context, incoming: JSONObject): TriggerConfig {
        val merged = TriggerStore.applyDefinitions(context, incoming)
        if (payloadEnablesSomething(incoming)) {
            TriggerEngine.clearExited(context)
            TriggerEngine.clearStopped(context)
        }
        val startedEngine = TriggerEngine.ensureStarted(context, "control")
        if (startedEngine) TriggerService.start(context)
        TriggerWorker.enqueueUnique(context)
        val current = TriggerStore.load(context)
        TriggerStore.log(context, "-", "control", "definitions", "-",
            if (startedEngine) "armed" else "not_started",
            "schedules=${current.schedules.count { it.enabled }} " +
                "nextFire=${nextFireAtMillis(current)}")
        TriggerStore.writeStatus(context)
        return current
    }

    fun nextFireAtMillis(config: TriggerConfig): Long =
        config.schedules.filter { it.enabled && it.nextFireAtMillis > 0 }
            .minOfOrNull { it.nextFireAtMillis } ?: 0

    fun proofJson(context: Context, config: TriggerConfig): JSONObject {
        val armed = config.schedules.filter { it.enabled && it.nextFireAtMillis > 0 }
        return JSONObject()
            .put("ok", true)
            .put("armed", armed.isNotEmpty() || config.polls.any { it.enabled })
            .put("enabled", config.enabled)
            .put("running", TriggerEngine.isRunning())
            .put("watchdogArmed", TriggerEngine.isWatchdogArmed())
            .put("controlListening", isListening())
            .put("controlPort", PORT)
            .put("externalDir", TriggerStore.externalDir(context).absolutePath)
            .put("exactAlarmAllowed", TriggerEngine.canExact(context))
            .put("batteryExempt", TriggerEngine.isBatteryExempt(context))
            .put("nextFireAtMillis", nextFireAtMillis(config))
            .put("schedulesArmed", JSONArray(armed.map {
                JSONObject().put("id", it.id)
                    .put("nextFireAtMillis", it.nextFireAtMillis)
                    .put("exact", it.exact)
            }))
            .put("schedules", JSONArray(config.schedules.map {
                JSONObject().put("id", it.id).put("enabled", it.enabled)
                    .put("nextFireAtMillis", it.nextFireAtMillis)
            }))
    }

    /** Proof for one schedule: full definition plus armed state. */
    fun scheduleProof(context: Context, schedule: ScheduleTarget): JSONObject {
        val config = TriggerStore.load(context)
        return proofJson(context, config)
            .put("schedule", schedule.toJson())
            .put("scheduleId", schedule.id)
            .put("scheduleEnabled", schedule.enabled)
            .put("scheduleNextFireAtMillis", schedule.nextFireAtMillis)
            .put("pendingCount", TriggerStore.pending(context).size)
    }

    /** Percent-decodes one path segment. Plus stays plus, ids may hold it. */
    internal fun percentDecode(segment: String): String {
        if (!segment.contains('%')) return segment
        val bytes = mutableListOf<Byte>()
        var index = 0
        while (index < segment.length) {
            val char = segment[index]
            if (char == '%' && index + 2 < segment.length) {
                val hex = segment.substring(index + 1, index + 3)
                val value = hex.toIntOrNull(16)
                if (value != null) {
                    bytes.add(value.toByte())
                    index += 3
                    continue
                }
            }
            bytes.addAll(char.toString().toByteArray(Charsets.UTF_8).toList())
            index++
        }
        return bytes.toByteArray().toString(Charsets.UTF_8)
    }

    /**
     * Delivery ids from an ack body. Accepted shapes, matching the
     * deliveryId field every delivery payload already carries:
     * {"deliveryId": "x"}, {"deliveryIds": ["x", "y"]},
     * {"ids": ["x"]}, or a bare JSON array ["x", "y"] (the old
     * ack.json shape). Blank and duplicate ids are dropped.
     * Throws IllegalArgumentException on an unparseable body, which
     * the handler turns into a 400, never a silent no-op.
     */
    internal fun parseAckIds(body: String): List<String> {
        val trimmed = body.trim()
        require(trimmed.isNotEmpty()) { "ack body is required" }
        val ids = mutableListOf<String>()
        if (trimmed.startsWith("[")) {
            val array = runCatching { JSONArray(trimmed) }
                .getOrElse { throw IllegalArgumentException("ack body is not valid JSON") }
            for (index in 0 until array.length()) ids.add(array.optString(index))
        } else {
            val obj = runCatching { JSONObject(trimmed) }
                .getOrElse { throw IllegalArgumentException("ack body is not valid JSON") }
            ids.add(obj.optString("deliveryId"))
            for (key in listOf("deliveryIds", "ids")) {
                val array = obj.optJSONArray(key) ?: continue
                for (index in 0 until array.length()) ids.add(array.optString(index))
            }
        }
        return ids.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    }

    fun statusJson(context: Context): JSONObject {
        TriggerStore.writeStatus(context)
        val config = TriggerStore.load(context)
        val statusFile = File(TriggerStore.externalDir(context), "status.json")
        // Surface read and parse errors in the response instead of
        // masking them as an empty status, which read as "no status
        // yet" while status.json existed during the Dec 14 to 17
        // dialogue bridge debugging.
        var statusFileError: String? = null
        val status = if (statusFile.isFile) {
            runCatching { JSONObject(statusFile.readText()) }
                .getOrElse { error ->
                    statusFileError = error.message ?: error.javaClass.simpleName
                    JSONObject()
                }
        } else {
            statusFileError = "status.json missing at ${statusFile.absolutePath}"
            JSONObject()
        }
        if (statusFileError != null) status.put("statusFileError", statusFileError)
        status.put("controlListening", isListening())
        status.put("controlPort", PORT)
        status.put("externalDir", TriggerStore.externalDir(context).absolutePath)
        status.put("pendingCount", TriggerStore.pending(context).size)
        status.put("nextFireAtMillis", nextFireAtMillis(config))
        status.put("lastFireOutcome", TriggerStore.lastFireOutcome(context))
        return status
    }

    private fun errorJson(message: String): String =
        JSONObject().put("ok", false).put("error", message).toString()

    private fun readLine(input: BufferedInputStream): String? {
        val bytes = mutableListOf<Byte>()
        while (true) {
            val next = input.read()
            if (next == -1) return if (bytes.isEmpty()) null
                else bytes.toByteArray().toString(Charsets.UTF_8).trimEnd('\r')
            if (next == '\n'.code) {
                return bytes.toByteArray().toString(Charsets.UTF_8).trimEnd('\r')
            }
            bytes.add(next.toByte())
            if (bytes.size > 8192) return bytes.toByteArray().toString(Charsets.UTF_8)
        }
    }

    private fun readBody(input: BufferedInputStream, contentLength: Long): ByteArray {
        if (contentLength <= 0) return ByteArray(0)
        val body = ByteArray(contentLength.toInt())
        var offset = 0
        while (offset < body.size) {
            val read = input.read(body, offset, body.size - offset)
            if (read == -1) break
            offset += read
        }
        return if (offset == body.size) body else body.copyOf(offset)
    }

    private fun respond(output: OutputStream, status: Int, body: String) {
        val bytes = body.toByteArray(Charsets.UTF_8)
        val reason = when (status) {
            200 -> "OK"; 400 -> "Bad Request"; 401 -> "Unauthorized"
            404 -> "Not Found"; 413 -> "Payload Too Large"; else -> "Error"
        }
        output.write(
            ("HTTP/1.1 $status $reason\r\n" +
                "Content-Type: application/json\r\n" +
                "Content-Length: ${bytes.size}\r\n" +
                "Connection: close\r\n\r\n").toByteArray(Charsets.UTF_8),
        )
        output.write(bytes)
        output.flush()
    }
}
