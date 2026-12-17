package app.operit.trigger

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import java.util.UUID

/**
 * Boot, unlock, package replaced, time and timezone changes. Re-arms alarms,
 * catches up missed schedules per policy, restarts the server and enqueues
 * unique work. Force-stop is the one state Android will not wake an app
 * from: no receiver, alarm or worker runs until the user opens the app once.
 * That is a platform rule, and opening the app re-arms everything here.
 */
class TriggerBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        Log.i(TAG, "boot receiver action=$action")
        val pending = goAsync()
        Thread({
            try {
                if (action == Intent.ACTION_LOCKED_BOOT_COMPLETED ||
                    !TriggerStore.isUserUnlocked(context)
                ) {
                    onLockedBoot(context, action)
                    return@Thread
                }
                val config = TriggerStore.importDefinitions(context)
                if (config.isHeldOff()) {
                    Log.i(TAG, "held off, staying off after $action " +
                        "exited=${config.exited} stopped=${config.stoppedByUser}")
                    return@Thread
                }
                TriggerEngine.armAll(context, config)
                TriggerEngine.armWatchdog(context)
                TriggerEngine.catchUpMissed(context, TriggerStore.load(context))
                TriggerWorker.enqueueUnique(context)
                TriggerService.start(context)
                TriggerEngine.ensureStarted(context, "boot:$action")
                TriggerStore.log(context, "-", "boot", action, "-", "rearmed")
            } catch (error: Exception) {
                Log.e(TAG, "boot re-arm failed action=$action", error)
            } finally {
                pending.finish()
            }
        }, "operit-trigger-boot").start()
    }

    /**
     * Direct Boot, before first unlock. Credential storage and the
     * agent runtime are unavailable, so this only re-arms alarms from
     * the device-protected mirror: schedule alarms keep their identity
     * and the watchdog retries until USER_UNLOCKED or BOOT_COMPLETED
     * runs the full start and catch-up. Nothing is dispatched here.
     */
    private fun onLockedBoot(context: Context, action: String) {
        val mirror = TriggerStore.directBootMirror(context)
        if (mirror == null) {
            Log.i(TAG, "locked boot with no mirror, waiting for unlock")
            return
        }
        if (mirror.optBoolean("exited") || mirror.optBoolean("stoppedByUser")) {
            Log.i(TAG, "locked boot held off by latch, staying off")
            return
        }
        if (!mirror.optBoolean("hasWork")) return
        val schedules = mirror.optJSONArray("schedules")
        if (schedules != null) {
            for (index in 0 until schedules.length()) {
                val entry = schedules.optJSONObject(index) ?: continue
                val id = entry.optString("id")
                val at = entry.optLong("nextFireAtMillis")
                if (id.isBlank() || at <= 0) continue
                TriggerEngine.armLockedBootAlarm(
                    context, id, at, entry.optBoolean("exact", true),
                )
            }
        }
        TriggerEngine.armLockedBootWatchdog(context)
        Log.i(TAG, "locked boot alarms re-armed from mirror action=$action")
    }

    companion object {
        private const val TAG = "TriggerBootReceiver"
        /** HTC and some OEM quick boot broadcast. */
        const val ACTION_QUICKBOOT_POWERON = "com.htc.intent.action.QUICKBOOT_POWERON"
    }
}

/** Exact and inexact alarm entry point. Fires with the process dead. */
class TriggerAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val pending = goAsync()
        Thread({
            try {
                val receivedAt = System.currentTimeMillis()
                Log.i(TAG, "alarm received action=${intent.action} at=$receivedAt " +
                    "id=${intent.getStringExtra(EXTRA_ID) ?: "-"}")
                if (!TriggerStore.isUserUnlocked(context)) {
                    // Direct Boot: defer. Re-arm a short watchdog so the
                    // full start and catch-up run right after unlock.
                    TriggerEngine.armLockedBootWatchdog(context)
                    Log.i(TAG, "alarm deferred until unlock action=${intent.action} " +
                        "at=$receivedAt")
                    return@Thread
                }
                when (intent.action) {
                    ACTION_WATCHDOG -> TriggerEngine.onWatchdog(context)
                    ACTION_SCHEDULE -> {
                        val id = intent.getStringExtra(EXTRA_ID)
                        if (id == null) {
                            Log.w(TAG, "schedule alarm skipped reason=missing_id " +
                                "at=$receivedAt")
                            return@Thread
                        }
                        TriggerService.start(context)
                        TriggerEngine.ensureStarted(context, "alarm:schedule")
                        TriggerEngine.fireSchedule(context, id)
                    }
                    ACTION_POLL -> {
                        val id = intent.getStringExtra(EXTRA_ID)
                        if (id == null) {
                            Log.w(TAG, "poll alarm skipped reason=missing_id " +
                                "at=$receivedAt")
                            return@Thread
                        }
                        TriggerService.start(context)
                        TriggerEngine.ensureStarted(context, "alarm:poll")
                        TriggerEngine.pollOnce(context, id)
                    }
                    else -> Log.i(TAG, "alarm ignored action=${intent.action} " +
                        "at=$receivedAt reason=unknown_action")
                }
            } catch (error: Exception) {
                Log.e(TAG, "alarm handling failed action=${intent.action}", error)
            } finally {
                pending.finish()
            }
        }, "operit-trigger-alarm").start()
    }

    companion object {
        private const val TAG = "TriggerAlarmReceiver"
        const val ACTION_SCHEDULE = "app.operit3.trigger.SCHEDULE"
        const val ACTION_POLL = "app.operit3.trigger.POLL"
        const val ACTION_WATCHDOG = "app.operit3.trigger.WATCHDOG"
        const val EXTRA_ID = "triggerId"
    }
}

/**
 * UnifiedPush receiver. A distributor such as ntfy or NextPush holds the
 * push connection and delivers messages here, so no polling and no public
 * endpoint are needed. Registration asks the chosen distributor for an
 * endpoint; senders POST to that endpoint and the distributor wakes us.
 */
class UnifiedPushReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        Log.i(TAG, "unifiedpush action=$action")
        when (action) {
            ACTION_NEW_ENDPOINT -> {
                if (!tokenMatches(context, intent)) {
                    TriggerStore.log(context, "unifiedpush", "unifiedpush",
                        "endpoint", "-", "bad_token")
                    return
                }
                val endpoint = intent.getStringExtra(EXTRA_ENDPOINT).orEmpty()
                if (endpoint.isNotBlank()) {
                    TriggerStore.update(context) { it.copy(unifiedPushEndpoint = endpoint) }
                    TriggerStore.log(context, "unifiedpush", "unifiedpush",
                        "endpoint", "-", "registered")
                    // A sender POSTs to this endpoint to wake the agent.
                    // With a route fetch URL the POST body is an opaque
                    // signal and the payload is fetched on wake.
                    TriggerService.start(context)
                    TriggerEngine.ensureStarted(context, "unifiedpush:endpoint")
                }
            }
            ACTION_MESSAGE -> {
                if (!fromKnownDistributor(context)) {
                    TriggerStore.log(context, "unifiedpush", "unifiedpush",
                        "message", "-", "untrusted_sender")
                    return
                }
                if (!tokenMatches(context, intent)) {
                    TriggerStore.log(context, "unifiedpush", "unifiedpush",
                        "message", "-", "bad_token")
                    return
                }
                val bytes = intent.getByteArrayExtra(EXTRA_BYTES)
                val payload = bytes?.toString(Charsets.UTF_8)
                    ?: intent.getStringExtra(EXTRA_MESSAGE).orEmpty()
                val config = TriggerStore.load(context)
                if (config.isHeldOff()) {
                    TriggerStore.log(context, "unifiedpush", "unifiedpush",
                        "message", "-", "held_off")
                    return
                }
                val route = config.route("unifiedpush")
                    ?: config.routes.firstOrNull { it.kind == RouteKind.UNIFIED_PUSH && it.enabled }
                if (route == null) {
                    TriggerStore.log(context, "unifiedpush", "unifiedpush",
                        "message", "-", "no_route")
                    return
                }
                TriggerEngine.dispatchWake(
                    context, route, "unifiedpush", payload,
                    "unifiedpush:${UUID.randomUUID()}",
                )
            }
            ACTION_REGISTRATION_FAILED, ACTION_UNREGISTERED -> {
                TriggerStore.log(context, "unifiedpush", "unifiedpush",
                    action.substringAfterLast('.').lowercase(), "-", "failed")
            }
        }
    }

    /**
     * Connection token check. Distributors echo the token from
     * registration; when present it must match the generated token.
     * Some distributors omit it, so absence falls back to the sender
     * check instead of dropping real pushes.
     */
    private fun tokenMatches(context: Context, intent: Intent): Boolean {
        val presented = intent.getStringExtra(EXTRA_TOKEN) ?: return true
        val expected = TriggerStore.load(context).unifiedPushToken
        return expected.isBlank() ||
            TriggerCrypto.constantTimeEquals(presented, expected)
    }

    /** Best effort sender check where Android exposes the sending uid. */
    private fun fromKnownDistributor(context: Context): Boolean {
        if (android.os.Build.VERSION.SDK_INT < 34) return true
        val uid = runCatching { sentFromUid }.getOrDefault(-1)
        if (uid <= 0) return true
        val packages = context.packageManager.getPackagesForUid(uid)?.toList().orEmpty()
        val configured = TriggerStore.load(context).unifiedPushDistributor
        return packages.any { it in KNOWN_DISTRIBUTORS || it == configured }
    }

    companion object {
        private const val TAG = "UnifiedPushReceiver"
        const val ACTION_NEW_ENDPOINT = "org.unifiedpush.android.distributor.NEW_ENDPOINT"
        const val ACTION_MESSAGE = "org.unifiedpush.android.distributor.MESSAGE"
        const val ACTION_REGISTRATION_FAILED =
            "org.unifiedpush.android.distributor.REGISTRATION_FAILED"
        const val ACTION_UNREGISTERED = "org.unifiedpush.android.distributor.UNREGISTERED"
        const val ACTION_REGISTER = "org.unifiedpush.android.distributor.REGISTER"
        const val ACTION_UNREGISTER = "org.unifiedpush.android.distributor.UNREGISTER"
        const val EXTRA_TOKEN = "token"
        const val EXTRA_ENDPOINT = "endpoint"
        const val EXTRA_BYTES = "bytesMessage"
        const val EXTRA_MESSAGE = "message"

        /** Distributor packages known to implement UnifiedPush. */
        val KNOWN_DISTRIBUTORS = listOf(
            "io.heckel.ntfy", "org.unifiedpush.distributor.nextpush",
            "org.unifiedpush.distributor.fcm", "im.conversations",
            "eu.siacs.conversations", "org.matrix.android.sdk.sample.olmdemo",
        )

        fun installedDistributors(context: Context): List<String> =
            KNOWN_DISTRIBUTORS.filter { pkg ->
                runCatching { context.packageManager.getPackageInfo(pkg, 0) }.isSuccess
            }

        /**
         * The unguessable connection token, generated once and kept in
         * private preferences. The UnifiedPush spec wants enough
         * entropy that the token cannot be guessed.
         */
        fun connectionToken(context: Context): String {
            val config = TriggerStore.load(context)
            if (config.unifiedPushToken.isNotBlank()) return config.unifiedPushToken
            val token = UUID.randomUUID().toString()
            TriggerStore.update(context) { it.copy(unifiedPushToken = token) }
            return token
        }

        /** Asks the configured or first installed distributor for an endpoint. */
        fun register(context: Context): String? {
            val config = TriggerStore.load(context)
            val distributor = config.unifiedPushDistributor.ifBlank {
                installedDistributors(context).firstOrNull().orEmpty()
            }
            if (distributor.isBlank()) {
                TriggerStore.log(context, "unifiedpush", "unifiedpush",
                    "register", "-", "no_distributor")
                return null
            }
            val intent = Intent(ACTION_REGISTER)
                .setPackage(distributor)
                .putExtra(EXTRA_TOKEN, connectionToken(context))
                .putExtra("application", context.packageName)
            context.sendBroadcast(intent)
            TriggerStore.log(context, "unifiedpush", "unifiedpush", "register", "-",
                "requested", "distributor=$distributor")
            return distributor
        }

        fun unregister(context: Context) {
            val config = TriggerStore.load(context)
            val distributor = config.unifiedPushDistributor.ifBlank {
                installedDistributors(context).firstOrNull().orEmpty()
            }
            if (distributor.isBlank()) return
            context.sendBroadcast(
                Intent(ACTION_UNREGISTER).setPackage(distributor)
                    .putExtra(EXTRA_TOKEN, connectionToken(context)),
            )
            TriggerStore.update(context) { it.copy(unifiedPushEndpoint = "") }
        }
    }
}

/**
 * Real wake entry point for agent-written import.json. TriggerService and
 * the boot receiver are exported=false, so `am startservice` and a shell
 * BOOT_COMPLETED broadcast can never reach them (Dec 13, 2026: import.json
 * sat unconsumed, status enabled:false, next-fire none). This receiver is
 * exported with one custom action; it only imports definitions from the
 * app's own external dir and arms them, respecting Exit/Stop latches, and
 * always writes status.json so failure is loud, never a false "armed".
 * Wake: am broadcast -a app.operit3.action.TRIGGER_WAKE
 *       -n app.operit3/app.operit.trigger.TriggerWakeReceiver
 */
class TriggerWakeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Log.i("TriggerWakeReceiver", "wake receiver action=${intent.action}")
        val pending = goAsync()
        Thread({
            try {
                val config = TriggerStore.importDefinitions(context)
                if (config.isHeldOff()) {
                    TriggerStore.log(context, "-", "import", "wake", "-",
                        if (config.exited) "dropped_exited" else "dropped_stopped",
                        "import consumed but triggers held off")
                    TriggerStore.writeStatus(context)
                    return@Thread
                }
                val started = TriggerEngine.ensureStarted(context, "wake_receiver")
                if (started) TriggerService.start(context)
                TriggerStore.writeStatus(context)
                TriggerStore.log(context, "-", "import", "wake", "-",
                    if (started) "armed" else "not_started",
                    "schedules=${config.schedules.size} enabled=${config.enabled}")
            } catch (error: Exception) {
                Log.e("TriggerWakeReceiver", "wake import failed", error)
                runCatching {
                    TriggerStore.log(context, "-", "import", "wake", "-",
                        "failed", error.message ?: error.javaClass.simpleName)
                    TriggerStore.writeStatus(context)
                }
            } finally {
                pending.finish()
            }
        }, "operit-trigger-wake").start()
    }
}
