package com.bqsqwad.ai.ui

import android.Manifest
import android.content.pm.PackageManager
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.FlashOff
import androidx.compose.material.icons.filled.FlashOn
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.Executors

/**
 * Live camera. Point the phone at something, take the photo and ask about it —
 * the picture goes to the BQ Sqwad AI assistant, which answers in the chat.
 * Flip and flash both work on the real camera.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CameraScreen(onBack: () -> Unit, onCaptured: (String, String) -> Unit) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val executor = remember { Executors.newSingleThreadExecutor() }

    // Some Android devices (TVs, kiosk tablets, a few emulators) genuinely have no
    // camera. The app still installs and runs on them; this screen simply explains
    // itself instead of asking for a permission it can never use, or crashing when
    // CameraX finds no device.
    val hasCamera = remember {
        val pm = context.packageManager
        pm.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY) ||
            pm.hasSystemFeature(PackageManager.FEATURE_CAMERA) ||
            pm.hasSystemFeature(PackageManager.FEATURE_CAMERA_FRONT)
    }

    var granted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    val askPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted = it }
    LaunchedEffect(hasCamera) {
        if (hasCamera && !granted) askPermission.launch(Manifest.permission.CAMERA)
    }

    var question by remember { mutableStateOf("") }
    var back by remember { mutableStateOf(true) }
    var torch by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf<String?>(null) }

    val previewView = remember { PreviewView(context) }
    val imageCapture = remember { ImageCapture.Builder().build() }
    var camera by remember { mutableStateOf<androidx.camera.core.Camera?>(null) }

    LaunchedEffect(hasCamera, granted, back) {
        if (!hasCamera || !granted) return@LaunchedEffect
        val provider = runCatching {
            withContext(Dispatchers.IO) { ProcessCameraProvider.getInstance(context).get() }
        }.getOrElse {
            status = "This device has no camera BQ Sqwad AI can use."
            return@LaunchedEffect
        }
        val preview = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
        val selector =
            if (back) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
        runCatching {
            provider.unbindAll()
            camera = provider.bindToLifecycle(lifecycleOwner, selector, preview, imageCapture)
            camera?.cameraControl?.enableTorch(torch)
        }.onFailure { status = "The camera could not be started." }
    }

    LaunchedEffect(torch) { runCatching { camera?.cameraControl?.enableTorch(torch) } }
    DisposableEffect(Unit) { onDispose { executor.shutdown() } }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = { Text("Live camera") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = { torch = !torch }) {
                        Icon(
                            if (torch) Icons.Filled.FlashOn else Icons.Filled.FlashOff,
                            contentDescription = "Flash",
                        )
                    }
                    IconButton(onClick = { back = !back }) {
                        Icon(Icons.Filled.Cameraswitch, contentDescription = "Flip camera")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    titleContentColor = MaterialTheme.colorScheme.onBackground,
                ),
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (hasCamera && granted) {
                    AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())
                } else {
                    Text(
                        if (!hasCamera) {
                            "This device has no camera. Everything else in BQ Sqwad AI — chat, " +
                                "voice, history and your account — works as normal."
                        } else {
                            "Allow camera access to show BQ Sqwad AI what you are looking at."
                        },
                        modifier = Modifier.align(Alignment.Center).padding(24.dp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            status?.let {
                Text(
                    it,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                )
            }

            Row(
                Modifier.fillMaxWidth().padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedTextField(
                    value = question,
                    onValueChange = { question = it },
                    placeholder = { Text("What should I look at?") },
                    modifier = Modifier.weight(1f),
                    maxLines = 3,
                )
                FilledIconButton(
                    enabled = granted && !busy,
                    onClick = {
                        busy = true
                        status = null
                        val file = File(context.cacheDir, "shot_${System.currentTimeMillis()}.jpg")
                        imageCapture.takePicture(
                            ImageCapture.OutputFileOptions.Builder(file).build(),
                            executor,
                            object : ImageCapture.OnImageSavedCallback {
                                override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                                    val encoded = Base64.encodeToString(
                                        file.readBytes(),
                                        Base64.NO_WRAP,
                                    )
                                    file.delete()
                                    busy = false
                                    onCaptured(
                                        "data:image/jpeg;base64,$encoded",
                                        question.ifBlank { "What is in this photo?" },
                                    )
                                }

                                override fun onError(exception: ImageCaptureException) {
                                    busy = false
                                    status = "The photo could not be taken. Please try again."
                                }
                            },
                        )
                    },
                    modifier = Modifier.size(56.dp),
                ) {
                    Icon(Icons.Filled.PhotoCamera, contentDescription = "Take photo and ask")
                }
            }
        }
    }
}
