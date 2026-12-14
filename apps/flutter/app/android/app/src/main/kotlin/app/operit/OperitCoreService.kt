package app.operit

import android.app.NotificationManager
import android.app.Service
import app.operit.core.tools.system.ScreenCaptureService
import app.operit.keep_alive.KeepAliveServiceHost
import app.operit.voice.VoiceFloatingWindowLauncher
import app.operit.voice.WakeListeningController
import app.operit.trigger.TriggerEngine
import app.operit.trigger.TriggerService
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import android.util.Log
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.system.exitProcess

class OperitCoreService : Service() {
    companion object {
        private const val TAG = "OperitCoreService"

        // Log tag for the notification Exit action. Every exit step
        // logs under this tag, so a tap that does nothing visible is
        // still reportable exactly: grep NotificationExit.
        private const val EXIT_TAG = "NotificationExit"
        private const val notificationChannelId = "operit_core_runtime"
        private const val notificationId = 2401

        // Upper bound on waiting for the native Runtime to destroy
        // itself after Exit. A hung destroy must not leave the app
        // half-exited with its notification gone but the process (and
        // its alarms) still alive: after this, finishExit runs anyway
        // and kills the process.
        private const val RUNTIME_DESTROY_TIMEOUT_MS = 5_000L
        private const val actionStart = "app.operit.action.START_CORE_RUNTIME"

        /** Starts the process-level Core foreground service. */
        fun start(context: Context) {
            val applicationContext = context.applicationContext
            val intent = Intent(applicationContext, OperitCoreService::class.java).apply {
                action = actionStart
            }
            startService(applicationContext, intent)
        }

        /** Starts the Android service using the required foreground-service API. */
        private fun startService(applicationContext: Context, intent: Intent) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                applicationContext.startForegroundService(intent)
            } else {
                applicationContext.startService(intent)
            }
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val runtimeStartRequested = AtomicBoolean(false)
    private val destroyed = AtomicBoolean(false)
    private val exiting = AtomicBoolean(false)

    // finishExit runs exactly once, from whichever comes first: the
    // Runtime destroy thread finishing, or the destroy timeout.
    private val exitFinished = AtomicBoolean(false)
    private lateinit var runtimeHost: AndroidRuntimeHost
    private var wakeController: WakeListeningController? = null

    /** Creates the foreground service and starts the persistent Runtime. */
    override fun onCreate() {
        super.onCreate()
        runtimeHost = AndroidCoreRuntime.get(applicationContext)
        KeepAliveServiceHost.attach(
            this,
            notificationChannelId,
            notificationId,
            getString(R.string.operit_core_service_name),
            getString(R.string.operit_core_service_status),
            R.drawable.ic_stat_operit,
            getString(R.string.service_exit),
        )
        wakeController = WakeListeningController(applicationContext).also { it.start() }
        TriggerEngine.ensureStarted(applicationContext, "core_service")
        TriggerService.start(applicationContext)
        ensureRuntimeStarted()
    }

    /** Keeps the Core service active across task removal and process recreation. */
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == KeepAliveServiceHost.EXIT_ACTION) {
            exitApplication()
            return START_NOT_STICKY
        }
        if (exiting.get()) return START_NOT_STICKY
        wakeController?.apply()
        ensureRuntimeStarted()
        when (intent?.action) {
            KeepAliveServiceHost.VOICE_FLOATING_ACTION -> {
                // Operit 1 voice floating window notification action.
                VoiceFloatingWindowLauncher.open(applicationContext, wakeLaunched = false)
            }
            KeepAliveServiceHost.TOGGLE_WAKE_ACTION -> {
                // Operit 1 Turn on wake or Turn off wake notification action.
                val controller = wakeController
                    ?: WakeListeningController(applicationContext).also {
                        wakeController = it
                        it.start()
                    }
                controller.toggle()
            }
            KeepAliveServiceHost.STOP_WORK_ACTION -> {
                val workId = requireNotNull(intent.getStringExtra(KeepAliveServiceHost.WORK_ID_EXTRA))
                runtimeHost.stopBackgroundWork(workId)
            }
            KeepAliveServiceHost.DISMISS_WORK_ACTION -> {
                val workId = requireNotNull(intent.getStringExtra(KeepAliveServiceHost.WORK_ID_EXTRA))
                KeepAliveServiceHost.dismissWork(workId)
            }
        }
        return START_STICKY
    }

    /** Exposes no binder because Flutter communicates through its platform channel. */
    override fun onBind(intent: Intent?): IBinder? = null

    /** Releases Android event receivers owned by the foreground service. */
    override fun onDestroy() {
        destroyed.set(true)
        wakeController?.destroy()
        wakeController = null
        HostEventBridge.clear(applicationContext)
        KeepAliveServiceHost.detach(this)
        super.onDestroy()
    }

    /**
     * Exits the whole app from the notification Exit action, like Operit 1.
     *
     * The native Runtime is destroyed first, on a plain background thread
     * because destroy shuts down the Runtime executor. The process is killed
     * only after the foreground service has been stopped and removed, so
     * Android does not restart this sticky service and no notification is
     * left pointing at a dead process.
     */
    private fun exitApplication() {
        if (!exiting.compareAndSet(false, true)) {
            Log.w(EXIT_TAG, "event=exit_ignored_already_exiting")
            return
        }
        Log.i(EXIT_TAG, "event=exit_requested source=notification")
        // Bounded wait: if destroy hangs (a wedged native call), the
        // timeout forces finishExit instead of leaving Exit undone.
        mainHandler.postDelayed({
            if (!exitFinished.get()) {
                Log.w(
                    EXIT_TAG,
                    "event=runtime_destroy_timeout timeoutMs=$RUNTIME_DESTROY_TIMEOUT_MS",
                )
            }
            finishExit()
        }, RUNTIME_DESTROY_TIMEOUT_MS)
        Thread({
            try {
                Log.i(EXIT_TAG, "event=runtime_destroy_start")
                runtimeHost.destroy()
                Log.i(EXIT_TAG, "event=runtime_destroy_done")
            } catch (error: Throwable) {
                Log.e(EXIT_TAG, "event=runtime_destroy_failed", error)
            }
            mainHandler.post { finishExit() }
        }, "operit-exit").start()
    }

    /** Stops every main-process service and activity, then terminates the process. */
    private fun finishExit() {
        if (!exitFinished.compareAndSet(false, true)) {
            Log.w(EXIT_TAG, "event=finish_exit_ignored_already_finished")
            return
        }
        Log.i(EXIT_TAG, "event=finish_exit_start")
        try {
            runCatching { ScreenCaptureService.stop(applicationContext) }
                .onFailure { Log.e(EXIT_TAG, "event=stop_screen_capture_failed", it) }
            runCatching { stopService(Intent(applicationContext, PluginSdkService::class.java)) }
                .onFailure { Log.e(EXIT_TAG, "event=stop_plugin_sdk_failed", it) }
            runCatching {
                stopService(
                    Intent().setClassName(
                        packageName,
                        "app.operit.shizuku.EmbeddedShizukuPairingService",
                    ),
                )
            }.onFailure { Log.e(EXIT_TAG, "event=stop_pairing_failed", it) }
            runCatching { MainActivity.currentActivity()?.finishAndRemoveTask() }
                .onFailure { Log.e(EXIT_TAG, "event=finish_activity_failed", it) }
            runCatching { TriggerEngine.onExit(applicationContext) }
                .onFailure { Log.e(EXIT_TAG, "event=stop_triggers_failed", it) }
            // Host-event (ToolPkg timer/interval) alarms are separate
            // from trigger alarms: without cancelling them here, the
            // next alarm resurrects the process and the Core service
            // right after Exit. Persisted schedules are kept, so an
            // explicit reopen re-arms them from stored state.
            runCatching {
                val cancelled = AndroidHostEventScheduler.cancelAllAlarms(applicationContext)
                Log.i(EXIT_TAG, "event=cancel_host_event_alarms count=$cancelled")
            }.onFailure { Log.e(EXIT_TAG, "event=cancel_host_event_alarms_failed", it) }
            runCatching { HostEventBridge.clear(applicationContext) }
                .onFailure { Log.e(EXIT_TAG, "event=clear_host_events_failed", it) }
            runCatching { KeepAliveServiceHost.detach(this) }
                .onFailure { Log.e(EXIT_TAG, "event=detach_keep_alive_failed", it) }
            runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
                .onFailure { Log.e(EXIT_TAG, "event=remove_foreground_failed", it) }
            runCatching {
                getSystemService(NotificationManager::class.java)?.cancelAll()
            }.onFailure { Log.e(EXIT_TAG, "event=cancel_notifications_failed", it) }
            stopSelf()
        } finally {
            Log.i(EXIT_TAG, "event=process_exit pid=${Process.myPid()}")
            Process.killProcess(Process.myPid())
            exitProcess(0)
        }
    }

    /** Starts Runtime initialization once and installs system event receivers. */
    private fun ensureRuntimeStarted() {
        if (exiting.get()) return
        if (!runtimeHost.isStorageConfigured()) {
            Log.i(TAG, "Core Runtime startup waiting for Flutter storage roots")
            return
        }
        if (!runtimeStartRequested.compareAndSet(false, true)) {
            return
        }
        runtimeHost.runBackground {
            try {
                runtimeHost.ensureRuntimeHandle()
                mainHandler.post {
                    if (!destroyed.get()) {
                        HostEventBridge.startHostEventReceivers(
                            applicationContext,
                            runtimeHost::emitRuntimeEvent,
                        )
                    }
                }
            } catch (error: Throwable) {
                Log.e(TAG, "Core Runtime startup failed", error)
                mainHandler.post { stopSelf() }
                NativeCrashActivity.start(
                    applicationContext,
                    "Core Runtime startup failed\n\n${error.stackTraceToString()}",
                )
            }
        }
    }

}
