package com.bqsqwad.ai.ui

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.view.MotionEvent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTransformGestures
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CenterFocusStrong
import androidx.compose.material.icons.filled.FlashOff
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.ScreenShare
import androidx.compose.material.icons.filled.SwapCamera
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

@androidx.compose.runtime.Composable
fun CameraScreen(
    onBack: () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var cameraGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.CAMERA,
            ) == PackageManager.PERMISSION_GRANTED,
        )
    }

    var microphoneGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO,
            ) == PackageManager.PERMISSION_GRANTED,
        )
    }

    var showPermissionDialog by remember {
        mutableStateOf(false)
    }

    var aiEyesEnabled by remember {
        mutableStateOf(true)
    }

    var voiceEnabled by remember {
        mutableStateOf(false)
    }

    var screenVisionEnabled by remember {
        mutableStateOf(false)
    }

    var torchEnabled by remember {
        mutableStateOf(false)
    }

    var frontCamera by remember {
        mutableStateOf(false)
    }

    var zoom by remember {
        mutableFloatStateOf(1f)
    }

    var maxZoom by remember {
        mutableFloatStateOf(1f)
    }

    var observation by remember {
        mutableStateOf<String?>(null)
    }

    var errorMessage by remember {
        mutableStateOf<String?>(null)
    }

    var scanning by remember {
        mutableStateOf(false)
    }

    val previewView = remember {
        PreviewView(context).apply {
            implementationMode =
                PreviewView.ImplementationMode.COMPATIBLE

            scaleType =
                PreviewView.ScaleType.FILL_CENTER
        }
    }

    val controller = remember {
        LiveCameraController(
            context = context,
            lifecycleOwner = lifecycleOwner,
        )
    }

    val cameraPermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission(),
        ) { granted ->

            cameraGranted = granted

            if (!granted) {
                showPermissionDialog = true
            }
        }

    val microphonePermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission(),
        ) { granted ->

            microphoneGranted = granted

            if (granted) {
                voiceEnabled = true
            }
        }

    /*
     * Camera lifecycle.
     *
     * The camera is owned by this screen while the screen is active.
     * The controller is released when this screen leaves composition.
     */
    DisposableEffect(
        lifecycleOwner,
        cameraGranted,
    ) {

        if (cameraGranted) {

            controller.onCameraReady = { camera ->

                maxZoom =
                    camera.cameraInfo
                        .zoomState
                        .value
                        ?.maxZoomRatio
                        ?: 1f
            }

            controller.onObservation = { result ->

                observation = result.text
                scanning = false
            }

            controller.onError = { error ->

                errorMessage =
                    error.message
                        ?: "Camera error."

                scanning = false
            }

            controller.bind(
                preview = previewView,
                aiEyes = aiEyesEnabled,
            )
        }

        onDispose {

            controller.onCameraReady = null
            controller.onObservation = null
            controller.onError = null

            controller.stop()
        }
    }

    /*
     * Keep AI-eyes state synchronized with the controller.
     */
    LaunchedEffect(aiEyesEnabled) {
        controller.setAiEyesEnabled(aiEyesEnabled)
    }

    /*
     * Full-screen immersive camera experience.
     */
    DisposableEffect(Unit) {

        val window =
            (context as? android.app.Activity)?.window

        if (window != null) {

            val controllerCompat =
                WindowInsetsControllerCompat(
                    window,
                    window.decorView,
                )

            controllerCompat.hide(
                WindowInsetsCompat.Type.statusBars() or
                    WindowInsetsCompat.Type.navigationBars(),
            )

            WindowCompat.setDecorFitsSystemWindows(
                window,
                false,
            )
        }

        onDispose {

            if (window != null) {

                val controllerCompat =
                    WindowInsetsControllerCompat(
                        window,
                        window.decorView,
                    )

                controllerCompat.show(
                    WindowInsetsCompat.Type.statusBars() or
                        WindowInsetsCompat.Type.navigationBars(),
                )

                WindowCompat.setDecorFitsSystemWindows(
                    window,
                    true,
                )
            }
        }
    }

    /*
     * Initial permission request.
     */
    LaunchedEffect(Unit) {

        if (!cameraGranted) {
            cameraPermissionLauncher.launch(
                Manifest.permission.CAMERA,
            )
        }
    }

    Box(
        modifier = Modifier.fillMaxSize(),
    ) {

        if (cameraGranted) {

            CameraPreview(
                previewView = previewView,
                controller = controller,
                zoom = zoom,
                maxZoom = maxZoom,
                onZoomChange = {
                    zoom = it
                },
            )

            /*
             * Dark camera gradient overlays.
             */
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        Color.Black.copy(alpha = 0.12f),
                    ),
            )

            /*
             * Top controls.
             */
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        start = 12.dp,
                        end = 12.dp,
                        top = 16.dp,
                    ),
                horizontalArrangement =
                    Arrangement.SpaceBetween,
                verticalAlignment =
                    Alignment.CenterVertically,
            ) {

                CameraCircleButton(
                    onClick = onBack,
                ) {
                    Icon(
                        Icons.Default.ArrowBack,
                        contentDescription = "Back",
                    )
                }

                Surface(
                    shape = RoundedCornerShape(50),
                    color =
                        Color.Black.copy(alpha = 0.58f),
                ) {

                    Row(
                        modifier = Modifier.padding(
                            horizontal = 14.dp,
                            vertical = 8.dp,
                        ),
                        verticalAlignment =
                            Alignment.CenterVertically,
                    ) {

                        LiveDot()

                        Spacer(
                            modifier = Modifier.width(8.dp),
                        )

                        Text(
                            text = "AI LIVE CAMERA",
                            color = Color.White,
                            style =
                                MaterialTheme.typography.labelLarge,
                        )
                    }
                }

                CameraCircleButton(
                    onClick = {
                        frontCamera = !frontCamera
                        controller.switchCamera()
                        torchEnabled = false
                    },
                ) {
                    Icon(
                        Icons.Default.SwapCamera,
                        contentDescription = "Switch camera",
                    )
                }
            }

            /*
             * AI observation card.
             */
            AnimatedVisibility(
                visible = observation != null,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(
                        top = 86.dp,
                        start = 18.dp,
                        end = 18.dp,
                    ),
            ) {

                Card(
                    colors = CardDefaults.cardColors(
                        containerColor =
                            Color.Black.copy(alpha = 0.72f),
                    ),
                    shape = RoundedCornerShape(18.dp),
                ) {

                    Column(
                        modifier = Modifier.padding(16.dp),
                    ) {

                        Row(
                            verticalAlignment =
                                Alignment.CenterVertically,
                        ) {

                            Icon(
                                Icons.Default.Visibility,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(18.dp),
                            )

                            Spacer(
                                modifier = Modifier.width(8.dp),
                            )

                            Text(
                                text = "BQ Sqwad AI sees",
                                color = Color.White,
                                style =
                                    MaterialTheme.typography.labelLarge,
                            )
                        }

                        Spacer(
                            modifier = Modifier.height(8.dp),
                        )

                        Text(
                            text = observation.orEmpty(),
                            color = Color.White,
                            style =
                                MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
            }

            /*
             * Error card.
             */
            AnimatedVisibility(
                visible = errorMessage != null,
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(20.dp),
            ) {

                Card(
                    colors = CardDefaults.cardColors(
                        containerColor =
                            Color.Black.copy(alpha = 0.82f),
                    ),
                ) {

                    Column(
                        modifier = Modifier.padding(18.dp),
                    ) {

                        Text(
                            text = errorMessage
                                ?: "Camera error.",
                            color = Color.White,
                        )

                        Spacer(
                            modifier = Modifier.height(8.dp),
                        )

                        TextButton(
                            onClick = {
                                errorMessage = null
                            },
                        ) {

                            Text(
                                text = "Dismiss",
                                color = Color.White,
                            )
                        }
                    }
                }
            }

            /*
             * Right-side controls.
             */
            Column(
                modifier = Modifier
                    .align(Alignment.CenterEnd)
                    .padding(end = 14.dp),
                verticalArrangement =
                    Arrangement.spacedBy(12.dp),
                horizontalAlignment =
                    Alignment.CenterHorizontally,
            ) {

                CameraCircleButton(
                    onClick = {
                        aiEyesEnabled = !aiEyesEnabled
                    },
                ) {

                    Icon(
                        if (aiEyesEnabled) {
                            Icons.Default.Visibility
                        } else {
                            Icons.Default.VisibilityOff
                        },
                        contentDescription =
                            "AI eyes",
                    )
                }

                CameraCircleButton(
                    enabled = controller.hasTorch(),
                    onClick = {
                        torchEnabled = !torchEnabled
                        controller.setTorch(torchEnabled)
                    },
                ) {

                    Icon(
                        if (torchEnabled) {
                            Icons.Default.FlashOn
                        } else {
                            Icons.Default.FlashOff
                        },
                        contentDescription = "Torch",
                    )
                }

                CameraCircleButton(
                    onClick = {
                        controller.focus(
                            previewView.width / 2f,
                            previewView.height / 2f,
                        )
                    },
                ) {

                    Icon(
                        Icons.Default.CenterFocusStrong,
                        contentDescription = "Focus",
                    )
                }

                CameraCircleButton(
                    onClick = {
                        scanning = true
                        controller.requestScan()
                    },
                ) {

                    Icon(
                        Icons.Default.PhotoCamera,
                        contentDescription = "Scan",
                    )
                }
            }

            /*
             * Zoom slider.
             */
            if (maxZoom > 1f) {

                Column(
                    modifier = Modifier
                        .align(Alignment.CenterStart)
                        .padding(start = 10.dp),
                    horizontalAlignment =
                        Alignment.CenterHorizontally,
                ) {

                    Text(
                        text = "${zoom.toInt()}×",
                        color = Color.White,
                        style =
                            MaterialTheme.typography.labelMedium,
                    )

                    Slider(
                        value = zoom,
                        onValueChange = {
                            zoom = it
                            controller.setZoom(it)
                        },
                        valueRange = 1f..maxZoom,
                        modifier = Modifier
                            .height(160.dp)
                            .width(40.dp),
                    )
                }
            }

            /*
             * Bottom controls.
             */
            Column(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(
                        start = 20.dp,
                        end = 20.dp,
                        bottom = 24.dp,
                    ),
                horizontalAlignment =
                    Alignment.CenterHorizontally,
            ) {

                /*
                 * Status row.
                 */
                Surface(
                    shape = RoundedCornerShape(50),
                    color =
                        Color.Black.copy(alpha = 0.62f),
                ) {

                    Row(
                        modifier = Modifier.padding(
                            horizontal = 14.dp,
                            vertical = 8.dp,
                        ),
                        verticalAlignment =
                            Alignment.CenterVertically,
                    ) {

                        Text(
                            text = when {
                                scanning ->
                                    "Scanning…"

                                screenVisionEnabled ->
                                    "Camera + Screen vision"

                                aiEyesEnabled ->
                                    "AI eyes active"

                                else ->
                                    "Camera active"
                            },
                            color = Color.White,
                            style =
                                MaterialTheme.typography.labelMedium,
                        )
                    }
                }

                Spacer(
                    modifier = Modifier.height(16.dp),
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement =
                        Arrangement.SpaceEvenly,
                    verticalAlignment =
                        Alignment.CenterVertically,
                ) {

                    CameraCircleButton(
                        onClick = {

                            if (!microphoneGranted) {

                                microphonePermissionLauncher
                                    .launch(
                                        Manifest.permission.RECORD_AUDIO,
                                    )

                            } else {

                                voiceEnabled =
                                    !voiceEnabled

                                if (voiceEnabled) {
                                    VoiceServiceBridge.start(
                                        context,
                                    )
                                }
                            }
                        },
                    ) {

                        Icon(
                            if (voiceEnabled) {
                                Icons.Default.Mic
                            } else {
                                Icons.Default.MicOff
                            },
                            contentDescription =
                                "Voice",
                        )
                    }

                    /*
                     * Main scan button.
                     */
                    Box(
                        modifier = Modifier
                            .size(78.dp)
                            .clip(CircleShape)
                            .background(Color.White),
                        contentAlignment =
                            Alignment.Center,
                    ) {

                        Box(
                            modifier = Modifier
                                .size(64.dp)
                                .clip(CircleShape)
                                .background(
                                    Color.Black,
                                ),
                            contentAlignment =
                                Alignment.Center,
                        ) {

                            IconButton(
                                onClick = {
                                    scanning = true
                                    controller.requestScan()
                                },
                            ) {

                                Icon(
                                    Icons.Default.CenterFocusStrong,
                                    contentDescription =
                                        "Inspect scene",
                                    tint = Color.White,
                                    modifier =
                                        Modifier.size(30.dp),
                                )
                            }
                        }
                    }

                    CameraCircleButton(
                        onClick = {
                            screenVisionEnabled =
                                !screenVisionEnabled

                            if (screenVisionEnabled) {
                                ScreenCaptureBridge.request(
                                    context,
                                )
                            }
                        },
                    ) {

                        Icon(
                            Icons.Default.ScreenShare,
                            contentDescription =
                                "Screen vision",
                        )
                    }
                }

                Spacer(
                    modifier = Modifier.height(10.dp),
                )

                Text(
                    text =
                        "BQ Sqwad AI • Visual intelligence",
                    color =
                        Color.White.copy(alpha = 0.75f),
                    style =
                        MaterialTheme.typography.labelSmall,
                )
            }

        } else {

            PermissionRequired(
                onRequest = {
                    cameraPermissionLauncher.launch(
                        Manifest.permission.CAMERA,
                    )
                },
                onBack = onBack,
            )
        }
    }

    if (showPermissionDialog) {

        AlertDialog(
            onDismissRequest = {
                showPermissionDialog = false
            },
            title = {
                Text("Camera permission required")
            },
            text = {
                Text(
                    "BQ Sqwad AI needs camera permission to use Live Camera.",
                )
            },
            confirmButton = {

                Button(
                    onClick = {

                        showPermissionDialog = false

                        cameraPermissionLauncher.launch(
                            Manifest.permission.CAMERA,
                        )
                    },
                ) {
                    Text("Allow camera")
                }
            },
            dismissButton = {

                TextButton(
                    onClick = {
                        showPermissionDialog = false
                    },
                ) {
                    Text("Not now")
                }
            },
        )
    }
}

/**
 * CameraX preview plus pinch-to-zoom and tap-to-focus.
 */
@androidx.compose.runtime.Composable
private fun CameraPreview(
    previewView: PreviewView,
    controller: LiveCameraController,
    zoom: Float,
    maxZoom: Float,
    onZoomChange: (Float) -> Unit,
) {

    androidx.compose.ui.viewinterop.AndroidView(
        factory = {
            previewView
        },
        modifier = Modifier
            .fillMaxSize()
            .pointerInput(maxZoom) {

                detectTransformGestures { centroid, pan, gestureZoom, rotation ->

                    if (maxZoom > 1f) {

                        val newZoom =
                            (zoom * gestureZoom)
                                .coerceIn(
                                    1f,
                                    maxZoom,
                                )

                        onZoomChange(newZoom)

                        controller.setZoom(
                            newZoom,
                        )
                    }
                }
            },
    )

    /*
     * Separate touch listener for reliable tap-to-focus.
     */
    androidx.compose.ui.viewinterop.AndroidView(
        factory = {

            android.view.View(
                previewView.context,
            ).apply {

                setBackgroundColor(
                    android.graphics.Color.TRANSPARENT,
                )

                setOnTouchListener { _, event ->

                    if (
                        event.action ==
                        MotionEvent.ACTION_UP
                    ) {

                        controller.focus(
                            event.x,
                            event.y,
                        )
                    }

                    false
                }
            }
        },
        modifier = Modifier.fillMaxSize(),
    )
}

@androidx.compose.runtime.Composable
private fun CameraCircleButton(
    enabled: Boolean = true,
    onClick: () -> Unit,
    content: @androidx.compose.runtime.Composable () -> Unit,
) {

    Surface(
        modifier = Modifier.size(50.dp),
        shape = CircleShape,
        color =
            Color.Black.copy(alpha = 0.58f),
        enabled = enabled,
        onClick = onClick,
    ) {

        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment =
                Alignment.Center,
        ) {

            content()
        }
    }
}

@androidx.compose.runtime.Composable
private fun LiveDot() {

    val transition =
        rememberInfiniteTransition(
            label = "live",
        )

    val alpha by transition.animateFloat(
        initialValue = 0.35f,
        targetValue = 1f,
        animationSpec =
            infiniteRepeatable(
                animation = tween(800),
                repeatMode =
                    androidx.compose.animation.core.RepeatMode.Reverse,
            ),
        label = "liveAlpha",
    )

    Box(
        modifier = Modifier
            .size(8.dp)
            .clip(CircleShape)
            .alpha(alpha)
            .background(Color.White),
    )
}

@androidx.compose.runtime.Composable
private fun PermissionRequired(
    onRequest: () -> Unit,
    onBack: () -> Unit,
) {

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .padding(28.dp),
        verticalArrangement =
            Arrangement.Center,
        horizontalAlignment =
            Alignment.CenterHorizontally,
    ) {

        Icon(
            Icons.Default.PhotoCamera,
            contentDescription = null,
            tint = Color.White,
            modifier = Modifier.size(54.dp),
        )

        Spacer(
            modifier = Modifier.height(18.dp),
        )

        Text(
            text = "AI Live Camera",
            color = Color.White,
            style =
                MaterialTheme.typography.headlineSmall,
        )

        Spacer(
            modifier = Modifier.height(8.dp),
        )

        Text(
            text =
                "Allow camera access so BQ Sqwad AI can use its visual intelligence.",
            color =
                Color.White.copy(alpha = 0.75f),
            style =
                MaterialTheme.typography.bodyMedium,
        )

        Spacer(
            modifier = Modifier.height(22.dp),
        )

        Button(
            onClick = onRequest,
        ) {
            Text("Allow camera")
        }

        TextButton(
            onClick = onBack,
        ) {
            Text("Back")
        }
    }
}

/**
 * Small bridge so CameraScreen does not duplicate the complete VoiceService.
 *
 * The existing VoiceService remains the voice engine for the app.
 */
private object VoiceServiceBridge {

    fun start(
        context: android.content.Context,
    ) {

        runCatching {
            VoiceService.start(context)
        }
    }
}

/**
 * Screen-capture bridge.
 *
 * ScreenCaptureService owns the actual MediaProjection session.
 */
private object ScreenCaptureBridge {

    fun request(
        context: android.content.Context,
    ) {

        runCatching {
            ScreenCaptureService.requestPermission(context)
        }
    }
}
