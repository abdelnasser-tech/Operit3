package app.operit.trigger

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId

class TriggerTest {
    @Test
    fun bearerBasicAndRawTokenAuth() {
        val token = "a".repeat(64)
        assertTrue(TriggerCrypto.authorized("Bearer $token", token))
        assertTrue(TriggerCrypto.authorized(token, token))
        val basic = java.util.Base64.getEncoder()
            .encodeToString("operit:$token".toByteArray())
        assertTrue(TriggerCrypto.authorized("Basic $basic", token))
        assertFalse(TriggerCrypto.authorized("Bearer wrong", token))
        assertFalse(TriggerCrypto.authorized(null, token))
        assertFalse(TriggerCrypto.authorized("Bearer $token", ""))
    }

    @Test
    fun githubHmacSignature() {
        val body = """{"zen":"Keep it logically awesome."}""".toByteArray()
        val secret = "test-secret"
        val mac = javax.crypto.Mac.getInstance("HmacSHA256")
        mac.init(javax.crypto.spec.SecretKeySpec(secret.toByteArray(), "HmacSHA256"))
        val signature = "sha256=" + mac.doFinal(body).joinToString("") { "%02x".format(it) }
        assertTrue(TriggerCrypto.githubSignatureValid(signature, secret, body))
        assertFalse(TriggerCrypto.githubSignatureValid(signature, "other", body))
        assertFalse(TriggerCrypto.githubSignatureValid("sha256=00", secret, body))
        assertFalse(TriggerCrypto.githubSignatureValid(null, secret, body))
    }

    @Test
    fun backoffDoublesToCap() {
        assertEquals(0, TriggerCrypto.backoffSeconds(30, 3600, 0))
        assertEquals(30, TriggerCrypto.backoffSeconds(30, 3600, 1))
        assertEquals(60, TriggerCrypto.backoffSeconds(30, 3600, 2))
        assertEquals(120, TriggerCrypto.backoffSeconds(30, 3600, 3))
        assertEquals(3600, TriggerCrypto.backoffSeconds(30, 3600, 20))
    }

    @Test
    fun configRoundTripRedactsSecrets() {
        val config = TriggerConfig(
            enabled = true, port = 9999, globalToken = "secret-token-value",
            routes = listOf(TriggerRoute("github", RouteKind.GITHUB, secret = "hmac-secret")),
            polls = listOf(PollTarget("p", "https://example.com", authHeader = "Bearer x")),
            schedules = listOf(ScheduleTarget("s", dailyTime = "09:00")),
        )
        val redacted = config.toJson(includeSecrets = false).toString()
        assertFalse(redacted.contains("secret-token-value"))
        assertFalse(redacted.contains("hmac-secret"))
        assertFalse(redacted.contains("Bearer x"))
        val restored = TriggerConfig.fromJson(JSONObject(config.toJson().toString()))
        assertEquals(9999, restored.port)
        assertEquals("secret-token-value", restored.globalToken)
        assertEquals("09:00", restored.schedules[0].dailyTime)
    }

    @Test
    fun cronNextAndDaily() {
        val zone = ZoneId.of("America/Chicago")
        // 2026-12-13 is a Sunday. Weekdays 09:00 next fires Monday.
        val sunday = java.time.ZonedDateTime.of(2026, 12, 13, 10, 0, 0, 0, zone)
        val next = TriggerCron.nextAfter("0 9 * * 1-5", sunday.toInstant().toEpochMilli(), zone)
        val nextDate = java.time.Instant.ofEpochMilli(next).atZone(zone)
        assertEquals(14, nextDate.dayOfMonth)
        assertEquals(9, nextDate.hour)
        assertTrue(TriggerCron.matches("*/15 * * * *", next, zone))
        val daily = TriggerCron.nextDaily("09:00", sunday.toInstant().toEpochMilli(), zone)
        assertEquals(14, java.time.Instant.ofEpochMilli(daily).atZone(zone).dayOfMonth)
    }

    @Test
    fun missedIntervalCount() {
        assertEquals(0, TriggerCron.missedIntervalCount(1000, 1000, 999))
        assertEquals(1, TriggerCron.missedIntervalCount(1000, 1000, 1000))
        assertEquals(5, TriggerCron.missedIntervalCount(1000, 1000, 5500))
    }

    @Test
    fun promptRendering() {
        val prompt = TriggerCrypto.renderPrompt(
            "{route} {kind} {event} {deliveryId} {payload}",
            "github", "github", "push", "d1", "{}", 0,
        )
        assertEquals("github github push d1 {}", prompt)
    }

    @Test
    fun tailscaleAddressDetection() {
        assertTrue(TriggerNetwork.isTailscale("100.64.1.2"))
        assertTrue(TriggerNetwork.isTailscale("100.127.255.255"))
        assertFalse(TriggerNetwork.isTailscale("100.128.0.1"))
        assertFalse(TriggerNetwork.isTailscale("192.168.1.2"))
    }

    @Test
    fun controlProofNextFireIgnoresDisabledAndUnarmed() {
        val config = TriggerConfig(schedules = listOf(
            ScheduleTarget("off", enabled = false, nextFireAtMillis = 1000),
            ScheduleTarget("unarmed", enabled = true, nextFireAtMillis = 0),
            ScheduleTarget("armed", enabled = true, nextFireAtMillis = 5000),
            ScheduleTarget("later", enabled = true, nextFireAtMillis = 9000),
        ))
        assertEquals(5000, TriggerControlServer.nextFireAtMillis(config))
        assertEquals(8766, TriggerControlServer.PORT)
        assertEquals(0, TriggerControlServer.nextFireAtMillis(TriggerConfig()))
    }
}
