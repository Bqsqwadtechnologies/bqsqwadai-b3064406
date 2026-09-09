package com.bqsqwad.ai.ui

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.speech.tts.TextToSpeech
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
 * Voice. Hold the button, speak, let go: the words are transcribed by the BQ
 * Sqwad AI backend, answered by the same assistant as the chat screen, and read
 * back out loud. The conversation is the same one the chat screen shows.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VoiceScreen(model: ChatViewModel, onBack: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var granted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    val askPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted = it }

    LaunchedEffect(Unit) { if (!granted) askPermission.launch(Manifest.permission.RECORD_AUDIO) }

    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var recording by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Tap the microphone and speak.") }
    var heard by remember { mutableStateOf("") }

    val tts = remember {
        var engine: TextToSpeech? = null
        engine = TextToSpeech(context) { engine?.language = Locale.getDefault() }
        engine
    }
    val player = remember { MediaPlayer() }
    DisposableEffect(Unit) {
        onDispose {
            runCatching { recorder?.release() }
            runCatching { player.release() }
            runCatching { tts.shutdown() }
        }
    }

    val lastAssistant = model.messages.lastOrNull { it.role == "assistant" }?.text.orEmpty()
    var spoken by remember { mutableStateOf("") }
    LaunchedEffect(lastAssistant, model.streaming.value) {
        if (!model.streaming.value && lastAssistant.isNotBlank() && lastAssistant != spoken) {
            spoken = lastAssistant
            status = "Speaking the answer."
            val file = File(context.cacheDir, "reply_${System.currentTimeMillis()}.mp3")
            val ok = runCatching { Backend.speak(lastAssistant, file) }.getOrDefault(false)
            if (ok) {
                runCatching {
                    player.reset()
                    player.setDataSource(file.absolutePath)
                    player.prepare()
                    player.start()
                }.onFailure { tts.speak(lastAssistant, TextToSpeech.QUEUE_FLUSH, null, null) }
            } else {
                tts.speak(lastAssistant, TextToSpeech.QUEUE_FLUSH, null, null)
            }
            status = "Tap the microphone and speak."
        }
    }

    fun startRecording() {
        if (!granted) {
            askPermission.launch(Manifest.permission.RECORD_AUDIO)
            return
        }
        // A new answer interrupts the old one straight away (barge-in).
        runCatching { if (player.isPlaying) player.stop() }
        runCatching { tts.stop() }

        val file = File(context.cacheDir, "speech_${System.currentTimeMillis()}.m4a")
        val created = @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) MediaRecorder(context) else MediaRecorder()
        runCatching {
            created.setAudioSource(MediaRecorder.AudioSource.MIC)
            created.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            created.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            created.setAudioEncodingBitRate(96_000)
            created.setAudioSamplingRate(44_100)
            created.setOutputFile(file.absolutePath)
            created.prepare()
            created.start()
        }.onFailure {
            status = "The microphone is not available right now."
            runCatching { created.release() }
            return
        }
        recorder = created
        recording = true
        status = "Listening… tap again when you are done."
        recordingFile = file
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
            if (lastAssistant.isNotBlank()) {
                Text(
                    lastAssistant,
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

/** The file currently being recorded, kept outside composition on purpose. */
private var recordingFile: File? = null
