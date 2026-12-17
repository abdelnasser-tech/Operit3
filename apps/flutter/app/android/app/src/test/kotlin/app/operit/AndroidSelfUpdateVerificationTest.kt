package app.operit

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Self-update verification refuses wrong package, signer, hash, and downgrades. */
class AndroidSelfUpdateVerificationTest {
    private val hash = "a".repeat(64)
    private val signer = setOf("92072dd0")

    private fun verify(
        archivePackage: String = "app.operit3",
        installedVersionCode: Long = 2065,
        archiveVersionCode: Long = 2070,
        installedSigners: Set<String> = signer,
        archiveSigners: Set<String> = signer,
        expectedSha256: String? = hash,
        actualSha256: String = hash,
        requireExpectedSha256: Boolean = true,
    ): String? = AndroidSelfUpdateVerification.verify(
        ownPackage = "app.operit3",
        archivePackage = archivePackage,
        installedVersionCode = installedVersionCode,
        archiveVersionCode = archiveVersionCode,
        installedSigners = installedSigners,
        archiveSigners = archiveSigners,
        expectedSha256 = expectedSha256,
        actualSha256 = actualSha256,
        requireExpectedSha256 = requireExpectedSha256,
    )

    @Test
    fun verifiedNewerPackagePasses() {
        assertNull(verify())
        assertNull(verify(archiveVersionCode = 2065))
    }

    @Test
    fun wrongPackageIsRefused() {
        val error = verify(archivePackage = "app.operit2")
        assertTrue(error!!.contains("app.operit2"))
        assertTrue(error.contains("never Operit 2"))
    }

    @Test
    fun olderVersionIsRefused() {
        val error = verify(archiveVersionCode = 2064)
        assertTrue(error!!.contains("2064"))
        assertTrue(error.contains("2065"))
    }

    @Test
    fun wrongSignerIsRefused() {
        assertTrue(verify(archiveSigners = setOf("deadbeef"))!!.contains("signer"))
        assertTrue(verify(archiveSigners = emptySet())!!.contains("signer"))
    }

    @Test
    fun wrongHashIsRefused() {
        val error = verify(actualSha256 = "b".repeat(64))
        assertTrue(error!!.contains("SHA-256 mismatch"))
        assertTrue(error.contains(hash))
    }

    @Test
    fun missingHashIsRefusedForSelfUpdateOnly() {
        assertTrue(verify(expectedSha256 = null)!!.contains("no release SHA-256"))
        assertNull(verify(expectedSha256 = null, requireExpectedSha256 = false))
        assertEquals(null, verify(expectedSha256 = "  $hash  "))
    }
}
