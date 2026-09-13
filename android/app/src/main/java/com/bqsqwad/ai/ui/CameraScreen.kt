package com.bqsqwad.ai.ui

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.util.Base64
import android.view.MotionEvent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.FlashOff
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.FlipCameraAndroid
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.ZoomIn
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CameraScreen(
    onBack: () -> Unit,
    onCaptured: (String, String) -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current

    var hasPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.CAMERA
            ) == PackageManager.PERMISSION_GRANTED
        )
    }

    var camera by remember { mutableStateOf<Camera?>(null) }
    var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }
    var previewView by remember { mutableStateOf<PreviewView?>(null) }

    var lensFacing by remember {
        mutableStateOf(CameraSelector.LENS_FACING_BACK)
    }

    var torchOn by remember { mutableStateOf(false) }
    var zoom by remember { mutableFloatStateOf(1f) }
    var question by remember { mutableStateOf("") }
    var capturing by remember { mutableStateOf(false) }
    var cameraError by remember { mutableStateOf<String?>(null) }

    val permissionLauncher =
        rememberLauncherForActivityResult(
            ActivityResultContracts.RequestPermission()
        ) { granted ->
            hasPermission = granted

            if (!granted) {
                cameraError = "Camera permission is required for AI Live Camera."
            }
        }

    LaunchedEffect(Unit) {
        if (!hasPermission) {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            camera?.cameraControl?.enableTorch(false)
        }
    }

    Scaffold(
        containerColor = Color.Black,
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            "AI Live Camera",
                            color = Color.White,
                        )

                        Text(
                            "See the world with BQ Sqwad AI",
                            color = Color.White.copy(alpha = 0.65f),
                            style = MaterialTheme.typography.labelSmall,
                        )
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            Icons.Filled.ArrowBack,
                            contentDescription = "Back",
                            tint = Color.White,
                        )
                    }
                },
                actions = {
                    IconButton(
                        onClick = {
                            val current = camera ?: return@IconButton

                            if (current.cameraInfo.hasFlashUnit()) {
                                torchOn = !torchOn
                                current.cameraControl.enableTorch(torchOn)
                            }
                        },
                    ) {
                        Icon(
                            if (torchOn)
                                Icons.Filled.FlashOn
                            else
                                Icons.Filled.FlashOff,
                            contentDescription = "Torch",
                            tint = if (torchOn)
                                Color(0xFFFFD54F)
                            else
                                Color.White,
                        )
                    }

                    IconButton(
                        onClick = {
                            lensFacing =
                                if (lensFacing ==
                                    CameraSelector.LENS_FACING_BACK
                                ) {
                                    CameraSelector.LENS_FACING_FRONT
                                } else {
                                    CameraSelector.LENS_FACING_BACK
                                }

                            torchOn = false
                        },
                    ) {
                        Icon(
                            Icons.Filled.FlipCameraAndroid,
                            contentDescription = "Switch camera",
                            tint = Color.White,
                        )
                    }
                },
            )
        },
    ) { padding ->

        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .background(Color.Black),
        ) {

            if (hasPermission) {

                AndroidView(
                    modifier = Modifier
                        .fillMaxSize()
                        .pointerInput(Unit) {
                            detectTransformGestures { _, _, zoomChange, _ ->
                                val next =
                                    (zoom * zoomChange).coerceIn(1f, 8f)

                                zoom = next
                                camera?.cameraControl
                                    ?.setZoomRatio(next)
                            }
                        },
                    factory = {
                        PreviewView(it).apply {
                            implementationMode =
                                PreviewView.ImplementationMode.COMPATIBLE

                            scaleType =
                                PreviewView.ScaleType.FILL_CENTER
                        }
                    },
                    update = {
                        previewView = it
                    },
                )

                LaunchedEffect(
                    hasPermission,
                    lensFacing,
                    previewView,
                ) {
                    val view = previewView ?: return@LaunchedEffect

                    val providerFuture =
                        ProcessCameraProvider.getInstance(context)

                    providerFuture.addListener(
                        {
                            try {
                                val provider =
                                    providerFuture.get()

                                provider.unbindAll()

                                val selector =
                                    CameraSelector.Builder()
                                        .requireLensFacing(lensFacing)
                                        .build()

                                if (!provider.isCameraInfoSupported(selector)) {
                                    cameraError =
                                        "This camera is not available."
                                    return@addListener
                                }

                                val preview =
                                    Preview.Builder()
                                        .build()
                                        .also {
                                            it.setSurfaceProvider(
                                                view.surfaceProvider
                                            )
                                        }

                                val capture =
                                    ImageCapture.Builder()
                                        .setCaptureMode(
                                            ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY
                                        )
                                        .build()

                                val boundCamera =
                                    provider.bindToLifecycle(
                                        lifecycleOwner,
                                        selector,
                                        preview,
                                        capture,
                                    )

                                camera = boundCamera
                                imageCapture = capture

                                torchOn = false
                                zoom = 1f

                            } catch (e: Exception) {
                                cameraError =
                                    e.message ?: "Unable to start camera."
                            }
                        },
                        ContextCompat.getMainExecutor(context),
                    )
                }

                // AI visual center
                CameraAiOverlay()

                // Zoom indicator
                AnimatedVisibility(
                    visible = zoom > 1.01f,
                    modifier = Modifier
                        .align(Alignment.Center)
                        .padding(top = 130.dp),
                ) {
                    Surface(
                        shape = RoundedCornerShape(50.dp),
                        color = Color.Black.copy(alpha = 0.55f),
                    ) {
                        Row(
                            modifier = Modifier.padding(
                                horizontal = 14.dp,
                                vertical = 8.dp,
                            ),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Icon(
                                Icons.Filled.ZoomIn,
                                contentDescription = null,
                                tint = Color.White,
                                modifier = Modifier.size(16.dp),
                            )

                            Spacer(Modifier.width(6.dp))

                            Text(
                                "${"%.1f".format(zoom)}×",
                                color = Color.White,
                            )
                        }
                    }
                }

                // Bottom controls
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .padding(16.dp),
                ) {

                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(20.dp),
                        colors = CardDefaults.cardColors(
                            containerColor = Color.Black.copy(alpha = 0.68f),
                        ),
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                        ) {
                            OutlinedTextField(
                                value = question,
                                onValueChange = { question = it },
                                modifier = Modifier.fillMaxWidth(),
                                placeholder = {
                                    Text(
                                        "Ask BQ Sqwad AI about what you see",
                                        color = Color.White.copy(alpha = 0.55f),
                                    )
                                },
                                leadingIcon = {
                                    Icon(
                                        Icons.Filled.AutoAwesome,
                                        contentDescription = null,
                                        tint = Color(0xFF64B5F6),
                                    )
                                },
                                trailingIcon = {
                                    Icon(
                                        Icons.Filled.Mic,
                                        contentDescription = null,
                                        tint = Color.White.copy(alpha = 0.7f),
                                    )
                                },
                                shape = RoundedCornerShape(16.dp),
                            )

                            Spacer(Modifier.height(12.dp))

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement =
                                    Arrangement.Center,
                                verticalAlignment =
                                    Alignment.CenterVertically,
                            ) {
                                // Capture
                                Surface(
                                    modifier = Modifier.size(78.dp),
                                    shape = CircleShape,
                                    color = Color.White.copy(alpha = 0.15f),
                                ) {
                                    IconButton(
                                        onClick = {
                                            if (capturing) return@IconButton

                                            val capture =
                                                imageCapture
                                                    ?: return@IconButton

                                            capturing = true

                                            val file =
                                                File.createTempFile(
                                                    "bq_camera_",
                                                    ".jpg",
                                                    context.cacheDir,
                                                )

                                            val options =
                                                ImageCapture.OutputFileOptions
                                                    .Builder(file)
                                                    .build()

                                            capture.takePicture(
                                                options,
                                                ContextCompat.getMainExecutor(
                                                    context
                                                ),
                                                object :
                                                    ImageCapture.OnImageSavedCallback {

                                                    override fun onImageSaved(
                                                        outputFileResults:
                                                        ImageCapture.OutputFileResults
                                                    ) {
                                                        capturing = false

                                                        val dataUrl =
                                                            fileToDataUrl(
                                                                file
                                                            )

                                                        file.delete()

                                                        onCaptured(
                                                            dataUrl,
                                                            question.trim()
                                                                .ifBlank {
                                                                    "What can you see in this image?"
                                                                },
                                                        )
                                                    }

                                                    override fun onError(
                                                        exception:
                                                        ImageCaptureException
                                                    ) {
                                                        capturing = false
                                                        cameraError =
                                                            exception.message
                                                                ?: "Capture failed."
                                                        file.delete()
                                                    }
                                                },
                                            )
                                        },
                                    ) {
                                        Icon(
                                            Icons.Filled.PhotoCamera,
                                            contentDescription = "Capture",
                                            tint = Color.White,
                                            modifier = Modifier.size(34.dp),
                                        )
                                    }
                                )

                                Spacer(Modifier.width(20.dp))

                                Button(
                                    onClick = {
                                        if (capturing) return@Button

                                        val capture =
                                            imageCapture
                                                ?: return@Button

                                        capturing = true

                                        val file =
                                            File.createTempFile(
                                                "bq_ai_camera_",
                                                ".jpg",
                                                context.cacheDir,
                                            )

                                        val options =
                                            ImageCapture.OutputFileOptions
                                                .Builder(file)
                                                .build()

                                        capture.takePicture(
                                            options,
                                            ContextCompat.getMainExecutor(
                                                context
                                            ),
                                            object :
                                                ImageCapture.OnImageSavedCallback {

                                                override fun onImageSaved(
                                                    outputFileResults:
                                                    ImageCapture.OutputFileResults
                                                ) {
                                                    capturing = false

                                                    val dataUrl =
                                                        fileToDataUrl(file)

                                                    file.delete()

                                                    onCaptured(
                                                        dataUrl,
                                                        question.trim()
                                                            .ifBlank {
                                                                "Analyze what you see."
                                                            },
                                                    )
                                                }

                                                override fun onError(
                                                    exception:
                                                    ImageCaptureException
                                                ) {
                                                    capturing = false
                                                    cameraError =
                                                        exception.message
                                                            ?: "AI capture failed."
                                                    file.delete()
                                                }
                                            },
                                        )
                                    },
                                    enabled = !capturing,
                                    shape = RoundedCornerShape(16.dp),
                                ) {
                                    Icon(
                                        Icons.Filled.Send,
                                        contentDescription = null,
                                    )

                                    Spacer(Modifier.width(8.dp))

                                    Text(
                                        if (capturing)
                                            "Processing…"
                                        else
                                            "Ask AI",
                                    )
                                }
                            }
                        }
                    }
                }

            } else {
                CameraPermissionState(
                    onGrant = {
                        permissionLauncher.launch(
                            Manifest.permission.CAMERA
                        )
                    },
                    onBack = onBack,
                )
            }

            if (cameraError != null) {
                Surface(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(16.dp),
                    shape = RoundedCornerShape(14.dp),
                    color = Color.Black.copy(alpha = 0.75f),
                ) {
                    Text(
                        cameraError ?: "",
                        color = Color.White,
                        modifier = Modifier.padding(14.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun CameraAiOverlay() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(32.dp),
    ) {
        // Professional viewfinder corners
        CanvasCorners(
            modifier = Modifier.fillMaxSize(),
        )

        Surface(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 18.dp),
            shape = RoundedCornerShape(50.dp),
            color = Color.Black.copy(alpha = 0.5f),
        ) {
            Row(
                modifier = Modifier.padding(
                    horizontal = 14.dp,
                    vertical = 7.dp,
                ),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    Icons.Filled.AutoAwesome,
                    contentDescription = null,
                    tint = Color(0xFF64B5F6),
                    modifier = Modifier.size(16.dp),
                )

                Spacer(Modifier.width(6.dp))

                Text(
                    "BQ SQWAD AI",
                    color = Color.White,
                    style = MaterialTheme.typography.labelMedium,
                )
            }
        }
    }
}

@Composable
private fun CanvasCorners(
    modifier: Modifier,
) {
    androidx.compose.foundation.Canvas(
        modifier = modifier,
    ) {
        val length = 55.dp.toPx()
        val stroke = 4.dp.toPx()

        val color = Color.White.copy(alpha = 0.85f)

        // top-left
        drawLine(color, androidx.compose.ui.geometry.Offset(0f, length),
            androidx.compose.ui.geometry.Offset(0f, 0f), stroke)
        drawLine(color, androidx.compose.ui.geometry.Offset(0f, 0f),
            androidx.compose.ui.geometry.Offset(length, 0f), stroke)

        // top-right
        drawLine(color, androidx.compose.ui.geometry.Offset(size.width - length, 0f),
            androidx.compose.ui.geometry.Offset(size.width, 0f), stroke)
        drawLine(color, androidx.compose.ui.geometry.Offset(size.width, 0f),
            androidx.compose.ui.geometry.Offset(size.width, length), stroke)

        // bottom-left
        drawLine(color, androidx.compose.ui.geometry.Offset(0f, size.height - length),
            androidx.compose.ui.geometry.Offset(0f, size.height), stroke)
        drawLine(color, androidx.compose.ui.geometry.Offset(0f, size.height),
            androidx.compose.ui.geometry.Offset(length, size.height), stroke)

        // bottom-right
        drawLine(color, androidx.compose.ui.geometry.Offset(size.width - length, size.height),
            androidx.compose.ui.geometry.Offset(size.width, size.height), stroke)
        drawLine(color, androidx.compose.ui.geometry.Offset(size.width, size.height),
            androidx.compose.ui.geometry.Offset(size.width, size.height - length), stroke)
    }
}

@Composable
private fun CameraPermissionState(
    onGrant: () -> Unit,
    onBack: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(30.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(
            Icons.Filled.PhotoCamera,
            contentDescription = null,
            modifier = Modifier.size(70.dp),
            tint = MaterialTheme.colorScheme.primary,
        )

        Spacer(Modifier.height(18.dp))

        Text(
            "AI Live Camera",
            style = MaterialTheme.typography.headlineSmall,
        )

        Spacer(Modifier.height(8.dp))

        Text(
            "Allow camera access so BQ Sqwad AI can understand images and what you show it.",
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        Spacer(Modifier.height(24.dp))

        Button(onClick = onGrant) {
            Text("Allow Camera")
        }

        Spacer(Modifier.height(8.dp))

        IconButton(onClick = onBack) {
            Icon(
                Icons.Filled.ArrowBack,
                contentDescription = "Back",
            )
        }
    }
}

private fun fileToDataUrl(
    file: File,
): String {
    val bitmap = BitmapFactory.decodeFile(file.absolutePath)
        ?: throw IllegalStateException("Unable to read captured image")

    val rotated = bitmap

    val output = ByteArrayOutputStream()

    rotated.compress(
        Bitmap.CompressFormat.JPEG,
        82,
        output,
    )

    val encoded = Base64.encodeToString(
        output.toByteArray(),
        Base64.NO_WRAP,
    )

    rotated.recycle()

    return "data:image/jpeg;base64,$encoded"
}
