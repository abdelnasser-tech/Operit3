package app.operit.shizuku

import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.IBinder
import moe.shizuku.api.BinderContainer
import rikka.shizuku.Shizuku
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Native Shevery backend, no Compatibility Stub required.
 *
 * Shevery is a Shizuku fork, package com.hamondev.shevery, whose server speaks the
 * same IShizukuService binder protocol, so the binder it returns can be handed to
 * rikka.shizuku.Shizuku.onBinderReceived exactly like an external Shizuku binder.
 *
 * Constants verified against the Shevery sources (read Dec 8, 2026):
 * - SheveryApiConstants.java in HmnDev-Tech/Shevery-API, shared module, main branch:
 *   MANAGER_APPLICATION_ID "com.hamondev.shevery", MANAGER_PROVIDER_AUTHORITY
 *   "com.hamondev.shevery.shevery" (.shevery suffix), MANAGER_LEGACY_PROVIDER_AUTHORITY
 *   "com.hamondev.shevery.shizuku" (.shizuku suffix), METHOD_REQUEST_BINDER
 *   "requestBinder", EXTRA_BINDER "com.hamondev.shevery.intent.extra.BINDER",
 *   LEGACY_EXTRA_BINDER "moe.shizuku.privileged.api.intent.extra.BINDER",
 *   PERMISSION_PRIVILEGED_API "com.hamondev.shevery.permission.PRIVILEGED_API",
 *   ATTACH_APPLICATION_CLIENT_CHANNEL "shevery:attach-client-channel",
 *   CHANNEL_SHEVERY_NATIVE "shevery_native", SERVER_VERSION 14, SERVER_PATCH_VERSION 6.
 * - ShizukuManagerProvider.kt in HmnDev-Tech/shevery, manager module: requestBinder on
 *   the .shizuku authority returns a BinderContainer under both the Shevery extra and
 *   the legacy extra, and isCallerTrusted accepts callers holding
 *   com.hamondev.shevery.permission.PRIVILEGED_API.
 * - SheveryPrivilege.connectFast in Shevery-API: tries the .shevery authority first,
 *   then .shizuku, verifies the provider belongs to com.hamondev.shevery, calls
 *   requestBinder with the client package as arg and the attach extras, and reads the
 *   Shevery extra first, then the legacy extra. This file follows that order.
 * - ShizukuApiConstants.java in Shevery-API, shared module: ATTACH_APPLICATION_PACKAGE_NAME
 *   is "shizuku:attach-package-name".
 *
 * Why not the Compatibility Stub: the stub (moe.shizuku.privileged.api) is a regular
 * app, so any binder it forwards arrives at EmbeddedShizukuProvider from its own app
 * uid, and that provider only accepts binder deliveries from uid 0 or 2000. The stub
 * path therefore cannot deliver a binder to Operit 3. Pulling the binder directly
 * from Shevery's own providers avoids the stub entirely.
 */
object Shevery {
    const val MANAGER_PACKAGE = "com.hamondev.shevery"
    const val PROVIDER_AUTHORITY = "com.hamondev.shevery.shevery"
    const val LEGACY_PROVIDER_AUTHORITY = "com.hamondev.shevery.shizuku"
    const val PERMISSION_PRIVILEGED_API = "com.hamondev.shevery.permission.PRIVILEGED_API"
    const val METHOD_REQUEST_BINDER = "requestBinder"
    const val EXTRA_BINDER = "com.hamondev.shevery.intent.extra.BINDER"
    const val LEGACY_EXTRA_BINDER = "moe.shizuku.privileged.api.intent.extra.BINDER"
    const val ATTACH_APPLICATION_PACKAGE_NAME = "shizuku:attach-package-name"
    const val ATTACH_APPLICATION_CLIENT_CHANNEL = "shevery:attach-client-channel"
    const val CHANNEL_SHEVERY_NATIVE = "shevery_native"

    /** Returns true when the Shevery manager app is installed. */
    fun isInstalled(context: Context): Boolean {
        return try {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo(MANAGER_PACKAGE, 0)
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        }
    }

    /** Returns true when Operit 3 holds Shevery's own API permission. */
    fun hasPermission(context: Context): Boolean {
        return context.checkSelfPermission(PERMISSION_PRIVILEGED_API) == PackageManager.PERMISSION_GRANTED
    }

    /**
     * Pulls the live server binder from Shevery, native authority first, legacy
     * Shizuku authority second, exactly as SheveryPrivilege.connectFast does.
     * Returns null when Shevery is not installed or its server is not running.
     */
    fun requestBinder(context: Context): IBinder? {
        val packageName = context.packageName
        val extras = Bundle().apply {
            putString(ATTACH_APPLICATION_PACKAGE_NAME, packageName)
            putString(ATTACH_APPLICATION_CLIENT_CHANNEL, CHANNEL_SHEVERY_NATIVE)
        }
        for (authority in listOf(PROVIDER_AUTHORITY, LEGACY_PROVIDER_AUTHORITY)) {
            val provider = try {
                context.packageManager.resolveContentProvider(authority, 0)
            } catch (_: Exception) {
                null
            } ?: continue
            if (provider.packageName != MANAGER_PACKAGE) continue
            val reply = try {
                context.contentResolver.call(Uri.parse("content://$authority"), METHOD_REQUEST_BINDER, packageName, extras)
            } catch (_: Exception) {
                null
            } ?: continue
            val binder = extractBinder(reply)?.takeIf { it.pingBinder() } ?: continue
            return binder
        }
        return null
    }

    /**
     * Reads the BinderContainer under the Shevery extra first, then the legacy
     * extra. A malformed reply from one authority must not abort the pull:
     * unparcelling can throw when the container class does not match, and the
     * other authority may still answer, so failures read as no binder here.
     */
    private fun extractBinder(reply: Bundle): IBinder? {
        return try {
            reply.classLoader = BinderContainer::class.java.classLoader
            val container = reply.getParcelable<BinderContainer>(EXTRA_BINDER)
                ?: reply.getParcelable<BinderContainer>(LEGACY_EXTRA_BINDER)
            container?.binder
        } catch (_: Exception) {
            null
        }
    }

    /**
     * Connects to Shevery's server and hands its binder to Shizuku. Waits for the
     * attach handshake to report back, mirroring EmbeddedShizuku.awaitReady, so a
     * caller can request authorization right after this returns. Throws when the
     * server is not running instead of silently leaving Shizuku disconnected.
     */
    fun connect(context: Context): IBinder {
        val binder = requestBinder(context) ?: throw IllegalStateException(
            when {
                !isInstalled(context) ->
                    "Shevery is not installed. Install Shevery, start its server, then try again."
                !hasPermission(context) ->
                    "Operit 3 does not hold Shevery's API permission. Authorize Operit 3 in Shevery, then try again."
                else ->
                    "Shevery is installed but its server is not running. Start the server in Shevery, then try again."
            }
        )
        if (Shizuku.pingBinder() && Shizuku.getBinder() === binder) return binder
        val ready = CountDownLatch(1)
        val listener = Shizuku.OnBinderReceivedListener { ready.countDown() }
        Shizuku.addBinderReceivedListener(listener)
        val attached = try {
            Shizuku.onBinderReceived(binder, context.packageName)
            ready.await(10, TimeUnit.SECONDS)
        } finally {
            Shizuku.removeBinderReceivedListener(listener)
        }
        // The latch result matters: pingBinder alone can still be answering
        // for a previous backend's binder when the attach handshake timed
        // out, which would report a Shevery connection that never happened.
        check(attached && Shizuku.pingBinder() && Shizuku.getBinder() === binder) {
            "Shevery did not accept the connection. Check that Operit 3 is authorized in Shevery, then try again."
        }
        return binder
    }
}
