package com.bqsqwad.ai.ui

import android.Manifest
import android.content.Context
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
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.bqsqwad.ai.voice.VoiceService
import kotlin.math.max

@Composable
fun VoiceScreen(
    onBack: () -> Unit
) {
    val context =
        LocalContext.current

    val active by
        VoiceService.active.collectAsState()

    val listeningState by
        VoiceService.listeningState.collectAsState()

    val speaking by
        VoiceService.speakingState.collectAsState()

    val rms by
        VoiceService.rms.collectAsState()

    val error by
        VoiceService.error.collectAsState()

    val permissionLauncher =
        androidx.activity.compose
            .rememberLauncherForActivityResult(
                contract =
                    androidx.activity.result.contract
                        .ActivityResultContracts
                        .RequestPermission()
            ) { granted ->
                if (granted) {
                    startVoiceService(context)
                }
            }

    LaunchedEffect(Unit) {
        val microphoneGranted =
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) ==
                PackageManager.PERMISSION_GRANTED

        if (microphoneGranted) {
            startVoiceService(context)
        } else {
            permissionLauncher.launch(
                Manifest.permission.RECORD_AUDIO
            )
        }
    }

    val statusText =
        remember(
            active,
            listeningState,
            speaking,
            error
        ) {
            when {
                !error.isNullOrBlank() ->
                    "Voice unavailable"

                speaking ->
                    "BQ Sqwad AI is speaking"

                listeningState ->
                    "Listening..."

                active ->
                    "Voice conversation active"

                else ->
                    "Starting AI Live Voice..."
            }
        }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Color(0xFF050914)
    ) {
        Box(
            modifier =
                Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(
                                Color(0xFF030611),
                                Color(0xFF071225),
                                Color(0xFF030611)
                            )
                        )
                    )
        ) {

            VoiceAmbientBackground(
                rms = rms,
                speaking = speaking
            )

            Column(
                modifier =
                    Modifier
                        .fillMaxSize()
                        .navigationBarsPadding()
                        .padding(
                            horizontal = 24.dp,
                            vertical = 18.dp
                        ),
                horizontalAlignment =
                    Alignment.CenterHorizontally
            ) {

                Row(
                    modifier =
                        Modifier.fillMaxWidth(),
                    horizontalArrangement =
                        Arrangement.SpaceBetween,
                    verticalAlignment =
                        Alignment.CenterVertically
                ) {

                    IconButton(
                        onClick = onBack
                    ) {
                        Icon(
                            imageVector =
                                Icons.Default.Close,
                            contentDescription =
                                "Close",
                            tint =
                                Color.White.copy(
                                    alpha = 0.82f
                                )
                        )
                    }

                    BqSqwadAppIcon(
                        modifier =
                            Modifier.size(38.dp)
                    )

                    Spacer(
                        modifier =
                            Modifier.size(48.dp)
                    )
                }

                Spacer(
                    modifier =
                        Modifier.weight(1f)
                )

                ProfessionalVoiceOrb(
                    rms = rms,
                    speaking = speaking,
                    active = active
                )

                Spacer(
                    modifier =
                        Modifier.size(26.dp)
                )

                Text(
                    text = "AI Live Voice",
                    color = Color.White,
                    style =
                        MaterialTheme.typography
                            .headlineSmall
                )

                Spacer(
                    modifier =
                        Modifier.size(8.dp)
                )

                Text(
                    text = statusText,
                    color =
                        if (!error.isNullOrBlank()) {
                            Color(0xFFFF8A8A)
                        } else {
                            Color.White.copy(
                                alpha = 0.62f
                            )
                        },
                    style =
                        MaterialTheme.typography
                            .bodyMedium
                )

                Spacer(
                    modifier =
                        Modifier.weight(1f)
                )

                /*
                 * Microphone control.
                 *
                 * Surface's shape handles the circular form;
                 * no Modifier.clip extension is required.
                 */
                Surface(
                    modifier =
                        Modifier.size(68.dp),
                    shape = CircleShape,
                    color =
                        if (speaking) {
                            Color(0xFF287CF7)
                                .copy(alpha = 0.18f)
                        } else {
                            Color.White.copy(
                                alpha = 0.08f
                            )
                        }
                ) {
                    Box(
                        contentAlignment =
                            Alignment.Center
                    ) {
                        Icon(
                            imageVector =
                                Icons.Default.Mic,
                            contentDescription =
                                "Microphone",
                            tint =
                                when {
                                    speaking ->
                                        Color(0xFF8BC7FF)

                                    active ->
                                        Color.White

                                    else ->
                                        Color.White.copy(
                                            alpha = 0.45f
                                        )
                                },
                            modifier =
                                Modifier.size(27.dp)
                        )
                    }
                }

                Spacer(
                    modifier =
                        Modifier.size(18.dp)
                )

                Surface(
                    onClick = {
                        stopVoiceService(context)
                        onBack()
                    },
                    shape = CircleShape,
                    color =
                        Color.White.copy(
                            alpha = 0.07f
                        )
                ) {
                    Text(
                        text = "End Conversation",
                        modifier =
                            Modifier.padding(
                                horizontal = 25.dp,
                                vertical = 13.dp
                            ),
                        color =
                            Color.White.copy(
                                alpha = 0.88f
                            ),
                        style =
                            MaterialTheme.typography
                                .labelLarge
                    )
                }

                if (!error.isNullOrBlank()) {
                    Spacer(
                        modifier =
                            Modifier.size(12.dp)
                    )

                    Text(
                        text = error.orEmpty(),
                        color =
                            Color(0xFFFF8A8A),
                        style =
                            MaterialTheme.typography
                                .labelSmall,
                        modifier =
                            Modifier.alpha(0.85f)
                    )
                }

                Spacer(
                    modifier =
                        Modifier.size(10.dp)
                )
            }
        }
    }
}

private fun startVoiceService(
    context: Context
) {
    VoiceService.start(context)
}

private fun stopVoiceService(
    context: Context
) {
    VoiceService.stop(context)
}

@Composable
private fun ProfessionalVoiceOrb(
    rms: Float,
    speaking: Boolean,
    active: Boolean
) {
    val infiniteTransition =
        rememberInfiniteTransition(
            label = "voice_orb"
        )

    val breathing by
        infiniteTransition.animateFloat(
            initialValue = 0.96f,
            targetValue = 1.04f,
            animationSpec =
                infiniteRepeatable(
                    animation =
                        tween(
                            durationMillis = 1800,
                            easing =
                                FastOutSlowInEasing
                        ),
                    repeatMode =
                        RepeatMode.Reverse
                ),
            label = "breathing"
        )

    val audioLevel =
        (max(0f, rms) / 12f)
            .coerceIn(0f, 1f)

    val pulse =
        if (
            speaking ||
            audioLevel > 0.03f
        ) {
            1f +
                audioLevel * 0.24f
        } else {
            1f
        }

    Box(
        modifier =
            Modifier.size(310.dp),
        contentAlignment =
            Alignment.Center
    ) {

        Canvas(
            modifier =
                Modifier.fillMaxSize()
        ) {
            val centerX =
                size.width / 2f

            val centerY =
                size.height / 2f

            val baseRadius =
                size.minDimension * 0.25f

            val rings =
                listOf(
                    1.85f to 0.07f,
                    1.55f to 0.10f,
                    1.32f to 0.14f
                )

            rings.forEach { (scale, ringAlpha) ->
                drawCircle(
                    color =
                        Color(0xFF3B82F6)
                            .copy(
                                alpha = ringAlpha
                            ),
                    radius =
                        baseRadius *
                            scale *
                            pulse,
                    center =
                        androidx.compose.ui.geometry
                            .Offset(
                                centerX,
                                centerY
                            ),
                    style =
                        androidx.compose.ui.graphics
                            .drawscope
                            .Stroke(
                                width =
                                    2.dp.toPx()
                            )
                )
            }
        }

        Box(
            modifier =
                Modifier
                    .size(172.dp)
                    .alpha(
                        if (active) {
                            1f
                        } else {
                            0.72f
                        }
                    )
                    .background(
                        Brush.radialGradient(
                            colors =
                                listOf(
                                    Color(0xFF8BC7FF),
                                    Color(0xFF287CF7),
                                    Color(0xFF0A2A70),
                                    Color(0xFF030916)
                                )
                        ),
                        shape = CircleShape
                    ),
            contentAlignment =
                Alignment.Center
        ) {

            Box(
                modifier =
                    Modifier
                        .size(
                            (
                                132.dp *
                                    breathing *
                                    pulse
                            ).coerceAtMost(
                                155.dp
                            )
                        )
                        .background(
                            Brush.radialGradient(
                                colors =
                                    listOf(
                                        Color.White.copy(
                                            alpha = 0.24f
                                        ),
                                        Color(0xFF56A8FF)
                                            .copy(
                                                alpha = 0.13f
                                            ),
                                        Color.Transparent
                                    )
                            ),
                            shape = CircleShape
                        )
            )

            BqSqwadAppIcon(
                modifier =
                    Modifier.size(76.dp)
            )
        }
    }
}

@Composable
private fun VoiceAmbientBackground(
    rms: Float,
    speaking: Boolean
) {
    val intensity =
        (rms / 10f)
            .coerceIn(0f, 1f)

    Canvas(
        modifier =
            Modifier.fillMaxSize()
    ) {
        val alpha =
            if (speaking) {
                0.08f +
                    intensity * 0.12f
            } else {
                0.045f
            }

        drawCircle(
            color =
                Color(0xFF1677FF)
                    .copy(alpha = alpha),
            radius =
                size.minDimension * 0.43f,
            center =
                androidx.compose.ui.geometry
                    .Offset(
                        size.width / 2f,
                        size.height * 0.48f
                    )
        )

        drawLine(
            color =
                Color.White.copy(
                    alpha = 0.025f
                ),
            start =
                androidx.compose.ui.geometry
                    .Offset(
                        size.width * 0.08f,
                        size.height * 0.48f
                    ),
            end =
                androidx.compose.ui.geometry
                    .Offset(
                        size.width * 0.92f,
                        size.height * 0.48f
                    ),
            strokeWidth =
                1.dp.toPx(),
            cap = StrokeCap.Round
        )
    }
}