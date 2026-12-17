package app.operit.trigger

import android.content.Context
import android.os.Build
import android.os.UserManager
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Durable trigger state in private preferences, plus a redacted status and
 * delivery log in app-specific external storage so the agent ToolPkg can read
 * them. Secrets never leave private preferences and are never logged.
 */
object TriggerStore {
    private const val TAG = "TriggerStore"
    private const val PREFS = "operit_background_triggers"
    private const val KEY_CONFIG = "config"
    private const val KEY_PENDING = "pending"
    private const val KEY_LOG = "delivery_log"
    private const val KEY_SEEN = "seen_delivery_ids"
    private const val KEY_MIRROR = "direct_boot_mirror"
    const val MAX_LOG = 200
    const val MAX_PENDING = 500
    const val MAX_SEEN = 1000

    private val lock = Any()

    fun load(context: Context): TriggerConfig = synchronized(lock) {
        val raw = prefs(context).getString(KEY_CONFIG, null)
        val config = if (raw.isNullOrBlank()) TriggerConfig()
        else runCatching { TriggerConfig.fromJson(JSONObject(raw)) }
            .getOrElse { Log.e(TAG, "trigger config unreadable, using defaults", it); TriggerConfig() }
        val secured = secureDefaults(config)
        if (secured != config) {
            saveLocked(context, secured)
            secured
        } else config
    }

    /**
     * One-time secure-default migration for configs created before it:
     * loopback bind, a generated token, and every route off until the
     * user explicitly enables it. Later user choices are preserved.
     */
    internal fun secureDefaults(config: TriggerConfig): TriggerConfig {
        val token = config.globalToken.ifEmpty { TriggerCrypto.newToken() }
        if (config.secureDefaultsVersion >= 1) {
            return if (token == config.globalToken) config
            else config.copy(globalToken = token)
        }
        return config.copy(
            bindMode = BindMode.LOOPBACK,
            globalToken = token,
            routes = config.routes.map { it.copy(enabled = false) },
            secureDefaultsVersion = 1,
        )
    }

    fun save(context: Context, config: TriggerConfig) = synchronized(lock) {
        saveLocked(context, config)
        writeStatusLocked(context, config)
    }

    private fun saveLocked(context: Context, config: TriggerConfig) {
        val committed = prefs(context).edit()
            .putString(KEY_CONFIG, config.toJson(includeSecrets = true).toString())
            .commit()
        check(committed) { "failed to persist trigger config" }
        writeDirectBootMirror(context, config)
    }

    /**
     * Non-secret mirror in device-protected storage for Direct Boot.
     * Before the first unlock, credential storage is unavailable, so the
     * locked-boot receiver can only read this: the hold-off latches,
     * whether any layer has work, and schedule alarm identities with
     * their next fire times. No token, secret, prompt or payload is
     * ever written here, per Android direct boot guidance.
     */
    private fun writeDirectBootMirror(context: Context, config: TriggerConfig) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return
        if (!isUserUnlocked(context)) return
        runCatching {
            val deviceContext = context.applicationContext
                .createDeviceProtectedStorageContext() ?: return
            val mirror = JSONObject()
                .put("exited", config.exited)
                .put("stoppedByUser", config.stoppedByUser)
                .put("hasWork", config.hasWork())
                .put("schedules", JSONArray(config.schedules
                    .filter { it.enabled && it.nextFireAtMillis > 0 }
                    .map {
                        JSONObject().put("id", it.id)
                            .put("nextFireAtMillis", it.nextFireAtMillis)
                            .put("exact", it.exact)
                    }))
            deviceContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_MIRROR, mirror.toString()).apply()
        }.onFailure { Log.w(TAG, "direct boot mirror write failed", it) }
    }

    /** Mirror read for locked boot. Null when nothing was ever saved. */
    fun directBootMirror(context: Context): JSONObject? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return null
        return runCatching {
            val deviceContext = context.applicationContext
                .createDeviceProtectedStorageContext() ?: return null
            val raw = deviceContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(KEY_MIRROR, null) ?: return null
            JSONObject(raw)
        }.getOrNull()
    }

    /** False only in Direct Boot, before the first unlock after reboot. */
    fun isUserUnlocked(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return true
        val userManager = context.getSystemService(UserManager::class.java)
        return userManager?.isUserUnlocked ?: true
    }

    fun update(context: Context, change: (TriggerConfig) -> TriggerConfig): TriggerConfig =
        synchronized(lock) {
            val next = change(load(context))
            saveLocked(context, next)
            writeStatusLocked(context, next)
            next
        }

    /** Returns false when this delivery id was already accepted. Single instance dedup. */
    fun enqueue(context: Context, event: TriggerEvent): Boolean = synchronized(lock) {
        val seen = readArray(context, KEY_SEEN)
        for (i in 0 until seen.length()) {
            if (seen.optString(i) == event.deliveryId) return false
        }
        seen.put(event.deliveryId)
        while (seen.length() > MAX_SEEN) seen.remove(0)
        val pending = readArray(context, KEY_PENDING)
        pending.put(event.toJson())
        while (pending.length() > MAX_PENDING) {
            Log.w(TAG, "pending trigger queue at cap $MAX_PENDING, dropping oldest")
            pending.remove(0)
        }
        val committed = prefs(context).edit()
            .putString(KEY_SEEN, seen.toString())
            .putString(KEY_PENDING, pending.toString())
            .commit()
        check(committed) { "failed to persist pending trigger" }
        true
    }

    fun pending(context: Context): List<TriggerEvent> = synchronized(lock) {
        val array = readArray(context, KEY_PENDING)
        (0 until array.length()).mapNotNull {
            runCatching { TriggerEvent.fromJson(array.getJSONObject(it)) }.getOrNull()
        }
    }

    /**
     * Pure ack: pending events surviving [ids], plus how many were
     * removed. Unknown or already-acked ids remove nothing, so ack
     * is idempotent and a repeat ack is a success no-op.
     */
    internal fun pendingWithoutIds(
        events: List<TriggerEvent>,
        ids: Collection<String>,
    ): Pair<List<TriggerEvent>, Int> {
        val idSet = ids.toSet()
        val kept = events.filterNot { it.deliveryId in idSet }
        return kept to (events.size - kept.size)
    }

    /**
     * Removes acked deliveries from pending and persists. Returns
     * how many were actually removed; 0 for unknown or repeat ids.
     */
    fun ack(context: Context, deliveryIds: Collection<String>): Int = synchronized(lock) {
        if (deliveryIds.isEmpty()) return@synchronized 0
        val (kept, removed) = pendingWithoutIds(pending(context), deliveryIds)
        if (removed > 0) {
            val committed = prefs(context).edit()
                .putString(KEY_PENDING, JSONArray(kept.map { it.toJson() }).toString())
                .commit()
            check(committed) { "failed to persist trigger ack" }
            writeStatusLocked(context, load(context))
        }
        removed
    }

    /** Pending events that survive deleting [scheduleId]: every other trigger. */
    internal fun pendingWithoutSchedule(
        events: List<TriggerEvent>,
        scheduleId: String,
    ): List<TriggerEvent> = events.filterNot {
        it.kind == "schedule" && it.routeId == scheduleId
    }

    /**
     * Seen delivery ids that survive deleting [scheduleId]. Schedule
     * delivery ids are deterministic per slot, so keeping them would
     * dedup-block a recreated schedule with the same id at the same
     * slot. Only that schedule's ids are purged.
     */
    internal fun seenWithoutSchedule(ids: List<String>, scheduleId: String): List<String> =
        ids.filterNot { it.startsWith("schedule:$scheduleId:") }

    /**
     * Removes pending deliveries (and their seen ids) for one deleted
     * schedule only. Routes, polls, ntfy and other schedules keep
     * their pending deliveries. Returns how many were removed.
     */
    fun removePendingForSchedule(context: Context, scheduleId: String): Int =
        synchronized(lock) {
            val current = pending(context)
            val kept = pendingWithoutSchedule(current, scheduleId)
            val seen = readArray(context, KEY_SEEN)
            val seenIds = (0 until seen.length()).map { seen.optString(it) }
            val keptSeen = seenWithoutSchedule(seenIds, scheduleId)
            val committed = prefs(context).edit()
                .putString(KEY_PENDING, JSONArray(kept.map { it.toJson() }).toString())
                .putString(KEY_SEEN, JSONArray(keptSeen).toString())
                .commit()
            check(committed) { "failed to purge pending deliveries for $scheduleId" }
            current.size - kept.size
        }

    /**
     * Pure enable/disable: the schedule keeps every option, disabled
     * clears the stored next-fire so status, settings and the direct
     * boot mirror all show next-fire none, and enabled state persists
     * in config across restart. Null schedule when the id is unknown.
     */
    internal fun withScheduleEnabled(
        config: TriggerConfig,
        scheduleId: String,
        enabled: Boolean,
    ): Pair<TriggerConfig, ScheduleTarget?> {
        val current = config.schedules.firstOrNull { it.id == scheduleId }
            ?: return config to null
        val next = current.copy(
            enabled = enabled,
            nextFireAtMillis = if (enabled) current.nextFireAtMillis else 0,
        )
        return config.copy(
            schedules = config.schedules.map { if (it.id == scheduleId) next else it },
        ) to next
    }

    /**
     * Pure partial update: only fields present in [fields] change,
     * every other option is preserved, so update never needs the
     * prompt repeated the way create-or-replace did. Next-fire is
     * cleared for re-arm, and a disabled result carries none.
     * Throws IllegalArgumentException on an invalid field value.
     * Null schedule when the id is unknown.
     */
    internal fun withScheduleUpdated(
        config: TriggerConfig,
        scheduleId: String,
        fields: JSONObject,
    ): Pair<TriggerConfig, ScheduleTarget?> {
        val current = config.schedules.firstOrNull { it.id == scheduleId }
            ?: return config to null
        fun nonNegativeLong(key: String, fallback: Long): Long {
            if (!fields.has(key)) return fallback
            val value = fields.optLong(key, -1)
            require(value >= 0) { "$key must be 0 or more" }
            return value
        }
        fun nonNegativeInt(key: String, fallback: Int): Int {
            if (!fields.has(key)) return fallback
            val value = fields.optInt(key, -1)
            require(value >= 0) { "$key must be 0 or more" }
            return value
        }
        val missedPolicy = if (fields.has("missedPolicy")) {
            fields.optString("missedPolicy").also {
                require(it in setOf("catch_up_once", "catch_up_all", "skip")) {
                    "missedPolicy must be catch_up_once, catch_up_all or skip"
                }
            }
        } else current.missedPolicy
        val dailyTime = if (fields.has("dailyTime")) {
            fields.optString("dailyTime").trim().also {
                require(it.isEmpty() || Regex("""\d{1,2}:\d{2}""").matches(it)) {
                    "dailyTime must be HH:mm or empty"
                }
            }
        } else current.dailyTime
        val cron = if (fields.has("cron")) fields.optString("cron").trim()
            else current.cron
        if (cron.isNotBlank()) {
            require(runCatching {
                TriggerCron.nextAfter(cron, System.currentTimeMillis())
            }.isSuccess) { "cron is not a valid five field expression" }
        }
        val prompt = when {
            fields.has("promptTemplate") -> fields.optString("promptTemplate")
            fields.has("prompt") -> fields.optString("prompt")
            else -> current.promptTemplate
        }
        require(prompt.isNotBlank()) { "prompt must not be blank" }
        val wake = current.wake.copy(
            notify = if (fields.has("notify")) fields.optBoolean("notify")
                else current.wake.notify,
            openApp = if (fields.has("openApp")) fields.optBoolean("openApp")
                else current.wake.openApp,
            floating = if (fields.has("floating")) fields.optBoolean("floating")
                else current.wake.floating,
            notifyReply = if (fields.has("notifyReply")) fields.optBoolean("notifyReply")
                else current.wake.notifyReply,
        )
        val next = current.copy(
            enabled = if (fields.has("enabled")) fields.optBoolean("enabled")
                else current.enabled,
            atMillis = nonNegativeLong("atMillis", current.atMillis),
            intervalSeconds = nonNegativeLong("intervalSeconds", current.intervalSeconds),
            dailyTime = dailyTime,
            exact = if (fields.has("exact")) fields.optBoolean("exact") else current.exact,
            chatId = if (fields.has("chatId")) fields.optString("chatId") else current.chatId,
            promptTemplate = prompt,
            wake = wake,
            nextFireAtMillis = 0,
            missedPolicy = missedPolicy,
            maxCatchUp = nonNegativeInt("maxCatchUp", current.maxCatchUp),
            retryCount = nonNegativeInt("retryCount", current.retryCount),
            retryDelaySeconds = nonNegativeLong("retryDelaySeconds", current.retryDelaySeconds)
                .coerceAtLeast(1),
            cron = cron,
        )
        return config.copy(
            schedules = config.schedules.map { if (it.id == scheduleId) next else it },
        ) to next
    }

    /** Pure delete: removes only [scheduleId]. False when it was absent. */
    internal fun withoutSchedule(
        config: TriggerConfig,
        scheduleId: String,
    ): Pair<TriggerConfig, Boolean> {
        if (config.schedules.none { it.id == scheduleId }) return config to false
        return config.copy(
            schedules = config.schedules.filter { it.id != scheduleId },
        ) to true
    }

    /** Delivery log entries carry route, kind, event and status only. No payload, no secrets. */
    fun log(
        context: Context, routeId: String, kind: String, event: String,
        deliveryId: String, status: String, detail: String = "",
    ) = synchronized(lock) {
        val entry = JSONObject()
            .put("atMillis", System.currentTimeMillis())
            .put("routeId", routeId).put("kind", kind).put("event", event)
            .put("deliveryId", deliveryId).put("status", status)
            .put("detail", detail.take(300))
        val array = readArray(context, KEY_LOG)
        val last = if (array.length() > 0) array.optJSONObject(array.length() - 1) else null
        val duplicateWorker = kind == "worker" && event == "run" && status == "ok" &&
            last != null && last.optString("kind") == "worker" &&
            last.optString("event") == "run" && last.optString("status") == "ok"
        if (duplicateWorker && last != null) {
            val count = Regex("count=(\\d+)").find(last.optString("detail"))
                ?.groupValues?.get(1)?.toIntOrNull() ?: 1
            last.put("atMillis", System.currentTimeMillis())
            last.put("detail", "count=${count + 1}")
        } else {
            array.put(entry)
        }
        while (array.length() > MAX_LOG) array.remove(0)
        prefs(context).edit().putString(KEY_LOG, array.toString()).apply()
        Log.i(TAG, "route=$routeId kind=$kind event=$event delivery=$deliveryId status=$status $detail")
        writeStatusLocked(context, load(context))
    }

    fun deliveryLog(context: Context): JSONArray = synchronized(lock) {
        readArray(context, KEY_LOG)
    }

    fun clearDeliveryLog(context: Context) = synchronized(lock) {
        prefs(context).edit().putString(KEY_LOG, "[]").commit()
        writeStatusLocked(context, load(context))
    }

    /**
     * Agent-writable import file in app-specific external storage. The ToolPkg
     * writes routes, polls and schedules here without secrets. Native code
     * merges by id and deletes the file. Secret fields in the import are
     * ignored, so an import can never plant or read a token.
     */
    fun importFile(context: Context): File = File(externalDir(context), "import.json")

    fun ackFile(context: Context): File = File(externalDir(context), "ack.json")

    fun externalDir(context: Context): File {
        val base = context.getExternalFilesDir(null) ?: context.filesDir
        return File(base, "background_triggers").apply { mkdirs() }
    }

    /**
     * Merges definitions from any entry point (native control server,
     * settings, legacy import file) by id, preserving stored secrets.
     * Secret fields in the incoming definitions are ignored, so a caller
     * can never plant or read a token. Returns the merged config.
     *
     * The merge runs inside [update], under the store lock, against
     * the config current at that moment. Merging against a snapshot
     * loaded beforehand and saving afterwards lost any concurrent
     * update (a schedule claim, a poll cursor, a latch change) that
     * landed between the load and the save.
     */
    fun applyDefinitions(context: Context, incomingJson: JSONObject): TriggerConfig {
        val incoming = TriggerConfig.fromJson(incomingJson)
        val merged = update(context) { current -> mergeDefinitions(current, incoming) }
        log(context, "-", "import", "definitions", "-", "imported",
            "routes=${merged.routes.size} polls=${merged.polls.size} " +
                "schedules=${merged.schedules.size}")
        return merged
    }

    /** Pure definition merge: [incoming] by id over [current], stored secrets kept. */
    internal fun mergeDefinitions(
        current: TriggerConfig,
        incoming: TriggerConfig,
    ): TriggerConfig {
        fun <T> merge(old: List<T>, new: List<T>, id: (T) -> String): List<T> {
            if (new.isEmpty()) return old
            val byId = old.associateBy(id).toMutableMap()
            for (item in new) byId[id(item)] = item
            return byId.values.toList()
        }
        // Preserve stored secrets for routes, polls and ntfy by id.
        val routes = merge(current.routes, incoming.routes) { it.id }.map { route ->
            val old = current.routes.firstOrNull { it.id == route.id }
            if (old == null) route else route.copy(
                token = old.token, secret = old.secret,
                fetchAuthHeader = old.fetchAuthHeader,
            )
        }
        val polls = merge(current.polls, incoming.polls) { it.id }.map { poll ->
            val old = current.polls.firstOrNull { it.id == poll.id }
            if (old == null) poll else poll.copy(
                authHeader = old.authHeader, headersJson = old.headersJson,
                etag = old.etag, lastModified = old.lastModified,
                bodyHash = old.bodyHash, failures = old.failures,
                nextPollAtMillis = old.nextPollAtMillis,
                rateRemaining = old.rateRemaining,
                rateResetEpochSeconds = old.rateResetEpochSeconds,
                serverPollIntervalSeconds = old.serverPollIntervalSeconds,
            )
        }
        val ntfy = merge(current.ntfy, incoming.ntfy) { it.id }.map { sub ->
            val old = current.ntfy.firstOrNull { it.id == sub.id }
            if (old == null) sub else sub.copy(
                token = old.token, lastMessageId = old.lastMessageId,
            )
        }
        return current.copy(
            enabled = incoming.enabled || current.enabled ||
                incoming.schedules.any { it.enabled } ||
                incoming.polls.any { it.enabled } ||
                incoming.routes.any { it.enabled },
            routes = routes, polls = polls,
            // A disabled schedule never carries a next-fire, however it
            // was written, so no surface can show it as armed.
            schedules = merge(current.schedules, incoming.schedules) { it.id }
                .map { if (it.enabled) it else it.copy(nextFireAtMillis = 0) },
            ntfy = ntfy,
        )
    }

    /**
     * Legacy fallback: imports agent-written import.json when present.
     * The primary path is TriggerControlServer; this stays so definitions
     * written by an older ToolPkg still land instead of being lost.
     */
    fun importDefinitions(context: Context): TriggerConfig {
        val file = importFile(context)
        if (!file.isFile) return load(context)
        return try {
            val merged = applyDefinitions(context, JSONObject(file.readText()))
            file.delete()
            merged
        } catch (error: Exception) {
            // Fail loudly: status.json carries importError, never armed.
            Log.e(TAG, "trigger import failed", error)
            file.renameTo(File(file.parentFile, "import.failed.json"))
            val config = load(context)
            log(context, "-", "import", "definitions", "-", "failed",
                error.message ?: error.javaClass.simpleName)
            runCatching {
                val statusFile = File(externalDir(context), "status.json")
                val status = if (statusFile.isFile) {
                    runCatching { JSONObject(statusFile.readText()) }.getOrElse { JSONObject() }
                } else JSONObject()
                status.put("importError", error.message ?: error.javaClass.simpleName)
                status.put("enabled", config.enabled)
                statusFile.writeText(status.toString(2))
            }
            config
        }
    }

    /** Reads agent acknowledgements written by the background_triggers ToolPkg. */
    fun importAcks(context: Context) {
        val file = ackFile(context)
        if (!file.isFile) return
        runCatching {
            val ids = JSONArray(file.readText())
            ack(context, (0 until ids.length()).map { ids.optString(it) })
            file.delete()
        }.onFailure { Log.w(TAG, "trigger ack import failed", it) }
    }

    /**
     * Most recent schedule fire outcome from the delivery log, so a
     * silent skip is visible in status instead of eating a real
     * fire invisibly. Null when no schedule fire was ever recorded.
     */
    internal fun lastFireOutcome(context: Context): JSONObject? {
        val array = readArray(context, KEY_LOG)
        for (index in array.length() - 1 downTo 0) {
            val entry = array.optJSONObject(index) ?: continue
            if (entry.optString("kind") == "schedule") {
                return JSONObject()
                    .put("atMillis", entry.optLong("atMillis"))
                    .put("routeId", entry.optString("routeId"))
                    .put("event", entry.optString("event"))
                    .put("status", entry.optString("status"))
                    .put("detail", entry.optString("detail"))
            }
        }
        return null
    }

    fun writeStatus(context: Context) = synchronized(lock) {
        writeStatusLocked(context, load(context))
    }

    private fun writeStatusLocked(context: Context, config: TriggerConfig) {
        runCatching {
            val status = JSONObject()
                .put("enabled", config.enabled)
                .put("exited", config.exited)
                .put("stoppedByUser", config.stoppedByUser)
                .put("hasWork", config.hasWork())
                .put("running", TriggerEngine.isRunning())
                .put("serverListening", TriggerEngine.isServerListening())
                .put("watchdogArmed", TriggerEngine.isWatchdogArmed())
                .put("networkValidated", TriggerEngine.isNetworkValidated())
                .put("port", config.port)
                .put("bindMode", config.bindMode.name)
                .put("addresses", JSONArray(TriggerNetwork.addresses().map {
                    JSONObject().put("interface", it.first).put("address", it.second)
                }))
                .put("config", config.toJson(includeSecrets = false))
                .put("pendingCount", pending(context).size)
                .put("externalDir", externalDir(context).absolutePath)
                .put("controlAckPath", "/control/ack")
                .put("replayBackoffSeconds", TriggerEngine.replayBackoffSeconds())
                .put("lastFireOutcome", lastFireOutcome(context))
                .put("importPending", importFile(context).isFile)
                .put("controlListening", TriggerControlServer.isListening())
                .put("controlPort", TriggerControlServer.PORT)
                .put("nextFireAtMillis", config.schedules
                    .filter { it.enabled && it.nextFireAtMillis > 0 }
                    .minOfOrNull { it.nextFireAtMillis } ?: 0)
                .put("schedulesArmed", JSONArray(config.schedules
                    .filter { it.enabled && it.nextFireAtMillis > 0 }.map {
                    JSONObject().put("id", it.id)
                        .put("nextFireAtMillis", it.nextFireAtMillis)
                        .put("exact", it.exact)
                }))
                .put("exactAlarmAllowed", runCatching {
                    val alarms = context.getSystemService(android.app.AlarmManager::class.java)
                    android.os.Build.VERSION.SDK_INT < android.os.Build.VERSION_CODES.S ||
                        alarms.canScheduleExactAlarms()
                }.getOrDefault(false))
                .put("batteryExempt", runCatching {
                    context.getSystemService(android.os.PowerManager::class.java)
                        .isIgnoringBatteryOptimizations(context.packageName)
                }.getOrDefault(false))
                .put("deliveryLog", readArray(context, KEY_LOG))
                .put("updatedAtMillis", System.currentTimeMillis())
            File(externalDir(context), "status.json").writeText(status.toString(2))
        }.onFailure { Log.w(TAG, "trigger status write failed", it) }
    }

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun readArray(context: Context, key: String): JSONArray {
        val raw = prefs(context).getString(key, "[]") ?: "[]"
        return runCatching { JSONArray(raw) }.getOrElse { JSONArray() }
    }
}
