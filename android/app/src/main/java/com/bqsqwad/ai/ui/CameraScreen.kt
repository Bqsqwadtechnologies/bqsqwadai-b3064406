package com.bqsqwad.ai.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.CenterFocusStrong
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.ScreenShare
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SwitchCamera
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.filled.ZoomIn
import androidx.compose.material.icons.filled.ZoomOut
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.bqsqwad.ai.LiveCameraContext
import com.bqsqwad.ai.LiveCameraController
import com.bqsqwad.ai.ScreenCaptureService
import com.bqsqwad.ai.VoiceService
import kotlinx.coroutines.flow.collectLatest

@androidx.compose.runtime.Composable
fun CameraScreen(
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var cameraGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.CAMERA
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    var micGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    var frontCamera by remember {
        mutableStateOf(false)
    }

    var torchEnabled by remember {
        mutableStateOf(false)
    }

    var aiEyesEnabled by remember {
        mutableStateOf(true)
    }

    var voiceEnabled by remember {
        mutableStateOf(false)
    }

    var screenEnabled by remember {
        mutableStateOf(false)
    }

    var zoom by remember {
        mutableFloatStateOf(1f)
    }

    var maxZoom by remember {
        mutableFloatStateOf(8f)
    }

    var observation by remember {
        mutableStateOf<String?>(null)
    }

    var errorMessage by remember {
        mutableStateOf<String?>(null)
    }

    var showPermissionDialog by remember {
        mutableStateOf(false)
    }

    var cameraReady by remember {
        mutableStateOf(false)
    }

    var backgroundMode by remember {
        mutableStateOf(false)
    }

    val visualObservation by
        LiveCameraContext.latestObservation
            .collectAsState()

    val cameraActive by
        LiveCameraContext.cameraActive
            .collectAsState()

    val screenActive by
        LiveCameraContext.screenActive
            .collectAsState()

    val cameraPermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            cameraGranted = granted

            if (!granted) {
                errorMessage =
                    "Camera permission is required for AI Live Camera."
            }
        }

    val microphonePermissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            micGranted = granted

            if (!granted) {
                voiceEnabled = false
                errorMessage =
                    "Microphone permission is required for AI Live Voice."
            } else {
                VoiceService.start(context)
            }
        }

    val screenCaptureLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.StartActivityForResult()
        ) { result ->

            if (
                result.resultCode == Activity.RESULT_OK &&
                result.data != null
            ) {

                try {

                    ScreenCaptureService.start(
                        context = context,
                        resultCode = result.resultCode,
                        resultData = result.data!!
                    )

                    screenEnabled = true

                } catch (e: Exception) {

                    screenEnabled = false

                    errorMessage =
                        e.message
                            ?: "Unable to start screen vision."
                }

            } else {

                screenEnabled = false
            }
        }

    val previewView =
        remember {
            PreviewView(context).apply {
                implementationMode =
                    PreviewView.ImplementationMode.COMPATIBLE

                scaleType =
                    PreviewView.ScaleType.FILL_CENTER
            }
        }

    val controller =
        remember(
            context,
            lifecycleOwner,
            previewView
        ) {

            LiveCameraController(
                context = context,
                lifecycleOwner = lifecycleOwner,
                previewView = previewView,
                onObservation = { text ->
                    observation = text
                },
                onError = { message ->
                    errorMessage = message
                },
                onCameraReady = { maximum ->
                    cameraReady = true
                    maxZoom =
                        maximum.coerceAtLeast(1f)

                    zoom =
                        zoom.coerceIn(
                            1f,
                            maxZoom
                        )
                }
            )
        }

    LaunchedEffect(
        cameraGranted
    ) {

        if (cameraGranted) {

            controller.bind(
                frontCamera = frontCamera
            )

            controller.attachTapToFocus()
        }
    }

    LaunchedEffect(
        aiEyesEnabled
    ) {
        controller.setAiEyesEnabled(
            aiEyesEnabled
        )
    }

    LaunchedEffect(
        torchEnabled
    ) {
        if (cameraGranted) {
            controller.setTorch(
                torchEnabled
            )
        }
    }

    LaunchedEffect(
        zoom
    ) {
        if (cameraGranted) {
            controller.setZoom(
                zoom
            )
        }
    }

    LaunchedEffect(
        visualObservation
    ) {
        if (!visualObservation.isNullOrBlank()) {
            observation =
                visualObservation
        }
    }

    DisposableEffect(
        lifecycleOwner
    ) {

        val observer =
            LifecycleEventObserver { _, event ->

                when (event) {

                    Lifecycle.Event.ON_RESUME -> {

                        if (
                            cameraGranted &&
                            !backgroundMode
                        ) {
                            controller.bind(
                                frontCamera =
                                    frontCamera
                            )
                        }
                    }

                    Lifecycle.Event.ON_PAUSE -> {

                        if (!backgroundMode) {
                            controller.stop()
                        }
                    }

                    Lifecycle.Event.ON_DESTROY -> {

                        controller.release()

                        if (voiceEnabled) {
                            VoiceService.stop(
                                context
                            )
                        }

                        if (screenActive) {
                            ScreenCaptureService.stop(
                                context
                            )
                        }
                    }

                    else -> Unit
                }
            }

        lifecycleOwner.lifecycle
            .addObserver(observer)

        onDispose {

            lifecycleOwner.lifecycle
                .removeObserver(observer)

            controller.release()

            if (voiceEnabled) {
                VoiceService.stop(
                    context
                )
            }

            if (screenActive) {
                ScreenCaptureService.stop(
                    context
                )
            }
        }
    }

    DisposableEffect(Unit) {

        val activity =
            context as? Activity

        activity?.window?.addFlags(
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        )

        WindowCompat.setDecorFitsSystemWindows(
            activity?.window ?: return@DisposableEffect onDispose {},
            false
        )

        onDispose {

            activity?.window?.clearFlags(
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            )

            WindowCompat.setDecorFitsSystemWindows(
                activity.window,
                true
            )
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
    ) {

        CameraPreview(
            previewView = previewView,
            modifier = Modifier.fillMaxSize()
        )

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Color.Black.copy(
                        alpha = 0.08f
                    )
                )
        )

        CameraTopBar(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .statusBarsPadding()
                .padding(
                    horizontal = 12.dp,
                    vertical = 8.dp
                ),
            cameraActive = cameraActive,
            onBack = {

                if (screenActive) {
                    ScreenCaptureService.stop(
                        context
                    )
                    screenEnabled = false
                }

                if (voiceEnabled) {
                    VoiceService.stop(
                        context
                    )
                    voiceEnabled = false
                }

                controller.stop()
                onBack()
            },
            onSwitchCamera = {

                frontCamera =
                    !frontCamera

                controller.switchCamera()
            }
        )

        AnimatedVisibility(
            visible =
                aiEyesEnabled &&
                    !observation.isNullOrBlank(),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(
                    top = 105.dp,
                    start = 18.dp,
                    end = 18.dp
                )
        ) {

            ObservationCard(
                text =
                    observation
                        ?: "",
                onClose = {
                    observation = null
                }
            )
        }

        Column(
            modifier = Modifier
                .align(Alignment.CenterEnd)
                .padding(
                    end = 14.dp
                ),
            verticalArrangement =
                Arrangement.spacedBy(12.dp),
            horizontalAlignment =
                Alignment.CenterHorizontally
        ) {

            CameraCircleButton(
                icon =
                    if (aiEyesEnabled)
                        Icons.Default.Visibility
                    else
                        Icons.Default.VisibilityOff,
                label =
                    if (aiEyesEnabled)
                        "AI"
                    else
                        "AI",
                active = aiEyesEnabled,
                onClick = {
                    aiEyesEnabled =
                        !aiEyesEnabled
                }
            )

            CameraCircleButton(
                icon =
                    if (torchEnabled)
                        Icons.Default.FlashOn
                    else
                        Icons.Default.Bolt,
                label = "Light",
                active = torchEnabled,
                onClick = {
                    torchEnabled =
                        !torchEnabled
                }
            )

            CameraCircleButton(
                icon =
                    Icons.Default.CenterFocusStrong,
                label = "Focus",
                active = false,
                onClick = {
                    controller.tapToFocus(
                        previewView.width / 2f,
                        previewView.height / 2f
                    )
                }
            )

            CameraCircleButton(
                icon =
                    Icons.Default.Search,
                label = "Scan",
                active = false,
                onClick = {
                    controller.requestScan()
                }
            )
        }

        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(
                    start = 18.dp,
                    end = 18.dp,
                    bottom = 18.dp
                ),
            horizontalAlignment =
                Alignment.CenterHorizontally
        ) {

            ZoomControl(
                zoom = zoom,
                maxZoom = maxZoom,
                onZoomChange = {
                    zoom = it
                }
            )

            Spacer(
                modifier = Modifier.height(14.dp)
            )

            Row(
                modifier =
                    Modifier.fillMaxWidth(),
                horizontalArrangement =
                    Arrangement.SpaceBetween,
                verticalAlignment =
                    Alignment.CenterVertically
            ) {

                CameraCircleButton(
                    icon =
                        if (voiceEnabled)
                            Icons.Default.Mic
                        else
                            Icons.Default.MicOff,
                    label = "Voice",
                    active = voiceEnabled,
                    onClick = {

                        if (voiceEnabled) {

                            VoiceService.stop(
                                context
                            )

                            voiceEnabled =
                                false

                        } else {

                            if (micGranted) {

                                VoiceService.start(
                                    context
                                )

                                voiceEnabled =
                                    true

                            } else {

                                microphonePermissionLauncher
                                    .launch(
                                        Manifest.permission.RECORD_AUDIO
                                    )
                            }
                        }
                    }
                )

                Surface(
                    modifier = Modifier
                        .size(78.dp),
                    shape = CircleShape,
                    color =
                        if (aiEyesEnabled)
                            Color.White
                        else
                            Color.LightGray,
                    onClick = {
                        controller.requestScan()
                    }
                ) {

                    Box(
                        contentAlignment =
                            Alignment.Center
                    ) {

                        Icon(
                            imageVector =
                                Icons.Default.CameraAlt,
                            contentDescription =
                                "Scan",
                            tint =
                                Color.Black,
                            modifier =
                                Modifier.size(32.dp)
                        )
                    }
                }

                CameraCircleButton(
                    icon =
                        Icons.Default.ScreenShare,
                    label =
                        if (screenEnabled)
                            "Screen"
                        else
                            "Screen",
                    active = screenEnabled,
                    onClick = {

                        if (screenEnabled) {

                            ScreenCaptureService.stop(
                                context
                            )

                            screenEnabled =
                                false

                        } else {

                            val manager =
                                context.getSystemService(
                                    Context.MEDIA_PROJECTION_SERVICE
                                ) as android.media.projection.MediaProjectionManager

                            screenCaptureLauncher.launch(
                                manager.createScreenCaptureIntent()
                            )
                        }
                    }
                )
            }

            Spacer(
                modifier = Modifier.height(10.dp)
            )

            if (
                !cameraGranted
            ) {

                Button(
                    onClick = {
                        cameraPermissionLauncher
                            .launch(
                                Manifest.permission.CAMERA
                            )
                    }
                ) {
                    Text(
                        "Allow Camera"
                    )
                }
            }

            if (
                !cameraReady &&
                cameraGranted
            ) {

                Text(
                    text =
                        "Starting AI camera…",
                    color =
                        Color.White.copy(
                            alpha = 0.75f
                        )
                )
            }
        }

        if (
            backgroundMode
        ) {

            Surface(
                modifier = Modifier
                    .align(
                        Alignment.BottomCenter
                    )
                    .padding(
                        bottom = 125.dp
                    ),
                shape =
                    RoundedCornerShape(50.dp),
                color =
                    Color.Black.copy(
                        alpha = 0.75f
                    )
            ) {

                Text(
                    text =
                        "AI eyes running in background",
                    color =
                        Color.White,
                    modifier =
                        Modifier.padding(
                            horizontal = 16.dp,
                            vertical = 9.dp
                        )
                )
            }
        }

        errorMessage?.let { message ->

            Surface(
                modifier = Modifier
                    .align(
                        Alignment.BottomCenter
                    )
                    .padding(
                        bottom = 210.dp,
                        start = 18.dp,
                        end = 18.dp
                    ),
                shape =
                    RoundedCornerShape(16.dp),
                color =
                    Color(0xCC202020)
            ) {

                Row(
                    modifier =
                        Modifier.padding(
                            start = 16.dp,
                            end = 8.dp,
                            top = 10.dp,
                            bottom = 10.dp
                        ),
                    verticalAlignment =
                        Alignment.CenterVertically
                ) {

                    Text(
                        text = message,
                        color =
                            Color.White,
                        modifier =
                            Modifier.weight(1f)
                    )

                    IconButton(
                        onClick = {
                            errorMessage = null
                        }
                    ) {

                        Icon(
                            imageVector =
                                Icons.Default.Close,
                            contentDescription =
                                "Close",
                            tint =
                                Color.White
                        )
                    }
                }
            }
        }
    }

    if (
        !cameraGranted &&
        showPermissionDialog
    ) {

        AlertDialog(
            onDismissRequest = {
                showPermissionDialog =
                    false
            },
            title = {
                Text(
                    "Camera permission"
                )
            },
            text = {
                Text(
                    "BQ Sqwad AI needs camera permission to use Live Camera."
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        showPermissionDialog =
                            false

                        cameraPermissionLauncher
                            .launch(
                                Manifest.permission.CAMERA
                            )
                    }
                ) {
                    Text(
                        "Allow"
                    )
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        showPermissionDialog =
                            false
                    }
                ) {
                    Text(
                        "Cancel"
                    )
                }
            }
        )
    }
}

@androidx.compose.runtime.Composable
private fun CameraPreview(
    previewView: PreviewView,
    modifier: Modifier = Modifier
) {

    androidx.compose.ui.viewinterop.AndroidView(
        modifier = modifier.pointerInput(Unit) {

            detectTapGestures { offset ->
                previewView.performClick()

                previewView.dispatchTouchEvent(
                    MotionEvent.obtain(
                        android.os.SystemClock.uptimeMillis(),
                        android.os.SystemClock.uptimeMillis(),
                        MotionEvent.ACTION_UP,
                        offset.x,
                        offset.y,
                        0
                    )
                )
            }
        },
        factory = {
            previewView
        }
    )
}

@androidx.compose.runtime.Composable
private fun CameraTopBar(
    modifier: Modifier,
    cameraActive: Boolean,
    onBack: () -> Unit,
    onSwitchCamera: () -> Unit
) {

    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement =
            Arrangement.SpaceBetween,
        verticalAlignment =
            Alignment.CenterVertically
    ) {

        Surface(
            shape = CircleShape,
            color =
                Color.Black.copy(
                    alpha = 0.55f
                ),
            onClick = onBack
        ) {

            Icon(
                imageVector =
                    Icons.Default.Close,
                contentDescription =
                    "Back",
                tint =
                    Color.White,
                modifier =
                    Modifier.padding(
                        12.dp
                    )
            )
        }

        Row(
            verticalAlignment =
                Alignment.CenterVertically
        ) {

            if (cameraActive) {

                val transition =
                    rememberInfiniteTransition(
                        label = "live"
                    )

                val alpha by
                    transition.animateFloat(
                        initialValue = 0.35f,
                        targetValue = 1f,
                        animationSpec =
                            infiniteRepeatable(
                                animation =
                                    tween(800),
                                repeatMode =
                                    RepeatMode.Reverse
                            ),
                        label = "liveAlpha"
                    )

                Box(
                    modifier = Modifier
                        .size(9.dp)
                        .background(
                            Color.Red.copy(
                                alpha = alpha
                            ),
                            CircleShape
                        )
                )

                Spacer(
                    modifier =
                        Modifier.size(6.dp)
                )

                Text(
                    text = "LIVE",
                    color =
                        Color.White,
                    fontWeight =
                        FontWeight.Bold
                )
            }
        }

        Surface(
            shape = CircleShape,
            color =
                Color.Black.copy(
                    alpha = 0.55f
                ),
            onClick = onSwitchCamera
        ) {

            Icon(
                imageVector =
                    Icons.Default.SwitchCamera,
                contentDescription =
                    "Switch camera",
                tint =
                    Color.White,
                modifier =
                    Modifier.padding(
                        12.dp
                    )
            )
        }
    }
}

@androidx.compose.runtime.Composable
private fun ObservationCard(
    text: String,
    onClose: () -> Unit
) {

    Surface(
        modifier =
            Modifier.fillMaxWidth(),
        shape =
            RoundedCornerShape(20.dp),
        color =
            Color.Black.copy(
                alpha = 0.76f
            )
    ) {

        Column(
            modifier =
                Modifier.padding(16.dp)
        ) {

            Row(
                modifier =
                    Modifier.fillMaxWidth(),
                horizontalArrangement =
                    Arrangement.SpaceBetween,
                verticalAlignment =
                    Alignment.CenterVertically
            ) {

                Row(
                    verticalAlignment =
                        Alignment.CenterVertically
                ) {

                    Icon(
                        imageVector =
                            Icons.Default.Visibility,
                        contentDescription =
                            null,
                        tint =
                            Color.White,
                        modifier =
                            Modifier.size(19.dp)
                    )

                    Spacer(
                        modifier =
                            Modifier.size(7.dp)
                    )

                    Text(
                        text =
                            "BQ Sqwad AI Eyes",
                        color =
                            Color.White,
                        fontWeight =
                            FontWeight.Bold
                    )
                }

                IconButton(
                    onClick = onClose
                ) {

                    Icon(
                        imageVector =
                            Icons.Default.Close,
                        contentDescription =
                            "Close",
                        tint =
                            Color.White
                    )
                }
            }

            Spacer(
                modifier =
                    Modifier.height(6.dp)
            )

            Text(
                text = text,
                color =
                    Color.White.copy(
                        alpha = 0.92f
                    )
            )
        }
    }
}

@androidx.compose.runtime.Composable
private fun CameraCircleButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    active: Boolean,
    onClick: () -> Unit
) {

    Column(
        horizontalAlignment =
            Alignment.CenterHorizontally
    ) {

        Surface(
            modifier =
                Modifier.size(52.dp),
            shape =
                CircleShape,
            color =
                if (active)
                    Color.White.copy(
                        alpha = 0.95f
                    )
                else
                    Color.Black.copy(
                        alpha = 0.58f
                    ),
            onClick = onClick
        ) {

            Box(
                contentAlignment =
                    Alignment.Center
            ) {

                Icon(
                    imageVector = icon,
                    contentDescription = label,
                    tint =
                        if (active)
                            Color.Black
                        else
                            Color.White,
                    modifier =
                        Modifier.size(24.dp)
                )
            }
        }

        Spacer(
            modifier =
                Modifier.height(3.dp)
        )

        Text(
            text = label,
            color =
                Color.White,
            fontWeight =
                FontWeight.Medium
        )
    }
}

@androidx.compose.runtime.Composable
private fun ZoomControl(
    zoom: Float,
    maxZoom: Float,
    onZoomChange: (Float) -> Unit
) {

    Row(
        modifier =
            Modifier.fillMaxWidth(),
        verticalAlignment =
            Alignment.CenterVertically
    ) {

        Icon(
            imageVector =
                Icons.Default.ZoomOut,
            contentDescription =
                "Zoom out",
            tint =
                Color.White,
            modifier =
                Modifier.size(20.dp)
        )

        Slider(
            value =
                zoom.coerceIn(
                    1f,
                    maxZoom.coerceAtLeast(1f)
                ),
            onValueChange =
                onZoomChange,
            valueRange =
                1f..maxZoom.coerceAtLeast(1.01f),
            modifier =
                Modifier.weight(1f)
        )

        Icon(
            imageVector =
                Icons.Default.ZoomIn,
            contentDescription =
                "Zoom in",
            tint =
                Color.White,
            modifier =
                Modifier.size(20.dp)
        )

        Text(
            text =
                String.format(
                    "%.1fx",
                    zoom
                ),
            color =
                Color.White,
            modifier =
                Modifier.padding(
                    start = 8.dp
                )
        )
    }
}
