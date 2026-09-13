package com.bqsqwad.ai

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class ScreenCaptureService : Service() {

    private var projection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null

    private val executor =
        Executors.newSingleThreadExecutor()

    private val processing =
        AtomicBoolean(false)

    private var lastCapture =
        0L

    override fun onCreate() {
        super.onCreate()

        createNotificationChannel()

        val notification =
            NotificationCompat.Builder(
                this,
                CHANNEL_ID
            )
                .setContentTitle(
                    "BQ Sqwad AI Screen Vision"
                )
                .setContentText(
                    "Screen vision is active"
                )
                .setSmallIcon(
                    android.R.drawable.ic_menu_view
                )
                .setOngoing(true)
                .build()

        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            )
        } else {
            startForeground(
                NOTIFICATION_ID,
                notification
            )
        }
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        if (
            intent?.action == ACTION_STOP
        ) {
            stopSelf()
            return START_NOT_STICKY
        }

        val resultCode =
            intent?.getIntExtra(
                EXTRA_RESULT_CODE,
                Activity.RESULT_CANCELED
            )
                ?: Activity.RESULT_CANCELED

        val data =
            if (Build.VERSION.SDK_INT >= 33) {
                intent?.getParcelableExtra(
                    EXTRA_DATA,
                    Intent::class.java
                )
            } else {
                @Suppress("DEPRECATION")
                intent?.getParcelableExtra(
                    EXTRA_DATA
                )
            }

        if (
            resultCode != Activity.RESULT_OK ||
            data == null
        ) {
            stopSelf()
            return START_NOT_STICKY
        }

        startProjection(
            resultCode,
            data
        )

        return START_STICKY
    }

    private fun startProjection(
        resultCode: Int,
        data: Intent
    ) {

        if (projection != null) {
            return
        }

        val manager =
            getSystemService(
                Context.MEDIA_PROJECTION_SERVICE
            ) as MediaProjectionManager

        projection =
            manager.getMediaProjection(
                resultCode,
                data
            )

        projection?.registerCallback(
            object : MediaProjection.Callback() {

                override fun onStop() {
                    stopSelf()
                }
            },
            null
        )

        val metrics =
            resources.displayMetrics

        val width =
            metrics.widthPixels

        val height =
            metrics.heightPixels

        val density =
            metrics.densityDpi

        imageReader =
            ImageReader.newInstance(
                width,
                height,
                PixelFormat.RGBA_8888,
                2
            )

        imageReader?.setOnImageAvailableListener(
            { reader ->

                val now =
                    System.currentTimeMillis()

                if (
                    now - lastCapture <
                    CAPTURE_INTERVAL_MS
                ) {
                    reader.acquireLatestImage()
                        ?.close()
                    return@setOnImageAvailableListener
                }

                if (
                    !processing.compareAndSet(
                        false,
                        true
                    )
                ) {
                    reader.acquireLatestImage()
                        ?.close()
                    return@setOnImageAvailableListener
                }

                lastCapture = now

                val image =
                    reader.acquireLatestImage()

                if (image == null) {
                    processing.set(false)
                    return@setOnImageAvailableListener
                }

                executor.execute {

                    try {

                        val plane =
                            image.planes.first()

                        val buffer =
                            plane.buffer

                        val pixelStride =
                            plane.pixelStride

                        val rowStride =
                            plane.rowStride

                        val rowPadding =
                            rowStride -
                                pixelStride * width

                        val bitmapWidth =
                            width +
                                rowPadding /
                                pixelStride

                        val bitmap =
                            Bitmap.createBitmap(
                                bitmapWidth,
                                height,
                                Bitmap.Config.ARGB_8888
                            )

                        bitmap.copyPixelsFromBuffer(
                            buffer
                        )

                        val cropped =
                            Bitmap.createBitmap(
                                bitmap,
                                0,
                                0,
                                width,
                                height
                            )

                        val output =
                            ByteArrayOutputStream()

                        cropped.compress(
                            Bitmap.CompressFormat.JPEG,
                            70,
                            output
                        )

                        val base64 =
                            android.util.Base64
                                .encodeToString(
                                    output.toByteArray(),
                                    android.util.Base64.NO_WRAP
                                )

                        LiveCameraVision.analyze(
                            context = this,
                            imageDataUrl =
                                "data:image/jpeg;base64,$base64",
                            prompt =
                                """
                                You are BQ Sqwad AI's
                                screen vision system.

                                Analyze the visible device screen.

                                Identify useful visible:
                                - text
                                - buttons
                                - applications
                                - pages
                                - messages
                                - errors
                                - important visual information

                                Do not invent anything that
                                is not visible.

                                Keep the observation concise.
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

            },
            null
        )

        virtualDisplay =
            projection?.createVirtualDisplay(
                "BQ Sqwad AI Screen Vision",
                width,
                height,
                density,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                imageReader?.surface,
                null,
                null
            )
    }

    private fun createNotificationChannel() {

        if (
            Build.VERSION.SDK_INT >=
            Build.VERSION_CODES.O
        ) {

            val channel =
                NotificationChannel(
                    CHANNEL_ID,
                    "BQ Sqwad AI Screen Vision",
                    NotificationManager.IMPORTANCE_LOW
                )

            getSystemService(
                NotificationManager::class.java
            ).createNotificationChannel(
                channel
            )
        }
    }

    override fun onDestroy() {

        virtualDisplay?.release()
        virtualDisplay = null

        imageReader?.close()
        imageReader = null

        projection?.stop()
        projection = null

        executor.shutdown()

        super.onDestroy()
    }

    override fun onBind(
        intent: Intent?
    ): IBinder? = null

    companion object {

        private const val CHANNEL_ID =
            "bq_screen_vision"

        private const val NOTIFICATION_ID =
            6202

        private const val CAPTURE_INTERVAL_MS =
            5000L

        private const val ACTION_STOP =
            "BQ_SCREEN_VISION_STOP"

        private const val EXTRA_RESULT_CODE =
            "result_code"

        private const val EXTRA_DATA =
            "projection_data"

        fun start(
            context: Context,
            resultCode: Int,
            data: Intent
        ) {

            val intent =
                Intent(
                    context,
                    ScreenCaptureService::class.java
                ).apply {

                    putExtra(
                        EXTRA_RESULT_CODE,
                        resultCode
                    )

                    putExtra(
                        EXTRA_DATA,
                        data
                    )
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
                    ScreenCaptureService::class.java
                )
            )
        }
    }
}
