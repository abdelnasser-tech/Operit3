package app.operit.voice

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.util.Log
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Personal template wake listening, ported from Operit 1 PersonalWakeListener.
 *
 * Segmenting, RMS gating, MFCC features, DTW similarity, dynamic threshold,
 * duration ratio, and template gap rules keep Operit 1 values. The one change
 * is voice activity detection: Operit 1 used a Silero ONNX model that Operit 3
 * does not bundle, so this uses an adaptive energy gate over the same frame
 * size and timing. Sensitivity is the Operit 1 similarity threshold, now a
 * setting instead of a constant.
 */
class PersonalWakeListener(
    private val context: Context,
    private val templatesProvider: () -> List<FloatArray>,
    private val sensitivityProvider: () -> Float,
    private val onTriggered: (similarity: Float) -> Unit,
) {
    data class Config(
        val sampleRate: Int = 16000,
        val frameSize: Int = 512,
        val maxSegmentMs: Long = 1600L,
        val minSegmentMs: Long = 250L,
        val endSilenceMs: Long = 350L,
        val dynamicThresholdMargin: Float = 0.02f,
        val minDynamicThresholdFloor: Float = 0.84f,
        val maxBestSecondGap: Float = 0.04f,
        val minIntraSimilarity: Float = 0.80f,
        val dtwBand: Int = 4,
        val requiredTemplateMatches: Int = 1,
        val minDurationRatio: Float = 0.75f,
        val maxDurationRatio: Float = 1.25f,
        val minRms: Float = 0.003f,
        val rmsNoiseMargin: Float = 0.001f,
        val noiseRmsEmaAlpha: Float = 0.05f,
    )

    @Volatile
    private var running = false
    private var thread: Thread? = null
    private var lastDebugAtMs = 0L

    fun start(config: Config = Config()) {
        if (running) return
        running = true
        thread = Thread({ runLoop(config) }, "operit-personal-wake").apply {
            isDaemon = true
            start()
        }
    }

    fun stop() {
        running = false
        thread?.interrupt()
        thread = null
    }

    @SuppressLint("MissingPermission")
    private fun runLoop(config: Config) {
        val minBufferSize = AudioRecord.getMinBufferSize(
            config.sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        val audioRecord = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            config.sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBufferSize.coerceAtLeast(config.frameSize) * 2,
        )
        val buffer = ShortArray(config.frameSize)
        val segment = ArrayList<Short>()
        var seenSpeech = false
        var speechMs = 0L
        var silenceMs = 0L
        var noiseRmsEma = 0f
        try {
            audioRecord.startRecording()
            Log.i(TAG, "Started personal wake loop")
            while (running) {
                val read = audioRecord.read(buffer, 0, buffer.size)
                if (read <= 0) continue
                val frameRms = computeRms(buffer, read)
                val speechGate = max(config.minRms, noiseRmsEma + config.rmsNoiseMargin * 2)
                val isSpeechFrame = read == config.frameSize && frameRms >= speechGate
                val chunkMs = read * 1000L / config.sampleRate
                if (!isSpeechFrame && !seenSpeech) {
                    noiseRmsEma = if (noiseRmsEma <= 0f) {
                        frameRms
                    } else {
                        val a = config.noiseRmsEmaAlpha.coerceIn(0.001f, 0.5f)
                        (1f - a) * noiseRmsEma + a * frameRms
                    }
                }
                if (isSpeechFrame) {
                    seenSpeech = true
                    silenceMs = 0L
                    speechMs += chunkMs
                    for (i in 0 until read) segment.add(buffer[i])
                    if (speechMs >= config.maxSegmentMs) {
                        flushSegmentIfNeeded(config, segment, speechMs, noiseRmsEma)
                        segment.clear()
                        seenSpeech = false
                        speechMs = 0L
                        silenceMs = 0L
                    }
                } else if (seenSpeech) {
                    silenceMs += chunkMs
                    if (silenceMs >= config.endSilenceMs) {
                        flushSegmentIfNeeded(config, segment, speechMs, noiseRmsEma)
                        segment.clear()
                        seenSpeech = false
                        speechMs = 0L
                        silenceMs = 0L
                    }
                }
            }
        } catch (error: Exception) {
            if (running) Log.e(TAG, "Personal wake loop failed", error)
        } finally {
            runCatching { audioRecord.stop() }
            runCatching { audioRecord.release() }
            running = false
            Log.i(TAG, "Stopped personal wake loop")
        }
    }

    private fun flushSegmentIfNeeded(
        config: Config,
        segment: ArrayList<Short>,
        speechMs: Long,
        noiseRms: Float,
    ) {
        if (segment.isEmpty() || speechMs < config.minSegmentMs) return
        val templates = templatesProvider()
        if (templates.isEmpty()) {
            maybeDebug("drop: no templates")
            return
        }
        val pcm = ShortArray(segment.size) { segment[it] }
        val rms = computeRms(pcm, pcm.size)
        val rmsGate = max(config.minRms, noiseRms + config.rmsNoiseMargin)
        if (rms < rmsGate) {
            maybeDebug("drop: rms too low rms=$rms gate=$rmsGate speechMs=$speechMs")
            return
        }
        val feat = PersonalWakeFeatureExtractor.extractFeatures(pcm, pcm.size)
        if (feat.isEmpty()) {
            maybeDebug("drop: empty features")
            return
        }
        val featureDim = PersonalWakeFeatureExtractor.Config().numMfcc * 3
        if (feat.size % featureDim != 0) {
            maybeDebug("drop: invalid feature size=${feat.size}")
            return
        }
        val validTemplates = templates.filter { it.isNotEmpty() && it.size % featureDim == 0 }
        if (validTemplates.isEmpty()) {
            maybeDebug("drop: template size mismatch, need re-enroll")
            return
        }
        val featSeq = reshapeAndNormalizePerFrame(feat, featureDim)
        val tmplSeqs = validTemplates.map { reshapeAndNormalizePerFrame(it, featureDim) }
        val intraSims = ArrayList<Float>(3)
        for (i in tmplSeqs.indices) {
            for (j in i + 1 until tmplSeqs.size) {
                intraSims.add(dtwSimilarity(tmplSeqs[i], tmplSeqs[j], config.dtwBand))
            }
        }
        val intraMin = intraSims.minOrNull() ?: 1f
        if (intraSims.isNotEmpty() && intraMin < config.minIntraSimilarity) {
            maybeDebug("warn: enrollment inconsistent intraMin=$intraMin")
        }
        val meanLen = tmplSeqs.map { it.size }.average().toFloat().coerceAtLeast(1f)
        val ratio = featSeq.size.toFloat() / meanLen
        if (ratio < config.minDurationRatio || ratio > config.maxDurationRatio) {
            maybeDebug("drop: duration ratio=$ratio")
            return
        }
        val threshold = sensitivityProvider()
            .coerceIn(WakeWordPreferences.MIN_SENSITIVITY, WakeWordPreferences.MAX_SENSITIVITY)
        val dynThreshold = max(
            config.minDynamicThresholdFloor,
            min(threshold, (intraMin - config.dynamicThresholdMargin).coerceIn(0f, 1f)),
        )
        var best = -1f
        var secondBest = -1f
        var hits = 0
        for (seq in tmplSeqs) {
            val sim = dtwSimilarity(featSeq, seq, config.dtwBand)
            if (sim > best) {
                secondBest = best
                best = sim
            } else if (sim > secondBest) {
                secondBest = sim
            }
            if (sim >= dynThreshold) hits++
        }
        val requiredHits = min(config.requiredTemplateMatches, tmplSeqs.size)
        val bestSecondGap = if (secondBest >= 0f) best - secondBest else 0f
        val gapOk = tmplSeqs.size < 2 || hits >= 2 || bestSecondGap <= config.maxBestSecondGap
        if (hits >= requiredHits && gapOk) {
            Log.i(TAG, "Personal wake triggered best=$best threshold=$dynThreshold")
            onTriggered(best)
        } else {
            maybeDebug("drop: best=$best hits=$hits/$requiredHits threshold=$dynThreshold")
        }
    }

    private fun computeRms(pcm: ShortArray, len: Int): Float {
        if (pcm.isEmpty() || len <= 0) return 0f
        var sum = 0.0
        val n = min(len, pcm.size)
        for (i in 0 until n) {
            val v = pcm[i].toDouble() / 32768.0
            sum += v * v
        }
        return sqrt(sum / n.toDouble()).toFloat()
    }

    private fun reshapeAndNormalizePerFrame(
        flat: FloatArray,
        featureDim: Int,
    ): Array<FloatArray> {
        val frames = flat.size / featureDim
        val out = Array(frames) { FloatArray(featureDim) }
        var idx = 0
        for (t in 0 until frames) {
            for (i in 0 until featureDim) out[t][i] = flat[idx++]
            l2NormalizeInPlace(out[t])
        }
        return out
    }

    private fun dtwSimilarity(a: Array<FloatArray>, b: Array<FloatArray>, band: Int): Float {
        if (a.isEmpty() || b.isEmpty()) return 0f
        val n = a.size
        val m = b.size
        val bandW = max(band, abs(n - m))
        val dp = Array(n + 1) { FloatArray(m + 1) { Float.POSITIVE_INFINITY } }
        dp[0][0] = 0f
        for (i in 1..n) {
            val jStart = max(1, i - bandW)
            val jEnd = min(m, i + bandW)
            for (j in jStart..jEnd) {
                val cost = cosineDistance(a[i - 1], b[j - 1])
                dp[i][j] = cost + min(dp[i - 1][j], min(dp[i][j - 1], dp[i - 1][j - 1]))
            }
        }
        val norm = max(1f, (n + m).toFloat())
        return (1f - dp[n][m] / norm / 2f).coerceIn(0f, 1f)
    }

    private fun cosineDistance(a: FloatArray, b: FloatArray): Float {
        val n = min(a.size, b.size)
        var dot = 0f
        var na = 0f
        var nb = 0f
        for (i in 0 until n) {
            dot += a[i] * b[i]
            na += a[i] * a[i]
            nb += b[i] * b[i]
        }
        val denom = sqrt(max(1e-10f, na)) * sqrt(max(1e-10f, nb))
        return 1f - (dot / denom).coerceIn(-1f, 1f)
    }

    private fun l2NormalizeInPlace(x: FloatArray) {
        var norm = 0f
        for (v in x) norm += v * v
        norm = sqrt(max(1e-10f, norm))
        for (i in x.indices) x[i] /= norm
    }

    private fun maybeDebug(message: String) {
        val now = System.currentTimeMillis()
        if (now - lastDebugAtMs < 1500L) return
        lastDebugAtMs = now
        Log.d(TAG, message)
    }

    companion object {
        private const val TAG = "PersonalWakeListener"
    }
}
