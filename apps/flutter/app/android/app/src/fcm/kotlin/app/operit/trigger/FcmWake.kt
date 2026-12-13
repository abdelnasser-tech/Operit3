package app.operit.trigger

import android.content.Context
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import org.json.JSONObject
import java.util.UUID

/**
 * FCM high priority wake, compiled only in operitFcm builds.
 *
 * No google-services.json and no google-services plugin: Firebase is
 * initialized programmatically from the values the user copies from
 * their own Firebase project into Background triggers settings.
 * Programmatic FirebaseOptions init is the documented path for
 * runtime-selected projects. The sender server sends a data-only
 * message with android priority high to the registration token shown
 * in settings. High priority FCM is an exemption that may start a
 * foreground service from the background and wakes the device from
 * Doze. A route fetch URL turns the message into an opaque wake: the
 * data payload is only a signal and the agent payload is fetched.
 */
object FcmWake {
    private const val TAG = "FcmWake"

    fun init(context: Context): Boolean {
        val appContext = context.applicationContext
        val config = TriggerStore.load(appContext)
        if (!config.fcmEnabled) return false
        if (config.fcmApiKey.isBlank() || config.fcmAppId.isBlank() ||
            config.fcmProjectId.isBlank() || config.fcmSenderId.isBlank()
        ) {
            Log.w(TAG, "FCM enabled but project values incomplete")
            TriggerStore.log(appContext, "fcm", "fcm", "init", "-",
                "not_configured")
            return false
        }
        return runCatching {
            val existing = FirebaseApp.getApps(appContext)
                .firstOrNull { it.name == FirebaseApp.DEFAULT_APP_NAME }
            if (existing == null) {
                val options = FirebaseOptions.Builder()
                    .setApiKey(config.fcmApiKey)
                    .setApplicationId(config.fcmAppId)
                    .setProjectId(config.fcmProjectId)
                    .setGcmSenderId(config.fcmSenderId)
                    .build()
                FirebaseApp.initializeApp(appContext, options)
            }
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                if (task.isSuccessful) {
                    val token = task.result.orEmpty()
                    if (token.isNotBlank() && token != config.fcmToken) {
                        TriggerStore.update(appContext) { it.copy(fcmToken = token) }
                    }
                    TriggerStore.log(appContext, "fcm", "fcm", "token", "-",
                        "registered")
                } else {
                    Log.w(TAG, "FCM token fetch failed", task.exception)
                    TriggerStore.log(appContext, "fcm", "fcm", "token", "-",
                        "failed", task.exception?.message ?: "unknown")
                }
            }
            true
        }.onFailure { Log.e(TAG, "FCM init failed", it) }.getOrDefault(false)
    }

    fun onToken(context: Context, token: String) {
        if (token.isBlank()) return
        TriggerStore.update(context.applicationContext) { it.copy(fcmToken = token) }
        TriggerStore.log(context, "fcm", "fcm", "token", "-", "rotated")
    }

    fun onMessage(context: Context, message: RemoteMessage) {
        val appContext = context.applicationContext
        val priority = message.priority
        val originalPriority = message.originalPriority
        Log.i(TAG, "FCM message priority=$priority original=$originalPriority " +
            "dataKeys=${message.data.keys}")
        if (!TriggerStore.isUserUnlocked(appContext)) {
            // Direct Boot delivery: defer to the watchdog and unlock
            // catch-up instead of touching credential storage.
            TriggerEngine.armLockedBootWatchdog(appContext)
            return
        }
        val config = TriggerStore.load(appContext)
        if (config.isHeldOff()) {
            TriggerStore.log(appContext, "fcm", "fcm", "message", "-", "held_off")
            return
        }
        val route = config.route("fcm")
            ?: config.routes.firstOrNull { it.kind == RouteKind.FCM && it.enabled }
        if (route == null) {
            TriggerStore.log(appContext, "fcm", "fcm", "message", "-", "no_route")
            return
        }
        val payload = JSONObject(message.data as Map<*, *>).toString()
        val deliveryId = message.messageId?.let { "fcm:$it" }
            ?: "fcm:${UUID.randomUUID()}"
        TriggerEngine.dispatchWake(appContext, route, "fcm", payload, deliveryId)
    }
}

/** Manifest entry point. Data-only messages land here in every state. */
class OperitFcmService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        FcmWake.onToken(applicationContext, token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        FcmWake.onMessage(applicationContext, message)
    }

    override fun onDeletedMessages() {
        super.onDeletedMessages()
        // FCM dropped pending messages, usually after a long offline
        // stretch. Re-arm every layer and replay what is pending.
        TriggerEngine.armWatchdog(applicationContext, 30_000)
        TriggerWorker.enqueueUnique(applicationContext)
        TriggerStore.log(applicationContext, "fcm", "fcm", "deleted", "-",
            "rearmed")
    }
}
