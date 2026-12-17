package app.operit.trigger

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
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

    @Test
    fun cronFallBackFiresFirstOccurrenceOnly() {
        val zone = ZoneId.of("America/Chicago")
        // 2026-11-01 fall back: 01:30 happens at UTC-5, then UTC-6.
        val oct31 = java.time.ZonedDateTime.of(2026, 10, 31, 12, 0, 0, 0, zone)
        val first = TriggerCron.nextAfter("30 1 * * *", oct31.toInstant().toEpochMilli(), zone)
        val firstDate = java.time.Instant.ofEpochMilli(first).atZone(zone)
        assertEquals(1, firstDate.dayOfMonth)
        assertEquals(1, firstDate.hour)
        assertEquals(30, firstDate.minute)
        assertEquals(java.time.ZoneOffset.ofHours(-5), firstDate.offset)
        assertTrue(TriggerCron.matches("30 1 * * *", first, zone))
        // The second pass through 01:30 (UTC-6) is not a fire.
        val second = java.time.ZonedDateTime.ofLocal(
            java.time.LocalDateTime.of(2026, 11, 1, 1, 30), zone,
            java.time.ZoneOffset.ofHours(-6),
        )
        assertFalse(TriggerCron.matches("30 1 * * *", second.toInstant().toEpochMilli(), zone))
        val next = TriggerCron.nextAfter("30 1 * * *", first, zone)
        val nextDate = java.time.Instant.ofEpochMilli(next).atZone(zone)
        assertEquals(2, nextDate.dayOfMonth)
        assertEquals(java.time.ZoneOffset.ofHours(-6), nextDate.offset)
        // Daily time follows the same first-occurrence rule.
        val daily = TriggerCron.nextDaily("01:30", first, zone)
        assertEquals(2, java.time.Instant.ofEpochMilli(daily).atZone(zone).dayOfMonth)
    }

    @Test
    fun cronRareAndImpossibleDates() {
        val zone = ZoneId.of("America/Chicago")
        val mar2027 = java.time.ZonedDateTime.of(2027, 3, 1, 0, 0, 0, 0, zone)
        val leap = TriggerCron.nextAfter("0 0 29 2 *", mar2027.toInstant().toEpochMilli(), zone)
        val leapDate = java.time.Instant.ofEpochMilli(leap).atZone(zone)
        assertEquals(2028, leapDate.year)
        assertEquals(2, leapDate.monthValue)
        assertEquals(29, leapDate.dayOfMonth)
        // February 30 never fires and must terminate, not scan forever.
        assertThrows(IllegalArgumentException::class.java) {
            TriggerCron.nextAfter("0 0 30 2 *", mar2027.toInstant().toEpochMilli(), zone)
        }
        // Step larger than the field range is valid: minute 0 only.
        val stepped = TriggerCron.nextAfter(
            "*/100 * * * *",
            java.time.ZonedDateTime.of(2026, 12, 13, 10, 30, 0, 0, zone)
                .toInstant().toEpochMilli(),
            zone,
        )
        assertEquals(0, java.time.Instant.ofEpochMilli(stepped).atZone(zone).minute)
        assertEquals(11, java.time.Instant.ofEpochMilli(stepped).atZone(zone).hour)
    }

    @Test
    fun scheduleClaimIsAtomicAgainstExpectedSlot() {
        val schedule = ScheduleTarget(
            "s", intervalSeconds = 60, nextFireAtMillis = 5000, lastFiredAtMillis = 1000,
        )
        val config = TriggerConfig(enabled = true, schedules = listOf(schedule))
        val (claimedConfig, claimed) = TriggerEngine.claimSchedule(
            config, "s",
            expectedNextFireAtMillis = 5000, expectedLastFiredAtMillis = 1000,
            claimAtMillis = 5000,
        )
        assertEquals(5000L, claimed?.lastFiredAtMillis)
        assertEquals(0L, claimed?.nextFireAtMillis)
        assertEquals(5000, claimedConfig.schedules[0].lastFiredAtMillis)
        // A second claim against the same snapshot loses.
        val (_, second) = TriggerEngine.claimSchedule(
            claimedConfig, "s",
            expectedNextFireAtMillis = 5000, expectedLastFiredAtMillis = 1000,
            claimAtMillis = 5001,
        )
        assertNull(second)
        // A stale expected slot against the original config loses too.
        val (unchanged, stale) = TriggerEngine.claimSchedule(
            config, "s",
            expectedNextFireAtMillis = 9999, expectedLastFiredAtMillis = 1000,
            claimAtMillis = 5000,
        )
        assertNull(stale)
        assertEquals(config, unchanged)
        // Held off by Exit: no claim.
        val (_, exited) = TriggerEngine.claimSchedule(
            config.copy(exited = true), "s",
            expectedNextFireAtMillis = 5000, expectedLastFiredAtMillis = 1000,
            claimAtMillis = 5000,
        )
        assertNull(exited)
        // One-shot claim disables the schedule.
        val oneShot = TriggerConfig(schedules = listOf(
            ScheduleTarget("once", atMillis = 7000, nextFireAtMillis = 7000),
        ))
        val (_, onceClaimed) = TriggerEngine.claimSchedule(
            oneShot, "once",
            expectedNextFireAtMillis = 7000, expectedLastFiredAtMillis = 0,
            claimAtMillis = 7000,
        )
        assertEquals(false, onceClaimed?.enabled)
    }

    @Test
    fun scheduleDeliveryIdIsDeterministicPerSlot() {
        assertEquals(
            "schedule:abc:5000:0",
            TriggerEngine.scheduleDeliveryId("abc", 5000, 0),
        )
        assertEquals(
            TriggerEngine.scheduleDeliveryId("abc", 5000, 1),
            TriggerEngine.scheduleDeliveryId("abc", 5000, 1),
        )
        assertFalse(
            TriggerEngine.scheduleDeliveryId("abc", 5000, 0) ==
                TriggerEngine.scheduleDeliveryId("abc", 6000, 0),
        )
    }

    @Test
    fun onlyOneRetryLoopPerSchedule() {
        val id = "retry-loop-test-${System.nanoTime()}"
        assertTrue(TriggerEngine.tryAcquireRetryLoop(id))
        assertFalse(TriggerEngine.tryAcquireRetryLoop(id))
        TriggerEngine.releaseRetryLoop(id)
        assertTrue(TriggerEngine.tryAcquireRetryLoop(id))
        TriggerEngine.releaseRetryLoop(id)
    }

    @Test
    fun controlPayloadEnablesSomethingOnlyWhenItTurnsSomethingOn() {
        assertFalse(TriggerControlServer.payloadEnablesSomething(JSONObject("{}")))
        assertFalse(TriggerControlServer.payloadEnablesSomething(
            JSONObject("""{"schedules":[{"id":"s","enabled":false}]}"""),
        ))
        assertFalse(TriggerControlServer.payloadEnablesSomething(
            JSONObject("""{"enabled":false,"polls":[{"id":"p","enabled":false}]}"""),
        ))
        assertTrue(TriggerControlServer.payloadEnablesSomething(
            JSONObject("""{"enabled":true}"""),
        ))
        assertTrue(TriggerControlServer.payloadEnablesSomething(
            JSONObject("""{"schedules":[{"id":"s"}]}"""),
        ))
        assertTrue(TriggerControlServer.payloadEnablesSomething(
            JSONObject("""{"routes":[{"id":"r","enabled":true}]}"""),
        ))
        assertTrue(TriggerControlServer.payloadEnablesSomething(
            JSONObject("""{"fcmEnabled":true}"""),
        ))
    }

    @Test
    fun mergeDefinitionsPreservesSecretsAndConcurrentState() {
        val current = TriggerConfig(
            enabled = true, exited = true,
            routes = listOf(TriggerRoute("github", RouteKind.GITHUB, secret = "keep-me")),
            schedules = listOf(ScheduleTarget(
                "s", intervalSeconds = 60, nextFireAtMillis = 5000,
            )),
        )
        val incoming = TriggerConfig(
            routes = listOf(TriggerRoute("github", RouteKind.GITHUB, secret = "planted")),
            schedules = listOf(ScheduleTarget("t", dailyTime = "09:00")),
        )
        val merged = TriggerStore.mergeDefinitions(current, incoming)
        assertEquals("keep-me", merged.routes[0].secret)
        // Existing schedule and the Exit latch survive the merge.
        assertEquals(listOf("s", "t"), merged.schedules.map { it.id })
        assertEquals(5000, merged.schedules[0].nextFireAtMillis)
        assertTrue(merged.exited)
    }

    @Test
    fun disableScheduleClearsNextFireAndKeepsEveryOption() {
        val config = TriggerConfig(
            enabled = true,
            schedules = listOf(
                ScheduleTarget(
                    "muse_dialogue_check", enabled = true, intervalSeconds = 300,
                    promptTemplate = "check", nextFireAtMillis = 9000,
                    missedPolicy = "skip", retryCount = 3,
                ),
                ScheduleTarget("other", enabled = true, dailyTime = "09:00",
                    nextFireAtMillis = 7000),
            ),
        )
        val (disabled, schedule) = TriggerStore.withScheduleEnabled(
            config, "muse_dialogue_check", enabled = false,
        )
        assertEquals(false, schedule?.enabled)
        assertEquals(0L, schedule?.nextFireAtMillis)
        assertEquals(300L, schedule?.intervalSeconds)
        assertEquals("check", schedule?.promptTemplate)
        assertEquals("skip", schedule?.missedPolicy)
        assertEquals(3, schedule?.retryCount)
        // The other schedule is untouched and still armed.
        assertEquals(true, disabled.schedules[1].enabled)
        assertEquals(7000L, disabled.schedules[1].nextFireAtMillis)
        assertEquals(7000L, TriggerControlServer.nextFireAtMillis(disabled))
        // Disabled state survives a config round trip (restart).
        val restored = TriggerConfig.fromJson(disabled.toJson())
        assertEquals(false, restored.schedules[0].enabled)
        assertEquals(0L, restored.schedules[0].nextFireAtMillis)
        // Re-enable keeps options, next-fire re-arms from the engine.
        val (enabled, back) = TriggerStore.withScheduleEnabled(
            disabled, "muse_dialogue_check", enabled = true,
        )
        assertEquals(true, back?.enabled)
        assertEquals(300L, enabled.schedules[0].intervalSeconds)
        // Unknown id changes nothing.
        val (same, missing) = TriggerStore.withScheduleEnabled(
            config, "nope", enabled = false,
        )
        assertEquals(config, same)
        assertEquals(null, missing)
    }

    @Test
    fun deleteScheduleRemovesOnlyThatScheduleAndItsPending() {
        val config = TriggerConfig(
            enabled = true, exited = true,
            schedules = listOf(
                ScheduleTarget("gone", intervalSeconds = 60, nextFireAtMillis = 5000),
                ScheduleTarget("kept", dailyTime = "09:00", nextFireAtMillis = 7000),
            ),
            polls = listOf(PollTarget("p", "https://example.com")),
        )
        val (next, removed) = TriggerStore.withoutSchedule(config, "gone")
        assertTrue(removed)
        assertEquals(listOf("kept"), next.schedules.map { it.id })
        assertEquals(1, next.polls.size)
        assertTrue(next.exited)
        val (same, absent) = TriggerStore.withoutSchedule(next, "gone")
        assertEquals(false, absent)
        assertEquals(next, same)

        fun event(id: String, route: String, kind: String) = TriggerEvent(
            deliveryId = id, routeId = route, kind = kind, event = "fired",
            chatId = "", prompt = "p", payload = "{}", wake = WakeOptions(),
            occurredAtMillis = 1,
        )
        val pending = listOf(
            event("schedule:gone:100:0", "gone", "schedule"),
            event("schedule:kept:100:0", "kept", "schedule"),
            event("route-1", "gone", "github"),
        )
        assertEquals(
            listOf("schedule:kept:100:0", "route-1"),
            TriggerStore.pendingWithoutSchedule(pending, "gone").map { it.deliveryId },
        )
        assertEquals(
            listOf("schedule:kept:100:0", "route-1"),
            TriggerStore.seenWithoutSchedule(
                listOf("schedule:gone:100:0", "schedule:kept:100:0", "route-1"), "gone",
            ),
        )
    }

    @Test
    fun partialScheduleUpdatePreservesUntouchedFields() {
        val config = TriggerConfig(schedules = listOf(ScheduleTarget(
            "s", enabled = true, intervalSeconds = 300, promptTemplate = "keep me",
            chatId = "chat-1", nextFireAtMillis = 9000, missedPolicy = "skip",
            retryCount = 2,
        )))
        val (next, updated) = TriggerStore.withScheduleUpdated(
            config, "s", JSONObject("""{"intervalSeconds":600}"""),
        )
        assertEquals(600L, updated?.intervalSeconds)
        assertEquals("keep me", updated?.promptTemplate)
        assertEquals("chat-1", updated?.chatId)
        assertEquals("skip", updated?.missedPolicy)
        assertEquals(2, updated?.retryCount)
        assertEquals(0L, updated?.nextFireAtMillis)
        assertEquals(true, next.schedules[0].enabled)
        // Disable through update clears next-fire too.
        val (_, off) = TriggerStore.withScheduleUpdated(
            config, "s", JSONObject("""{"enabled":false}"""),
        )
        assertEquals(false, off?.enabled)
        assertEquals(0L, off?.nextFireAtMillis)
        // Invalid values are rejected, unknown id is null.
        assertEquals(null, TriggerStore.withScheduleUpdated(
            config, "nope", JSONObject("{}"),
        ).second)
        for (bad in listOf(
            """{"missedPolicy":"whenever"}""",
            """{"intervalSeconds":-5}""",
            """{"dailyTime":"9pm"}""",
            """{"cron":"not a cron"}""",
            """{"prompt":""}""",
        )) {
            var threw = false
            try {
                TriggerStore.withScheduleUpdated(config, "s", JSONObject(bad))
            } catch (error: IllegalArgumentException) {
                threw = true
            }
            assertTrue("expected rejection for $bad", threw)
        }
    }

    @Test
    fun mergedDisabledScheduleNeverCarriesNextFire() {
        val current = TriggerConfig(schedules = listOf(
            ScheduleTarget("s", intervalSeconds = 60, nextFireAtMillis = 5000),
        ))
        val incoming = TriggerConfig(schedules = listOf(
            ScheduleTarget("s", enabled = false, intervalSeconds = 60,
                nextFireAtMillis = 9000),
        ))
        val merged = TriggerStore.mergeDefinitions(current, incoming)
        assertEquals(false, merged.schedules[0].enabled)
        assertEquals(0L, merged.schedules[0].nextFireAtMillis)
        assertEquals(0L, TriggerControlServer.nextFireAtMillis(merged))
    }

    @Test
    fun scheduleIdPercentDecodingKeepsPlus() {
        assertEquals("muse_dialogue_check",
            TriggerControlServer.percentDecode("muse_dialogue_check"))
        assertEquals("scheduler:abc", TriggerControlServer.percentDecode("scheduler%3Aabc"))
        assertEquals("a+b", TriggerControlServer.percentDecode("a+b"))
        assertEquals("a b", TriggerControlServer.percentDecode("a%20b"))
        assertEquals("100%", TriggerControlServer.percentDecode("100%"))
    }
}

class TriggerSecureDefaultsTest {
    @Test
    fun defaultsAreLoopbackTokenAndRoutesOff() {
        val config = TriggerConfig()
        assertEquals(BindMode.LOOPBACK, config.bindMode)
        assertTrue(config.routes.isNotEmpty())
        assertTrue(config.routes.none { it.enabled })
        val secured = TriggerStore.secureDefaults(config)
        assertTrue(secured.globalToken.length >= 16)
        assertEquals(1, secured.secureDefaultsVersion)
    }

    @Test
    fun legacyExposedConfigMigratesOnceAndPreservesLaterChoices() {
        val legacy = TriggerConfig(
            enabled = true, bindMode = BindMode.ALL, globalToken = "",
            routes = listOf(TriggerRoute("generic", enabled = true)),
            secureDefaultsVersion = 0,
        )
        val migrated = TriggerStore.secureDefaults(legacy)
        assertEquals(BindMode.LOOPBACK, migrated.bindMode)
        assertTrue(migrated.globalToken.length >= 16)
        assertTrue(migrated.routes.none { it.enabled })
        val chosen = migrated.copy(
            bindMode = BindMode.TAILSCALE,
            routes = migrated.routes.map { it.copy(enabled = true) },
        )
        assertEquals(chosen, TriggerStore.secureDefaults(chosen))
    }
}

class TriggerAckAndBackoffTest {
    private fun event(id: String) = TriggerEvent(
        deliveryId = id, routeId = "muse_dialogue_check", kind = "schedule",
        event = "fired", chatId = "", prompt = "p", payload = "{}",
        wake = WakeOptions(), occurredAtMillis = 1L,
    )

    @Test
    fun ackRemovesOnlyNamedDeliveries() {
        val pending = listOf(event("a"), event("b"), event("c"))
        val (kept, removed) = TriggerStore.pendingWithoutIds(pending, listOf("b"))
        assertEquals(1, removed)
        assertEquals(listOf("a", "c"), kept.map { it.deliveryId })
    }

    @Test
    fun ackIsIdempotentForUnknownAndRepeatIds() {
        val pending = listOf(event("a"))
        val (keptUnknown, removedUnknown) =
            TriggerStore.pendingWithoutIds(pending, listOf("missing"))
        assertEquals(0, removedUnknown)
        assertEquals(pending, keptUnknown)
        val (keptOnce, removedOnce) =
            TriggerStore.pendingWithoutIds(pending, listOf("a"))
        assertEquals(1, removedOnce)
        val (keptTwice, removedTwice) =
            TriggerStore.pendingWithoutIds(keptOnce, listOf("a"))
        assertEquals(0, removedTwice)
        assertTrue(keptTwice.isEmpty())
        val (keptEmpty, removedEmpty) =
            TriggerStore.pendingWithoutIds(pending, emptyList())
        assertEquals(0, removedEmpty)
        assertEquals(pending, keptEmpty)
    }

    @Test
    fun ackBodyShapesParse() {
        assertEquals(listOf("x"),
            TriggerControlServer.parseAckIds("""{"deliveryId":"x"}"""))
        assertEquals(listOf("x", "y"),
            TriggerControlServer.parseAckIds("""{"deliveryIds":["x","y","x",""]}"""))
        assertEquals(listOf("x"),
            TriggerControlServer.parseAckIds("""{"ids":["x"]}"""))
        assertEquals(listOf("x", "y"),
            TriggerControlServer.parseAckIds("""["x","y"]"""))
        assertEquals(emptyList<String>(),
            TriggerControlServer.parseAckIds("""{"deliveryIds":[]}"""))
    }

    @Test
    fun ackBodyInvalidThrows() {
        assertThrows(IllegalArgumentException::class.java) {
            TriggerControlServer.parseAckIds("")
        }
        assertThrows(IllegalArgumentException::class.java) {
            TriggerControlServer.parseAckIds("not json")
        }
        assertThrows(IllegalArgumentException::class.java) {
            TriggerControlServer.parseAckIds("[broken")
        }
    }

    @Test
    fun retryDelayDoublesToCap() {
        assertEquals(60L, TriggerEngine.retryDelaySeconds(60, 1))
        assertEquals(120L, TriggerEngine.retryDelaySeconds(60, 2))
        assertEquals(240L, TriggerEngine.retryDelaySeconds(60, 3))
        assertEquals(480L, TriggerEngine.retryDelaySeconds(60, 4))
        assertEquals(900L, TriggerEngine.retryDelaySeconds(60, 5))
        assertEquals(900L, TriggerEngine.retryDelaySeconds(60, 20))
        // Base below the floor is raised, base above the cap is kept.
        assertEquals(5L, TriggerEngine.retryDelaySeconds(1, 1))
        assertEquals(1800L, TriggerEngine.retryDelaySeconds(1800, 3))
    }

    @Test
    fun replayIntervalDoublesToCap() {
        assertEquals(60_000L, TriggerEngine.replayIntervalMs(0))
        assertEquals(120_000L, TriggerEngine.replayIntervalMs(1))
        assertEquals(240_000L, TriggerEngine.replayIntervalMs(2))
        assertEquals(900_000L, TriggerEngine.replayIntervalMs(4))
        assertEquals(900_000L, TriggerEngine.replayIntervalMs(30))
    }
}
