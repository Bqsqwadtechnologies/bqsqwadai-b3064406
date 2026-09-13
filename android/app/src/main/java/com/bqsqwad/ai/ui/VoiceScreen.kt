package com.bqsqwad.ai.ui

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.bqsqwad.ai.VoiceService
import kotlin.math.sin

@Composable
fun VoiceScreen(
    onBack: () -> Unit
) {
    val context = LocalContext.current

    var microphoneGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    val permissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            microphoneGranted = granted

            if (granted) {
                startVoiceService(context)
            }
        }

    DisposableEffect(Unit) {
        VoiceService.uiVisible = true

        if (microphoneGranted) {
            startVoiceService(context)
        }

        onDispose {
            VoiceService.uiVisible = false
        }
    }

    val rms by VoiceService.rms.collectAsState()
    val active by VoiceService.active.collectAsState()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(
                        Color(0xFF071A38),
                        Color(0xFF020713),
                        Color.Black
                    ),
                    radius = 1200f
                )
            )
    ) {

        // Extremely minimal top controls.
        IconButton(
            onClick = onBack,
            modifier = Modifier
                .align(Alignment.TopStart)
                .padding(12.dp)
        ) {
            Icon(
                imageVector = Icons.Default.Close,
                contentDescription = "Close",
                tint = Color.White.copy(alpha = 0.82f)
            )
        }

        LivingVoiceVisual(
            rms = rms,
            active = active,
            modifier = Modifier.align(Alignment.Center)
        )

        /*
         * This is deliberately NOT a status label.
         *
         * Before activation it is simply an unobtrusive microphone control.
         * Once active, the visual becomes the interface.
         */
        if (!active) {
            Surface(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 48.dp)
                    .size(68.dp),
                shape = CircleShape,
                color = Color(0xFF0B6CFF).copy(alpha = 0.92f)
            ) {
                IconButton(
                    onClick = {
                        if (microphoneGranted) {
                            startVoiceService(context)
                        } else {
                            permissionLauncher.launch(
                                Manifest.permission.RECORD_AUDIO
                            )
                        }
                    }
                ) {
                    Icon(
                        Icons.Default.Mic,
                        contentDescription = "Start",
                        tint = Color.White
                    )
                }
            }
        } else {
            Surface(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 48.dp)
                    .size(58.dp),
                shape = CircleShape,
                color = Color.Black.copy(alpha = 0.42f)
            ) {
                IconButton(
                    onClick = {
                        VoiceService.stop(context)
                    }
                ) {
                    Icon(
                        Icons.Default.Stop,
                        contentDescription = "Stop",
                        tint = Color.White.copy(alpha = 0.82f)
                    )
                }
            }
        }
    }
}

private fun startVoiceService(context: android.content.Context) {
    val intent = Intent(context, VoiceService::class.java)

    ContextCompat.startForegroundService(
        context,
        intent
    )
}

@Composable
private fun LivingVoiceVisual(
    rms: Float,
    active: Boolean,
    modifier: Modifier = Modifier
) {
    val infinite = rememberInfiniteTransition(label = "voice")

    val breathing by infinite.animateFloat(
        initialValue = 0.96f,
        targetValue = 1.04f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = 2400,
                easing = FastOutSlowInEasing
            ),
            repeatMode = RepeatMode.Reverse
        ),
        label = "breathing"
    )

    val normalized = rms.coerceIn(0f, 1f)

    val scale =
        breathing +
            normalized * 0.42f

    Box(
        modifier = modifier
            .size(340.dp)
            .scale(scale),
        contentAlignment = Alignment.Center
    ) {

        Canvas(
            modifier = Modifier.fillMaxSize()
        ) {

            val center = Offset(
                size.width / 2f,
                size.height / 2f
            )

            val base = size.minDimension * 0.21f

            // Large soft outer energy field.
            for (i in 5 downTo 1) {
                val radius =
                    base +
                        i * 32f +
                        normalized * (i * 18f)

                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            Color(0xFF1587FF).copy(
                                alpha = 0.055f + normalized * 0.035f
                            ),
                            Color.Transparent
                        ),
                        center = center,
                        radius = radius
                    ),
                    radius = radius,
                    center = center
                )
            }

            // Voice-reactive rings.
            for (i in 0 until 4) {
                val radius =
                    base +
                        i * 28f +
                        normalized * (25f + i * 8f)

                drawCircle(
                    color = Color(
                        0xFF3BA5FF
                    ).copy(
                        alpha =
                            if (active)
                                0.10f - i * 0.018f
                            else
                                0.055f - i * 0.008f
                    ),
                    radius = radius,
                    center = center,
                    style = Stroke(
                        width = 2.2f
                    )
                )
            }

            // Organic moving particles.
            val time = System.currentTimeMillis() / 900.0

            for (i in 0 until 32) {
                val angle =
                    time * (0.18 + i * 0.003) +
                        i * 0.82

                val distance =
                    base +
                        48f +
                        (i % 6) * 15f +
                        normalized * 45f

                val wobble =
                    sin(time * 1.7 + i) * 8f

                val x =
                    center.x +
                        kotlin.math.cos(angle) *
                        (distance + wobble)

                val y =
                    center.y +
                        kotlin.math.sin(angle) *
                        (distance + wobble)

                val radius =
                    1.5f +
                        normalized * 2.8f +
                        (i % 3)

                drawCircle(
                    color = Color.White.copy(
                        alpha =
                            0.22f +
                                normalized * 0.45f
                    ),
                    radius = radius,
                    center = Offset(x, y)
                )
            }

            // Core.
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        Color.White.copy(alpha = 0.96f),
                        Color(0xFF8ED4FF).copy(alpha = 0.95f),
                        Color(0xFF147BFF).copy(alpha = 0.90f),
                        Color(0xFF063B9A).copy(alpha = 0.75f),
                        Color.Transparent
                    ),
                    center = center,
                    radius = base * 1.8f
                ),
                radius = base * 1.8f,
                center = center
            )

            drawCircle(
                color = Color.White.copy(
                    alpha = 0.65f + normalized * 0.30f
                ),
                radius = base * 0.48f +
                    normalized * 18f,
                center = center
            )
        }
    }
}
