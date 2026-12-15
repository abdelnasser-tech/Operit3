package app.operit.trigger

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TriggerWakeTest {
    private fun delay(
        status: Int,
        headers: Map<String, String> = emptyMap(),
        interval: Long = 120,
        failures: Int = 0,
        now: Long = 1_700_000_000,
    ): Long = TriggerPollPolicy.nextDelaySeconds(
        PollResponseMeta(status, headers), interval, 30, 3600, failures, now,
    )

    @Test
    fun pollIntervalHeaderIsAFloor() {
        assertEquals(120, delay(200))
        assertEquals(120, delay(304))
        assertEquals(300, delay(200, mapOf("x-poll-interval" to "300")))
        assertEquals(300, delay(304, mapOf("x-poll-interval" to "300")))
        // A smaller server interval never shortens the user interval.
        assertEquals(120, delay(200, mapOf("x-poll-interval" to "60")))
    }

    @Test
    fun retryAfterWinsOnRateLimit() {
        assertEquals(900, delay(429, mapOf("retry-after" to "900")))
        assertEquals(900, delay(403, mapOf("retry-after" to "900")))
        // HTTP date form, 10 minutes after now.
        val now = 1_700_000_000L
        val date = java.time.format.DateTimeFormatter.RFC_1123_DATE_TIME.format(
            java.time.ZonedDateTime.ofInstant(
                java.time.Instant.ofEpochSecond(now + 600),
                java.time.ZoneOffset.UTC,
            ),
        )
        assertEquals(600, delay(429, mapOf("retry-after" to date), now = now))
    }

    @Test
    fun rateLimitResetWinsWhenRemainingIsZero() {
        val now = 1_700_000_000L
        assertEquals(
            1800,
            delay(
                403,
                mapOf(
                    "x-ratelimit-remaining" to "0",
                    "x-ratelimit-reset" to (now + 1800).toString(),
                ),
                now = now,
            ),
        )
        // Remaining above zero does not trigger the reset wait.
        assertEquals(
            120,
            delay(
                200,
                mapOf(
                    "x-ratelimit-remaining" to "4999",
                    "x-ratelimit-reset" to (now + 1800).toString(),
                ),
                now = now,
            ),
        )
    }

    @Test
    fun bareRateLimitWaitsAtLeastAMinuteAndBacksOff() {
        assertEquals(120, delay(403, failures = 1))
        assertEquals(240, delay(429, interval = 30, failures = 3))
        assertEquals(3600, delay(429, interval = 30, failures = 20))
    }

    @Test
    fun serverErrorBacksOff() {
        assertEquals(120, delay(500, failures = 1))
        assertEquals(480, delay(500, interval = 30, failures = 5))
    }

    @Test
    fun githubApiDetection() {
        assertTrue(TriggerPollPolicy.isGitHubApi(
            "https://api.github.com/repos/owner/repo/commits/main"))
        assertFalse(TriggerPollPolicy.isGitHubApi("https://example.com/hook"))
        assertFalse(TriggerPollPolicy.isGitHubApi("not a url"))
    }

    @Test
    fun opaqueWakePlanUsesConfiguredFetchUrlOnly() {
        val direct = TriggerRoute("unifiedpush", RouteKind.UNIFIED_PUSH)
        assertTrue(TriggerWakeFetch.plan(direct, "hello") is WakePlan.Direct)
        val fetching = direct.copy(fetchUrl = "https://example.com/payload")
        val plan = TriggerWakeFetch.plan(
            fetching, """{"fetchUrl":"https://169.254.169.254/latest"}""",
        )
        assertTrue(plan is WakePlan.Fetch)
        // The sender supplied URL is ignored. Settings own the target.
        assertEquals("https://example.com/payload", (plan as WakePlan.Fetch).url)
    }

    @Test
    fun wakeDeliveryIdDedupesRedelivery() {
        assertEquals(
            "unifiedpush:abc",
            TriggerWakeFetch.deliveryId("unifiedpush", """{"id":"abc"}""", "fallback"),
        )
        assertEquals(
            "fcm:xyz",
            TriggerWakeFetch.deliveryId("fcm", """{"deliveryId":"xyz"}""", "fallback"),
        )
        assertEquals(
            "fallback",
            TriggerWakeFetch.deliveryId("fcm", "tick", "fallback"),
        )
        assertEquals(
            "fallback",
            TriggerWakeFetch.deliveryId("fcm", "", "fallback"),
        )
    }

    @Test
    fun githubFormPayloadUnwrap() {
        val json = """{"action":"opened","number":7}"""
        val form = "payload=" + java.net.URLEncoder.encode(json, "UTF-8")
        assertEquals(
            json,
            TriggerGitHub.unwrapPayload(
                "application/x-www-form-urlencoded", form.toByteArray(),
            ),
        )
        assertEquals(
            json,
            TriggerGitHub.unwrapPayload("application/json", json.toByteArray()),
        )
        assertTrue(TriggerGitHub.isPing("ping"))
        assertFalse(TriggerGitHub.isPing("push"))
    }

    @Test
    fun layeredConfigRoundTripAndRedaction() {
        val config = TriggerConfig(
            stoppedByUser = true,
            unifiedPushToken = "up-connection-token",
            fcmEnabled = true,
            fcmApiKey = "firebase-api-key",
            fcmAppId = "1:123:android:abc",
            fcmProjectId = "demo-project",
            fcmSenderId = "123",
            fcmToken = "fcm-registration-token",
            routes = listOf(
                TriggerRoute(
                    "unifiedpush", RouteKind.UNIFIED_PUSH,
                    fetchUrl = "https://example.com/payload",
                    fetchAuthHeader = "Bearer fetch-secret",
                ),
            ),
            polls = listOf(
                PollTarget(
                    "p", "https://api.github.com/repos/o/r",
                    rateRemaining = 4999, rateResetEpochSeconds = 1_700_003_600,
                    serverPollIntervalSeconds = 60,
                ),
            ),
            ntfy = listOf(
                NtfySubscription("n", topic = "alerts", lastMessageId = "msg1"),
            ),
        )
        val redacted = config.toJson(includeSecrets = false).toString()
        assertFalse(redacted.contains("up-connection-token"))
        assertFalse(redacted.contains("firebase-api-key"))
        assertFalse(redacted.contains("fcm-registration-token"))
        assertFalse(redacted.contains("fetch-secret"))
        assertTrue(redacted.contains("fcmTokenPresent"))
        val restored = TriggerConfig.fromJson(JSONObject(config.toJson().toString()))
        assertTrue(restored.stoppedByUser)
        assertTrue(restored.isHeldOff())
        assertEquals("msg1", restored.ntfy[0].lastMessageId)
        assertEquals(4999, restored.polls[0].rateRemaining)
        assertEquals(
            "https://example.com/payload", restored.routes[0].fetchUrl,
        )
    }

    @Test
    fun hasWorkNeedsARealLayer() {
        assertFalse(TriggerConfig().hasWork())
        assertTrue(TriggerConfig(enabled = true).hasWork())
        assertTrue(TriggerConfig(
            schedules = listOf(ScheduleTarget("s", dailyTime = "09:00")),
        ).hasWork())
        // A default UnifiedPush route alone is not work until an
        // endpoint is registered.
        assertFalse(TriggerConfig(
            routes = listOf(TriggerRoute("unifiedpush", RouteKind.UNIFIED_PUSH)),
        ).hasWork())
        assertTrue(TriggerConfig(
            unifiedPushEndpoint = "https://ntfy.sh/up123",
            routes = listOf(TriggerRoute("unifiedpush", RouteKind.UNIFIED_PUSH, enabled = true)),
        ).hasWork())
    }
}
