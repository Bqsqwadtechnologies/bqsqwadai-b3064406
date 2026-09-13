package com.bqsqwad.ai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicBoolean

class ScreenCaptureService : Service() {

    private val serviceScope =
        CoroutineScope(
            SupervisorJob() + Dispatchers.Default
        )

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null

    private var screenWidth = 720
    private var screenHeight = 1280
    private var screenDensity = 1

    private var lastAnalysisTime = 0L

    private val analysisRunning =
        AtomicBoolean(false)

    private val projectionCallback =
        object : MediaProjection.Callback() {

            override fun onStop() {
                stopCapture()
                stopSelf()
            }
        }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        when (intent?.action) {

            ACTION_START -> {

                val resultCode =
                    intent.getIntExtra(
                        EXTRA_RESULT_CODE,
                        -1
                    )

                val resultData =
                    intent.getParcelableExtraCompat<Intent>(
                        EXTRA_RESULT_DATA
                    )

                if (
                    resultCode == -1 ||
                    resultData == null
                ) {
                    stopSelf()
                    return START_NOT_STICKY
                }

                try {
                    startAsForegroundService()

                    startCapture(
                        resultCode,
                        resultData
                    )

                } catch (e: Exception) {

                    _error.value =
                        e.message
                            ?: "Unable to start screen vision."

                    stopCapture()
                    stopSelf()
                }
            }

            ACTION_STOP -> {
                stopCapture()
                stopSelf()
            }
        }

        return START_NOT_STICKY
    }

    private fun startAsForegroundService() {

        val notification =
            buildNotification()

        if (
            Build.VERSION.SDK_INT >=
            Build.VERSION_CODES.Q
        ) {

            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification,
                ServiceInfo
                    .FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            )

        } else {

            startForeground(
                NOTIFICATION_ID,
                notification
            )
        }
    }

    private fun startCapture(
        resultCode: Int,
        resultData: Intent
    ) {

        stopCapture()

        val manager =
            getSystemService(
                Context.MEDIA_PROJECTION_SERVICE
            ) as MediaProjectionManager

        val projection =
            manager.getMediaProjection(
                resultCode,
                resultData
            ) ?: run {
                stopSelf()
                return
            }

        mediaProjection = projection

        projection.registerCallback(
            projectionCallback,
            null
        )

        val metrics =
            resources.displayMetrics

        screenWidth =
            metrics.widthPixels
                .coerceAtMost(1440)

        screenHeight =
            metrics.heightPixels
                .coerceAtMost(2560)

        screenDensity =
            metrics.densityDpi

        imageReader =
            ImageReader.newInstance(
                screenWidth,
                screenHeight,
                PixelFormat.RGBA_8888,
                2
            )

        imageReader?.setOnImageAvailableListener(
            { reader ->
                processLatestImage(reader)
            },
            null
        )

        virtualDisplay =
            projection.createVirtualDisplay(
                "BQ Sqwad AI Screen Vision",
                screenWidth,
                screenHeight,
                screenDensity,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                imageReader?.surface,
                null,
                null
            )

        _running.value = true

        LiveCameraContext.setScreenActive(
            true
        )
    }

    private fun processLatestImage(
        reader: ImageReader
    ) {

        val image =
            try {
                reader.acquireLatestImage()
            } catch (_: Exception) {
                null
            } ?: return

        try {

            val now =
                System.currentTimeMillis()

            if (
                now - lastAnalysisTime <
                ANALYSIS_INTERVAL_MS
            ) {
                return
            }

            if (
                !analysisRunning.compareAndSet(
                    false,
                    true
                )
            ) {
                return
            }

            lastAnalysisTime = now

            val bitmap =
                imageToBitmap(image)

            if (bitmap == null) {
                analysisRunning.set(false)
                return
            }

            serviceScope.launch {

                try {
                    analyzeScreen(bitmap)

                } catch (e: Exception) {

                    _error.value =
                        e.message
                            ?: "Screen vision failed."

                } finally {

                    if (!bitmap.isRecycled) {
                        bitmap.recycle()
                    }

                    analysisRunning.set(false)
                }
            }

        } finally {
            image.close()
        }
    }

    private suspend fun analyzeScreen(
        bitmap: Bitmap
    ) {

        val userId =
            Backend.currentUserId()

        if (userId == "anonymous") {
            return
        }

        val dataUrl =
            LiveCameraVision.bitmapToDataUrl(
                bitmap = bitmap,
                quality = 72,
                maxDimension = 1280
            )

        val observation =
            LiveCameraVision.analyze(
                imageDataUrl = dataUrl,
                instruction =
                    SCREEN_INSTRUCTION
            )

        if (observation != null) {

            val text =
                observation.text.trim()

            if (text.isNotEmpty()) {

                _latestObservation.value =
                    text

                LiveCameraContext
                    .updateCameraObservation(
                        text
                    )
            }
        }
    }

    private fun imageToBitmap(
        image: Image
    ): Bitmap? {

        if (
            image.width <= 0 ||
            image.height <= 0
        ) {
            return null
        }

        val plane =
            image.planes
                .firstOrNull()
                ?: return null

        val buffer: ByteBuffer =
            plane.buffer

        val pixelStride =
            plane.pixelStride

        val rowStride =
            plane.rowStride

        if (
            pixelStride <= 0 ||
            rowStride <= 0
        ) {
            return null
        }

        val rowPadding =
            rowStride -
                pixelStride *
                image.width

        val bitmapWidth =
            image.width +
                rowPadding /
                pixelStride

        val bitmap =
            try {
                Bitmap.createBitmap(
                    bitmapWidth,
                    image.height,
                    Bitmap.Config.ARGB_8888
                )
            } catch (_: Exception) {
                return null
            }

        return try {

            buffer.rewind()

            bitmap.copyPixelsFromBuffer(
                buffer
            )

            if (
                bitmapWidth !=
                image.width
            ) {

                Bitmap.createBitmap(
                    bitmap,
                    0,
                    0,
                    image.width,
                    image.height
                ).also {
                    bitmap.recycle()
                }

            } else {
                bitmap
            }

        } catch (_: Exception) {

            bitmap.recycle()
            null
        }
    }

    private fun stopCapture() {

        _running.value = false

        try {
            imageReader
                ?.setOnImageAvailableListener(
                    null,
                    null
                )
        } catch (_: Exception) {
        }

        try {
            virtualDisplay?.release()
        } catch (_: Exception) {
        }

        virtualDisplay = null

        try {
            imageReader?.close()
        } catch (_: Exception) {
        }

        imageReader = null

        try {
            mediaProjection
                ?.unregisterCallback(
                    projectionCallback
                )
        } catch (_: Exception) {
        }

        try {
            mediaProjection?.stop()
        } catch (_: Exception) {
        }

        mediaProjection = null

        analysisRunning.set(false)

        LiveCameraContext.setScreenActive(
            false
        )
    }

    private fun buildNotification(): Notification {

        return NotificationCompat
            .Builder(
                this,
                CHANNEL_ID
            )
            .setSmallIcon(
                android.R.drawable.ic_menu_view
            )
            .setContentTitle(
                "BQ Sqwad AI"
            )
            .setContentText(
                "AI screen vision is active"
            )
            .setOngoing(true)
            .setCategory(
                NotificationCompat.CATEGORY_SERVICE
            )
            .setPriority(
                NotificationCompat.PRIORITY_LOW
            )
            .addAction(
                0,
                "Stop",
                stopPendingIntent()
            )
            .build()
    }

    private fun stopPendingIntent():
        PendingIntent {

        val intent =
            Intent(
                this,
                ScreenCaptureService::class.java
            ).apply {
                action = ACTION_STOP
            }

        return PendingIntent.getService(
            this,
            9001,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or
                if (
                    Build.VERSION.SDK_INT >=
                    Build.VERSION_CODES.M
                ) {
                    PendingIntent.FLAG_IMMUTABLE
                } else {
                    0
                }
        )
    }

    private fun createNotificationChannel() {

        if (
            Build.VERSION.SDK_INT <
            Build.VERSION_CODES.O
        ) {
            return
        }

        val manager =
            getSystemService(
                Context.NOTIFICATION_SERVICE
            ) as NotificationManager

        val channel =
            NotificationChannel(
                CHANNEL_ID,
                "BQ Sqwad AI Screen Vision",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description =
                    "Shows when permitted screen vision is active."
            }

        manager.createNotificationChannel(
            channel
        )
    }

    override fun onDestroy() {

        stopCapture()

        serviceScope.cancel()

        super.onDestroy()
    }

    override fun onBind(
        intent: Intent?
    ): IBinder? = null

    companion object {

        const val ACTION_START =
            "com.bqsqwad.ai.SCREEN_CAPTURE_START"

        const val ACTION_STOP =
            "com.bqsqwad.ai.SCREEN_CAPTURE_STOP"

        const val EXTRA_RESULT_CODE =
            "screen_result_code"

        const val EXTRA_RESULT_DATA =
            "screen_result_data"

        private const val CHANNEL_ID =
            "bq_sqwad_screen_vision"

        private const val NOTIFICATION_ID =
            4202

        private const val ANALYSIS_INTERVAL_MS =
            8000L

        private const val SCREEN_INSTRUCTION = """
            You are BQ Sqwad AI Screen Vision.

            Analyze only what is actually visible on the user's
            explicitly permitted device screen.

            Identify useful visible text, buttons, applications,
            pages, images, documents, interfaces, errors and menus.

            If the user is asking what they are looking at,
            explain the visible content clearly.

            Never claim to see anything outside the captured screen.
            Never invent information that is not visible.
            Keep the observation concise but useful.
        """

        private val _running =
            kotlinx.coroutines.flow.MutableStateFlow(
                false
            )

        val running =
            _running.asStateFlow()

        private val _latestObservation =
            kotlinx.coroutines.flow.MutableStateFlow<String?>(
                null
            )

        val latestObservation =
            _latestObservation.asStateFlow()

        private val _error =
            kotlinx.coroutines.flow.MutableStateFlow<String?>(
                null
            )

        val error =
            _error.asStateFlow()

        fun start(
            context: Context,
            resultCode: Int,
            resultData: Intent
        ) {

            val intent =
                Intent(
                    context,
                    ScreenCaptureService::class.java
                ).apply {

                    action =
                        ACTION_START

                    putExtra(
                        EXTRA_RESULT_CODE,
                        resultCode
                    )

                    putExtra(
                        EXTRA_RESULT_DATA,
                        resultData
                    )
                }

            ContextCompat
                .startForegroundService(
                    context,
                    intent
                )
        }

        fun stop(
            context: Context
        ) {

            val intent =
                Intent(
                    context,
                    ScreenCaptureService::class.java
                ).apply {
                    action = ACTION_STOP
                }

            context.startService(
                intent
            )
        }

        fun clearObservation() {

            _latestObservation.value =
                null

            LiveCameraContext
                .clearObservation()
        }
    }
}

private inline fun <reified T : android.os.Parcelable>
    Intent.getParcelableExtraCompat(
        key: String
    ): T? {

    return if (
        Build.VERSION.SDK_INT >=
        Build.VERSION_CODES.TIRAMISU
    ) {

        getParcelableExtra(
            key,
            T::class.java
        )

    } else {

        @Suppress("DEPRECATION")
        getParcelableExtra(key)
    }
}
