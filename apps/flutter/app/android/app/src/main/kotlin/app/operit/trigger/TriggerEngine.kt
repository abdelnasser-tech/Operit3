package app.operit.trigger

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import app.operit.AndroidCoreRuntime
import app.operit.AndroidHostEventScheduler
import app.operit.OperitCoreService
import app.operit.R
import app.operit.voice.VoiceFloatingWindowLauncher
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

object TriggerNetwork {
    /** Interface name to IPv4 address, including LAN and Tailscale 100.64.0.0/10. */
    fun addresses(): List<Pair<String, String>> {
        val out = mutableListOf<Pair<String, String>>()
        runCatching {
            for (iface in NetworkInterface.getNetworkInterfaces()) {
                if (!iface.isUp || iface.isLoopback) continue
                for (address in iface.inetAddresses) {
                    if (address is Inet4Address && !address.isLoopbackAddress) {
                        out.add(iface.name to (address.hostAddress ?: continue))
                    }
                }
            }
        }
        return out
    }

    fun isTailscale(address: String): Boolean {
        val parts = address.split(".").mapNotNull { it.toIntOrNull() }
        return parts.size == 4 && parts[0] == 100 && parts[1] in 64..127
    }

    fun bindAddress(mode: BindMode): String? = when (mode) {
        BindMode.LOOPBACK -> "127.0.0.1"
        BindMode.ALL -> null
        BindMode.TAILSCALE -> addresses().firstOrNull { isTailscale(it.second) }?.second
        BindMode.LAN -> addresses().firstOrNull { !isTailscale(it.second) }?.second
    }
}

/**
 * Single-instance native trigger engine. One process-wide lock, unique
 * WorkManager work and stable alarm PendingIntents make boot, keeper, manual
 * and worker starts converge on one server, one poll loop and one schedule
 * set. This replaces any root watcher, keeper row or service.d hook.
 */
object TriggerEngine {
    private const val TAG = "TriggerEngine"
    private val running = AtomicBoolean(false)
    private val executor = Executors.newCachedThreadPool { runnable ->
        Thread(runnable, "operit-trigger").apply { isDaemon = true }
    }
    @Volatile private var server: WebhookServer? = null
    @Volatile private var ntfyThreads: List<Thread> = emptyList()
    @Volatile private var generation = 0L

    fun isRunning(): Boolean = running.get()

    /**
     * Starts everything enabled. Safe from boot, package replaced, worker,
     * settings and app open. Returns false when disabled or after Exit.
     */
    fun ensureStarted(context: Context, source: String): Boolean {
        val appContext = context.applicationContext
        TriggerStore.importDefinitions(appContext)
        TriggerStore.importAcks(appContext)
        val config = TriggerStore.load(appContext)
        if (config.exited) {
            Log.i(TAG, "not starting source=$source reason=exited")
            return false
        }
        val hasWork = config.enabled || config.schedules.any { it.enabled } ||
            config.polls.any { it.enabled && it.intervalSeconds > 0 } ||
            config.ntfy.any { it.enabled && it.topic.isNotBlank() }
        if (!hasWork) {
            Log.i(TAG, "not starting source=$source reason=nothing_enabled")
            return false
        }
        // Schedules and polls must fire with the process dead, so alarms and
        // unique work are armed even before the foreground service starts.
        armAll(appContext, config)
        TriggerWorker.enqueueUnique(appContext)
        if (!running.compareAndSet(false, true)) {
            Log.i(TAG, "already running source=$source single_instance=true")
            replayPending(appContext)
            return true
        }
        generation++
        val gen = generation
        Log.i(TAG, "starting source=$source generation=$gen")
        if (config.enabled) {
            runCatching {
                server = WebhookServer(appContext).also { it.start(config) }
            }.onFailure {
                Log.e(TAG, "webhook server failed to start port=${config.port}", it)
                TriggerStore.log(appContext, "-", "webhook", "server", "-", "failed",
                    it.message ?: it.javaClass.simpleName)
            }
        }
        ntfyThreads = config.ntfy.filter { it.enabled && it.topic.isNotBlank() }.map { sub ->
            Thread({ ntfyLoop(appContext, sub, gen) }, "operit-ntfy-${sub.id}")
                .apply { isDaemon = true; start() }
        }
        executor.execute { pollLoop(appContext, gen) }
        executor.execute { replayLoop(appContext, gen) }
        catchUpMissed(appContext, config)
        replayPending(appContext)
        TriggerStore.writeStatus(appContext)
        return true
    }

    fun stop(context: Context, reason: String) {
        generation++
        running.set(false)
        runCatching { server?.stop() }
        server = null
        ntfyThreads.forEach { it.interrupt() }
        ntfyThreads = emptyList()
        Log.i(TAG, "stopped reason=$reason")
        TriggerStore.log(context, "-", "engine", "stop", "-", "stopped", reason)
    }

    /** Notification Exit: persist exited, cancel alarms and work, stop server. */
    fun onExit(context: Context) {
        val appContext = context.applicationContext
        val config = TriggerStore.load(appContext)
        for (schedule in config.schedules) cancelScheduleAlarm(appContext, schedule.id)
        for (poll in config.polls) cancelPollAlarm(appContext, poll.id)
        TriggerWorker.cancel(appContext)
        TriggerStore.update(appContext) { it.copy(exited = true) }
        stop(appContext, "exit")
        runCatching { appContext.stopService(Intent(appContext, TriggerService::class.java)) }
    }

    /** Clears the Exit latch. Called only from an explicit user open or enable. */
    fun clearExited(context: Context) {
        if (TriggerStore.load(context).exited) {
            TriggerStore.update(context) { it.copy(exited = false) }
        }
    }

    fun restart(context: Context, source: String) {
        stop(context, "restart:$source")
        ensureStarted(context, source)
        TriggerService.start(context)
    }

    /**
     * Accepts one event durably, starts the Core foreground service and emits
     * it to the agent runtime without opening chat. The ToolPkg creates or
     * reuses a chat and sends the prompt with tools. Unacknowledged events
     * replay until the ToolPkg acks them, so a cold runtime loses nothing.
     */
    fun dispatch(context: Context, event: TriggerEvent): Boolean {
        val appContext = context.applicationContext
        if (TriggerStore.load(appContext).exited) {
            TriggerStore.log(appContext, event.routeId, event.kind, event.event,
                event.deliveryId, "dropped_exited")
            return false
        }
        if (!TriggerStore.enqueue(appContext, event)) {
            TriggerStore.log(appContext, event.routeId, event.kind, event.event,
                event.deliveryId, "duplicate")
            return false
        }
        TriggerStore.log(appContext, event.routeId, event.kind, event.event,
            event.deliveryId, "accepted")
        deliver(appContext, event)
        if (event.wake.notify) notify(appContext, event)
        if (event.wake.floating) {
            runCatching { VoiceFloatingWindowLauncher.open(appContext, wakeLaunched = false) }
                .onFailure { Log.w(TAG, "floating wake failed", it) }
        }
        if (event.wake.openApp) {
            appContext.packageManager.getLaunchIntentForPackage(appContext.packageName)
                ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                ?.let { runCatching { appContext.startActivity(it) } }
        }
        return true
    }

    fun makeEvent(
        routeId: String, kind: String, event: String, chatId: String,
        template: String, payload: String, wake: WakeOptions,
        deliveryId: String = UUID.randomUUID().toString(),
    ): TriggerEvent {
        val now = System.currentTimeMillis()
        val capped = payload.take(MAX_PAYLOAD_CHARS)
        return TriggerEvent(
            deliveryId = deliveryId, routeId = routeId, kind = kind, event = event,
            chatId = chatId,
            prompt = TriggerCrypto.renderPrompt(template, routeId, kind, event, deliveryId, capped, now),
            payload = capped, wake = wake, occurredAtMillis = now,
        )
    }

    private fun deliver(context: Context, event: TriggerEvent) {
        runCatching { OperitCoreService.start(context) }
            .onFailure { Log.w(TAG, "core service start failed, event stays queued", it) }
        val runtimeEvent = JSONObject()
            .put("domain", "host")
            .put("source", "external.trigger")
            .put("topic", "external.trigger.received")
            .put("platform", "android")
            .put("payload", JSONObject()
                .put("deliveryId", event.deliveryId)
                .put("routeId", event.routeId)
                .put("kind", event.kind)
                .put("event", event.event)
                .put("chatId", event.chatId)
                .put("prompt", event.prompt)
                .put("payload", event.payload)
                .put("notifyReply", event.wake.notifyReply))
            .put("occurredAtMillis", event.occurredAtMillis)
        runCatching { AndroidCoreRuntime.get(context).emitRuntimeEvent(runtimeEvent) }
            .onFailure { Log.w(TAG, "runtime emit failed, event stays queued", it) }
    }

    fun replayPending(context: Context) {
        TriggerStore.importAcks(context)
        for (event in TriggerStore.pending(context)) deliver(context, event)
    }

    private fun replayLoop(context: Context, gen: Long) {
        while (running.get() && gen == generation) {
            runCatching {
                Thread.sleep(REPLAY_INTERVAL_MS)
                if (TriggerStore.pending(context).isNotEmpty()) replayPending(context)
                TriggerStore.importDefinitions(context)
            }.onFailure { if (it is InterruptedException) return }
        }
    }

    // ---- schedules -------------------------------------------------------

    fun armAll(context: Context, config: TriggerConfig) {
        for (schedule in config.schedules) armSchedule(context, schedule)
        for (poll in config.polls) armPoll(context, poll)
        // Host event interval and timer alarms also die at reboot. Re-arm them
        // from their persisted state so workflow clocks survive reboot too.
        runCatching { AndroidHostEventScheduler.restoreAll(context) }
            .onFailure { Log.w(TAG, "host event schedule restore failed", it) }
    }

    fun nextFire(schedule: ScheduleTarget, afterMillis: Long): Long? {
        if (!schedule.enabled) return null
        return when {
            schedule.cron.isNotBlank() ->
                runCatching { TriggerCron.nextAfter(schedule.cron, afterMillis) }.getOrNull()
            schedule.dailyTime.isNotBlank() ->
                runCatching { TriggerCron.nextDaily(schedule.dailyTime, afterMillis) }.getOrNull()
            schedule.intervalSeconds > 0 -> {
                val intervalMs = schedule.intervalSeconds * 1000
                val anchor = when {
                    schedule.nextFireAtMillis > 0 -> schedule.nextFireAtMillis
                    schedule.lastFiredAtMillis > 0 -> schedule.lastFiredAtMillis + intervalMs
                    else -> afterMillis + intervalMs
                }
                if (anchor > afterMillis) anchor
                else anchor + ((afterMillis - anchor) / intervalMs + 1) * intervalMs
            }
            schedule.atMillis > 0 -> schedule.atMillis.takeIf { it > afterMillis }
            else -> null
        }
    }

    fun armSchedule(context: Context, schedule: ScheduleTarget) {
        if (!schedule.enabled) {
            cancelScheduleAlarm(context, schedule.id)
            return
        }
        val now = System.currentTimeMillis()
        val next = nextFire(schedule, now) ?: run {
            cancelScheduleAlarm(context, schedule.id)
            return
        }
        if (next != schedule.nextFireAtMillis) {
            TriggerStore.update(context) { config ->
                config.copy(schedules = config.schedules.map {
                    if (it.id == schedule.id) it.copy(nextFireAtMillis = next) else it
                })
            }
        }
        setAlarm(context, next, schedule.exact, schedulePendingIntent(context, schedule.id))
        Log.i(TAG, "schedule armed id=${schedule.id} next=$next exact=${schedule.exact} " +
            "exactAllowed=${canExact(context)}")
    }

    /** Fired by alarm, worker or boot catch-up. Agent execution, not a notification. */
    fun fireSchedule(context: Context, scheduleId: String, missedCount: Long = 0, force: Boolean = false) {
        val appContext = context.applicationContext
        val config = TriggerStore.load(appContext)
        if (config.exited) return
        val schedule = config.schedules.firstOrNull { it.id == scheduleId } ?: return
        if (!schedule.enabled) return
        val now = System.currentTimeMillis()
        // Catch-up during ensureStarted may already have fired this slot and
        // advanced it. The alarm receiver then lands here with a future
        // next slot and must not fire again. Run now passes force.
        if (!force && missedCount == 0L && schedule.nextFireAtMillis > now + 2000) {
            Log.i(TAG, "schedule fire skipped, already advanced id=$scheduleId")
            return
        }
        val fires = when (schedule.missedPolicy) {
            "skip" -> if (missedCount > 1) 0 else 1
            "catch_up_all" -> minOf(
                maxOf(missedCount, 1), schedule.maxCatchUp.coerceAtLeast(1).toLong(),
            ).toInt()
            else -> 1
        }
        // Persist the next slot before dispatch: no slot fires twice, and a
        // process death mid-dispatch still leaves the next alarm armed.
        val advanced = schedule.copy(
            lastFiredAtMillis = now,
            nextFireAtMillis = 0,
            enabled = if (schedule.atMillis > 0 && schedule.intervalSeconds == 0L &&
                schedule.dailyTime.isBlank() && schedule.cron.isBlank()
            ) false else schedule.enabled,
        )
        TriggerStore.update(appContext) { cfg ->
            cfg.copy(schedules = cfg.schedules.map { if (it.id == scheduleId) advanced else it })
        }
        if (advanced.enabled) armSchedule(appContext, advanced)
        repeat(fires) { index ->
            val payload = JSONObject()
                .put("scheduleId", schedule.id)
                .put("missedCount", missedCount)
                .put("catchUpIndex", index)
                .put("firedAtMillis", now)
                .toString()
            dispatch(appContext, makeEvent(
                routeId = schedule.id, kind = "schedule", event = "fired",
                chatId = schedule.chatId, template = schedule.promptTemplate,
                payload = payload, wake = schedule.wake,
                deliveryId = "schedule:${schedule.id}:$now:$index",
            ))
        }
        if (fires == 0) {
            TriggerStore.log(appContext, schedule.id, "schedule", "missed", "-",
                "skipped", "missed=$missedCount policy=skip")
        }
        scheduleRetryCheck(appContext, schedule)
    }

    /**
     * Retry unacknowledged schedule deliveries. retryCount 0 means retry
     * until acknowledged, bounded by the pending queue cap.
     */
    private fun scheduleRetryCheck(context: Context, schedule: ScheduleTarget) {
        val delayMs = schedule.retryDelaySeconds.coerceAtLeast(5) * 1000
        executor.execute {
            var attempt = 0
            while (running.get()) {
                Thread.sleep(delayMs)
                TriggerStore.importAcks(context)
                val pending = TriggerStore.pending(context)
                    .filter { it.routeId == schedule.id && it.kind == "schedule" }
                if (pending.isEmpty()) return@execute
                attempt++
                if (schedule.retryCount > 0 && attempt > schedule.retryCount) {
                    TriggerStore.log(context, schedule.id, "schedule", "retry", "-",
                        "retry_exhausted", "attempts=$attempt")
                    return@execute
                }
                Log.i(TAG, "schedule retry id=${schedule.id} attempt=$attempt pending=${pending.size}")
                pending.forEach { deliver(context, it) }
            }
        }
    }

    /** After reboot or force-stop, fire or skip missed slots per policy. */
    fun catchUpMissed(context: Context, config: TriggerConfig) {
        val now = System.currentTimeMillis()
        for (schedule in config.schedules) {
            if (!schedule.enabled) continue
            val dueAt = schedule.nextFireAtMillis
            if (dueAt in 1..now) {
                val missed = if (schedule.intervalSeconds > 0) {
                    TriggerCron.missedIntervalCount(dueAt, schedule.intervalSeconds * 1000, now)
                } else 1L
                Log.i(TAG, "schedule catch-up id=${schedule.id} missed=$missed policy=${schedule.missedPolicy}")
                fireSchedule(context, schedule.id, missedCount = missed)
            }
        }
        for (poll in config.polls) {
            if (poll.enabled && poll.intervalSeconds > 0 && poll.nextPollAtMillis in 1..now) {
                executor.execute { pollOnce(context, poll.id, force = true) }
            }
        }
    }

    // ---- polling fallback --------------------------------------------------

    private fun pollLoop(context: Context, gen: Long) {
        while (running.get() && gen == generation) {
            runCatching {
                val config = TriggerStore.load(context)
                val now = System.currentTimeMillis()
                for (poll in config.polls) {
                    if (poll.enabled && poll.intervalSeconds > 0 &&
                        poll.nextPollAtMillis <= now
                    ) {
                        pollOnce(context, poll.id)
                    }
                }
                Thread.sleep(POLL_TICK_MS)
            }.onFailure {
                if (it is InterruptedException) return
                Log.w(TAG, "poll loop error", it)
                Thread.sleep(POLL_TICK_MS)
            }
        }
    }

    /**
     * One conditional request. ETag and Last-Modified make an unchanged
     * target a 304 with no body and no agent wake. Failures back off
     * exponentially. Auth headers are sent, never logged.
     */
    fun pollOnce(context: Context, pollId: String, force: Boolean = false): Boolean {
        val appContext = context.applicationContext
        val config = TriggerStore.load(appContext)
        if (config.exited) return false
        val poll = config.polls.firstOrNull { it.id == pollId } ?: return false
        if (!poll.enabled || poll.intervalSeconds <= 0) return false
        if (!force && poll.nextPollAtMillis > System.currentTimeMillis() + 2000) {
            return false
        }
        var status = 0
        var changed = false
        var body = ""
        var newEtag = poll.etag
        var newLastModified = poll.lastModified
        try {
            val connection = URL(poll.url).openConnection() as HttpURLConnection
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            connection.instanceFollowRedirects = true
            connection.setRequestProperty("User-Agent", "Operit3-BackgroundTriggers")
            connection.setRequestProperty("Accept", "application/json, text/plain, */*")
            if (poll.etag.isNotBlank()) connection.setRequestProperty("If-None-Match", poll.etag)
            if (poll.lastModified.isNotBlank()) {
                connection.setRequestProperty("If-Modified-Since", poll.lastModified)
            }
            if (poll.authHeader.isNotBlank()) {
                connection.setRequestProperty("Authorization", poll.authHeader)
            }
            runCatching {
                val headers = JSONObject(poll.headersJson)
                for (key in headers.keys()) {
                    connection.setRequestProperty(key, headers.optString(key))
                }
            }
            status = connection.responseCode
            newEtag = connection.getHeaderField("ETag") ?: poll.etag
            newLastModified = connection.getHeaderField("Last-Modified") ?: poll.lastModified
            if (status == HttpURLConnection.HTTP_NOT_MODIFIED) {
                changed = false
            } else if (status in 200..299) {
                body = connection.inputStream.bufferedReader().use { it.readText() }
                val probe = if (poll.jsonPath.isNotBlank()) jsonPath(body, poll.jsonPath) else body
                val hash = TriggerCrypto.sha256Hex(probe.toByteArray(Charsets.UTF_8))
                changed = poll.bodyHash.isNotEmpty() && hash != poll.bodyHash
                val firstSeen = poll.bodyHash.isEmpty()
                updatePoll(appContext, pollId) {
                    it.copy(etag = newEtag, lastModified = newLastModified, bodyHash = hash)
                }
                if (firstSeen) {
                    TriggerStore.log(appContext, poll.id, "poll", "baseline", "-",
                        "baseline", "status=$status")
                }
            } else {
                throw IllegalStateException("HTTP $status")
            }
            connection.disconnect()
            val next = System.currentTimeMillis() + poll.intervalSeconds.coerceAtLeast(5) * 1000
            updatePoll(appContext, pollId) {
                it.copy(failures = 0, lastStatus = status, nextPollAtMillis = next)
            }
            armPoll(appContext, TriggerStore.load(appContext).polls.first { it.id == pollId })
            TriggerStore.log(appContext, poll.id, "poll", "check", "-",
                if (changed) "changed" else "unchanged", "status=$status")
        } catch (error: Exception) {
            val failures = poll.failures + 1
            val backoff = TriggerCrypto.backoffSeconds(
                poll.backoffBaseSeconds, poll.backoffMaxSeconds, failures,
            )
            val next = System.currentTimeMillis() +
                maxOf(poll.intervalSeconds, backoff).coerceAtLeast(5) * 1000
            updatePoll(appContext, pollId) {
                it.copy(failures = failures, lastStatus = status, nextPollAtMillis = next)
            }
            armPoll(appContext, TriggerStore.load(appContext).polls.first { it.id == pollId })
            // Host only. The URL may carry a query token and is never logged.
            val host = runCatching { URL(poll.url).host }.getOrDefault("unknown")
            TriggerStore.log(appContext, poll.id, "poll", "check", "-", "failed",
                "host=$host status=$status failures=$failures backoffSeconds=$backoff")
            return false
        }
        if (changed) {
            dispatch(appContext, makeEvent(
                routeId = poll.id, kind = "poll", event = "changed",
                chatId = poll.chatId, template = poll.promptTemplate,
                payload = body, wake = poll.wake,
            ))
        }
        return changed
    }

    private fun jsonPath(body: String, path: String): String {
        var current: Any = runCatching { JSONObject(body) }.getOrElse {
            runCatching { JSONArray(body) }.getOrElse { return body }
        }
        for (part in path.trim().trimStart('$').trimStart('.').split(".")) {
            if (part.isBlank()) continue
            current = when (current) {
                is JSONObject -> current.opt(part) ?: return ""
                is JSONArray -> current.opt(part.toIntOrNull() ?: return "") ?: return ""
                else -> return current.toString()
            }
        }
        return current.toString()
    }

    private fun updatePoll(context: Context, pollId: String, change: (PollTarget) -> PollTarget) {
        TriggerStore.update(context) { config ->
            config.copy(polls = config.polls.map { if (it.id == pollId) change(it) else it })
        }
    }

    fun armPoll(context: Context, poll: PollTarget) {
        if (!poll.enabled || poll.intervalSeconds <= 0) {
            cancelPollAlarm(context, poll.id)
            return
        }
        val next = if (poll.nextPollAtMillis > System.currentTimeMillis()) {
            poll.nextPollAtMillis
        } else {
            System.currentTimeMillis() + poll.intervalSeconds.coerceAtLeast(5) * 1000
        }
        // Inexact allow-while-idle is enough for a poll wake. The foreground
        // service loop handles sub-minute intervals while it is alive, and
        // WorkManager re-arms after reboot or process death.
        setAlarm(context, next, exact = false, pollPendingIntent(context, poll.id))
    }

    // ---- ntfy push stream ----------------------------------------------------

    private fun ntfyLoop(context: Context, sub: NtfySubscription, gen: Long) {
        var failures = 0
        while (running.get() && gen == generation && !Thread.currentThread().isInterrupted) {
            try {
                val base = sub.server.trimEnd('/')
                val connection = URL("$base/${sub.topic}/json").openConnection() as HttpURLConnection
                connection.connectTimeout = 15_000
                connection.readTimeout = 0
                if (sub.token.isNotBlank()) {
                    connection.setRequestProperty("Authorization", "Bearer ${sub.token}")
                }
                val status = connection.responseCode
                if (status !in 200..299) throw IllegalStateException("HTTP $status")
                failures = 0
                TriggerStore.log(context, sub.id, "ntfy", "subscribe", "-", "connected",
                    "topic=${sub.topic}")
                connection.inputStream.bufferedReader().useLines { lines ->
                    for (line in lines) {
                        if (!running.get() || gen != generation) break
                        if (line.isBlank()) continue
                        val message = runCatching { JSONObject(line) }.getOrNull() ?: continue
                        if (message.optString("event") != "message") continue
                        dispatch(context, makeEvent(
                            routeId = sub.id, kind = "ntfy", event = "message",
                            chatId = sub.chatId, template = sub.promptTemplate,
                            payload = line, wake = sub.wake,
                            deliveryId = "ntfy:${sub.id}:${message.optString("id", UUID.randomUUID().toString())}",
                        ))
                    }
                }
                connection.disconnect()
            } catch (error: Exception) {
                if (!running.get() || gen != generation) return
                failures++
                val backoff = TriggerCrypto.backoffSeconds(5, 600, failures)
                TriggerStore.log(context, sub.id, "ntfy", "subscribe", "-", "reconnecting",
                    "failures=$failures backoffSeconds=$backoff")
                runCatching { Thread.sleep(backoff * 1000) }
            }
        }
    }

    // ---- alarms and notification --------------------------------------------

    fun canExact(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        return alarmManager.canScheduleExactAlarms() || isBatteryExempt(context)
    }

    fun isBatteryExempt(context: Context): Boolean {
        val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        return power.isIgnoringBatteryOptimizations(context.packageName)
    }

    private fun setAlarm(context: Context, atMillis: Long, exact: Boolean, pending: PendingIntent) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        try {
            if (exact && canExact(context)) {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending)
            } else {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending)
            }
        } catch (error: SecurityException) {
            Log.w(TAG, "exact alarm denied, falling back to inexact", error)
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending)
        }
    }

    private fun schedulePendingIntent(context: Context, id: String): PendingIntent {
        val intent = Intent(context, TriggerAlarmReceiver::class.java)
            .setAction(TriggerAlarmReceiver.ACTION_SCHEDULE)
            .setData(Uri.parse("operit-trigger://schedule/${Uri.encode(id)}"))
            .putExtra(TriggerAlarmReceiver.EXTRA_ID, id)
        return PendingIntent.getBroadcast(
            context, id.hashCode(), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun pollPendingIntent(context: Context, id: String): PendingIntent {
        val intent = Intent(context, TriggerAlarmReceiver::class.java)
            .setAction(TriggerAlarmReceiver.ACTION_POLL)
            .setData(Uri.parse("operit-trigger://poll/${Uri.encode(id)}"))
            .putExtra(TriggerAlarmReceiver.EXTRA_ID, id)
        return PendingIntent.getBroadcast(
            context, id.hashCode() xor 0x5eed, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    fun cancelScheduleAlarm(context: Context, id: String) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarmManager.cancel(schedulePendingIntent(context, id))
    }

    fun cancelPollAlarm(context: Context, id: String) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarmManager.cancel(pollPendingIntent(context, id))
    }

    private fun notify(context: Context, event: TriggerEvent) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Background triggers",
                    NotificationManager.IMPORTANCE_DEFAULT),
            )
        }
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val pending = open?.let {
            PendingIntent.getActivity(
                context, event.deliveryId.hashCode(), it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_operit)
            .setContentTitle("Operit 3 trigger: ${event.routeId}")
            .setContentText("${event.kind} ${event.event} is running in the background")
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        runCatching { manager.notify(event.deliveryId.hashCode(), notification) }
    }

    private const val CHANNEL_ID = "operit_background_triggers"
    private const val MAX_PAYLOAD_CHARS = 64 * 1024
    private const val POLL_TICK_MS = 5_000L
    private const val REPLAY_INTERVAL_MS = 60_000L
}
