package app.operit.trigger

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import org.json.JSONObject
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
                val config = TriggerStore.importDefinitions(context)
                if (config.exited) {
                    Log.i(TAG, "exited latch set, staying off after $action")
                    return@Thread
                }
                TriggerEngine.armAll(context, config)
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

    companion object {
        private const val TAG = "TriggerBootReceiver"
    }
}

/** Exact and inexact alarm entry point. Fires with the process dead. */
class TriggerAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getStringExtra(EXTRA_ID) ?: return
        val pending = goAsync()
        Thread({
            try {
                Log.i(TAG, "alarm fired action=${intent.action} id=$id")
                when (intent.action) {
                    ACTION_SCHEDULE -> {
                        TriggerService.start(context)
                        TriggerEngine.ensureStarted(context, "alarm:schedule")
                        TriggerEngine.fireSchedule(context, id)
                    }
                    ACTION_POLL -> {
                        TriggerService.start(context)
                        TriggerEngine.ensureStarted(context, "alarm:poll")
                        TriggerEngine.pollOnce(context, id)
                    }
                }
            } catch (error: Exception) {
                Log.e(TAG, "alarm handling failed id=$id", error)
            } finally {
                pending.finish()
            }
        }, "operit-trigger-alarm").start()
    }

    companion object {
        private const val TAG = "TriggerAlarmReceiver"
        const val ACTION_SCHEDULE = "app.operit3.trigger.SCHEDULE"
        const val ACTION_POLL = "app.operit3.trigger.POLL"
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
                val endpoint = intent.getStringExtra(EXTRA_ENDPOINT).orEmpty()
                if (endpoint.isNotBlank()) {
                    TriggerStore.update(context) { it.copy(unifiedPushEndpoint = endpoint) }
                    TriggerStore.log(context, "unifiedpush", "unifiedpush",
                        "endpoint", "-", "registered")
                }
            }
            ACTION_MESSAGE -> {
                if (!fromKnownDistributor(context)) {
                    TriggerStore.log(context, "unifiedpush", "unifiedpush",
                        "message", "-", "untrusted_sender")
                    return
                }
                val bytes = intent.getByteArrayExtra(EXTRA_BYTES) ?: ByteArray(0)
                val payload = bytes.toString(Charsets.UTF_8)
                val config = TriggerStore.load(context)
                val route = config.route("unifiedpush")
                    ?: config.routes.firstOrNull { it.kind == RouteKind.UNIFIED_PUSH && it.enabled }
                if (route == null) {
                    TriggerStore.log(context, "unifiedpush", "unifiedpush",
                        "message", "-", "no_route")
                    return
                }
                TriggerService.start(context)
                TriggerEngine.ensureStarted(context, "unifiedpush")
                TriggerEngine.dispatch(context, TriggerEngine.makeEvent(
                    routeId = route.id, kind = "unifiedpush", event = "message",
                    chatId = route.chatId, template = route.promptTemplate,
                    payload = payload, wake = route.wake,
                    deliveryId = "unifiedpush:${UUID.randomUUID()}",
                ))
            }
            ACTION_REGISTRATION_FAILED, ACTION_UNREGISTERED -> {
                TriggerStore.log(context, "unifiedpush", "unifiedpush",
                    action.substringAfterLast('.').lowercase(), "-", "failed")
            }
        }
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
        const val TOKEN = "operit3-background-triggers"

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
                .putExtra(EXTRA_TOKEN, TOKEN)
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
                    .putExtra(EXTRA_TOKEN, TOKEN),
            )
            TriggerStore.update(context) { it.copy(unifiedPushEndpoint = "") }
        }
    }
}
