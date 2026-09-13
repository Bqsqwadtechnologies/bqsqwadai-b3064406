package com.bqsqwad.ai.ui

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.KeyboardVoice
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.bqsqwad.ai.Backend
import com.bqsqwad.ai.ChatViewModel
import com.bqsqwad.ai.ChatMessage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.util.Locale

private enum class VoiceUiState {
    IDLE,
    RECORDING,
    PROCESSING,
    PLAYING,
    ERROR,
}

@Composable
fun VoiceScreen(
    model: ChatViewModel,
    onBack: () -> Unit,
) {
    val context = androidx.compose.ui.platform.LocalContext.current

    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var player by remember { mutableStateOf<MediaPlayer?>(null) }

    var recordingFile by remember { mutableStateOf<File?>(null) }
    var audioFileBeingPlayed by remember { mutableStateOf<File?>(null) }

    var uiState by remember { mutableStateOf(VoiceUiState.IDLE) }
    var statusText by remember {
        mutableStateOf("Tap the microphone to start talking")
    }

    var errorText by remember { mutableStateOf<String?>(null) }
    var transcript by remember { mutableStateOf("") }
    var lastResponse by remember { mutableStateOf("") }

    var recordingStartedAt by remember { mutableLongStateOf(0L) }
    var elapsedSeconds by remember { mutableLongStateOf(0L) }

    var permissionGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO,
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        permissionGranted = granted

        if (!granted) {
            uiState = VoiceUiState.ERROR
            errorText = "Microphone permission is required to use AI Live Voice."
            statusText = "Microphone permission required"
        } else {
            errorText = null
            uiState = VoiceUiState.IDLE
            statusText = "Tap the microphone to start talking"
        }
    }

    /*
     * Keep the recording timer accurate while recording.
     */
    LaunchedEffect(uiState, recordingStartedAt) {
        if (uiState != VoiceUiState.RECORDING) return@LaunchedEffect

        while (uiState == VoiceUiState.RECORDING) {
            elapsedSeconds =
                ((SystemClock.elapsedRealtime() - recordingStartedAt) / 1000L)
                    .coerceAtLeast(0L)

            delay(250L)
        }
    }

    /*
     * Release microphone/audio resources when this screen leaves composition.
     */
    DisposableEffect(Unit) {
        onDispose {
            try {
                recorder?.apply {
                    try {
                        stop()
                    } catch (_: Exception) {
                    }

                    try {
                        reset()
                    } catch (_: Exception) {
                    }

                    try {
                        release()
                    } catch (_: Exception) {
                    }
                }
            } catch (_: Exception) {
            }

            recorder = null

            try {
                player?.stop()
            } catch (_: Exception) {
            }

            try {
                player?.release()
            } catch (_: Exception) {
            }

            player = null

            recordingFile?.delete()
        }
    }

    val infiniteTransition = rememberInfiniteTransition(
        label = "voice_pulse",
    )

    val pulse by infiniteTransition.animateFloat(
        initialValue = 0.92f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(
            animation = tween(900),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "voice_pulse_scale",
    )

    val backgroundBrush = Brush.verticalGradient(
        colors = listOf(
            Color(0xFF020711),
            Color(0xFF07172A),
            Color(0xFF020711),
        )
    )

    fun stopPlayer() {
        try {
            player?.stop()
        } catch (_: Exception) {
        }

        try {
            player?.release()
        } catch (_: Exception) {
        }

        player = null
        audioFileBeingPlayed = null

        if (uiState == VoiceUiState.PLAYING) {
            uiState = VoiceUiState.IDLE
            statusText = "Tap the microphone to start talking"
        }
    }

    fun startRecording() {
        if (uiState == VoiceUiState.PROCESSING ||
            uiState == VoiceUiState.PLAYING
        ) {
            return
        }

        if (!permissionGranted) {
            permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            return
        }

        errorText = null
        transcript = ""
        lastResponse = ""
        elapsedSeconds = 0L

        val file = File(
            context.cacheDir,
            "bq_voice_${System.currentTimeMillis()}.m4a",
        )

        try {
            recorder?.release()

            val newRecorder =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    MediaRecorder(context)
                } else {
                    @Suppress("DEPRECATION")
                    MediaRecorder()
                }

            newRecorder.apply {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioEncodingBitRate(128_000)
                setAudioSamplingRate(44_100)
                setOutputFile(file.absolutePath)
                prepare()
                start()
            }

            recorder = newRecorder
            recordingFile = file
            recordingStartedAt = SystemClock.elapsedRealtime()
            uiState = VoiceUiState.RECORDING
            statusText = "Listening…"
        } catch (e: Exception) {
            try {
                recorder?.release()
            } catch (_: Exception) {
            }

            recorder = null
            file.delete()

            uiState = VoiceUiState.ERROR
            errorText = "Could not start the microphone. Please try again."
            statusText = "Microphone unavailable"
        }
    }

    fun finishRecording() {
        if (uiState != VoiceUiState.RECORDING) return

        val file = recordingFile

        uiState = VoiceUiState.PROCESSING
        statusText = "Understanding your voice…"

        try {
            recorder?.stop()
        } catch (_: Exception) {
            /*
             * A very short recording can cause MediaRecorder.stop()
             * to fail. We handle that below instead of crashing.
         */
        }

        try {
            recorder?.reset()
        } catch (_: Exception) {
        }

        try {
            recorder?.release()
        } catch (_: Exception) {
        }

        recorder = null
        recordingFile = null

        if (file == null || !file.exists() || file.length() < 1024L) {
            uiState = VoiceUiState.ERROR
            errorText = "The recording was too short. Please try again."
            statusText = "Nothing to transcribe"
            file?.delete()
            return
        }

        /*
         * Real transcription → real ChatViewModel/backend → real TTS.
         */
        kotlinx.coroutines.CoroutineScope(
            kotlinx.coroutines.Dispatchers.Main.immediate
        ).launch {
            try {
                val text = Backend.transcribe(file).trim()

                file.delete()

                if (text.isBlank()) {
                    uiState = VoiceUiState.ERROR
                    errorText = "I couldn't understand that. Please try again."
                    statusText = "No speech detected"
                    return@launch
                }

                transcript = text
                statusText = "Thinking…"

                /*
                 * Capture the current message count so we can identify
                 * the newly generated assistant response.
                 */
                val beforeCount = model.messages.size

                model.send(text)

                /*
                 * Wait for ChatViewModel streaming to finish.
                 */
                var waited = 0L

                while (model.streaming.value && waited < 120_000L) {
                    delay(250L)
                    waited += 250L
                }

                if (model.streaming.value) {
                    uiState = VoiceUiState.ERROR
                    errorText =
                        "The response is taking too long. You can return to chat and continue there."
                    statusText = "Response still processing"
                    return@launch
                }

                /*
                 * Find the newest assistant response.
                 */
                val response =
                    model.messages
                        .drop(beforeCount)
                        .lastOrNull { it.role == "assistant" }
                        ?.text
                        ?.trim()
                        .orEmpty()

                if (response.isBlank()) {
                    uiState = VoiceUiState.ERROR
                    errorText =
                        model.error.value
                            ?: "No AI response came back. Please try again."
                    statusText = "No response"
                    return@launch
                }

                lastResponse = response
                statusText = "Speaking…"

                val speechFile = Backend.speak(
                    response,
                    "en",
                )

                if (speechFile == null || !speechFile.exists()) {
                    uiState = VoiceUiState.IDLE
                    statusText = "Response ready"
                    return@launch
                }

                audioFileBeingPlayed = speechFile
                uiState = VoiceUiState.PLAYING

                playAudio(
                    file = speechFile,
                    onPlayerCreated = { createdPlayer ->
                        player = createdPlayer
                    },
                    onComplete = {
                        try {
                            player?.release()
                        } catch (_: Exception) {
                        }

                        player = null
                        audioFileBeingPlayed = null
                        uiState = VoiceUiState.IDLE
                        statusText = "Tap the microphone to start talking"
                    },
                    onError = {
                        try {
                            player?.release()
                        } catch (_: Exception) {
                        }

                        player = null
                        audioFileBeingPlayed = null

                        uiState = VoiceUiState.ERROR
                        errorText = "I couldn't play the voice response."
                        statusText = "Audio playback failed"
                    },
                )
            } catch (e: Exception) {
                file.delete()

                uiState = VoiceUiState.ERROR
                errorText =
                    e.message?.takeIf { it.isNotBlank() }
                        ?: "Voice processing failed. Please try again."
                statusText = "Something went wrong"
            }
        }
    }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Color(0xFF020711),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(backgroundBrush)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {

                /*
                 * Top bar.
                 */
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(
                        onClick = {
                            stopPlayer()

                            try {
                                recorder?.stop()
                            } catch (_: Exception) {
                            }

                            try {
                                recorder?.release()
                            } catch (_: Exception) {
                            }

                            recorder = null
                            recordingFile?.delete()
                            recordingFile = null

                            onBack()
                        }
                    ) {
                        Icon(
                            imageVector = Icons.Default.ArrowBack,
                            contentDescription = "Back",
                            tint = Color.White,
                        )
                    }

                    Column(
                        modifier = Modifier.weight(1f),
                    ) {
                        Text(
                            text = "AI Live Voice",
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 19.sp,
                        )

                        Text(
                            text = "BQ Sqwad AI",
                            color = Color(0xFF8EA5BB),
                            fontSize = 12.sp,
                        )
                    }

                    Icon(
                        imageVector = Icons.Default.GraphicEq,
                        contentDescription = null,
                        tint = Color(0xFF42A5F5),
                        modifier = Modifier.size(26.dp),
                    )
                }

                Spacer(Modifier.height(28.dp))

                /*
                 * Voice status.
                 */
                Text(
                    text = statusText,
                    color = Color.White,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.Center,
                )

                Spacer(Modifier.height(8.dp))

                Text(
                    text = when (uiState) {
                        VoiceUiState.RECORDING ->
                            formatVoiceTime(elapsedSeconds)

                        VoiceUiState.PROCESSING ->
                            "Transcribing and generating your answer"

                        VoiceUiState.PLAYING ->
                            "AI is speaking"

                        VoiceUiState.ERROR ->
                            "Please try again"

                        VoiceUiState.IDLE ->
                            "Speak naturally — BQ Sqwad AI will respond"
                    },
                    color = Color(0xFF8FA4B8),
                    fontSize = 13.sp,
                    textAlign = TextAlign.Center,
                )

                Spacer(Modifier.height(38.dp))

                /*
                 * Main voice orb.
                 */
                Box(
                    modifier = Modifier
                        .size(
                            when (uiState) {
                                VoiceUiState.RECORDING -> 220.dp
                                VoiceUiState.PROCESSING -> 205.dp
                                VoiceUiState.PLAYING -> 215.dp
                                else -> 190.dp
                            }
                        )
                        .alpha(
                            if (uiState == VoiceUiState.PROCESSING) {
                                0.78f
                            } else {
                                1f
                            }
                        )
                        .clip(CircleShape)
                        .background(
                            Brush.radialGradient(
                                colors = listOf(
                                    Color(0xFF1976D2),
                                    Color(0xFF0D47A1),
                                    Color(0xFF061A31),
                                )
                            )
                        )
                        .border(
                            width = 2.dp,
                            color = when (uiState) {
                                VoiceUiState.RECORDING ->
                                    Color(0xFF64B5F6)

                                VoiceUiState.PLAYING ->
                                    Color(0xFF81D4FA)

                                else ->
                                    Color(0xFF1E5B91)
                            },
                            shape = CircleShape,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .size(
                                if (uiState == VoiceUiState.RECORDING) {
                                    145.dp * pulse
                                } else {
                                    132.dp
                                }
                            )
                            .clip(CircleShape)
                            .background(Color(0xFF0A2747)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = when (uiState) {
                                VoiceUiState.PLAYING ->
                                    Icons.Default.VolumeUp

                                VoiceUiState.RECORDING ->
                                    Icons.Default.KeyboardVoice

                                else ->
                                    Icons.Default.GraphicEq
                            },
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(58.dp),
                        )
                    }
                }

                Spacer(Modifier.height(30.dp))

                /*
                 * Recording/playback controls.
                 */
                when (uiState) {

                    VoiceUiState.RECORDING -> {
                        Button(
                            onClick = {
                                finishRecording()
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(56.dp),
                            shape = RoundedCornerShape(17.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color(0xFFB3261E),
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Default.Stop,
                                contentDescription = null,
                            )

                            Spacer(Modifier.width(9.dp))

                            Text(
                                text = "Stop & Ask AI",
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }

                    VoiceUiState.PROCESSING -> {
                        Surface(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(56.dp),
                            shape = RoundedCornerShape(17.dp),
                            color = Color(0xFF102B46),
                        ) {
                            Row(
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(22.dp),
                                    strokeWidth = 2.dp,
                                    color = Color(0xFF64B5F6),
                                )

                                Spacer(Modifier.width(12.dp))

                                Text(
                                    text = "Processing your voice…",
                                    color = Color.White,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }

                    VoiceUiState.PLAYING -> {
                        OutlinedButton(
                            onClick = {
                                stopPlayer()
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(56.dp),
                            shape = RoundedCornerShape(17.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Default.Pause,
                                contentDescription = null,
                            )

                            Spacer(Modifier.width(9.dp))

                            Text(
                                text = "Stop Speaking",
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }

                    else -> {
                        Button(
                            onClick = {
                                startRecording()
                            },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(58.dp),
                            shape = RoundedCornerShape(18.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color(0xFF1565C0),
                            ),
                        ) {
                            Icon(
                                imageVector = Icons.Default.KeyboardVoice,
                                contentDescription = null,
                            )

                            Spacer(Modifier.width(10.dp))

                            Text(
                                text = if (uiState == VoiceUiState.ERROR) {
                                    "Try Again"
                                } else {
                                    "Start Talking"
                                },
                                fontWeight = FontWeight.Bold,
                                fontSize = 16.sp,
                            )
                        }
                    }
                }

                Spacer(Modifier.height(22.dp))

                /*
                 * Transcript card.
                 */
                if (transcript.isNotBlank()) {
                    VoiceTextCard(
                        title = "You said",
                        text = transcript,
                    )

                    Spacer(Modifier.height(12.dp))
                }

                /*
                 * AI response card.
                 */
                if (lastResponse.isNotBlank()) {
                    VoiceTextCard(
                        title = "BQ Sqwad AI",
                        text = lastResponse,
                    )
                }

                errorText?.let { error ->
                    Spacer(Modifier.height(12.dp))

                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(15.dp),
                        color = Color(0xFF301518),
                    ) {
                        Text(
                            text = error,
                            modifier = Modifier.padding(15.dp),
                            color = Color(0xFFFFB4AB),
                            style = MaterialTheme.typography.bodySmall,
                            textAlign = TextAlign.Center,
                        )
                    }
                }

                Spacer(Modifier.weight(1f))

                Text(
                    text = "Voice conversations use your BQ Sqwad AI account and existing AI backend.",
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 18.dp),
                    textAlign = TextAlign.Center,
                    color = Color(0xFF526A80),
                    fontSize = 11.sp,
                )
            }
        }
    }
}

@Composable
private fun VoiceTextCard(
    title: String,
    text: String,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(17.dp),
        color = Color(0xFF081727),
    ) {
        Column(
            modifier = Modifier.padding(15.dp),
        ) {
            Text(
                text = title,
                color = Color(0xFF64B5F6),
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp,
            )

            Spacer(Modifier.height(7.dp))

            Text(
                text = text,
                color = Color(0xFFE4EDF5),
                fontSize = 14.sp,
                lineHeight = 20.sp,
            )
        }
    }
}

private fun formatVoiceTime(seconds: Long): String {
    val minutes = seconds / 60
    val remaining = seconds % 60

    return String.format(
        Locale.US,
        "%02d:%02d",
        minutes,
        remaining,
    )
}

private fun playAudio(
    file: File,
    onPlayerCreated: (MediaPlayer) -> Unit,
    onComplete: () -> Unit,
    onError: () -> Unit,
) {
    try {
        val mediaPlayer = MediaPlayer()

        mediaPlayer.setDataSource(file.absolutePath)

        mediaPlayer.setOnPreparedListener { player ->
            onPlayerCreated(player)
            player.start()
        }

        mediaPlayer.setOnCompletionListener {
            file.delete()
            onComplete()
        }

        mediaPlayer.setOnErrorListener { _, _, _ ->
            file.delete()

            try {
                mediaPlayer.release()
            } catch (_: Exception) {
            }

            onError()
            true
        }

        mediaPlayer.prepareAsync()
    } catch (_: Exception) {
        file.delete()
        onError()
    }
}
