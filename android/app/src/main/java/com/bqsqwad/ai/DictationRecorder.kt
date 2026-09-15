package com.bqsqwad.ai

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.atomic.AtomicBoolean

/** Records microphone PCM and writes a real 16 kHz mono WAV for /api/transcribe. */
class DictationRecorder(private val outputFile: File) {
    private val running = AtomicBoolean(false)
    private var recorder: AudioRecord? = null
    private var thread: Thread? = null

    fun start(): Boolean {
        if (running.get()) return true
        val min = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        )
        if (min <= 0) return false
        val bufferSize = maxOf(min, SAMPLE_RATE / 2)
        val audio = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            bufferSize
        )
        if (audio.state != AudioRecord.STATE_INITIALIZED) {
            audio.release()
            return false
        }
        outputFile.parentFile?.mkdirs()
        outputFile.delete()
        recorder = audio
        running.set(true)
        audio.startRecording()
        thread = Thread {
            writeWav(audio, bufferSize)
        }.apply { start() }
        return true
    }

    fun stop(): File? {
        if (!running.getAndSet(false)) return null
        try { recorder?.stop() } catch (_: Throwable) { }
        try { thread?.join(1500L) } catch (_: InterruptedException) { }
        thread = null
        recorder?.release()
        recorder = null
        return outputFile.takeIf { it.exists() && it.length() > WAV_HEADER_SIZE }
    }

    private fun writeWav(audio: AudioRecord, bufferSize: Int) {
        var dataLength = 0L
        try {
            FileOutputStream(outputFile).use { out ->
                out.write(ByteArray(WAV_HEADER_SIZE))
                val buffer = ByteArray(bufferSize)
                while (running.get()) {
                    val count = audio.read(buffer, 0, buffer.size)
                    if (count > 0) {
                        out.write(buffer, 0, count)
                        dataLength += count
                    }
                }
                writeHeader(outputFile, dataLength)
            }
        } catch (_: Throwable) {
            running.set(false)
        }
    }

    private fun writeHeader(file: File, dataLength: Long) {
        val totalLength = dataLength + 36
        val header = ByteArray(44)
        header[0] = 'R'.code.toByte(); header[1] = 'I'.code.toByte(); header[2] = 'F'.code.toByte(); header[3] = 'F'.code.toByte()
        writeInt(header, 4, totalLength)
        header[8] = 'W'.code.toByte(); header[9] = 'A'.code.toByte(); header[10] = 'V'.code.toByte(); header[11] = 'E'.code.toByte()
        header[12] = 'f'.code.toByte(); header[13] = 'm'.code.toByte(); header[14] = 't'.code.toByte(); header[15] = ' '.code.toByte()
        writeInt(header, 16, 16L)
        writeShort(header, 20, 1)
        writeShort(header, 22, 1)
        writeInt(header, 24, SAMPLE_RATE.toLong())
        writeInt(header, 28, (SAMPLE_RATE * 2).toLong())
        writeShort(header, 32, 2)
        writeShort(header, 34, 16)
        header[36] = 'd'.code.toByte(); header[37] = 'a'.code.toByte(); header[38] = 't'.code.toByte(); header[39] = 'a'.code.toByte()
        writeInt(header, 40, dataLength)
        java.io.RandomAccessFile(file, "rw").use { raf ->
            raf.seek(0)
            raf.write(header)
        }
    }

    private fun writeInt(target: ByteArray, offset: Int, value: Long) {
        target[offset] = (value and 0xff).toByte()
        target[offset + 1] = ((value shr 8) and 0xff).toByte()
        target[offset + 2] = ((value shr 16) and 0xff).toByte()
        target[offset + 3] = ((value shr 24) and 0xff).toByte()
    }

    private fun writeShort(target: ByteArray, offset: Int, value: Int) {
        target[offset] = (value and 0xff).toByte()
        target[offset + 1] = ((value shr 8) and 0xff).toByte()
    }

    companion object {
        private const val SAMPLE_RATE = 16_000
        private const val WAV_HEADER_SIZE = 44
    }
}
