package com.bqsqwad.ai

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.media.*
import android.os.*
import android.speech.*
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale
import java.util.UUID

class VoiceService : Service() {

    companion object {
        const val ACTION_START = "com.bqsqwad.ai.voice.START"
        const val ACTION_STOP = "com.bqsqwad.ai.voice.STOP"

        private const val CHANNEL_ID = "bq_live_voice"
        private const val NOTIFICATION_ID = 7101

        private val _active = MutableStateFlow(false)
        val active = _active.asStateFlow()

        private val _speaking = MutableStateFlow(false)
        val speaking = _speaking.asStateFlow()

        private val _listening = MutableStateFlow(false)
        val listening = _listening.asStateFlow()

        private val _rms = MutableStateFlow(0f)
        val rms = _rms.asStateFlow()

        private val _error = MutableStateFlow<String?>(null)
        val error = _error.asStateFlow()

        fun start(context: Context) {
            val intent = Intent(context, VoiceService::class.java).apply {
                action = ACTION_START
            }

            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            val intent = Intent(context, VoiceService::class.java).apply {
                action = ACTION_STOP
            }

            ContextCompat.startForegroundService(context, intent)
        }
    }

    private val serviceScope =
        CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var recognizer: SpeechRecognizer? = null
    private var mediaPlayer: MediaPlayer? = null
    private var audioManager: AudioManager? = null

    private var sessionId: String =
        "voice_${UUID.randomUUID()}"

    private val conversation =
        mutableListOf<ChatMessage>()

    private var restartingRecognizer = false
    private var destroying = false

    override fun onCreate() {
        super.onCreate()

        createNotificationChannel()

        audioManager =
            getSystemService(Context.AUDIO_SERVICE) as AudioManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForeground(
                NOTIFICATION_ID,
                buildNotification()
            )
        }

        createRecognizer()
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        when (intent?.action) {

            ACTION_START -> {
                if (!_active.value) {
                    startLiveVoice()
                }
            }

            ACTION_STOP -> {
                stopLiveVoice()
            }
        }

        return START_NOT_STICKY
    }

    private fun startLiveVoice() {

        if (destroying) return

        if (
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            _error.value = "Microphone permission is required."
            stopSelf()
            return
        }

        _error.value = null
        _active.value = true

        updateNotification()

        requestAudioFocus()

        startListening()
    }

    private fun stopLiveVoice() {

        _active.value = false
        _listening.value = false
        _speaking.value = false

        stopListening()
        stopPlaybackImmediately()

        abandonAudioFocus()

        conversation.clear()

        serviceScope.coroutineContext.cancelChildren()

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun createRecognizer() {

        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            _error.value =
                "Speech recognition is not available on this device."
            return
        }

        recognizer?.destroy()

        recognizer =
            SpeechRecognizer.createSpeechRecognizer(this)

        recognizer?.setRecognitionListener(
            object : RecognitionListener {

                override fun onReadyForSpeech(params: Bundle?) {
                    _listening.value = true
                }

                override fun onBeginningOfSpeech() {

                    /*
                     * Barge-in:
                     * the moment the user begins speaking,
                     * stop BQ Sqwad AI's voice immediately.
                     */
                    stopPlaybackImmediately()

                    _speaking.value = false
                    _listening.value = true
                }

                override fun onRmsChanged(rmsdB: Float) {

                    /*
                     * Convert speech-recognition RMS into
                     * a smooth UI-friendly 0..1 value.
                     */
                    val normalized =
                        ((rmsdB + 2f) / 12f)
                            .coerceIn(0f, 1f)

                    _rms.value =
                        (_rms.value * 0.72f) +
                        (normalized * 0.28f)
                }

                override fun onBufferReceived(buffer: ByteArray?) = Unit

                override fun onEndOfSpeech() {
                    _listening.value = false
                }

                override fun onError(error: Int) {

                    _listening.value = false

                    if (!_active.value || destroying) {
                        return
                    }

                    when (error) {

                        SpeechRecognizer.ERROR_NO_MATCH,
                        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> {
                            restartListeningSoon()
                        }

                        SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> {
                            restartListeningSoon(500)
                        }

                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> {
                            _error.value =
                                "Microphone permission is required."
                            stopLiveVoice()
                        }

                        else -> {
                            restartListeningSoon(700)
                        }
                    }
                }

                override fun onResults(results: Bundle?) {

                    _listening.value = false

                    if (!_active.value) return

                    val matches =
                        results?.getStringArrayList(
                            SpeechRecognizer.RESULTS_RECOGNITION
                        )

                    val spokenText =
                        matches
                            ?.firstOrNull()
                            ?.trim()
                            .orEmpty()

                    if (spokenText.isNotBlank()) {
                        processUserSpeech(spokenText)
                    } else {
                        restartListeningSoon()
                    }
                }

                override fun onPartialResults(
                    partialResults: Bundle?
                ) {

                    /*
                     * Partial speech is deliberately NOT displayed.
                     * It is only used for barge-in detection.
                     */
                    val partial =
                        partialResults
                            ?.getStringArrayList(
                                SpeechRecognizer.RESULTS_RECOGNITION
                            )
                            ?.firstOrNull()
                            .orEmpty()

                    if (partial.isNotBlank()) {
                        stopPlaybackImmediately()
                    }
                }

                override fun onEvent(
                    eventType: Int,
                    params: Bundle?
                ) = Unit
            }
        )
    }

    private fun startListening() {

        if (!_active.value) return

        if (
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            _error.value = "Microphone permission is required."
            return
        }

        if (recognizer == null) {
            createRecognizer()
        }

        val intent =
            Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {

                putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                )

                putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE,
                    Locale.getDefault()
                )

                putExtra(
                    RecognizerIntent.EXTRA_PARTIAL_RESULTS,
                    true
                )

                putExtra(
                    RecognizerIntent.EXTRA_MAX_RESULTS,
                    3
                )

                /*
                 * Keep recognition focused on natural conversation.
                 */
                putExtra(
                    RecognizerIntent.EXTRA_CALLING_PACKAGE,
                    packageName
                )
            }

        try {
            restartingRecognizer = false
            recognizer?.startListening(intent)
        } catch (_: Exception) {
            restartListeningSoon(700)
        }
    }

    private fun stopListening() {

        try {
            recognizer?.cancel()
        } catch (_: Exception) {
        }

        _listening.value = false
    }

    private fun restartListeningSoon(
        delayMs: Long = 180L
    ) {

        if (!_active.value || destroying) return

        if (restartingRecognizer) return

        restartingRecognizer = true

        serviceScope.launch {

            delay(delayMs)

            restartingRecognizer = false

            if (_active.value && !destroying) {
                startListening()
            }
        }
    }

    private fun processUserSpeech(
        spokenText: String
    ) {

        if (!_active.value) return

        /*
         * User speech immediately interrupts AI playback.
         */
        stopPlaybackImmediately()

        serviceScope.launch(Dispatchers.IO) {

            try {

                _error.value = null

                val userMessage =
                    ChatMessage(
                        id = "u_${System.currentTimeMillis()}",
                        role = "user",
                        text = spokenText
                    )

                conversation.add(userMessage)

                /*
                 * Keep the live session multi-turn.
                 *
                 * The same sessionId is used for the entire
                 * Live Voice conversation.
                 */
                val reply =
                    StringBuilder()

                withContext(Dispatchers.Main) {
                    _speaking.value = true
                }

                Backend.streamChat(
                    sessionId,
                    conversation.toList(),
                    false,
                    AiMode.LIVE_VOICE.id
                ) { delta ->

                    reply.append(delta)
                }

                val response =
                    reply.toString().trim()

                if (response.isBlank()) {
                    throw IllegalStateException(
                        "No response was received."
                    )
                }

                conversation.add(
                    ChatMessage(
                        id = "a_${System.currentTimeMillis()}",
                        role = "assistant",
                        text = response
                    )
                )

                /*
                 * Convert the response into speech using
                 * the existing secure BQ backend TTS.
                 */
                val speechFile =
                    Backend.speak(
                        response,
                        "en"
                    )

                withContext(Dispatchers.Main) {

                    if (
                        speechFile != null &&
                        speechFile.exists() &&
                        _active.value
                    ) {
                        playSpeech(speechFile)
                    } else {
                        _speaking.value = false
                        restartListeningSoon()
                    }
                }

            } catch (e: CancellationException) {

                withContext(Dispatchers.Main) {
                    _speaking.value = false
                    restartListeningSoon()
                }

            } catch (e: Exception) {

                withContext(Dispatchers.Main) {

                    _speaking.value = false

                    _error.value =
                        e.message
                            ?: "Live Voice could not respond."

                    restartListeningSoon(700)
                }
            }
        }
    }

    private fun playSpeech(
        file: java.io.File
    ) {

        if (!_active.value) return

        stopPlaybackImmediately()

        try {

            val player =
                MediaPlayer()

            mediaPlayer = player

            player.setAudioStreamType(
                AudioManager.STREAM_MUSIC
            )

            player.setDataSource(
                file.absolutePath
            )

            player.setOnPreparedListener {

                if (!_active.value) {
                    stopPlaybackImmediately()
                    return@setOnPreparedListener
                }

                _speaking.value = true

                it.start()
            }

            player.setOnCompletionListener {

                _speaking.value = false

                try {
                    it.release()
                } catch (_: Exception) {
                }

                if (mediaPlayer === it) {
                    mediaPlayer = null
                }

                restartListeningSoon(80)
            }

            player.setOnErrorListener { mp, _, _ ->

                _speaking.value = false

                try {
                    mp.release()
                } catch (_: Exception) {
                }

                if (mediaPlayer === mp) {
                    mediaPlayer = null
                }

                restartListeningSoon(300)

                true
            }

            player.prepareAsync()

        } catch (e: Exception) {

            _speaking.value = false

            restartListeningSoon(300)
        }
    }

    private fun stopPlaybackImmediately() {

        val player =
            mediaPlayer ?: return

        try {
            if (player.isPlaying) {
                player.stop()
            }
        } catch (_: Exception) {
        }

        try {
            player.reset()
        } catch (_: Exception) {
        }

        try {
            player.release()
        } catch (_: Exception) {
        }

        mediaPlayer = null

        _speaking.value = false
    }

    private fun requestAudioFocus() {

        val manager =
            audioManager ?: return

        try {

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {

                val request =
                    AudioFocusRequest.Builder(
                        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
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
                        .setAcceptsDelayedFocusGain(false)
                        .setWillPauseWhenDucked(false)
                        .build()

                manager.requestAudioFocus(request)

            } else {

                @Suppress("DEPRECATION")
                manager.requestAudioFocus(
                    null,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
                )
            }

        } catch (_: Exception) {
        }
    }

    private fun abandonAudioFocus() {

        val manager =
            audioManager ?: return

        try {

            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {

                @Suppress("DEPRECATION")
                manager.abandonAudioFocus(null)
            }

        } catch (_: Exception) {
        }
    }

    private fun createNotificationChannel() {

        if (Build.VERSION.SDK_INT <
            Build.VERSION_CODES.O
        ) {
            return
        }

        val channel =
            NotificationChannel(
                CHANNEL_ID,
                "BQ Sqwad AI Live Voice",
                NotificationManager.IMPORTANCE_LOW
            ).apply {

                description =
                    "Controls for an active BQ Sqwad AI Live Voice session"

                setShowBadge(false)
            }

        val manager =
            getSystemService(
                NotificationManager::class.java
            )

        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {

        val stopIntent =
            Intent(this, VoiceService::class.java).apply {
                action = ACTION_STOP
            }

        val stopPendingIntent =
            PendingIntent.getService(
                this,
                7102,
                stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or
                    PendingIntent.FLAG_IMMUTABLE
            )

        return NotificationCompat.Builder(
            this,
            CHANNEL_ID
        )
            .setSmallIcon(
                android.R.drawable.ic_btn_speak_now
            )
            .setContentTitle(
                "BQ Sqwad AI Live Voice"
            )
            .setContentText(
                "Live Voice is active"
            )
            .setOngoing(true)
            .setCategory(
                NotificationCompat.CATEGORY_SERVICE
            )
            .setPriority(
                NotificationCompat.PRIORITY_LOW
            )
            .addAction(
                android.R.drawable.ic_media_pause,
                "Stop",
                stopPendingIntent
            )
            .build()
    }

    private fun updateNotification() {

        val manager =
            getSystemService(
                NotificationManager::class.java
            )

        manager.notify(
            NOTIFICATION_ID,
            buildNotification()
        )
    }

    override fun onDestroy() {

        destroying = true

        _active.value = false
        _listening.value = false
        _speaking.value = false

        stopListening()
        stopPlaybackImmediately()

        try {
            recognizer?.destroy()
        } catch (_: Exception) {
        }

        recognizer = null

        serviceScope.cancel()

        abandonAudioFocus()

        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? {
        return null
    }
}
