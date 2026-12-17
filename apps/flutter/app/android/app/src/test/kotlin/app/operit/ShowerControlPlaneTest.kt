package app.operit

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.mockito.Mockito.*

/**
 * Exercises the Shower control plane decisions without a device:
 * tokens, tiers, app lists, leases, receipts, confirmation, take-over,
 * handoff, and audit redaction.
 */
class ShowerControlPlaneTest {
    private lateinit var context: Context
    private var now = 1_700_000_000_000L

    /** In-memory SharedPreferences so persistence runs for real. */
    private fun fakeContext(): Context {
        val store = HashMap<String, String?>()
        val editor = mock(SharedPreferences.Editor::class.java)
        `when`(editor.putString(anyString(), any())).thenAnswer { invocation ->
            store[invocation.getArgument(0)] = invocation.getArgument(1)
            editor
        }
        val prefs = mock(SharedPreferences::class.java)
        `when`(prefs.getString(anyString(), any())).thenAnswer { invocation ->
            store[invocation.getArgument<String>(0)] ?: invocation.getArgument(1)
        }
        `when`(prefs.edit()).thenReturn(editor)
        val context = mock(Context::class.java)
        `when`(context.getSharedPreferences(anyString(), anyInt())).thenReturn(prefs)
        return context
    }

    @Before
    fun setUp() {
        ShowerControlPlane.resetForTest()
        now = 1_700_000_000_000L
        ShowerControlPlane.clockMs = { now }
        context = fakeContext()
    }

    private fun createAgent(
        tier: String = "full",
        lifetime: String = "days",
        amount: Long = 30,
        blocked: List<String> = emptyList(),
        readOnly: List<String> = emptyList(),
        allowed: List<String> = emptyList(),
    ): JSONObject = ShowerControlPlane.createAgent(
        context, "agent-$tier", ShowerControlPlane.Tier.parse(tier),
        lifetime, amount, blocked, readOnly, allowed,
    )

    private fun authorize(
        agent: ShowerControlPlane.Agent?,
        sessionId: String = "shower:1",
        packageName: String = "com.example.app",
        operation: String = "tap",
        opClass: ShowerControlPlane.OpClass = ShowerControlPlane.OpClass.INPUT,
        observationId: String? = null,
        confirmationId: String? = null,
        riskLabel: String? = null,
    ): ShowerControlPlane.Decision = ShowerControlPlane.authorize(
        context, agent, sessionId, packageName, operation, opClass,
        observationId, confirmationId, riskLabel,
    )

    /** Raw tokens authenticate once from the hash; wrong and expired fail. */
    @Test
    fun tokenHashExpiryAndRevocation() {
        val created = createAgent(lifetime = "minutes", amount = 5)
        val token = created.getString("token")
        assertTrue(token.startsWith("shw_"))
        val agent = ShowerControlPlane.authenticate(context, token)
        assertEquals(created.getString("agentId"), agent!!.id)
        assertFalse(created.toString().contains(ShowerControlPlane.hashSecret(token)))
        try {
            ShowerControlPlane.authenticate(context, "shw_wrong")
            fail("wrong token must fail")
        } catch (expected: IllegalStateException) {
            assertTrue(expected.message!!.contains("Unknown"))
        }
        now += 6 * 60_000
        try {
            ShowerControlPlane.authenticate(context, token)
            fail("expired token must fail")
        } catch (expected: IllegalStateException) {
            assertTrue(expected.message!!.contains("expired"))
        }
        val second = createAgent()
        ShowerControlPlane.revokeAgent(context, second.getString("agentId"))
        try {
            ShowerControlPlane.authenticate(context, second.getString("token"))
            fail("revoked token must fail")
        } catch (expected: IllegalStateException) {
            assertTrue(expected.message!!.contains("revoked"))
        }
    }

    /** One-time onboarding codes work for exactly one lease. */
    @Test
    fun oneTimeCodeSingleLease() {
        val created = createAgent(lifetime = "one_time_code")
        val code = created.getString("token")
        assertEquals(8, code.length)
        val agent = ShowerControlPlane.authenticate(context, code)!!
        ShowerControlPlane.acquireLease(context, agent, "shower:1")
        try {
            ShowerControlPlane.authenticate(context, code)
            fail("used code must fail")
        } catch (expected: IllegalStateException) {
            assertTrue(expected.message!!.contains("already used"))
        }
    }

    /** Tier matrix and app lists decide before any input is sent. */
    @Test
    fun tiersAndAppLists() {
        val look = ShowerControlPlane.authenticate(
            context, createAgent(tier = "look_only").getString("token"),
        )
        assertTrue(
            authorize(look, sessionId = "shower:0", opClass = ShowerControlPlane.OpClass.OBSERVE)
                is ShowerControlPlane.Decision.Allowed
        )
        val denied = authorize(look)
        assertTrue(denied is ShowerControlPlane.Decision.Denied)
        assertTrue((denied as ShowerControlPlane.Decision.Denied).reason.contains("look_only"))

        val steady = ShowerControlPlane.authenticate(
            context, createAgent(tier = "steady").getString("token"),
        )
        val receipt = ShowerControlPlane.issueObservation("shower:1", "com.example.app")
        assertTrue(
            authorize(steady, observationId = receipt.id)
                is ShowerControlPlane.Decision.Allowed
        )
        assertTrue(
            authorize(
                steady, operation = "set_input_text",
                opClass = ShowerControlPlane.OpClass.TEXT,
                observationId = receipt.id,
            ) is ShowerControlPlane.Decision.Denied
        )

        ShowerControlPlane.updateSettings(
            context,
            JSONObject()
                .put("blockedApps", org.json.JSONArray(listOf("com.bank.app")))
                .put("readOnlyApps", org.json.JSONArray(listOf("com.mail.app"))),
        )
        val full = ShowerControlPlane.authenticate(
            context, createAgent().getString("token"),
        )
        val blocked = authorize(full, packageName = "com.bank.app")
        assertTrue(
            (blocked as ShowerControlPlane.Decision.Denied).reason.contains("blocked")
        )
        val readOnly = authorize(full, packageName = "com.mail.app")
        assertTrue(
            (readOnly as ShowerControlPlane.Decision.Denied).reason.contains("read-only")
        )
        assertTrue(
            authorize(
                full, sessionId = "shower:2", packageName = "com.mail.app",
                operation = "get_page_info",
                opClass = ShowerControlPlane.OpClass.OBSERVE,
            ) is ShowerControlPlane.Decision.Allowed
        )
    }

    /** Leases are exclusive, extend per operation, and die on take-over. */
    @Test
    fun leaseExclusivityIdleAndTakeover() {
        val first = ShowerControlPlane.authenticate(
            context, createAgent().getString("token"),
        )!!
        val second = ShowerControlPlane.authenticate(
            context, createAgent().getString("token"),
        )!!
        val receipt = ShowerControlPlane.issueObservation("shower:1", "com.example.app")
        assertTrue(
            authorize(first, observationId = receipt.id)
                is ShowerControlPlane.Decision.Allowed
        )
        val conflict = authorize(second, observationId = receipt.id)
        assertTrue(
            (conflict as ShowerControlPlane.Decision.Denied).reason.contains("leased")
        )
        val deadline = ShowerControlPlane.leaseJson("shower:1")
            .getLong("idleDeadlineMs")
        now += 60_000
        assertTrue(
            authorize(first, observationId = receipt.id)
                is ShowerControlPlane.Decision.Allowed
        )
        assertTrue(
            ShowerControlPlane.leaseJson("shower:1").getLong("idleDeadlineMs") > deadline
        )
        ShowerControlPlane.takeover(context, "shower:1")
        assertFalse(ShowerControlPlane.leaseJson("shower:1").getBoolean("leased"))
        assertTrue(
            authorize(second, observationId = receipt.id)
                is ShowerControlPlane.Decision.Allowed
        )
    }

    /** Stale, missing, and aged receipts reject input before it is sent. */
    @Test
    fun observationReceiptsRejectStaleInput() {
        val agent = ShowerControlPlane.authenticate(
            context, createAgent().getString("token"),
        )
        val missing = authorize(agent)
        assertTrue(
            (missing as ShowerControlPlane.Decision.Denied).reason
                .contains("Observation receipt required")
        )
        val stale = authorize(agent, observationId = "obs:old")
        assertTrue(
            (stale as ShowerControlPlane.Decision.Denied).reason.contains("Stale")
        )
        val receipt = ShowerControlPlane.issueObservation("shower:1", "com.example.app")
        now += 121_000
        val aged = authorize(agent, observationId = receipt.id)
        assertTrue(
            (aged as ShowerControlPlane.Decision.Denied).reason.contains("older")
        )
        val fresh = ShowerControlPlane.issueObservation("shower:1", "com.example.app")
        assertTrue(
            authorize(agent, observationId = fresh.id)
                is ShowerControlPlane.Decision.Allowed
        )
    }

    /** High-risk input waits for PIN approval and the approval is single use. */
    @Test
    fun highRiskConfirmationWithPin() {
        ShowerControlPlane.setPin(context, "2468")
        val agent = ShowerControlPlane.authenticate(
            context, createAgent().getString("token"),
        )
        val receipt = ShowerControlPlane.issueObservation("shower:1", "com.shop.app")
        val pending = authorize(
            agent, packageName = "com.shop.app",
            opClass = ShowerControlPlane.OpClass.HIGH_RISK,
            observationId = receipt.id, riskLabel = "Pay now",
        ) as ShowerControlPlane.Decision.Denied
        val confirmationId = pending.confirmationId!!
        try {
            ShowerControlPlane.decideConfirmation(context, confirmationId, true, "0000")
            fail("wrong PIN must fail")
        } catch (expected: IllegalStateException) {
            assertTrue(expected.message!!.contains("PIN"))
        }
        ShowerControlPlane.decideConfirmation(context, confirmationId, true, "2468")
        assertTrue(
            authorize(
                agent, packageName = "com.shop.app",
                opClass = ShowerControlPlane.OpClass.HIGH_RISK,
                observationId = receipt.id, confirmationId = confirmationId,
                riskLabel = "Pay now",
            ) is ShowerControlPlane.Decision.Allowed
        )
        val reuse = authorize(
            agent, packageName = "com.shop.app",
            opClass = ShowerControlPlane.OpClass.HIGH_RISK,
            observationId = receipt.id, confirmationId = confirmationId,
            riskLabel = "Pay now",
        )
        assertTrue(reuse is ShowerControlPlane.Decision.Denied)
        assertTrue(ShowerControlPlane.isHighRisk("com.shop.app", "Checkout"))
        assertFalse(ShowerControlPlane.isHighRisk("com.shop.app", "Settings"))
    }

    /** Handoff blocks agent input until the user resumes. */
    @Test
    fun handoffBlocksUntilResume() {
        val agent = ShowerControlPlane.authenticate(
            context, createAgent().getString("token"),
        )
        val receipt = ShowerControlPlane.issueObservation("shower:1", "com.example.app")
        ShowerControlPlane.beginHandoff(context, agent, "shower:1", "com.example.app")
        val denied = authorize(agent, observationId = receipt.id)
        assertTrue(
            (denied as ShowerControlPlane.Decision.Denied).reason.contains("handed off")
        )
        assertTrue(
            authorize(
                agent, operation = "get_page_info",
                opClass = ShowerControlPlane.OpClass.OBSERVE,
            ) is ShowerControlPlane.Decision.Allowed
        )
        ShowerControlPlane.resumeHandoff(context, "shower:1")
        assertTrue(
            authorize(agent, observationId = receipt.id)
                is ShowerControlPlane.Decision.Allowed
        )
    }

    /** Audit records decisions and never contains tokens or PINs. */
    @Test
    fun auditLogRedactsSecrets() {
        val created = createAgent()
        val token = created.getString("token")
        ShowerControlPlane.setPin(context, "1357")
        val agent = ShowerControlPlane.authenticate(context, token)
        authorize(agent, observationId = "obs:stale")
        val state = ShowerControlPlane.panelState(context)
        val auditText = state.getJSONArray("audit").toString()
        assertTrue(auditText.contains("denied"))
        assertFalse(auditText.contains(token))
        assertFalse(auditText.contains("1357"))
        assertFalse(state.toString().contains(ShowerControlPlane.hashSecret(token)))
    }

    /** Token-required mode rejects legacy calls by name. */
    @Test
    fun requireTokenMode() {
        ShowerControlPlane.updateSettings(
            context, JSONObject().put("requireAgentToken", true),
        )
        try {
            ShowerControlPlane.authenticate(context, null)
            fail("legacy call must fail in token mode")
        } catch (expected: IllegalStateException) {
            assertTrue(expected.message!!.contains("token required"))
        }
    }
}
