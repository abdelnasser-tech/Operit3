package app.operit

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.Display
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import dev.floating_windows.FloatingWindowsPlugin
import app.operit.voice.WakeWordChannel
import app.operit.trigger.TriggerChannel
import app.operit.trigger.TriggerControlServer
import app.operit.trigger.TriggerEngine
import app.operit.trigger.TriggerService

class MainActivity : FlutterActivity() {
    /** Selects the runtime fixed by this APK's build configuration. */
    val isExternalRuntime: Boolean get() = BuildConfig.OPERIT_EXTERNAL_RUNTIME
    companion object {
        private const val TAG = "OperitMainActivity"
        const val NOTIFICATION_ACTIVATION_EXTRA = "app.operit.notificationActivation"
        @Volatile private var activeActivity: MainActivity? = null

        fun currentActivity(): MainActivity? = activeActivity
    }

    private lateinit var runtimeHost: AndroidRuntimeHost
    private lateinit var ownerSystem: OwnerSystemCapabilityChannel
    private lateinit var runtimeRouter: RuntimeMethodChannelRouter
    private lateinit var nativeCrashChannel: NativeCrashChannel
    private lateinit var incomingFileChannel: IncomingFileChannel
    private lateinit var taskerChannel: TaskerChannel
    private lateinit var triggerChannel: TriggerChannel
    internal val documentPickerRequest = DocumentPickerRequest()
    private var pendingNotificationActivation: Map<String, String>? = null
    private var notificationActivationReceiverReady = false

    /** Initializes the runtime host while Flutter owns the system bar layout. */
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        activeActivity = this
        recordNotificationActivation(intent)
        incomingFileChannel.receive(intent)
        requestHighestRefreshRate()
        ScrollCaptureSupport.register(this)
    }

    /** Refreshes host activity state without overriding Flutter system bars. */
    override fun onResume() {
        super.onResume()
        activeActivity = this
        requestHighestRefreshRate()
        // Re-register scroll capture: FlutterView may attach or replace
        // views after onCreate, and Samsung picks the best candidate.
        ScrollCaptureSupport.register(this)
        // Consume a pending trigger import.json on every resume: the
        // agent ToolPkg writes it from a terminal that may not be able
        // to broadcast to Android (proot), and opening the Flutter
        // Scheduler panel does not recreate this activity. Dec 14,
        // 2026 reply 17: import regenerated, settings opened, status
        // enabled:false, schedulesArmed empty, zero alarms.
        Thread({
            runCatching {
                TriggerControlServer.ensureStarted(applicationContext, "resume")
                if (TriggerEngine.ensureStarted(applicationContext, "resume")) {
                    TriggerService.start(applicationContext)
                }
            }
        }, "operit-trigger-resume").start()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) ScrollCaptureSupport.register(this)
    }

    override fun onDestroy() {
        if (activeActivity === this) {
            activeActivity = null
        }
        super.onDestroy()
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        val runtimeHost = ensureRuntimeHost()
        val ownerSystem = ensureOwnerSystem(runtimeHost)
        FloatingWindowsPlugin.setEngineConfigurer { childEngine ->
            val childRouter = RuntimeMethodChannelRouter(this, runtimeHost, ownerSystem)
            childRouter.configure(childEngine.dartExecutor.binaryMessenger)
            WakeWordChannel(applicationContext, null)
                .configure(childEngine.dartExecutor.binaryMessenger)
            childEngine.addEngineLifecycleListener(object : FlutterEngine.EngineLifecycleListener {
                override fun onPreEngineRestart() {}
                override fun onEngineWillDestroy() { childRouter.clear() }
            })
        }

        ScrollCaptureSupport.configureChannel(flutterEngine.dartExecutor.binaryMessenger)
        runtimeRouter = RuntimeMethodChannelRouter(this, runtimeHost, ownerSystem)
        runtimeRouter.configure(flutterEngine.dartExecutor.binaryMessenger)
        WakeWordChannel(applicationContext, this)
            .configure(flutterEngine.dartExecutor.binaryMessenger)
        nativeCrashChannel = NativeCrashChannel(this)
        nativeCrashChannel.configure(flutterEngine.dartExecutor.binaryMessenger)
        incomingFileChannel = IncomingFileChannel(this, flutterEngine.dartExecutor.binaryMessenger)
        taskerChannel = TaskerChannel(this, flutterEngine.dartExecutor.binaryMessenger)
        triggerChannel = TriggerChannel(applicationContext, flutterEngine.dartExecutor.binaryMessenger)
        // Explicit user open clears the Exit latch and re-arms triggers.
        // This is also the recovery path after force-stop, which Android
        // will not wake any app from until it is opened once.
        TriggerEngine.clearExited(applicationContext)
        TriggerEngine.ensureStarted(applicationContext, "main_activity")
        TriggerService.start(applicationContext)
    }

    override fun cleanUpFlutterEngine(flutterEngine: FlutterEngine) {
        if (::incomingFileChannel.isInitialized) incomingFileChannel.clear()
        if (::taskerChannel.isInitialized) taskerChannel.clear()
        if (::triggerChannel.isInitialized) triggerChannel.clear()
        try {
            if (::ownerSystem.isInitialized) {
                ownerSystem.release()
            }
            if (::runtimeRouter.isInitialized) {
                runtimeRouter.clear()
            }
        } catch (_: Exception) {
        }
        super.cleanUpFlutterEngine(flutterEngine)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        if (::runtimeRouter.isInitialized &&
            runtimeRouter.onRequestPermissionsResult(requestCode, permissions, grantResults)
        ) {
            return
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    }

    /** Delivers document-picker results to platform channels that own the selected content stream. */
    @Deprecated("Deprecated in Android API 35")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (documentPickerRequest.onActivityResult(requestCode, resultCode, data)) return
        if (::runtimeRouter.isInitialized && runtimeRouter.onActivityResult(requestCode, resultCode)) {
            return
        }
        super.onActivityResult(requestCode, resultCode, data)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        recordNotificationActivation(intent)
        incomingFileChannel.receive(intent)
    }

    /** Rejects accidental local runtime creation from a module client process. */
    fun ensureHostEventRuntimeHandle(): Long {
        check(!isExternalRuntime) { "The module client does not own a local Core" }
        return ensureRuntimeHost().ensureRuntimeHandle()
    }

    fun handleRuntimeHostRequest(methodName: String, payloadJson: String): String {
        return ensureOwnerSystem(ensureRuntimeHost()).handleRuntimeHostRequest(methodName, payloadJson)
    }

    /** Returns and clears the notification activation recorded during application startup. */
    fun takeNotificationActivation(): Map<String, String>? {
        val activation = pendingNotificationActivation
        pendingNotificationActivation = null
        return activation
    }

    /** Marks the Dart notification receiver ready and dispatches the queued activation. */
    fun markNotificationActivationReceiverReady() {
        notificationActivationReceiverReady = true
        val activation = takeNotificationActivation() ?: return
        runtimeRouter.emitNotificationActivation(activation)
    }

    /** Returns the process-level Runtime host shared with the Core service. */
    private fun ensureRuntimeHost(): AndroidRuntimeHost {
        if (!::runtimeHost.isInitialized) {
            runtimeHost = AndroidCoreRuntime.get(applicationContext)
        }
        return runtimeHost
    }

    private fun ensureOwnerSystem(runtimeHost: AndroidRuntimeHost): OwnerSystemCapabilityChannel {
        if (!::ownerSystem.isInitialized) {
            ownerSystem = OwnerSystemCapabilityChannel(this, runtimeHost)
        }
        return ownerSystem
    }

    /** Parses and records the notification activation embedded in one launch intent. */
    private fun recordNotificationActivation(intent: Intent?) {
        val encodedActivation = intent?.getStringExtra(NOTIFICATION_ACTIVATION_EXTRA) ?: return
        when (
            val decoded = NotificationActivationCodec.decode(encodedActivation) { message, error ->
                Log.w(TAG, message, error)
            }
        ) {
            is NotificationActivationDecode.Accepted -> {
                if (notificationActivationReceiverReady && ::runtimeRouter.isInitialized) {
                    runtimeRouter.emitNotificationActivation(decoded.activation)
                    return
                }
                pendingNotificationActivation = decoded.activation
            }
            is NotificationActivationDecode.Rejected ->
                // The activation is discarded (WARN already logged by the codec);
                // the launch itself still proceeds.
                Unit
        }
    }

    private fun requestHighestRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return
        }
        val display = currentDisplay() ?: return
        val currentMode = display.mode ?: return
        val preferredMode =
            display.supportedModes
                .filter {
                    it.physicalWidth == currentMode.physicalWidth &&
                        it.physicalHeight == currentMode.physicalHeight
                }
                .maxByOrNull { it.refreshRate }
                ?: return

        if (preferredMode.modeId == currentMode.modeId) {
            return
        }

        val attributes = window.attributes
        if (attributes.preferredDisplayModeId == preferredMode.modeId) {
            return
        }
        attributes.preferredDisplayModeId = preferredMode.modeId
        window.attributes = attributes
        Log.i(
            TAG,
            "Requested display mode ${preferredMode.physicalWidth}x${preferredMode.physicalHeight}@${preferredMode.refreshRate}Hz",
        )
    }

    @Suppress("DEPRECATION")
    private fun currentDisplay(): Display? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            display
        } else {
            windowManager.defaultDisplay
        }
    }

}
