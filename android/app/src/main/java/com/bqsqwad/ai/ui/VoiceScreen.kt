package com.bqsqwad.ai.ui

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.bqsqwad.ai.VoiceService
import kotlinx.coroutines.delay
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun VoiceScreen(
    onClose: () -> Unit
) {

    val context =
        androidx.compose.ui.platform.LocalContext.current

    val active by VoiceService.active.collectAsState()
    val listening by VoiceService.listening.collectAsState()
    val speaking by VoiceService.speaking.collectAsState()
    val rms by VoiceService.rms.collectAsState()
    val error by VoiceService.error.collectAsState()

    var permissionDenied by remember {
        mutableStateOf(false)
    }

    val permissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->

            if (granted) {
                permissionDenied = false
                VoiceService.start(context)
            } else {
                permissionDenied = true
            }
        }

    /*
     * Automatically start Live Voice once the screen is opened
     * and microphone permission has already been granted.
     */
    LaunchedEffect(Unit) {

        val granted =
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED

        if (granted) {
            VoiceService.start(context)
        } else {
            permissionLauncher.launch(
                Manifest.permission.RECORD_AUDIO
            )
        }
    }

    DisposableEffect(Unit) {

        onDispose {
            /*
             * IMPORTANT:
             * We intentionally do NOT stop the service here.
             *
             * This means leaving this screen does not automatically
             * kill Live Voice.
             */
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    listOf(
                        Color(0xFF02040A),
                        Color(0xFF071126),
                        Color(0xFF02040A)
                    )
                )
            )
    ) {

        /*
         * Top controls
         */
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = 20.dp,
                    vertical = 18.dp
                ),
            horizontalArrangement =
                Arrangement.SpaceBetween,
            verticalAlignment =
                Alignment.CenterVertically
        ) {

            Column {

                Text(
                    text = "BQ Sqwad AI",
                    style = MaterialTheme.typography.titleLarge,
                    color = Color.White
                )

                Text(
                    text = "LIVE VOICE",
                    style = MaterialTheme.typography.labelSmall,
                    color = Color(0xFF7FA8FF)
                )
            }

            IconButton(
                onClick = onClose
            ) {

                Icon(
                    imageVector = Icons.Default.Close,
                    contentDescription = "Close",
                    tint = Color.White
                )
            }
        }

        /*
         * Living AI visual
         */
        LivingVoiceVisual(
            rms = rms,
            listening = listening,
            speaking = speaking,
            modifier = Modifier
                .align(Alignment.Center)
                .fillMaxWidth()
                .height(430.dp)
        )

        /*
         * Bottom controls
         */
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .padding(
                    horizontal = 24.dp,
                    vertical = 30.dp
                ),
            horizontalAlignment =
                Alignment.CenterHorizontally
        ) {

            when {

                error != null -> {

                    Text(
                        text = error ?: "",
                        color = Color(0xFFFF8A8A),
                        style = MaterialTheme.typography.bodyMedium
                    )

                    Spacer(
                        Modifier.height(16.dp)
                    )
                }
            }

            /*
             * Main microphone control.
             */
            Box(
                modifier = Modifier
                    .size(82.dp)
                    .background(
                        if (active)
                            Color(0xFF153B82)
                        else
                            Color(0xFF10213D),
                        CircleShape
                    )
                    .clickable {

                        if (active) {
                            VoiceService.stop(context)
                        } else {

                            val granted =
                                ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.RECORD_AUDIO
                                ) ==
                                    PackageManager.PERMISSION_GRANTED

                            if (granted) {
                                VoiceService.start(context)
                            } else {
                                permissionLauncher.launch(
                                    Manifest.permission.RECORD_AUDIO
                                )
                            }
                        }
                    },
                contentAlignment = Alignment.Center
            ) {

                Icon(
                    imageVector =
                        if (active)
                            Icons.Default.Stop
                        else
                            Icons.Default.Mic,
                    contentDescription =
                        if (active)
                            "Stop Live Voice"
                        else
                            "Start Live Voice",
                    tint = Color.White,
                    modifier = Modifier.size(32.dp)
                )
            }

            Spacer(
                Modifier.height(14.dp)
            )

            Text(
                text =
                    when {
                        !active -> "Start Live Voice"
                        speaking -> "BQ Sqwad AI is speaking"
                        listening -> "Listening"
                        else -> "Live"
                    },
                color = Color.White.copy(alpha = 0.75f),
                style = MaterialTheme.typography.bodyMedium
            )

            Spacer(
                Modifier.height(8.dp)
            )

            Text(
                text = "You can leave this screen while Live Voice stays active.",
                color = Color.White.copy(alpha = 0.38f),
                style = MaterialTheme.typography.bodySmall
            )
        }

        if (permissionDenied) {

            AlertDialog(
                onDismissRequest = {
                    permissionDenied = false
                },
                title = {
                    Text("Microphone permission")
                },
                text = {
                    Text(
                        "BQ Sqwad AI needs microphone access for Live Voice."
                    )
                },
                confirmButton = {

                    TextButton(
                        onClick = {

                            permissionDenied = false

                            permissionLauncher.launch(
                                Manifest.permission.RECORD_AUDIO
                            )
                        }
                    ) {
                        Text("Allow")
                    }
                },
                dismissButton = {

                    TextButton(
                        onClick = {
                            permissionDenied = false
                        }
                    ) {
                        Text("Cancel")
                    }
                }
            )
        }
    }
}

@Composable
private fun LivingVoiceVisual(
    rms: Float,
    listening: Boolean,
    speaking: Boolean,
    modifier: Modifier = Modifier
) {

    val infinite =
        rememberInfiniteTransition(
            label = "voice_visual"
        )

    val rotation by
        infinite.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec =
                infiniteRepeatable(
                    animation =
                        tween(
                            durationMillis = 14000,
                            easing = LinearEasing
                        ),
                    repeatMode =
                        RepeatMode.Restart
                ),
            label = "rotation"
        )

    val pulse by
        infinite.animateFloat(
            initialValue = 0.94f,
            targetValue = 1.08f,
            animationSpec =
                infiniteRepeatable(
                    animation =
                        tween(
                            durationMillis =
                                if (speaking) 850 else 1600,
                            easing =
                                FastOutSlowInEasing
                        ),
                    repeatMode =
                        RepeatMode.Reverse
                ),
            label = "pulse"
        )

    val energy =
        (0.75f + rms * 0.8f)
            .coerceIn(0.75f, 1.55f)

    Canvas(
        modifier = modifier
    ) {

        val center =
            Offset(
                size.width / 2f,
                size.height / 2f
            )

        val baseRadius =
            size.minDimension * 0.20f

        /*
         * Outer atmospheric glow rings.
         */
        for (i in 5 downTo 1) {

            val radius =
                baseRadius *
                    (1f + i * 0.17f) *
                    energy

            drawCircle(
                color = Color(
                    0.15f,
                    0.40f,
                    1f,
                    0.035f * (6 - i)
                ),
                radius = radius,
                center = center,
                style = Stroke(
                    width = 2f + i
                )
            )
        }

        /*
         * Rotating particles.
         */
        val particleCount = 34

        for (i in 0 until particleCount) {

            val angle =
                Math.toRadians(
                    (
                        rotation +
                            i *
                            (360f / particleCount)
                        ).toDouble()
                )

            val distance =
                baseRadius *
                    (
                        1.45f +
                            ((i * 17) % 11) / 10f
                    ) *
                    energy

            val x =
                center.x +
                    cos(angle).toFloat() *
                    distance

            val y =
                center.y +
                    sin(angle).toFloat() *
                    distance

            val particleSize =
                (
                    2f +
                        ((i % 4) * 1.4f)
                ) *
                    (0.7f + rms)

            drawCircle(
                color = Color(
                    0.32f,
                    0.62f,
                    1f,
                    0.35f
                ),
                radius = particleSize,
                center = Offset(x, y)
            )
        }

        /*
         * Main living orb.
         */
        val orbRadius =
            baseRadius *
                pulse *
                energy

        drawCircle(
            brush =
                Brush.radialGradient(
                    colors = listOf(
                        Color(0xFFB8D9FF),
                        Color(0xFF3C8DFF),
                        Color(0xFF1746A2),
                        Color(0xFF071126)
                    ),
                    center = center,
                    radius = orbRadius * 1.7f
                ),
            radius = orbRadius,
            center = center
        )

        /*
         * Inner core.
         */
        drawCircle(
            color =
                Color.White.copy(
                    alpha =
                        0.15f +
                            rms * 0.35f
                ),
            radius =
                orbRadius * 0.45f,
            center = center
        )

        /*
         * Active listening ring.
         */
        if (listening) {

            drawCircle(
                color =
                    Color(0xFF72B5FF).copy(
                        alpha = 0.8f
                    ),
                radius =
                    orbRadius * 1.22f,
                center = center,
                style =
                    Stroke(
                        width = 4f
                    )
            )
        }

        /*
         * Speaking ring.
         */
        if (speaking) {

            drawCircle(
                color =
                    Color.White.copy(
                        alpha = 0.7f
                    ),
                radius =
                    orbRadius * 1.35f,
                center = center,
                style =
                    Stroke(
                        width = 3f
                    )
            )
        }
    }
}
