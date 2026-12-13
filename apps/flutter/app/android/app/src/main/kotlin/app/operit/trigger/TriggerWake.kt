package app.operit.trigger

import org.json.JSONObject
import java.net.URLDecoder
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter

/**
 * Pure decision logic for the layered wake paths. Kept free of Android
 * types so JVM unit tests cover it in CI without a device.
 */

/** Result of one poll response, reduced to what the next delay needs. */
data class PollResponseMeta(
    val status: Int,
    /** Lowercase header name to first value. */
    val headers: Map<String, String> = emptyMap(),
)

object TriggerPollPolicy {
    /**
     * Seconds to wait before the next poll of the same target.
     *
     * Follows the GitHub REST polling rules, which are also sane generic
     * HTTP behavior: honor x-poll-interval as a floor, honor retry-after
     * on a rate limit answer, wait for x-ratelimit-reset when
     * x-ratelimit-remaining is 0, otherwise wait at least a minute with
     * exponential backoff on 403 and 429. A 304 is a success: the stored
     * ETag did its job and the normal interval applies.
     */
    fun nextDelaySeconds(
        meta: PollResponseMeta,
        intervalSeconds: Long,
        backoffBaseSeconds: Long,
        backoffMaxSeconds: Long,
        failures: Int,
        nowEpochSeconds: Long,
    ): Long {
        val interval = intervalSeconds.coerceAtLeast(5)
        val pollInterval = meta.headers["x-poll-interval"]?.trim()?.toLongOrNull() ?: 0
        val floor = maxOf(interval, pollInterval)
        val retryAfter = parseRetryAfterSeconds(meta.headers["retry-after"], nowEpochSeconds)
        val remaining = meta.headers["x-ratelimit-remaining"]?.trim()?.toLongOrNull()
        val reset = meta.headers["x-ratelimit-reset"]?.trim()?.toLongOrNull() ?: 0
        val rateLimited = meta.status == 403 || meta.status == 429
        if (rateLimited || retryAfter > 0 || remaining == 0L) {
            var delay = floor
            if (retryAfter > 0) delay = maxOf(delay, retryAfter)
            if (remaining == 0L && reset > nowEpochSeconds) {
                delay = maxOf(delay, reset - nowEpochSeconds)
            }
            if (rateLimited && retryAfter <= 0 && remaining != 0L) {
                // No usable header: at least a minute, then exponential.
                val backoff = TriggerCrypto.backoffSeconds(
                    maxOf(backoffBaseSeconds, 60), backoffMaxSeconds,
                    failures.coerceAtLeast(1),
                )
                delay = maxOf(delay, backoff)
            }
            return delay
        }
        if (meta.status in 200..299 || meta.status == 304) return floor
        val backoff = TriggerCrypto.backoffSeconds(
            backoffBaseSeconds, backoffMaxSeconds, failures.coerceAtLeast(1),
        )
        return maxOf(floor, backoff)
    }

    /** retry-after is either delay seconds or an HTTP date. */
    fun parseRetryAfterSeconds(value: String?, nowEpochSeconds: Long): Long {
        val raw = value?.trim().orEmpty()
        if (raw.isEmpty()) return 0
        raw.toLongOrNull()?.let { return it.coerceAtLeast(0) }
        return runCatching {
            val at = ZonedDateTime.parse(raw, DateTimeFormatter.RFC_1123_DATE_TIME)
            (at.toEpochSecond() - nowEpochSeconds).coerceAtLeast(0)
        }.getOrDefault(0)
    }

    fun isGitHubApi(url: String): Boolean =
        runCatching { java.net.URL(url).host.equals("api.github.com", ignoreCase = true) }
            .getOrDefault(false)
}

/** What to do with one push wake signal. */
sealed class WakePlan {
    /** Dispatch the push payload itself as the agent payload. */
    data class Direct(val payload: String) : WakePlan()

    /** Fetch the configured URL and dispatch its body. */
    data class Fetch(val url: String, val wakePayload: String) : WakePlan()
}

object TriggerWakeFetch {
    /**
     * Opaque wake rule: when the route has a configured fetch URL, the
     * push body is only a signal (empty, a tick, or a small JSON note)
     * and the real payload is fetched from settings, never from a URL
     * supplied by the sender. Without a fetch URL the payload itself is
     * dispatched, which keeps small direct pushes working.
     */
    fun plan(route: TriggerRoute, wakePayload: String): WakePlan =
        if (route.fetchUrl.isNotBlank()) WakePlan.Fetch(route.fetchUrl, wakePayload)
        else WakePlan.Direct(wakePayload)

    /**
     * Delivery id for a wake fetch. A sender supplied id inside a JSON
     * wake payload wins, so a redelivered push dedupes instead of
     * refetching and re-running the agent.
     */
    fun deliveryId(kind: String, wakePayload: String, fallback: String): String {
        val id = runCatching {
            val json = JSONObject(wakePayload)
            listOf("deliveryId", "delivery_id", "id")
                .firstNotNullOfOrNull { key ->
                    json.optString(key).takeIf { it.isNotBlank() }
                }
        }.getOrNull()
        return if (id.isNullOrBlank()) fallback else "$kind:$id"
    }
}

object TriggerGitHub {
    /**
     * GitHub webhooks can send application/x-www-form-urlencoded with
     * the JSON in a payload field instead of a raw JSON body. The HMAC
     * is always over the raw bytes either way; this only unwraps the
     * payload after signature verification.
     */
    fun unwrapPayload(contentType: String?, body: ByteArray): String {
        val text = body.toString(Charsets.UTF_8)
        if (contentType?.contains("application/x-www-form-urlencoded",
                ignoreCase = true) != true
        ) return text
        for (pair in text.split("&")) {
            val eq = pair.indexOf('=')
            if (eq <= 0) continue
            val key = URLDecoder.decode(pair.substring(0, eq), "UTF-8")
            if (key == "payload") {
                return URLDecoder.decode(pair.substring(eq + 1), "UTF-8")
            }
        }
        return text
    }

    /** The ping event GitHub sends when a webhook is created. */
    fun isPing(eventName: String): Boolean = eventName.equals("ping", ignoreCase = true)
}
