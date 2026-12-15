package app.operit.trigger

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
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
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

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
        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK
        val outer = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
        }
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(24, 12, 24, 12)
            setBackgroundColor(Color.BLACK)
        }
        header.addView(Button(this).apply {
            text = "Back"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.rgb(40, 0, 0))
            setOnClickListener { finish() }
        })
        header.addView(TextView(this).apply {
            text = "Configure Background Triggers"
            textSize = 20f
            setTextColor(Color.WHITE)
            setPadding(24, 12, 12, 12)
        })
        outer.addView(header)
        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.BLACK)
            isFillViewport = true
            clipToPadding = false
        }
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 24, 48, 48)
            setBackgroundColor(Color.BLACK)
        }
        scroll.addView(root)
        outer.addView(scroll, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f,
        ))
        setContentView(outer)
        applySystemInsets(outer)
        render()
    }

    /**
     * Keeps the header below the status bar and cutout, and the last
     * control above the gesture or three-button navigation bar and the
     * keyboard. Android 15 edge-to-edge otherwise crops both ends.
     */
    private fun applySystemInsets(outer: View) {
        outer.setOnApplyWindowInsetsListener { view, insets ->
            val padding = insetsPadding(insets)
            view.setPadding(padding[0], padding[1], padding[2], padding[3])
            insets
        }
        outer.requestApplyInsets()
    }

    private fun insetsPadding(insets: WindowInsets): IntArray {
        var left = insets.systemWindowInsetLeft
        var top = insets.systemWindowInsetTop
        var right = insets.systemWindowInsetRight
        var bottom = insets.systemWindowInsetBottom
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            insets.displayCutout?.let { cutout ->
                left = maxOf(left, cutout.safeInsetLeft)
                top = maxOf(top, cutout.safeInsetTop)
                right = maxOf(right, cutout.safeInsetRight)
                bottom = maxOf(bottom, cutout.safeInsetBottom)
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val bars = insets.getInsets(
                WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout(),
            )
            val ime = insets.getInsets(WindowInsets.Type.ime())
            left = maxOf(left, bars.left)
            top = maxOf(top, bars.top)
            right = maxOf(right, bars.right)
            bottom = maxOf(bottom, bars.bottom, ime.bottom)
        }
        return intArrayOf(left, top, right, bottom)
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

    private fun field(
        label: String, value: String, hint: String = "", secret: Boolean = false,
    ): EditText {
        root.addView(text(label, 14f, Color.LTGRAY))
        val edit = EditText(this).apply {
            setText(value)
            this.hint = hint
            setTextColor(Color.WHITE)
            setHintTextColor(Color.GRAY)
            if (secret) {
                inputType = InputType.TYPE_CLASS_TEXT or
                    InputType.TYPE_TEXT_VARIATION_PASSWORD
            }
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

    private fun wakeChecks(wake: WakeOptions): List<CheckBox> = listOf(
        check("Notify", wake.notify),
        check("Open app", wake.openApp),
        check("Floating window", wake.floating),
        check("Notify reply", wake.notifyReply),
    )

    private fun wakeFrom(boxes: List<CheckBox>): WakeOptions = WakeOptions(
        boxes[0].isChecked, boxes[1].isChecked, boxes[2].isChecked, boxes[3].isChecked,
    )

    private fun bindLabel(mode: BindMode): String = when (mode) {
        BindMode.LOOPBACK -> "LOOPBACK (this phone only, secure default)"
        BindMode.LAN -> "LAN (local network)"
        BindMode.TAILSCALE -> "TAILSCALE (tailnet only)"
        BindMode.ALL -> "ALL (every interface, warning)"
    }

    private fun localTime(millis: Long): String {
        if (millis <= 0) return "not set"
        return DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss z")
            .withZone(ZoneId.systemDefault()).format(Instant.ofEpochMilli(millis))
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
        root.addView(text(
            "Security: bind ${config.bindMode}, token " +
                (if (config.globalToken.length >= 16) "set" else "missing or short") +
                ", routes enabled ${config.routes.count { it.enabled }}/${config.routes.size}. " +
                if (config.bindMode == BindMode.LOOPBACK) {
                    "Loopback only is the secure default."
                } else {
                    "Warning: non-loopback bind exposes the webhook beyond this phone. " +
                        "Keep the token set and disable routes you do not use."
                },
            14f, if (config.bindMode == BindMode.LOOPBACK) Color.LTGRAY else Color.RED,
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
            BindMode.values().map { bindLabel(it) },
        )
        bindSpinner.setSelection(BindMode.values().indexOf(config.bindMode))
        root.addView(bindSpinner)
        val maxBody = field(
            "Max body bytes, 0 means no configured cap",
            config.maxBodyBytes.toString(),
        )
        button("Save server settings") {
            val nextPort = port.text.toString().toIntOrNull()
            val nextMaxBody = maxBody.text.toString().toLongOrNull()
            if (nextPort == null || nextPort !in 1..65535) {
                toast("Port must be from 1 to 65535.")
            } else if (nextMaxBody == null || nextMaxBody < 0) {
                toast("Max body bytes must be 0 or more. 0 means no configured cap.")
            } else {
                save(config.copy(
                    enabled = enabled.isChecked,
                    port = nextPort,
                    bindMode = BindMode.values()[bindSpinner.selectedItemPosition],
                    maxBodyBytes = nextMaxBody,
                    exited = false,
                ))
                toast("Saved. Webhook ${if (enabled.isChecked) "listening" else "off"} on port $nextPort.")
            }
        }

        root.addView(heading("Addresses"))
        val addresses = TriggerNetwork.addresses()
        if (addresses.isEmpty()) root.addView(text("No LAN or Tailscale address found."))
        for ((iface, address) in addresses) {
            val kind = if (TriggerNetwork.isTailscale(address)) "Tailscale" else "LAN"
            val reachable = when (config.bindMode) {
                BindMode.LOOPBACK -> false
                BindMode.LAN -> kind == "LAN"
                BindMode.TAILSCALE -> kind == "Tailscale"
                BindMode.ALL -> true
            }
            root.addView(text(
                "$kind $iface http://$address:${config.port}/hook/generic" +
                    if (reachable) "" else " (not reachable with ${config.bindMode} bind)",
                14f, if (reachable) Color.WHITE else Color.GRAY,
            ).apply { setTextIsSelectable(true) })
        }
        root.addView(text("Loopback http://127.0.0.1:${config.port}/hook/generic").apply { setTextIsSelectable(true) })
        root.addView(text(
            "A public sender needs Tailscale Funnel, a tunnel, ntfy or " +
                "UnifiedPush. A phone behind carrier NAT has no public inbound address.",
            14f, Color.LTGRAY,
        ))

        root.addView(heading("Global token"))
        root.addView(text("Send as Authorization: Bearer token, X-Operit-Token, or Basic password."))
        val tokenField = field("Token", config.globalToken, secret = true)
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
            val routeToken = field(
                "Route token for ${route.id}, blank uses global token",
                route.token, secret = true,
            )
            val routeSecret = field(
                "GitHub secret for ${route.id}, blank uses route or global token",
                route.secret, secret = true,
            )
            val eventFilter = field(
                "GitHub event filter for ${route.id}, comma separated, blank means all",
                route.eventFilter, "push,pull_request",
            )
            val fetchUrl = field(
                "Opaque wake fetch URL for ${route.id}, blank means direct payload",
                route.fetchUrl, "https://example.com/wake-payload",
            )
            val fetchAuth = field(
                "Fetch Authorization header for ${route.id}, optional",
                route.fetchAuthHeader, secret = true,
            )
            val wakeBoxes = wakeChecks(route.wake)
            button("Save ${route.id}") {
                save(config.copy(routes = config.routes.map {
                    if (it.id != route.id) it else it.copy(
                        chatId = chat.text.toString().trim(),
                        promptTemplate = prompt.text.toString(),
                        token = routeToken.text.toString().trim(),
                        secret = routeSecret.text.toString().trim(),
                        eventFilter = eventFilter.text.toString().trim(),
                        fetchUrl = fetchUrl.text.toString().trim(),
                        fetchAuthHeader = fetchAuth.text.toString().trim(),
                        wake = wakeFrom(wakeBoxes),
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
                save(config.copy(routes = config.routes + TriggerRoute(id, enabled = false)))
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
            val pollEnabled = check("Poll ${poll.id} enabled", poll.enabled)
            val editPollUrl = field("URL for ${poll.id}", poll.url)
            val editPollInterval = field("Interval seconds for ${poll.id}", poll.intervalSeconds.toString())
            val editPollChat = field("Chat id for ${poll.id}, empty means new chat", poll.chatId)
            val editPollPrompt = field("Prompt template for ${poll.id}", poll.promptTemplate)
            val editPollAuth = field("Authorization header for ${poll.id}", poll.authHeader, secret = true)
            val editPollHeaders = field("Extra headers JSON for ${poll.id}", poll.headersJson, secret = true)
            val editPollBackoffBase = field("Backoff base seconds for ${poll.id}", poll.backoffBaseSeconds.toString())
            val editPollBackoffMax = field("Backoff max seconds for ${poll.id}", poll.backoffMaxSeconds.toString())
            val editPollJsonPath = field("JSON path for ${poll.id}", poll.jsonPath)
            val pollWake = wakeChecks(poll.wake)
            button("Save poll ${poll.id}") {
                val interval = editPollInterval.text.toString().toLongOrNull()
                if (editPollUrl.text.isBlank() || interval == null || interval < 5) {
                    toast("Poll URL is required and interval must be at least 5 seconds.")
                } else save(config.copy(polls = config.polls.map {
                    if (it.id != poll.id) it else it.copy(
                        enabled = pollEnabled.isChecked,
                        url = editPollUrl.text.toString().trim(),
                        intervalSeconds = interval,
                        chatId = editPollChat.text.toString().trim(),
                        promptTemplate = editPollPrompt.text.toString(),
                        authHeader = editPollAuth.text.toString().trim(),
                        headersJson = editPollHeaders.text.toString().trim().ifBlank { "{}" },
                        backoffBaseSeconds = editPollBackoffBase.text.toString().toLongOrNull()?.coerceAtLeast(1) ?: it.backoffBaseSeconds,
                        backoffMaxSeconds = editPollBackoffMax.text.toString().toLongOrNull()?.coerceAtLeast(1) ?: it.backoffMaxSeconds,
                        jsonPath = editPollJsonPath.text.toString().trim(),
                        wake = wakeFrom(pollWake),
                    )
                }))
            }
        }
        val pollId = field("Poll id", "", "github-main")
        val pollUrl = field("Poll URL", "", "https://api.github.com/repos/owner/repo/commits/main")
        val pollInterval = field("Interval seconds", "120")
        val pollAuth = field("Authorization header value, optional", "", "Bearer token", secret = true)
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
            // Scheduler panel entries re-sync every minute, so acting
            // on one here would silently resurrect. Label the owner
            // and offer no disable, delete or run action for it.
            val managedInScheduler =
                schedule.id.startsWith(TriggerChannel.SCHEDULER_PREFIX)
            root.addView(text(
                "${schedule.id} " +
                    when {
                        managedInScheduler -> "managed in Scheduler"
                        schedule.enabled -> "enabled"
                        else -> "disabled"
                    } +
                    ", next fire " +
                    if (!schedule.enabled || schedule.nextFireAtMillis <= 0) {
                        "none"
                    } else {
                        localTime(schedule.nextFireAtMillis)
                    } +
                    "\n${schedule.promptTemplate.take(160)}",
            ))
            if (!managedInScheduler) {
                if (schedule.enabled) {
                    button("Run ${schedule.id} now") {
                        Thread {
                            TriggerEngine.fireSchedule(this, schedule.id, force = true)
                        }.start()
                        toast("Running ${schedule.id}.")
                    }
                    button("Disable schedule ${schedule.id}") {
                        TriggerEngine.setScheduleEnabled(
                            this, schedule.id, enabled = false,
                        )
                        toast("Schedule ${schedule.id} disabled. Alarm cancelled, " +
                            "next fire none.")
                        render()
                    }
                } else {
                    button("Enable schedule ${schedule.id}") {
                        val enabled = TriggerEngine.setScheduleEnabled(
                            this, schedule.id, enabled = true,
                        )
                        toast("Schedule ${schedule.id} enabled. Next fire " +
                            localTime(enabled?.nextFireAtMillis ?: 0) + ".")
                        render()
                    }
                }
                button("Delete schedule ${schedule.id}") {
                    android.app.AlertDialog.Builder(this)
                        .setTitle("Delete schedule")
                        .setMessage(
                            "Delete schedule ${schedule.id}? Its alarm is " +
                                "cancelled and its pending deliveries are " +
                                "removed. Other triggers keep running.",
                        )
                        .setNegativeButton("Cancel", null)
                        .setPositiveButton("Delete schedule") { _, _ ->
                            val (_, pendingRemoved) =
                                TriggerEngine.deleteSchedule(this, schedule.id)
                            toast("Schedule ${schedule.id} deleted. " +
                                "$pendingRemoved pending deliveries removed.")
                            render()
                        }
                        .show()
                }
            }
            if (!managedInScheduler) {
            val scheduleEnabled = check("Schedule ${schedule.id} enabled", schedule.enabled)
            val scheduleExact = check("Exact alarm for ${schedule.id}", schedule.exact)
            val editSchedulePrompt = field("Prompt for ${schedule.id}", schedule.promptTemplate)
            val editScheduleChat = field("Chat id for ${schedule.id}, empty means new chat", schedule.chatId)
            val editScheduleDaily = field("Daily time HH:mm for ${schedule.id}", schedule.dailyTime)
            val editScheduleInterval = field("Interval seconds for ${schedule.id}", schedule.intervalSeconds.toString())
            val editScheduleCron = field("Cron for ${schedule.id}", schedule.cron)
            val editScheduleAt = field("One-shot epoch millis for ${schedule.id}, 0 means unused", schedule.atMillis.toString())
            val editScheduleMissed = field("Missed policy for ${schedule.id}", schedule.missedPolicy)
            val editScheduleMaxCatchUp = field("Max catch-up for ${schedule.id}", schedule.maxCatchUp.toString())
            val editScheduleRetryCount = field("Retry count for ${schedule.id}, 0 means no cap", schedule.retryCount.toString())
            val editScheduleRetryDelay = field("Retry delay seconds for ${schedule.id}", schedule.retryDelaySeconds.toString())
            val scheduleWake = wakeChecks(schedule.wake)
            button("Save schedule ${schedule.id}") {
                // Same partial-update operation as the tools and the
                // Flutter panel: disabling here cancels the alarm and
                // clears next-fire without clearing Exit/Stop latches
                // or restarting unrelated triggers.
                val wake = wakeFrom(scheduleWake)
                val fields = JSONObject()
                    .put("enabled", scheduleEnabled.isChecked)
                    .put("exact", scheduleExact.isChecked)
                    .put("promptTemplate", editSchedulePrompt.text.toString())
                    .put("chatId", editScheduleChat.text.toString().trim())
                    .put("dailyTime", editScheduleDaily.text.toString().trim())
                    .put("intervalSeconds",
                        editScheduleInterval.text.toString().toLongOrNull()
                            ?.coerceAtLeast(0) ?: schedule.intervalSeconds)
                    .put("cron", editScheduleCron.text.toString().trim())
                    .put("atMillis",
                        editScheduleAt.text.toString().toLongOrNull()
                            ?.coerceAtLeast(0) ?: schedule.atMillis)
                    .put("missedPolicy",
                        editScheduleMissed.text.toString().trim()
                            .ifBlank { "catch_up_once" })
                    .put("maxCatchUp",
                        editScheduleMaxCatchUp.text.toString().toIntOrNull()
                            ?.coerceAtLeast(0) ?: schedule.maxCatchUp)
                    .put("retryCount",
                        editScheduleRetryCount.text.toString().toIntOrNull()
                            ?.coerceAtLeast(0) ?: schedule.retryCount)
                    .put("retryDelaySeconds",
                        editScheduleRetryDelay.text.toString().toLongOrNull()
                            ?.coerceAtLeast(1) ?: schedule.retryDelaySeconds)
                    .put("notify", wake.notify)
                    .put("openApp", wake.openApp)
                    .put("floating", wake.floating)
                    .put("notifyReply", wake.notifyReply)
                runCatching {
                    TriggerEngine.updateSchedule(this, schedule.id, fields)
                }.onSuccess { updated ->
                    toast("Schedule ${schedule.id} saved. " +
                        if (updated?.enabled == true) {
                            "Next fire " + localTime(updated.nextFireAtMillis) + "."
                        } else {
                            "Disabled, next fire none."
                        })
                    render()
                }.onFailure { error ->
                    toast("Schedule not saved: ${error.message}")
                }
            }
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
            val ntfyEnabled = check("ntfy ${sub.id} enabled", sub.enabled)
            val editNtfyServer = field("Server for ${sub.id}", sub.server)
            val editNtfyTopic = field("Topic for ${sub.id}", sub.topic)
            val editNtfyChat = field("Chat id for ${sub.id}, empty means new chat", sub.chatId)
            val editNtfyPrompt = field("Prompt template for ${sub.id}", sub.promptTemplate)
            val editNtfyToken = field("Token for ${sub.id}", sub.token, secret = true)
            val ntfyWake = wakeChecks(sub.wake)
            button("Save ntfy ${sub.id}") {
                if (editNtfyServer.text.isBlank() || editNtfyTopic.text.isBlank()) {
                    toast("ntfy server and topic are required.")
                } else save(config.copy(ntfy = config.ntfy.map {
                    if (it.id != sub.id) it else it.copy(
                        enabled = ntfyEnabled.isChecked,
                        server = editNtfyServer.text.toString().trim(),
                        topic = editNtfyTopic.text.toString().trim(),
                        chatId = editNtfyChat.text.toString().trim(),
                        promptTemplate = editNtfyPrompt.text.toString(),
                        token = editNtfyToken.text.toString().trim(),
                        wake = wakeFrom(ntfyWake),
                    )
                }))
            }
        }
        val ntfyId = field("ntfy id", "", "alerts")
        val ntfyServer = field("ntfy server", "https://ntfy.sh")
        val ntfyTopic = field("ntfy topic", "", "operit-alerts")
        val ntfyToken = field("ntfy token, optional", "", secret = true)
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
        root.addView(text(
            "Pending unacknowledged deliveries: ${TriggerStore.pending(this).size}. " +
                "They replay until the agent acknowledges them. Times are local.",
        ))
        button("Refresh") { render() }
        button("Clear delivery log") {
            TriggerStore.clearDeliveryLog(this)
            render()
        }
        val log = TriggerStore.deliveryLog(this)
        if (log.length() == 0) root.addView(text("No deliveries yet."))
        var shown = 0
        var index = log.length() - 1
        while (index >= 0 && shown < 50) {
            val entry: JSONObject = log.optJSONObject(index) ?: run { index--; continue }
            var count = Regex("count=(\\d+)").find(entry.optString("detail"))
                ?.groupValues?.get(1)?.toIntOrNull() ?: 1
            var oldest = entry.optLong("atMillis")
            if (entry.optString("kind") == "worker" &&
                entry.optString("event") == "run" &&
                entry.optString("status") == "ok"
            ) {
                var previous = index - 1
                while (previous >= 0) {
                    val older = log.optJSONObject(previous) ?: break
                    if (older.optString("kind") != "worker" ||
                        older.optString("event") != "run" ||
                        older.optString("status") != "ok"
                    ) break
                    count += Regex("count=(\\d+)").find(older.optString("detail"))
                        ?.groupValues?.get(1)?.toIntOrNull() ?: 1
                    oldest = older.optLong("atMillis")
                    previous--
                }
                index = previous + 1
            }
            val detail = entry.optString("detail")
                .replace(Regex("count=\\d+"), "").trim()
            root.addView(text(
                "${localTime(entry.optLong("atMillis"))} " +
                    "${entry.optString("kind")} ${entry.optString("routeId")} " +
                    "${entry.optString("event")} ${entry.optString("status")}" +
                    (if (count > 1) " x$count since ${localTime(oldest)}" else "") +
                    (if (detail.isBlank()) "" else " $detail"),
                13f, Color.LTGRAY,
            ))
            shown++
            index--
        }
    }
}
