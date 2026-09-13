
package com.bqsqwad.ai.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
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
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun VoiceScreen(
    onBack: () -> Unit = {}
) {
    val context = LocalContext.current

    val active by VoiceService.active.collectAsState()
    val listening by VoiceService.listening.collectAsState()
    val speaking by VoiceService.speaking.collectAsState()
    val rms by VoiceService.rms.collectAsState()
    val error by VoiceService.error.collectAsState()

    var permissionDenied by remember { mutableStateOf(false) }

    /*
     * Notification permission launcher MUST be created before
     * the microphone launcher because the microphone callback
     * can request notification permission.
     */
    val notificationPermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            if (granted || Build.VERSION.SDK_INT < 33) {
                startVoiceServiceIfAllowed(
                    context = context,
                    onDenied = { permissionDenied = true }
                )
            }
        }

    val microphonePermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            if (!granted) {
                permissionDenied = true
                return@rememberLauncherForActivityResult
            }

            if (
                Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS
                ) != PackageManager.PERMISSION_GRANTED
            ) {
                notificationPermissionLauncher.launch(
                    Manifest.permission.POST_NOTIFICATIONS
                )
            } else {
                startVoiceServiceIfAllowed(
                    context = context,
                    onDenied = { permissionDenied = true }
                )
            }
        }

    /*
     * Automatically start Live Voice when this screen opens.
     */
    LaunchedEffect(Unit) {
        val micGranted =
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED

        if (!micGranted) {
            microphonePermissionLauncher.launch(
                Manifest.permission.RECORD_AUDIO
            )
        } else {
            if (
                Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.POST_NOTIFICATIONS
                ) != PackageManager.PERMISSION_GRANTED
            ) {
                notificationPermissionLauncher.launch(
                    Manifest.permission.POST_NOTIFICATIONS
                )
            } else {
                startVoiceServiceIfAllowed(
                    context = context,
                    onDenied = { permissionDenied = true }
                )
            }
        }
    }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Color(0xFF05070D)
    ) {
        Box(
            modifier = Modifier.fillMaxSize()
        ) {

            /*
             * Main living visual.
             */
            LivingVoiceVisual(
                active = active,
                listening = listening,
                speaking = speaking,
                rms = rms,
                modifier = Modifier.fillMaxSize()
            )

            /*
             * Top bar.
             */
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        horizontal = 18.dp,
                        vertical = 16.dp
                    ),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                TextButton(onClick = onBack) {
                    Text(
                        text = "Back",
                        color = Color.White
                    )
                }

                Column(
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = "AI Live Voice",
                        style = MaterialTheme.typography.titleLarge,
                        color = Color.White
                    )

                    Text(
                        text = when {
                            speaking -> "Speaking"
                            listening -> "Listening"
                            active -> "Live"
                            else -> "Ready"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.White.copy(alpha = 0.65f)
                    )
                }

                IconButton(
                    onClick = {
                        VoiceService.stop(context)
                    }
                ) {
                    Icon(
                        imageVector = Icons.Default.Stop,
                        contentDescription = "Stop Live Voice",
                        tint = Color.White
                    )
                }
            }

            /*
             * Status information.
             * No transcript is shown.
             */
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(
                        start = 24.dp,
                        end = 24.dp,
                        bottom = 28.dp
                    ),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {

                Surface(
                    shape = RoundedCornerShape(22.dp),
                    color = Color.White.copy(alpha = 0.07f)
                ) {
                    Row(
                        modifier = Modifier.padding(
                            horizontal = 18.dp,
                            vertical = 11.dp
                        ),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(
                            imageVector = if (speaking) {
                                Icons.Default.VolumeUp
                            } else {
                                Icons.Default.Mic
                            },
                            contentDescription = null,
                            tint = Color.White
                        )

                        Spacer(
                            modifier = Modifier.size(9.dp)
                        )

                        Text(
                            text = when {
                                speaking ->
                                    "AI is speaking…"

                                listening ->
                                    "Listening…"

                                active ->
                                    "Live Voice is active"

                                else ->
                                    "Tap the microphone to begin"
                            },
                            color = Color.White
                        )
                    }
                }

                Spacer(
                    modifier = Modifier.height(18.dp)
                )

                /*
                 * Main microphone control.
                 */
                IconButton(
                    onClick = {
                        if (active) {
                            VoiceService.stop(context)
                        } else {
                            startVoiceServiceWithPermissions(
                                context = context,
                                microphoneLauncher =
                                    microphonePermissionLauncher,
                                notificationLauncher =
                                    notificationPermissionLauncher,
                                onDenied = {
                                    permissionDenied = true
                                }
                            )
                        }
                    },
                    modifier = Modifier
                        .size(72.dp)
                        .background(
                            color = Color.White.copy(alpha = 0.12f),
                            shape = CircleShape
                        )
                ) {
                    Icon(
                        imageVector = if (active) {
                            Icons.Default.Stop
                        } else {
                            Icons.Default.Mic
                        },
                        contentDescription = if (active) {
                            "Stop Live Voice"
                        } else {
                            "Start Live Voice"
                        },
                        tint = Color.White,
                        modifier = Modifier.size(32.dp)
                    )
                }

                Spacer(
                    modifier = Modifier.height(10.dp)
                )

                Text(
                    text = if (active) {
                        "Live conversation is running"
                    } else {
                        "AI Live Voice"
                    },
                    color = Color.White.copy(alpha = 0.55f),
                    style = MaterialTheme.typography.bodySmall
                )

                if (!error.isNullOrBlank()) {
                    Spacer(
                        modifier = Modifier.height(8.dp)
                    )

                    Text(
                        text = error!!,
                        color = Color.White.copy(alpha = 0.75f),
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }
    }

    if (permissionDenied) {
        AlertDialog(
            onDismissRequest = {
                permissionDenied = false
            },
            title = {
                Text("Microphone permission required")
            },
            text = {
                Text(
                    "BQ Sqwad AI needs microphone access for Live Voice. " +
                        "Allow microphone access in Android settings and try again."
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        permissionDenied = false
                        microphonePermissionLauncher.launch(
                            Manifest.permission.RECORD_AUDIO
                        )
                    }
                ) {
                    Text("Try again")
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

/**
 * Starts the service when permissions are already available.
 */
private fun startVoiceServiceIfAllowed(
    context: android.content.Context,
    onDenied: () -> Unit
) {
    val microphoneGranted =
        ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED

    if (!microphoneGranted) {
        onDenied()
        return
    }

    VoiceService.start(context)
}

/**
 * Handles the complete permission flow for manual start.
 */
private fun startVoiceServiceWithPermissions(
    context: android.content.Context,
    microphoneLauncher:
        androidx.activity.compose.ManagedActivityResultLauncher<
            String,
            Boolean
            >,
    notificationLauncher:
        androidx.activity.compose.ManagedActivityResultLauncher<
            String,
            Boolean
            >,
    onDenied: () -> Unit
) {
    val microphoneGranted =
        ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED

    if (!microphoneGranted) {
        microphoneLauncher.launch(
            Manifest.permission.RECORD_AUDIO
        )
        return
    }

    if (
        Build.VERSION.SDK_INT >= 33 &&
        ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS
        ) != PackageManager.PERMISSION_GRANTED
    ) {
        notificationLauncher.launch(
            Manifest.permission.POST_NOTIFICATIONS
        )
        return
    }

    startVoiceServiceIfAllowed(
        context = context,
        onDenied = onDenied
    )
}

@Composable
private fun LivingVoiceVisual(
    active: Boolean,
    listening: Boolean,
    speaking: Boolean,
    rms: Float,
    modifier: Modifier = Modifier
) {
    val transition = rememberInfiniteTransition(
        label = "voice_visual"
    )

    val pulse by transition.animateFloat(
        initialValue = 0.92f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = 1500,
                easing = FastOutSlowInEasing
            ),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulse"
    )

    val rotation by transition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(9000),
            repeatMode = RepeatMode.Restart
        ),
        label = "rotation"
    )

    val normalizedRms =
        (rms / 10f).coerceIn(0f, 1f)

    Box(
        modifier = modifier,
        contentAlignment = Alignment.Center
    ) {

        Canvas(
            modifier = Modifier
                .size(330.dp)
                .scale(
                    if (active) pulse +
                        normalizedRms * 0.18f
                    else 0.94f
                )
                .alpha(
                    if (active) 1f else 0.55f
                )
        ) {
            val center = Offset(
                size.width / 2f,
                size.height / 2f
            )

            val baseRadius =
                size.minDimension * 0.22f

            /*
             * Outer energy rings.
             */
            repeat(4) { index ->
                val radius =
                    baseRadius +
                        index * 25.dp.toPx() +
                        normalizedRms *
                        25.dp.toPx()

                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            Color.White.copy(
                                alpha = 0.16f -
                                    index * 0.025f
                            ),
                            Color.Transparent
                        ),
                        center = center,
                        radius = radius
                    ),
                    radius = radius,
                    center = center,
                    style = Stroke(
                        width = 2.dp.toPx()
                    )
                )
            }

            /*
             * Rotating orbit.
             */
            val orbitRadius =
                baseRadius + 75.dp.toPx()

            val angle =
                Math.toRadians(rotation.toDouble())

            val orbitPoint = Offset(
                x = center.x +
                    cos(angle).toFloat() *
                    orbitRadius,
                y = center.y +
                    sin(angle).toFloat() *
                    orbitRadius
            )

            drawCircle(
                color = Color.White.copy(alpha = 0.75f),
                radius = 5.dp.toPx(),
                center = orbitPoint
            )

            /*
             * Core orb.
             */
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        Color.White.copy(alpha = 0.95f),
                        Color.White.copy(alpha = 0.38f),
                        Color.Transparent
                    ),
                    center = center,
                    radius = baseRadius * 1.5f
                ),
                radius = baseRadius * 1.5f,
                center = center
            )

            drawCircle(
                color = Color.White.copy(alpha = 0.92f),
                radius = baseRadius * 0.72f,
                center = center
            )

            /*
             * Audio-reactive inner ring.
             */
            if (listening || speaking) {
                drawCircle(
                    color = Color.White.copy(
                        alpha = 0.5f
                    ),
                    radius = baseRadius *
                        (0.82f +
                            normalizedRms * 0.45f),
                    center = center,
                    style = Stroke(
                        width = 4.dp.toPx()
                    )
                )
            }
        }
    }
}
