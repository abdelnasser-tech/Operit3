package app.operit

import android.app.Activity
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Choreographer
import android.view.MotionEvent
import android.view.PixelCopy
import android.view.ScrollCaptureCallback
import android.view.ScrollCaptureSession
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import androidx.annotation.RequiresApi
import io.flutter.embedding.android.FlutterView
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel
import java.util.concurrent.atomic.AtomicBoolean
import java.util.function.Consumer
import kotlin.math.abs

/**
 * Samsung/Android long screenshot (scroll capture) for Flutter screens.
 *
 * Why the first version failed on device (Dec 13, 2026):
 *  - It drew the decor view into a Canvas. Flutter renders into a
 *    SurfaceView, whose pixels are NOT in the view hierarchy draw, so the
 *    frame handed to Samsung was blank and Samsung reported
 *    "Scroll capture isn't supported". Frames now come from PixelCopy of
 *    the window, which includes the Flutter surface.
 *  - It reported the whole window as scroll bounds. Android docs say
 *    bounds must inset to only the content that tracks scrolling; fixed
 *    app bars / input bars inside the bounds break stitching. Bounds now
 *    inset past the fixed chrome.
 *  - It swiped after answering, by a fixed amount, and never tracked the
 *    scroll delta the protocol requires. Now each image request first
 *    drags the content so the requested strip is visible, tracks the
 *    delta, renders that strip, and returns the available portion in
 *    capture-area coordinates. Position is restored when capture ends.
 *  - No SCROLL_CAPTURE_HINT_INCLUDE was set, so the decor callback lost
 *    target selection to descendants. The callback is now registered on
 *    the FlutterView itself (plus content/decor fallbacks) with the
 *    include hint, re-registered on resume/focus.
 *
 * Sources: developer.android.com ScrollCaptureCallback (single scrolling
 * element, system selects best candidate, inset bounds to scrolling
 * content, empty rect excludes, capture area relative to scroll bounds,
 * track scroll delta, restore original position); Samsung support
 * Scroll Capture (toolbar icon, page auto-scrolls). Samsung's own drive
 * of custom surfaces is not documented; this implements the platform
 * contract exactly and logs every step under OperitScrollCapture.
 */
object ScrollCaptureSupport {
    private const val TAG = "OperitScrollCapture"

    data class CaptureBounds(val left: Int, val top: Int, val width: Int, val height: Int)
    data class SimpleRect(val left: Int, val top: Int, val right: Int, val bottom: Int) {
        val width: Int get() = right - left
        val height: Int get() = bottom - top
        val isEmpty: Boolean get() = width <= 0 || height <= 0
    }

    /**
     * Clamp a system capture request into the bitmap. Rect.intersect leaves a
     * non-intersecting rect unchanged, so Samsung can hand back a negative top
     * that Bitmap.createBitmap rejects with "y must be >= 0" and crashes main.
     * Returns null for empty, inverted, or fully offscreen requests.
     */
    fun clampCaptureBounds(
        reqLeft: Int, reqTop: Int, reqRight: Int, reqBottom: Int,
        bitmapWidth: Int, bitmapHeight: Int,
    ): CaptureBounds? {
        if (bitmapWidth <= 0 || bitmapHeight <= 0) return null
        val left = reqLeft.coerceIn(0, bitmapWidth)
        val top = reqTop.coerceIn(0, bitmapHeight)
        val right = reqRight.coerceIn(0, bitmapWidth)
        val bottom = reqBottom.coerceIn(0, bitmapHeight)
        if (right <= left || bottom <= top) return null
        return CaptureBounds(left, top, right - left, bottom - top)
    }

    /**
     * Scroll bounds inside the containing view: inset past fixed chrome
     * (status/app bar at top, input/bottom bar at bottom) so only content
     * that tracks scrolling is captured. Pure for crash tests.
     */
    fun scrollBoundsFor(width: Int, height: Int, statusTop: Int, navBottom: Int): SimpleRect {
        if (width <= 0 || height <= 0) return SimpleRect(0, 0, 0, 0)
        var top = maxOf(statusTop.coerceAtLeast(0), height * 2 / 100)
        var bottomInset = maxOf(navBottom.coerceAtLeast(0), height * 3 / 100)
        // Never inset away the screen: keep at least 40% of the height.
        val maxInset = height * 60 / 100
        if (top + bottomInset > maxInset) {
            val excess = top + bottomInset - maxInset
            bottomInset = (bottomInset - excess).coerceAtLeast(0)
            if (top + bottomInset > maxInset) top = (maxInset - bottomInset).coerceAtLeast(0)
        }
        return SimpleRect(0, top, width, height - bottomInset)
    }

    /**
     * Portion of [capture] (starting-position coordinates, relative to
     * scroll bounds) that is currently visible after scrolling by
     * [scrollDelta]. Visible strip in starting coordinates is
     * [scrollDelta, scrollDelta + boundsHeight]. Pure for crash tests.
     */
    fun availablePortion(
        capture: SimpleRect, scrollDelta: Int, boundsWidth: Int, boundsHeight: Int,
    ): SimpleRect {
        if (boundsWidth <= 0 || boundsHeight <= 0 || capture.isEmpty) {
            return SimpleRect(0, 0, 0, 0)
        }
        val left = maxOf(capture.left, 0)
        val right = minOf(capture.right, boundsWidth)
        val top = maxOf(capture.top, scrollDelta)
        val bottom = minOf(capture.bottom, scrollDelta + boundsHeight)
        if (right <= left || bottom <= top) return SimpleRect(0, 0, 0, 0)
        return SimpleRect(left, top, right, bottom)
    }

    /** Drag distance still needed to align [captureTop] with the visible strip. */
    fun neededScroll(captureTop: Int, scrollDelta: Int, boundsHeight: Int): Int {
        if (boundsHeight <= 0) return 0
        val needed = captureTop - scrollDelta
        if (abs(needed) < 8) return 0
        return needed.coerceIn(-boundsHeight * 76 / 100, boundsHeight * 76 / 100)
    }

    /**
     * One restore drag chunk: at most 76% of the bounds height, the
     * same per-drag travel neededScroll allows, so restoring a
     * multi-strip delta takes repeated drags instead of one clamped
     * drag that leaves the content partway down. Zero when nothing
     * remains or bounds are unknown. Pure for crash tests.
     */
    fun restoreChunk(remaining: Int, boundsHeight: Int): Int {
        if (remaining == 0 || boundsHeight <= 0) return 0
        val maxChunk = (boundsHeight * 76 / 100).coerceAtLeast(1)
        return remaining.coerceIn(-maxChunk, maxChunk)
    }

    /**
     * Scroll delta after a Dart scroll completes late, past the
     * timeout that already started the native-drag fallback. Dart
     * reports the absolute delta its jump moved to ([dartMoved]);
     * native drags since the fallback added
     * `currentDelta - deltaBeforeDart` on top of that jump, so the
     * reconciled delta is the jump plus those drags. Without this,
     * the physical scroll (jump plus drags) and the tracked delta
     * (drags only) diverge and every later strip is misaligned.
     * Pure for crash tests.
     */
    fun reconciledDelta(
        currentDelta: Int,
        deltaBeforeDart: Int,
        dartMoved: Int,
        maxDelta: Int,
    ): Int {
        val cap = maxDelta.coerceAtLeast(0)
        return (currentDelta + (dartMoved - deltaBeforeDart)).coerceIn(-cap, cap)
    }

    data class DragPlan(val steps: Int, val stepMs: Long, val holdMs: Long, val settleMs: Long) {
        val totalMs: Long get() = steps * stepMs + holdMs + settleMs
    }

    /**
     * Fast precise drag plan. The Dec 13, 2026 build used up to 40 moves
     * at 16ms plus 140ms hold plus 280ms settle, over a second per strip,
     * which the user reported as slow with insufficient scroll. Fewer,
     * larger moves at 8ms with a short stationary hold (kills fling via
     * the velocity tracker) and one-frame settle: under 300ms per strip.
     * Pure for crash tests.
     */
    fun dragPlan(distance: Int): DragPlan {
        val steps = (abs(distance) / 140).coerceIn(4, 14)
        return DragPlan(steps = steps, stepMs = 8L, holdMs = 70L, settleMs = 100L)
    }

    /**
     * Bounds the system actually selected, in its frame of reference.
     * The callback is registered on both FlutterView and window root;
     * if Samsung selected the window registration, session bounds are
     * offset from FlutterView-local bounds. Adopting the session rect
     * (when sane) keeps PixelCopy source math in window coordinates
     * correct either way. Pure for crash tests.
     */
    fun adoptSessionBounds(reported: SimpleRect, session: SimpleRect): SimpleRect {
        if (session.isEmpty || session.width < 100 || session.height < 200) return reported
        if (reported.isEmpty) return session
        // Same size, different origin: frame shift, adopt session.
        // Different size: system cropped to its own area, adopt session.
        return session
    }

    /** Logcat plus Dart ClientLogger, the only log the agent can read. */
    fun log(message: String) {
        Log.i(TAG, message)
        runCatching { channel?.invokeMethod("log", message) }
    }

    /** Clamp Dart bounds into the containing view instead of rejecting. */
    fun clampToContaining(rect: SimpleRect, width: Int, height: Int): SimpleRect? {
        if (width <= 0 || height <= 0) return null
        val clamped = SimpleRect(
            rect.left.coerceIn(0, width), rect.top.coerceIn(0, height),
            rect.right.coerceIn(0, width), rect.bottom.coerceIn(0, height),
        )
        return if (clamped.isEmpty || clamped.height < 200 || clamped.width < 100) {
            null
        } else clamped
    }

    /**
     * Dart bounds in Flutter-view physical px, shifted into containing-view
     * coordinates. Reply 23 root cause: Dart answered search in 1ms with
     * real bounds, but native required findFlutterView() by class-name
     * string, which fails in the release build (registered on DecorView),
     * so every search fell back dart=false and delta stayed 0. A missing
     * FlutterView origin now means same origin, never rejection. Pure.
     */
    fun dartRectToContaining(
        left: Int, top: Int, right: Int, bottom: Int,
        flutterX: Int?, flutterY: Int?, containingX: Int, containingY: Int,
        containingWidth: Int, containingHeight: Int,
    ): SimpleRect? {
        val dx = (flutterX ?: containingX) - containingX
        val dy = (flutterY ?: containingY) - containingY
        return clampToContaining(
            SimpleRect(left + dx, top + dy, right + dx, bottom + dy),
            containingWidth, containingHeight,
        )
    }

    @Volatile private var channel: MethodChannel? = null
    @Volatile private var registeredView: View? = null
    @Volatile private var registeredCallback: ScrollCaptureCallback? = null

    /** Dart ScrollCaptureService channel, set from MainActivity. */
    fun configureChannel(messenger: BinaryMessenger) {
        runCatching { channel = MethodChannel(messenger, "app.operit3/scroll_capture") }
            .onFailure { Log.w(TAG, "channel configure failed", it) }
    }

    fun register(activity: Activity) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val decor = activity.window?.decorView ?: return
        val handler = Handler(Looper.getMainLooper())
        // Now, after FlutterView attaches, and late: registration must win
        // even if the embedding replaces views after onCreate.
        for (delay in longArrayOf(0L, 700L, 2000L)) {
            handler.postDelayed({
                runCatching {
                    if (!activity.isFinishing && !activity.isDestroyed) attach(activity, decor)
                }.onFailure { Log.w(TAG, "register failed", it) }
            }, delay)
        }
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private fun attach(activity: Activity, decor: View) {
        // One callback only (proven Flutter pattern): registering on
        // FlutterView + content + decor created three competing
        // candidates with separate state, and Samsung could select a
        // fallback whose bounds/delta did not match the Dart target,
        // producing tiny strips. FlutterView wins; decor is fallback
        // only when no FlutterView exists yet.
        val target = findFlutterView(decor) ?: decor
        val previous = registeredView
        val previousCallback = registeredCallback
        if (previous !== null && previous !== target) {
            runCatching { previous.setScrollCaptureCallback(null) }
        }
        // One callback instance only. Reply 23 logs show 8 search calls
        // per capture: every attach created a new callback and registered
        // it on the window without unregistering the old ones, so Samsung
        // probed competing instances with separate delta state.
        val callback = if (previous === target && previousCallback != null) {
            previousCallback
        } else {
            if (previousCallback != null) {
                runCatching {
                    activity.window?.unregisterScrollCaptureCallback(previousCallback)
                }
            }
            FlutterScrollCaptureCallback(activity, target)
        }
        registeredView = target
        registeredCallback = callback
        // Hint INCLUDE on the target and every ancestor: AOSP selection
        // prefers INCLUDE and EXCLUDE on an ancestor wins over a custom
        // callback, and Samsung's own search is undocumented, so no
        // ancestor may silently exclude the Flutter surface.
        var ancestor: View? = target
        while (ancestor != null) {
            runCatching { ancestor.scrollCaptureHint = View.SCROLL_CAPTURE_HINT_INCLUDE }
            ancestor = ancestor.parent as? View
        }
        target.setScrollCaptureCallback(callback)
        // Same instance on the window too (Android docs: a callback may
        // be assigned to a View or registered with the window root).
        // One shared state, so whichever registration Samsung selects,
        // bounds and delta stay consistent; session.scrollBounds is
        // adopted as authoritative in onScrollCaptureStart to absorb
        // the frame-of-reference difference between the two.
        runCatching { activity.window?.registerScrollCaptureCallback(callback) }
            .onFailure { Log.w(TAG, "window register failed", it) }
        log("registered on ${target.javaClass.simpleName} ${target.width}x${target.height} plus window")
    }

    private fun findFlutterView(view: View): View? {
        // instanceof, not class-name string: release shrinking renames
        // the embedding class, which is why registration fell to DecorView.
        if (view is FlutterView) return view
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                findFlutterView(view.getChildAt(i))?.let { return it }
            }
        }
        return null
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private class FlutterScrollCaptureCallback(
        private val activity: Activity,
        private val containing: View,
    ) : ScrollCaptureCallback {
        private val handler = Handler(Looper.getMainLooper())
        private var capturing = false
        private var bounds = SimpleRect(0, 0, 0, 0)
        private var scrollDelta = 0
        private var lastFrameHash: Int? = null
        private var lastHashDelta = 0
        private var dartActive = false

        // Bumped at capture start and end. A Dart scroll that
        // completes after its capture ended (or a new one began)
        // must not adjust the new capture's delta.
        private var captureGeneration = 0

        /** Dart bounds are Flutter-view physical px; convert to containing. */
        private fun dartBounds(result: Any?): SimpleRect? {
            val map = result as? Map<*, *> ?: return null
            fun num(key: String): Int? = (map[key] as? Number)?.toInt()
            val left = num("left") ?: return null
            val top = num("top") ?: return null
            val right = num("right") ?: return null
            val bottom = num("bottom") ?: return null
            val decor = activity.window?.decorView
            val flutter = decor?.let { findFlutterView(it) }
            val fLoc = IntArray(2); val cLoc = IntArray(2)
            val haveFlutter = flutter != null &&
                runCatching { flutter.getLocationInWindow(fLoc) }.isSuccess
            runCatching { containing.getLocationInWindow(cLoc) }
            val rect = dartRectToContaining(
                left, top, right, bottom,
                if (haveFlutter) fLoc[0] else null,
                if (haveFlutter) fLoc[1] else null,
                cLoc[0], cLoc[1], containing.width, containing.height,
            )
            if (rect == null) {
                log(
                    "dart bounds rejected left=$left top=$top right=$right " +
                        "bottom=$bottom flutterFound=$haveFlutter " +
                        "containing=${containing.width}x${containing.height}",
                )
            }
            return rect
        }

        private fun computeBounds(): SimpleRect {
            val insets = runCatching {
                containing.rootWindowInsets?.getInsets(
                    WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars(),
                )
            }.getOrNull()
            return scrollBoundsFor(
                containing.width, containing.height,
                insets?.top ?: 0, insets?.bottom ?: 0,
            )
        }

        override fun onScrollCaptureSearch(
            cancellationSignal: CancellationSignal,
            onReady: Consumer<Rect>,
        ) {
            val answered = AtomicBoolean(false)
            var timeout: Runnable? = null
            fun answer(rect: SimpleRect, dart: Boolean) {
                if (answered.compareAndSet(false, true)) {
                    timeout?.let { handler.removeCallbacks(it) }
                    bounds = rect
                    dartActive = dart
                    log("search view=${containing.javaClass.simpleName} " +
                        "${containing.width}x${containing.height} bounds=$bounds dart=$dart")
                    runCatching {
                        onReady.accept(Rect(rect.left, rect.top, rect.right, rect.bottom))
                    }
                }
            }
            // Dart reports the main scrollable's real bounds; jumpTo strips
            // are instant and exact. Any failure falls back to inset bounds
            // plus native drag, the path that already worked on device.
            val ch = channel
            if (ch == null) {
                answer(computeBounds(), dart = false); return
            }
            timeout = Runnable {
                log("search dart timeout, fallback bounds")
                answer(computeBounds(), dart = false)
            }
            handler.postDelayed(timeout!!, 1500L)
            runCatching {
                ch.invokeMethod("search", null, object : MethodChannel.Result {
                    override fun success(result: Any?) {
                        val rect = dartBounds(result)
                        if (rect != null) answer(rect, dart = true)
                        else answer(computeBounds(), dart = false)
                    }
                    override fun error(code: String, message: String?, details: Any?) {
                        answer(computeBounds(), dart = false)
                    }
                    override fun notImplemented() {
                        answer(computeBounds(), dart = false)
                    }
                })
            }.onFailure {
                Log.w(TAG, "dart search failed", it)
                answer(computeBounds(), dart = false)
            }
        }

        override fun onScrollCaptureStart(
            session: ScrollCaptureSession,
            cancellationSignal: CancellationSignal,
            onReady: Runnable,
        ) {
            capturing = true
            captureGeneration++
            scrollDelta = 0
            lastFrameHash = null
            if (bounds.isEmpty) bounds = computeBounds()
            bounds = adoptSessionBounds(
                bounds,
                SimpleRect(
                    session.scrollBounds.left, session.scrollBounds.top,
                    session.scrollBounds.right, session.scrollBounds.bottom,
                ),
            )
            log("start bounds=$bounds sessionBounds=${session.scrollBounds} dart=$dartActive")
            if (dartActive) runCatching { channel?.invokeMethod("start", null) }
            runCatching { onReady.run() }
        }

        override fun onScrollCaptureImageRequest(
            session: ScrollCaptureSession,
            cancellationSignal: CancellationSignal,
            captureArea: Rect,
            onComplete: Consumer<Rect>,
        ) {
            val done = AtomicBoolean(false)
            fun complete(rect: Rect) {
                if (done.compareAndSet(false, true)) {
                    log("request $captureArea h=${captureArea.height()} boundsH=${bounds.height} delta=$scrollDelta dart=$dartActive -> $rect h=${rect.height()}")
                    runCatching { onComplete.accept(rect) }
                }
            }
            runCatching {
                if (bounds.isEmpty) bounds = computeBounds()
                val capture = SimpleRect(
                    captureArea.left, captureArea.top, captureArea.right, captureArea.bottom,
                )
                if (bounds.isEmpty || capture.isEmpty || cancellationSignal.isCanceled) {
                    complete(Rect(0, 0, 0, 0)); return
                }
                if (dartActive) {
                    dartScroll(capture, cancellationSignal) {
                        renderStrip(session, capture, cancellationSignal, ::complete)
                    }
                } else {
                    scrollToCapture(capture, cancellationSignal, attempts = 0) {
                        renderStrip(session, capture, cancellationSignal, ::complete)
                    }
                }
            }.onFailure {
                Log.w(TAG, "image request failed", it)
                complete(Rect(0, 0, 0, 0))
            }
        }

        /**
         * Instant Dart jumpTo for this strip; scrollDelta becomes the
         * actual moved distance Dart reports, so overlap is precise and
         * end-of-content is exact. Failure falls back to native drag.
         */
        private fun dartScroll(capture: SimpleRect, signal: CancellationSignal, then: () -> Unit) {
            val ch = channel
            if (ch == null || signal.isCanceled || !capturing) {
                scrollToCapture(capture, signal, attempts = 0, then); return
            }
            val done = AtomicBoolean(false)
            val generationAtStart = captureGeneration
            val deltaBeforeDart = scrollDelta
            var timeout: Runnable? = null
            fun fallback() {
                if (done.compareAndSet(false, true)) {
                    dartActive = false
                    scrollToCapture(capture, signal, attempts = 0, then)
                }
            }
            timeout = Runnable { fallback() }
            handler.postDelayed(timeout!!, 600L)
            runCatching {
                ch.invokeMethod(
                    "scroll", mapOf("top" to capture.top),
                    object : MethodChannel.Result {
                        override fun success(result: Any?) {
                            val moved = (result as? Number)?.toDouble()
                            if (moved == null) { fallback(); return }
                            if (done.compareAndSet(false, true)) {
                                timeout?.let { handler.removeCallbacks(it) }
                                scrollDelta = moved.toInt().coerceIn(-bounds.height * 30, bounds.height * 30)
                                // Sync PixelCopy to the next vsync instead
                                // of a fixed delay racing the rasterizer.
                                // Timeout fallback so capture never hangs.
                                val rendered = AtomicBoolean(false)
                                fun renderOnce() {
                                    if (rendered.compareAndSet(false, true)) {
                                        handler.post { runCatching { then() } }
                                    }
                                }
                                handler.postDelayed({ renderOnce() }, 120L)
                                runCatching {
                                    Choreographer.getInstance().postFrameCallback {
                                        handler.postDelayed({ renderOnce() }, 16L)
                                    }
                                }.onFailure { renderOnce() }
                            } else if (capturing && generationAtStart == captureGeneration) {
                                // Late completion: the timeout already
                                // started native drags, but Dart's jump
                                // also landed, so the content moved by
                                // jump plus drags while scrollDelta only
                                // counted the drags. Reconcile the delta
                                // (best effort) instead of double
                                // counting or dropping the jump; the
                                // strip already rendering keeps its
                                // frame, later strips align to the
                                // reconciled delta. dartActive stays
                                // false: the native path owns this
                                // capture now.
                                val reconciled = reconciledDelta(
                                    currentDelta = scrollDelta,
                                    deltaBeforeDart = deltaBeforeDart,
                                    dartMoved = moved.toInt(),
                                    maxDelta = bounds.height * 30,
                                )
                                log(
                                    "dart scroll late completion moved=${moved.toInt()} " +
                                        "delta $scrollDelta -> $reconciled",
                                )
                                scrollDelta = reconciled
                            } else {
                                log("dart scroll late completion after capture end, ignored")
                            }
                        }
                        override fun error(code: String, message: String?, details: Any?) = fallback()
                        override fun notImplemented() = fallback()
                    },
                )
            }.onFailure {
                Log.w(TAG, "dart scroll failed", it)
                fallback()
            }
        }

        /** Drag until the requested strip aligns with the visible bounds. */
        private fun scrollToCapture(
            capture: SimpleRect,
            signal: CancellationSignal,
            attempts: Int,
            then: () -> Unit,
        ) {
            val needed = neededScroll(capture.top, scrollDelta, bounds.height)
            // Cap total travel so a runaway request cannot scroll forever.
            val capped = abs(scrollDelta) > bounds.height * 30
            if (needed == 0 || attempts >= 3 || capped || signal.isCanceled || !capturing) {
                then(); return
            }
            drag(needed) { actual ->
                scrollDelta += actual
                scrollToCapture(capture, signal, attempts + 1, then)
            }
        }

        private fun renderStrip(
            session: ScrollCaptureSession,
            capture: SimpleRect,
            signal: CancellationSignal,
            complete: (Rect) -> Unit,
        ) {
            val available = availablePortion(capture, scrollDelta, bounds.width, bounds.height)
            if (available.isEmpty || signal.isCanceled) {
                complete(Rect(0, 0, 0, 0)); return
            }
            // positionInWindow is the scroll bounds origin in window
            // coordinates, authoritative for either registration frame.
            val pos = session.positionInWindow
            val srcLeft = pos.x + available.left
            val srcTop = pos.y + (available.top - scrollDelta)
            val src = Rect(srcLeft, srcTop, srcLeft + available.width, srcTop + available.height)
            val bitmap = runCatching {
                Bitmap.createBitmap(available.width, available.height, Bitmap.Config.ARGB_8888)
            }.getOrElse { complete(Rect(0, 0, 0, 0)); return }

            fun deliver(copied: Boolean) {
                if (!copied) {
                    // A blank decor strip is what Samsung reports as
                    // unsupported. Empty rect is the clean end signal.
                    log("PixelCopy failed, ending capture cleanly")
                    complete(Rect(0, 0, 0, 0))
                    runCatching { bitmap.recycle() }
                    return
                }
                runCatching {
                    // End-of-content / non-scrollable detection: identical
                    // frame after claiming to scroll means nothing moved.
                    val hash = frameHash(bitmap)
                    if (!dartActive && lastFrameHash == hash && scrollDelta != lastHashDelta) {
                        log("frame unchanged at delta=$scrollDelta, content ended")
                        scrollDelta = lastHashDelta
                        val retry = availablePortion(capture, scrollDelta, bounds.width, bounds.height)
                        if (retry.isEmpty || retry.top >= capture.bottom) {
                            complete(Rect(0, 0, 0, 0)); return@runCatching
                        }
                    }
                    lastFrameHash = hash
                    lastHashDelta = scrollDelta
                    val dest = Rect(0, 0, available.width, available.height)
                    val canvas = session.surface.lockCanvas(dest)
                    try {
                        canvas.drawBitmap(bitmap, 0f, 0f, null)
                    } finally {
                        session.surface.unlockCanvasAndPost(canvas)
                    }
                    complete(Rect(available.left, available.top, available.right, available.bottom))
                }.onFailure {
                    Log.w(TAG, "deliver failed", it)
                    complete(Rect(0, 0, 0, 0))
                }
                runCatching { bitmap.recycle() }
            }

            val window = activity.window
            if (window == null) {
                deliver(false); return
            }
            runCatching {
                PixelCopy.request(
                    window, src, bitmap,
                    PixelCopy.OnPixelCopyFinishedListener { result ->
                        handler.post { deliver(result == PixelCopy.SUCCESS) }
                    },
                    handler,
                )
            }.onFailure {
                Log.w(TAG, "PixelCopy request failed", it)
                deliver(false)
            }
        }

        /** Native-view fallback only; Flutter surface needs PixelCopy. */
        private fun drawFallback(bitmap: Bitmap, srcInWindow: Rect) {
            runCatching {
                val decor = activity.window?.decorView ?: return
                val full = Bitmap.createBitmap(
                    decor.width.coerceAtLeast(1), decor.height.coerceAtLeast(1),
                    Bitmap.Config.ARGB_8888,
                )
                try {
                    decor.draw(Canvas(full))
                    val clamped = clampCaptureBounds(
                        srcInWindow.left, srcInWindow.top, srcInWindow.right, srcInWindow.bottom,
                        full.width, full.height,
                    ) ?: return
                    Canvas(bitmap).drawBitmap(
                        full,
                        Rect(clamped.left, clamped.top, clamped.left + clamped.width, clamped.top + clamped.height),
                        Rect(0, 0, bitmap.width, bitmap.height),
                        null,
                    )
                } finally {
                    full.recycle()
                }
            }
        }

        private fun frameHash(bitmap: Bitmap): Int {
            var hash = bitmap.width * 31 + bitmap.height
            runCatching {
                val stepX = (bitmap.width / 96).coerceAtLeast(1)
                val stepY = (bitmap.height / 192).coerceAtLeast(1)
                var y = stepY / 2
                while (y < bitmap.height) {
                    var x = stepX / 2
                    while (x < bitmap.width) {
                        hash = hash * 31 + bitmap.getPixel(x, y)
                        x += stepX
                    }
                    y += stepY
                }
            }
            return hash
        }

        override fun onScrollCaptureEnd(onReady: Runnable) {
            val done = AtomicBoolean(false)
            fun ready() {
                if (done.compareAndSet(false, true)) runCatching { onReady.run() }
            }
            log("end delta=$scrollDelta, restoring dart=$dartActive")
            capturing = false
            captureGeneration++
            val restore = -scrollDelta
            val wasDart = dartActive
            dartActive = false
            scrollDelta = 0
            lastFrameHash = null
            if (wasDart) {
                runCatching { channel?.invokeMethod("end", null) }
                handler.postDelayed({ ready() }, 120L)
                return
            }
            if (restore == 0 || activity.isFinishing) {
                ready(); return
            }
            // Restore the original position with repeated drags: one
            // drag travels at most 76% of the bounds height, so a
            // multi-strip capture needs several. Iterations are
            // capped (delta itself is capped at 30 bounds heights
            // during capture, about 40 chunks worst case) and the
            // ready deadline scales with the drags still to do,
            // bounded so the screenshot UI never hangs.
            val maxIterations = 48
            val chunkEstimate = restoreChunk(restore, bounds.height)
            val estimatedIterations = if (chunkEstimate == 0) {
                1
            } else {
                (abs(restore) + abs(chunkEstimate) - 1) / abs(chunkEstimate)
            }
            val deadlineMs = (estimatedIterations * dragPlan(chunkEstimate).totalMs + 300L)
                .coerceIn(1200L, 10_000L)
            handler.postDelayed({ ready() }, deadlineMs)
            fun restoreStep(remaining: Int, iterationsLeft: Int) {
                val chunk = restoreChunk(remaining, bounds.height)
                if (chunk == 0 || iterationsLeft <= 0 || activity.isFinishing) {
                    if (remaining != 0) {
                        log("restore incomplete remaining=$remaining iterationsLeft=$iterationsLeft")
                    }
                    ready(); return
                }
                runCatching {
                    drag(chunk) { actual ->
                        if (actual == 0) {
                            log("restore drag made no progress remaining=$remaining")
                            ready()
                        } else {
                            restoreStep(remaining - actual, iterationsLeft - 1)
                        }
                    }
                }.onFailure {
                    Log.w(TAG, "restore drag failed", it)
                    ready()
                }
            }
            restoreStep(restore, maxIterations)
        }

        /**
         * Precise drag: finger moves [distance] px of scroll (positive =
         * reveal content below, finger moves up), slow steps plus a hold
         * before release so Flutter does not fling past the target strip.
         */
        private fun drag(distance: Int, then: (Int) -> Unit) {
            val width = containing.width.toFloat()
            val height = containing.height.toFloat()
            if (width <= 0f || height <= 0f || distance == 0) {
                then(0); return
            }
            val x = width / 2f
            // Start and end inside the list: 2% put the finger on the
            // input bar / gesture area, where ACTION_DOWN never scrolls.
            val inset = bounds.height * 0.12f
            val topY = (bounds.top + inset).coerceIn(1f, height - 1f)
            val bottomY = (bounds.bottom - inset).coerceIn(1f, height - 1f)
            val startY = if (distance > 0) bottomY else topY
            val endY = (startY - distance).coerceIn(1f, height - 1f)
            val downTime = SystemClock.uptimeMillis()
            val plan = dragPlan(distance)
            val steps = plan.steps
            fun dispatch(action: Int, y: Float) {
                val event = MotionEvent.obtain(
                    downTime, SystemClock.uptimeMillis(), action, x, y, 0,
                )
                try {
                    runCatching { containing.dispatchTouchEvent(event) }
                } finally {
                    event.recycle()
                }
            }
            runCatching {
                dispatch(MotionEvent.ACTION_DOWN, startY)
                for (i in 1..steps) {
                    val y = startY + (endY - startY) * i / steps
                    handler.postDelayed({ dispatch(MotionEvent.ACTION_MOVE, y) }, i * plan.stepMs)
                }
                val holdAt = steps * plan.stepMs + plan.holdMs
                // Stationary move before release kills fling velocity.
                handler.postDelayed({ dispatch(MotionEvent.ACTION_MOVE, endY) }, holdAt)
                handler.postDelayed({ dispatch(MotionEvent.ACTION_UP, endY) }, holdAt + 16L)
                // Let Flutter render the settled frame before PixelCopy.
                handler.postDelayed({ runCatching { then((startY - endY).toInt()) } }, holdAt + 16L + plan.settleMs)
            }.onFailure {
                Log.w(TAG, "drag failed", it)
                then(0)
            }
        }
    }
}
