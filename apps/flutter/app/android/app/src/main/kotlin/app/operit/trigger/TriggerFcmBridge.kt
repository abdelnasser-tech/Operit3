package app.operit.trigger

import android.content.Context
import android.util.Log
import app.operit.BuildConfig

/**
 * Optional FCM high priority wake, compiled in only with the
 * operitFcm Gradle property. The default build carries no Firebase
 * dependency, no google-services.json and no fake token: settings
 * reports FCM as not compiled in. An FCM build adds
 * firebase-messaging and the src/fcm source set, and the user enters
 * the values from their own Firebase project. This bridge reaches
 * that code by reflection so the main source set never references
 * Firebase classes.
 */
object FcmWakeBridge {
    private const val TAG = "FcmWakeBridge"

    fun isCompiledIn(): Boolean = BuildConfig.OPERIT_FCM_ENABLED

    fun isConfigured(context: Context): Boolean {
        val config = TriggerStore.load(context)
        return config.fcmEnabled && config.fcmApiKey.isNotBlank() &&
            config.fcmAppId.isNotBlank() && config.fcmProjectId.isNotBlank() &&
            config.fcmSenderId.isNotBlank()
    }

    /** Initializes Firebase from settings values when compiled in. */
    fun initIfCompiled(context: Context): Boolean {
        if (!isCompiledIn() || !isConfigured(context)) return false
        return runCatching {
            val clazz = Class.forName("app.operit.trigger.FcmWake")
            val instance = clazz.getField("INSTANCE").get(null)
            clazz.getMethod("init", Context::class.java)
                .invoke(instance, context.applicationContext) as Boolean
        }.onFailure { Log.w(TAG, "FCM init failed", it) }.getOrDefault(false)
    }
}
