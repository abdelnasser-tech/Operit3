package app.operit.voice

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import kotlin.math.max
import kotlin.math.sqrt

/**
 * Records one personal wake template, ported from Operit 1
 * PersonalWakeEnrollment with the same timing: up to 6 seconds, at least
 * 250 ms of speech, ending after 350 ms of silence. Voice activity uses an
 * adaptive energy gate in place of Operit 1 Silero ONNX, which Operit 3 does
 * not bundle. Blocking, call from a background thread.
 */
object PersonalWakeEnrollment {
    @SuppressLint("MissingPermission")
    fun recordOneTemplate(
        maxRecordMs: Long = 6000L,
        minSpeechMs: Long = 250L,
        endSilenceMs: Long = 350L,
    ): FloatArray? {
        val sampleRate = 16000
        val frameSize = 512
        val minBufferSize = AudioRecord.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
        )
        val audioRecord = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBufferSize.coerceAtLeast(frameSize) * 2,
        )
        try {
            val buffer = ShortArray(frameSize)
            val speech = ArrayList<Short>()
            var seenSpeech = false
            var silenceMsAfterSpeech = 0L
            var speechMs = 0L
            var noiseRmsEma = 0f
            val startedAt = System.currentTimeMillis()
            audioRecord.startRecording()
            while (System.currentTimeMillis() - startedAt <= maxRecordMs) {
                val read = audioRecord.read(buffer, 0, buffer.size)
                if (read <= 0) continue
                val rms = computeRms(buffer, read)
                val gate = max(0.003f, noiseRmsEma + 0.002f)
                val isSpeech = read == frameSize && rms >= gate
                if (!isSpeech && !seenSpeech) {
                    noiseRmsEma = if (noiseRmsEma <= 0f) rms else 0.95f * noiseRmsEma + 0.05f * rms
                }
                if (isSpeech) {
                    seenSpeech = true
                    silenceMsAfterSpeech = 0L
                    speechMs += read * 1000L / sampleRate
                    for (i in 0 until read) speech.add(buffer[i])
                } else if (seenSpeech) {
                    silenceMsAfterSpeech += read * 1000L / sampleRate
                    if (silenceMsAfterSpeech >= endSilenceMs) break
                }
            }
            if (!seenSpeech || speechMs < minSpeechMs) return null
            val pcm = ShortArray(speech.size) { speech[it] }
            return PersonalWakeFeatureExtractor.extractFeatures(pcm, pcm.size)
                .takeIf { it.isNotEmpty() }
        } finally {
            runCatching { audioRecord.stop() }
            runCatching { audioRecord.release() }
        }
    }

    private fun computeRms(pcm: ShortArray, len: Int): Float {
        if (len <= 0) return 0f
        var sum = 0.0
        val n = minOf(len, pcm.size)
        for (i in 0 until n) {
            val v = pcm[i].toDouble() / 32768.0
            sum += v * v
        }
        return sqrt(sum / n.toDouble()).toFloat()
    }
}
