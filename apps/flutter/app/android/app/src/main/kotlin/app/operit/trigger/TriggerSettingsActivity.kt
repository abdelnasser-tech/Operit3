package app.operit.trigger

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.ViewGroup
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Spinner
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject

/**
 * Native settings for background triggers. Independent of the Flutter
 * settings screens, so every option stays reachable even when chat UI is
 * not open. AMOLED: pure black background, white text, red highlights.
 */
class TriggerSettingsActivity : Activity() {
    private lateinit var root: LinearLayout
    private var config: TriggerConfig = TriggerConfig()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Opening settings must consume a pending import.json and arm it.
        // Dec 13, 2026: settings-open left import unconsumed, enabled:false.
        runCatching {
            TriggerStore.importDefinitions(this)
            if (TriggerEngine.ensureStarted(this, "settings_open")) {
                TriggerService.start(this)
            }
            TriggerStore.writeStatus(this)
        }
        config = TriggerStore.load(this)
        val scroll = ScrollView(this).apply { setBackgroundColor(Color.BLACK) }
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
            setBackgroundColor(Color.BLACK)
        }
        scroll.addView(root)
        setContentView(scroll)
        render()
    }

    override fun onResume() {
        super.onResume()
        runCatching { TriggerStore.importDefinitions(this) }
        config = TriggerStore.load(this)
        render()
    }

    private fun text(value: String, size: Float = 16f, color: Int = Color.WHITE): TextView =
        TextView(this).apply {
            text = value
            textSize = size
            setTextColor(color)
            setPadding(0, 12, 0, 12)
        }

    private fun heading(value: String): TextView = text(value, 20f, Color.RED)

    private fun field(label: String, value: String, hint: String = ""): EditText {
        root.addView(text(label, 14f, Color.LTGRAY))
        val edit = EditText(this).apply {
            setText(value)
            this.hint = hint
            setTextColor(Color.WHITE)
            setHintTextColor(Color.GRAY)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
            )
        }
        root.addView(edit)
        return edit
    }

    private fun button(label: String, action: () -> Unit): Button {
        val button = Button(this).apply {
            text = label
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.rgb(40, 0, 0))
            setOnClickListener { action() }
        }
        root.addView(button)
        return button
    }

    private fun check(label: String, checked: Boolean): CheckBox {
        val box = CheckBox(this).apply {
            text = label
            isChecked = checked
            setTextColor(Color.WHITE)
        }
        root.addView(box)
        return box
    }

    private fun toast(message: String) =
        Toast.makeText(this, message, Toast.LENGTH_LONG).show()

    private fun save(next: TriggerConfig, restart: Boolean = true) {
        config = next
        TriggerStore.save(this, next)
        if (restart) {
            TriggerEngine.clearExited(this)
            TriggerEngine.clearStopped(this)
            TriggerEngine.restart(this, "settings")
            TriggerService.start(this)
        }
        render()
    }

    private fun render() {
        root.removeAllViews()
        config = TriggerStore.load(this)
        root.addView(heading("Background triggers"))
        root.addView(text(
            "True webhook, GitHub, ntfy and UnifiedPush push, polling fallback " +
                "and exact schedules wake the agent in the background without " +
                "opening chat. They survive process death and reboot. No root, " +
                "no Shevery, no keeper script. Force-stop is the one Android " +
                "state nothing can wake from until the app is opened once.",
        ))
        root.addView(text(
            "Layers: foreground service ${if (TriggerEngine.isRunning()) "running" else "stopped"}, " +
                "webhook ${if (TriggerEngine.isServerListening()) "listening" else "not listening"}, " +
                "watchdog alarm ${if (TriggerEngine.isWatchdogArmed()) "armed" else "not armed"}, " +
                "network ${if (TriggerEngine.isNetworkValidated()) "validated" else "not validated"}, " +
                "exact alarms ${TriggerEngine.canExact(this)}, " +
                "battery exempt ${TriggerEngine.isBatteryExempt(this)}" +
                if (config.stoppedByUser) ". Turned OFF by you." else ".",
            14f, Color.LTGRAY,
        ))
        if (config.stoppedByUser) {
            button("Turn background triggers back on") {
                TriggerEngine.clearStopped(this)
                TriggerEngine.clearExited(this)
                save(TriggerStore.load(this).copy(stoppedByUser = false, exited = false))
                toast("Background triggers on. Alarms, watchdog and work re-armed.")
            }
        } else {
            button("Turn off all background triggers") {
                TriggerEngine.turnOff(this)
                config = TriggerStore.load(this)
                render()
                toast("All background triggers off. Nothing re-arms until you turn them on.")
            }
        }
        val enabled = Switch(this).apply {
            text = "Webhook server enabled"
            isChecked = config.enabled
            setTextColor(Color.WHITE)
        }
        root.addView(enabled)
        val port = field("Port", config.port.toString(), "8765")
        root.addView(text("Bind address", 14f, Color.LTGRAY))
        val bindSpinner = Spinner(this)
        bindSpinner.adapter = ArrayAdapter(
            this, android.R.layout.simple_spinner_dropdown_item,
            BindMode.values().map { it.name },
        )
        bindSpinner.setSelection(BindMode.values().indexOf(config.bindMode))
        root.addView(bindSpinner)
        val maxBody = field(
            "Max body bytes, 0 means no configured cap",
            config.maxBodyBytes.toString(),
        )
        button("Save server settings") {
            save(config.copy(
                enabled = enabled.isChecked,
                port = port.text.toString().toIntOrNull()?.coerceIn(1, 65535) ?: config.port,
                bindMode = BindMode.values()[bindSpinner.selectedItemPosition],
                maxBodyBytes = maxBody.text.toString().toLongOrNull() ?: config.maxBodyBytes,
                exited = false,
            ))
            toast("Saved. Webhook ${if (enabled.isChecked) "listening" else "off"} on port ${config.port}.")
        }

        root.addView(heading("Addresses"))
        val addresses = TriggerNetwork.addresses()
        if (addresses.isEmpty()) root.addView(text("No LAN or Tailscale address found."))
        for ((iface, address) in addresses) {
            val kind = if (TriggerNetwork.isTailscale(address)) "Tailscale" else "LAN"
            root.addView(text("$kind $iface http://$address:${config.port}/hook/generic"))
        }
        root.addView(text("Loopback http://127.0.0.1:${config.port}/hook/generic"))
        root.addView(text(
            "A public sender needs Tailscale Funnel, a tunnel, ntfy or " +
                "UnifiedPush. A phone behind carrier NAT has no public inbound address.",
            14f, Color.LTGRAY,
        ))

        root.addView(heading("Global token"))
        root.addView(text("Send as Authorization: Bearer token, X-Operit-Token, or Basic password."))
        val tokenField = field("Token", config.globalToken)
        button("Copy token") {
            val clipboard = getSystemService(ClipboardManager::class.java)
            clipboard.setPrimaryClip(ClipData.newPlainText("Operit trigger token", config.globalToken))
            toast("Token copied.")
        }
        button("Save token") {
            val value = tokenField.text.toString().trim()
            if (value.length < 16) toast("Token must be at least 16 characters.")
            else save(config.copy(globalToken = value))
        }
        button("Regenerate token") {
            save(config.copy(globalToken = TriggerCrypto.newToken()))
            toast("New token generated. Update senders.")
        }

        root.addView(heading("Permissions"))
        root.addView(text(
            "Exact alarms allowed: ${TriggerEngine.canExact(this)}. " +
                "Battery optimization exempt: ${TriggerEngine.isBatteryExempt(this)}.",
        ))
        button("Allow exact alarms") {
            runCatching {
                startActivity(Intent(
                    Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                    Uri.parse("package:$packageName"),
                ))
            }.onFailure { toast("Exact alarm settings unavailable: ${it.message}") }
        }
        button("Ignore battery optimizations") {
            runCatching {
                startActivity(Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:$packageName"),
                ))
            }.onFailure { toast("Battery settings unavailable: ${it.message}") }
        }
        button("Battery optimization list") {
            runCatching {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            }.onFailure { toast("Battery list unavailable: ${it.message}") }
        }
        button("App settings") {
            runCatching {
                startActivity(Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:$packageName"),
                ))
            }
        }
        button("Notification settings") {
            runCatching {
                startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            }
        }

        root.addView(heading("Routes"))
        for (route in config.routes) {
            root.addView(text(
                "${route.id} (${route.kind}) ${if (route.enabled) "on" else "off"}\n" +
                    "POST /${route.kind.name.lowercase().replace("_", "")}/${route.id}" +
                    if (route.chatId.isBlank()) "\nNew background chat per delivery"
                    else "\nChat ${route.chatId}",
            ))
            button("Test ${route.id}") {
                val ok = TriggerChannel.testDelivery(this, route.id)
                toast(if (ok) "Test delivery accepted for ${route.id}." else "Test failed.")
            }
            button("${if (route.enabled) "Disable" else "Enable"} ${route.id}") {
                save(config.copy(routes = config.routes.map {
                    if (it.id == route.id) it.copy(enabled = !it.enabled) else it
                }))
            }
            val chat = field("Chat id for ${route.id}, empty means new chat", route.chatId)
            val prompt = field("Prompt template for ${route.id}", route.promptTemplate)
            val fetchUrl = field(
                "Opaque wake fetch URL for ${route.id}, blank means direct payload",
                route.fetchUrl, "https://example.com/wake-payload",
            )
            val notify = check("Notify on ${route.id}", route.wake.notify)
            val openApp = check("Open app on ${route.id}", route.wake.openApp)
            val floating = check("Floating window on ${route.id}", route.wake.floating)
            val notifyReply = check("Notify reply on ${route.id}", route.wake.notifyReply)
            button("Save ${route.id}") {
                save(config.copy(routes = config.routes.map {
                    if (it.id != route.id) it else it.copy(
                        chatId = chat.text.toString().trim(),
                        promptTemplate = prompt.text.toString(),
                        fetchUrl = fetchUrl.text.toString().trim(),
                        wake = WakeOptions(notify.isChecked, openApp.isChecked,
                            floating.isChecked, notifyReply.isChecked),
                    )
                }))
            }
        }
        val newRouteId = field("New route id", "", "my-route")
        button("Add generic route") {
            val id = newRouteId.text.toString().trim()
            if (id.isBlank() || config.routes.any { it.id == id }) {
                toast("Route id must be new and non-empty.")
            } else {
                save(config.copy(routes = config.routes + TriggerRoute(id)))
            }
        }

        root.addView(heading("Polling fallback"))
        root.addView(text(
            "Conditional requests with ETag and Last-Modified. Unchanged is a " +
                "304 with no agent wake. Failures back off. Any interval from " +
                "5 seconds up, no upper cap. Auth is never logged.",
        ))
        for (poll in config.polls) {
            root.addView(text(
                "${poll.id} every ${poll.intervalSeconds}s ${if (poll.enabled) "on" else "off"}\n" +
                    "${poll.url}\nLast status ${poll.lastStatus}, failures ${poll.failures}, " +
                        "rate remaining ${poll.rateRemaining}, " +
                        "server poll interval ${poll.serverPollIntervalSeconds}s",
            ))
            button("Poll ${poll.id} now") {
                Thread { TriggerEngine.pollOnce(this, poll.id, force = true) }.start()
                toast("Polling ${poll.id}.")
            }
            button("Delete poll ${poll.id}") {
                TriggerEngine.cancelPollAlarm(this, poll.id)
                save(config.copy(polls = config.polls.filter { it.id != poll.id }))
            }
        }
        val pollId = field("Poll id", "", "github-main")
        val pollUrl = field("Poll URL", "", "https://api.github.com/repos/owner/repo/commits/main")
        val pollInterval = field("Interval seconds", "120")
        val pollAuth = field("Authorization header value, optional", "", "Bearer token")
        val pollJsonPath = field("JSON path to watch, optional", "", "sha")
        button("Add poll") {
            val id = pollId.text.toString().trim()
            val url = pollUrl.text.toString().trim()
            if (id.isBlank() || url.isBlank()) {
                toast("Poll id and URL are required.")
            } else {
                save(config.copy(polls = config.polls.filter { it.id != id } + PollTarget(
                    id = id, url = url,
                    intervalSeconds = pollInterval.text.toString().toLongOrNull()
                        ?.coerceAtLeast(5) ?: 120,
                    authHeader = pollAuth.text.toString().trim(),
                    jsonPath = pollJsonPath.text.toString().trim(),
                )))
            }
        }

        root.addView(heading("Schedules"))
        root.addView(text(
            "Exact alarms fire with the process dead and after reboot, as agent " +
                "execution, not a notification. Unlimited schedules. Missed " +
                "policy: catch_up_once, catch_up_all or skip.",
        ))
        for (schedule in config.schedules) {
            root.addView(text(
                "${schedule.id} ${if (schedule.enabled) "on" else "off"} " +
                    "next ${schedule.nextFireAtMillis}\n${schedule.promptTemplate.take(160)}",
            ))
            button("Run ${schedule.id} now") {
                Thread { TriggerEngine.fireSchedule(this, schedule.id, force = true) }.start()
                toast("Running ${schedule.id}.")
            }
            button("Delete schedule ${schedule.id}") {
                TriggerEngine.cancelScheduleAlarm(this, schedule.id)
                save(config.copy(schedules = config.schedules.filter { it.id != schedule.id }))
            }
        }
        val scheduleId = field("Schedule id", "", "morning")
        val schedulePrompt = field("Schedule prompt", "", "Check the repo and act on new commits.")
        val scheduleDaily = field("Daily time HH:mm, or blank", "", "09:00")
        val scheduleInterval = field("Interval seconds, or 0", "0")
        val scheduleCron = field("Cron, or blank", "", "0 9 * * 1-5")
        val scheduleMissed = field("Missed policy", "catch_up_once")
        button("Add schedule") {
            val id = scheduleId.text.toString().trim()
            if (id.isBlank() || schedulePrompt.text.isBlank()) {
                toast("Schedule id and prompt are required.")
            } else {
                save(config.copy(schedules = config.schedules.filter { it.id != id } +
                    ScheduleTarget(
                        id = id,
                        promptTemplate = schedulePrompt.text.toString(),
                        dailyTime = scheduleDaily.text.toString().trim(),
                        intervalSeconds = scheduleInterval.text.toString().toLongOrNull() ?: 0,
                        cron = scheduleCron.text.toString().trim(),
                        missedPolicy = scheduleMissed.text.toString().trim()
                            .ifBlank { "catch_up_once" },
                    )))
            }
        }

        root.addView(heading("ntfy push"))
        for (sub in config.ntfy) {
            root.addView(text("${sub.id} ${sub.server}/${sub.topic} ${if (sub.enabled) "on" else "off"}"))
            button("Delete ntfy ${sub.id}") {
                save(config.copy(ntfy = config.ntfy.filter { it.id != sub.id }))
            }
        }
        val ntfyId = field("ntfy id", "", "alerts")
        val ntfyServer = field("ntfy server", "https://ntfy.sh")
        val ntfyTopic = field("ntfy topic", "", "operit-alerts")
        val ntfyToken = field("ntfy token, optional", "")
        button("Add ntfy subscription") {
            val id = ntfyId.text.toString().trim()
            val topic = ntfyTopic.text.toString().trim()
            if (id.isBlank() || topic.isBlank()) toast("ntfy id and topic are required.")
            else save(config.copy(ntfy = config.ntfy.filter { it.id != id } + NtfySubscription(
                id = id, server = ntfyServer.text.toString().trim(),
                topic = topic, token = ntfyToken.text.toString().trim(),
            )))
        }

        root.addView(heading("UnifiedPush"))
        root.addView(text(
            "Distributors installed: " +
                UnifiedPushReceiver.installedDistributors(this).joinToString(", ")
                    .ifBlank { "none" } +
                "\nEndpoint: ${config.unifiedPushEndpoint.ifBlank { "not registered" }}",
        ))
        val distributor = field("Distributor package, blank means first installed",
            config.unifiedPushDistributor)
        button("Register UnifiedPush") {
            save(config.copy(unifiedPushDistributor = distributor.text.toString().trim()),
                restart = false)
            val used = UnifiedPushReceiver.register(this)
            toast(if (used == null) "No UnifiedPush distributor installed."
            else "Registration requested from $used.")
        }
        button("Unregister UnifiedPush") {
            UnifiedPushReceiver.unregister(this)
            render()
        }
        button("Copy UnifiedPush endpoint") {
            if (config.unifiedPushEndpoint.isBlank()) {
                toast("No endpoint yet. Register first.")
            } else {
                val clipboard = getSystemService(ClipboardManager::class.java)
                clipboard.setPrimaryClip(ClipData.newPlainText(
                    "Operit UnifiedPush endpoint", config.unifiedPushEndpoint))
                toast("Endpoint copied. A sender POSTs to it to wake the agent.")
            }
        }
        root.addView(text(
            "Senders POST to the endpoint through the distributor, for " +
                "example an ntfy server acting as distributor. Set a fetch " +
                "URL on the unifiedpush route to make the POST body an " +
                "opaque wake signal and fetch the real payload on wake.",
            14f, Color.LTGRAY,
        ))

        root.addView(heading("FCM high priority wake (optional)"))
        if (!FcmWakeBridge.isCompiledIn()) {
            root.addView(text(
                "Not compiled into this build. Rebuild with the operitFcm " +
                    "Gradle property to add firebase-messaging, then enter " +
                    "your own Firebase project values here. No token is " +
                    "faked in builds without FCM.",
                14f, Color.LTGRAY,
            ))
        } else {
            root.addView(text(
                "Enter the values from your Firebase project " +
                    "google-services.json. Your server sends a data-only " +
                    "message with android priority high to the token below.",
                14f, Color.LTGRAY,
            ))
        }
        val fcmEnabled = check("FCM wake enabled", config.fcmEnabled)
        val fcmApiKey = field("Firebase API key", config.fcmApiKey)
        val fcmAppId = field("Firebase app id", config.fcmAppId,
            "1:1234567890:android:abcdef")
        val fcmProjectId = field("Firebase project id", config.fcmProjectId)
        val fcmSenderId = field("Firebase sender id", config.fcmSenderId)
        root.addView(text(
            "Registration token: " +
                config.fcmToken.ifBlank { "none yet" },
            13f, Color.LTGRAY,
        ))
        button("Save FCM settings") {
            save(config.copy(
                fcmEnabled = fcmEnabled.isChecked,
                fcmApiKey = fcmApiKey.text.toString().trim(),
                fcmAppId = fcmAppId.text.toString().trim(),
                fcmProjectId = fcmProjectId.text.toString().trim(),
                fcmSenderId = fcmSenderId.text.toString().trim(),
            ))
            val initialized = FcmWakeBridge.initIfCompiled(this)
            toast(
                when {
                    !FcmWakeBridge.isCompiledIn() ->
                        "Saved. This build has no FCM compiled in."
                    initialized -> "Saved. FCM initialized, token requested."
                    else -> "Saved. FCM values incomplete or disabled."
                },
            )
            render()
        }
        button("Copy FCM token") {
            if (config.fcmToken.isBlank()) toast("No FCM token yet.")
            else {
                val clipboard = getSystemService(ClipboardManager::class.java)
                clipboard.setPrimaryClip(ClipData.newPlainText(
                    "Operit FCM token", config.fcmToken))
                toast("FCM token copied.")
            }
        }

        root.addView(heading("Delivery log"))
        button("Refresh") { render() }
        val log = TriggerStore.deliveryLog(this)
        if (log.length() == 0) root.addView(text("No deliveries yet."))
        for (index in log.length() - 1 downTo maxOf(0, log.length() - 50)) {
            val entry: JSONObject = log.optJSONObject(index) ?: continue
            root.addView(text(
                "${java.time.Instant.ofEpochMilli(entry.optLong("atMillis"))} " +
                    "${entry.optString("kind")} ${entry.optString("routeId")} " +
                    "${entry.optString("event")} ${entry.optString("status")} " +
                    entry.optString("detail"),
                13f, Color.LTGRAY,
            ))
        }
        root.addView(text(
            "Pending unacknowledged deliveries: ${TriggerStore.pending(this).size}. " +
                "They replay until the agent acknowledges them.",
        ))
    }
}
