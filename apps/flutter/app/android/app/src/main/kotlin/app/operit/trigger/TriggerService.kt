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
                // Stop is the user turning triggers off. Latch it so the
                // watchdog, worker and boot do not resurrect the service
                // until triggers are turned back on in settings.
                TriggerEngine.turnOff(applicationContext)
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

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Swipe-away must not kill background triggers. stopWithTask is
        // false in the manifest; this re-arms the watchdog and unique
        // work in case an OEM kills the service with the task anyway.
        Log.i(TAG, "task removed, triggers stay armed")
        recover("task_removed")
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        // Unexpected destroy (OEM kill, system reclaim) recovers through
        // a near watchdog alarm plus expedited unique work. Exit and
        // Stop set their latches before stopSelf, so recovery checks
        // them and stays off in those cases. START_STICKY also asks the
        // system to recreate this service with a null intent.
        Log.i(TAG, "trigger service destroyed")
        recover("destroyed")
        super.onDestroy()
    }

    private fun recover(reason: String) {
        runCatching {
            val config = TriggerStore.load(applicationContext)
            if (config.isHeldOff() || !config.hasWork()) {
                Log.i(TAG, "no recovery reason=$reason heldOff=${config.isHeldOff()}")
                return
            }
            TriggerEngine.armWatchdog(applicationContext, RECOVERY_DELAY_MS)
            TriggerWorker.enqueueUnique(applicationContext)
            TriggerStore.log(applicationContext, "-", "service", reason, "-",
                "recovery_armed")
        }.onFailure { Log.w(TAG, "service recovery failed reason=$reason", it) }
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
            .addAction(0, "Open", pending(1, openIntent))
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
        private const val RECOVERY_DELAY_MS = 60_000L

        fun start(context: Context) {
            val appContext = context.applicationContext
            if (!TriggerStore.isUserUnlocked(appContext)) return
            val config = TriggerStore.load(appContext)
            if (config.isHeldOff()) return
            if (!config.hasWork()) return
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
