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
            onReady.accept(Rect(0, 0, decor.width, decor.height))
        }

        override fun onScrollCaptureStart(
            session: ScrollCaptureSession,
            cancellationSignal: CancellationSignal,
            onReady: Runnable,
        ) {
            capturing = true
            onReady.run()
        }

        override fun onScrollCaptureImageRequest(
            session: ScrollCaptureSession,
            cancellationSignal: CancellationSignal,
            captureArea: Rect,
            onComplete: Consumer<Rect>,
        ) {
            val width = decor.width.coerceAtLeast(1)
            val height = decor.height.coerceAtLeast(1)
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            decor.draw(Canvas(bitmap))
            val area = Rect(captureArea).apply {
                intersect(0, 0, width, height)
            }
            val frame = if (area.width() > 0 && area.height() > 0 &&
                (area.width() != width || area.height() != height)
            ) {
                Bitmap.createBitmap(bitmap, area.left, area.top, area.width(), area.height())
            } else {
                bitmap
            }
            // Draw the frame into the session surface, report captured rect.
            runCatching {
                val canvas = session.surface.lockCanvas(null)
                try {
                    canvas.drawBitmap(frame, 0f, 0f, null)
                } finally {
                    session.surface.unlockCanvasAndPost(canvas)
                }
            }
            onComplete.accept(Rect(0, 0, frame.width, frame.height))
            if (capturing) scrollFlutterContent()
        }

        override fun onScrollCaptureEnd(onReady: Runnable) {
            capturing = false
            onReady.run()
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
                decor.dispatchTouchEvent(
                    MotionEvent.obtain(downTime, downTime, MotionEvent.ACTION_DOWN, x, startY, 0),
                )
                for (i in 1..steps) {
                    val y = startY + (endY - startY) * i / steps
                    decor.dispatchTouchEvent(
                        MotionEvent.obtain(
                            downTime,
                            downTime + i * 16L,
                            MotionEvent.ACTION_MOVE,
                            x,
                            y,
                            0,
                        ),
                    )
                }
                decor.dispatchTouchEvent(
                    MotionEvent.obtain(
                        downTime,
                        downTime + steps * 16L + 16L,
                        MotionEvent.ACTION_UP,
                        x,
                        endY,
                        0,
                    ),
                )
            }, 120L)
        }
    }
}
