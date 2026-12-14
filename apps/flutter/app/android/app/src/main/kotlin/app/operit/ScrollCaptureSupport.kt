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
import android.view.MotionEvent
import android.view.ScrollCaptureCallback
import android.view.ScrollCaptureSession
import android.view.View
import androidx.annotation.RequiresApi
import java.util.function.Consumer

/**
 * Samsung/Android long screenshot (scroll capture) for Flutter screens.
 *
 * Flutter renders one surface with no native scrollable view, so the system
 * reported "Scroll capture isn't available on this screen" everywhere.
 * Registering a ScrollCaptureCallback on the decor view makes every screen
 * eligible: each image request renders the current window, then a synthetic
 * swipe scrolls the Flutter content for the next frame. The system stitches
 * the frames and stops when content stops moving or the user ends capture.
 */
object ScrollCaptureSupport {
    data class CaptureBounds(val left: Int, val top: Int, val width: Int, val height: Int)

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

    fun register(activity: Activity) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val decor = activity.window?.decorView ?: return
        decor.post {
            runCatching {
decor.setScrollCaptureCallback(FlutterScrollCaptureCallback(activity, decor))
            }
        }
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private class FlutterScrollCaptureCallback(
        private val activity: Activity,
        private val decor: View,
    ) : ScrollCaptureCallback {
        private var capturing = false

        override fun onScrollCaptureSearch(
            cancellationSignal: CancellationSignal,
            onReady: Consumer<Rect>,
        ) {
            // Whole window is the scrollable region, every screen.
            runCatching { onReady.accept(Rect(0, 0, decor.width.coerceAtLeast(0), decor.height.coerceAtLeast(0))) }
        }

        override fun onScrollCaptureStart(
            session: ScrollCaptureSession,
            cancellationSignal: CancellationSignal,
            onReady: Runnable,
        ) {
            capturing = true
            runCatching { onReady.run() }
        }

        override fun onScrollCaptureImageRequest(
            session: ScrollCaptureSession,
            cancellationSignal: CancellationSignal,
            captureArea: Rect,
            onComplete: Consumer<Rect>,
        ) {
            // Never crash main: any failure reports an empty capture.
            val result = runCatching {
                val width = decor.width
                val height = decor.height
                val bounds = clampCaptureBounds(
                    captureArea.left, captureArea.top, captureArea.right, captureArea.bottom,
                    width, height,
                ) ?: return@runCatching Rect(0, 0, 0, 0)
                val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                try {
                    decor.draw(Canvas(bitmap))
                    val frame = if (bounds.width != width || bounds.height != height ||
                        bounds.left != 0 || bounds.top != 0
                    ) {
                        Bitmap.createBitmap(bitmap, bounds.left, bounds.top, bounds.width, bounds.height)
                    } else {
                        bitmap
                    }
                    try {
                        val canvas = session.surface.lockCanvas(null)
                        try {
                            canvas.drawBitmap(frame, 0f, 0f, null)
                        } finally {
                            session.surface.unlockCanvasAndPost(canvas)
                        }
                    } finally {
                        if (frame !== bitmap) frame.recycle()
                    }
                    Rect(0, 0, bounds.width, bounds.height)
                } finally {
                    bitmap.recycle()
                }
            }.getOrElse { Rect(0, 0, 0, 0) }
            runCatching { onComplete.accept(result) }
            if (capturing && result.width() > 0 && result.height() > 0) {
                runCatching { scrollFlutterContent() }
            }
        }

        override fun onScrollCaptureEnd(onReady: Runnable) {
            capturing = false
            runCatching { onReady.run() }
        }

        /** Synthetic upward swipe so the next frame shows the next page. */
        private fun scrollFlutterContent() {
            val width = decor.width.toFloat()
            val height = decor.height.toFloat()
            if (width <= 0f || height <= 0f) return
            val x = width / 2f
            val startY = height * 0.8f
            val endY = height * 0.2f
            val downTime = SystemClock.uptimeMillis()
            Handler(Looper.getMainLooper()).postDelayed({
                if (!capturing || activity.isFinishing) return@postDelayed
                val steps = 12
                fun dispatch(action: Int, eventTime: Long, y: Float) {
                    val event = MotionEvent.obtain(downTime, eventTime, action, x, y, 0)
                    try {
                        runCatching { decor.dispatchTouchEvent(event) }
                    } finally {
                        event.recycle()
                    }
                }
                dispatch(MotionEvent.ACTION_DOWN, downTime, startY)
                for (i in 1..steps) {
                    val y = startY + (endY - startY) * i / steps
                    dispatch(MotionEvent.ACTION_MOVE, downTime + i * 16L, y)
                }
                dispatch(MotionEvent.ACTION_UP, downTime + steps * 16L + 16L, endY)
            }, 120L)
        }
    }
}
