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
import android.os.IBinder
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.core.app.NotificationCompat
import com.bqsqwad.ai.AiMode
import com.bqsqwad.ai.Backend
import com.bqsqwad.ai.ChatMessage
import com.bqsqwad.ai.NativeDeviceCommandExecutor
import com.bqsqwad.ai.NativeTranscriptionClient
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
import java.io.File
import java.util.Locale
import java.util.UUID

/** Native Live Voice: PCM/VAD capture -> server transcription -> streamed AI turn -> device TTS. */
class VoiceService : Service(), TextToSpeech.OnInitListener {
    companion object {
        private const val CHANNEL_ID = "bq_sqwad_live_voice"
        private const val NOTIFICATION_ID = 4207
        private const val ACTION_START = "com.bqsqwad.ai.voice.START"
        private const val ACTION_STOP = "com.bqsqwad.ai.voice.STOP"
        private const val ACTION_SPEAK = "com.bqsqwad.ai.voice.SPEAK"
        private const val EXTRA_SPEECH = "com.bqsqwad.ai.voice.EXTRA_SPEECH"
        private const val LISTEN_RESTART_DELAY = 500L
        private const val MAX_CONTEXT_MESSAGES = 20

        private val _active = MutableStateFlow(false)
        val active: StateFlow<Boolean> = _active
        private val _listening = MutableStateFlow(false)
        val listeningState: StateFlow<Boolean> = _listening
        private val _speaking = MutableStateFlow(false)
        val speakingState: StateFlow<Boolean> = _speaking
        private val _rms = MutableStateFlow(0f)
        val rms: StateFlow<Float> = _rms
        private val _error = MutableStateFlow<String?>(null)
        val error: StateFlow<String?> = _error

        fun start(context: Context) {
            val intent = Intent(context, VoiceService::class.java).apply { action = ACTION_START }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
                else context.startService(intent)
            } catch (t: Throwable) {
                _error.value = t.message?.take(160) ?: "Unable to start Live Voice."
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, VoiceService::class.java).apply { action = ACTION_STOP }
            try { context.startService(intent) } catch (_: Exception) {
                try { context.stopService(Intent(context, VoiceService::class.java)) } catch (_: Exception) { }
            }
        }

        fun speak(context: Context, text: String) {
            val clean = text.trim()
            if (clean.isBlank()) return
            val intent = Intent(context, VoiceService::class.java).apply {
                action = ACTION_SPEAK
                putExtra(EXTRA_SPEECH, clean)
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
                else context.startService(intent)
            } catch (t: Throwable) {
                _error.value = t.message?.take(160) ?: "Unable to start voice output."
            }
        }
    }

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var textToSpeech: TextToSpeech? = null
    private var sessionJob: Job? = null
    private var restartJob: Job? = null
    private var audioManager: AudioManager? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private val sessionId = "voice_${UUID.randomUUID()}"
    private val conversation = mutableListOf<ChatMessage>()
    private var realtimeEngine: RealtimeVoiceEngine? = null
    private var stopping = false
    private var currentlyProcessing = false
    private var ttsReady = false
    private var pendingSpeech: String? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        audioManager = getSystemService(AUDIO_SERVICE) as AudioManager
        initializeTextToSpeech()
        realtimeEngine = RealtimeVoiceEngine(
            outputDirectory = File(cacheDir, "voice-turns"),
            onTurnReady = { file -> onVoiceTurnReady(file) },
            onLevel = { level -> _rms.value = level },
            onError = { message -> _error.value = message },
        )
        requestAudioFocus()
        _error.value = null
    }

    private fun initializeTextToSpeech() {
        try {
            textToSpeech = TextToSpeech(applicationContext, this)
            textToSpeech?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {
                    serviceScope.launch {
                        if (!stopping) {
                            _speaking.value = true
                            _listening.value = false
                            _rms.value = 0f
                        }
                    }
                }

                override fun onDone(utteranceId: String?) {
                    serviceScope.launch {
                        if (!stopping) {
                            _speaking.value = false
                            currentlyProcessing = false
                            requestAudioFocus()
                            scheduleListeningRestart()
                        }
                    }
                }

                override fun onError(utteranceId: String?) {
                    serviceScope.launch {
                        if (!stopping) {
                            _speaking.value = false
                            currentlyProcessing = false
                            _error.value = "Unable to speak the AI response."
                            requestAudioFocus()
                            scheduleListeningRestart()
                        }
                    }
                }
            })
        } catch (t: Throwable) {
            ttsReady = false
            _error.value = t.message?.take(160) ?: "Voice output is unavailable."
        }
    }

    override fun onInit(status: Int) {
        serviceScope.launch {
            if (status != TextToSpeech.SUCCESS) {
                ttsReady = false
                pendingSpeech = null
                _error.value = "Voice output is unavailable."
                currentlyProcessing = false
                scheduleListeningRestart()
                return@launch
            }
            val languageResult = textToSpeech?.setLanguage(Locale.getDefault())
            ttsReady = languageResult != TextToSpeech.LANG_MISSING_DATA &&
                languageResult != TextToSpeech.LANG_NOT_SUPPORTED
            if (!ttsReady) {
                pendingSpeech = null
                _error.value = "Voice output language is unavailable."
                currentlyProcessing = false
                scheduleListeningRestart()
                return@launch
            }
            textToSpeech?.setSpeechRate(1.0f)
            textToSpeech?.setPitch(1.0f)
            val queued = pendingSpeech
            pendingSpeech = null
            if (queued != null && !stopping) speakWithDeviceTts(queued)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopVoiceSession()
            return START_NOT_STICKY
        }
        try {
            startForeground(NOTIFICATION_ID, buildNotification())
        } catch (t: Throwable) {
            _error.value = t.message?.take(160) ?: "Unable to start Live Voice."
            stopSelf()
            return START_NOT_STICKY
        }
        stopping = false
        if (intent?.action == ACTION_SPEAK) {
            intent.getStringExtra(EXTRA_SPEECH)?.trim()?.takeIf { it.isNotBlank() }?.let(::speakResponse)
            return START_NOT_STICKY
        }
        _active.value = true
        _error.value = null
        if (textToSpeech == null) initializeTextToSpeech()
        requestAudioFocus()
        scheduleListeningRestart(150L)
        return START_NOT_STICKY
    }

    private fun startListening() {
        if (stopping || currentlyProcessing || _speaking.value || realtimeEngine == null) return
        try {
            if (realtimeEngine?.start() == true) {
                _listening.value = true
                _error.value = null
            }
        } catch (t: Throwable) {
            _listening.value = false
            _error.value = t.message?.take(160) ?: "Unable to start Live Voice capture."
            scheduleListeningRestart(900L)
        }
    }

    private fun onVoiceTurnReady(file: File) {
        if (stopping || currentlyProcessing) {
            file.delete()
            return
        }
        currentlyProcessing = true
        _listening.value = false
        _rms.value = 0f
        realtimeEngine?.stop()
        sessionJob?.cancel()
        sessionJob = serviceScope.launch(Dispatchers.IO) {
            try {
                val text = NativeTranscriptionClient.transcribe(file).trim()
                if (text.isBlank()) throw IllegalStateException("I couldn't hear any words. Please try again.")
                handleUserSpeech(text)
            } catch (t: Throwable) {
                currentlyProcessing = false
                if (!stopping) {
                    _error.value = t.message?.take(180) ?: "Voice transcription failed."
                    scheduleListeningRestart(900L)
                }
            } finally {
                file.delete()
            }
        }
    }

    private fun handleUserSpeech(text: String) {
        if (stopping || !currentlyProcessing) return
        _listening.value = false
        _speaking.value = false
        _rms.value = 0f
        _error.value = null

        if (NativeDeviceCommandGate.couldBeDeviceCommand(text)) {
            sessionJob?.cancel()
            sessionJob = serviceScope.launch(Dispatchers.IO) {
                val interpretation = try {
                    DeviceCommandClient.interpret(text)
                } catch (_: Throwable) {
                    null
                }
                if (interpretation?.type != null) {
                    val outcome = NativeDeviceCommandExecutor.execute(this@VoiceService, interpretation)
                    conversation.add(ChatMessage(UUID.randomUUID().toString(), "user", text))
                    conversation.add(ChatMessage(UUID.randomUUID().toString(), "assistant", outcome.message))
                    trimConversation()
                    if (!stopping) speakResponse(outcome.message) else currentlyProcessing = false
                } else {
                    runPrimaryVoiceTurn(text)
                }
            }
        } else {
            runPrimaryVoiceTurn(text)
        }
    }

    private fun runPrimaryVoiceTurn(text: String) {
        sessionJob?.cancel()
        val userMessage = ChatMessage(UUID.randomUUID().toString(), "user", text)
        conversation.add(userMessage)
        trimConversation()
        val requestMessages = conversation.takeLast(MAX_CONTEXT_MESSAGES).toList()
        sessionJob = serviceScope.launch(Dispatchers.IO) {
            try {
                val response = StringBuilder()
                Backend.streamChat(
                    chatId = sessionId,
                    messages = requestMessages,
                    deep = false,
                    mode = AiMode.LIVE_VOICE.id,
                ) { delta -> response.append(delta) }
                val finalText = response.toString().trim()
                if (finalText.isBlank()) {
                    conversation.remove(userMessage)
                    currentlyProcessing = false
                    _error.value = "The AI returned an empty response."
                    scheduleListeningRestart()
                    return@launch
                }
                conversation.add(ChatMessage(UUID.randomUUID().toString(), "assistant", finalText))
                trimConversation()
                if (!stopping) speakResponse(finalText) else currentlyProcessing = false
            } catch (t: Throwable) {
                conversation.remove(userMessage)
                currentlyProcessing = false
                if (!stopping) {
                    _error.value = t.message?.take(180) ?: "Voice request failed."
                    scheduleListeningRestart(900L)
                }
            }
        }
    }

    private fun trimConversation() {
        while (conversation.size > MAX_CONTEXT_MESSAGES) conversation.removeAt(0)
    }

    private fun speakResponse(text: String) {
        if (stopping || text.isBlank()) {
            currentlyProcessing = false
            return
        }
        serviceScope.launch {
            try {
                stopAiSpeechImmediately()
                if (!ttsReady) {
                    // The device voice is still starting up: hold the answer and let
                    // onInit speak it the moment the engine is ready.
                    pendingSpeech = text
                    if (textToSpeech == null) initializeTextToSpeech()
                    return@launch
                }
                speakWithDeviceTts(text)
            } catch (t: Throwable) {
                _speaking.value = false
                currentlyProcessing = false
                _error.value = t.message?.take(160) ?: "Unable to speak the AI response."
                scheduleListeningRestart()
            }
        }
    }

    private fun speakWithDeviceTts(text: String) {
        if (stopping || !ttsReady || text.isBlank()) return
        _speaking.value = true
        _listening.value = false
        _rms.value = 0f
        requestAudioFocus()
        val result = textToSpeech?.speak(
            text,
            TextToSpeech.QUEUE_FLUSH,
            null,
            "bq_${UUID.randomUUID()}",
        )
        if (result == TextToSpeech.ERROR) {
            _speaking.value = false
            currentlyProcessing = false
            _error.value = "Unable to speak the AI response."
            scheduleListeningRestart()
        }
    }

    private fun stopAiSpeechImmediately() {
        try { textToSpeech?.stop() } catch (_: Exception) { }
        _speaking.value = false
    }

    private fun scheduleListeningRestart(delayMillis: Long = LISTEN_RESTART_DELAY) {
        if (stopping || currentlyProcessing || !_active.value) return
        restartJob?.cancel()
        restartJob = serviceScope.launch {
            delay(delayMillis)
            if (!stopping && !currentlyProcessing && !_speaking.value && _active.value) startListening()
        }
    }

    private fun requestAudioFocus() {
        val manager = audioManager ?: return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusRequest?.let {
                    manager.requestAudioFocus(it)
                    return
                }
                audioFocusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ASSISTANT)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    )
                    .setAcceptsDelayedFocusGain(true)
                    .setOnAudioFocusChangeListener { change ->
                        if (change == AudioManager.AUDIOFOCUS_LOSS) stopAiSpeechImmediately()
                    }
                    .build()
                audioFocusRequest?.let(manager::requestAudioFocus)
            } else {
                @Suppress("DEPRECATION")
                manager.requestAudioFocus(
                    { change -> if (change == AudioManager.AUDIOFOCUS_LOSS) stopAiSpeechImmediately() },
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK,
                )
            }
        } catch (_: Throwable) { }
    }

    private fun abandonAudioFocus() {
        val manager = audioManager ?: return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusRequest?.let(manager::abandonAudioFocusRequest)
            }
        } catch (_: Exception) { }
    }

    private fun stopVoiceSession() {
        stopping = true
        restartJob?.cancel()
        sessionJob?.cancel()
        restartJob = null
        sessionJob = null
        realtimeEngine?.stop()
        stopAiSpeechImmediately()
        try { textToSpeech?.stop() } catch (_: Exception) { }
        pendingSpeech = null
        conversation.clear()
        _active.value = false
        _listening.value = false
        _speaking.value = false
        _rms.value = 0f
        _error.value = null
        currentlyProcessing = false
        abandonAudioFocus()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE)
        else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        stopSelf()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "BQ Sqwad AI Live Voice",
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = "Keeps BQ Sqwad AI Live Voice active."
                setShowBadge(false)
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun buildNotification(): Notification = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_launcher_foreground)
        .setContentTitle("BQ Sqwad AI")
        .setContentText("Live Voice conversation is active")
        .setOngoing(true)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .setPriority(NotificationCompat.PRIORITY_LOW)
        .build()

    override fun onDestroy() {
        stopping = true
        restartJob?.cancel()
        sessionJob?.cancel()
        realtimeEngine?.stop()
        realtimeEngine = null
        stopAiSpeechImmediately()
        try { textToSpeech?.shutdown() } catch (_: Exception) { }
        textToSpeech = null
        abandonAudioFocus()
        conversation.clear()
        pendingSpeech = null
        _active.value = false
        _listening.value = false
        _speaking.value = false
        _rms.value = 0f
        _error.value = null
        currentlyProcessing = false
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
