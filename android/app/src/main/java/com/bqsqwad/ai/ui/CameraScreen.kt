package com.bqsqwad.ai.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.ScreenShare
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.background
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.bqsqwad.ai.LiveCameraContext
import com.bqsqwad.ai.LiveCameraController
import com.bqsqwad.ai.LiveCameraService
import com.bqsqwad.ai.ScreenCaptureService
import com.bqsqwad.ai.voice.VoiceService

@Composable
fun CameraScreen(
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.CAMERA
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    var hasMicPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    var aiEyes by remember { mutableStateOf(true) }
    var torch by remember { mutableStateOf(false) }
    var voice by remember { mutableStateOf(false) }
    var screenVision by remember { mutableStateOf(false) }

    var cameraReady by remember { mutableStateOf(false) }
    var analyzing by remember { mutableStateOf(false) }
    var observation by remember { mutableStateOf<String?>(null) }
    var cameraError by remember { mutableStateOf<String?>(null) }

    val controller = remember {
        mutableStateOf<LiveCameraController?>(null)
    }

    val cameraPermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            hasCameraPermission = granted

            if (!granted) {
                cameraError =
                    "Camera permission is required for AI Live Camera."
            } else {
                cameraError = null
            }
        }

    val micPermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            hasMicPermission = granted

            if (!granted) {
                voice = false
                cameraError =
                    "Microphone permission is required for voice interaction."
            } else {
                cameraError = null
            }
        }

    val projectionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.StartActivityForResult()
        ) { result ->
            if (result.resultCode == Activity.RESULT_OK) {
                val data = result.data

                if (data != null) {
                    try {
                        ScreenCaptureService.start(
                            context,
                            result.resultCode,
                            data
                        )

                        screenVision = true
                        cameraError = null
                    } catch (e: Exception) {
                        screenVision = false
                        cameraError =
                            e.message
                                ?: "Unable to start screen vision."
                    }
                } else {
                    screenVision = false
                    cameraError =
                        "Screen sharing permission was not returned."
                }
            } else {
                screenVision = false
            }
        }

    fun stopEverything() {
        try {
            controller.value?.stop()
            controller.value?.release()
        } catch (_: Exception) {
        }

        controller.value = null

        try {
            VoiceService.stop(context)
        } catch (_: Exception) {
        }

        voice = false

        try {
            ScreenCaptureService.stop(context)
        } catch (_: Exception) {
        }

        screenVision = false

        try {
            LiveCameraService.stop(context)
        } catch (_: Exception) {
        }

        LiveCameraContext.setCameraActive(false)
    }

    LaunchedEffect(hasCameraPermission) {
        if (hasCameraPermission) {
            cameraError = null

            try {
                LiveCameraService.start(context)
            } catch (e: Exception) {
                cameraError =
                    e.message
                        ?: "Unable to start Live Camera."
            }
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            try {
                controller.value?.stop()
                controller.value?.release()
            } catch (_: Exception) {
            }

            try {
                VoiceService.stop(context)
            } catch (_: Exception) {
            }

            try {
                ScreenCaptureService.stop(context)
            } catch (_: Exception) {
            }

            try {
                LiveCameraService.stop(context)
            } catch (_: Exception) {
            }

            LiveCameraContext.setCameraActive(false)
        }
    }

    if (!hasCameraPermission) {
        Surface(
            modifier = Modifier.fillMaxSize(),
            color = Color(0xFF050914)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(32.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = "Camera permission required",
                    style = MaterialTheme.typography.headlineSmall,
                    color = Color.White
                )

                Spacer(modifier = Modifier.height(14.dp))

                Text(
                    text =
                        "BQ Sqwad AI needs camera access for Live Camera.",
                    color = Color.White.copy(alpha = 0.68f)
                )

                Spacer(modifier = Modifier.height(22.dp))

                Button(
                    onClick = {
                        cameraPermissionLauncher.launch(
                            Manifest.permission.CAMERA
                        )
                    }
                ) {
                    Text("Allow Camera")
                }

                Spacer(modifier = Modifier.height(10.dp))

                Button(
                    onClick = onBack
                ) {
                    Text("Go Back")
                }
            }
        }

        return
    }

    Box(
        modifier = Modifier.fillMaxSize()
    ) {
        AndroidView(
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(Unit) {
                    detectTapGestures { offset ->
                        controller.value?.tapToFocus(
                            offset.x,
                            offset.y
                        )
                    }
                },
            factory = {
                PreviewView(context).also { preview ->
                    preview.scaleType =
                        PreviewView.ScaleType.FILL_CENTER

                    val newController =
                        LiveCameraController(
                            lifecycleOwner = lifecycleOwner,
                            previewView = preview,

                            onObservation = { text ->
                                observation = text
                                analyzing = false
                                cameraError = null

                                LiveCameraContext
                                    .updateCameraObservation(text)

                                if (
                                    voice &&
                                    hasMicPermission
                                ) {
                                    try {
                                        VoiceService.speak(
                                            context,
                                            text
                                        )
                                    } catch (e: Exception) {
                                        cameraError =
                                            e.message
                                                ?: "Unable to speak the camera response."
                                    }
                                }
                            },

                            onError = { message ->
                                analyzing = false
                                cameraError = message
                            },

                            onCameraReady = {
                                cameraReady = true
                                cameraError = null
                            }
                        )

                    controller.value = newController
                    newController.start()
                }
            },
            update = {
                // CameraX controller owns the preview.
            }
        )

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter)
                .background(
                    Color.Black.copy(alpha = 0.48f)
                )
                .padding(
                    top = 30.dp,
                    start = 10.dp,
                    end = 10.dp,
                    bottom = 12.dp
                )
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(
                    onClick = {
                        stopEverything()
                        onBack()
                    }
                ) {
                    Icon(
                        imageVector = Icons.Default.ArrowBack,
                        contentDescription = "Back",
                        tint = Color.White
                    )
                }

                Column(
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        text = "AI Live Camera",
                        color = Color.White,
                        style = MaterialTheme.typography.titleLarge
                    )

                    Text(
                        text = when {
                            analyzing ->
                                "BQ Sqwad AI is analyzing..."

                            !cameraError.isNullOrBlank() ->
                                "Camera AI error"

                            cameraReady && aiEyes ->
                                "AI eyes active"

                            cameraReady ->
                                "Camera active"

                            else ->
                                "Starting camera..."
                        },
                        color = when {
                            !cameraError.isNullOrBlank() ->
                                Color(0xFFFF9A9A)

                            analyzing ->
                                Color(0xFF8BC7FF)

                            else ->
                                Color.White.copy(alpha = 0.7f)
                        },
                        style = MaterialTheme.typography.bodySmall
                    )
                }

                IconButton(
                    onClick = {
                        aiEyes = !aiEyes
                        controller.value?.setAiEyesEnabled(aiEyes)

                        if (!aiEyes) {
                            analyzing = false
                            observation = null
                        }
                    }
                ) {
                    Icon(
                        imageVector = Icons.Default.Search,
                        contentDescription = "AI Eyes",
                        tint =
                            if (aiEyes) {
                                Color.White
                            } else {
                                Color.Gray
                            }
                    )
                }
            }
        }

        if (!cameraReady && cameraError.isNullOrBlank()) {
            Surface(
                modifier = Modifier
                    .align(Alignment.Center)
                    .size(76.dp),
                shape = CircleShape,
                color = Color.Black.copy(alpha = 0.55f)
            ) {
                Box(
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(32.dp),
                        color = Color.White,
                        strokeWidth = 3.dp
                    )
                }
            }
        }

        if (analyzing) {
            Surface(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(top = 250.dp),
                shape = CircleShape,
                color = Color.Black.copy(alpha = 0.68f)
            ) {
                Row(
                    modifier = Modifier.padding(
                        horizontal = 16.dp,
                        vertical = 10.dp
                    ),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = Color.White,
                        strokeWidth = 2.dp
                    )

                    Spacer(modifier = Modifier.size(9.dp))

                    Text(
                        text = "Analyzing...",
                        color = Color.White,
                        style = MaterialTheme.typography.labelMedium
                    )
                }
            }
        }

        cameraError?.let { message ->
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        start = 16.dp,
                        end = 16.dp,
                        bottom = 188.dp
                    )
                    .align(Alignment.BottomCenter),
                color = Color.Black.copy(alpha = 0.82f),
                shape = MaterialTheme.shapes.large
            ) {
                Column(
                    modifier = Modifier.padding(16.dp)
                ) {
                    Text(
                        text = "AI Live Camera",
                        color = Color.White,
                        style = MaterialTheme.typography.titleSmall
                    )

                    Spacer(modifier = Modifier.size(5.dp))

                    Text(
                        text = message,
                        color = Color(0xFFFFB0B0),
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }

        if (
            observation != null &&
            cameraError.isNullOrBlank()
        ) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        start = 16.dp,
                        end = 16.dp,
                        bottom = 188.dp
                    )
                    .align(Alignment.BottomCenter),
                color = Color.Black.copy(alpha = 0.80f),
                shape = MaterialTheme.shapes.large
            ) {
                Column(
                    modifier = Modifier.padding(16.dp)
                ) {
                    Text(
                        text = "BQ Sqwad AI",
                        color = Color(0xFF8BC7FF),
                        style = MaterialTheme.typography.labelLarge
                    )

                    Spacer(modifier = Modifier.size(6.dp))

                    Text(
                        text = observation.orEmpty(),
                        color = Color.White,
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(
                    bottom = 24.dp,
                    start = 12.dp,
                    end = 12.dp
                ),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically
        ) {
            CameraControlButton(
                active = torch,
                icon = {
                    Icon(
                        imageVector = Icons.Default.FlashOn,
                        contentDescription = "Torch",
                        tint = Color.White
                    )
                },
                onClick = {
                    torch = !torch
                    controller.value?.setTorch(torch)
                }
            )

            CameraControlButton(
                active = analyzing,
                large = true,
                icon = {
                    if (analyzing) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(24.dp),
                            color = Color.White,
                            strokeWidth = 2.dp
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Default.Search,
                            contentDescription = "Scan",
                            tint = Color.White
                        )
                    }
                },
                onClick = {
                    if (!analyzing && aiEyes) {
                        analyzing = true
                        cameraError = null
                        controller.value?.requestScan()
                    }
                }
            )

            CameraControlButton(
                active = false,
                icon = {
                    Icon(
                        imageVector = Icons.Default.Refresh,
                        contentDescription = "Switch camera",
                        tint = Color.White
                    )
                },
                onClick = {
                    torch = false
                    observation = null
                    cameraError = null
                    analyzing = false

                    controller.value?.setTorch(false)
                    controller.value?.switchCamera()
                }
            )

            CameraControlButton(
                active = voice,
                icon = {
                    Icon(
                        imageVector =
                            if (voice) {
                                Icons.Default.Mic
                            } else {
                                Icons.Default.MicOff
                            },
                        contentDescription = "Voice",
                        tint = Color.White
                    )
                },
                onClick = {
                    if (!hasMicPermission) {
                        micPermissionLauncher.launch(
                            Manifest.permission.RECORD_AUDIO
                        )
                        return@CameraControlButton
                    }

                    voice = !voice

                    if (voice) {
                        try {
                            VoiceService.start(context)
                            cameraError = null
                        } catch (e: Exception) {
                            voice = false
                            cameraError =
                                e.message
                                    ?: "Unable to start voice interaction."
                        }
                    } else {
                        try {
                            VoiceService.stop(context)
                        } catch (_: Exception) {
                        }
                    }
                }
            )

            CameraControlButton(
                active = screenVision,
                icon = {
                    Icon(
                        imageVector = Icons.Default.ScreenShare,
                        contentDescription = "Screen vision",
                        tint = Color.White
                    )
                },
                onClick = {
                    if (!screenVision) {
                        try {
                            val manager =
                                context.getSystemService(
                                    Context.MEDIA_PROJECTION_SERVICE
                                ) as MediaProjectionManager

                            projectionLauncher.launch(
                                manager.createScreenCaptureIntent()
                            )
                        } catch (e: Exception) {
                            cameraError =
                                e.message
                                    ?: "Unable to start screen vision."
                        }
                    } else {
                        try {
                            ScreenCaptureService.stop(context)
                        } catch (_: Exception) {
                        }

                        screenVision = false
                    }
                }
            )
        }
    }
}

@Composable
private fun CameraControlButton(
    active: Boolean,
    large: Boolean = false,
    icon: @Composable () -> Unit,
    onClick: () -> Unit
) {
    Surface(
        modifier = Modifier.size(
            if (large) 62.dp else 52.dp
        ),
        shape = CircleShape,
        color =
            if (active) {
                Color(0xFF287CF7)
                    .copy(alpha = 0.82f)
            } else {
                Color.Black.copy(alpha = 0.58f)
            },
        onClick = onClick
    ) {
        Box(
            contentAlignment = Alignment.Center
        ) {
            icon()
        }
    }
}