package com.bqsqwad.ai.ui

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.bqsqwad.ai.VoiceService
import kotlin.math.max

@Composable
fun VoiceScreen(
    onBack: () -> Unit
) {

    val context =
        LocalContext.current

    val active by
        VoiceService.active.collectAsState()

    val speaking by
        VoiceService.speakingState.collectAsState()

    val rms by
        VoiceService.rms.collectAsState()

    val error by
        VoiceService.error.collectAsState()

    val permissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->

            if (granted) {
                VoiceService.start(context)
            }
        }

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

    Column(
        modifier =
            Modifier
                .fillMaxSize()
                .padding(18.dp)
    ) {

        Row(
            modifier =
                Modifier.fillMaxWidth(),
            verticalAlignment =
                Alignment.CenterVertically
        ) {

            IconButton(
                onClick = onBack
            ) {

                Icon(
                    imageVector =
                        Icons.Default.ArrowBack,
                    contentDescription =
                        "Back"
                )
            }

            Column {

                Text(
                    text =
                        "AI Live Voice",
                    style =
                        MaterialTheme
                            .typography
                            .headlineSmall
                )

                Text(
                    text =
                        when {

                            speaking ->
                                "BQ Sqwad AI is talking…"

                            active ->
                                "Talk naturally"

                            else ->
                                "Live Voice is off"
                        },
                    style =
                        MaterialTheme
                            .typography
                            .bodyMedium
                )
            }
        }

        Spacer(
            modifier =
                Modifier.height(40.dp)
        )

        Box(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .weight(1f),
            contentAlignment =
                Alignment.Center
        ) {

            val level =
                max(
                    0f,
                    rms / 10f
                )

            Box(
                modifier =
                    Modifier
                        .size(190.dp)
                        .scale(
                            1f +
                                level.coerceAtMost(
                                    0.35f
                                )
                        )
                        .graphicsLayer {

                            alpha =
                                if (active) {
                                    1f
                                } else {
                                    0.55f
                                }
                        }
                        .background(
                            MaterialTheme
                                .colorScheme
                                .primaryContainer,
                            CircleShape
                        ),
                contentAlignment =
                    Alignment.Center
            ) {

                Icon(
                    imageVector =
                        if (active) {
                            Icons.Default.Mic
                        } else {
                            Icons.Default.Stop
                        },
                    contentDescription =
                        null,
                    modifier =
                        Modifier.size(72.dp)
                )
            }
        }

        if (!error.isNullOrBlank()) {

            Text(
                text =
                    error ?: "",
                color =
                    MaterialTheme
                        .colorScheme
                        .error,
                modifier =
                    Modifier.padding(
                        vertical = 8.dp
                    )
            )
        }

        Button(
            onClick = {

                if (active) {

                    VoiceService.stop(
                        context
                    )

                } else {

                    val granted =
                        ContextCompat
                            .checkSelfPermission(
                                context,
                                Manifest.permission.RECORD_AUDIO
                            ) ==
                            PackageManager
                                .PERMISSION_GRANTED

                    if (granted) {

                        VoiceService.start(
                            context
                        )

                    } else {

                        permissionLauncher.launch(
                            Manifest.permission.RECORD_AUDIO
                        )
                    }
                }
            },
            modifier =
                Modifier.fillMaxWidth()
        ) {

            Text(
                text =
                    if (active) {
                        "End Conversation"
                    } else {
                        "Start Conversation"
                    }
            )
        }

        Spacer(
            modifier =
                Modifier.height(12.dp)
        )

        Text(
            text =
                if (active) {

                    if (speaking) {

                        "BQ Sqwad AI is responding. You can continue naturally when it finishes."

                    } else {

                        "Speak naturally. BQ Sqwad AI will respond with its voice and continue the conversation."
                    }

                } else {

                    "Have a natural voice conversation with BQ Sqwad AI."
                },
            style =
                MaterialTheme
                    .typography
                    .bodySmall
        )
    }
}
