package app.operit

import android.app.NotificationManager
import android.app.Service
import app.operit.core.tools.system.ScreenCaptureService
import app.operit.keep_alive.KeepAliveServiceHost
import app.operit.voice.VoiceFloatingWindowLauncher
import app.operit.voice.WakeListeningController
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
        private const val notificationChannelId = "operit_core_runtime"
        private const val notificationId = 2401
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
        if (!exiting.compareAndSet(false, true)) return
        Log.i(TAG, "Exit requested from notification")
        Thread({
            try {
                runtimeHost.destroy()
            } catch (error: Throwable) {
                Log.e(TAG, "Runtime destroy during exit failed", error)
            }
            mainHandler.post { finishExit() }
        }, "operit-exit").start()
    }

    /** Stops every main-process service and activity, then terminates the process. */
    private fun finishExit() {
        try {
            runCatching { ScreenCaptureService.stop(applicationContext) }
                .onFailure { Log.e(TAG, "Stopping screen capture during exit failed", it) }
            runCatching { stopService(Intent(applicationContext, PluginSdkService::class.java)) }
                .onFailure { Log.e(TAG, "Stopping plugin SDK service during exit failed", it) }
            runCatching {
                stopService(
                    Intent().setClassName(
                        packageName,
                        "app.operit.shizuku.EmbeddedShizukuPairingService",
                    ),
                )
            }.onFailure { Log.e(TAG, "Stopping pairing service during exit failed", it) }
            runCatching { MainActivity.currentActivity()?.finishAndRemoveTask() }
                .onFailure { Log.e(TAG, "Finishing activity during exit failed", it) }
            runCatching { HostEventBridge.clear(applicationContext) }
                .onFailure { Log.e(TAG, "Clearing host event receivers during exit failed", it) }
            runCatching { KeepAliveServiceHost.detach(this) }
                .onFailure { Log.e(TAG, "Detaching keep-alive during exit failed", it) }
            runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
                .onFailure { Log.e(TAG, "Removing foreground notification during exit failed", it) }
            runCatching {
                getSystemService(NotificationManager::class.java)?.cancelAll()
            }.onFailure { Log.e(TAG, "Cancelling notifications during exit failed", it) }
            stopSelf()
        } finally {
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
