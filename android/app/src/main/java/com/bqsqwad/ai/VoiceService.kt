package com.bqsqwad.ai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.IBinder
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID

class VoiceService : Service() {

    private val scope =
        CoroutineScope(
            SupervisorJob() + Dispatchers.Main.immediate
        )

    private var recognizer: SpeechRecognizer? = null
    private var mediaPlayer: MediaPlayer? = null
    private var audioManager: AudioManager? = null
    private var audioFocusRequest: AudioFocusRequest? = null

    private var running = false
    private var listening = false
    private var speaking = false

    private val conversation =
        mutableListOf<ChatMessage>()

    private val sessionId =
        "voice_${UUID.randomUUID()}"

    override fun onCreate() {
        super.onCreate()

        createChannel()

        startForeground(
            NOTIFICATION_ID,
            notification()
        )

        audioManager =
            getSystemService(
                Context.AUDIO_SERVICE
            ) as AudioManager

        createRecognizer()
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        when (intent?.action) {
            ACTION_START -> startListening()
            ACTION_STOP -> stopListening()
        }

        return START_NOT_STICKY
    }

    private fun createRecognizer() {

        if (!SpeechRecognizer.isRecognitionAvailable(this)) {

            _error.value =
                "Speech recognition is not available on this device."

            return
        }

        recognizer =
            SpeechRecognizer.createSpeechRecognizer(this)

        recognizer?.setRecognitionListener(
            object : RecognitionListener {

                override fun onReadyForSpeech(
                    params: android.os.Bundle?
                ) {

                    listening = true
                    _listening.value = true
                }

                override fun onBeginningOfSpeech() {

                    stopPlayback()
                }

                override fun onRmsChanged(
                    rmsdB: Float
                ) {

                    _rms.value =
                        rmsdB.coerceIn(
                            0f,
                            12f
                        )
                }

                override fun onEndOfSpeech() {

                    listening = false
                    _listening.value = false
                }

                override fun onResults(
                    results: android.os.Bundle?
                ) {

                    val text =
                        results
                            ?.getStringArrayList(
                                SpeechRecognizer.RESULTS_RECOGNITION
                            )
                            ?.firstOrNull()
                            ?.trim()

                    if (!text.isNullOrBlank()) {

                        processSpeech(text)

                    } else {

                        restartListening()
                    }
                }

                override fun onError(
                    errorCode: Int
                ) {

                    listening = false
                    _listening.value = false

                    if (running) {
                        restartListening()
                    }
                }

                override fun onPartialResults(
                    partialResults: android.os.Bundle?
                ) {

                    val partial =
                        partialResults
                            ?.getStringArrayList(
                                SpeechRecognizer.RESULTS_RECOGNITION
                            )
                            ?.firstOrNull()

                    if (!partial.isNullOrBlank()) {
                        stopPlayback()
                    }
                }

                override fun onBufferReceived(
                    buffer: ByteArray?
                ) = Unit

                override fun onEvent(
                    eventType: Int,
                    params: android.os.Bundle?
                ) = Unit
            }
        )
    }

    private fun startListening() {

        if (running) return

        running = true

        _active.value = true
        _error.value = null

        requestAudioFocus()

        restartListening()
    }

    private fun restartListening() {

        if (!running) return

        scope.launch {

            try {

                recognizer?.cancel()

                val intent =
                    Intent(
                        RecognizerIntent.ACTION_RECOGNIZE_SPEECH
                    ).apply {

                        putExtra(
                            RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                            RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                        )

                        putExtra(
                            RecognizerIntent.EXTRA_PARTIAL_RESULTS,
                            true
                        )

                        putExtra(
                            RecognizerIntent.EXTRA_MAX_RESULTS,
                            1
                        )
                    }

                recognizer?.startListening(intent)

            } catch (e: Exception) {

                _error.value =
                    e.message
                        ?: "Unable to start voice recognition."
            }
        }
    }

    private fun processSpeech(
        text: String
    ) {

        if (!running) return

        val userMessage =
            ChatMessage(
                id =
                    "voice_u_${System.currentTimeMillis()}",
                role = "user",
                text = text
            )

        conversation.add(userMessage)

        scope.launch {

            try {

                val answer =
                    StringBuilder()

                Backend.streamChat(
                    chatId = sessionId,
                    messages = conversation.toList(),
                    deep = false,
                    mode = AiMode.LIVE_VOICE.id
                ) { delta ->

                    answer.append(delta)
                }

                val response =
                    answer
                        .toString()
                        .trim()

                if (response.isNotBlank()) {

                    conversation.add(
                        ChatMessage(
                            id =
                                "voice_a_${System.currentTimeMillis()}",
                            role = "assistant",
                            text = response
                        )
                    )

                    speakResponse(response)

                } else {

                    restartListening()
                }

            } catch (e: Exception) {

                _error.value =
                    e.message
                        ?: "Voice request failed."

                restartListening()
            }
        }
    }

    private fun speakResponse(
        text: String
    ) {

        if (!running) return

        scope.launch(Dispatchers.IO) {

            val outputFile =
                File(
                    cacheDir,
                    "voice_${System.currentTimeMillis()}.mp3"
                )

            try {

                val success =
                    Backend.speak(
                        text,
                        outputFile
                    )

                if (!success || !outputFile.exists()) {

                    launch(Dispatchers.Main) {
                        restartListening()
                    }

                    return@launch
                }

                launch(Dispatchers.Main) {
                    playFile(outputFile)
                }

            } catch (e: Exception) {

                launch(Dispatchers.Main) {

                    _error.value =
                        e.message
                            ?: "Unable to play the AI voice."

                    restartListening()
                }
            }
        }
    }

    private fun playFile(
        file: File
    ) {

        if (!running || !file.exists()) {

            restartListening()

            return
        }

        stopPlayback()

        try {

            val player =
                MediaPlayer()

            player.setDataSource(
                file.absolutePath
            )

            player.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(
                        AudioAttributes.USAGE_ASSISTANT
                    )
                    .setContentType(
                        AudioAttributes.CONTENT_TYPE_SPEECH
                    )
                    .build()
            )

            player.setOnPreparedListener {

                speaking = true
                _speaking.value = true

                it.start()
            }

            player.setOnCompletionListener {

                speaking = false
                _speaking.value = false

                try {
                    file.delete()
                } catch (_: Exception) {
                }

                releasePlayer()

                restartListening()
            }

            player.setOnErrorListener { _, _, _ ->

                speaking = false
                _speaking.value = false

                releasePlayer()

                restartListening()

                true
            }

            mediaPlayer = player

            player.prepareAsync()

        } catch (_: Exception) {

            releasePlayer()

            restartListening()
        }
    }

    private fun stopPlayback() {

        try {
            mediaPlayer?.stop()
        } catch (_: Exception) {
        }

        releasePlayer()

        speaking = false
        _speaking.value = false
    }

    private fun releasePlayer() {

        try {
            mediaPlayer?.reset()
        } catch (_: Exception) {
        }

        try {
            mediaPlayer?.release()
        } catch (_: Exception) {
        }

        mediaPlayer = null
    }

    private fun requestAudioFocus() {

        val manager =
            audioManager ?: return

        if (Build.VERSION.SDK_INT >= 26) {

            val request =
                AudioFocusRequest.Builder(
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                )
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(
                                AudioAttributes.USAGE_ASSISTANT
                            )
                            .setContentType(
                                AudioAttributes.CONTENT_TYPE_SPEECH
                            )
                            .build()
                    )
                    .build()

            audioFocusRequest = request

            manager.requestAudioFocus(request)

        } else {

            @Suppress("DEPRECATION")
            manager.requestAudioFocus(
                null,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
            )
        }
    }

    private fun abandonAudioFocus() {

        val manager =
            audioManager ?: return

        if (Build.VERSION.SDK_INT >= 26) {

            audioFocusRequest?.let {
                manager.abandonAudioFocusRequest(it)
            }

        } else {

            @Suppress("DEPRECATION")
            manager.abandonAudioFocus(null)
        }
    }

    private fun stopListening() {

        running = false

        try {
            recognizer?.cancel()
        } catch (_: Exception) {
        }

        stopPlayback()

        abandonAudioFocus()

        listening = false

        _active.value = false
        _listening.value = false
        _speaking.value = false
        _rms.value = 0f

        stopForeground(
            STOP_FOREGROUND_REMOVE
        )

        stopSelf()
    }

    override fun onDestroy() {

        running = false

        try {
            recognizer?.destroy()
        } catch (_: Exception) {
        }

        recognizer = null

        stopPlayback()

        abandonAudioFocus()

        _active.value = false
        _listening.value = false
        _speaking.value = false
        _rms.value = 0f

        super.onDestroy()
    }

    override fun onBind(
        intent: Intent?
    ): IBinder? = null

    private fun createChannel() {

        if (Build.VERSION.SDK_INT < 26) return

        val manager =
            getSystemService(
                NotificationManager::class.java
            )

        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                "BQ Sqwad AI Live Voice",
                NotificationManager.IMPORTANCE_LOW
            )
        )
    }

    private fun notification(): Notification {

        return NotificationCompat.Builder(
            this,
            CHANNEL_ID
        )
            .setSmallIcon(
                android.R.drawable.ic_btn_speak_now
            )
            .setContentTitle(
                "BQ Sqwad AI"
            )
            .setContentText(
                "Live conversation is active"
            )
            .setOngoing(true)
            .setCategory(
                NotificationCompat.CATEGORY_SERVICE
            )
            .setPriority(
                NotificationCompat.PRIORITY_LOW
            )
            .build()
    }

    companion object {

        private const val CHANNEL_ID =
            "bq_sqwad_live_voice"

        private const val NOTIFICATION_ID =
            4203

        const val ACTION_START =
            "com.bqsqwad.ai.action.START_LIVE_VOICE"

        const val ACTION_STOP =
            "com.bqsqwad.ai.action.STOP_LIVE_VOICE"

        /*
         * Public live voice state.
         *
         * These are companion properties so VoiceScreen can
         * safely observe the running VoiceService instance.
         */

        private val _active =
            MutableStateFlow(false)

        val active =
            _active

        private val _listening =
            MutableStateFlow(false)

        val listeningState =
            _listening

        private val _speaking =
            MutableStateFlow(false)

        val speakingState =
            _speaking

        private val _rms =
            MutableStateFlow(0f)

        val rms =
            _rms

        private val _error =
            MutableStateFlow<String?>(null)

        val error =
            _error

        fun start(
            context: Context
        ) {

            val intent =
                Intent(
                    context,
                    VoiceService::class.java
                ).apply {
                    action = ACTION_START
                }

            if (Build.VERSION.SDK_INT >= 26) {

                context.startForegroundService(
                    intent
                )

            } else {

                context.startService(intent)
            }
        }

        fun stop(
            context: Context
        ) {

            val intent =
                Intent(
                    context,
                    VoiceService::class.java
                ).apply {
                    action = ACTION_STOP
                }

            context.startService(intent)
        }
    }
}
