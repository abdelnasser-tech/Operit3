package app.operit.trigger

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.work.BackoffPolicy
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import app.operit.R
import java.util.concurrent.TimeUnit

/**
 * WorkManager backstop. Unique work, so boot, settings, alarms and app
 * open can all enqueue without ever creating a second keeper. Periodic
 * work has a platform minimum interval of 15 minutes, so it is the
 * safety net that re-arms alarms and catches up missed work after
 * process death or reboot. Exact alarms carry the precise times and
 * the watchdog alarm carries service recovery. Neither needs root or
 * Shevery.
 *
 * The periodic request has no network constraint on purpose: schedule
 * catch-up must run offline after a reboot. Polls inside check
 * connectivity themselves. The one-time request is expedited with a
 * run-as-normal fallback when the expedited quota is exhausted.
 */
class TriggerWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val context = applicationContext
        return try {
            if (!TriggerStore.isUserUnlocked(context)) {
                Log.i(TAG, "worker deferred until unlock")
                return Result.retry()
            }
            val config = TriggerStore.importDefinitions(context)
            if (config.isHeldOff()) {
                Log.i(TAG, "worker skipped heldOff exited=${config.exited} " +
                    "stopped=${config.stoppedByUser}")
                return Result.success()
            }
            TriggerEngine.armAll(context, config)
            TriggerEngine.armWatchdog(context)
            TriggerEngine.catchUpMissed(context, TriggerStore.load(context))
            TriggerEngine.replayPending(context)
            if (isNetworkValidated(context)) {
                val now = System.currentTimeMillis()
                for (poll in TriggerStore.load(context).polls) {
                    if (poll.enabled && poll.intervalSeconds > 0 &&
                        poll.nextPollAtMillis <= now
                    ) {
                        TriggerEngine.pollOnce(context, poll.id)
                    }
                }
            } else {
                Log.i(TAG, "worker offline, polls deferred to connectivity callback")
            }
            TriggerService.start(context)
            TriggerEngine.ensureStarted(context, "worker")
            TriggerStore.log(context, "-", "worker", "run", "-", "ok")
            Result.success()
        } catch (error: Exception) {
            Log.e(TAG, "trigger worker failed", error)
            Result.retry()
        }
    }

    /**
     * Expedited work on Android 11 and lower runs as a foreground
     * service and needs this notification. On Android 12 and higher
     * expedited work is a JobScheduler expedited job.
     */
    override fun getForegroundInfo(): ForegroundInfo {
        val context = applicationContext
        val manager = context.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Background triggers",
                    NotificationManager.IMPORTANCE_LOW),
            )
        }
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_operit)
            .setContentTitle("Operit 3 background triggers")
            .setContentText("Checking schedules, polls and pending deliveries")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIFICATION_ID, notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            ForegroundInfo(NOTIFICATION_ID, notification)
        }
    }

    companion object {
        private const val TAG = "TriggerWorker"
        private const val CHANNEL_ID = "operit_background_triggers_service"
        private const val NOTIFICATION_ID = 2403
        private const val PERIODIC_NAME = "operit-background-triggers-periodic"
        private const val ONETIME_NAME = "operit-background-triggers-ensure"

        fun isNetworkValidated(context: Context): Boolean {
            val manager = context.getSystemService(ConnectivityManager::class.java)
                ?: return false
            val network = manager.activeNetwork ?: return false
            val caps = manager.getNetworkCapabilities(network) ?: return false
            return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        }

        fun enqueueUnique(context: Context) {
            val appContext = context.applicationContext
            if (!TriggerStore.isUserUnlocked(appContext)) return
            val config = TriggerStore.load(appContext)
            if (config.isHeldOff() || !config.hasWork()) return
            val manager = WorkManager.getInstance(appContext)
            val periodic = PeriodicWorkRequestBuilder<TriggerWorker>(15, TimeUnit.MINUTES)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .addTag(PERIODIC_NAME)
                .build()
            manager.enqueueUniquePeriodicWork(
                PERIODIC_NAME, ExistingPeriodicWorkPolicy.KEEP, periodic,
            )
            val oneTime = OneTimeWorkRequestBuilder<TriggerWorker>()
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .addTag(ONETIME_NAME)
                .build()
            manager.enqueueUniqueWork(ONETIME_NAME, ExistingWorkPolicy.KEEP, oneTime)
        }

        fun cancel(context: Context) {
            val manager = WorkManager.getInstance(context.applicationContext)
            manager.cancelUniqueWork(PERIODIC_NAME)
            manager.cancelUniqueWork(ONETIME_NAME)
        }
    }
}
