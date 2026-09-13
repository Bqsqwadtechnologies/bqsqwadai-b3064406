package com.bqsqwad.ai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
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

class LiveCameraService : Service() {

    private val serviceScope =
        CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var running = false

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()

        try {
            startForeground(
                NOTIFICATION_ID,
                createNotification()
            )
        } catch (e: Exception) {
            stopSelf()
        }
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        when (intent?.action) {
            ACTION_START -> startCameraService()
            ACTION_STOP -> stopCameraService()
        }

        return START_NOT_STICKY
    }

    private fun startCameraService() {
        if (running) return

        running = true

        LiveCameraContext.setCameraActive(true)

        serviceScope.launch {
            while (isActive && running) {
                /*
                 * The actual CameraX camera remains owned by the
                 * camera screen/controller. This foreground service
                 * keeps the Live Camera session represented while the
                 * app is allowed to continue operating in the background.
                 *
                 * Vision analysis is performed by LiveCameraController
                 * and LiveCameraVision when camera frames are available.
                 */

                delay(1_000L)
            }
        }
    }

    private fun stopCameraService() {
        running = false

        LiveCameraContext.setCameraActive(false)

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun createNotification(): Notification {
        return NotificationCompat.Builder(
            this,
            CHANNEL_ID
        )
            .setSmallIcon(
                android.R.drawable.ic_menu_camera
            )
            .setContentTitle("BQ Sqwad AI")
            .setContentText(
                "AI Live Camera is active"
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

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return
        }

        val manager =
            getSystemService(
                NotificationManager::class.java
            )

        val channel =
            NotificationChannel(
                CHANNEL_ID,
                "BQ Sqwad AI Live Camera",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description =
                    "Keeps BQ Sqwad AI Live Camera active"
            }

        manager.createNotificationChannel(channel)
    }

    override fun onDestroy() {
        running = false

        LiveCameraContext.setCameraActive(false)

        serviceScope.cancel()

        super.onDestroy()
    }

    override fun onBind(
        intent: Intent?
    ): IBinder? {
        return null
    }

    companion object {

        private const val CHANNEL_ID =
            "bq_sqwad_live_camera"

        private const val NOTIFICATION_ID =
            4201

        const val ACTION_START =
            "com.bqsqwad.ai.action.START_LIVE_CAMERA"

        const val ACTION_STOP =
            "com.bqsqwad.ai.action.STOP_LIVE_CAMERA"

        fun start(context: android.content.Context) {
            val intent =
                Intent(
                    context,
                    LiveCameraService::class.java
                ).apply {
                    action = ACTION_START
                }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: android.content.Context) {
            val intent =
                Intent(
                    context,
                    LiveCameraService::class.java
                ).apply {
                    action = ACTION_STOP
                }

            context.startService(intent)
        }
    }
}
