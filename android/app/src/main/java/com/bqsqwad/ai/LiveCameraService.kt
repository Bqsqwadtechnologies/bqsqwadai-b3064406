package com.bqsqwad.ai

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class LiveCameraService : Service() {

    private val serviceScope =
        CoroutineScope(
            SupervisorJob() + Dispatchers.Main.immediate
        )

    private var running = false

    override fun onCreate() {
        super.onCreate()

        createNotificationChannel()

        try {
            startForeground(
                NOTIFICATION_ID,
                createNotification()
            )
        } catch (_: Exception) {
            stopSelf()
        }
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int
    ): Int {

        when (intent?.action) {
            ACTION_START -> {
                startCameraSession()
            }

            ACTION_STOP -> {
                stopCameraSession()
            }

            else -> {
                /*
                 * If Android recreates the service without an action,
                 * do not accidentally start a new camera session.
                 */
            }
        }

        return START_NOT_STICKY
    }

    private fun startCameraSession() {
        if (running) {
            LiveCameraContext.setCameraActive(true)
            return
        }

        running = true

        LiveCameraContext.setCameraActive(true)

        updateNotification(
            title = "BQ Sqwad AI",
            text = "AI Live Camera is active"
        )

        /*
         * CameraX and frame analysis remain owned by CameraScreen/
         * LiveCameraController.
         *
         * This service owns the lifetime of the Live Camera session.
         * It does NOT attempt to open a second camera here.
         *
         * Vision requests must be triggered by the camera controller
         * when an actual frame is available.
         */
        serviceScope.launch(Dispatchers.Main.immediate) {
            if (!running) return@launch

            LiveCameraContext.setCameraActive(true)
        }
    }

    private fun stopCameraSession() {
        if (!running) {
            LiveCameraContext.setCameraActive(false)
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return
        }

        running = false

        LiveCameraContext.setCameraActive(false)

        updateNotification(
            title = "BQ Sqwad AI",
            text = "AI Live Camera stopped"
        )

        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun updateNotification(
        title: String,
        text: String
    ) {
        val notificationManager =
            getSystemService(
                NotificationManager::class.java
            )

        notificationManager.notify(
            NOTIFICATION_ID,
            createNotification(
                title = title,
                text = text
            )
        )
    }

    private fun createNotification(
        title: String = "BQ Sqwad AI",
        text: String = "AI Live Camera is active"
    ): Notification {
        return NotificationCompat.Builder(
            this,
            CHANNEL_ID
        )
            .setSmallIcon(
                android.R.drawable.ic_menu_camera
            )
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(running)
            .setCategory(
                NotificationCompat.CATEGORY_SERVICE
            )
            .setPriority(
                NotificationCompat.PRIORITY_LOW
            )
            .setOnlyAlertOnce(true)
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

        val channel = NotificationChannel(
            CHANNEL_ID,
            "BQ Sqwad AI Live Camera",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description =
                "BQ Sqwad AI Live Camera session"
            setShowBadge(false)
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

        fun start(context: Context) {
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

        fun stop(context: Context) {
            val intent =
                Intent(
                    context,
                    LiveCameraService::class.java
                ).apply {
                    action = ACTION_STOP
                }

            try {
                context.startService(intent)
            } catch (_: Exception) {
                context.stopService(
                    Intent(
                        context,
                        LiveCameraService::class.java
                    )
                )
            }
        }
    }
}
