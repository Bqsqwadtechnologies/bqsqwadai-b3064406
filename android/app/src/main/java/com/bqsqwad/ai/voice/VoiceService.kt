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

            if (
                Build.VERSION.SDK_INT >=
                Build.VERSION_CODES.O
            ) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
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
                context.stopService(
                    Intent(
                        context,
                        VoiceService::class.java
                    )
                )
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

    private var sessionId =
        "voice_${UUID.randomUUID()}"

    private var stopping = false

    private var currentlyProcessing = false

    private var ttsReady = false

    private var pendingSpeech:
        String? = null

    override fun onCreate() {
        super.onCreate()

        createNotificationChannel()

        audioManager =
            getSystemService(
                AUDIO_SERVICE
            ) as AudioManager

        buildRecognitionIntent()

        createRecognizer()

        textToSpeech =
            TextToSpeech(
                applicationContext,
                this
            )

        configureTextToSpeech()

        requestAudioFocus()

        _error.value = null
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

                            scheduleListeningRestart()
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
                                "Unable to speak response."

                            scheduleListeningRestart()
                        }
                    }
                }
            }
        )
    }

    override fun onInit(
        status: Int
    ) {

        if (
            status ==
            TextToSpeech.SUCCESS
        ) {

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
            }

            val queued =
                pendingSpeech

            pendingSpeech = null

            if (
                ttsReady &&
                queued != null &&
                !stopping
            ) {
                speakWithDeviceTts(queued)
            }

        } else {

            ttsReady = false

            _error.value =
                "Voice output is unavailable."
        }
    }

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

        startForeground(
            NOTIFICATION_ID,
            buildNotification()
        )

        stopping = false

        _active.value = true

        if (
            speechRecognizer == null
        ) {
            createRecognizer()
        }

        if (
            textToSpeech == null
        ) {
            textToSpeech =
                TextToSpeech(
                    applicationContext,
                    this
                )

            configureTextToSpeech()
        }

        startListening()

        return START_NOT_STICKY
    }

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

            _error.value =
                "Voice recognition is unavailable on this device."

            return
        }

        try {
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }

        speechRecognizer =
            SpeechRecognizer.createSpeechRecognizer(
                this
            )

        speechRecognizer?.setRecognitionListener(
            object : RecognitionListener {

                override fun onReadyForSpeech(
                    params: Bundle?
                ) {

                    if (
                        !stopping &&
                        !_speaking.value
                    ) {
                        _listening.value = true
                    }
                }

                override fun onBeginningOfSpeech() {

                    stopAiSpeechImmediately()

                    _listening.value = true
                    _speaking.value = false
                    _error.value = null
                }

                override fun onRmsChanged(
                    rmsdB: Float
                ) {

                    _rms.value =
                        max(
                            0f,
                            rmsdB
                        )
                }

                override fun onBufferReceived(
                    buffer: ByteArray?
                ) = Unit

                override fun onEndOfSpeech() {

                    _listening.value = false
                    _rms.value = 0f
                }

                override fun onError(
                    error: Int
                ) {

                    _listening.value = false
                    _rms.value = 0f

                    if (
                        !stopping &&
                        !currentlyProcessing
                    ) {
                        scheduleListeningRestart()
                    }
                }

                override fun onResults(
                    results: Bundle?
                ) {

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
                        text.isNotBlank()
                    ) {

                        handleUserSpeech(
                            text
                        )

                    } else {

                        scheduleListeningRestart()
                    }
                }

                override fun onPartialResults(
                    partialResults: Bundle?
                ) = Unit

                override fun onEvent(
                    eventType: Int,
                    params: Bundle?
                ) = Unit
            }
        )
    }

    private fun startListening() {

        if (
            stopping ||
            currentlyProcessing
        ) {
            return
        }

        val recognizer =
            speechRecognizer
                ?: return

        val intent =
            recognitionIntent
                ?: return

        try {

            recognizer.cancel()

            _listening.value = false

            recognizer.startListening(
                intent
            )

        } catch (_: Exception) {

            scheduleListeningRestart()
        }
    }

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
        _error.value = null

        sessionJob?.cancel()

        sessionJob =
            serviceScope.launch(
                Dispatchers.IO
            ) {

                try {

                    val messages =
                        listOf(
                            ChatMessage(
                                id = UUID.randomUUID()
                                    .toString(),
                                text = text,
                                role = "user"
                            )
                        )

                    val response =
                        StringBuilder()

                    Backend.streamChat(
                        chatId = sessionId,
                        messages = messages,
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
                        finalText.isNotBlank() &&
                        !stopping
                    ) {

                        speakResponse(
                            finalText
                        )

                    } else {

                        currentlyProcessing = false

                        scheduleListeningRestart()
                    }

                } catch (t: Throwable) {

                    _error.value =
                        t.message
                            ?.take(120)
                            ?: "Voice request failed."

                    currentlyProcessing = false

                    scheduleListeningRestart()
                }
            }
    }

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

                    _error.value =
                        "Voice output is still starting."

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
                        ?.take(120)
                        ?: "Unable to speak response."

                scheduleListeningRestart()
            }
        }
    }

    private fun speakWithDeviceTts(
        text: String
    ) {

        if (
            stopping ||
            !ttsReady
        ) {
            return
        }

        _speaking.value = true
        _listening.value = false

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
                "Unable to speak response."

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

    private fun scheduleListeningRestart(
        delayMillis: Long = 450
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
                    !currentlyProcessing
                ) {
                    startListening()
                }
            }
    }

    private fun requestAudioFocus() {

        val manager =
            audioManager
                ?: return

        if (
            Build.VERSION.SDK_INT >=
            Build.VERSION_CODES.O
        ) {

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
                    .setAcceptsDelayedFocusGain(true)
                    .setOnAudioFocusChangeListener { change ->

                        if (
                            change ==
                            AudioManager.AUDIOFOCUS_LOSS
                        ) {
                            stopAiSpeechImmediately()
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
    }

    private fun abandonAudioFocus() {

        val manager =
            audioManager
                ?: return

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

            @Suppress("DEPRECATION")
            manager.abandonAudioFocus(
                null
            )
        }
    }

    private fun stopVoiceSession() {

        stopping = true

        restartJob?.cancel()
        sessionJob?.cancel()

        try {
            speechRecognizer?.cancel()
        } catch (_: Exception) {
        }

        stopAiSpeechImmediately()

        _active.value = false
        _listening.value = false
        _speaking.value = false
        _rms.value = 0f
        _error.value = null

        currentlyProcessing = false
        pendingSpeech = null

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

    private fun buildNotification(): Notification {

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

    override fun onDestroy() {

        stopping = true

        restartJob?.cancel()
        sessionJob?.cancel()

        try {
            speechRecognizer?.cancel()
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

        _active.value = false
        _listening.value = false
        _speaking.value = false
        _rms.value = 0f

        serviceScope.cancel()

        super.onDestroy()
    }

    override fun onBind(
        intent: Intent?
    ): IBinder? = null
}
