package app.operit.trigger

import android.content.Context
import android.content.Intent
import android.util.Log
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel
import org.json.JSONArray
import org.json.JSONObject

/**
 * Dart bridge for the Scheduler panel. Dart owns the schedule definitions,
 * native code owns firing them with the process dead, after reboot, at the
 * exact time, as agent execution. Sync replaces only scheduler-owned
 * schedules, identified by the scheduler: prefix. Webhook routes, polls and
 * agent-created schedules are untouched.
 */
class TriggerChannel(
    private val context: Context,
    messenger: BinaryMessenger,
) {
    private val channel = MethodChannel(messenger, CHANNEL_NAME)

    init {
        channel.setMethodCallHandler { call, result ->
            try {
                when (call.method) {
                    "syncScheduler" -> {
                        val json = call.argument<String>("schedules") ?: "[]"
                        result.success(syncScheduler(context, json))
                    }
                    "status" -> result.success(statusJson(context))
                    "openSettings" -> {
                        context.startActivity(
                            Intent(context, TriggerSettingsActivity::class.java)
                                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                        )
                        result.success(true)
                    }
                    "testDelivery" -> {
                        val routeId = call.argument<String>("routeId") ?: "generic"
                        result.success(testDelivery(context, routeId))
                    }
                    "ensureStarted" -> {
                        TriggerEngine.clearExited(context)
                        TriggerEngine.clearStopped(context)
                        val started = TriggerEngine.ensureStarted(context, "dart")
                        TriggerService.start(context)
                        result.success(started)
                    }
                    "disableSchedule", "enableSchedule", "deleteSchedule" -> {
                        val scheduleId = call.argument<String>("id")?.trim().orEmpty()
                        if (scheduleId.isEmpty()) {
                            result.error("TRIGGER_ERROR", "schedule id is required", null)
                        } else {
                            result.success(
                                scheduleAction(context, call.method, scheduleId),
                            )
                        }
                    }
                    else -> result.notImplemented()
                }
            } catch (error: Exception) {
                Log.e(TAG, "trigger channel ${call.method} failed", error)
                result.error("TRIGGER_ERROR", error.message, null)
            }
        }
    }

    fun clear() = channel.setMethodCallHandler(null)

    companion object {
        private const val TAG = "TriggerChannel"
        const val CHANNEL_NAME = "operit/background_triggers"
        const val SCHEDULER_PREFIX = "scheduler:"

        fun statusJson(context: Context): String {
            // Status must reflect a pending import, not stale config:
            // consume import.json and arm before reporting.
            runCatching {
                TriggerStore.importDefinitions(context)
                if (TriggerEngine.ensureStarted(context, "channel_status")) {
                    TriggerService.start(context)
                }
                TriggerStore.writeStatus(context)
            }
            val config = TriggerStore.load(context)
            return JSONObject()
                .put("enabled", config.enabled)
                .put("exited", config.exited)
                .put("stoppedByUser", config.stoppedByUser)
                .put("hasWork", config.hasWork())
                .put("running", TriggerEngine.isRunning())
                .put("serverListening", TriggerEngine.isServerListening())
                .put("watchdogArmed", TriggerEngine.isWatchdogArmed())
                .put("networkValidated", TriggerEngine.isNetworkValidated())
                .put("fcmCompiledIn", FcmWakeBridge.isCompiledIn())
                .put("fcmConfigured", FcmWakeBridge.isConfigured(context))
                .put("fcmTokenPresent", config.fcmToken.isNotBlank())
                .put("port", config.port)
                .put("bindMode", config.bindMode.name)
                .put("exactAlarmsAllowed", TriggerEngine.canExact(context))
                .put("batteryExempt", TriggerEngine.isBatteryExempt(context))
                .put("pendingCount", TriggerStore.pending(context).size)
                .put("ackPendingCount", TriggerStore.pending(context).size)
                .put("nextFireAtMillis", config.schedules.filter { it.enabled && it.nextFireAtMillis > 0 }.minOfOrNull { it.nextFireAtMillis } ?: 0)
                .put("schedulesArmed", JSONArray(config.schedules.filter { it.enabled && it.nextFireAtMillis > 0 }.map { it.id }))
                .put("schedules", JSONArray(config.schedules.map { JSONObject().put("id", it.id).put("enabled", it.enabled).put("exact", it.exact).put("nextFireAtMillis", it.nextFireAtMillis).put("lastFiredAtMillis", it.lastFiredAtMillis) }))
                .put("routes", JSONArray(config.routes.map { JSONObject().put("id", it.id).put("kind", it.kind.name).put("enabled", it.enabled) }))
                .put("pollCount", config.polls.count { it.enabled })
                .put("ntfyCount", config.ntfy.count { it.enabled })
                .put("foregroundServiceRunning", TriggerEngine.isRunning())
                .put("expeditedWork", "unique expedited work with run-as-normal fallback")
                .put("controlListening", TriggerControlServer.isListening())
                .put("deliveryLog", TriggerStore.deliveryLog(context))
                .put("addresses", JSONArray(TriggerNetwork.addresses().map {
                    JSONObject().put("interface", it.first).put("address", it.second)
                        .put("tailscale", TriggerNetwork.isTailscale(it.second))
                }))
                .put("unifiedPushEndpoint", config.unifiedPushEndpoint)
                .put("unifiedPushDistributors",
                    JSONArray(UnifiedPushReceiver.installedDistributors(context)))
                .toString()
        }

        /**
         * True disable, enable and delete for one schedule from the
         * Flutter Background Triggers panel. Same engine operations
         * as the control server, so alarm, pending and latch
         * semantics match everywhere. Returns a JSON proof string.
         */
        fun scheduleAction(context: Context, action: String, scheduleId: String): String =
            when (action) {
                "disableSchedule" -> {
                    val schedule = TriggerEngine.setScheduleEnabled(
                        context, scheduleId, enabled = false,
                    ) ?: throw IllegalArgumentException("schedule not found: $scheduleId")
                    JSONObject().put("ok", true).put("disabled", true)
                        .put("schedule", schedule.toJson()).toString()
                }
                "enableSchedule" -> {
                    val schedule = TriggerEngine.setScheduleEnabled(
                        context, scheduleId, enabled = true,
                    ) ?: throw IllegalArgumentException("schedule not found: $scheduleId")
                    JSONObject().put("ok", true).put("enabledSchedule", true)
                        .put("schedule", schedule.toJson()).toString()
                }
                "deleteSchedule" -> {
                    val (existed, pendingRemoved) =
                        TriggerEngine.deleteSchedule(context, scheduleId)
                    JSONObject().put("ok", true).put("deleted", existed)
                        .put("existed", existed).put("scheduleId", scheduleId)
                        .put("pendingRemoved", pendingRemoved).toString()
                }
                else -> throw IllegalArgumentException("unknown schedule action: $action")
            }

        fun testDelivery(context: Context, routeId: String): Boolean {
            val config = TriggerStore.load(context)
            val route = config.route(routeId) ?: return false
            TriggerEngine.clearExited(context)
            TriggerEngine.clearStopped(context)
            TriggerService.start(context)
            TriggerEngine.ensureStarted(context, "test")
            return TriggerEngine.dispatch(context, TriggerEngine.makeEvent(
                routeId = route.id, kind = "test", event = "test_delivery",
                chatId = route.chatId, template = route.promptTemplate,
                payload = JSONObject()
                    .put("test", true)
                    .put("message", "Test delivery from Operit 3 background triggers")
                    .toString(),
                wake = route.wake,
            ))
        }

        /**
         * Converts Scheduler panel entries to native schedules. Every kind
         * executes the agent. Notify and reminder also post a notification.
         * Manual entries get no alarm and fire only from Run now or a test.
         */
        fun syncScheduler(context: Context, schedulesJson: String): Int {
            val entries = JSONArray(schedulesJson)
            val converted = mutableListOf<ScheduleTarget>()
            for (index in 0 until entries.length()) {
                val entry = entries.getJSONObject(index)
                val id = SCHEDULER_PREFIX + entry.optString("id")
                val kind = entry.optString("kind", "daily")
                val action = entry.optString("action", "notify")
                val hour = entry.optInt("hour", 9).coerceIn(0, 23)
                val minute = entry.optInt("minute", 0).coerceIn(0, 59)
                val prompt = entry.optString("prompt")
                val title = entry.optString("title")
                val template = buildString {
                    if (title.isNotBlank()) append("Scheduled automation: $title\n")
                    append(prompt)
                    append("\n\nSchedule {route} fired at {time}. Delivery id: {deliveryId}.")
                    append(" Execute this now with your tools in the background.")
                }
                val base = ScheduleTarget(
                    id = id,
                    enabled = entry.optBoolean("enabled", true) && kind != "manual",
                    exact = entry.optBoolean("exact", true),
                    chatId = entry.optString("chatId", ""),
                    promptTemplate = template,
                    wake = WakeOptions(
                        notify = action != "executeInChat",
                        openApp = entry.optBoolean("openApp", false),
                        floating = entry.optBoolean("floating", false),
                        notifyReply = entry.optBoolean("notifyReply", true),
                    ),
                    missedPolicy = entry.optString("missedPolicy", "catch_up_once"),
                    maxCatchUp = entry.optInt("maxCatchUp", 10),
                    retryCount = entry.optInt("retryCount", 0),
                    retryDelaySeconds = entry.optLong("retryDelaySeconds", 60),
                    cron = entry.optString("cron", ""),
                )
                val snoozedUntil = entry.optLong("snoozedUntilMs", 0)
                val target = when {
                    snoozedUntil > System.currentTimeMillis() ->
                        base.copy(atMillis = snoozedUntil)
                    base.cron.isNotBlank() -> base
                    kind == "interval" -> base.copy(
                        intervalSeconds = entry.optLong("intervalSeconds", 3600)
                            .coerceAtLeast(5),
                    )
                    kind == "once" -> {
                        val at = entry.optLong("atMillis", 0)
                        if (at > 0) base.copy(atMillis = at)
                        else base.copy(
                            atMillis = TriggerCron.nextDaily(
                                "%02d:%02d".format(hour, minute),
                                System.currentTimeMillis(),
                            ),
                        )
                    }
                    kind == "hourly" -> base.copy(cron = "$minute * * * *")
                    kind == "daily" -> base.copy(
                        dailyTime = "%02d:%02d".format(hour, minute),
                    )
                    else -> base.copy(enabled = false)
                }
                converted.add(target)
            }
            runCatching { TriggerStore.importDefinitions(context) }
            val config = TriggerStore.load(context)
            val kept = config.schedules.filter { !it.id.startsWith(SCHEDULER_PREFIX) }
            val removed = config.schedules
                .filter { it.id.startsWith(SCHEDULER_PREFIX) }
                .map { it.id }.toSet() - converted.map { it.id }.toSet()
            for (id in removed) {
                TriggerEngine.cancelScheduleAlarm(context, id)
                TriggerStore.removePendingForSchedule(context, id)
            }
            // Preserve next fire and last fired for unchanged definitions so a
            // sync on every app open never pushes a slot out or refires it.
            val merged = converted.map { target ->
                val old = config.schedules.firstOrNull { it.id == target.id }
                if (old == null) target else target.copy(
                    // A disabled Scheduler entry shows next-fire none,
                    // never the stale slot from before it was turned off.
                    nextFireAtMillis = if (target.enabled) old.nextFireAtMillis else 0,
                    lastFiredAtMillis = old.lastFiredAtMillis,
                )
            }
            TriggerStore.update(context) { it.copy(schedules = kept + merged) }
            val heldOff = TriggerStore.load(context).isHeldOff()
            if (!heldOff) {
                for (target in merged) TriggerEngine.armSchedule(context, target)
                if (merged.any { it.enabled }) {
                    TriggerEngine.armWatchdog(context)
                    TriggerWorker.enqueueUnique(context)
                    TriggerService.start(context)
                }
            } else {
                Log.i(TAG, "scheduler synced while held off, alarms not armed")
            }
            Log.i(TAG, "scheduler synced count=${merged.size} armed=${merged.count { it.enabled }}")
            return merged.size
        }
    }
}
