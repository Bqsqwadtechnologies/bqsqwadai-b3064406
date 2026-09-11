package com.bqsqwad.ai.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.bqsqwad.ai.Backend
import com.bqsqwad.ai.ChatViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.Locale

/**
 * Voice.
 *
 * The screen opens IDLE: the microphone is ready and nothing is spoken. It never
 * reads out an answer that already existed in the conversation — opening,
 * leaving and re-entering Voice makes no sound at all. Speech happens only for a
 * reply to a turn the user just spoke on this screen (`awaitingReply`), so no
 * lifecycle event, recomposition or restored chat state can trigger audio.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VoiceScreen(model: ChatViewModel, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    // Some devices (TVs, a few tablets, emulators) have no microphone at all.
    // Voice then explains itself instead of failing when the button is pressed.
    val hasMicrophone = remember {
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_MICROPHONE)
    }

    var granted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    val askPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted = it }

    LaunchedEffect(hasMicrophone) {
        if (hasMicrophone && !granted) askPermission.launch(Manifest.permission.RECORD_AUDIO)
    }

    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var recordingFile by remember { mutableStateOf<File?>(null) }
    var recording by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Tap the microphone and speak.") }
    var heard by remember { mutableStateOf("") }

    /** Only a reply the user asked for on THIS screen is ever spoken. */
    var awaitingReply by remember { mutableStateOf(false) }
    var reply by remember { mutableStateOf("") }

    val player = remember { MediaPlayer() }
    val audioManager = remember {
        context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    }
    // The plain phone voice is created ONLY if the BQ Sqwad AI voice genuinely
    // fails, so the two can never read the same answer at the same time.
    var fallback by remember { mutableStateOf<TextToSpeech?>(null) }
    var speaking by remember { mutableStateOf(false) }

    fun releaseFocus() {
        @Suppress("DEPRECATION")
        runCatching { audioManager.abandonAudioFocus(null) }
    }

    fun takeFocus() {
        @Suppress("DEPRECATION")
        runCatching {
            audioManager.requestAudioFocus(
                null,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT,
            )
        }
    }

    fun stopSpeaking() {
        runCatching { if (player.isPlaying) player.stop() }
        runCatching { fallback?.stop() }
        speaking = false
        releaseFocus()
    }

    DisposableEffect(Unit) {
        onDispose {
            // Leaving Voice stops any audio immediately; nothing is left queued to
            // resume the next time the screen is opened.
            runCatching { recorder?.release() }
            runCatching { if (player.isPlaying) player.stop() }
            runCatching { player.release() }
            runCatching { fallback?.stop() }
            runCatching { fallback?.shutdown() }
            releaseFocus()
        }
    }

    val streaming = model.streaming.value

    /**
     * Plays one answer, once. The BQ Sqwad AI voice is always tried first and is
     * allowed to finish; the plain phone voice speaks only when that request
     * genuinely fails, never alongside it.
     */
    suspend fun speakOnce(text: String) {
        if (speaking) return
        speaking = true
        takeFocus()
        val file = File(context.cacheDir, "reply_${System.currentTimeMillis()}.mp3")
        val ok = runCatching { withContext(Dispatchers.IO) { Backend.speak(text, file) } }
            .getOrDefault(false)
        val played = ok && runCatching {
            player.reset()
            player.setDataSource(file.absolutePath)
            player.setOnCompletionListener {
                speaking = false
                releaseFocus()
                runCatching { file.delete() }
            }
            player.prepare()
            player.start()
        }.isSuccess
        if (played) return
        runCatching { file.delete() }
        val engine = fallback ?: TextToSpeech(context) { }.also {
            it.language = Locale.getDefault()
            fallback = it
        }
        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) = Unit
            override fun onDone(utteranceId: String?) {
                speaking = false
                releaseFocus()
            }

            @Deprecated("Required by the platform")
            override fun onError(utteranceId: String?) {
                speaking = false
                releaseFocus()
            }
        })
        engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "bq-reply")
    }

    // Speaks ONLY when a turn started here has finished streaming. Playback runs in
    // the screen's own scope, so a later state change cannot cut the answer off
    // half-way and drop it onto the plain phone voice.
    LaunchedEffect(awaitingReply, streaming) {
        if (!awaitingReply || streaming) return@LaunchedEffect
        val answer = model.messages.lastOrNull { it.role == "assistant" }?.text.orEmpty()
        if (answer.isBlank()) return@LaunchedEffect
        awaitingReply = false
        reply = answer
        status = "Speaking the answer."
        scope.launch {
            speakOnce(answer)
            status = "Tap the microphone and speak."
        }
    }

    fun startRecording() {
        if (!granted) {
            askPermission.launch(Manifest.permission.RECORD_AUDIO)
            return
        }
        // Speaking again interrupts the current answer straight away (barge-in).
        stopSpeaking()

        val file = File(context.cacheDir, "speech_${System.currentTimeMillis()}.m4a")
        @Suppress("DEPRECATION")
        val created = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            MediaRecorder(context)
        } else {
            MediaRecorder()
        }
        val prepared = runCatching {
            created.setAudioSource(MediaRecorder.AudioSource.MIC)
            created.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            created.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            created.setAudioEncodingBitRate(96_000)
            created.setAudioSamplingRate(44_100)
            created.setOutputFile(file.absolutePath)
            created.prepare()
            created.start()
        }.isSuccess
        if (!prepared) {
            status = "The microphone is not available right now."
            runCatching { created.release() }
            return
        }
        recorder = created
        recordingFile = file
        recording = true
        status = "Listening… tap again when you are done."
    }

    fun stopRecording() {
        val active = recorder ?: return
        recording = false
        runCatching {
            active.stop()
            active.release()
        }
        recorder = null
        val file = recordingFile ?: return
        recordingFile = null
        status = "Working out what you said…"
        scope.launch {
            val text = runCatching { withContext(Dispatchers.IO) { Backend.transcribe(file) } }
                .getOrElse {
                    status = it.message ?: "Could not hear that. Please try again."
                    return@launch
                }
            runCatching { file.delete() }
            if (text.isBlank()) {
                status = "Nothing was heard. Please try again."
                return@launch
            }
            heard = text
            status = "Thinking…"
            // From here — and only from here — the answer may be spoken.
            awaitingReply = true
            model.send(text)
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = { Text("Voice", fontWeight = FontWeight.Bold) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    titleContentColor = MaterialTheme.colorScheme.onBackground,
                ),
            )
        },
    ) { padding ->
        Column(
            Modifier.padding(padding).fillMaxSize().padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            if (heard.isNotBlank()) {
                Text("You said", color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(heard, textAlign = TextAlign.Center, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(20.dp))
            }
            if (reply.isNotBlank()) {
                Text(
                    reply,
                    textAlign = TextAlign.Center,
                    color = MaterialTheme.colorScheme.onBackground,
                )
                Spacer(Modifier.height(28.dp))
            }

            FilledIconButton(
                onClick = { if (recording) stopRecording() else startRecording() },
                modifier = Modifier.size(96.dp),
            ) {
                Icon(
                    if (recording) Icons.Filled.Stop else Icons.Filled.Mic,
                    contentDescription = if (recording) "Stop" else "Start speaking",
                    modifier = Modifier.size(40.dp),
                )
            }
            Spacer(Modifier.height(16.dp))
            Text(
                status,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            model.error.value?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
            }
        }
    }
}
