package com.bqsqwad.ai.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.compose.ui.platform.LocalContext
import com.bqsqwad.ai.VoiceService

@Composable
fun VoiceScreen(
    onBack: () -> Unit
) {
    val context =
        LocalContext.current

    var hasMicPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    var active by remember {
        mutableStateOf(false)
    }

    val permissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) {
            hasMicPermission = it

            if (it) {
                VoiceService.start(context)
                active = true
            }
        }

    LaunchedEffect(Unit) {
        if (!hasMicPermission) {
            permissionLauncher.launch(
                Manifest.permission.RECORD_AUDIO
            )
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            if (!active) return@onDispose
        }
    }

    Surface(
        modifier = Modifier.fillMaxSize()
    ) {

        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Color(0xFF05070B)
                )
                .padding(20.dp),
            horizontalAlignment =
                Alignment.CenterHorizontally,
            verticalArrangement =
                Arrangement.SpaceBetween
        ) {

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment =
                    Alignment.CenterVertically
            ) {

                IconButton(
                    onClick = {
                        VoiceService.stop(context)
                        active = false
                        onBack()
                    }
                ) {
                    Icon(
                        Icons.Default.ArrowBack,
                        contentDescription = "Back",
                        tint = Color.White
                    )
                }

                Text(
                    "AI Live Voice",
                    color = Color.White,
                    style =
                        MaterialTheme.typography
                            .headlineSmall
                )
            }

            Column(
                horizontalAlignment =
                    Alignment.CenterHorizontally
            ) {

                Icon(
                    if (active)
                        Icons.Default.Mic
                    else
                        Icons.Default.MicOff,
                    contentDescription = null,
                    modifier = Modifier.size(110.dp),
                    tint =
                        if (active)
                            Color.White
                        else
                            Color.Gray
                )

                Spacer(
                    modifier = Modifier.size(24.dp)
                )

                Text(
                    if (active)
                        "BQ Sqwad AI is listening"
                    else
                        "Live Voice is off",
                    color = Color.White,
                    style =
                        MaterialTheme.typography
                            .titleLarge
                )

                Spacer(
                    modifier = Modifier.size(8.dp)
                )

                Text(
                    if (active)
                        "Speak naturally. BQ Sqwad AI will respond."
                    else
                        "Turn on the microphone to begin.",
                    color = Color.Gray
                )
            }

            IconButton(
                onClick = {

                    if (!hasMicPermission) {
                        permissionLauncher.launch(
                            Manifest.permission.RECORD_AUDIO
                        )
                        return@IconButton
                    }

                    active = !active

                    if (active) {
                        VoiceService.start(context)
                    } else {
                        VoiceService.stop(context)
                    }
                },
                modifier = Modifier
                    .size(80.dp)
                    .clip(CircleShape)
                    .background(
                        Color(0xFF173A63)
                    )
            ) {
                Icon(
                    if (active)
                        Icons.Default.Mic
                    else
                        Icons.Default.MicOff,
                    contentDescription =
                        "Toggle voice",
                    tint = Color.White,
                    modifier = Modifier.size(38.dp)
                )
            }
        }
    }
}
