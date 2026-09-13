package com.bqsqwad.ai.ui

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.Settings
import android.view.Surface
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.animation.AnimatedVisibility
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.CenterFocusStrong
import androidx.compose.material.icons.filled.FlashOff
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.ScreenShare
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.ZoomIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.bqsqwad.ai.LiveCameraService
import com.bqsqwad.ai.ScreenCaptureService
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min

@OptIn(ExperimentalMaterial3Api::class)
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

    var microphoneGranted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    var frontCamera by remember { mutableStateOf(false) }
    var torchOn by remember { mutableStateOf(false) }
    var zoom by remember { mutableFloatStateOf(1f) }
    var aiWatching by remember { mutableStateOf(false) }
    var voiceEnabled by remember { mutableStateOf(false) }
    var screenVisionEnabled by remember { mutableStateOf(false) }
    var showTools by remember { mutableStateOf(false) }
    var showPermissionDialog by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf("Ready") }

    var camera by remember { mutableStateOf<Camera?>(null) }
    var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }

    val executor = remember {
        Executors.newSingleThreadExecutor()
    }

    val permissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestMultiplePermissions()
        ) { result ->
            cameraGranted =
                result[Manifest.permission.CAMERA] == true ||
                    ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.CAMERA
                    ) == PackageManager.PERMISSION_GRANTED

            microphoneGranted =
                result[Manifest.permission.RECORD_AUDIO] == true ||
                    ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED

            if (!cameraGranted) {
                showPermissionDialog = true
            }
        }

    val screenCaptureLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.StartActivityForResult()
        ) { result ->

            if (result.resultCode == Activity.RESULT_OK && result.data != null) {
                screenVisionEnabled = true

                ScreenCaptureService.start(
                    context = context,
                    resultCode = result.resultCode,
                    data = result.data!!
                )

                status = "Screen vision active"
            } else {
                screenVisionEnabled = false
                status = "Screen capture cancelled"
            }
        }

    LaunchedEffect(Unit) {
        if (!cameraGranted || !microphoneGranted) {
            permissionLauncher.launch(
                arrayOf(
                    Manifest.permission.CAMERA,
                    Manifest.permission.RECORD_AUDIO
                )
            )
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            executor.shutdown()
        }
    }

    fun startLiveCamera() {
        if (!cameraGranted) {
            permissionLauncher.launch(
                arrayOf(Manifest.permission.CAMERA)
            )
            return
        }

        aiWatching = true
        status = "AI eyes active"

        LiveCameraService.start(
            context = context,
            useFrontCamera = frontCamera
        )

        if (microphoneGranted) {
            voiceEnabled = true
        }
    }

    fun stopLiveCamera() {
        aiWatching = false
        voiceEnabled = false
        status = "Camera stopped"

        LiveCameraService.stop(context)
    }

    fun requestScreenVision() {
        val manager =
            context.getSystemService(
                Context.MEDIA_PROJECTION_SERVICE
            ) as android.media.projection.MediaProjectionManager

        screenCaptureLauncher.launch(
            manager.createScreenCaptureIntent()
        )
    }

    fun stopScreenVision() {
        screenVisionEnabled = false
        ScreenCaptureService.stop(context)
        status = "Screen vision stopped"
    }

    fun bindCamera(
        previewView: PreviewView
    ) {
        val providerFuture =
            ProcessCameraProvider.getInstance(context)

        providerFuture.addListener(
            {
                val provider = providerFuture.get()

                val selector =
                    if (frontCamera) {
                        CameraSelector.DEFAULT_FRONT_CAMERA
                    } else {
                        CameraSelector.DEFAULT_BACK_CAMERA
                    }

                if (!provider.hasCamera(selector)) {
                    status = "Camera unavailable"
                    return@addListener
                }

                val preview =
                    Preview.Builder()
                        .setTargetRotation(
                            previewView.display?.rotation
                                ?: Surface.ROTATION_0
                        )
                        .build()

                val capture =
                    ImageCapture.Builder()
                        .setCaptureMode(
                            ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY
                        )
                        .setTargetRotation(
                            previewView.display?.rotation
                                ?: Surface.ROTATION_0
                        )
                        .build()

                provider.unbindAll()

                camera =
                    provider.bindToLifecycle(
                        lifecycleOwner,
                        selector,
                        preview,
                        capture
                    )

                imageCapture = capture

                preview.setSurfaceProvider(
                    previewView.surfaceProvider
                )

                camera?.cameraControl?.setZoomRatio(zoom)

                if (torchOn &&
                    camera?.cameraInfo?.hasFlashUnit() == true
                ) {
                    camera?.cameraControl?.enableTorch(true)
                }
            },
            ContextCompat.getMainExecutor(context)
        )
    }

    fun captureAndAnalyze() {
        val capture = imageCapture ?: return

        status = "Scanning..."

        val output =
            ImageCapture.OutputFileOptions.Builder(
                context.cacheDir.resolve(
                    "live_camera_${System.currentTimeMillis()}.jpg"
                )
            ).build()

        capture.takePicture(
            output,
            executor,
            object : ImageCapture.OnImageSavedCallback {

                override fun onImageSaved(
                    outputFileResults:
                    ImageCapture.OutputFileResults
                ) {
                    val uri =
                        outputFileResults.savedUri

                    val file =
                        if (uri != null) {
                            context.contentResolver
                                .openInputStream(uri)
                                ?.use { input ->
                                    input.readBytes()
                                }
                        } else {
                            null
                        }

                    if (file == null) {
                        status = "Scan failed"
                        return
                    }

                    val bitmap =
                        BitmapFactory.decodeByteArray(
                            file,
                            0,
                            file.size
                        )

                    if (bitmap == null) {
                        status = "Invalid camera image"
                        return
                    }

                    val compressed =
                        bitmap.toDataUrl()

                    LiveCameraVision.analyze(
                        context = context,
                        imageDataUrl = compressed,
                        prompt =
                            "Analyze what the AI Live Camera sees. " +
                            "Identify useful visible objects, text, signs, " +
                            "scene information and anything important. " +
                            "Be concise and factual."
                    ) { result ->
                        status =
                            result ?: "Vision analysis completed"
                    }
                }

                override fun onError(
                    exception: ImageCaptureException
                ) {
                    status =
                        exception.message
                            ?: "Camera capture failed"
                }
            }
        )
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                MaterialTheme.colorScheme.background
            )
    ) {

        if (cameraGranted) {
            AndroidView(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(Unit) {
                        detectTransformGestures {
                                _, _, zoomChange, _ ->

                            val newZoom =
                                zoom * zoomChange

                            zoom =
                                newZoom.coerceIn(
                                    1f,
                                    camera?.cameraInfo
                                        ?.zoomState
                                        ?.value
                                        ?.maxZoomRatio
                                        ?: 10f
                                )

                            camera?.cameraControl
                                ?.setZoomRatio(zoom)
                        }
                    },
                factory = {
                    PreviewView(it).also { view ->
                        view.scaleType =
                            PreviewView.ScaleType.FILL_CENTER

                        bindCamera(view)
                    }
                },
                update = { view ->
                    bindCamera(view)
                }
            )
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter)
                .padding(16.dp)
        ) {

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement =
                    Arrangement.SpaceBetween,
                verticalAlignment =
                    Alignment.CenterVertically
            ) {

                Surface(
                    shape = RoundedCornerShape(30.dp)
                ) {
                    IconButton(
                        onClick = onBack
                    ) {
                        Icon(
                            Icons.Default.ArrowBack,
                            contentDescription = "Back"
                        )
                    }
                }

                Surface(
                    shape = RoundedCornerShape(30.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(
                            horizontal = 14.dp,
                            vertical = 8.dp
                        ),
                        verticalAlignment =
                            Alignment.CenterVertically
                    ) {
                        Icon(
                            Icons.Default.Visibility,
                            contentDescription = null
                        )

                        Spacer(
                            Modifier.size(6.dp)
                        )

                        Text(
                            "AI LIVE CAMERA"
                        )
                    }
                }

                Surface(
                    shape = RoundedCornerShape(30.dp)
                ) {
                    IconButton(
                        onClick = {
                            showTools = true
                        }
                    ) {
                        Icon(
                            Icons.Default.CenterFocusStrong,
                            contentDescription =
                                "Camera tools"
                        )
                    }
                }
            }

            Spacer(
                Modifier.height(12.dp)
            )

            Surface(
                shape = RoundedCornerShape(30.dp)
            ) {
                Row(
                    modifier = Modifier.padding(
                        horizontal = 14.dp,
                        vertical = 8.dp
                    ),
                    verticalAlignment =
                        Alignment.CenterVertically
                ) {

                    Box(
                        modifier = Modifier
                            .size(9.dp)
                            .clip(CircleShape)
                            .background(
                                if (aiWatching)
                                    MaterialTheme.colorScheme.primary
                                else
                                    MaterialTheme.colorScheme.outline
                            )
                    )

                    Spacer(
                        Modifier.size(8.dp)
                    )

                    Text(status)
                }
            }
        }

        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(16.dp),
            horizontalAlignment =
                Alignment.CenterHorizontally
        ) {

            AnimatedVisibility(
                visible = aiWatching
            ) {
                Surface(
                    shape = RoundedCornerShape(24.dp)
                ) {
                    Text(
                        text =
                            if (voiceEnabled)
                                "AI eyes + voice active"
                            else
                                "AI eyes active",
                        modifier = Modifier.padding(
                            horizontal = 16.dp,
                            vertical = 10.dp
                        )
                    )
                }
            }

            Spacer(
                Modifier.height(12.dp)
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement =
                    Arrangement.SpaceEvenly,
                verticalAlignment =
                    Alignment.CenterVertically
            ) {

                Surface(
                    shape = CircleShape
                ) {
                    IconButton(
                        onClick = {
                            frontCamera = !frontCamera

                            if (aiWatching) {
                                LiveCameraService.setCamera(
                                    context,
                                    frontCamera
                                )
                            }
                        }
                    ) {
                        Icon(
                            Icons.Default.Cameraswitch,
                            contentDescription =
                                "Switch camera"
                        )
                    }
                }

                Surface(
                    shape = CircleShape
                ) {
                    IconButton(
                        onClick = {
                            torchOn = !torchOn

                            camera?.cameraControl
                                ?.enableTorch(torchOn)
                        }
                    ) {
                        Icon(
                            if (torchOn)
                                Icons.Default.FlashOn
                            else
                                Icons.Default.FlashOff,
                            contentDescription =
                                "Torch"
                        )
                    }
                }

                Surface(
                    modifier = Modifier.size(76.dp),
                    shape = CircleShape
                ) {
                    IconButton(
                        onClick = {
                            if (aiWatching) {
                                stopLiveCamera()
                            } else {
                                startLiveCamera()
                            }
                        }
                    ) {
                        Icon(
                            if (aiWatching)
                                Icons.Default.Stop
                            else
                                Icons.Default.Visibility,
                            contentDescription =
                                if (aiWatching)
                                    "Stop AI eyes"
                                else
                                    "Start AI eyes",
                            modifier =
                                Modifier.size(34.dp)
                        )
                    }
                }

                Surface(
                    shape = CircleShape
                ) {
                    IconButton(
                        onClick = {
                            captureAndAnalyze()
                        }
                    ) {
                        Icon(
                            Icons.Default.PhotoCamera,
                            contentDescription =
                                "Scan"
                        )
                    }
                }

                Surface(
                    shape = CircleShape
                ) {
                    IconButton(
                        onClick = {
                            if (screenVisionEnabled) {
                                stopScreenVision()
                            } else {
                                requestScreenVision()
                            }
                        }
                    ) {
                        Icon(
                            Icons.Default.ScreenShare,
                            contentDescription =
                                "Screen vision"
                        )
                    }
                }
            }

            Spacer(
                Modifier.height(10.dp)
            )

            Card(
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(12.dp)
                ) {

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement =
                            Arrangement.SpaceBetween
                    ) {
                        Text("Zoom")

                        Text(
                            String.format(
                                "%.1fx",
                                zoom
                            )
                        )
                    }

                    Slider(
                        value = zoom,
                        onValueChange = {
                            zoom = it

                            camera?.cameraControl
                                ?.setZoomRatio(it)
                        },
                        valueRange = 1f..(
                            camera?.cameraInfo
                                ?.zoomState
                                ?.value
                                ?.maxZoomRatio
                                ?: 10f
                        )
                    )
                }
            }
        }
    }

    if (showTools) {
        ModalBottomSheet(
            onDismissRequest = {
                showTools = false
            }
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(20.dp)
            ) {

                Text(
                    "AI Live Camera",
                    style =
                        MaterialTheme.typography.headlineSmall
                )

                Spacer(
                    Modifier.height(8.dp)
                )

                Text(
                    "AI vision can use the camera and, with explicit permission, your screen."
                )

                Spacer(
                    Modifier.height(18.dp)
                )

                Button(
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        captureAndAnalyze()
                        showTools = false
                    }
                ) {
                    Text("SCAN & ASK AI")
                }

                Spacer(
                    Modifier.height(10.dp)
                )

                Button(
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        if (screenVisionEnabled) {
                            stopScreenVision()
                        } else {
                            requestScreenVision()
                        }

                        showTools = false
                    }
                ) {
                    Text(
                        if (screenVisionEnabled)
                            "STOP SCREEN VISION"
                        else
                            "ENABLE SCREEN VISION"
                    )
                }

                Spacer(
                    Modifier.height(10.dp)
                )

                Text(
                    "Camera zoom supports the physical camera's available zoom range. Digital zoom cannot create detail that the camera sensor did not capture.",
                    style =
                        MaterialTheme.typography.bodySmall
                )

                Spacer(
                    Modifier.height(30.dp)
                )
            }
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
                    "BQ Sqwad AI needs camera permission for AI Live Camera. Microphone permission is needed for voice interaction."
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        showPermissionDialog = false

                        val intent =
                            Intent(
                                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.parse(
                                    "package:${context.packageName}"
                                )
                            )

                        context.startActivity(intent)
                    }
                ) {
                    Text("OPEN SETTINGS")
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        showPermissionDialog = false
                    }
                ) {
                    Text("CANCEL")
                }
            }
        )
    }
}

private fun Bitmap.toDataUrl(): String {
    val stream =
        ByteArrayOutputStream()

    compress(
        Bitmap.CompressFormat.JPEG,
        78,
        stream
    )

    val bytes =
        stream.toByteArray()

    val base64 =
        android.util.Base64.encodeToString(
            bytes,
            android.util.Base64.NO_WRAP
        )

    return "data:image/jpeg;base64,$base64"
}
