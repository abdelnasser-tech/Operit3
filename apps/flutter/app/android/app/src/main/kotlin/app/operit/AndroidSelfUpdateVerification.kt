package app.operit

/**
 * Pure self-update verification rules, kept free of Android types so the
 * refusal cases are unit tested. Returns a clear refusal message, or
 * null when the package may install. Signer values are SHA-256 hashes of
 * the signing certificates, never key material.
 */
internal object AndroidSelfUpdateVerification {
    fun verify(
        ownPackage: String,
        archivePackage: String,
        installedVersionCode: Long,
        archiveVersionCode: Long,
        installedSigners: Set<String>,
        archiveSigners: Set<String>,
        expectedSha256: String?,
        actualSha256: String,
        requireExpectedSha256: Boolean,
    ): String? {
        if (archivePackage != ownPackage) {
            return "Update refused: package is $archivePackage, not $ownPackage. " +
                "Updates must be Operit 3 packages, never Operit 2 or another app."
        }
        if (archiveVersionCode < installedVersionCode) {
            return "Update refused: package versionCode $archiveVersionCode is older than " +
                "installed versionCode $installedVersionCode. Downgrades are not installed."
        }
        if (installedSigners.isEmpty() || archiveSigners.isEmpty() ||
            installedSigners != archiveSigners
        ) {
            return "Update refused: signer certificate does not match the installed app. " +
                "Only packages signed with the same certificate can update Operit 3."
        }
        val expected = expectedSha256?.trim()?.lowercase().orEmpty()
        if (expected.isEmpty()) {
            return if (requireExpectedSha256) {
                "Update refused: no release SHA-256 was provided, so the package " +
                    "cannot be verified against release metadata before install."
            } else {
                null
            }
        }
        if (actualSha256.lowercase() != expected) {
            return "Update refused: SHA-256 mismatch. Release metadata expects " +
                "$expected, downloaded file hashes to ${actualSha256.lowercase()}."
        }
        return null
    }
}
