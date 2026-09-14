package com.bqsqwad.ai.voice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.app.NotificationCompat
import com.bqsqwad.ai.AiMode
import com.bqsqwad.ai.Backend
import com.bqsqwad.ai.ChatMessage
import com.bqsqwad.ai.R
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import java.util.Locale
import java.util.UUID
import kotlin.math.max

class VoiceService : Service(), TextToSpeech.OnInitListener {

    companion object {

        private const val CHANNEL_ID =
            "bq_sqwad_live_voice"

        private const val NOTIFICATION_ID =
            4207

        private const val ACTION_START =
            "com.bqsqwad.ai.voice.START"

        private const val ACTION_STOP =
            "com.bqsqwad.ai.voice.STOP"

        private const val LISTEN_RESTART_DELAY =
            500L

        private const val MAX_CONTEXT_MESSAGES =
            20

        private val _active =
            MutableStateFlow(false)

        val active: StateFlow<Boolean> =
            _active

        private val _listening =
            MutableStateFlow(false)

        val listeningState: StateFlow<Boolean> =
            _listening

        private val _speaking =
            MutableStateFlow(false)

        val speakingState: StateFlow<Boolean> =
            _speaking

        private val _rms =
            MutableStateFlow(0f)

        val rms: StateFlow<Float> =
            _rms

        private val _error =
            MutableStateFlow<String?>(null)

        val error: StateFlow<String?> =
            _error

        fun start(context: Context) {

            val intent =
                Intent(
                    context,
                    VoiceService::class.java
                ).apply {
                    action = ACTION_START
                }

            try {

                if (
                    Build.VERSION.SDK_INT >=
                    Build.VERSION_CODES.O
                ) {
                    context.startForegroundService(
                        intent
                    )
                } else {
                    context.startService(
                        intent
                    )
                }

            } catch (t: Throwable) {

                _error.value =
                    t.message
                        ?.take(160)
                        ?: "Unable to start Live Voice."
            }
        }

        fun stop(context: Context) {

            val intent =
                Intent(
                    context,
                    VoiceService::class.java
                ).apply {
                    action = ACTION_STOP
                }

            try {

                context.startService(intent)

            } catch (_: Exception) {

                try {
                    context.stopService(
                        Intent(
                            context,
                            VoiceService::class.java
                        )
                    )
                } catch (_: Exception) {
                }
            }
        }
    }

    private val serviceScope =
        CoroutineScope(
            SupervisorJob() +
                Dispatchers.Main.immediate
        )

    private var speechRecognizer:
        SpeechRecognizer? = null

    private var textToSpeech:
        TextToSpeech? = null

    private var recognitionIntent:
        Intent? = null

    private var sessionJob:
        Job? = null

    private var restartJob:
        Job? = null

    private var audioManager:
        AudioManager? = null

    private var audioFocusRequest:
        AudioFocusRequest? = null

    /**
     * One persistent voice conversation.
     */
    private var sessionId =
        "voice_${UUID.randomUUID()}"

    /**
     * Keeps recent turns so Live Voice behaves like a real conversation.
     */
    private val conversation =
        mutableListOf<ChatMessage>()

    private var stopping = false

    private var currentlyProcessing = false

    private var recognizerStarting = false

    private var ttsReady = false

    private var pendingSpeech: String? = null

    private var lastRecognitionError =
        0

    override fun onCreate() {
        super.onCreate()

        createNotificationChannel()

        audioManager =
            getSystemService(
                AUDIO_SERVICE
            ) as AudioManager

        buildRecognitionIntent()

        createRecognizer()

        initializeTextToSpeech()

        requestAudioFocus()

        _error.value = null
    }

    // -------------------------------------------------------------------------
    // Text-to-speech
    // -------------------------------------------------------------------------

    private fun initializeTextToSpeech() {

        try {

            textToSpeech =
                TextToSpeech(
                    applicationContext,
                    this
                )

            configureTextToSpeech()

        } catch (t: Throwable) {

            ttsReady = false

            _error.value =
                t.message
                    ?.take(160)
                    ?: "Voice output is unavailable."
        }
    }

    private fun configureTextToSpeech() {

        textToSpeech?.setOnUtteranceProgressListener(
            object : UtteranceProgressListener() {

                override fun onStart(
                    utteranceId: String?
                ) {

                    serviceScope.launch(
                        Dispatchers.Main.immediate
                    ) {

                        if (!stopping) {

                            _speaking.value = true
                            _listening.value = false
                            _rms.value = 0f
                        }
                    }
                }

                override fun onDone(
                    utteranceId: String?
                ) {

                    serviceScope.launch(
                        Dispatchers.Main.immediate
                    ) {

                        if (!stopping) {

                            _speaking.value = false
                            currentlyProcessing = false

                            requestAudioFocus()

                            scheduleListeningRestart(
                                LISTEN_RESTART_DELAY
                            )
                        }
                    }
                }

                override fun onError(
                    utteranceId: String?
                ) {

                    serviceScope.launch(
                        Dispatchers.Main.immediate
                    ) {

                        if (!stopping) {

                            _speaking.value = false
                            currentlyProcessing = false

                            _error.value =
                                "Unable to speak the AI response."

                            requestAudioFocus()

                            scheduleListeningRestart(
                                LISTEN_RESTART_DELAY
                            )
                        }
                    }
                }
            }
        )
    }

    override fun onInit(
        status: Int
    ) {

        serviceScope.launch(
            Dispatchers.Main.immediate
        ) {

            if (
                status !=
                TextToSpeech.SUCCESS
            ) {

                ttsReady = false

                _error.value =
                    "Voice output is unavailable."

                currentlyProcessing = false

                scheduleListeningRestart()

                return@launch
            }

            val languageResult =
                textToSpeech?.setLanguage(
                    Locale.getDefault()
                )

            ttsReady =
                languageResult !=
                    TextToSpeech.LANG_MISSING_DATA &&
                languageResult !=
                    TextToSpeech.LANG_NOT_SUPPORTED

            if (!ttsReady) {

                _error.value =
                    "Voice output language is unavailable."

                currentlyProcessing = false

                scheduleListeningRestart()

                return@launch
            }

            textToSpeech?.setSpeechRate(
                1.0f
            )

            textToSpeech?.setPitch(
                1.0f
            )

            val queued =
                pendingSpeech

            pendingSpeech = null

            if (
                queued != null &&
                !stopping
            ) {
                speakWithDeviceTts(
                    queued
                )
            }
        }
    }

    // -------------------------------------------------------------------------
    // Service lifecycle
    // -------------------------------------------------------------------------

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        if (
            intent?.action ==
            ACTION_STOP
        ) {

            stopVoiceSession()

            return START_NOT_STICKY
        }

        try {

            startForeground(
                NOTIFICATION_ID,
                buildNotification()
            )

        } catch (t: Throwable) {

            _error.value =
                t.message
                    ?.take(160)
                    ?: "Unable to start Live Voice."

            stopSelf()

            return START_NOT_STICKY
        }

        stopping = false

        _active.value = true
        _error.value = null

        if (
            speechRecognizer == null
        ) {
            createRecognizer()
        }

        if (
            textToSpeech == null
        ) {
            initializeTextToSpeech()
        }

        requestAudioFocus()

        scheduleListeningRestart(150L)

        return START_NOT_STICKY
    }

    // -------------------------------------------------------------------------
    // Speech recognition
    // -------------------------------------------------------------------------

    private fun buildRecognitionIntent() {

        recognitionIntent =
            Intent(
                RecognizerIntent.ACTION_RECOGNIZE_SPEECH
            ).apply {

                putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
                )

                putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE,
                    Locale.getDefault()
                )

                putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE,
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

                putExtra(
                    RecognizerIntent.EXTRA_CALLING_PACKAGE,
                    packageName
                )
            }
    }

    private fun createRecognizer() {

        if (
            !SpeechRecognizer.isRecognitionAvailable(
                this
            )
        ) {

            speechRecognizer = null

            _error.value =
                "Voice recognition is unavailable on this device."

            return
        }

        try {
            speechRecognizer?.cancel()
        } catch (_: Exception) {
        }

        try {
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }

        speechRecognizer = null

        try {

            speechRecognizer =
                SpeechRecognizer.createSpeechRecognizer(
                    applicationContext
                )

            speechRecognizer?.setRecognitionListener(
                createRecognitionListener()
            )

        } catch (t: Throwable) {

            speechRecognizer = null

            _error.value =
                t.message
                    ?.take(160)
                    ?: "Unable to start voice recognition."
        }
    }

    private fun createRecognitionListener():
        RecognitionListener {

        return object : RecognitionListener {

            override fun onReadyForSpeech(
                params: Bundle?
            ) {

                recognizerStarting = false

                if (
                    !stopping &&
                    !_speaking.value &&
                    !currentlyProcessing
                ) {

                    _listening.value = true
                    _error.value = null
                }
            }

            override fun onBeginningOfSpeech() {

                recognizerStarting = false

                if (stopping) {
                    return
                }

                stopAiSpeechImmediately()

                _listening.value = true
                _speaking.value = false
                _error.value = null
                _rms.value = 0f
            }

            override fun onRmsChanged(
                rmsdB: Float
            ) {

                if (!stopping) {

                    _rms.value =
                        max(
                            0f,
                            rmsdB
                        )
                }
            }

            override fun onBufferReceived(
                buffer: ByteArray?
            ) = Unit

            override fun onEndOfSpeech() {

                recognizerStarting = false

                _listening.value = false
                _rms.value = 0f
            }

            override fun onError(
                error: Int
            ) {

                recognizerStarting = false

                _listening.value = false
                _rms.value = 0f

                lastRecognitionError = error

                if (
                    stopping ||
                    currentlyProcessing
                ) {
                    return
                }

                /*
                 * Android's recognizer can return transient errors after
                 * silence, audio-focus changes or immediately after TTS.
                 * Recreate it after repeated failures rather than leaving
                 * Live Voice permanently dead.
                 */
                if (
                    error ==
                    SpeechRecognizer.ERROR_CLIENT ||
                    error ==
                    SpeechRecognizer.ERROR_RECOGNIZER_BUSY
                ) {

                    recreateRecognizerLater()
                    return
                }

                scheduleListeningRestart()
            }

            override fun onResults(
                results: Bundle?
            ) {

                recognizerStarting = false

                _listening.value = false
                _rms.value = 0f

                val text =
                    results
                        ?.getStringArrayList(
                            SpeechRecognizer.RESULTS_RECOGNITION
                        )
                        ?.firstOrNull()
                        ?.trim()
                        .orEmpty()

                if (
                    stopping ||
                    text.isBlank()
                ) {

                    if (!stopping) {
                        scheduleListeningRestart()
                    }

                    return
                }

                handleUserSpeech(text)
            }

            override fun onPartialResults(
                partialResults: Bundle?
            ) = Unit

            override fun onEvent(
                eventType: Int,
                params: Bundle?
            ) = Unit
        }
    }

    private fun startListening() {

        if (
            stopping ||
            currentlyProcessing ||
            _speaking.value ||
            recognizerStarting
        ) {
            return
        }

        var recognizer =
            speechRecognizer

        val intent =
            recognitionIntent

        if (intent == null) {
            buildRecognitionIntent()
        }

        if (recognizer == null) {

            createRecognizer()

            recognizer =
                speechRecognizer
        }

        val finalRecognizer =
            recognizer
                ?: return

        val finalIntent =
            recognitionIntent
                ?: return

        try {

            recognizerStarting = true

            try {
                finalRecognizer.cancel()
            } catch (_: Exception) {
            }

            _listening.value = false
            _rms.value = 0f

            requestAudioFocus()

            finalRecognizer.startListening(
                finalIntent
            )

        } catch (_: Throwable) {

            recognizerStarting = false

            _listening.value = false

            scheduleListeningRestart(
                800L
            )
        }
    }

    private fun recreateRecognizerLater() {

        if (stopping) {
            return
        }

        restartJob?.cancel()

        restartJob =
            serviceScope.launch(
                Dispatchers.Main.immediate
            ) {

                delay(700L)

                if (stopping) {
                    return@launch
                }

                try {
                    speechRecognizer?.cancel()
                } catch (_: Exception) {
                }

                try {
                    speechRecognizer?.destroy()
                } catch (_: Exception) {
                }

                speechRecognizer = null
                recognizerStarting = false

                createRecognizer()

                if (
                    !currentlyProcessing &&
                    !_speaking.value
                ) {
                    startListening()
                }
            }
    }

    // -------------------------------------------------------------------------
    // Conversation / AI
    // -------------------------------------------------------------------------

    private fun handleUserSpeech(
        text: String
    ) {

        if (
            stopping ||
            currentlyProcessing
        ) {
            return
        }

        currentlyProcessing = true

        _listening.value = false
        _speaking.value = false
        _rms.value = 0f
        _error.value = null

        sessionJob?.cancel()

        val userMessage =
            ChatMessage(
                id =
                    UUID.randomUUID()
                        .toString(),
                role = "user",
                text = text
            )

        conversation.add(
            userMessage
        )

        /*
         * Keep enough context for a natural conversation without allowing
         * the request to grow indefinitely.
         */
        val requestMessages =
            conversation
                .takeLast(
                    MAX_CONTEXT_MESSAGES
                )
                .toList()

        sessionJob =
            serviceScope.launch(
                Dispatchers.IO
            ) {

                try {

                    val response =
                        StringBuilder()

                    Backend.streamChat(
                        chatId = sessionId,
                        messages = requestMessages,
                        deep = false,
                        mode = AiMode.LIVE_VOICE.id
                    ) { delta ->

                        response.append(
                            delta
                        )
                    }

                    val finalText =
                        response
                            .toString()
                            .trim()

                    if (
                        finalText.isBlank()
                    ) {

                        conversation.remove(
                            userMessage
                        )

                        currentlyProcessing = false

                        _error.value =
                            "The AI returned an empty response."

                        scheduleListeningRestart()

                        return@launch
                    }

                    val assistantMessage =
                        ChatMessage(
                            id =
                                UUID.randomUUID()
                                    .toString(),
                            role = "assistant",
                            text = finalText
                        )

                    conversation.add(
                        assistantMessage
                    )

                    while (
                        conversation.size >
                        MAX_CONTEXT_MESSAGES
                    ) {
                        conversation.removeAt(0)
                    }

                    if (!stopping) {

                        speakResponse(
                            finalText
                        )

                    } else {

                        currentlyProcessing = false
                    }

                } catch (t: Throwable) {

                    conversation.remove(
                        userMessage
                    )

                    currentlyProcessing = false

                    if (!stopping) {

                        _error.value =
                            t.message
                                ?.take(180)
                                ?: "Voice request failed."

                        scheduleListeningRestart(
                            900L
                        )
                    }
                }
            }
    }

    // -------------------------------------------------------------------------
    // AI speech
    // -------------------------------------------------------------------------

    private fun speakResponse(
        text: String
    ) {

        if (stopping) {

            currentlyProcessing = false

            return
        }

        serviceScope.launch(
            Dispatchers.Main.immediate
        ) {

            try {

                stopAiSpeechImmediately()

                if (!ttsReady) {

                    pendingSpeech = text

                    _speaking.value = false

                    /*
                     * TTS initialization is asynchronous. Do not mark the
                     * request as finished until the queued response is spoken.
                     */
                    return@launch
                }

                speakWithDeviceTts(
                    text
                )

            } catch (t: Throwable) {

                _speaking.value = false
                currentlyProcessing = false

                _error.value =
                    t.message
                        ?.take(160)
                        ?: "Unable to speak the AI response."

                scheduleListeningRestart()
            }
        }
    }

    private fun speakWithDeviceTts(
        text: String
    ) {

        if (
            stopping ||
            !ttsReady ||
            text.isBlank()
        ) {
            return
        }

        _speaking.value = true
        _listening.value = false
        _rms.value = 0f

        requestAudioFocus()

        val utteranceId =
            "bq_${UUID.randomUUID()}"

        val result =
            textToSpeech?.speak(
                text,
                TextToSpeech.QUEUE_FLUSH,
                null,
                utteranceId
            )

        if (
            result ==
            TextToSpeech.ERROR
        ) {

            _speaking.value = false
            currentlyProcessing = false

            _error.value =
                "Unable to speak the AI response."

            scheduleListeningRestart()
        }
    }

    private fun stopAiSpeechImmediately() {

        try {
            textToSpeech?.stop()
        } catch (_: Exception) {
        }

        _speaking.value = false
    }

    // -------------------------------------------------------------------------
    // Restart control
    // -------------------------------------------------------------------------

    private fun scheduleListeningRestart(
        delayMillis: Long =
            LISTEN_RESTART_DELAY
    ) {

        if (
            stopping ||
            currentlyProcessing
        ) {
            return
        }

        restartJob?.cancel()

        restartJob =
            serviceScope.launch(
                Dispatchers.Main.immediate
            ) {

                delay(delayMillis)

                if (
                    !stopping &&
                    !currentlyProcessing &&
                    !_speaking.value
                ) {

                    startListening()
                }
            }
    }

    // -------------------------------------------------------------------------
    // Audio focus
    // -------------------------------------------------------------------------

    private fun requestAudioFocus() {

        val manager =
            audioManager
                ?: return

        try {

            if (
                Build.VERSION.SDK_INT >=
                Build.VERSION_CODES.O
            ) {

                val existing =
                    audioFocusRequest

                if (existing != null) {

                    manager.requestAudioFocus(
                        existing
                    )

                    return
                }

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
                        .setAcceptsDelayedFocusGain(
                            true
                        )
                        .setOnAudioFocusChangeListener { change ->

                            serviceScope.launch(
                                Dispatchers.Main.immediate
                            ) {

                                if (
                                    change ==
                                    AudioManager.AUDIOFOCUS_LOSS
                                ) {
                                    stopAiSpeechImmediately()
                                }
                            }
                        }
                        .build()

                audioFocusRequest =
                    request

                manager.requestAudioFocus(
                    request
                )

            } else {

                @Suppress("DEPRECATION")
                manager.requestAudioFocus(
                    { change ->

                        if (
                            change ==
                            AudioManager.AUDIOFOCUS_LOSS
                        ) {
                            stopAiSpeechImmediately()
                        }
                    },
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                )
            }

        } catch (_: Throwable) {
        }
    }

    private fun abandonAudioFocus() {

        val manager =
            audioManager
                ?: return

        try {

            if (
                Build.VERSION.SDK_INT >=
                Build.VERSION_CODES.O
            ) {

                audioFocusRequest?.let {
                    manager.abandonAudioFocusRequest(
                        it
                    )
                }

            } else {

                /*
                 * There is no reliable listener reference retained for the
                 * deprecated API path, so simply release focus through the
                 * modern lifecycle when possible.
                 */
            }

        } catch (_: Throwable) {
        }
    }

    // -------------------------------------------------------------------------
    // Stop / destroy
    // -------------------------------------------------------------------------

    private fun stopVoiceSession() {

        stopping = true

        restartJob?.cancel()
        sessionJob?.cancel()

        restartJob = null
        sessionJob = null

        recognizerStarting = false

        try {
            speechRecognizer?.cancel()
        } catch (_: Exception) {
        }

        try {
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }

        speechRecognizer = null

        stopAiSpeechImmediately()

        try {
            textToSpeech?.stop()
        } catch (_: Exception) {
        }

        pendingSpeech = null

        conversation.clear()

        _active.value = false
        _listening.value = false
        _speaking.value = false
        _rms.value = 0f
        _error.value = null

        currentlyProcessing = false

        abandonAudioFocus()

        if (
            Build.VERSION.SDK_INT >=
            Build.VERSION_CODES.N
        ) {

            stopForeground(
                STOP_FOREGROUND_REMOVE
            )

        } else {

            @Suppress("DEPRECATION")
            stopForeground(true)
        }

        stopSelf()
    }

    // -------------------------------------------------------------------------
    // Notification
    // -------------------------------------------------------------------------

    private fun createNotificationChannel() {

        if (
            Build.VERSION.SDK_INT >=
            Build.VERSION_CODES.O
        ) {

            val channel =
                NotificationChannel(
                    CHANNEL_ID,
                    "BQ Sqwad AI Live Voice",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {

                    description =
                        "Keeps BQ Sqwad AI Live Voice active."

                    setShowBadge(false)
                }

            getSystemService(
                NotificationManager::class.java
            ).createNotificationChannel(
                channel
            )
        }
    }

    private fun buildNotification():
        Notification {

        return NotificationCompat.Builder(
            this,
            CHANNEL_ID
        )
            .setSmallIcon(
                R.drawable.ic_launcher_foreground
            )
            .setContentTitle(
                "BQ Sqwad AI"
            )
            .setContentText(
                "Live Voice conversation is active"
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

    // -------------------------------------------------------------------------
    // Final cleanup
    // -------------------------------------------------------------------------

    override fun onDestroy() {

        stopping = true

        restartJob?.cancel()
        sessionJob?.cancel()

        restartJob = null
        sessionJob = null

        try {
            speechRecognizer?.cancel()
        } catch (_: Exception) {
        }

        try {
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }

        speechRecognizer = null

        stopAiSpeechImmediately()

        try {
            textToSpeech?.shutdown()
        } catch (_: Exception) {
        }

        textToSpeech = null

        abandonAudioFocus()

        conversation.clear()

        pendingSpeech = null

        _active.value = false
        _listening.value = false
        _speaking.value = false
        _rms.value = 0f

        currentlyProcessing = false
        recognizerStarting = false

        serviceScope.cancel()

        super.onDestroy()
    }

    override fun onBind(
        intent: Intent?
    ): IBinder? = null
}
