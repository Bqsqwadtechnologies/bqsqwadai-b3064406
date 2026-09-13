package com.bqsqwad.ai.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import com.bqsqwad.ai.ChatViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

@Composable
fun VoiceScreen(
    model: ChatViewModel = viewModel(),
    onBack: () -> Unit,
) {
    val context = LocalContext.current

    var recording by remember { mutableStateOf(false) }
    var processing by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Tap the microphone to speak") }
    var transcript by remember { mutableStateOf("") }
    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var audioFile by remember { mutableStateOf<File?>(null) }

    val permissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            if (granted) {
                startVoiceRecording(
                    context = context,
                    onRecorderReady = { recorder = it },
                    onFileReady = { audioFile = it },
                    onRecordingChanged = { recording = it },
                    onStatusChanged = { status = it },
                )
            } else {
                status = "Microphone permission is required for voice chat"
            }
        }

    DisposableEffect(Unit) {
        onDispose {
            runCatching {
                recorder?.stop()
            }
            runCatching {
                recorder?.release()
            }
            recorder = null
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Column(
            modifier = Modifier.fillMaxSize(),
        ) {

            // Top bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = onBack) {
                    Icon(
                        Icons.Filled.ArrowBack,
                        contentDescription = "Back",
                    )
                }

                Column(
                    modifier = Modifier.weight(1f),
                ) {
                    Text(
                        "AI Live Voice",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                    )

                    Text(
                        "Talk naturally with BQ Sqwad AI",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                Surface(
                    shape = RoundedCornerShape(50.dp),
                    color = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
                ) {
                    Row(
                        modifier = Modifier.padding(
                            horizontal = 12.dp,
                            vertical = 7.dp,
                        ),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            Icons.Filled.GraphicEq,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = MaterialTheme.colorScheme.primary,
                        )

                        Spacer(Modifier.size(5.dp))

                        Text(
                            "LIVE",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                }
            }

            // Main robot / voice visual
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .weight(1f),
                contentAlignment = Alignment.Center,
            ) {
                VoiceRobotVisual(
                    active = recording || processing,
                )
            }

            // Conversation status
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(
                        alpha = 0.45f
                    ),
                ),
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            if (recording) Icons.Filled.Mic
                            else Icons.Filled.VolumeUp,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                        )

                        Spacer(Modifier.size(10.dp))

                        Text(
                            status,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }

                    AnimatedVisibility(transcript.isNotBlank()) {
                        Column {
                            Spacer(Modifier.height(12.dp))

                            Text(
                                transcript,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                lineHeight = 20.sp,
                            )
                        }
                    }
                }
            }

            Spacer(Modifier.height(18.dp))

            // Microphone
            Box(
                modifier = Modifier.fillMaxWidth(),
                contentAlignment = Alignment.Center,
            ) {
                VoiceButton(
                    recording = recording,
                    processing = processing,
                    onClick = {
                        if (processing) return@VoiceButton

                        if (recording) {
                            stopVoiceRecording(
                                recorder = recorder,
                                onFinished = {
                                    recorder = null
                                    recording = false
                                    processing = true
                                    status = "Understanding your voice…"
                                },
                            )

                            val file = audioFile

                            if (file != null) {
                                processVoiceFile(
                                    file = file,
                                    model = model,
                                    context = context,
                                    onTranscript = {
                                        transcript = it
                                    },
                                    onStatus = {
                                        status = it
                                    },
                                    onFinished = {
                                        processing = false
                                    },
                                )
                            }
                        } else {
                            if (
                                ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.RECORD_AUDIO
                                ) == PackageManager.PERMISSION_GRANTED
                            ) {
                                startVoiceRecording(
                                    context = context,
                                    onRecorderReady = { recorder = it },
                                    onFileReady = { audioFile = it },
                                    onRecordingChanged = { recording = it },
                                    onStatusChanged = { status = it },
                                )
                            } else {
                                permissionLauncher.launch(
                                    Manifest.permission.RECORD_AUDIO
                                )
                            }
                        }
                    },
                )
            }

            Spacer(Modifier.height(8.dp))

            Text(
                if (recording)
                    "Tap again when you are finished"
                else
                    "Your voice is sent securely to BQ Sqwad AI",
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp),
                textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            Spacer(Modifier.height(18.dp))
        }
    }
}

@Composable
private fun VoiceRobotVisual(
    active: Boolean,
) {
    val transition = rememberInfiniteTransition(label = "voice")

    val pulse by transition.animateFloat(
        initialValue = 0.92f,
        targetValue = if (active) 1.12f else 1.02f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = if (active) 650 else 1600
            ),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "pulse",
    )

    Box(
        modifier = Modifier
            .size(250.dp)
            .scale(pulse),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(
            modifier = Modifier.fillMaxSize(),
        ) {
            val center = this.center

            drawCircle(
                color = Color(0xFF1976D2).copy(alpha = 0.08f),
                radius = size.minDimension * 0.48f,
            )

            drawCircle(
                color = Color(0xFF1976D2).copy(alpha = 0.14f),
                radius = size.minDimension * 0.38f,
                style = Stroke(width = 3.dp.toPx()),
            )

            drawCircle(
                color = Color(0xFF1976D2).copy(alpha = 0.22f),
                radius = size.minDimension * 0.27f,
                style = Stroke(width = 2.dp.toPx()),
            )

            drawCircle(
                color = Color(0xFF1976D2).copy(alpha = 0.8f),
                radius = size.minDimension * 0.17f,
            )

            drawCircle(
                color = Color.White,
                radius = size.minDimension * 0.055f,
                center = center.copy(
                    x = center.x - size.minDimension * 0.055f
                ),
            )

            drawCircle(
                color = Color.White,
                radius = size.minDimension * 0.055f,
                center = center.copy(
                    x = center.x + size.minDimension * 0.055f
                ),
            )
        }
    }
}

@Composable
private fun VoiceButton(
    recording: Boolean,
    processing: Boolean,
    onClick: () -> Unit,
) {
    val transition = rememberInfiniteTransition(label = "recording")

    val scale by transition.animateFloat(
        initialValue = 1f,
        targetValue = if (recording) 1.08f else 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(700),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "recordScale",
    )

    Box(
        modifier = Modifier
            .size(92.dp)
            .scale(scale),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            modifier = Modifier.size(92.dp),
            shape = CircleShape,
            color = if (recording)
                MaterialTheme.colorScheme.error.copy(alpha = 0.14f)
            else
                MaterialTheme.colorScheme.primary.copy(alpha = 0.14f),
        ) {}

        Button(
            onClick = onClick,
            enabled = !processing,
            modifier = Modifier.size(70.dp),
            shape = CircleShape,
            contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
        ) {
            Icon(
                imageVector = when {
                    processing -> Icons.Filled.GraphicEq
                    recording -> Icons.Filled.Stop
                    else -> Icons.Filled.Mic
                },
                contentDescription = if (recording) "Stop recording" else "Start recording",
                modifier = Modifier.size(30.dp),
            )
        }
    }
}

private fun startVoiceRecording(
    context: Context,
    onRecorderReady: (MediaRecorder) -> Unit,
    onFileReady: (File) -> Unit,
    onRecordingChanged: (Boolean) -> Unit,
    onStatusChanged: (String) -> Unit,
) {
    try {
        val output = File.createTempFile(
            "bq_voice_",
            ".m4a",
            context.cacheDir,
        )

        val recorder = MediaRecorder(context).apply {
            setAudioSource(MediaRecorder.AudioSource.MIC)
            setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            setAudioEncodingBitRate(128000)
            setAudioSamplingRate(44100)
            setOutputFile(output.absolutePath)
            prepare()
            start()
        }

        onFileReady(output)
        onRecorderReady(recorder)
        onRecordingChanged(true)
        onStatusChanged("Listening… speak naturally")
    } catch (e: Exception) {
        onStatusChanged(
            e.message ?: "Could not start the microphone"
        )
        onRecordingChanged(false)
    }
}

private fun stopVoiceRecording(
    recorder: MediaRecorder?,
    onFinished: () -> Unit,
) {
    try {
        recorder?.stop()
    } catch (_: Exception) {
    }

    try {
        recorder?.release()
    } catch (_: Exception) {
    }

    onFinished()
}

private fun processVoiceFile(
    file: File,
    model: ChatViewModel,
    context: Context,
    onTranscript: (String) -> Unit,
    onStatus: (String) -> Unit,
    onFinished: () -> Unit,
) {
    kotlinx.coroutines.CoroutineScope(
        Dispatchers.IO
    ).launch {
        try {
            val text = Backend.transcribe(file)

            withContext(Dispatchers.Main) {
                onTranscript(text)

                if (text.isBlank()) {
                    onStatus("I couldn't hear anything. Try again.")
                    onFinished()
                    return@withContext
                }

                onStatus("BQ Sqwad AI is thinking…")
            }

            model.send(text)

            withContext(Dispatchers.Main) {
                onStatus("Reply generated")
                onFinished()
            }

            runCatching {
                val reply = model.messages
                    .lastOrNull { it.role == "assistant" }
                    ?.text
                    ?.takeIf { it.isNotBlank() }

                if (!reply.isNullOrBlank()) {
                    val spokenFile = Backend.speak(reply, "en")
                    playAudio(context, spokenFile)
                }
            }
        } catch (e: Exception) {
            withContext(Dispatchers.Main) {
                onStatus(
                    e.message ?: "Voice processing failed. Please try again."
                )
                onFinished()
            }
        } finally {
            runCatching {
                file.delete()
            }
        }
    }
}

private fun playAudio(
    context: Context,
    file: File,
) {
    runCatching {
        val player = MediaPlayer()

        player.setDataSource(file.absolutePath)

        player.setOnCompletionListener {
            it.release()
            runCatching {
                file.delete()
            }
        }

        player.prepare()
        player.start()
    }
}
