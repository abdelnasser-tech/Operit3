package app.operit.trigger

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * WorkManager backstop. Unique work, so boot, settings, alarms and app open
 * can all enqueue without ever creating a second keeper. Periodic work has
 * a platform minimum interval of 15 minutes, so it is the safety net that
 * re-arms alarms and catches up missed work after process death or reboot.
 * Exact alarms carry the precise times. Neither needs root or Shevery.
 */
class TriggerWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val context = applicationContext
        return try {
            val config = TriggerStore.importDefinitions(context)
            if (config.exited) {
                Log.i(TAG, "worker skipped, exited latch set")
                return Result.success()
            }
            TriggerEngine.armAll(context, config)
            TriggerEngine.catchUpMissed(context, TriggerStore.load(context))
            TriggerEngine.replayPending(context)
            val now = System.currentTimeMillis()
            for (poll in TriggerStore.load(context).polls) {
                if (poll.enabled && poll.intervalSeconds > 0 && poll.nextPollAtMillis <= now) {
                    TriggerEngine.pollOnce(context, poll.id)
                }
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

    companion object {
        private const val TAG = "TriggerWorker"
        private const val PERIODIC_NAME = "operit-background-triggers-periodic"
        private const val ONETIME_NAME = "operit-background-triggers-ensure"

        fun enqueueUnique(context: Context) {
            val appContext = context.applicationContext
            if (TriggerStore.load(appContext).exited) return
            val manager = WorkManager.getInstance(appContext)
            val periodic = PeriodicWorkRequestBuilder<TriggerWorker>(15, TimeUnit.MINUTES)
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build(),
                )
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .addTag(PERIODIC_NAME)
                .build()
            manager.enqueueUniquePeriodicWork(
                PERIODIC_NAME, ExistingPeriodicWorkPolicy.KEEP, periodic,
            )
            val oneTime = OneTimeWorkRequestBuilder<TriggerWorker>()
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
