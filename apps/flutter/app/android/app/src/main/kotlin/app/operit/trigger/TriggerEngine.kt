package app.operit.trigger

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.FileObserver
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
import java.util.concurrent.ConcurrentHashMap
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
    @Volatile private var watchdogArmedAtMillis = 0L
    @Volatile private var networkValidated = false
    @Volatile private var connectivityCallback: ConnectivityManager.NetworkCallback? = null
    private val pollsInFlight = ConcurrentHashMap.newKeySet<String>()

    // Schedule ids with a live retry loop. One loop per schedule:
    // every fire used to spawn another loop, so a frequently firing
    // schedule accumulated loops all redelivering the same pending
    // events. A running loop re-reads pending each pass, so it picks
    // up deliveries from later fires without a second loop.
    private val retryLoopsInFlight = ConcurrentHashMap.newKeySet<String>()
    @Volatile private var importObserver: FileObserver? = null

    // Replay backoff state: consecutive replay passes that saw the
    // same unacked pending set. The replay interval doubles per
    // pass up to REPLAY_MAX_INTERVAL_MS instead of redelivering at
    // full rate forever when acks never land, and resets as soon
    // as the pending set changes or drains.
    @Volatile private var replayPassesUnchanged = 0
    @Volatile private var replayLastPendingIds: Set<String> = emptySet()

    /** Current replay interval in seconds, for status. */
    fun replayBackoffSeconds(): Long =
        replayIntervalMs(replayPassesUnchanged) / 1000

    /**
     * Replay interval after [unchangedPasses] passes over the same
     * unacked set: 60s doubling to a 15 minute cap.
     */
    internal fun replayIntervalMs(unchangedPasses: Int): Long {
        var interval = REPLAY_INTERVAL_MS
        repeat(unchangedPasses.coerceAtLeast(0)) {
            interval = minOf(interval * 2, REPLAY_MAX_INTERVAL_MS)
        }
        return interval
    }

    /**
     * Schedule retry delay for redelivery [attempt] (1-based):
     * the configured base doubling per attempt to a 15 minute cap,
     * so an unacked schedule delivery backs off instead of
     * replaying at the base rate until acked.
     */
    internal fun retryDelaySeconds(baseSeconds: Long, attempt: Int): Long {
        val base = baseSeconds.coerceAtLeast(5)
        return TriggerCrypto.backoffSeconds(
            base, maxOf(base, RETRY_MAX_DELAY_SECONDS), attempt.coerceAtLeast(1),
        )
    }

    /**
     * Watch import.json directly. The agent terminal that writes it may
     * run in proot where `am broadcast` never reaches Android, and the
     * Flutter Scheduler panel does not recreate MainActivity, so the
     * broadcast and settings-open paths both missed on Dec 14, 2026
     * (reply 17: import regenerated, enabled:false, zero alarms).
     * A file event in our own external dir is the reliable signal.
     */
    private fun watchImportFile(context: Context) {
        if (importObserver != null) return
        runCatching {
            val dir = TriggerStore.externalDir(context)
            val observer = object : FileObserver(
                dir, CLOSE_WRITE or MOVED_TO or CREATE,
            ) {
                override fun onEvent(event: Int, path: String?) {
                    if (path != "import.json") return
                    executor.execute {
                        runCatching {
                            Log.i(TAG, "import.json event=$event, consuming")
                            if (ensureStarted(context, "import_file_observer")) {
                                TriggerService.start(context)
                            }
                            TriggerStore.writeStatus(context)
                        }.onFailure { Log.w(TAG, "import observer failed", it) }
                    }
                }
            }
            observer.startWatching()
            importObserver = observer
            Log.i(TAG, "watching import.json in ${dir.absolutePath}")
        }.onFailure { Log.w(TAG, "import observer start failed", it) }
    }

    fun isRunning(): Boolean = running.get()

    fun isServerListening(): Boolean = server?.isListening() == true

    fun isWatchdogArmed(): Boolean = watchdogArmedAtMillis > 0

    fun isNetworkValidated(): Boolean = networkValidated

    /**
     * Starts everything enabled. Safe from boot, package replaced, worker,
     * settings and app open. Returns false when disabled or after Exit.
     */
    fun ensureStarted(context: Context, source: String): Boolean {
        val appContext = context.applicationContext
        if (!TriggerStore.isUserUnlocked(appContext)) {
            // Direct Boot: credential storage is still locked. The boot
            // receiver arms alarms from the device-protected mirror and
            // USER_UNLOCKED runs the full start.
            Log.i(TAG, "not starting source=$source reason=locked_boot")
            return false
        }
        TriggerControlServer.ensureStarted(appContext, source)
        watchImportFile(appContext)
        TriggerStore.importDefinitions(appContext)
        TriggerStore.importAcks(appContext)
        val config = TriggerStore.load(appContext)
        if (config.isHeldOff()) {
            Log.i(TAG, "not starting source=$source reason=" +
                if (config.exited) "exited" else "stopped_by_user")
            return false
        }
        if (!config.hasWork()) {
            Log.i(TAG, "not starting source=$source reason=nothing_enabled")
            cancelWatchdog(appContext)
            return false
        }
        // Schedules and polls must fire with the process dead, so alarms,
        // the watchdog and unique work are armed even before the
        // foreground service starts.
        armAll(appContext, config)
        armWatchdog(appContext)
        TriggerWorker.enqueueUnique(appContext)
        registerConnectivity(appContext)
        FcmWakeBridge.initIfCompiled(appContext)
        if (!running.compareAndSet(false, true)) {
            Log.i(TAG, "already running source=$source single_instance=true")
            ensureServer(appContext, config)
            replayPending(appContext)
            TriggerStore.writeStatus(appContext)
            return true
        }
        generation++
        val gen = generation
        Log.i(TAG, "starting source=$source generation=$gen")
        ensureServer(appContext, config)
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

    /**
     * Starts or rebinds the webhook server when it should be listening.
     * Covers the boot case where the Tailscale or LAN address did not
     * exist yet when the engine first started: the connectivity callback
     * and the watchdog call this again once the address appears.
     */
    fun ensureServer(context: Context, config: TriggerConfig = TriggerStore.load(context)) {
        if (!config.enabled || config.isHeldOff()) return
        val wantedBind = TriggerNetwork.bindAddress(config.bindMode)
        val current = server
        if (current != null && current.isListening() &&
            current.boundAddress() == wantedBind && current.boundPort() == config.port
        ) return
        if (config.bindMode != BindMode.ALL && config.bindMode != BindMode.LOOPBACK &&
            wantedBind == null
        ) {
            Log.w(TAG, "webhook bind address unavailable mode=${config.bindMode}, " +
                "will retry on connectivity change or watchdog")
            TriggerStore.log(context, "-", "webhook", "server", "-",
                "bind_unavailable", "mode=${config.bindMode}")
            return
        }
        runCatching {
            current?.stop()
            server = WebhookServer(context.applicationContext).also { it.start(config) }
        }.onFailure {
            Log.e(TAG, "webhook server failed to start port=${config.port}", it)
            TriggerStore.log(context, "-", "webhook", "server", "-", "failed",
                it.message ?: it.javaClass.simpleName)
        }
    }

    /**
     * Default network callback. When a validated network appears, due
     * polls run at once, the webhook server rebinds if its address
     * changed, and pending deliveries replay. ntfy streams notice the
     * dead socket through their read timeout and reconnect with since.
     */
    private fun registerConnectivity(context: Context) {
        if (connectivityCallback != null) return
        val manager = context.getSystemService(ConnectivityManager::class.java) ?: return
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) = onNetwork(context, manager, network)

            override fun onCapabilitiesChanged(
                network: Network,
                capabilities: NetworkCapabilities,
            ) {
                val validated = capabilities.hasCapability(
                    NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                    capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
                if (validated && !networkValidated) onNetwork(context, manager, network)
                networkValidated = validated
            }

            override fun onLost(network: Network) {
                networkValidated = false
                Log.i(TAG, "default network lost")
            }
        }
        runCatching {
            manager.registerDefaultNetworkCallback(callback)
            connectivityCallback = callback
            val active = manager.activeNetwork
            val caps = active?.let { manager.getNetworkCapabilities(it) }
            networkValidated = caps?.hasCapability(
                NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        }.onFailure { Log.w(TAG, "connectivity callback registration failed", it) }
    }

    private fun onNetwork(
        context: Context,
        manager: ConnectivityManager,
        network: Network,
    ) {
        val caps = manager.getNetworkCapabilities(network)
        val validated = caps?.hasCapability(
            NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        Log.i(TAG, "network available validated=$validated")
        if (!running.get()) return
        executor.execute {
            val config = TriggerStore.load(context)
            if (config.isHeldOff()) return@execute
            ensureServer(context, config)
            val now = System.currentTimeMillis()
            for (poll in config.polls) {
                if (poll.enabled && poll.intervalSeconds > 0 &&
                    poll.nextPollAtMillis <= now
                ) {
                    pollOnce(context, poll.id, force = true)
                }
            }
            replayPending(context)
            TriggerStore.writeStatus(context)
        }
    }

    private fun unregisterConnectivity(context: Context) {
        val callback = connectivityCallback ?: return
        connectivityCallback = null
        runCatching {
            context.getSystemService(ConnectivityManager::class.java)
                ?.unregisterNetworkCallback(callback)
        }
    }

    fun stop(context: Context, reason: String) {
        generation++
        running.set(false)
        unregisterConnectivity(context.applicationContext)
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
        cancelWatchdog(appContext)
        TriggerWorker.cancel(appContext)
        TriggerStore.update(appContext) { it.copy(exited = true) }
        stop(appContext, "exit")
        runCatching { appContext.stopService(Intent(appContext, TriggerService::class.java)) }
    }

    /**
     * Settings Off switch. Cancels every wake layer and latches
     * stoppedByUser so boot, watchdog, worker and scheduler sync do not
     * resurrect anything. Definitions are kept; turning back on re-arms.
     */
    fun turnOff(context: Context) {
        val appContext = context.applicationContext
        val config = TriggerStore.load(appContext)
        for (schedule in config.schedules) cancelScheduleAlarm(appContext, schedule.id)
        for (poll in config.polls) cancelPollAlarm(appContext, poll.id)
        cancelWatchdog(appContext)
        TriggerWorker.cancel(appContext)
        TriggerStore.update(appContext) {
            it.copy(enabled = false, stoppedByUser = true)
        }
        stop(appContext, "turned_off")
        runCatching { appContext.stopService(Intent(appContext, TriggerService::class.java)) }
        TriggerStore.log(appContext, "-", "engine", "off", "-", "stopped_by_user")
    }

    /** Clears the Off latch. Called only from an explicit enable action. */
    fun clearStopped(context: Context) {
        if (TriggerStore.load(context).stoppedByUser) {
            TriggerStore.update(context) { it.copy(stoppedByUser = false) }
        }
    }

    /** Clears the Exit latch. Called only from an explicit user open or enable. */
    fun clearExited(context: Context) {
        if (TriggerStore.load(context).exited) {
            TriggerStore.update(context) { it.copy(exited = false) }
        }
    }

    fun restart(context: Context, source: String) {
        stop(context, "restart:$source")
        if (ensureStarted(context, source)) {
            TriggerService.start(context)
        } else {
            runCatching {
                context.applicationContext.stopService(
                    Intent(context.applicationContext, TriggerService::class.java),
                )
            }
        }
    }

    /**
     * Accepts one event durably, starts the Core foreground service and emits
     * it to the agent runtime without opening chat. The ToolPkg creates or
     * reuses a chat and sends the prompt with tools. Unacknowledged events
     * replay until the ToolPkg acks them, so a cold runtime loses nothing.
     */
    fun dispatch(context: Context, event: TriggerEvent): Boolean {
        val appContext = context.applicationContext
        val config = TriggerStore.load(appContext)
        if (config.isHeldOff()) {
            TriggerStore.log(appContext, event.routeId, event.kind, event.event,
                event.deliveryId,
                if (config.exited) "dropped_exited" else "dropped_stopped")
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

    /**
     * Push wake entry point for UnifiedPush, FCM and the unifiedpush
     * webhook route. With a configured fetch URL the push body is an
     * opaque signal and the payload is fetched; otherwise the body is
     * dispatched directly. Runs the fetch on the engine executor so a
     * broadcast or FCM callback returns inside its short window, after
     * starting the foreground service, which high priority FCM and an
     * exact alarm are exempt to do from the background.
     */
    fun dispatchWake(
        context: Context,
        route: TriggerRoute,
        kind: String,
        wakePayload: String,
        fallbackDeliveryId: String,
    ) {
        val appContext = context.applicationContext
        TriggerService.start(appContext)
        ensureStarted(appContext, kind)
        val deliveryId = TriggerWakeFetch.deliveryId(kind, wakePayload, fallbackDeliveryId)
        when (val plan = TriggerWakeFetch.plan(route, wakePayload)) {
            is WakePlan.Direct -> dispatch(appContext, makeEvent(
                routeId = route.id, kind = kind, event = "message",
                chatId = route.chatId, template = route.promptTemplate,
                payload = plan.payload, wake = route.wake,
                deliveryId = deliveryId,
            ))
            is WakePlan.Fetch -> executor.execute {
                val fetched = runCatching { fetchWakePayload(route, plan.url) }
                fetched.onSuccess { body ->
                    val payload = JSONObject()
                        .put("wake", runCatching { JSONObject(plan.wakePayload) }
                            .getOrElse { plan.wakePayload })
                        .put("fetched", runCatching { JSONObject(body) }
                            .getOrElse { body })
                        .toString()
                    dispatch(appContext, makeEvent(
                        routeId = route.id, kind = kind, event = "wake_fetch",
                        chatId = route.chatId, template = route.promptTemplate,
                        payload = payload, wake = route.wake,
                        deliveryId = deliveryId,
                    ))
                }.onFailure { error ->
                    // The wake still counts: dispatch the signal itself so
                    // the agent can retry the fetch with its own tools.
                    Log.w(TAG, "wake fetch failed route=${route.id}", error)
                    TriggerStore.log(appContext, route.id, kind, "wake_fetch",
                        deliveryId, "fetch_failed",
                        error.message ?: error.javaClass.simpleName)
                    dispatch(appContext, makeEvent(
                        routeId = route.id, kind = kind, event = "wake_fetch_failed",
                        chatId = route.chatId, template = route.promptTemplate,
                        payload = plan.wakePayload, wake = route.wake,
                        deliveryId = deliveryId,
                    ))
                }
            }
        }
    }

    private fun fetchWakePayload(route: TriggerRoute, url: String): String {
        val connection = URL(url).openConnection() as HttpURLConnection
        connection.connectTimeout = 15_000
        connection.readTimeout = 30_000
        connection.instanceFollowRedirects = true
        connection.setRequestProperty("User-Agent", "Operit3-BackgroundTriggers")
        connection.setRequestProperty("Accept", "application/json, text/plain, */*")
        if (route.fetchAuthHeader.isNotBlank()) {
            connection.setRequestProperty("Authorization", route.fetchAuthHeader)
        }
        val status = connection.responseCode
        val body = if (status in 200..299) {
            readCapped(connection, MAX_FETCH_BYTES)
        } else ""
        connection.disconnect()
        check(status in 200..299) { "wake fetch HTTP $status" }
        return body
    }

    private fun readCapped(connection: HttpURLConnection, maxBytes: Int): String {
        val out = java.io.ByteArrayOutputStream()
        connection.inputStream.use { input ->
            val buffer = ByteArray(8192)
            while (out.size() < maxBytes) {
                val read = input.read(buffer, 0, minOf(buffer.size, maxBytes - out.size()))
                if (read == -1) break
                out.write(buffer, 0, read)
            }
        }
        return out.toString(Charsets.UTF_8.name())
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
        val config = TriggerStore.load(context)
        for (event in TriggerStore.pending(context)) {
            if (event.kind == "schedule") {
                val schedule = config.schedules.firstOrNull { it.id == event.routeId }
                when {
                    // Deleted after enqueue: drop it, never deliver.
                    schedule == null -> {
                        TriggerStore.ack(context, listOf(event.deliveryId))
                        continue
                    }
                    // Disabled: keep the delivery for re-enable, do not
                    // wake the agent while the schedule is off.
                    !schedule.enabled -> continue
                }
            }
            deliver(context, event)
        }
    }

    private fun replayLoop(context: Context, gen: Long) {
        while (running.get() && gen == generation) {
            runCatching {
                Thread.sleep(replayIntervalMs(replayPassesUnchanged))
                val pendingIds = TriggerStore.pending(context)
                    .map { it.deliveryId }.toSet()
                if (pendingIds.isEmpty()) {
                    replayPassesUnchanged = 0
                    replayLastPendingIds = emptySet()
                } else {
                    // Same unacked set as last pass: back off. A
                    // changed set (new delivery, partial ack) resets
                    // to the base interval so fresh work is prompt.
                    replayPassesUnchanged = if (pendingIds == replayLastPendingIds) {
                        replayPassesUnchanged + 1
                    } else 0
                    replayLastPendingIds = pendingIds
                    if (replayPassesUnchanged > 0) {
                        Log.i(TAG, "replay backoff passes=$replayPassesUnchanged " +
                            "pending=${pendingIds.size} " +
                            "nextIntervalSeconds=${replayBackoffSeconds()}")
                    }
                    replayPending(context)
                }
                TriggerStore.importDefinitions(context)
            }.onFailure { if (it is InterruptedException) return }
        }
    }

    // ---- schedules -------------------------------------------------------

    fun armAll(context: Context, config: TriggerConfig) {
        if (config.isHeldOff()) return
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
            if (schedule.nextFireAtMillis != 0L) {
                TriggerStore.update(context) { config ->
                    config.copy(schedules = config.schedules.map {
                        if (it.id == schedule.id && !it.enabled) {
                            it.copy(nextFireAtMillis = 0)
                        } else it
                    })
                }
            }
            return
        }
        val now = System.currentTimeMillis()
        val next = nextFire(schedule, now) ?: run {
            cancelScheduleAlarm(context, schedule.id)
            if (schedule.nextFireAtMillis != 0L) {
                TriggerStore.update(context) { config ->
                    config.copy(schedules = config.schedules.map {
                        if (it.id == schedule.id) it.copy(nextFireAtMillis = 0) else it
                    })
                }
            }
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

    /**
     * Schedules with the scheduler: prefix are owned by the Flutter
     * Scheduler panel, which re-syncs its definitions every minute.
     * Disabling, deleting or updating one here would silently
     * resurrect within a minute, so refuse loudly and point at the
     * owning surface instead.
     */
    internal fun requireBackgroundTriggerSchedule(scheduleId: String) {
        require(!scheduleId.startsWith(TriggerChannel.SCHEDULER_PREFIX)) {
            "schedule $scheduleId is managed in the Scheduler panel, " +
                "disable or delete it there"
        }
    }

    /**
     * After a disable or delete leaves no layer with work, stop the
     * engine, watchdog, worker and foreground service instead of
     * idling armed. Latches are untouched: this is convergence, not
     * Exit or Off, and any later explicit enable restarts everything.
     */
    private fun convergeAfterRemoval(context: Context) {
        val config = TriggerStore.load(context)
        if (config.hasWork() || config.isHeldOff()) return
        cancelWatchdog(context)
        TriggerWorker.cancel(context)
        stop(context, "no_work_left")
        runCatching {
            context.applicationContext.stopService(
                Intent(context.applicationContext, TriggerService::class.java),
            )
        }
    }

    /**
     * True disable/enable for one schedule. Disable persists
     * enabled=false with next-fire cleared and cancels its alarm, so
     * it cannot fire after restart, reboot or watchdog re-arm, and
     * every surface shows disabled with next-fire none. Other
     * triggers are untouched and the Exit/Stop latches stay as they
     * are. Enable is an explicit enable: it clears the latches,
     * starts the engine and arms the next slot. Returns the stored
     * schedule, or null when the id is unknown.
     */
    fun setScheduleEnabled(
        context: Context,
        scheduleId: String,
        enabled: Boolean,
    ): ScheduleTarget? {
        requireBackgroundTriggerSchedule(scheduleId)
        val appContext = context.applicationContext
        var updated: ScheduleTarget? = null
        TriggerStore.update(appContext) { config ->
            val (next, schedule) =
                TriggerStore.withScheduleEnabled(config, scheduleId, enabled)
            updated = schedule
            next
        }
        val schedule = updated ?: return null
        if (!enabled) {
            cancelScheduleAlarm(appContext, scheduleId)
            TriggerStore.log(appContext, scheduleId, "schedule", "disable", "-",
                "disabled", "nextFire=none")
            convergeAfterRemoval(appContext)
            TriggerStore.writeStatus(appContext)
            return schedule
        }
        clearExited(appContext)
        clearStopped(appContext)
        if (ensureStarted(appContext, "schedule_enable")) {
            TriggerService.start(appContext)
        }
        TriggerWorker.enqueueUnique(appContext)
        armSchedule(appContext, schedule)
        val stored = TriggerStore.load(appContext).schedules
            .firstOrNull { it.id == scheduleId } ?: schedule
        TriggerStore.log(appContext, scheduleId, "schedule", "enable", "-",
            "enabled", "nextFire=${stored.nextFireAtMillis}")
        TriggerStore.writeStatus(appContext)
        return stored
    }

    /**
     * True delete for one schedule: cancels its alarm, removes its
     * config and purges its pending deliveries, nothing else. The
     * engine, watchdog, routes, polls and other schedules keep
     * running, and the Exit/Stop latches are not cleared, so deleting
     * after Exit cannot resurrect anything. Returns whether the
     * schedule existed and how many pending deliveries were removed.
     */
    fun deleteSchedule(context: Context, scheduleId: String): Pair<Boolean, Int> {
        requireBackgroundTriggerSchedule(scheduleId)
        val appContext = context.applicationContext
        cancelScheduleAlarm(appContext, scheduleId)
        var existed = false
        TriggerStore.update(appContext) { config ->
            val (next, removed) = TriggerStore.withoutSchedule(config, scheduleId)
            existed = removed
            next
        }
        val pendingRemoved = TriggerStore.removePendingForSchedule(appContext, scheduleId)
        TriggerStore.log(appContext, scheduleId, "schedule", "delete", "-",
            if (existed) "deleted" else "absent",
            "pendingRemoved=$pendingRemoved")
        convergeAfterRemoval(appContext)
        TriggerStore.writeStatus(appContext)
        return existed to pendingRemoved
    }

    /**
     * Partial update for one schedule: present fields change, the
     * rest are preserved, the old alarm is cancelled and the new
     * definition re-armed when enabled. Enabling through update is
     * an explicit enable and clears the latches; disabling through
     * update cancels the alarm and leaves next-fire none. Returns
     * the stored schedule, or null when the id is unknown.
     */
    fun updateSchedule(
        context: Context,
        scheduleId: String,
        fields: JSONObject,
    ): ScheduleTarget? {
        requireBackgroundTriggerSchedule(scheduleId)
        val appContext = context.applicationContext
        var updated: ScheduleTarget? = null
        TriggerStore.update(appContext) { config ->
            val (next, schedule) =
                TriggerStore.withScheduleUpdated(config, scheduleId, fields)
            updated = schedule
            next
        }
        val schedule = updated ?: return null
        cancelScheduleAlarm(appContext, scheduleId)
        if (schedule.enabled) {
            clearExited(appContext)
            clearStopped(appContext)
            if (ensureStarted(appContext, "schedule_update")) {
                TriggerService.start(appContext)
            }
            TriggerWorker.enqueueUnique(appContext)
            armSchedule(appContext, schedule)
        } else {
            convergeAfterRemoval(appContext)
        }
        val stored = TriggerStore.load(appContext).schedules
            .firstOrNull { it.id == scheduleId } ?: schedule
        TriggerStore.log(appContext, scheduleId, "schedule", "update", "-",
            if (stored.enabled) "enabled" else "disabled",
            "nextFire=${stored.nextFireAtMillis}")
        TriggerStore.writeStatus(appContext)
        return stored
    }

    /**
     * Deterministic delivery id for one schedule slot. The same
     * slot reached twice (alarm plus boot catch-up, or a retry
     * after process death) produces the same id, so the store
     * dedup drops the second copy instead of running the agent
     * twice for one slot. [slotMillis] is the slot's scheduled
     * fire time; [index] separates catch-up copies of one slot.
     */
    internal fun scheduleDeliveryId(scheduleId: String, slotMillis: Long, index: Int): String =
        "schedule:$scheduleId:$slotMillis:$index"

    /**
     * Atomically claims one schedule slot inside a [TriggerStore]
     * update. The claim only lands when the stored schedule still
     * shows the exact slot the caller saw ([expectedNextFireAtMillis]
     * and [expectedLastFiredAtMillis]); a concurrent fire, catch-up
     * or definition edit that already advanced or changed the slot
     * makes the claim fail and leaves the config untouched. The
     * claimed copy is built from the stored schedule, so concurrent
     * edits to other fields are preserved, not overwritten by a
     * stale snapshot. Returns the config to persist and the claimed
     * schedule, or the unchanged config and null when not claimed.
     */
    internal fun claimSchedule(
        config: TriggerConfig,
        scheduleId: String,
        expectedNextFireAtMillis: Long,
        expectedLastFiredAtMillis: Long,
        claimAtMillis: Long,
    ): Pair<TriggerConfig, ScheduleTarget?> {
        if (config.isHeldOff()) return config to null
        val current = config.schedules.firstOrNull { it.id == scheduleId }
            ?: return config to null
        if (!current.enabled) return config to null
        if (current.nextFireAtMillis != expectedNextFireAtMillis ||
            current.lastFiredAtMillis != expectedLastFiredAtMillis
        ) {
            return config to null
        }
        // Stamp strictly past the previous fire so an unarmed slot
        // (nextFireAtMillis 0, Run now) still changes state and a
        // duplicate claim against the same snapshot fails.
        val stamp = maxOf(claimAtMillis, current.lastFiredAtMillis + 1)
        val claimed = current.copy(
            lastFiredAtMillis = stamp,
            nextFireAtMillis = 0,
            enabled = if (current.atMillis > 0 && current.intervalSeconds == 0L &&
                current.dailyTime.isBlank() && current.cron.isBlank()
            ) false else current.enabled,
        )
        val next = config.copy(
            schedules = config.schedules.map { if (it.id == scheduleId) claimed else it },
        )
        return next to claimed
    }

    /**
     * Fired by alarm, worker or boot catch-up. Agent execution, not a
     * notification. Every entry, skip and dispatch is logged with a
     * timestamp to logcat and the delivery log in status.json, so a
     * silent skip can never eat a real fire invisibly (Dec 14, 2026:
     * alarm fired, worker ok, zero kind=schedule events observed).
     * Logs carry ids, slots and reasons only, never prompts or tokens.
     */
    fun fireSchedule(context: Context, scheduleId: String, missedCount: Long = 0, force: Boolean = false) {
        val appContext = context.applicationContext
        val enteredAt = System.currentTimeMillis()
        Log.i(TAG, "schedule fire entered id=$scheduleId at=$enteredAt " +
            "missed=$missedCount force=$force")
        val config = TriggerStore.load(appContext)
        if (config.isHeldOff()) {
            val reason = if (config.exited) "exited" else "stopped_by_user"
            Log.i(TAG, "schedule fire skipped id=$scheduleId at=$enteredAt reason=$reason")
            TriggerStore.log(appContext, scheduleId, "schedule", "fire", "-",
                "skipped", "reason=$reason at=$enteredAt")
            return
        }
        val schedule = config.schedules.firstOrNull { it.id == scheduleId }
        if (schedule == null) {
            Log.i(TAG, "schedule fire skipped id=$scheduleId at=$enteredAt reason=not_found")
            TriggerStore.log(appContext, scheduleId, "schedule", "fire", "-",
                "skipped", "reason=not_found at=$enteredAt")
            return
        }
        if (!schedule.enabled) {
            Log.i(TAG, "schedule fire skipped id=$scheduleId at=$enteredAt reason=disabled")
            TriggerStore.log(appContext, scheduleId, "schedule", "fire", "-",
                "skipped", "reason=disabled at=$enteredAt")
            return
        }
        val now = System.currentTimeMillis()
        // Catch-up during ensureStarted may already have fired this slot and
        // advanced it. The alarm receiver then lands here with a future
        // next slot and must not fire again. Run now passes force.
        if (!force && missedCount == 0L && schedule.nextFireAtMillis > now + 2000) {
            Log.i(TAG, "schedule fire skipped, already advanced id=$scheduleId " +
                "at=$now nextFire=${schedule.nextFireAtMillis}")
            TriggerStore.log(appContext, scheduleId, "schedule", "fire", "-",
                "skipped", "reason=already_advanced at=$now " +
                    "nextFire=${schedule.nextFireAtMillis}")
            return
        }
        val fires = when (schedule.missedPolicy) {
            "skip" -> if (missedCount > 1) 0 else 1
            "catch_up_all" -> minOf(
                maxOf(missedCount, 1), schedule.maxCatchUp.coerceAtLeast(1).toLong(),
            ).toInt()
            else -> 1
        }
        // Claim the slot atomically inside the store update, before
        // dispatch: comparing the expected nextFireAtMillis under
        // the store lock means exactly one of alarm, worker, boot
        // catch-up or Run now wins this slot, no slot fires twice,
        // and a process death mid-dispatch still leaves the claimed
        // state persisted for the next alarm to arm from.
        var claimed: ScheduleTarget? = null
        TriggerStore.update(appContext) { cfg ->
            val (next, won) = claimSchedule(
                cfg, scheduleId,
                expectedNextFireAtMillis = schedule.nextFireAtMillis,
                expectedLastFiredAtMillis = schedule.lastFiredAtMillis,
                claimAtMillis = now,
            )
            claimed = won
            next
        }
        val won = claimed ?: run {
            Log.i(TAG, "schedule fire skipped, slot already claimed id=$scheduleId " +
                "at=$now slot=${schedule.nextFireAtMillis}")
            TriggerStore.log(appContext, scheduleId, "schedule", "fire", "-",
                "skipped", "reason=slot_already_claimed at=$now " +
                    "slot=${schedule.nextFireAtMillis}")
            return
        }
        if (won.enabled) armSchedule(appContext, won)
        // Slot identity for deterministic delivery ids: the
        // scheduled fire time, or the claim stamp for an unarmed
        // Run now slot, which has no scheduled time.
        val slotMillis = if (schedule.nextFireAtMillis > 0) {
            schedule.nextFireAtMillis
        } else {
            won.lastFiredAtMillis
        }
        var dispatched = 0
        repeat(fires) { index ->
            val payload = JSONObject()
                .put("scheduleId", won.id)
                .put("missedCount", missedCount)
                .put("catchUpIndex", index)
                .put("firedAtMillis", now)
                .toString()
            val accepted = dispatch(appContext, makeEvent(
                routeId = won.id, kind = "schedule", event = "fired",
                chatId = won.chatId, template = won.promptTemplate,
                payload = payload, wake = won.wake,
                deliveryId = scheduleDeliveryId(won.id, slotMillis, index),
            ))
            if (accepted) dispatched++
        }
        if (fires == 0) {
            TriggerStore.log(appContext, won.id, "schedule", "missed", "-",
                "skipped", "missed=$missedCount policy=skip at=$now")
        } else {
            Log.i(TAG, "schedule fire dispatched id=${won.id} at=$now " +
                "slot=$slotMillis fires=$fires accepted=$dispatched " +
                "nextFire=${TriggerStore.load(appContext).schedules
                    .firstOrNull { it.id == won.id }?.nextFireAtMillis ?: 0}")
            TriggerStore.log(appContext, won.id, "schedule", "fire", "-",
                "dispatched", "at=$now slot=$slotMillis fires=$fires " +
                    "accepted=$dispatched missed=$missedCount")
        }
        scheduleRetryCheck(appContext, won)
    }

    /** Claims the single retry-loop slot for [scheduleId]; false when one already runs. */
    internal fun tryAcquireRetryLoop(scheduleId: String): Boolean =
        retryLoopsInFlight.add(scheduleId)

    /** Releases the retry-loop slot claimed by [tryAcquireRetryLoop]. */
    internal fun releaseRetryLoop(scheduleId: String) {
        retryLoopsInFlight.remove(scheduleId)
    }

    /**
     * Retry unacknowledged schedule deliveries. retryCount 0 means retry
     * until acknowledged, bounded by the pending queue cap. One loop
     * per schedule; a fire that finds a loop already running relies
     * on that loop's next pending re-read.
     */
    private fun scheduleRetryCheck(context: Context, schedule: ScheduleTarget) {
        if (!tryAcquireRetryLoop(schedule.id)) {
            // The running loop re-reads pending deliveries each pass,
            // so this fire's deliveries are retried by that loop.
            Log.i(TAG, "schedule retry loop already running id=${schedule.id}")
            return
        }
        try {
            executor.execute {
                try {
                    var attempt = 0
                    while (running.get()) {
                        // Backoff: base delay doubling per attempt to
                        // a 15 minute cap, so a delivery whose ack
                        // never lands does not replay at full rate.
                        val delaySeconds = retryDelaySeconds(
                            schedule.retryDelaySeconds, attempt + 1,
                        )
                        Thread.sleep(delaySeconds * 1000)
                        // A schedule disabled or deleted mid-retry stops
                        // redelivering. Pending stays for re-enable;
                        // delete already purged it.
                        val current = TriggerStore.load(context).schedules
                            .firstOrNull { it.id == schedule.id }
                        if (current == null || !current.enabled) return@execute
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
                        Log.i(TAG, "schedule retry id=${schedule.id} attempt=$attempt " +
                            "pending=${pending.size} delaySeconds=$delaySeconds " +
                            "nextDelaySeconds=" +
                            retryDelaySeconds(schedule.retryDelaySeconds, attempt + 1))
                        pending.forEach { deliver(context, it) }
                    }
                } finally {
                    releaseRetryLoop(schedule.id)
                }
            }
        } catch (error: Exception) {
            releaseRetryLoop(schedule.id)
            Log.w(TAG, "schedule retry loop start failed id=${schedule.id}", error)
        }
    }

    /** After reboot or force-stop, fire or skip missed slots per policy. */
    fun catchUpMissed(context: Context, config: TriggerConfig) {
        if (config.isHeldOff()) return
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
     * target a 304 with no body and no agent wake. x-poll-interval,
     * retry-after and x-ratelimit headers set the next delay through
     * TriggerPollPolicy. Single flight per poll id. Auth headers are
     * sent, never logged.
     */
    fun pollOnce(context: Context, pollId: String, force: Boolean = false): Boolean {
        val appContext = context.applicationContext
        if (!pollsInFlight.add(pollId)) {
            Log.i(TAG, "poll already in flight id=$pollId single_instance=true")
            return false
        }
        try {
            return pollOnceLocked(appContext, pollId, force)
        } finally {
            pollsInFlight.remove(pollId)
        }
    }

    private fun pollOnceLocked(context: Context, pollId: String, force: Boolean): Boolean {
        val appContext = context.applicationContext
        val config = TriggerStore.load(appContext)
        if (config.isHeldOff()) return false
        val poll = config.polls.firstOrNull { it.id == pollId } ?: return false
        if (!poll.enabled || poll.intervalSeconds <= 0) return false
        if (!force && poll.nextPollAtMillis > System.currentTimeMillis() + 2000) {
            return false
        }
        var status = 0
        var changed = false
        var body = ""
        var headers: Map<String, String> = emptyMap()
        try {
            val connection = URL(poll.url).openConnection() as HttpURLConnection
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            connection.instanceFollowRedirects = true
            connection.setRequestProperty("User-Agent", "Operit3-BackgroundTriggers")
            if (TriggerPollPolicy.isGitHubApi(poll.url)) {
                connection.setRequestProperty("Accept", "application/vnd.github+json")
                connection.setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
            } else {
                connection.setRequestProperty("Accept", "application/json, text/plain, */*")
            }
            if (poll.etag.isNotBlank()) connection.setRequestProperty("If-None-Match", poll.etag)
            if (poll.lastModified.isNotBlank()) {
                connection.setRequestProperty("If-Modified-Since", poll.lastModified)
            }
            if (poll.authHeader.isNotBlank()) {
                connection.setRequestProperty("Authorization", poll.authHeader)
            }
            runCatching {
                val extra = JSONObject(poll.headersJson)
                for (key in extra.keys()) {
                    connection.setRequestProperty(key, extra.optString(key))
                }
            }
            status = connection.responseCode
            headers = connection.headerFields.entries
                .filter { it.key != null && it.value.isNotEmpty() }
                .associate { it.key.lowercase() to it.value.first() }
            val newEtag = headers["etag"] ?: poll.etag
            val newLastModified = headers["last-modified"] ?: poll.lastModified
            if (status == HttpURLConnection.HTTP_NOT_MODIFIED) {
                changed = false
            } else if (status in 200..299) {
                body = readCapped(connection, MAX_FETCH_BYTES)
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
                // Drain a little so the connection can close cleanly.
                runCatching { connection.errorStream?.readBytes() }
                throw PollHttpException(status, headers)
            }
            connection.disconnect()
            val delay = TriggerPollPolicy.nextDelaySeconds(
                PollResponseMeta(status, headers), poll.intervalSeconds,
                poll.backoffBaseSeconds, poll.backoffMaxSeconds,
                failures = 0, nowEpochSeconds = System.currentTimeMillis() / 1000,
            )
            val next = System.currentTimeMillis() + delay * 1000
            updatePoll(appContext, pollId) {
                it.copy(
                    failures = 0, lastStatus = status, nextPollAtMillis = next,
                    rateRemaining = headers["x-ratelimit-remaining"]
                        ?.toLongOrNull() ?: it.rateRemaining,
                    rateResetEpochSeconds = headers["x-ratelimit-reset"]
                        ?.toLongOrNull() ?: it.rateResetEpochSeconds,
                    serverPollIntervalSeconds = headers["x-poll-interval"]
                        ?.toLongOrNull() ?: 0,
                )
            }
            armPoll(appContext, TriggerStore.load(appContext).polls.first { it.id == pollId })
            TriggerStore.log(appContext, poll.id, "poll", "check", "-",
                if (changed) "changed" else "unchanged",
                "status=$status nextDelaySeconds=$delay " +
                    "rateRemaining=${headers["x-ratelimit-remaining"] ?: "-"}")
        } catch (error: Exception) {
            val failures = poll.failures + 1
            val meta = if (error is PollHttpException) {
                PollResponseMeta(error.status, error.headers)
            } else {
                PollResponseMeta(status, headers)
            }
            val delay = TriggerPollPolicy.nextDelaySeconds(
                meta, poll.intervalSeconds,
                poll.backoffBaseSeconds, poll.backoffMaxSeconds,
                failures = failures, nowEpochSeconds = System.currentTimeMillis() / 1000,
            )
            val next = System.currentTimeMillis() + delay * 1000
            updatePoll(appContext, pollId) {
                it.copy(
                    failures = failures, lastStatus = status, nextPollAtMillis = next,
                    rateRemaining = meta.headers["x-ratelimit-remaining"]
                        ?.toLongOrNull() ?: it.rateRemaining,
                    rateResetEpochSeconds = meta.headers["x-ratelimit-reset"]
                        ?.toLongOrNull() ?: it.rateResetEpochSeconds,
                    serverPollIntervalSeconds = meta.headers["x-poll-interval"]
                        ?.toLongOrNull() ?: it.serverPollIntervalSeconds,
                )
            }
            armPoll(appContext, TriggerStore.load(appContext).polls.first { it.id == pollId })
            // Host only. The URL may carry a query token and is never logged.
            val host = runCatching { URL(poll.url).host }.getOrDefault("unknown")
            TriggerStore.log(appContext, poll.id, "poll", "check", "-", "failed",
                "host=$host status=$status failures=$failures nextDelaySeconds=$delay " +
                    "retryAfter=${meta.headers["retry-after"] ?: "-"} " +
                    "rateRemaining=${meta.headers["x-ratelimit-remaining"] ?: "-"}")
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

    private class PollHttpException(
        val status: Int,
        val headers: Map<String, String>,
    ) : Exception("HTTP $status")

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
        var lastMessageId = sub.lastMessageId
        while (running.get() && gen == generation && !Thread.currentThread().isInterrupted) {
            try {
                if (TriggerStore.load(context).isHeldOff()) return
                val base = sub.server.trimEnd('/')
                // since=<id> replays only messages missed while the
                // stream was down. The first ever connect has no cursor
                // and receives the server cache; delivery dedup drops
                // anything already accepted.
                val since = if (lastMessageId.isNotBlank()) {
                    "?since=${Uri.encode(lastMessageId)}"
                } else ""
                val connection = URL("$base/${Uri.encode(sub.topic)}/json$since")
                    .openConnection() as HttpURLConnection
                connection.connectTimeout = 15_000
                // ntfy sends keepalive events about every 45 seconds.
                // A 90 second read timeout turns a silently dead socket
                // after a network switch into a reconnect.
                connection.readTimeout = 90_000
                if (sub.token.isNotBlank()) {
                    connection.setRequestProperty("Authorization", "Bearer ${sub.token}")
                }
                val status = connection.responseCode
                if (status !in 200..299) throw IllegalStateException("HTTP $status")
                failures = 0
                TriggerStore.log(context, sub.id, "ntfy", "subscribe", "-", "connected",
                    "topic=${sub.topic} since=${lastMessageId.ifBlank { "cache" }}")
                connection.inputStream.bufferedReader().useLines { lines ->
                    for (line in lines) {
                        if (!running.get() || gen != generation) break
                        if (line.isBlank()) continue
                        val message = runCatching { JSONObject(line) }.getOrNull() ?: continue
                        if (message.optString("event") != "message") continue
                        val messageId = message.optString("id")
                        if (messageId.isNotBlank() && messageId != lastMessageId) {
                            lastMessageId = messageId
                            TriggerStore.update(context) { config ->
                                config.copy(ntfy = config.ntfy.map {
                                    if (it.id == sub.id) {
                                        it.copy(lastMessageId = messageId)
                                    } else it
                                })
                            }
                        }
                        dispatch(context, makeEvent(
                            routeId = sub.id, kind = "ntfy", event = "message",
                            chatId = sub.chatId, template = sub.promptTemplate,
                            payload = line, wake = sub.wake,
                            deliveryId = "ntfy:${sub.id}:${messageId.ifBlank {
                                UUID.randomUUID().toString() }}",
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

    /**
     * Watchdog alarm, the process-dead safety net under the foreground
     * service. START_STICKY restart can be delayed or dropped by OEM
     * battery managers; this exact allow-while-idle alarm wakes the
     * process, re-arms every layer and reschedules itself. Fifteen
     * minutes stays inside the Doze exact alarm quota. Exact alarm
     * delivery is also an exemption that may start a foreground
     * service from the background.
     */
    fun armWatchdog(context: Context, delayMillis: Long = WATCHDOG_INTERVAL_MS) {
        val appContext = context.applicationContext
        val config = TriggerStore.load(appContext)
        if (config.isHeldOff() || !config.hasWork()) {
            cancelWatchdog(appContext)
            return
        }
        val at = System.currentTimeMillis() + delayMillis.coerceAtLeast(30_000)
        setAlarm(appContext, at, exact = true, watchdogPendingIntent(appContext))
        watchdogArmedAtMillis = at
        Log.i(TAG, "watchdog armed at=$at exactAllowed=${canExact(appContext)}")
    }

    /**
     * Direct Boot variants. They must not read credential storage, so
     * they take their facts from the device-protected mirror and only
     * touch AlarmManager. The same PendingIntent identities are reused,
     * so the post-unlock re-arm replaces these alarms in place.
     */
    fun armLockedBootAlarm(context: Context, scheduleId: String, atMillis: Long, exact: Boolean) {
        val at = maxOf(atMillis, System.currentTimeMillis() + 30_000)
        setAlarm(context.applicationContext, at, exact,
            schedulePendingIntent(context.applicationContext, scheduleId))
        Log.i(TAG, "locked boot schedule alarm armed id=$scheduleId at=$at")
    }

    fun armLockedBootWatchdog(context: Context) {
        val at = System.currentTimeMillis() + 5 * 60_000L
        setAlarm(context.applicationContext, at, exact = true,
            watchdogPendingIntent(context.applicationContext))
        watchdogArmedAtMillis = at
        Log.i(TAG, "locked boot watchdog armed at=$at")
    }

    fun cancelWatchdog(context: Context) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarmManager.cancel(watchdogPendingIntent(context.applicationContext))
        watchdogArmedAtMillis = 0
    }

    /** Watchdog fired: converge every layer back to running, then re-arm. */
    fun onWatchdog(context: Context) {
        val appContext = context.applicationContext
        watchdogArmedAtMillis = 0
        val config = TriggerStore.load(appContext)
        if (config.isHeldOff() || !config.hasWork()) {
            Log.i(TAG, "watchdog skipped heldOff=${config.isHeldOff()}")
            return
        }
        Log.i(TAG, "watchdog fired running=${running.get()}")
        armAll(appContext, config)
        armWatchdog(appContext)
        TriggerWorker.enqueueUnique(appContext)
        TriggerService.start(appContext)
        ensureStarted(appContext, "watchdog")
        catchUpMissed(appContext, TriggerStore.load(appContext))
        replayPending(appContext)
        TriggerStore.log(appContext, "-", "watchdog", "fire", "-", "rearmed")
    }

    private fun watchdogPendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, TriggerAlarmReceiver::class.java)
            .setAction(TriggerAlarmReceiver.ACTION_WATCHDOG)
            .setData(Uri.parse("operit-trigger://watchdog"))
        return PendingIntent.getBroadcast(
            context, WATCHDOG_REQUEST_CODE, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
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
    private const val MAX_FETCH_BYTES = 1024 * 1024
    private const val POLL_TICK_MS = 5_000L
    private const val REPLAY_INTERVAL_MS = 60_000L
    private const val REPLAY_MAX_INTERVAL_MS = 15 * 60_000L
    private const val RETRY_MAX_DELAY_SECONDS = 15 * 60L
    const val WATCHDOG_INTERVAL_MS = 15 * 60_000L
    private const val WATCHDOG_REQUEST_CODE = 0x77617463
}
