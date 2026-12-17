package app.operit

import android.content.Context
import java.security.MessageDigest
import java.security.SecureRandom
import org.json.JSONArray
import org.json.JSONObject

/**
 * Per-agent control plane for Shower virtual displays.
 *
 * Ideas adapted from Agent-VScreen (MIT) and Virtual Screen (ideas only,
 * no code copied): per-agent tokens, permission tiers, per-app blocked
 * and read-only lists, an exclusive lease with an idle deadline,
 * observation receipts that reject stale input, confirmation for
 * high-risk actions, take-over, handoff for secrets, and an audit log.
 *
 * The plane never routes a failed or stale operation to the main
 * screen. Callers must surface the denial instead.
 */
internal object ShowerControlPlane {

    /** Permission tiers, narrowest first. */
    enum class Tier(val wire: String) {
        LOOK_ONLY("look_only"),
        STEADY("steady"),
        EASY("easy"),
        FULL("full");

        companion object {
            /** Parses a wire tier name, rejecting unknown values by name. */
            fun parse(value: String): Tier =
                entries.firstOrNull { it.wire == value.trim().lowercase() }
                    ?: throw IllegalArgumentException(
                        "Unknown Shower permission tier: $value. Use look_only, steady, easy, or full"
                    )
        }
    }

    /** Operation classes the tier matrix decides on. */
    enum class OpClass { OBSERVE, NAVIGATE, INPUT, TEXT, LAUNCH, CLOSE, HIGH_RISK }

    /** User settings, mirrored from the Shower control settings panel. */
    data class Settings(
        val requireAgentToken: Boolean = false,
        val leaseIdleSeconds: Long = 300,
        val observationMaxAgeSeconds: Long = 120,
        val requireObservationReceipt: Boolean = true,
        val confirmHighRisk: Boolean = true,
        val confirmationExpirySeconds: Long = 300,
        val pipPreview: Boolean = false,
        val auditMaxEntries: Int = 500,
        val onboardingCodeMinutes: Long = 15,
        val blockedApps: List<String> = emptyList(),
        val readOnlyApps: List<String> = emptyList(),
        val highRiskApps: List<String> = emptyList(),
        val highRiskKeywords: List<String> = DEFAULT_HIGH_RISK_KEYWORDS,
    ) {
        /** Serializes settings for persistence and the settings panel. */
        fun toJson(): JSONObject = JSONObject()
            .put("requireAgentToken", requireAgentToken)
            .put("leaseIdleSeconds", leaseIdleSeconds)
            .put("observationMaxAgeSeconds", observationMaxAgeSeconds)
            .put("requireObservationReceipt", requireObservationReceipt)
            .put("confirmHighRisk", confirmHighRisk)
            .put("confirmationExpirySeconds", confirmationExpirySeconds)
            .put("pipPreview", pipPreview)
            .put("auditMaxEntries", auditMaxEntries)
            .put("onboardingCodeMinutes", onboardingCodeMinutes)
            .put("blockedApps", JSONArray(blockedApps))
            .put("readOnlyApps", JSONArray(readOnlyApps))
            .put("highRiskApps", JSONArray(highRiskApps))
            .put("highRiskKeywords", JSONArray(highRiskKeywords))

        companion object {
            val DEFAULT_HIGH_RISK_KEYWORDS = listOf(
                "pay", "payment", "purchase", "buy now", "checkout", "transfer",
                "send money", "confirm order", "place order", "delete account",
                "wire", "withdraw",
            )

            /** Parses settings, clamping only to non-negative ranges stated in the panel. */
            fun fromJson(json: JSONObject?): Settings {
                if (json == null) return Settings()
                fun strings(key: String, fallback: List<String>): List<String> {
                    val array = json.optJSONArray(key) ?: return fallback
                    return List(array.length()) { array.optString(it).trim() }
                        .filter { it.isNotEmpty() }
                }
                return Settings(
                    requireAgentToken = json.optBoolean("requireAgentToken", false),
                    leaseIdleSeconds = json.optLong("leaseIdleSeconds", 300).coerceAtLeast(0),
                    observationMaxAgeSeconds =
                        json.optLong("observationMaxAgeSeconds", 120).coerceAtLeast(0),
                    requireObservationReceipt =
                        json.optBoolean("requireObservationReceipt", true),
                    confirmHighRisk = json.optBoolean("confirmHighRisk", true),
                    confirmationExpirySeconds =
                        json.optLong("confirmationExpirySeconds", 300).coerceAtLeast(1),
                    pipPreview = json.optBoolean("pipPreview", false),
                    auditMaxEntries = json.optInt("auditMaxEntries", 500).coerceAtLeast(0),
                    onboardingCodeMinutes =
                        json.optLong("onboardingCodeMinutes", 15).coerceAtLeast(1),
                    blockedApps = strings("blockedApps", emptyList()),
                    readOnlyApps = strings("readOnlyApps", emptyList()),
                    highRiskApps = strings("highRiskApps", emptyList()),
                    highRiskKeywords = strings("highRiskKeywords", DEFAULT_HIGH_RISK_KEYWORDS),
                )
            }
        }
    }

    /** One registered agent. Only the token hash is stored, never the token. */
    data class Agent(
        val id: String,
        val name: String,
        val tokenHash: String,
        val tier: Tier,
        val createdAtMs: Long,
        val expiresAtMs: Long,
        val oneTimeCode: Boolean,
        var usedAtMs: Long = 0,
        var revoked: Boolean = false,
        val blockedApps: List<String> = emptyList(),
        val readOnlyApps: List<String> = emptyList(),
        val allowedApps: List<String> = emptyList(),
    ) {
        /** Public view for status and the panel. Never includes the hash. */
        fun publicJson(nowMs: Long): JSONObject = JSONObject()
            .put("agentId", id)
            .put("name", name)
            .put("tier", tier.wire)
            .put("createdAtMs", createdAtMs)
            .put("expiresAtMs", expiresAtMs)
            .put("oneTimeCode", oneTimeCode)
            .put("usedAtMs", usedAtMs)
            .put("revoked", revoked)
            .put("expired", expiresAtMs in 1..nowMs)
            .put("blockedApps", JSONArray(blockedApps))
            .put("readOnlyApps", JSONArray(readOnlyApps))
            .put("allowedApps", JSONArray(allowedApps))

        /** Persisted view including the hash. Never returned to agents. */
        fun storedJson(): JSONObject = publicJson(0)
            .put("tokenHash", tokenHash)
            .put("expired", false)

        companion object {
            /** Restores one persisted agent. */
            fun fromJson(json: JSONObject): Agent {
                fun strings(key: String): List<String> {
                    val array = json.optJSONArray(key) ?: return emptyList()
                    return List(array.length()) { array.optString(it) }
                }
                return Agent(
                    id = json.getString("agentId"),
                    name = json.optString("name", "agent"),
                    tokenHash = json.getString("tokenHash"),
                    tier = Tier.parse(json.optString("tier", "steady")),
                    createdAtMs = json.optLong("createdAtMs"),
                    expiresAtMs = json.optLong("expiresAtMs"),
                    oneTimeCode = json.optBoolean("oneTimeCode"),
                    usedAtMs = json.optLong("usedAtMs"),
                    revoked = json.optBoolean("revoked"),
                    blockedApps = strings("blockedApps"),
                    readOnlyApps = strings("readOnlyApps"),
                    allowedApps = strings("allowedApps"),
                )
            }
        }
    }

    /** Exclusive lease on one session, extended by every authorized operation. */
    data class Lease(
        val sessionId: String,
        val agentId: String,
        val agentName: String,
        var idleDeadlineMs: Long,
    )

    /** Latest observation receipt for one session. */
    data class Observation(
        val id: String,
        val sessionId: String,
        val packageName: String,
        val issuedAtMs: Long,
    )

    /** Pending user confirmation for one high-risk operation. */
    data class Confirmation(
        val id: String,
        val agentId: String,
        val agentName: String,
        val operation: String,
        val packageName: String,
        val summary: String,
        val expiresAtMs: Long,
        var approved: Boolean = false,
    ) {
        /** Panel view. The summary never contains typed text or secrets. */
        fun publicJson(): JSONObject = JSONObject()
            .put("confirmationId", id)
            .put("agentId", agentId)
            .put("agentName", agentName)
            .put("operation", operation)
            .put("packageName", packageName)
            .put("summary", summary)
            .put("expiresAtMs", expiresAtMs)
            .put("approved", approved)
    }

    /** Authorization outcome. Denials carry the exact reason for the agent. */
    sealed class Decision {
        data class Allowed(val agent: Agent?) : Decision()
        data class Denied(val reason: String, val confirmationId: String? = null) : Decision()
    }

    private const val PREFS = "shower_control"
    private val random = SecureRandom()
    private var loaded = false
    private var settings = Settings()
    private val agents = LinkedHashMap<String, Agent>()
    private val leases = LinkedHashMap<String, Lease>()
    private val observations = LinkedHashMap<String, Observation>()
    private val confirmations = LinkedHashMap<String, Confirmation>()
    private val handoffSessions = LinkedHashSet<String>()
    private val previewSessions = LinkedHashSet<String>()
    private val audit = ArrayDeque<JSONObject>()
    private var pinHash: String? = null

    /** Clock seam for unit tests. */
    @Volatile var clockMs: () -> Long = { System.currentTimeMillis() }

    /** Loads persisted agents, settings, PIN hash, and audit once per process. */
    @Synchronized
    fun ensureLoaded(context: Context) {
        if (loaded) return
        loaded = true
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        settings = Settings.fromJson(
            prefs.getString("settings_json", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
        )
        pinHash = prefs.getString("pin_hash", null)
        val storedAgents = prefs.getString("agents_json", null)
            ?.let { runCatching { JSONArray(it) }.getOrNull() }
        if (storedAgents != null) {
            for (index in 0 until storedAgents.length()) {
                runCatching { Agent.fromJson(storedAgents.getJSONObject(index)) }
                    .getOrNull()?.let { agents[it.id] = it }
            }
        }
        val storedAudit = prefs.getString("audit_json", null)
            ?.let { runCatching { JSONArray(it) }.getOrNull() }
        if (storedAudit != null) {
            for (index in 0 until storedAudit.length()) {
                audit.addLast(storedAudit.getJSONObject(index))
            }
        }
    }

    /** Persists agents, settings, PIN hash, and audit. Leases stay in memory. */
    @Synchronized
    private fun persist(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit()
            .putString("settings_json", settings.toJson().toString())
            .putString(
                "agents_json",
                JSONArray(agents.values.map { it.storedJson() }).toString(),
            )
            .putString("audit_json", JSONArray(audit.toList()).toString())
            .putString("pin_hash", pinHash)
            .apply()
    }

    /** Current settings snapshot. */
    @Synchronized
    fun currentSettings(): Settings = settings

    /** Replaces settings from the panel and persists them. */
    @Synchronized
    fun updateSettings(context: Context, json: JSONObject): Settings {
        ensureLoaded(context)
        settings = Settings.fromJson(json)
        trimAudit()
        persist(context)
        audit(context, null, "settings_update", "", "", "allowed", "Settings updated in panel")
        return settings
    }

    /** SHA-256 hex of a token or PIN. Raw secrets are never stored or logged. */
    fun hashSecret(secret: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest(secret.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

    /** Constant-time hash comparison. */
    private fun secretMatches(secret: String, expectedHash: String): Boolean =
        MessageDigest.isEqual(
            hashSecret(secret).toByteArray(Charsets.UTF_8),
            expectedHash.toByteArray(Charsets.UTF_8),
        )

    /**
     * Creates an agent and returns its raw credential exactly once.
     * Lifetime options: one_time_code, minutes, hours, days, never.
     * The amount applies to minutes, hours, and days.
     */
    @Synchronized
    fun createAgent(
        context: Context,
        name: String,
        tier: Tier,
        lifetime: String,
        amount: Long,
        blockedApps: List<String>,
        readOnlyApps: List<String>,
        allowedApps: List<String>,
    ): JSONObject {
        ensureLoaded(context)
        val now = clockMs()
        val oneTime = lifetime == "one_time_code"
        val credential = if (oneTime) {
            val alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
            (1..8).map { alphabet[random.nextInt(alphabet.length)] }.joinToString("")
        } else {
            val bytes = ByteArray(24).also { random.nextBytes(it) }
            "shw_" + bytes.joinToString("") { "%02x".format(it) }
        }
        val expiresAt = when (lifetime) {
            "one_time_code" -> now + settings.onboardingCodeMinutes * 60_000
            "minutes" -> now + amount.coerceAtLeast(1) * 60_000
            "hours" -> now + amount.coerceAtLeast(1) * 3_600_000
            "days" -> now + amount.coerceAtLeast(1) * 86_400_000
            "never" -> 0L
            else -> throw IllegalArgumentException(
                "Unknown token lifetime: $lifetime. Use one_time_code, minutes, hours, days, or never"
            )
        }
        val agent = Agent(
            id = "agent:" + java.util.UUID.randomUUID().toString(),
            name = name.trim().ifEmpty { "agent" },
            tokenHash = hashSecret(credential),
            tier = tier,
            createdAtMs = now,
            expiresAtMs = expiresAt,
            oneTimeCode = oneTime,
            blockedApps = blockedApps,
            readOnlyApps = readOnlyApps,
            allowedApps = allowedApps,
        )
        agents[agent.id] = agent
        persist(context)
        audit(context, agent, "agent_create", "", "", "allowed", "Tier ${tier.wire}, lifetime $lifetime")
        return agent.publicJson(now).put("token", credential)
            .put(
                "detail",
                "Copy this credential now. It is shown once and only its hash is stored.",
            )
    }

    /** Revokes one agent and drops every lease it holds. */
    @Synchronized
    fun revokeAgent(context: Context, agentId: String): JSONObject {
        ensureLoaded(context)
        val agent = agents[agentId]
            ?: throw IllegalArgumentException("Unknown Shower agent: $agentId")
        agent.revoked = true
        leases.values.removeAll { it.agentId == agentId }
        persist(context)
        audit(context, agent, "agent_revoke", "", "", "allowed", "Revoked in panel")
        return agent.publicJson(clockMs())
    }

    /** Sets or clears the confirmation PIN. Only the hash is stored. */
    @Synchronized
    fun setPin(context: Context, pin: String?): JSONObject {
        ensureLoaded(context)
        pinHash = pin?.trim()?.takeIf { it.isNotEmpty() }?.let { hashSecret(it) }
        persist(context)
        audit(context, null, "pin_update", "", "", "allowed", if (pinHash == null) "PIN cleared" else "PIN set")
        return JSONObject().put("pinSet", pinHash != null)
    }

    /** Whether a confirmation PIN is set. */
    @Synchronized
    fun pinSet(): Boolean = pinHash != null

    /**
     * Resolves a presented token to its agent.
     * Returns null for legacy no-token calls when tokens are not required.
     */
    @Synchronized
    fun authenticate(context: Context, token: String?): Agent? {
        ensureLoaded(context)
        val presented = token?.trim().orEmpty()
        if (presented.isEmpty()) {
            if (settings.requireAgentToken) {
                throw IllegalStateException(
                    "Shower agent token required. Create an agent in Settings, " +
                        "Shower control, and pass agent_token on every Shower operation"
                )
            }
            return null
        }
        val now = clockMs()
        val agent = agents.values.firstOrNull { secretMatches(presented, it.tokenHash) }
            ?: throw IllegalStateException("Unknown Shower agent token")
        check(!agent.revoked) { "Shower agent ${agent.name} has been revoked" }
        check(agent.expiresAtMs == 0L || agent.expiresAtMs > now) {
            "Shower agent token for ${agent.name} has expired"
        }
        if (agent.oneTimeCode && agent.usedAtMs != 0L) {
            throw IllegalStateException(
                "One-time Shower onboarding code for ${agent.name} was already used"
            )
        }
        return agent
    }

    /** Tier matrix. Read-only and blocked app lists are applied by authorize. */
    fun tierAllows(tier: Tier, opClass: OpClass): Boolean = when (tier) {
        Tier.LOOK_ONLY -> opClass == OpClass.OBSERVE
        Tier.STEADY -> opClass in setOf(
            OpClass.OBSERVE, OpClass.NAVIGATE, OpClass.INPUT, OpClass.LAUNCH, OpClass.CLOSE,
        )
        Tier.EASY, Tier.FULL -> true
    }

    /**
     * Authorizes one operation on one session.
     * Legacy no-token calls run as full tier but still obey blocked and
     * read-only lists, leases, handoff, and high-risk confirmation.
     */
    @Synchronized
    fun authorize(
        context: Context,
        agent: Agent?,
        sessionId: String,
        packageName: String,
        operation: String,
        opClass: OpClass,
        observationId: String?,
        confirmationId: String?,
        riskLabel: String?,
    ): Decision {
        ensureLoaded(context)
        val now = clockMs()
        fun deny(reason: String, confirmation: String? = null): Decision {
            audit(context, agent, operation, packageName, sessionId, "denied", reason)
            return Decision.Denied(reason, confirmation)
        }
        val blocked = settings.blockedApps + (agent?.blockedApps ?: emptyList())
        if (packageName in blocked) {
            return deny("Package $packageName is on the Shower blocked list")
        }
        if (agent != null && agent.allowedApps.isNotEmpty() &&
            packageName !in agent.allowedApps
        ) {
            return deny("Package $packageName is not on agent ${agent.name} allowed list")
        }
        val readOnly = packageName in settings.readOnlyApps ||
            packageName in (agent?.readOnlyApps ?: emptyList())
        if (readOnly && opClass != OpClass.OBSERVE) {
            return deny("Package $packageName is read-only on Shower; observation only")
        }
        val tier = agent?.tier ?: Tier.FULL
        if (!tierAllows(tier, opClass)) {
            return deny(
                "Agent ${agent?.name ?: "legacy"} tier ${tier.wire} cannot run $operation"
            )
        }
        if (sessionId.isNotEmpty() && sessionId in handoffSessions &&
            opClass != OpClass.OBSERVE
        ) {
            return deny(
                "Session is handed off to the user on the main screen for secrets. " +
                    "Agent input stays blocked until the user resumes it in Shower control settings"
            )
        }
        if (sessionId.isNotEmpty()) {
            val lease = leases[sessionId]
            if (lease != null && lease.idleDeadlineMs in 1..now) {
                leases.remove(sessionId)
                audit(context, null, "lease_expired", packageName, sessionId, "allowed",
                    "Idle deadline passed for ${lease.agentName}")
            } else if (lease != null && agent != null && lease.agentId != agent.id) {
                return deny(
                    "Session is leased to agent ${lease.agentName} until idle deadline " +
                        "${lease.idleDeadlineMs}. Take-over in Shower control settings revokes it"
                )
            } else if (lease != null && agent == null) {
                return deny(
                    "Session is leased to agent ${lease.agentName}. " +
                        "Present that agent token or take over in Shower control settings"
                )
            }
        }
        val needsReceipt = opClass in setOf(OpClass.INPUT, OpClass.TEXT, OpClass.HIGH_RISK)
        if (needsReceipt && sessionId.isNotEmpty()) {
            val latest = observations[sessionId]
            if (!observationId.isNullOrBlank()) {
                if (latest == null || latest.id != observationId) {
                    return deny(
                        "Stale observation receipt. Read get_page_info again and " +
                            "pass its observationId; stale input is never sent"
                    )
                }
                if (settings.observationMaxAgeSeconds > 0 &&
                    now - latest.issuedAtMs > settings.observationMaxAgeSeconds * 1000
                ) {
                    return deny(
                        "Observation receipt is older than " +
                            "${settings.observationMaxAgeSeconds} seconds. Read the page again"
                    )
                }
            } else if (agent != null && settings.requireObservationReceipt) {
                return deny(
                    "Observation receipt required. Read get_page_info first and pass " +
                        "its observationId with this input"
                )
            }
        }
        if (opClass == OpClass.HIGH_RISK && settings.confirmHighRisk) {
            val confirmation = confirmationId?.let { confirmations[it] }
            val usable = confirmation != null && confirmation.approved &&
                confirmation.expiresAtMs > now &&
                (agent == null || confirmation.agentId == agent.id) &&
                confirmation.packageName == packageName
            if (!usable) {
                val pending = Confirmation(
                    id = "confirm:" + java.util.UUID.randomUUID().toString(),
                    agentId = agent?.id ?: "legacy",
                    agentName = agent?.name ?: "legacy",
                    operation = operation,
                    packageName = packageName,
                    summary = riskLabel?.take(120)
                        ?: "High-risk $operation in $packageName",
                    expiresAtMs = now + settings.confirmationExpirySeconds * 1000,
                )
                confirmations[pending.id] = pending
                return deny(
                    "High-risk Shower operation needs user confirmation. " +
                        "Ask the user to approve confirmation ${pending.id} in Settings, " +
                        "Shower control, then retry with confirmation_id",
                    pending.id,
                )
            }
            confirmations.remove(confirmation.id)
        }
        if (agent != null && sessionId.isNotEmpty()) {
            acquireOrExtendLeaseLocked(agent, sessionId, now)
            if (agent.oneTimeCode && agent.usedAtMs == 0L) {
                agent.usedAtMs = now
                persist(context)
            }
        } else if (sessionId.isNotEmpty()) {
            leases[sessionId]?.let { extendLeaseLocked(it, now) }
        }
        audit(context, agent, operation, packageName, sessionId, "allowed", "")
        return Decision.Allowed(agent)
    }

    /** Acquires or extends the exclusive lease for one session. */
    private fun acquireOrExtendLeaseLocked(agent: Agent, sessionId: String, now: Long) {
        val existing = leases[sessionId]
        if (existing != null && existing.agentId == agent.id) {
            extendLeaseLocked(existing, now)
        } else if (existing == null) {
            leases[sessionId] = Lease(
                sessionId = sessionId,
                agentId = agent.id,
                agentName = agent.name,
                idleDeadlineMs = deadlineFrom(now),
            )
        }
    }

    /** Extends one lease idle deadline from now. Zero idle seconds means no deadline. */
    private fun extendLeaseLocked(lease: Lease, now: Long) {
        lease.idleDeadlineMs = deadlineFrom(now)
    }

    /** Idle deadline for a lease touched at the given time. */
    private fun deadlineFrom(now: Long): Long =
        if (settings.leaseIdleSeconds == 0L) 0 else now + settings.leaseIdleSeconds * 1000

    /** Explicit lease acquisition for an agent on one session. */
    @Synchronized
    fun acquireLease(context: Context, agent: Agent, sessionId: String): JSONObject {
        ensureLoaded(context)
        val now = clockMs()
        val existing = leases[sessionId]
        check(existing == null || existing.agentId == agent.id ||
            existing.idleDeadlineMs in 1..now) {
            "Session is leased to agent ${existing?.agentName} until ${existing?.idleDeadlineMs}"
        }
        acquireOrExtendLeaseLocked(agent, sessionId, now)
        if (agent.oneTimeCode && agent.usedAtMs == 0L) {
            agent.usedAtMs = now
            persist(context)
        }
        audit(context, agent, "lease_acquire", "", sessionId, "allowed", "")
        return leaseJson(sessionId)
    }

    /** Releases the caller's lease on one session. */
    @Synchronized
    fun releaseLease(context: Context, agent: Agent?, sessionId: String): JSONObject {
        ensureLoaded(context)
        val existing = leases[sessionId]
        if (existing != null && agent != null && existing.agentId != agent.id) {
            throw IllegalStateException(
                "Session is leased to agent ${existing.agentName}; only that agent or user take-over releases it"
            )
        }
        leases.remove(sessionId)
        audit(context, agent, "lease_release", "", sessionId, "allowed", "")
        return JSONObject().put("released", existing != null)
    }

    /** User take-over: revokes the lease instantly and clears handoff and preview. */
    @Synchronized
    fun takeover(context: Context, sessionId: String): JSONObject {
        ensureLoaded(context)
        val removed = leases.remove(sessionId)
        handoffSessions.remove(sessionId)
        previewSessions.remove(sessionId)
        audit(context, null, "takeover", "", sessionId, "allowed",
            "User take-over revoked lease of ${removed?.agentName ?: "none"}")
        return JSONObject()
            .put("takenOver", true)
            .put("revokedAgent", removed?.agentName ?: JSONObject.NULL)
    }

    /** Marks a session handed off to the user; agent input blocks until resume. */
    @Synchronized
    fun beginHandoff(context: Context, agent: Agent?, sessionId: String, packageName: String) {
        ensureLoaded(context)
        leases.remove(sessionId)
        handoffSessions.add(sessionId)
        audit(context, agent, "handoff_begin", packageName, sessionId, "allowed",
            "Handed to main screen for user secrets")
    }

    /** User resume after handoff. The agent must lease again. */
    @Synchronized
    fun resumeHandoff(context: Context, sessionId: String): JSONObject {
        ensureLoaded(context)
        val was = handoffSessions.remove(sessionId)
        audit(context, null, "handoff_resume", "", sessionId, "allowed", "User resumed session")
        return JSONObject().put("resumed", was)
    }

    /** Whether a session is currently handed off. */
    @Synchronized
    fun isHandoff(sessionId: String): Boolean = sessionId in handoffSessions

    /** Records preview state for one session. */
    @Synchronized
    fun setPreview(sessionId: String, preview: Boolean) {
        if (preview) previewSessions.add(sessionId) else previewSessions.remove(sessionId)
    }

    /** Whether a session is in read-only preview. */
    @Synchronized
    fun isPreview(sessionId: String): Boolean = sessionId in previewSessions

    /** Issues a fresh observation receipt, replacing any older one. */
    @Synchronized
    fun issueObservation(sessionId: String, packageName: String): Observation {
        val observation = Observation(
            id = "obs:" + java.util.UUID.randomUUID().toString(),
            sessionId = sessionId,
            packageName = packageName,
            issuedAtMs = clockMs(),
        )
        observations[sessionId] = observation
        return observation
    }

    /** Drops lease, observation, handoff, and preview state for a closed session. */
    @Synchronized
    fun forgetSession(sessionId: String) {
        leases.remove(sessionId)
        observations.remove(sessionId)
        handoffSessions.remove(sessionId)
        previewSessions.remove(sessionId)
    }

    /** Lease view for status, or null when unleased or expired. */
    @Synchronized
    fun leaseJson(sessionId: String): JSONObject {
        val now = clockMs()
        val lease = leases[sessionId]
        if (lease == null || lease.idleDeadlineMs in 1..now) {
            if (lease != null) leases.remove(sessionId)
            return JSONObject().put("leased", false)
        }
        return JSONObject()
            .put("leased", true)
            .put("agentId", lease.agentId)
            .put("agentName", lease.agentName)
            .put("idleDeadlineMs", lease.idleDeadlineMs)
    }

    /** Approves or rejects one pending confirmation. PIN checked when set. */
    @Synchronized
    fun decideConfirmation(
        context: Context,
        confirmationId: String,
        approve: Boolean,
        pin: String?,
    ): JSONObject {
        ensureLoaded(context)
        val confirmation = confirmations[confirmationId]
            ?: throw IllegalArgumentException("Unknown Shower confirmation: $confirmationId")
        check(confirmation.expiresAtMs > clockMs()) {
            confirmations.remove(confirmationId)
            "Shower confirmation has expired; the agent must request it again"
        }
        val expectedPin = pinHash
        if (expectedPin != null) {
            check(!pin.isNullOrBlank() && secretMatches(pin.trim(), expectedPin)) {
                "Confirmation PIN is incorrect"
            }
        }
        if (approve) {
            confirmation.approved = true
        } else {
            confirmations.remove(confirmationId)
        }
        audit(context, null, if (approve) "confirmation_approve" else "confirmation_reject",
            confirmation.packageName, "", "allowed", confirmation.summary)
        return confirmation.publicJson()
    }

    /** Full panel state: settings, agents, leases, confirmations, audit tail. */
    @Synchronized
    fun panelState(context: Context): JSONObject {
        ensureLoaded(context)
        val now = clockMs()
        confirmations.values.removeAll { it.expiresAtMs <= now && !it.approved }
        return JSONObject()
            .put("settings", settings.toJson())
            .put("pinSet", pinHash != null)
            .put("agents", JSONArray(agents.values.map { it.publicJson(now) }))
            .put(
                "leases",
                JSONArray(leases.keys.toList().map { sessionId ->
                    leaseJson(sessionId).put("sessionId", sessionId)
                }),
            )
            .put("handoffSessions", JSONArray(handoffSessions.toList()))
            .put("previewSessions", JSONArray(previewSessions.toList()))
            .put(
                "pendingConfirmations",
                JSONArray(confirmations.values.filter { !it.approved }
                    .map { it.publicJson() }),
            )
            .put("audit", JSONArray(audit.toList().takeLast(200)))
    }

    /** Agent-facing control summary. No hashes, no PIN state beyond set or not. */
    @Synchronized
    fun publicSummary(context: Context): JSONObject {
        ensureLoaded(context)
        val now = clockMs()
        return JSONObject()
            .put("requireAgentToken", settings.requireAgentToken)
            .put("leaseIdleSeconds", settings.leaseIdleSeconds)
            .put("observationMaxAgeSeconds", settings.observationMaxAgeSeconds)
            .put("requireObservationReceipt", settings.requireObservationReceipt)
            .put("confirmHighRisk", settings.confirmHighRisk)
            .put("pipPreview", settings.pipPreview)
            .put("agents", JSONArray(agents.values.map { it.publicJson(now) }))
            .put("blockedApps", JSONArray(settings.blockedApps))
            .put("readOnlyApps", JSONArray(settings.readOnlyApps))
    }

    /** True when a label or package matches the high-risk rules. */
    @Synchronized
    fun isHighRisk(packageName: String, label: String?): Boolean {
        if (packageName in settings.highRiskApps) return true
        val text = label?.lowercase() ?: return false
        return settings.highRiskKeywords.any { keyword ->
            keyword.isNotBlank() && text.contains(keyword.lowercase())
        }
    }

    /** Appends one audit entry and persists. Content and secrets never enter. */
    @Synchronized
    fun audit(
        context: Context,
        agent: Agent?,
        operation: String,
        packageName: String,
        sessionId: String,
        result: String,
        reason: String,
    ) {
        ensureLoaded(context)
        audit.addLast(
            JSONObject()
                .put("atMs", clockMs())
                .put("agentId", agent?.id ?: "user-or-legacy")
                .put("agentName", agent?.name ?: "user-or-legacy")
                .put("operation", operation)
                .put("packageName", packageName)
                .put("sessionId", sessionId)
                .put("result", result)
                .put("reason", reason.take(300))
        )
        trimAudit()
        persist(context)
    }

    /** Applies the audit size setting. Zero means unlimited. */
    private fun trimAudit() {
        val max = settings.auditMaxEntries
        if (max <= 0) return
        while (audit.size > max) audit.removeFirst()
    }

    /** Test seam: clears in-memory state without touching persisted data. */
    @Synchronized
    fun resetForTest() {
        loaded = true
        settings = Settings()
        agents.clear()
        leases.clear()
        observations.clear()
        confirmations.clear()
        handoffSessions.clear()
        previewSessions.clear()
        audit.clear()
        pinHash = null
    }
}
