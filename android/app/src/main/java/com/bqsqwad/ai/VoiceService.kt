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
import kotlinx.coroutines.flow.StateFlow
import java.io.File
import java.util.Locale
import java.util.UUID
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

class VoiceService : Service() {

    companion object {
        private const val CHANNEL_ID = "bq_sqwad_live_voice"
        private const val NOTIFICATION_ID = 4101

        @Volatile
        var uiVisible: Boolean = false

        private val _rms = MutableStateFlow(0f)
        val rms: StateFlow<Float> = _rms

        private val _active = MutableStateFlow(false)
        val active: StateFlow<Boolean> = _active

        fun stop(context: Context) {
            val intent = Intent(context, VoiceService::class.java)
                .setAction("BQ_STOP_VOICE")

            context.startService(intent)
        }
    }

    private val serviceScope =
        CoroutineScope(
            SupervisorJob() +
                Dispatchers.Main.immediate
        )

    private var recognizer: SpeechRecognizer? = null
    private var mediaPlayer: MediaPlayer? = null

    private var audioManager: AudioManager? = null
    private var audioFocusGranted = false

    private var sessionId: String =
        "voice_${UUID.randomUUID()}"

    private val conversation =
        mutableListOf<ChatMessage>()

    private var responding = false
    private var restartingRecognizer = false

    private var lastSpeechTime = 0L
    private var lastPartialText = ""

    override fun onCreate() {
        super.onCreate()

        createNotificationChannel()

        audioManager =
            getSystemService(Context.AUDIO_SERVICE) as AudioManager

        setupAudioFocus()

        startForeground(
            NOTIFICATION_ID,
            buildNotification()
        )

        _active.value = true

        setupRecognizer()

        // Start immediately.
        startRecognition()
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        if (intent?.action == "BQ_STOP_VOICE") {
            stopEverything()
            stopSelf()
            return START_NOT_STICKY
        }

        if (!_active.value) {
            _active.value = true

            setupRecognizer()
            startRecognition()
        }

        return START_NOT_STICKY
    }

    private fun setupRecognizer() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            return
        }

        recognizer?.destroy()

        recognizer =
            SpeechRecognizer.createSpeechRecognizer(this)

        recognizer?.setRecognitionListener(
            object : RecognitionListener {

                override fun onReadyForSpeech(
                    params: Bundle?
                ) {
                    restartingRecognizer = false
                }

                override fun onBeginningOfSpeech() {
                    lastSpeechTime =
                        System.currentTimeMillis()

                    /*
                     * If AI is talking and the user starts speaking,
                     * stop playback immediately.
                     */
                    if (responding) {
                        stopPlaybackImmediately()
                        responding = false
                    }
                }

                override fun onRmsChanged(
                    rmsdB: Float
                ) {
                    val normalized =
                        ((rmsdB + 2f) / 12f)
                            .coerceIn(0f, 1f)

                    _rms.value =
                        (_rms.value * 0.68f) +
                        (normalized * 0.32f)
                }

                override fun onBufferReceived(
                    buffer: ByteArray?
                ) = Unit

                override fun onEndOfSpeech() {
                    _rms.value =
                        (_rms.value * 0.35f)
                }

                override fun onError(
                    error: Int
                ) {
                    if (!_active.value) return

                    /*
                     * SpeechRecognizer frequently reports timeout/
                     * no-match during natural pauses. Restart quickly
                     * instead of showing an error to the user.
                     */
                    if (
                        error == SpeechRecognizer.ERROR_NO_MATCH ||
                        error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ||
                        error == SpeechRecognizer.ERROR_CLIENT
                    ) {
                        restartRecognitionQuickly()
                    } else {
                        restartRecognitionQuickly()
                    }
                }

                override fun onResults(
                    results: Bundle?
                ) {
                    val matches =
                        results?.getStringArrayList(
                            SpeechRecognizer.RESULTS_RECOGNITION
                        )

                    val text =
                        matches
                            ?.firstOrNull()
                            ?.trim()
                            .orEmpty()

                    if (text.isNotBlank()) {
                        lastPartialText = ""
                        processUserSpeech(text)
                    }

                    restartRecognitionQuickly()
                }

                override fun onPartialResults(
                    partialResults: Bundle?
                ) {
                    val matches =
                        partialResults?.getStringArrayList(
                            SpeechRecognizer.RESULTS_RECOGNITION
                        )

                    val text =
                        matches
                            ?.firstOrNull()
                            ?.trim()
                            .orEmpty()

                    if (text.isNotBlank()) {
                        lastPartialText = text
                        lastSpeechTime =
                            System.currentTimeMillis()

                        /*
                         * Partial speech is deliberately NOT displayed.
                         * It is used only to make interruption responsive.
                         */
                        if (responding) {
                            stopPlaybackImmediately()
                            responding = false
                        }
                    }
                }

                override fun onEvent(
                    eventType: Int,
                    params: Bundle?
                ) = Unit
            }
        )
    }

    private fun startRecognition() {
        if (!_active.value) return

        if (
            ActivityCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }

        val intent =
            Intent(
                SpeechRecognizer.ACTION_RECOGNIZE_SPEECH
            ).apply {

                putExtra(
                    SpeechRecognizer.EXTRA_LANGUAGE_MODEL,
                    SpeechRecognizer.LANGUAGE_MODEL_FREE_FORM
                )

                putExtra(
                    SpeechRecognizer.EXTRA_LANGUAGE,
                    Locale.getDefault()
                )

                putExtra(
                    SpeechRecognizer.EXTRA_PARTIAL_RESULTS,
                    true
                )

                putExtra(
                    SpeechRecognizer.EXTRA_MAX_RESULTS,
                    3
                )

                /*
                 * Keep recognition responsive.
                 */
                putExtra(
                    SpeechRecognizer.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS,
                    650
                )

                putExtra(
                    SpeechRecognizer.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS,
                    200
                )
            }

        try {
            recognizer?.startListening(intent)
        } catch (_: Exception) {
            restartRecognitionQuickly()
        }
    }

    private fun restartRecognitionQuickly() {
        if (!_active.value) return
        if (restartingRecognizer) return

        restartingRecognizer = true

        try {
            recognizer?.cancel()
        } catch (_: Exception) {
        }

        serviceScope.launch {
            delay(80)

            if (_active.value) {
                startRecognition()
            }

            restartingRecognizer = false
        }
    }

    private fun processUserSpeech(
        text: String
    ) {
        if (text.isBlank()) return

        /*
         * Keep one continuous conversation.
         */
        conversation.add(
            ChatMessage(
                id = "u_${System.currentTimeMillis()}",
                role = "user",
                text = text
            )
        )

        responding = true

        serviceScope.launch {

            try {

                var answer = StringBuilder()

                Backend.streamChat(
                    chatId = sessionId,
                    messages = conversation.toList(),
                    deep = false,
                    mode = AiMode.LIVE_VOICE.id
                ) { delta ->

                    answer.append(delta)

                    /*
                     * The UI never receives this text.
                     * It exists only to feed the speech engine.
                     */
                }

                val response =
                    answer.toString().trim()

                if (response.isBlank()) {
                    responding = false
                    return@launch
                }

                conversation.add(
                    ChatMessage(
                        id = "a_${System.currentTimeMillis()}",
                        role = "assistant",
                        text = response
                    )
                )

                /*
                 * Generate voice immediately.
                 */
                val speechFile =
                    withContext(Dispatchers.IO) {
                        Backend.speak(
                            response,
                            "en"
                        )
                    }

                if (
                    speechFile != null &&
                    speechFile.exists()
                ) {
                    playSpeech(speechFile)
                } else {
                    responding = false
                }

            } catch (_: CancellationException) {
                responding = false
            } catch (_: Exception) {
                responding = false
            }
        }
    }

    private fun playSpeech(
        file: File
    ) {
        stopPlaybackImmediately()

        try {

            mediaPlayer =
                MediaPlayer().apply {

                    setAudioStreamType(
                        AudioManager.STREAM_MUSIC
                    )

                    setDataSource(
                        file.absolutePath
                    )

                    setOnPreparedListener {
                        if (!_active.value) {
                            release()
                            return@setOnPreparedListener
                        }

                        requestPlaybackFocus()

                        it.start()
                    }

                    setOnCompletionListener {
                        responding = false
                        releasePlayer()
                        restartRecognitionQuickly()
                    }

                    setOnErrorListener { _, _, _ ->
                        responding = false
                        releasePlayer()
                        restartRecognitionQuickly()
                        true
                    }

                    prepareAsync()
                }

        } catch (_: Exception) {
            responding = false
            releasePlayer()
            restartRecognitionQuickly()
        }
    }

    private fun stopPlaybackImmediately() {
        try {
            mediaPlayer?.stop()
        } catch (_: Exception) {
        }

        releasePlayer()
        abandonPlaybackFocus()

        /*
         * Restart recognition almost immediately so the user
         * can continue talking without touching anything.
         */
        if (_active.value) {
            restartRecognitionQuickly()
        }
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

    private fun setupAudioFocus() {
        val manager = audioManager ?: return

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
                .setOnAudioFocusChangeListener { change ->

                    if (
                        change ==
                        AudioManager.AUDIOFOCUS_LOSS
                    ) {
                        stopPlaybackImmediately()
                    }
                }
                .build()

        audioFocusRequest = request

        audioFocusGranted =
            manager.requestAudioFocus(request) ==
                AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    }

    private var audioFocusRequest:
        AudioFocusRequest? = null

    private fun requestPlaybackFocus() {
        val manager = audioManager ?: return
        val request = audioFocusRequest ?: return

        audioFocusGranted =
            manager.requestAudioFocus(request) ==
                AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    }

    private fun abandonPlaybackFocus() {
        val manager = audioManager ?: return
        val request = audioFocusRequest ?: return

        try {
            manager.abandonAudioFocusRequest(request)
        } catch (_: Exception) {
        }
    }

    private fun buildNotification(): Notification {

        val stopIntent =
            Intent(
                this,
                VoiceService::class.java
            ).setAction("BQ_STOP_VOICE")

        val stopPendingIntent =
            PendingIntent.getService(
                this,
                991,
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
                "BQ Sqwad AI"
            )
            .setContentText(
                "Live Voice"
            )
            .setOngoing(true)
            .setCategory(
                NotificationCompat.CATEGORY_SERVICE
            )
            .setPriority(
                NotificationCompat.PRIORITY_LOW
            )
            .addAction(
                NotificationCompat.Action(
                    android.R.drawable.ic_media_pause,
                    "Stop",
                    stopPendingIntent
                )
            )
            .build()
    }

    private fun createNotificationChannel() {

        if (Build.VERSION.SDK_INT >=
            Build.VERSION_CODES.O
        ) {

            val channel =
                NotificationChannel(
                    CHANNEL_ID,
                    "BQ Sqwad AI Live Voice",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {

                    description =
                        "Controls BQ Sqwad AI Live Voice"

                    setShowBadge(false)
                }

            val manager =
                getSystemService(
                    NotificationManager::class.java
                )

            manager.createNotificationChannel(
                channel
            )
        }
    }

    private fun stopEverything() {

        _active.value = false
        _rms.value = 0f
        responding = false

        try {
            recognizer?.cancel()
        } catch (_: Exception) {
        }

        try {
            recognizer?.destroy()
        } catch (_: Exception) {
        }

        recognizer = null

        releasePlayer()
        abandonPlaybackFocus()

        serviceScope.coroutineContext.cancelChildren()

        conversation.clear()
    }

    override fun onDestroy() {
        stopEverything()

        serviceScope.cancel()

        super.onDestroy()
    }

    override fun onBind(
        intent: Intent?
    ): IBinder? = null
}
