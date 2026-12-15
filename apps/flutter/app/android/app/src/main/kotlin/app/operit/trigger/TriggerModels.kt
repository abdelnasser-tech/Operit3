package app.operit.trigger

import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Native background trigger model: true webhook, push, polling and schedule
 * sources that wake the agent without opening the chat UI. Every option is
 * independent: no source requires another source, the floating window, a
 * notification, or root. Nothing here logs a token, secret or auth header.
 */
enum class BindMode { LOOPBACK, LAN, TAILSCALE, ALL }

enum class RouteKind { GENERIC, GITHUB, NTFY, UNIFIED_PUSH, FCM }

data class WakeOptions(
    val notify: Boolean = false,
    val openApp: Boolean = false,
    val floating: Boolean = false,
    val notifyReply: Boolean = true,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("notify", notify).put("openApp", openApp)
        .put("floating", floating).put("notifyReply", notifyReply)

    companion object {
        fun fromJson(o: JSONObject?): WakeOptions = if (o == null) WakeOptions() else WakeOptions(
            o.optBoolean("notify", false), o.optBoolean("openApp", false),
            o.optBoolean("floating", false), o.optBoolean("notifyReply", true),
        )
    }
}

data class TriggerRoute(
    val id: String,
    val kind: RouteKind = RouteKind.GENERIC,
    val enabled: Boolean = false,
    /** Empty chatId creates a fresh background chat per delivery. */
    val chatId: String = "",
    val promptTemplate: String = DEFAULT_PROMPT,
    /** Per-route bearer token. Empty falls back to the global token. */
    val token: String = "",
    /** GitHub webhook secret for X-Hub-Signature-256. Empty uses token as secret. */
    val secret: String = "",
    /** Comma separated GitHub event allowlist, empty means all events. */
    val eventFilter: String = "",
    /**
     * Opaque wake fetch target. When set, a push message is only a wake
     * signal and the agent payload is fetched from this configured URL.
     * The URL comes from settings, never from the push payload, so a push
     * sender cannot point the phone at an arbitrary internal address.
     */
    val fetchUrl: String = "",
    /** Full Authorization header value for the fetch, never logged. */
    val fetchAuthHeader: String = "",
    val wake: WakeOptions = WakeOptions(),
) {
    fun toJson(includeSecrets: Boolean = true): JSONObject = JSONObject()
        .put("id", id).put("kind", kind.name).put("enabled", enabled)
        .put("chatId", chatId).put("promptTemplate", promptTemplate)
        .put("token", if (includeSecrets) token else "")
        .put("secret", if (includeSecrets) secret else "")
        .put("eventFilter", eventFilter)
        .put("fetchUrl", fetchUrl)
        .put("fetchAuthHeader", if (includeSecrets) fetchAuthHeader else "")
        .put("wake", wake.toJson())

    companion object {
        const val DEFAULT_PROMPT =
            "External trigger {route} ({kind}) fired at {time}. Event: {event}. " +
                "Delivery id: {deliveryId}. Payload:\n{payload}\n" +
                "Act on it with your tools. Do not ask the user to relay anything."
        fun fromJson(o: JSONObject): TriggerRoute = TriggerRoute(
            id = o.getString("id"),
            kind = runCatching { RouteKind.valueOf(o.optString("kind", "GENERIC")) }
                .getOrDefault(RouteKind.GENERIC),
            enabled = o.optBoolean("enabled", false),
            chatId = o.optString("chatId", ""),
            promptTemplate = o.optString("promptTemplate", DEFAULT_PROMPT),
            token = o.optString("token", ""),
            secret = o.optString("secret", ""),
            eventFilter = o.optString("eventFilter", ""),
            fetchUrl = o.optString("fetchUrl", ""),
            fetchAuthHeader = o.optString("fetchAuthHeader", ""),
            wake = WakeOptions.fromJson(o.optJSONObject("wake")),
        )
    }
}

data class PollTarget(
    val id: String,
    val url: String,
    val enabled: Boolean = true,
    /** Any interval from 5 seconds up, no upper cap. 0 disables polling. */
    val intervalSeconds: Long = 120,
    val chatId: String = "",
    val promptTemplate: String = TriggerRoute.DEFAULT_PROMPT,
    /** Full Authorization header value, stored only in private preferences. */
    val authHeader: String = "",
    val headersJson: String = "{}",
    val backoffBaseSeconds: Long = 30,
    val backoffMaxSeconds: Long = 3600,
    /** Only fire when the body hash or a JSON field changes. */
    val jsonPath: String = "",
    val wake: WakeOptions = WakeOptions(),
    // Runtime state, persisted so ETag survives restart and reboot.
    val etag: String = "",
    val lastModified: String = "",
    val bodyHash: String = "",
    val failures: Int = 0,
    val nextPollAtMillis: Long = 0,
    val lastStatus: Int = 0,
    /** Last x-ratelimit-remaining seen, -1 when the server sent none. */
    val rateRemaining: Long = -1,
    /** Last x-ratelimit-reset epoch seconds seen, 0 when none. */
    val rateResetEpochSeconds: Long = 0,
    /** Last x-poll-interval seconds seen, 0 when none. */
    val serverPollIntervalSeconds: Long = 0,
) {
    fun toJson(includeSecrets: Boolean = true): JSONObject = JSONObject()
        .put("id", id).put("url", url).put("enabled", enabled)
        .put("intervalSeconds", intervalSeconds).put("chatId", chatId)
        .put("promptTemplate", promptTemplate)
        .put("authHeader", if (includeSecrets) authHeader else "")
        .put("headersJson", if (includeSecrets) headersJson else "{}")
        .put("backoffBaseSeconds", backoffBaseSeconds)
        .put("backoffMaxSeconds", backoffMaxSeconds)
        .put("jsonPath", jsonPath).put("wake", wake.toJson())
        .put("etag", etag).put("lastModified", lastModified)
        .put("bodyHash", bodyHash).put("failures", failures)
        .put("nextPollAtMillis", nextPollAtMillis).put("lastStatus", lastStatus)
        .put("rateRemaining", rateRemaining)
        .put("rateResetEpochSeconds", rateResetEpochSeconds)
        .put("serverPollIntervalSeconds", serverPollIntervalSeconds)

    companion object {
        fun fromJson(o: JSONObject): PollTarget = PollTarget(
            id = o.getString("id"), url = o.getString("url"),
            enabled = o.optBoolean("enabled", true),
            intervalSeconds = o.optLong("intervalSeconds", 120),
            chatId = o.optString("chatId", ""),
            promptTemplate = o.optString("promptTemplate", TriggerRoute.DEFAULT_PROMPT),
            authHeader = o.optString("authHeader", ""),
            headersJson = o.optString("headersJson", "{}"),
            backoffBaseSeconds = o.optLong("backoffBaseSeconds", 30),
            backoffMaxSeconds = o.optLong("backoffMaxSeconds", 3600),
            jsonPath = o.optString("jsonPath", ""),
            wake = WakeOptions.fromJson(o.optJSONObject("wake")),
            etag = o.optString("etag", ""),
            lastModified = o.optString("lastModified", ""),
            bodyHash = o.optString("bodyHash", ""),
            failures = o.optInt("failures", 0),
            nextPollAtMillis = o.optLong("nextPollAtMillis", 0),
            lastStatus = o.optInt("lastStatus", 0),
            rateRemaining = o.optLong("rateRemaining", -1),
            rateResetEpochSeconds = o.optLong("rateResetEpochSeconds", 0),
            serverPollIntervalSeconds = o.optLong("serverPollIntervalSeconds", 0),
        )
    }
}

data class ScheduleTarget(
    val id: String,
    val enabled: Boolean = true,
    /** Epoch millis for a one-shot, 0 when interval or daily is used. */
    val atMillis: Long = 0,
    /** Repeating interval, any value from 5 seconds up, no upper cap. */
    val intervalSeconds: Long = 0,
    /** Local HH:mm daily time, empty when unused. */
    val dailyTime: String = "",
    val exact: Boolean = true,
    val chatId: String = "",
    val promptTemplate: String = TriggerRoute.DEFAULT_PROMPT,
    val wake: WakeOptions = WakeOptions(),
    val nextFireAtMillis: Long = 0,
    /** catch_up_once, catch_up_all (capped by maxCatchUp), or skip. */
    val missedPolicy: String = "catch_up_once",
    val maxCatchUp: Int = 10,
    /** Retries when agent delivery is not acknowledged. 0 means no retry cap. */
    val retryCount: Int = 0,
    val retryDelaySeconds: Long = 60,
    /** Five field cron, minute hour day month weekday. Empty when unused. */
    val cron: String = "",
    val lastFiredAtMillis: Long = 0,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id).put("enabled", enabled).put("atMillis", atMillis)
        .put("intervalSeconds", intervalSeconds).put("dailyTime", dailyTime)
        .put("exact", exact).put("chatId", chatId)
        .put("promptTemplate", promptTemplate).put("wake", wake.toJson())
        .put("nextFireAtMillis", nextFireAtMillis)
        .put("missedPolicy", missedPolicy).put("maxCatchUp", maxCatchUp)
        .put("retryCount", retryCount).put("retryDelaySeconds", retryDelaySeconds)
        .put("cron", cron).put("lastFiredAtMillis", lastFiredAtMillis)

    companion object {
        fun fromJson(o: JSONObject): ScheduleTarget = ScheduleTarget(
            id = o.getString("id"), enabled = o.optBoolean("enabled", true),
            atMillis = o.optLong("atMillis", 0),
            intervalSeconds = o.optLong("intervalSeconds", 0),
            dailyTime = o.optString("dailyTime", ""),
            exact = o.optBoolean("exact", true),
            chatId = o.optString("chatId", ""),
            promptTemplate = o.optString("promptTemplate", TriggerRoute.DEFAULT_PROMPT),
            wake = WakeOptions.fromJson(o.optJSONObject("wake")),
            nextFireAtMillis = o.optLong("nextFireAtMillis", 0),
            missedPolicy = o.optString("missedPolicy", "catch_up_once"),
            maxCatchUp = o.optInt("maxCatchUp", 10),
            retryCount = o.optInt("retryCount", 0),
            retryDelaySeconds = o.optLong("retryDelaySeconds", 60),
            cron = o.optString("cron", ""),
            lastFiredAtMillis = o.optLong("lastFiredAtMillis", 0),
        )
    }
}

/** ntfy subscription held open as a long-lived JSON stream, not polling. */
data class NtfySubscription(
    val id: String,
    val server: String = "https://ntfy.sh",
    val topic: String = "",
    val enabled: Boolean = true,
    val chatId: String = "",
    val promptTemplate: String = TriggerRoute.DEFAULT_PROMPT,
    val token: String = "",
    val wake: WakeOptions = WakeOptions(),
    /** Last ntfy message id seen. Reconnects pass it as since=<id>. */
    val lastMessageId: String = "",
) {
    fun toJson(includeSecrets: Boolean = true): JSONObject = JSONObject()
        .put("id", id).put("server", server).put("topic", topic)
        .put("enabled", enabled).put("chatId", chatId)
        .put("promptTemplate", promptTemplate)
        .put("token", if (includeSecrets) token else "")
        .put("wake", wake.toJson())
        .put("lastMessageId", lastMessageId)

    companion object {
        fun fromJson(o: JSONObject): NtfySubscription = NtfySubscription(
            id = o.getString("id"),
            server = o.optString("server", "https://ntfy.sh"),
            topic = o.optString("topic", ""),
            enabled = o.optBoolean("enabled", true),
            chatId = o.optString("chatId", ""),
            promptTemplate = o.optString("promptTemplate", TriggerRoute.DEFAULT_PROMPT),
            token = o.optString("token", ""),
            wake = WakeOptions.fromJson(o.optJSONObject("wake")),
            lastMessageId = o.optString("lastMessageId", ""),
        )
    }
}

data class TriggerConfig(
    val enabled: Boolean = false,
    val port: Int = 8765,
    val bindMode: BindMode = BindMode.LOOPBACK,
    val globalToken: String = "",
    /** 0 means no configured cap. Payload text kept for the agent is capped separately. */
    val maxBodyBytes: Long = 1024 * 1024,
    val routes: List<TriggerRoute> = listOf(
        TriggerRoute("generic", RouteKind.GENERIC, enabled = false),
        TriggerRoute("github", RouteKind.GITHUB, enabled = false),
        TriggerRoute("ntfy", RouteKind.NTFY, enabled = false),
        TriggerRoute("unifiedpush", RouteKind.UNIFIED_PUSH, enabled = false),
        TriggerRoute("fcm", RouteKind.FCM, enabled = false),
    ),
    val polls: List<PollTarget> = emptyList(),
    val schedules: List<ScheduleTarget> = emptyList(),
    val ntfy: List<NtfySubscription> = emptyList(),
    /** UnifiedPush distributor package, empty means first installed distributor. */
    val unifiedPushDistributor: String = "",
    val unifiedPushEndpoint: String = "",
    /** Unguessable UnifiedPush connection token, generated once. */
    val unifiedPushToken: String = "",
    /** Set by the notification Exit action. Boot and work never resurrect past Exit. */
    val exited: Boolean = false,
    /**
     * Set by the settings Off switch and the service notification Stop
     * action. Nothing re-arms or restarts until the user turns triggers
     * back on in settings or explicitly enables them. Opening the app to
     * chat does not clear this, unlike the Exit latch.
     */
    val stoppedByUser: Boolean = false,
    /**
     * Optional FCM high priority wake. Only compiled in with the
     * operitFcm Gradle property. Values come from the user own Firebase
     * project google-services.json. Empty means FCM is not configured
     * and nothing pretends otherwise.
     */
    val fcmEnabled: Boolean = false,
    val fcmApiKey: String = "",
    val fcmAppId: String = "",
    val fcmProjectId: String = "",
    val fcmSenderId: String = "",
    /** Registration token for the sender server. A capability, redacted in status. */
    val fcmToken: String = "",
    /** 1 marks the loopback, token, routes-off secure-default migration. */
    val secureDefaultsVersion: Int = 1,
) {
    fun route(id: String): TriggerRoute? = routes.firstOrNull { it.id == id && it.enabled }

    /** True when any layer has work worth keeping alive. */
    fun hasWork(): Boolean = enabled || fcmEnabled ||
        schedules.any { it.enabled } ||
        polls.any { it.enabled && it.intervalSeconds > 0 } ||
        ntfy.any { it.enabled && it.topic.isNotBlank() } ||
        (unifiedPushEndpoint.isNotBlank() &&
            routes.any { it.enabled && it.kind == RouteKind.UNIFIED_PUSH })

    /** True when no layer may wake the agent right now. */
    fun isHeldOff(): Boolean = exited || stoppedByUser

    fun toJson(includeSecrets: Boolean = true): JSONObject = JSONObject()
        .put("enabled", enabled).put("port", port).put("bindMode", bindMode.name)
        .put("globalToken", if (includeSecrets) globalToken else "")
        .put("maxBodyBytes", maxBodyBytes)
        .put("routes", JSONArray(routes.map { it.toJson(includeSecrets) }))
        .put("polls", JSONArray(polls.map { it.toJson(includeSecrets) }))
        .put("schedules", JSONArray(schedules.map { it.toJson() }))
        .put("ntfy", JSONArray(ntfy.map { it.toJson(includeSecrets) }))
        .put("unifiedPushDistributor", unifiedPushDistributor)
        .put("unifiedPushEndpoint", unifiedPushEndpoint)
        .put("unifiedPushToken", if (includeSecrets) unifiedPushToken else "")
        .put("exited", exited)
        .put("stoppedByUser", stoppedByUser)
        .put("fcmEnabled", fcmEnabled)
        .put("fcmApiKey", if (includeSecrets) fcmApiKey else "")
        .put("fcmAppId", fcmAppId)
        .put("fcmProjectId", fcmProjectId)
        .put("fcmSenderId", fcmSenderId)
        .put("fcmToken", if (includeSecrets) fcmToken else "")
        .put("fcmTokenPresent", fcmToken.isNotBlank())
        .put("secureDefaultsVersion", secureDefaultsVersion)

    companion object {
        fun fromJson(o: JSONObject): TriggerConfig {
            fun <T> list(key: String, parse: (JSONObject) -> T): List<T> {
                val array = o.optJSONArray(key) ?: return emptyList()
                return (0 until array.length()).map { parse(array.getJSONObject(it)) }
            }
            val routes = list("routes", TriggerRoute::fromJson)
            return TriggerConfig(
                enabled = o.optBoolean("enabled", false),
                port = o.optInt("port", 8765).coerceIn(1, 65535),
                bindMode = runCatching { BindMode.valueOf(o.optString("bindMode", "LOOPBACK")) }
                    .getOrDefault(BindMode.LOOPBACK),
                globalToken = o.optString("globalToken", ""),
                maxBodyBytes = o.optLong("maxBodyBytes", 1024 * 1024),
                routes = routes.ifEmpty { TriggerConfig().routes },
                polls = list("polls", PollTarget::fromJson),
                schedules = list("schedules", ScheduleTarget::fromJson),
                ntfy = list("ntfy", NtfySubscription::fromJson),
                unifiedPushDistributor = o.optString("unifiedPushDistributor", ""),
                unifiedPushEndpoint = o.optString("unifiedPushEndpoint", ""),
                unifiedPushToken = o.optString("unifiedPushToken", ""),
                exited = o.optBoolean("exited", false),
                stoppedByUser = o.optBoolean("stoppedByUser", false),
                fcmEnabled = o.optBoolean("fcmEnabled", false),
                fcmApiKey = o.optString("fcmApiKey", ""),
                fcmAppId = o.optString("fcmAppId", ""),
                fcmProjectId = o.optString("fcmProjectId", ""),
                fcmSenderId = o.optString("fcmSenderId", ""),
                fcmToken = o.optString("fcmToken", ""),
                secureDefaultsVersion = o.optInt("secureDefaultsVersion", 0),
            )
        }
    }
}

data class TriggerEvent(
    val deliveryId: String,
    val routeId: String,
    val kind: String,
    val event: String,
    val chatId: String,
    val prompt: String,
    val payload: String,
    val wake: WakeOptions,
    val occurredAtMillis: Long,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("deliveryId", deliveryId).put("routeId", routeId).put("kind", kind)
        .put("event", event).put("chatId", chatId).put("prompt", prompt)
        .put("payload", payload).put("wake", wake.toJson())
        .put("occurredAtMillis", occurredAtMillis)

    companion object {
        fun fromJson(o: JSONObject): TriggerEvent = TriggerEvent(
            o.getString("deliveryId"), o.getString("routeId"), o.getString("kind"),
            o.optString("event", ""), o.optString("chatId", ""),
            o.getString("prompt"), o.optString("payload", ""),
            WakeOptions.fromJson(o.optJSONObject("wake")),
            o.optLong("occurredAtMillis", 0),
        )
    }
}

object TriggerCrypto {
    fun newToken(): String {
        val bytes = ByteArray(32)
        SecureRandom().nextBytes(bytes)
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun constantTimeEquals(a: String, b: String): Boolean =
        MessageDigest.isEqual(a.toByteArray(Charsets.UTF_8), b.toByteArray(Charsets.UTF_8))

    /** Bearer, raw token, or HTTP Basic with the token as password. */
    fun authorized(header: String?, expected: String): Boolean {
        if (expected.isEmpty()) return false
        val value = header?.trim().orEmpty()
        if (value.isEmpty()) return false
        val presented = when {
            value.startsWith("Bearer ", ignoreCase = true) -> value.substring(7).trim()
            value.startsWith("Basic ", ignoreCase = true) -> runCatching {
                String(java.util.Base64.getDecoder().decode(value.substring(6).trim()), Charsets.UTF_8)
                    .substringAfter(':', "")
            }.getOrDefault("")
            else -> value
        }
        return presented.isNotEmpty() && constantTimeEquals(presented, expected)
    }

    /** GitHub X-Hub-Signature-256, HMAC SHA-256 over the raw body. */
    fun githubSignatureValid(signatureHeader: String?, secret: String, body: ByteArray): Boolean {
        if (secret.isEmpty()) return false
        val presented = signatureHeader?.trim()?.removePrefix("sha256=")?.lowercase().orEmpty()
        if (presented.length != 64) return false
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        val expected = mac.doFinal(body).joinToString("") { "%02x".format(it) }
        return constantTimeEquals(presented, expected)
    }

    fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes)
            .joinToString("") { "%02x".format(it) }

    /** Exponential backoff with a hard cap, no token or URL in the result. */
    fun backoffSeconds(baseSeconds: Long, maxSeconds: Long, failures: Int): Long {
        if (failures <= 0) return 0
        var delay = baseSeconds.coerceAtLeast(1)
        repeat(failures - 1) {
            delay = minOf(delay * 2, maxSeconds.coerceAtLeast(delay))
        }
        return minOf(delay, maxSeconds.coerceAtLeast(1))
    }

    fun renderPrompt(
        template: String, routeId: String, kind: String, event: String,
        deliveryId: String, payload: String, occurredAtMillis: Long,
    ): String = template
        .replace("{route}", routeId).replace("{kind}", kind)
        .replace("{event}", event).replace("{deliveryId}", deliveryId)
        .replace("{time}", java.time.Instant.ofEpochMilli(occurredAtMillis).toString())
        .replace("{payload}", payload)
}
