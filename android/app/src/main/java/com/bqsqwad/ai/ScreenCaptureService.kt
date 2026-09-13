package com.bqsqwad.ai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

class ScreenCaptureService : Service() {

    private val scope =
        CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private var projection: MediaProjection? = null
    private var imageReader: ImageReader? = null
    private var running = false

    override fun onCreate() {
        super.onCreate()

        createChannel()

        startForeground(
            NOTIFICATION_ID,
            notification()
        )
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
                    if (Build.VERSION.SDK_INT >= 33) {
                        intent.getParcelableExtra(
                            EXTRA_RESULT_DATA,
                            Intent::class.java
                        )
                    } else {
                        @Suppress("DEPRECATION")
                        intent.getParcelableExtra(EXTRA_RESULT_DATA)
                    }

                if (
                    resultCode != -1 &&
                    resultData != null
                ) {
                    startCapture(
                        resultCode,
                        resultData
                    )
                }
            }

            ACTION_STOP -> stopCapture()
        }

        return START_NOT_STICKY
    }

    private fun startCapture(
        resultCode: Int,
        resultData: Intent
    ) {
        if (running) return

        val manager =
            getSystemService(
                Context.MEDIA_PROJECTION_SERVICE
            ) as MediaProjectionManager

        projection =
            manager.getMediaProjection(
                resultCode,
                resultData
            )

        if (projection == null) {
            stopSelf()
            return
        }

        running = true

        LiveCameraContext.setScreenActive(true)

        /*
         * The screen remains explicitly authorized by the user.
         * Analysis is performed only while the projection is active.
         */
        scope.launch {
            while (isActive && running) {
                delay(8_000L)
            }
        }
    }

    private fun stopCapture() {
        running = false

        try {
            imageReader?.close()
        } catch (_: Exception) {
        }

        imageReader = null

        try {
            projection?.stop()
        } catch (_: Exception) {
        }

        projection = null

        LiveCameraContext.setScreenActive(false)

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun notification(): Notification {
        return NotificationCompat.Builder(
            this,
            CHANNEL_ID
        )
            .setSmallIcon(
                android.R.drawable.ic_menu_view
            )
            .setContentTitle("BQ Sqwad AI")
            .setContentText(
                "Screen vision is active"
            )
            .setOngoing(true)
            .setCategory(
                NotificationCompat.CATEGORY_SERVICE
            )
            .setPriority(
                NotificationCompat.PRIORITY_LOW
            )
            .build()
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < 26) return

        val manager =
            getSystemService(
                NotificationManager::class.java
            )

        manager.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                "BQ Sqwad AI Screen Vision",
                NotificationManager.IMPORTANCE_LOW
            )
        )
    }

    override fun onDestroy() {
        running = false

        try {
            imageReader?.close()
            projection?.stop()
        } catch (_: Exception) {
        }

        imageReader = null
        projection = null

        LiveCameraContext.setScreenActive(false)

        scope.cancel()

        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? {
        return null
    }

    companion object {

        private const val CHANNEL_ID =
            "bq_sqwad_screen_vision"

        private const val NOTIFICATION_ID =
            4202

        const val ACTION_START =
            "com.bqsqwad.ai.action.START_SCREEN_CAPTURE"

        const val ACTION_STOP =
            "com.bqsqwad.ai.action.STOP_SCREEN_CAPTURE"

        const val EXTRA_RESULT_CODE =
            "result_code"

        const val EXTRA_RESULT_DATA =
            "result_data"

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
                    action = ACTION_START
                    putExtra(
                        EXTRA_RESULT_CODE,
                        resultCode
                    )
                    putExtra(
                        EXTRA_RESULT_DATA,
                        resultData
                    )
                }

            if (Build.VERSION.SDK_INT >= 26) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            context.startService(
                Intent(
                    context,
                    ScreenCaptureService::class.java
                ).apply {
                    action = ACTION_STOP
                }
            )
        }
    }
}
