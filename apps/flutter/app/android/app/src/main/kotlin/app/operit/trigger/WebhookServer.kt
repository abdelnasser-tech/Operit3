package app.operit.trigger

import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.OutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URLDecoder
import java.util.UUID
import java.util.concurrent.Executors

/**
 * True webhook receiver: a local HTTP server on a configurable port and bind
 * address. Reachable over loopback, LAN and Tailscale directly. A public
 * sender reaches it through Tailscale Funnel, a tunnel, or a relay such as
 * ntfy or UnifiedPush, because a phone behind carrier NAT has no public
 * inbound address of its own.
 *
 * Routes:
 *   GET  /health
 *   GET  /                         redacted status, auth required
 *   POST /hook/{routeId}           generic, bearer or basic token
 *   POST /generic/{routeId}        same as /hook
 *   POST /github/{routeId}         X-Hub-Signature-256 HMAC, event filter
 *   POST /ntfy/{routeId}           ntfy publish forwarding, token auth
 *   POST /unifiedpush/{routeId}    UnifiedPush endpoint POST, token auth
 *   POST /test/{routeId}           test delivery, token auth
 */
class WebhookServer(private val context: Context) {
    @Volatile private var socket: ServerSocket? = null
    @Volatile private var thread: Thread? = null
    @Volatile private var bound: String? = null
    @Volatile private var port: Int = 0

    fun isListening(): Boolean = socket?.isClosed == false

    /** Bind address in use, null for all interfaces. */
    fun boundAddress(): String? = bound

    fun boundPort(): Int = port
    private val pool = Executors.newFixedThreadPool(8) { runnable ->
        Thread(runnable, "operit-webhook").apply { isDaemon = true }
    }

    fun start(config: TriggerConfig) {
        stop()
        val bind = TriggerNetwork.bindAddress(config.bindMode)
        val serverSocket = ServerSocket()
        serverSocket.reuseAddress = true
        if (bind == null) {
            serverSocket.bind(java.net.InetSocketAddress(config.port), 64)
        } else {
            serverSocket.bind(
                java.net.InetSocketAddress(InetAddress.getByName(bind), config.port), 64,
            )
        }
        socket = serverSocket
        bound = bind
        port = config.port
        Log.i(TAG, "webhook listening port=${config.port} bind=${bind ?: "all"} mode=${config.bindMode}")
        TriggerStore.log(context, "-", "webhook", "server", "-", "listening",
            "port=${config.port} bind=${config.bindMode}")
        thread = Thread({
            while (!serverSocket.isClosed) {
                try {
                    val client = serverSocket.accept()
                    pool.execute { handle(client) }
                } catch (error: Exception) {
                    if (!serverSocket.isClosed) Log.w(TAG, "webhook accept failed", error)
                }
            }
        }, "operit-webhook-accept").apply { isDaemon = true; start() }
    }

    fun stop() {
        runCatching { socket?.close() }
        socket = null
        thread = null
        bound = null
        port = 0
    }

    private fun handle(client: Socket) {
        client.use { socket ->
            socket.soTimeout = 30_000
            val input = BufferedInputStream(socket.getInputStream())
            val output = socket.getOutputStream()
            val requestLine = readLine(input) ?: return
            val parts = requestLine.split(" ")
            if (parts.size < 2) {
                respond(output, 400, """{"ok":false,"error":"bad request"}""")
                return
            }
            val method = parts[0].uppercase()
            val rawPath = parts[1]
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
            val config = TriggerStore.load(context)
            val path = rawPath.substringBefore('?')
            val query = parseQuery(rawPath.substringAfter('?', ""))
            val segments = path.trim('/').split("/").filter { it.isNotEmpty() }
                .map { URLDecoder.decode(it, "UTF-8") }

            if (method == "GET" && (path == "/health" || path == "/healthz")) {
                respond(output, 200, """{"ok":true,"service":"operit3-background-triggers"}""")
                return
            }

            val contentLength = headers["content-length"]?.toLongOrNull() ?: 0
            if (config.maxBodyBytes > 0 && contentLength > config.maxBodyBytes) {
                respond(output, 413, """{"ok":false,"error":"body too large"}""")
                TriggerStore.log(context, segments.getOrNull(1) ?: "-", "webhook",
                    "rejected", "-", "too_large", "bytes=$contentLength")
                return
            }
            val body = readBody(input, contentLength, headers["transfer-encoding"])
            if (config.maxBodyBytes > 0 && body.size > config.maxBodyBytes) {
                respond(output, 413, """{"ok":false,"error":"body too large"}""")
                return
            }

            if (method == "GET" && segments.isEmpty()) {
                if (!authorized(headers, query, config, null)) {
                    respond(output, 401, """{"ok":false,"error":"unauthorized"}""")
                    return
                }
                val status = JSONObject()
                    .put("ok", true)
                    .put("port", config.port)
                    .put("bindMode", config.bindMode.name)
                    .put("routes", config.routes.filter { it.enabled }.map { it.id })
                    .put("pendingCount", TriggerStore.pending(context).size)
                respond(output, 200, status.toString())
                return
            }

            if (method != "POST" && method != "PUT") {
                respond(output, 405, """{"ok":false,"error":"method not allowed"}""")
                return
            }
            if (segments.size != 2) {
                respond(output, 404, """{"ok":false,"error":"route not found"}""")
                return
            }
            val prefix = segments[0].lowercase()
            val routeId = segments[1]
            val route = config.route(routeId)
            if (route == null) {
                respond(output, 404, """{"ok":false,"error":"route not found"}""")
                TriggerStore.log(context, routeId, "webhook", prefix, "-", "unknown_route")
                return
            }
            val kind = when (prefix) {
                "hook", "generic" -> "webhook"
                "github" -> "github"
                "ntfy" -> "ntfy"
                "unifiedpush" -> "unifiedpush"
                "test" -> "test"
                else -> {
                    respond(output, 404, """{"ok":false,"error":"route not found"}""")
                    return
                }
            }

            val kindMatches = when (kind) {
                "github" -> route.kind == RouteKind.GITHUB
                "ntfy" -> route.kind == RouteKind.NTFY
                "unifiedpush" -> route.kind == RouteKind.UNIFIED_PUSH
                "webhook" -> route.kind == RouteKind.GENERIC
                else -> true
            }
            if (!kindMatches) {
                respond(output, 404, """{"ok":false,"error":"route kind mismatch"}""")
                return
            }
            val eventName: String
            val deliveryId: String
            if (kind == "github") {
                val secret = route.secret.ifEmpty { route.token.ifEmpty { config.globalToken } }
                val valid = TriggerCrypto.githubSignatureValid(
                    headers["x-hub-signature-256"], secret, body,
                )
                if (!valid) {
                    respond(output, 401, """{"ok":false,"error":"bad signature"}""")
                    TriggerStore.log(context, routeId, kind, "rejected", "-", "bad_signature")
                    return
                }
                eventName = headers["x-github-event"] ?: "push"
                deliveryId = headers["x-github-delivery"]
                    ?.let { "github:$it" } ?: UUID.randomUUID().toString()
                if (TriggerGitHub.isPing(eventName)) {
                    // Webhook creation ping: acknowledge, log, no agent wake.
                    respond(output, 200, "{\"ok\":true,\"pong\":true}")
                    TriggerStore.log(context, routeId, kind, eventName, deliveryId,
                        "ping", "hook=${headers["x-github-hook-id"] ?: "-"}")
                    return
                }
                val filter = route.eventFilter.split(",").map { it.trim() }
                    .filter { it.isNotEmpty() }
                if (filter.isNotEmpty() && eventName !in filter) {
                    respond(output, 202, """{"ok":true,"ignored":true}""")
                    TriggerStore.log(context, routeId, kind, eventName, deliveryId,
                        "filtered")
                    return
                }
            } else {
                if (!authorized(headers, query, config, route)) {
                    respond(output, 401, """{"ok":false,"error":"unauthorized"}""")
                    TriggerStore.log(context, routeId, kind, "rejected", "-", "unauthorized")
                    return
                }
                eventName = headers["x-operit-event"]
                    ?: headers["x-event"] ?: prefix
                deliveryId = headers["x-operit-delivery"]
                    ?: headers["x-delivery-id"]
                    ?: UUID.randomUUID().toString()
            }

            val payload = if (kind == "github") {
                TriggerGitHub.unwrapPayload(headers["content-type"], body)
            } else {
                body.toString(Charsets.UTF_8)
            }
            val accepted = if (kind == "unifiedpush" && route.fetchUrl.isNotBlank()) {
                // Opaque wake over HTTP: fetch the configured payload.
                TriggerEngine.dispatchWake(context, route, kind, payload, deliveryId)
                true
            } else {
                TriggerEngine.dispatch(context, TriggerEngine.makeEvent(
                    routeId = route.id, kind = kind, event = eventName,
                    chatId = route.chatId, template = route.promptTemplate,
                    payload = payload, wake = route.wake, deliveryId = deliveryId,
                ))
            }
            respond(output, if (accepted) 202 else 200,
                JSONObject().put("ok", true).put("accepted", accepted)
                    .put("deliveryId", deliveryId).toString())
        }
    }

    private fun authorized(
        headers: Map<String, String>, query: Map<String, String>,
        config: TriggerConfig, route: TriggerRoute?,
    ): Boolean {
        val expected = route?.token?.ifEmpty { config.globalToken } ?: config.globalToken
        if (TriggerCrypto.authorized(headers["authorization"], expected)) return true
        val headerToken = headers["x-operit-token"] ?: headers["x-auth-token"]
        if (headerToken != null && TriggerCrypto.constantTimeEquals(headerToken, expected)) {
            return true
        }
        // Query token exists for senders that cannot set headers. It can land
        // in sender logs, so headers stay the recommended path.
        val queryToken = query["token"]
        return queryToken != null && TriggerCrypto.constantTimeEquals(queryToken, expected)
    }

    private fun parseQuery(query: String): Map<String, String> =
        query.split("&").filter { it.contains('=') }.associate {
            URLDecoder.decode(it.substringBefore('='), "UTF-8") to
                URLDecoder.decode(it.substringAfter('='), "UTF-8")
        }

    private fun readLine(input: BufferedInputStream): String? {
        val builder = StringBuilder()
        while (true) {
            val byte = input.read()
            if (byte == -1) return if (builder.isEmpty()) null else builder.toString()
            if (byte == '\n'.code) return builder.toString().trimEnd('\r')
            builder.append(byte.toChar())
            if (builder.length > 16 * 1024) return builder.toString()
        }
    }

    private fun readBody(
        input: BufferedInputStream, contentLength: Long, transferEncoding: String?,
    ): ByteArray {
        if (transferEncoding?.contains("chunked", ignoreCase = true) == true) {
            val out = java.io.ByteArrayOutputStream()
            while (true) {
                val sizeLine = readLine(input)?.trim() ?: break
                val size = sizeLine.substringBefore(';').toIntOrNull(16) ?: break
                if (size == 0) {
                    readLine(input)
                    break
                }
                out.write(input.readNBytesCompat(size))
                readLine(input)
            }
            return out.toByteArray()
        }
        if (contentLength <= 0) return ByteArray(0)
        return input.readNBytesCompat(contentLength.coerceAtMost(Int.MAX_VALUE.toLong()).toInt())
    }

    private fun BufferedInputStream.readNBytesCompat(count: Int): ByteArray {
        val buffer = ByteArray(count)
        var offset = 0
        while (offset < count) {
            val read = read(buffer, offset, count - offset)
            if (read == -1) break
            offset += read
        }
        return if (offset == count) buffer else buffer.copyOf(offset)
    }

    private fun respond(output: OutputStream, status: Int, body: String) {
        val reason = when (status) {
            200 -> "OK"; 202 -> "Accepted"; 400 -> "Bad Request"
            401 -> "Unauthorized"; 404 -> "Not Found"; 405 -> "Method Not Allowed"
            413 -> "Payload Too Large"; else -> "OK"
        }
        val bytes = body.toByteArray(Charsets.UTF_8)
        val head = "HTTP/1.1 $status $reason\r\n" +
            "Content-Type: application/json\r\n" +
            "Content-Length: ${bytes.size}\r\n" +
            "Connection: close\r\n\r\n"
        output.write(head.toByteArray(Charsets.UTF_8))
        output.write(bytes)
        output.flush()
    }

    companion object {
        private const val TAG = "WebhookServer"
    }
}
