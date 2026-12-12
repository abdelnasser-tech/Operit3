package app.operit.voice

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import android.widget.Toast
import app.operit.keep_alive.KeepAliveServiceHost

/**
 * Always-listening wake word service logic, owned by OperitCoreService.
 *
 * STT mode runs the best available on-device recognizer: the Android
 * on-device SpeechRecognizer when the device offers one, otherwise the
 * system recognizer with offline preferred. Recognition restarts
 * continuously, partial results are matched as they arrive, and a match
 * opens the voice floating window and suspends listening until it closes.
 * Personal template mode runs [PersonalWakeListener] over the microphone.
 *
 * Timing ports Operit 1: 3 second trigger debounce, 650 ms recognizer retry,
 * wake toggle turns itself off when microphone permission is missing.
 */
class WakeListeningController(private val context: Context) {
    private val appContext = context.applicationContext
    private val prefs = WakeWordPreferences(appContext)
    private val handler = Handler(Looper.getMainLooper())

    private var recognizer: SpeechRecognizer? = null
    private var recognizerRunning = false
    private var personalListener: PersonalWakeListener? = null
    private var listening = false
    private var destroyed = false
    private var lastTriggerAtMs = 0L
    private var restartDelayMs = 300L
    private var wakeHandoffAtMs = 0L

    @Volatile
    var status: String = "Wake listening is off"
        private set

    private val prefsListener =
        SharedPreferences.OnSharedPreferenceChangeListener { _, _ ->
            handler.post { apply() }
        }

    private val watchdog = object : Runnable {
        override fun run() {
            if (destroyed) return
            val settings = prefs.settings()
            if (settings.alwaysListeningEnabled) {
                val voiceOpen = VoiceFloatingWindowLauncher.isOpen()
                if (voiceOpen && listening) {
                    stopListening()
                    status = "Wake listening paused while the voice window is open"
                } else if (!voiceOpen && !listening) {
                    // Give a wake-launched window time to appear before resuming.
                    val handoffAge = System.currentTimeMillis() - wakeHandoffAtMs
                    if (wakeHandoffAtMs == 0L || handoffAge > 5000L) {
                        wakeHandoffAtMs = 0L
                        startListening(settings)
                    }
                }
                handler.postDelayed(this, 500L)
            }
        }
    }

    fun start() {
        prefs.registerListener(prefsListener)
        apply()
    }

    fun destroy() {
        destroyed = true
        prefs.unregisterListener(prefsListener)
        handler.removeCallbacksAndMessages(null)
        stopListening()
        recognizer?.destroy()
        recognizer = null
    }

    fun isListening(): Boolean = listening

    /** Toggles always listening from the notification action or settings. */
    fun setEnabled(enabled: Boolean) {
        prefs.saveAlwaysListeningEnabled(enabled)
        apply()
    }

    fun toggle() {
        setEnabled(!prefs.settings().alwaysListeningEnabled)
    }

    /** Applies persisted settings. Safe to call on every preference change. */
    fun apply() {
        if (destroyed) return
        if (Looper.myLooper() != Looper.getMainLooper()) {
            handler.post { apply() }
            return
        }
        val settings = prefs.settings()
        KeepAliveServiceHost.refreshNotificationActions()
        if (!settings.alwaysListeningEnabled) {
            stopListening()
            KeepAliveServiceHost.setMicrophoneForeground(false)
            status = "Wake listening is off"
            handler.removeCallbacks(watchdog)
            return
        }
        if (!hasMicrophonePermission()) {
            // Operit 1 turns the toggle off rather than pretending to listen.
            Log.e(TAG, "Wake listening needs microphone permission, turning off")
            prefs.saveAlwaysListeningEnabled(false)
            KeepAliveServiceHost.refreshNotificationActions()
            Toast.makeText(
                appContext,
                "Microphone permission is required for wake listening",
                Toast.LENGTH_LONG,
            ).show()
            stopListening()
            status = "Microphone permission is required for wake listening"
            return
        }
        val promoted = KeepAliveServiceHost.setMicrophoneForeground(true)
        if (!promoted) {
            Log.w(TAG, "Microphone foreground promotion rejected, listening may pause in background")
        }
        handler.removeCallbacks(watchdog)
        handler.post(watchdog)
        if (!VoiceFloatingWindowLauncher.isOpen()) {
            // Restart so phrase, language, mode, and sensitivity changes apply.
            stopListening()
            startListening(settings)
        }
    }

    private fun hasMicrophonePermission(): Boolean =
        appContext.checkSelfPermission(Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    private fun startListening(settings: WakeWordPreferences.Settings) {
        if (listening || destroyed) return
        when (settings.wakeRecognitionMode) {
            WakeWordPreferences.WakeRecognitionMode.PERSONAL_TEMPLATE -> {
                if (prefs.personalWakeTemplates().isEmpty()) {
                    status = "No templates recorded. Personal wake-up is unavailable."
                    Log.w(TAG, status)
                    return
                }
                val listener = PersonalWakeListener(
                    context = appContext,
                    templatesProvider = { prefs.personalWakeTemplates() },
                    sensitivityProvider = { prefs.settings().sensitivity },
                    onTriggered = { similarity ->
                        Log.i(TAG, "Personal wake matched similarity=$similarity")
                        handler.post { onWakeTriggered() }
                    },
                )
                personalListener = listener
                listener.start()
                listening = true
                status = "Wake listening (personal template)"
            }
            WakeWordPreferences.WakeRecognitionMode.STT -> {
                if (!SpeechRecognizer.isRecognitionAvailable(appContext)) {
                    status = "Speech recognition is unavailable on this device"
                    Log.e(TAG, status)
                    return
                }
                listening = true
                status = "Wake listening for \"${settings.wakePhrase}\""
                startRecognizer(settings)
            }
        }
    }

    private fun stopListening() {
        listening = false
        recognizerRunning = false
        runCatching { recognizer?.cancel() }
        personalListener?.stop()
        personalListener = null
    }

    private fun ensureRecognizer(): SpeechRecognizer {
        recognizer?.let { return it }
        val created = if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(appContext)
        ) {
            Log.i(TAG, "Using on-device speech recognizer for wake listening")
            SpeechRecognizer.createOnDeviceSpeechRecognizer(appContext)
        } else {
            Log.i(TAG, "Using system speech recognizer for wake listening, offline preferred")
            SpeechRecognizer.createSpeechRecognizer(appContext)
        }
        created.setRecognitionListener(recognitionListener)
        recognizer = created
        return created
    }

    private fun startRecognizer(settings: WakeWordPreferences.Settings) {
        if (!listening || recognizerRunning || destroyed) return
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(
                RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
            )
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, settings.language)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, appContext.packageName)
        }
        try {
            recognizerRunning = true
            ensureRecognizer().startListening(intent)
        } catch (error: Exception) {
            recognizerRunning = false
            Log.e(TAG, "Wake recognizer start failed", error)
            scheduleRecognizerRestart(650L)
        }
    }

    private fun scheduleRecognizerRestart(delayMs: Long) {
        handler.postDelayed(
            {
                if (listening && !VoiceFloatingWindowLauncher.isOpen()) {
                    startRecognizer(prefs.settings())
                }
            },
            delayMs,
        )
    }

    private fun onWakeTriggered() {
        val now = System.currentTimeMillis()
        if (now - lastTriggerAtMs < 3000L) return
        lastTriggerAtMs = now
        wakeHandoffAtMs = now
        stopListening()
        status = "Wake phrase heard, opening voice window"
        VoiceFloatingWindowLauncher.open(appContext, wakeLaunched = true)
    }

    private fun handleRecognized(texts: List<String>) {
        val settings = prefs.settings()
        for (text in texts) {
            if (text.isBlank()) continue
            Log.d(TAG, "Wake recognition: $text")
            if (
                WakePhraseMatcher.matches(
                    text,
                    settings.wakePhrase,
                    settings.wakePhraseRegexEnabled,
                )
            ) {
                Log.i(TAG, "Wake phrase matched in: $text")
                onWakeTriggered()
                return
            }
        }
    }

    private val recognitionListener = object : RecognitionListener {
        override fun onReadyForSpeech(params: Bundle?) = Unit
        override fun onBeginningOfSpeech() = Unit
        override fun onRmsChanged(rmsdB: Float) = Unit
        override fun onBufferReceived(buffer: ByteArray?) = Unit
        override fun onEndOfSpeech() = Unit
        override fun onEvent(eventType: Int, params: Bundle?) = Unit

        override fun onPartialResults(partialResults: Bundle?) {
            val texts = partialResults
                ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                .orEmpty()
            handleRecognized(texts)
        }

        override fun onResults(results: Bundle?) {
            recognizerRunning = false
            restartDelayMs = 300L
            val texts = results
                ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                .orEmpty()
            handleRecognized(texts)
            if (listening) scheduleRecognizerRestart(300L)
        }

        override fun onError(error: Int) {
            recognizerRunning = false
            if (!listening) return
            when (error) {
                SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> {
                    Log.e(TAG, "Wake recognizer permission error, turning wake off")
                    setEnabled(false)
                }
                SpeechRecognizer.ERROR_NO_MATCH,
                SpeechRecognizer.ERROR_SPEECH_TIMEOUT,
                -> scheduleRecognizerRestart(300L)
                SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> scheduleRecognizerRestart(650L)
                SpeechRecognizer.ERROR_AUDIO,
                SpeechRecognizer.ERROR_CLIENT,
                -> {
                    // Recreate the recognizer, it can wedge after audio errors.
                    runCatching { recognizer?.destroy() }
                    recognizer = null
                    scheduleRecognizerRestart(650L)
                }
                else -> {
                    Log.w(TAG, "Wake recognizer error $error, restarting in ${restartDelayMs}ms")
                    scheduleRecognizerRestart(restartDelayMs)
                    restartDelayMs = (restartDelayMs * 2).coerceAtMost(5000L)
                }
            }
        }
    }

    companion object {
        private const val TAG = "WakeListening"
    }
}
