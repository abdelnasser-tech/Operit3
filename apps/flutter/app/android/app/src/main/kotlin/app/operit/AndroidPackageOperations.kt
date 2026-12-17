package app.operit

import android.app.AppOpsManager
import android.app.Activity
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import app.operit.core.tools.system.AndroidPrivilegedCommandExecutor
import app.operit.core.tools.system.AndroidPrivilegedCommandTarget
import java.io.File
import java.security.MessageDigest
import org.json.JSONArray
import org.json.JSONObject

/** Android package operations invoked through the owner interaction channel. */
internal class AndroidPackageOperations(
    private val context: Activity,
    private val uiServer: AndroidUiServer,
    private val uiAutomation: AndroidUiAutomation,
) {
    private val pm = context.packageManager
    private val uninstaller = AndroidAppUninstaller(context)

    /** Executes one package operation and returns its verified outcome. */
    fun execute(operation: String, params: JSONObject): JSONObject = when (operation) {
        "application_update_base" -> updateBase()
        "install_app" -> install(params)
        "uninstall_app" -> uninstall(packageName(params))
        "list_installed_apps" -> list(params.getBoolean("includeSystemApps"))
        "start_app" -> start(packageName(params), params.optString("activity", "").takeIf { it.isNotBlank() && it != "null" })
        "stop_app" -> stop(packageName(params))
        "get_app_usage_time" -> usage(params)
        else -> throw IllegalArgumentException("Unsupported Android package operation: $operation")
    }

    /** Exposes only a monolithic APK; split installations require their complete package set. */
    private fun updateBase(): JSONObject {
        val info = context.applicationInfo
        val path = if (info.splitSourceDirs.isNullOrEmpty()) info.sourceDir else JSONObject.NULL
        return JSONObject().put("path", path)
    }

    private fun packageName(params: JSONObject): String {
        val name = params.getString("packageName")
        require(name.matches(Regex("[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+"))) { "Invalid Android package name" }
        return name
    }

    private fun result(operation: String, name: String, details: String) = JSONObject()
        .put("operationType", operation).put("packageName", name)
        .put("success", true).put("details", details)

    private fun install(params: JSONObject): JSONObject {
        val path = params.getString("path")
        val selfUpdate = params.optBoolean("selfUpdate", false)
        val silentInstall = params.optBoolean("silentInstall", false)
        val expectedSha256 = params.optString("expectedSha256", "")
            .takeIf { it.isNotBlank() && it != "null" }
        val file = File(path)
        require(file.isAbsolute && file.isFile && file.canRead()) { "APK is not a readable absolute file: $path" }
        val info = pm.getPackageArchiveInfo(file.absolutePath, signingFlags())
            ?: throw IllegalArgumentException("File is not a valid APK: $path")
        info.applicationInfo?.let {
            it.sourceDir = file.absolutePath
            it.publicSourceDir = file.absolutePath
        }
        // Any package claiming to be this app is verified before install,
        // whoever requested it. Self-update additionally requires the
        // release SHA-256. A refusal never falls back to the installer.
        if (selfUpdate || info.packageName == context.packageName) {
            verifySelfUpdate(file, info, expectedSha256, requireHash = selfUpdate)
        }
        if (selfUpdate && silentInstall) {
            val silent = trySilentInstall(file, info)
            if (silent != null) return silent
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !pm.canRequestPackageInstalls()) {
            context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return result("install_app", info.packageName,
                context.getString(app.operit.R.string.operit_allow_package_installs))
                .put("installState", "permission_required")
        }
        AndroidFileOpener(context).open(file, null, null)
        val fallbackNote = if (selfUpdate && silentInstall) {
            " Silent install was enabled but no granted Shizuku or root route completed it, " +
                "so the system installer was opened instead. Installed versionCode is " +
                "${installedVersionCode()} until the update is confirmed."
        } else {
            ""
        }
        return result("install_app", info.packageName,
            context.getString(app.operit.R.string.operit_confirm_system_installer) + fallbackNote)
            .put("installState", "installer_opened")
    }

    private fun signingFlags(): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageManager.GET_SIGNING_CERTIFICATES
        } else {
            @Suppress("DEPRECATION") PackageManager.GET_SIGNATURES
        }

    private fun versionCodeOf(info: PackageInfo): Long =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            info.longVersionCode
        } else {
            @Suppress("DEPRECATION") info.versionCode.toLong()
        }

    private fun installedVersionCode(): Long =
        versionCodeOf(pm.getPackageInfo(context.packageName, 0))

    private fun signerHashes(info: PackageInfo): Set<String> {
        val certificates = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            info.signingInfo?.apkContentsSigners?.map { it.toByteArray() } ?: emptyList()
        } else {
            @Suppress("DEPRECATION") info.signatures?.map { it.toByteArray() } ?: emptyList()
        }
        return certificates.map { sha256Hex(it) }.toSet()
    }

    private fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes)
            .joinToString("") { "%02x".format(it) }

    private fun sha256Hex(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(1024 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun verifySelfUpdate(
        file: File,
        archive: PackageInfo,
        expectedSha256: String?,
        requireHash: Boolean,
    ) {
        val installed = pm.getPackageInfo(context.packageName, signingFlags())
        val refusal = AndroidSelfUpdateVerification.verify(
            ownPackage = context.packageName,
            archivePackage = archive.packageName,
            installedVersionCode = versionCodeOf(installed),
            archiveVersionCode = versionCodeOf(archive),
            installedSigners = signerHashes(installed),
            archiveSigners = signerHashes(archive),
            expectedSha256 = expectedSha256,
            actualSha256 = sha256Hex(file),
            requireExpectedSha256 = requireHash,
        )
        if (refusal != null) throw IllegalArgumentException(refusal)
    }

    /**
     * Silent self-update through the granted privileged route, honoring
     * the device access mode. Returns null when no route is available or
     * the command fails, so the caller falls back to the system installer.
     * Verification already passed before this runs.
     */
    private fun trySilentInstall(file: File, archive: PackageInfo): JSONObject? {
        val accessMode = AndroidPrivilegeAuthorization.deviceAccessMode(context)
        val autoFallback = AndroidPrivilegeAuthorization.deviceAutoFallback(context)
        val shizuku = AndroidPrivilegeAuthorization.isShizukuAuthorized()
        val root = AndroidPrivilegeAuthorization.hasRootConsent(context)
        val target = when (accessMode) {
            "normal" -> return null
            "shizuku" -> when {
                shizuku -> AndroidPrivilegedCommandTarget.Shizuku
                autoFallback && root -> AndroidPrivilegedCommandTarget.RootAuto
                else -> return null
            }
            "root" -> when {
                root -> AndroidPrivilegedCommandTarget.RootAuto
                autoFallback && shizuku -> AndroidPrivilegedCommandTarget.Shizuku
                else -> return null
            }
            else -> when {
                shizuku -> AndroidPrivilegedCommandTarget.Shizuku
                root -> AndroidPrivilegedCommandTarget.RootAuto
                else -> return null
            }
        }
        val route = if (target == AndroidPrivilegedCommandTarget.Shizuku) "Shizuku" else "root"
        return try {
            // The shell identity cannot always read app-private storage,
            // so stage the verified package in the external cache.
            val staged = File(context.externalCacheDir ?: context.cacheDir, "operit3-self-update.apk")
            file.inputStream().use { input ->
                staged.outputStream().use { output -> input.copyTo(output) }
            }
            val quoted = "'" + staged.absolutePath.replace("'", "'\\''") + "'"
            val response = AndroidPrivilegedCommandExecutor.execute(
                context, target, "pm install -r $quoted",
                timeoutMillis = 600_000L,
                rootSettings = AndroidPrivilegeAuthorization.rootExecutionSettings(context),
            )
            val output = response.stdoutText() + response.stderrText()
            if (response.exitCode != 0 || !output.contains("Success")) return null
            val nowInstalled = installedVersionCode()
            result(
                "install_app", archive.packageName,
                "Silent update installed through $route without a tap. Verified package " +
                    "${archive.packageName}, signer certificate, release SHA-256, and " +
                    "versionCode ${versionCodeOf(archive)}. Installed versionCode is now $nowInstalled.",
            ).put("installState", "completed")
        } catch (_: Exception) {
            null
        }
    }

    /** Reports success only after system confirmation and package removal verification. */
    private fun uninstall(name: String): JSONObject {
        uninstaller.uninstall(name)
        return result("uninstall_app", name, "Application uninstalled; removal verified")
    }

    /** Routes system uninstall confirmation to its pending host call. */
    fun onActivityResult(requestCode: Int, resultCode: Int): Boolean =
        uninstaller.onActivityResult(requestCode, resultCode)

    /** Cancels package operations whose Activity owner is being detached. */
    fun release() {
        uninstaller.release()
    }

    private fun list(includeSystem: Boolean): JSONObject {
        val packages = pm.getInstalledApplications(0).asSequence()
            .filter { includeSystem || !isSystem(it) }
            .map { it.packageName }.sorted().toList()
        return JSONObject().put("includesSystemApps", includeSystem).put("packages", JSONArray(packages))
    }

    /** Uses native standalone windows when this Host has privileged Android authorization. */
    private fun start(name: String, activity: String?): JSONObject {
        val intent = if (activity == null) {
            pm.getLaunchIntentForPackage(name)
                ?: throw IllegalStateException("No launchable activity found for $name")
        } else {
            Intent(Intent.ACTION_MAIN).setClassName(name, if (activity.startsWith('.')) name + activity else activity)
        }
        if (uiServer.isAuthorized()) {
            val component = intent.component ?: error("Application launch intent has no component")
            uiAutomation.launch(component.flattenToString())
            return result("start_app", name, "Application launched in its native window; select it with list_windows and focus_window")
        }
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return result("start_app", name, "Launch requested")
    }

    private fun stop(name: String): JSONObject {
        pm.getPackageInfo(name, 0)
        // Device settings access mode orders and gates the route.
        // Normal never uses a privileged route. A forced route that is
        // unavailable only falls back when automatic fallback is on.
        val accessMode = AndroidPrivilegeAuthorization.deviceAccessMode(context)
        val autoFallback = AndroidPrivilegeAuthorization.deviceAutoFallback(context)
        val shizuku = AndroidPrivilegeAuthorization.isShizukuAuthorized()
        val root = AndroidPrivilegeAuthorization.hasRootConsent(context)
        val target = when (accessMode) {
            "normal" -> throw SecurityException(
                "Force stopping apps is disabled by the Normal device access mode"
            )
            "shizuku" -> when {
                shizuku -> AndroidPrivilegedCommandTarget.Shizuku
                autoFallback && root -> AndroidPrivilegedCommandTarget.RootAuto
                else -> throw SecurityException("Force stopping apps requires authorized Shizuku")
            }
            "root" -> when {
                root -> AndroidPrivilegedCommandTarget.RootAuto
                autoFallback && shizuku -> AndroidPrivilegedCommandTarget.Shizuku
                else -> throw SecurityException("Force stopping apps requires authorized Root")
            }
            else -> when {
                shizuku -> AndroidPrivilegedCommandTarget.Shizuku
                root -> AndroidPrivilegedCommandTarget.RootAuto
                else -> throw SecurityException("Force stopping apps requires authorized Shizuku or Root")
            }
        }
        val response = AndroidPrivilegedCommandExecutor.execute(
            context, target, "am force-stop '$name'", rootSettings = AndroidPrivilegeAuthorization.rootExecutionSettings(context),
        )
        check(response.exitCode == 0) { "Force stop failed: ${response.stderrText()}" }
        uiServer.closePackage(name)
        return result("stop_app", name, "Force stop completed")
    }

    private fun usage(params: JSONObject): JSONObject {
        val hours = params.getInt("sinceHours")
        val limit = params.getInt("limit")
        val includeSystem = params.getBoolean("includeSystemApps")
        val requested = params.getString("packageName").trim().takeIf { it.isNotEmpty() }
        require(hours > 0 && limit > 0) { "Usage hours and limit must be positive" }
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        @Suppress("DEPRECATION")
        val mode = appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
        check(mode == AppOpsManager.MODE_ALLOWED) { "Android usage access is not granted; enable it in system settings" }
        val end = System.currentTimeMillis()
        val start = end - hours.toLong() * 60L * 60L * 1000L
        val manager = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val entries = manager.queryAndAggregateUsageStats(start, end).values.mapNotNull { stats ->
            if (requested != null && stats.packageName != requested) return@mapNotNull null
            val info = try { pm.getApplicationInfo(stats.packageName, 0) } catch (_: android.content.pm.PackageManager.NameNotFoundException) { return@mapNotNull null }
            val system = isSystem(info)
            if (!includeSystem && system && requested == null) return@mapNotNull null
            JSONObject().put("packageName", stats.packageName)
                .put("appName", pm.getApplicationLabel(info).toString())
                .put("totalForegroundTimeMs", stats.totalTimeInForeground)
                .put("lastTimeUsed", stats.lastTimeUsed).put("isSystemApp", system)
        }.sortedByDescending { it.getLong("totalForegroundTimeMs") }
        return JSONObject().put("startTime", start).put("endTime", end).put("sinceHours", hours)
            .put("requestedPackageName", requested ?: JSONObject.NULL).put("includesSystemApps", includeSystem)
            .put("totalEntries", entries.size).put("entries", JSONArray(entries.take(limit)))
    }

    private fun isSystem(info: ApplicationInfo): Boolean =
        info.flags and (ApplicationInfo.FLAG_SYSTEM or ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) != 0
}
