package app.operit.trigger

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import app.operit.R

/**
 * Foreground service holding the webhook server, ntfy streams and poll loop.
 * Its notification has Open, Settings and Stop actions. Stop turns triggers
 * off. The Core notification Exit action sets the exited latch and cancels
 * alarms and work, so nothing resurrects after Exit.
 */
class TriggerService : Service() {
    override fun onCreate() {
        super.onCreate()
        startForegroundWithNotification()
        if (!TriggerEngine.ensureStarted(applicationContext, "service")) {
            stopSelf()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                TriggerStore.update(applicationContext) { it.copy(enabled = false) }
                TriggerEngine.stop(applicationContext, "notification_stop")
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_RESTART -> TriggerEngine.restart(applicationContext, "service_restart")
            else -> {
                startForegroundWithNotification()
                if (!TriggerEngine.ensureStarted(applicationContext, "service_start")) {
                    stopSelf()
                    return START_NOT_STICKY
                }
            }
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        // Process death and task removal land here. Alarms, unique work and
        // the boot receiver re-arm everything. The engine itself keeps its
        // single-instance state for the next start in this process.
        Log.i(TAG, "trigger service destroyed, alarms and work stay armed")
        super.onDestroy()
    }

    private fun startForegroundWithNotification() {
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Background triggers",
                    NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Webhook, push, polling and schedule triggers"
                },
            )
        }
        val config = TriggerStore.load(applicationContext)
        val openIntent = packageManager.getLaunchIntentForPackage(packageName)
            ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val settingsIntent = Intent(applicationContext, TriggerSettingsActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val stopIntent = Intent(applicationContext, TriggerService::class.java)
            .setAction(ACTION_STOP)
        fun pending(request: Int, intent: Intent?, service: Boolean = false): PendingIntent? {
            if (intent == null) return null
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            return if (service) PendingIntent.getService(this, request, intent, flags)
            else PendingIntent.getActivity(this, request, intent, flags)
        }
        val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_operit)
            .setContentTitle("Operit 3 background triggers")
            .setContentText(
                "Webhook port ${config.port}, ${config.schedules.count { it.enabled }} schedules, " +
                    "${config.polls.count { it.enabled }} polls",
            )
            .setContentIntent(pending(1, openIntent))
            .addAction(0, "Settings", pending(2, settingsIntent))
            .addAction(0, "Stop", pending(3, stopIntent, service = true))
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    companion object {
        private const val TAG = "TriggerService"
        private const val CHANNEL_ID = "operit_background_triggers_service"
        private const val NOTIFICATION_ID = 2402
        const val ACTION_STOP = "app.operit3.trigger.STOP"
        const val ACTION_RESTART = "app.operit3.trigger.RESTART"

        fun start(context: Context) {
            val appContext = context.applicationContext
            val config = TriggerStore.load(appContext)
            if (config.exited) return
            val hasWork = config.enabled || config.schedules.any { it.enabled } ||
                config.polls.any { it.enabled } || config.ntfy.any { it.enabled }
            if (!hasWork) return
            val intent = Intent(appContext, TriggerService::class.java)
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    appContext.startForegroundService(intent)
                } else {
                    appContext.startService(intent)
                }
            }.onFailure {
                // Background foreground-service starts are restricted on newer
                // Android. Alarms, boot and expedited work are the allowed
                // entry points and they call this from a permitted context.
                Log.w(TAG, "foreground service start deferred: ${it.message}")
            }
        }
    }
}
