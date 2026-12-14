package app.operit

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Crash tests: Samsung scroll capture must never hand Bitmap a negative y. */
class ScrollCaptureSupportTest {
    private fun clamp(l: Int, t: Int, r: Int, b: Int, w: Int = 1080, h: Int = 2400) =
        ScrollCaptureSupport.clampCaptureBounds(l, t, r, b, w, h)

    @Test fun negativeTopClampsToZero() {
        // Exact Dec 13, 2026 crash: y must be >= 0 at createBitmap.
        assertEquals(ScrollCaptureSupport.CaptureBounds(0, 0, 1080, 2000), clamp(0, -400, 1080, 2000))
    }

    @Test fun negativeLeftAndOverflowClamp() {
        assertEquals(ScrollCaptureSupport.CaptureBounds(0, 0, 1080, 2400), clamp(-100, -100, 5000, 5000))
    }

    @Test fun fullyOffscreenAboveIsEmptyNotCrash() {
        assertNull(clamp(0, -2400, 1080, -100))
    }

    @Test fun fullyOffscreenBelowIsEmpty() {
        assertNull(clamp(0, 3000, 1080, 4000))
    }

    @Test fun emptyAndInvertedAreEmpty() {
        assertNull(clamp(10, 10, 10, 10))
        assertNull(clamp(500, 500, 100, 100))
        assertNull(clamp(0, 0, 0, 2400))
    }

    @Test fun zeroBitmapIsEmpty() {
        assertNull(clamp(0, 0, 100, 100, w = 0, h = 0))
        assertNull(clamp(0, 0, 100, 100, w = -1, h = -1))
    }

    @Test fun extremeValuesNeverNegative() {
        for (l in listOf(Int.MIN_VALUE, -1, 0, 1, 1079, 1080, Int.MAX_VALUE)) {
            for (t in listOf(Int.MIN_VALUE, -1, 0, 1, 2399, 2400, Int.MAX_VALUE)) {
                val b = clamp(l, t, l, t)
                if (b != null) {
                    assertTrue(b.left >= 0 && b.top >= 0 && b.width > 0 && b.height > 0)
                    assertTrue(b.left + b.width <= 1080 && b.top + b.height <= 2400)
                }
            }
        }
    }

    @Test fun normalAreaUnchanged() {
        assertEquals(ScrollCaptureSupport.CaptureBounds(10, 20, 100, 200), clamp(10, 20, 110, 220))
    }
}
