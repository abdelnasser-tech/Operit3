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

    // Dec 13, 2026 unsupported-toast fix: bounds, delta, available portion.

    @Test fun boundsInsetPastFixedChrome() {
        val b = ScrollCaptureSupport.scrollBoundsFor(1080, 2400, statusTop = 80, navBottom = 60)
        assertEquals(80, b.top) // status bar inset wins over 2% floor
        assertEquals(2400 - 72, b.bottom) // 3% bottom inset, near-full strip
        assertTrue(b.height > 2400 * 90 / 100)
    }

    @Test fun boundsZeroAndExtremeNeverCrash() {
        assertTrue(ScrollCaptureSupport.scrollBoundsFor(0, 0, 0, 0).isEmpty)
        assertTrue(ScrollCaptureSupport.scrollBoundsFor(-5, -5, -1, -1).isEmpty)
        val b = ScrollCaptureSupport.scrollBoundsFor(100, 100, Int.MAX_VALUE, Int.MAX_VALUE)
        assertTrue(b.top >= 0 && b.bottom <= 100 && b.height >= 40)
    }

    @Test fun availablePortionTracksScrollDelta() {
        val capture = ScrollCaptureSupport.SimpleRect(0, 1872, 1080, 3744)
        // Not scrolled yet: strip below visible bounds, nothing available.
        assertTrue(ScrollCaptureSupport.availablePortion(capture, 0, 1080, 1872).isEmpty)
        // Scrolled exactly one strip: whole request available.
        assertEquals(capture, ScrollCaptureSupport.availablePortion(capture, 1872, 1080, 1872))
        // Half scrolled: top half available, in capture coordinates.
        assertEquals(
            ScrollCaptureSupport.SimpleRect(0, 1872, 1080, 2808),
            ScrollCaptureSupport.availablePortion(capture, 936, 1080, 1872),
        )
    }

    @Test fun availablePortionNegativeTopProbe() {
        // Samsung probes above the start; only the on-screen part returns.
        val capture = ScrollCaptureSupport.SimpleRect(0, -400, 1080, 1472)
        assertEquals(
            ScrollCaptureSupport.SimpleRect(0, 0, 1080, 1472),
            ScrollCaptureSupport.availablePortion(capture, 0, 1080, 1872),
        )
    }

    @Test fun dragPlanFastForLargeStrip() {
        // Dec 13, 2026 user report: works but slow, scrolls too little.
        // Old plan exceeded 1s per strip; new plan stays under 300ms.
        for (d in listOf(0, 100, 936, 1872, 2600, Int.MAX_VALUE)) {
            val plan = ScrollCaptureSupport.dragPlan(d)
            assertTrue(plan.steps in 4..14)
            assertTrue(plan.totalMs < 300)
        }
        assertTrue(ScrollCaptureSupport.dragPlan(1872).steps > ScrollCaptureSupport.dragPlan(100).steps)
    }

    @Test fun neededScrollAlignsAndClamps() {
        assertEquals(1422, ScrollCaptureSupport.neededScroll(1872, 0, 1872))
        assertEquals(0, ScrollCaptureSupport.neededScroll(1872, 1870, 1872))
        assertEquals(-936, ScrollCaptureSupport.neededScroll(936, 1872, 1872))
        assertEquals(1422, ScrollCaptureSupport.neededScroll(Int.MAX_VALUE, 0, 1872))
        assertEquals(0, ScrollCaptureSupport.neededScroll(100, 0, 0))
    }

    @Test fun clampToContainingOverflowClampsNotRejects() {
        val rect = ScrollCaptureSupport.SimpleRect(0, 100, 1080, 2401)
        val clamped = ScrollCaptureSupport.clampToContaining(rect, 1080, 2400)
        assertEquals(2400, clamped?.bottom)
        assertEquals(null, ScrollCaptureSupport.clampToContaining(
            ScrollCaptureSupport.SimpleRect(0, 2500, 1080, 2600), 1080, 2400))
        assertEquals(null, ScrollCaptureSupport.clampToContaining(
            ScrollCaptureSupport.SimpleRect(0, 0, 50, 100), 1080, 2400))
        assertEquals(null, ScrollCaptureSupport.clampToContaining(rect, 0, 2400))
    }

    @Test fun adoptSessionBoundsFrameShiftAndGarbage() {
        val reported = ScrollCaptureSupport.SimpleRect(0, 200, 1080, 2200)
        // Window registration selected: session origin shifted by chrome.
        val session = ScrollCaptureSupport.SimpleRect(0, 280, 1080, 2280)
        assertEquals(session, ScrollCaptureSupport.adoptSessionBounds(reported, session))
        // Garbage session rects never replace sane reported bounds.
        assertEquals(reported, ScrollCaptureSupport.adoptSessionBounds(
            reported, ScrollCaptureSupport.SimpleRect(0, 0, 0, 0)))
        assertEquals(reported, ScrollCaptureSupport.adoptSessionBounds(
            reported, ScrollCaptureSupport.SimpleRect(0, 0, 50, 50)))
        assertEquals(session, ScrollCaptureSupport.adoptSessionBounds(
            ScrollCaptureSupport.SimpleRect(0, 0, 0, 0), session))
    }

    @Test fun dartBoundsWithoutFlutterViewOriginStillAccepted() {
        // Reply 23: Dart bounds 0,352-1440,2550 on 1440x3120 were
        // rejected because FlutterView lookup failed, delta stayed 0.
        val rect = ScrollCaptureSupport.dartRectToContaining(
            0, 352, 1440, 2550, null, null, 0, 0, 1440, 3120,
        )
        assertEquals(ScrollCaptureSupport.SimpleRect(0, 352, 1440, 2550), rect)
    }

    @Test fun dartBoundsShiftByFlutterOrigin() {
        val rect = ScrollCaptureSupport.dartRectToContaining(
            0, 100, 1080, 2000, 0, 80, 0, 0, 1080, 2400,
        )
        assertEquals(ScrollCaptureSupport.SimpleRect(0, 180, 1080, 2080), rect)
        assertNull(ScrollCaptureSupport.dartRectToContaining(
            0, 5000, 1080, 6000, null, null, 0, 0, 1080, 2400,
        ))
    }

    @Test fun restoreChunkRepeatsUpToFullDelta() {
        // One drag travels at most 76% of bounds height; restoring a
        // three-strip delta takes repeated chunks summing to it.
        assertEquals(-1422, ScrollCaptureSupport.restoreChunk(-5000, 1872))
        assertEquals(1422, ScrollCaptureSupport.restoreChunk(5000, 1872))
        assertEquals(-100, ScrollCaptureSupport.restoreChunk(-100, 1872))
        assertEquals(0, ScrollCaptureSupport.restoreChunk(0, 1872))
        assertEquals(0, ScrollCaptureSupport.restoreChunk(-5000, 0))
        var remaining = -5000
        var iterations = 0
        while (remaining != 0 && iterations < 48) {
            remaining -= ScrollCaptureSupport.restoreChunk(remaining, 1872)
            iterations++
        }
        assertEquals(0, remaining)
        assertEquals(4, iterations)
    }

    @Test fun reconciledDeltaCountsLateDartJumpOnce() {
        // Delta before Dart jump 1000, native fallback drags added
        // 500 (tracked 1500), Dart jump had actually moved to 1872:
        // physical delta is jump 1872 plus drags 500.
        assertEquals(
            2372,
            ScrollCaptureSupport.reconciledDelta(
                currentDelta = 1500, deltaBeforeDart = 1000,
                dartMoved = 1872, maxDelta = 1872 * 30,
            ),
        )
        // No native drags yet: reconciled delta is just the jump.
        assertEquals(
            1872,
            ScrollCaptureSupport.reconciledDelta(1000, 1000, 1872, 1872 * 30),
        )
        // Cap still applies.
        assertEquals(
            100,
            ScrollCaptureSupport.reconciledDelta(90, 0, 500, 100),
        )
    }
}
