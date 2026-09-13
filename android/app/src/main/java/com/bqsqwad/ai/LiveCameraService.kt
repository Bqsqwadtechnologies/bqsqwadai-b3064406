package com.bqsqwad.ai

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.os.Build
import android.os.IBinder
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

class LiveCameraService : Service(), LifecycleOwner {

    private lateinit var lifecycleRegistry: LifecycleRegistry

    private val cameraExecutor =
        Executors.newSingleThreadExecutor()

    private val processing =
        AtomicBoolean(false)

    private val lastAnalysis =
        AtomicLong(0L)

    private var useFrontCamera = false

    override val lifecycle: Lifecycle
        get() = lifecycleRegistry

    override fun onCreate() {
        super.onCreate()

        lifecycleRegistry =
            LifecycleRegistry(this)

        lifecycleRegistry.handleLifecycleEvent(
            Lifecycle.Event.ON_CREATE
        )

        createNotificationChannel()

        startForeground(
            NOTIFICATION_ID,
            buildNotification()
        )

        lifecycleRegistry.handleLifecycleEvent(
            Lifecycle.Event.ON_START
        )

        bindCamera()
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        when (intent?.action) {

            ACTION_STOP -> {
                stopSelf()
                return START_NOT_STICKY
            }

            ACTION_FRONT -> {
                useFrontCamera = true
                bindCamera()
            }

            ACTION_REAR -> {
                useFrontCamera = false
                bindCamera()
            }
        }

        return START_STICKY
    }

    private fun bindCamera() {

        if (
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.CAMERA
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            stopSelf()
            return
        }

        val providerFuture =
            ProcessCameraProvider.getInstance(this)

        providerFuture.addListener(
            {
                try {

                    val provider =
                        providerFuture.get()

                    provider.unbindAll()

                    val selector =
                        if (useFrontCamera)
                            CameraSelector.DEFAULT_FRONT_CAMERA
                        else
                            CameraSelector.DEFAULT_BACK_CAMERA

                    if (!provider.hasCamera(selector)) {
                        return@addListener
                    }

                    val analysis =
                        ImageAnalysis.Builder()
                            .setBackpressureStrategy(
                                ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST
                            )
                            .build()

                    analysis.setAnalyzer(
                        cameraExecutor
                    ) { image ->

                        analyzeFrame(image)
                    }

                    provider.bindToLifecycle(
                        this,
                        selector,
                        analysis
                    )

                } catch (_: Exception) {
                    stopSelf()
                }
            },
            ContextCompat.getMainExecutor(this)
        )
    }

    private fun analyzeFrame(
        image: ImageProxy
    ) {

        val now =
            System.currentTimeMillis()

        // Don't continuously upload every frame.
        // Vision sampling is intentionally throttled.
        if (
            now - lastAnalysis.get() <
            ANALYSIS_INTERVAL_MS
        ) {
            image.close()
            return
        }

        if (
            !processing.compareAndSet(
                false,
                true
            )
        ) {
            image.close()
            return
        }

        lastAnalysis.set(now)

        try {

            val bitmap =
                image.toBitmap()

            val dataUrl =
                bitmap.toVisionDataUrl()

            LiveCameraVision.analyze(
                context = this,
                imageDataUrl = dataUrl,
                prompt =
                    """
                    You are the visual perception system
                    for BQ Sqwad AI Live Camera.

                    Examine this camera frame.

                    Report only useful changes or important
                    visible information.

                    Consider:
                    - objects
                    - people
                    - signs
                    - visible text
                    - surroundings
                    - road/environment information
                    - documents
                    - unusual changes

                    Do not invent information.
                    Be concise.
                    """.trimIndent()
            ) {
                processing.set(false)
            }

        } catch (_: Exception) {
            processing.set(false)
        } finally {
            image.close()
        }
    }

    private fun createNotificationChannel() {

        if (Build.VERSION.SDK_INT >=
            Build.VERSION_CODES.O
        ) {

            val channel =
                NotificationChannel(
                    CHANNEL_ID,
                    "BQ Sqwad AI Live Camera",
                    NotificationManager.IMPORTANCE_LOW
                )

            channel.description =
                "Shows when AI Live Camera is using the camera."

            val manager =
                getSystemService(
                    NotificationManager::class.java
                )

            manager.createNotificationChannel(
                channel
            )
        }
    }

    private fun buildNotification(): Notification {

        val stopIntent =
            Intent(
                this,
                LiveCameraService::class.java
            ).apply {
                action = ACTION_STOP
            }

        val stopPending =
            PendingIntent.getService(
                this,
                20,
                stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or
                    PendingIntent.FLAG_IMMUTABLE
            )

        return NotificationCompat.Builder(
            this,
            CHANNEL_ID
        )
            .setContentTitle(
                "BQ Sqwad AI Live Camera"
            )
            .setContentText(
                "AI vision is active"
            )
            .setSmallIcon(
                android.R.drawable.ic_menu_camera
            )
            .setOngoing(true)
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                "Stop",
                stopPending
            )
            .build()
    }

    override fun onDestroy() {

        lifecycleRegistry.handleLifecycleEvent(
            Lifecycle.Event.ON_STOP
        )

        lifecycleRegistry.handleLifecycleEvent(
            Lifecycle.Event.ON_DESTROY
        )

        cameraExecutor.shutdown()

        super.onDestroy()
    }

    override fun onBind(
        intent: Intent?
    ): IBinder? = null

    companion object {

        private const val CHANNEL_ID =
            "bq_live_camera"

        private const val NOTIFICATION_ID =
            6201

        private const val ANALYSIS_INTERVAL_MS =
            5000L

        private const val ACTION_STOP =
            "BQ_CAMERA_STOP"

        private const val ACTION_FRONT =
            "BQ_CAMERA_FRONT"

        private const val ACTION_REAR =
            "BQ_CAMERA_REAR"

        fun start(
            context: Context,
            useFrontCamera: Boolean
        ) {

            val intent =
                Intent(
                    context,
                    LiveCameraService::class.java
                ).apply {
                    action =
                        if (useFrontCamera)
                            ACTION_FRONT
                        else
                            ACTION_REAR
                }

            ContextCompat.startForegroundService(
                context,
                intent
            )
        }

        fun stop(
            context: Context
        ) {

            context.stopService(
                Intent(
                    context,
                    LiveCameraService::class.java
                )
            )
        }

        fun setCamera(
            context: Context,
            front: Boolean
        ) {

            val intent =
                Intent(
                    context,
                    LiveCameraService::class.java
                ).apply {
                    action =
                        if (front)
                            ACTION_FRONT
                        else
                            ACTION_REAR
                }

            ContextCompat.startForegroundService(
                context,
                intent
            )
        }
    }
}

private fun ImageProxy.toBitmap():
    android.graphics.Bitmap {

    val plane =
        planes.firstOrNull()
            ?: throw IllegalStateException(
                "No image plane"
            )

    val buffer =
        plane.buffer

    val bytes =
        ByteArray(buffer.remaining())

    buffer.get(bytes)

    return android.graphics.BitmapFactory
        .decodeByteArray(
            bytes,
            0,
            bytes.size
        )
        ?: throw IllegalStateException(
            "Unable to decode frame"
        )
}

private fun android.graphics.Bitmap
    .toVisionDataUrl(): String {

    val scaled =
        if (
            width > 1280 ||
            height > 1280
        ) {

            val scale =
                minOf(
                    1280f / width,
                    1280f / height
                )

            android.graphics.Bitmap
                .createScaledBitmap(
                    this,
                    (width * scale).toInt(),
                    (height * scale).toInt(),
                    true
                )

        } else {
            this
        }

    val output =
        ByteArrayOutputStream()

    scaled.compress(
        android.graphics.Bitmap.CompressFormat.JPEG,
        72,
        output
    )

    return "data:image/jpeg;base64," +
        android.util.Base64.encodeToString(
            output.toByteArray(),
            android.util.Base64.NO_WRAP
        )
}
