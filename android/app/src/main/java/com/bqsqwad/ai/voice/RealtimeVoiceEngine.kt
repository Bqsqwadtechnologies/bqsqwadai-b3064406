package com.bqsqwad.ai.voice

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.sqrt

/**
 * Native low-latency voice capture layer.
 *
 * It continuously captures 16 kHz mono PCM, uses an adaptive noise floor and
 * fast endpointing, keeps a short pre-roll, and emits a complete WAV at the
 * end of each spoken turn. The network layer remains server-authoritative:
 * callers send the WAV to the existing transcription/AI turn endpoints.
 *
 * The endpointing values intentionally mirror the website voice engine's fast
 * response mode so native and web Live Voice behave consistently.
 */
class RealtimeVoiceEngine(
    private val outputDirectory: File,
    private val onTurnReady: (File) -> Unit,
    private val onLevel: (Float) -> Unit = {},
    private val onError: (String) -> Unit = {},
) {
    companion object {
        private const val SAMPLE_RATE = 16_000
        private const val CHANNEL = AudioFormat.CHANNEL_IN_MONO
        private const val ENCODING = AudioFormat.ENCODING_PCM_16BIT
        private const val PRE_ROLL_MS = 240
        private const val END_SILENCE_MS = 480
        private const val SHORT_END_SILENCE_MS = 720
        private const val SHORT_UTTERANCE_MS = 1_200
        private const val MIN_SPEECH_MS = 220
        private const val MAX_TURN_MS = 45_000
        private const val SPEECH_FLOOR = 0.012f
        private const val SPEECH_MARGIN = 2.2f
        private const val INITIAL_NOISE_FLOOR = 0.006f
    }

    private val running = AtomicBoolean(false)
    private var recorder: AudioRecord? = null
    private var worker: Thread? = null

    fun start(): Boolean {
        if (running.get()) return true
        val minBuffer = AudioRecord.getMinBufferSize(SAMPLE_RATE, CHANNEL, ENCODING)
        if (minBuffer <= 0) {
            onError("Native microphone is unavailable.")
            return false
        }
        val bufferSize = maxOf(minBuffer, SAMPLE_RATE / 5)
        val audio = try {
            AudioRecord(
                MediaRecorder.AudioSource.VOICE_COMMUNICATION,
                SAMPLE_RATE,
                CHANNEL,
                ENCODING,
                bufferSize,
            )
        } catch (_: Throwable) {
            try {
                AudioRecord(
                    MediaRecorder.AudioSource.MIC,
                    SAMPLE_RATE,
                    CHANNEL,
                    ENCODING,
                    bufferSize,
                )
            } catch (t: Throwable) {
                onError(t.message?.take(160) ?: "Unable to open the microphone.")
                return false
            }
        }
        if (audio.state != AudioRecord.STATE_INITIALIZED) {
            audio.release()
            onError("Unable to initialize the microphone.")
            return false
        }
        outputDirectory.mkdirs()
        recorder = audio
        running.set(true)
        try {
            audio.startRecording()
        } catch (t: Throwable) {
            running.set(false)
            audio.release()
            recorder = null
            onError(t.message?.take(160) ?: "Unable to start microphone capture.")
            return false
        }
        worker = Thread({ captureLoop(audio, bufferSize) }, "bq-realtime-voice").apply { start() }
        return true
    }

    fun stop() {
        if (!running.getAndSet(false)) return
        try { recorder?.stop() } catch (_: Throwable) { }
        try { worker?.join(1200L) } catch (_: InterruptedException) { }
        worker = null
        recorder?.release()
        recorder = null
    }

    private fun captureLoop(audio: AudioRecord, bufferSize: Int) {
        val bytesPerMs = SAMPLE_RATE * 2 / 1000
        val preRollBytes = PRE_ROLL_MS * bytesPerMs
        val preRoll = ByteArray(preRollBytes)
        var preRollSize = 0
        var preRollWrite = 0
        val buffer = ByteArray(bufferSize)
        val speech = ByteArrayOutputStreamLite()
        var speechActive = false
        var speechMs = 0L
        var silenceMs = 0L
        var turnStart = 0L
        var noiseFloor = INITIAL_NOISE_FLOOR

        try {
            while (running.get()) {
                val count = audio.read(buffer, 0, buffer.size)
                if (count <= 0) continue
                val level = rmsLevel(buffer, count)
                onLevel(level)
                val chunkMs = (count.toLong() * 1000L / (SAMPLE_RATE * 2L)).coerceAtLeast(1L)

                // Learn the ambient floor only while the user is not speaking.
                // This prevents quiet rooms from being treated as speech while
                // still allowing low-volume speech to cross the adaptive gate.
                if (!speechActive) {
                    noiseFloor = (noiseFloor * 0.95f + level * 0.05f).coerceIn(0.002f, 0.08f)
                }
                val speechThreshold = maxOf(SPEECH_FLOOR, noiseFloor * SPEECH_MARGIN)
                val isSpeech = level >= speechThreshold

                if (!speechActive) {
                    // Keep the most recent audio so the first syllables survive endpointing.
                    for (i in 0 until count) {
                        preRoll[preRollWrite] = buffer[i]
                        preRollWrite = (preRollWrite + 1) % preRoll.size
                        preRollSize = minOf(preRollSize + 1, preRoll.size)
                    }
                    if (isSpeech) {
                        speechActive = true
                        turnStart = System.currentTimeMillis()
                        speechMs = 0
                        silenceMs = 0
                        if (preRollSize > 0) {
                            val start = if (preRollSize == preRoll.size) preRollWrite else 0
                            var i = 0
                            while (i < preRollSize) {
                                speech.write(preRoll[(start + i) % preRoll.size])
                                i++
                            }
                        }
                    }
                }

                if (speechActive) {
                    speech.write(buffer, 0, count)
                    speechMs += chunkMs
                    if (isSpeech) silenceMs = 0 else silenceMs += chunkMs
                    val tooLong = System.currentTimeMillis() - turnStart >= MAX_TURN_MS
                    val endpointSilence = if (speechMs < SHORT_UTTERANCE_MS) {
                        SHORT_END_SILENCE_MS
                    } else {
                        END_SILENCE_MS
                    }
                    if ((silenceMs >= endpointSilence && speechMs >= MIN_SPEECH_MS) || tooLong) {
                        if (speechMs >= MIN_SPEECH_MS) emitTurn(speech.toByteArray())
                        speech.clear()
                        speechActive = false
                        speechMs = 0
                        silenceMs = 0
                        preRollSize = 0
                        preRollWrite = 0
                    }
                }
            }
        } catch (t: Throwable) {
            if (running.get()) onError(t.message?.take(160) ?: "Voice capture stopped unexpectedly.")
        } finally {
            onLevel(0f)
        }
    }

    private fun emitTurn(pcm: ByteArray) {
        try {
            val file = File(outputDirectory, "voice_${System.currentTimeMillis()}.wav")
            FileOutputStream(file).use { out ->
                out.write(ByteArray(44))
                out.write(pcm)
            }
            writeWavHeader(file, pcm.size.toLong())
            onTurnReady(file)
        } catch (t: Throwable) {
            onError(t.message?.take(160) ?: "Unable to prepare the voice turn.")
        }
    }

    private fun writeWavHeader(file: File, dataLength: Long) {
        val header = ByteArray(44)
        fun putAscii(offset: Int, value: String) {
            value.toByteArray(Charsets.US_ASCII).copyInto(header, offset)
        }
        fun putInt(offset: Int, value: Long) {
            header[offset] = (value and 0xff).toByte()
            header[offset + 1] = ((value shr 8) and 0xff).toByte()
            header[offset + 2] = ((value shr 16) and 0xff).toByte()
            header[offset + 3] = ((value shr 24) and 0xff).toByte()
        }
        fun putShort(offset: Int, value: Int) {
            header[offset] = (value and 0xff).toByte()
            header[offset + 1] = ((value shr 8) and 0xff).toByte()
        }
        putAscii(0, "RIFF")
        putInt(4, dataLength + 36)
        putAscii(8, "WAVE")
        putAscii(12, "fmt ")
        putInt(16, 16)
        putShort(20, 1)
        putShort(22, 1)
        putInt(24, SAMPLE_RATE.toLong())
        putInt(28, (SAMPLE_RATE * 2).toLong())
        putShort(32, 2)
        putShort(34, 16)
        putAscii(36, "data")
        putInt(40, dataLength)
        java.io.RandomAccessFile(file, "rw").use { raf ->
            raf.seek(0)
            raf.write(header)
        }
    }

    private fun rmsLevel(bytes: ByteArray, count: Int): Float {
        var sum = 0.0
        var samples = 0
        var i = 0
        while (i + 1 < count) {
            val value = ((bytes[i + 1].toInt() shl 8) or (bytes[i].toInt() and 0xff)).toShort().toInt()
            val normalized = value / 32768.0
            sum += normalized * normalized
            samples++
            i += 2
        }
        if (samples == 0) return 0f
        return sqrt(sum / samples).toFloat().coerceIn(0f, 1f)
    }

    private class ByteArrayOutputStreamLite {
        private var data = ByteArray(16 * 1024)
        private var size = 0
        fun write(value: Byte) { ensure(1); data[size++] = value }
        fun write(source: ByteArray, offset: Int = 0, length: Int = source.size) {
            ensure(length)
            source.copyInto(data, size, offset, offset + length)
            size += length
        }
        fun toByteArray(): ByteArray = data.copyOf(size)
        fun clear() { size = 0 }
        private fun ensure(extra: Int) {
            val needed = size + extra
            if (needed <= data.size) return
            var capacity = data.size
            while (capacity < needed) capacity *= 2
            data = data.copyOf(capacity)
        }
    }
}
