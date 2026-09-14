package com.bqsqwad.ai.ui

import android.Manifest
import android.content.pm.PackageManager
import android.view.MotionEvent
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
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

    var aiEyes by remember {
        mutableStateOf(true)
    }

    var torch by remember {
        mutableStateOf(false)
    }

    var voice by remember {
        mutableStateOf(false)
    }

    var screenVision by remember {
        mutableStateOf(false)
    }

    var observation by remember {
        mutableStateOf<String?>(null)
    }

    var controller by remember {
        mutableStateOf<LiveCameraController?>(null)
    }

    val cameraPermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            hasCameraPermission = granted
        }

    val micPermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            hasMicPermission = granted

            if (!granted) {
                voice = false
            }
        }

    val projectionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.StartActivityForResult()
        ) { result ->

            if (
                result.resultCode ==
                android.app.Activity.RESULT_OK
            ) {
                val data = result.data

                if (data != null) {
                    ScreenCaptureService.start(
                        context,
                        result.resultCode,
                        data
                    )

                    screenVision = true
                }
            }
        }

    LaunchedEffect(Unit) {

        if (!hasCameraPermission) {
            cameraPermissionLauncher.launch(
                Manifest.permission.CAMERA
            )
        }

        LiveCameraService.start(context)
    }

    DisposableEffect(lifecycleOwner) {

        val observer =
            LifecycleEventObserver { _, event ->

                when (event) {

                    Lifecycle.Event.ON_RESUME -> {
                        if (hasCameraPermission) {
                            controller?.start()
                        }
                    }

                    Lifecycle.Event.ON_PAUSE -> {
                        controller?.stop()
                    }

                    else -> Unit
                }
            }

        lifecycleOwner.lifecycle.addObserver(
            observer
        )

        onDispose {

            lifecycleOwner.lifecycle.removeObserver(
                observer
            )

            controller?.release()

            if (voice) {
                VoiceService.stop(context)
            }

            if (screenVision) {
                ScreenCaptureService.stop(context)
            }

            LiveCameraService.stop(context)
        }
    }

    if (!hasCameraPermission) {

        Surface(
            modifier = Modifier.fillMaxSize()
        ) {

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(32.dp),
                verticalArrangement =
                    Arrangement.Center,
                horizontalAlignment =
                    Alignment.CenterHorizontally
            ) {

                Text(
                    text = "Camera permission required",
                    style =
                        MaterialTheme.typography.headlineSmall
                )

                Spacer(
                    modifier = Modifier.height(16.dp)
                )

                Text(
                    text =
                        "BQ Sqwad AI needs camera access for Live Camera."
                )

                Spacer(
                    modifier = Modifier.height(20.dp)
                )

                Button(
                    onClick = {
                        cameraPermissionLauncher.launch(
                            Manifest.permission.CAMERA
                        )
                    }
                ) {
                    Text("Allow Camera")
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

                        controller?.tapToFocus(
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
                            lifecycleOwner =
                                lifecycleOwner,
                            previewView =
                                preview,
                            onObservation = {
                                observation = it
                            },
                            onError = {
                                observation = it
                            }
                        )

                    controller =
                        newController

                    newController.start()
                }
            },

            update = {}
        )

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter)
                .background(
                    Color.Black.copy(
                        alpha = 0.48f
                    )
                )
                .padding(
                    top = 32.dp,
                    start = 12.dp,
                    end = 12.dp,
                    bottom = 12.dp
                )
        ) {

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment =
                    Alignment.CenterVertically
            ) {

                IconButton(
                    onClick = onBack
                ) {

                    Icon(
                        Icons.Default.ArrowBack,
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
                        style =
                            MaterialTheme.typography.titleLarge
                    )

                    Text(
                        text =
                            if (aiEyes)
                                "AI eyes active"
                            else
                                "Camera only",
                        color =
                            Color.White.copy(
                                alpha = 0.7f
                            )
                    )
                }

                IconButton(
                    onClick = {

                        aiEyes = !aiEyes

                        controller?.setAiEyesEnabled(
                            aiEyes
                        )
                    }
                ) {

                    Icon(
                        Icons.Default.Search,
                        contentDescription =
                            "AI Eyes",
                        tint =
                            if (aiEyes)
                                Color.White
                            else
                                Color.Gray
                    )
                }
            }
        }

        observation?.let { text ->

            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp)
                    .align(Alignment.BottomCenter),
                color =
                    Color.Black.copy(
                        alpha = 0.78f
                    ),
                shape =
                    MaterialTheme.shapes.large
            ) {

                Text(
                    text = text,
                    color = Color.White,
                    modifier =
                        Modifier.padding(16.dp)
                )
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .padding(
                    bottom = 110.dp,
                    start = 16.dp,
                    end = 16.dp
                ),
            horizontalArrangement =
                Arrangement.SpaceEvenly
        ) {

            IconButton(
                onClick = {

                    torch = !torch

                    controller?.setTorch(
                        torch
                    )
                },

                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(
                        Color.Black.copy(
                            alpha = 0.55f
                        )
                    )
            ) {

                Icon(
                    Icons.Default.FlashOn,
                    contentDescription = "Torch",
                    tint =
                        if (torch)
                            Color.White
                        else
                            Color.Gray
                )
            }

            IconButton(
                onClick = {
                    controller?.requestScan()
                },

                modifier = Modifier
                    .size(60.dp)
                    .clip(CircleShape)
                    .background(
                        Color.Black.copy(
                            alpha = 0.7f
                        )
                    )
            ) {

                Icon(
                    Icons.Default.Search,
                    contentDescription = "Scan",
                    tint = Color.White
                )
            }

            IconButton(
                onClick = {
                    controller?.switchCamera()
                },

                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(
                        Color.Black.copy(
                            alpha = 0.55f
                        )
                    )
            ) {

                Icon(
                    Icons.Default.Refresh,
                    contentDescription =
                        "Switch camera",
                    tint = Color.White
                )
            }

            IconButton(
                onClick = {

                    if (!hasMicPermission) {

                        micPermissionLauncher.launch(
                            Manifest.permission.RECORD_AUDIO
                        )

                        return@IconButton
                    }

                    voice = !voice

                    if (voice) {
                        VoiceService.start(
                            context
                        )
                    } else {
                        VoiceService.stop(
                            context
                        )
                    }
                },

                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(
                        Color.Black.copy(
                            alpha = 0.55f
                        )
                    )
            ) {

                Icon(
                    if (voice)
                        Icons.Default.Mic
                    else
                        Icons.Default.MicOff,

                    contentDescription =
                        "Voice",

                    tint =
                        if (voice)
                            Color.White
                        else
                            Color.Gray
                )
            }

            IconButton(
                onClick = {

                    if (!screenVision) {

                        val manager =
                            context.getSystemService(
                                android.content.Context
                                    .MEDIA_PROJECTION_SERVICE
                            ) as android.media.projection.MediaProjectionManager

                        projectionLauncher.launch(
                            manager.createScreenCaptureIntent()
                        )

                    } else {

                        ScreenCaptureService.stop(
                            context
                        )

                        screenVision = false
                    }
                },

                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(
                        Color.Black.copy(
                            alpha = 0.55f
                        )
                    )
            ) {

                Icon(
                    Icons.Default.ScreenShare,
                    contentDescription =
                        "Screen vision",

                    tint =
                        if (screenVision)
                            Color.White
                        else
                            Color.Gray
                )
            }
        }
    }
}
