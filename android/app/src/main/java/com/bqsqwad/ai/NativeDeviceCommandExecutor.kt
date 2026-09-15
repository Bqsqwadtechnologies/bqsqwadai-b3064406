package com.bqsqwad.ai

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.AlarmClock
import android.provider.Settings
import com.bqsqwad.ai.voice.DeviceCommandClient

/** Executes structured phone commands using real Android system APIs. */
object NativeDeviceCommandExecutor {
    data class Outcome(val ok: Boolean, val message: String)

    suspend fun execute(context: Context, interpretation: DeviceCommandClient.Interpretation): Outcome {
        val type = interpretation.type ?: return Outcome(false, "That is not a phone command.")
        val fields = interpretation.fields
        return try {
            when (type) {
                "FLASHLIGHT_ON" -> setTorch(context, true)
                "FLASHLIGHT_OFF" -> setTorch(context, false)
                "OPEN_CAMERA" -> open(context, Intent("android.media.action.IMAGE_CAPTURE"), "Camera opened.")
                "OPEN_SETTINGS" -> open(context, Intent(Settings.ACTION_SETTINGS), "Phone settings opened.")
                "OPEN_MAP" -> {
                    val query = fields.optString("place").ifBlank { "maps" }
                    open(context, Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=${Uri.encode(query)}")), "Maps opened for $query.")
                }
                "OPEN_APP" -> openApp(context, fields.optString("app"))
                "SET_ALARM" -> setAlarm(context, fields)
                "SET_TIMER" -> setTimer(context, fields)
                "CALL_NUMBER" -> dial(context, fields.optString("number"))
                "CALL_CONTACT" -> Outcome(false, "I need the contact's phone number before I can open the dialer.")
                "OPEN_MESSAGES" -> composeMessage(context, fields)
                "GET_CURRENT_LOCATION", "SEARCH_NEARBY", "GET_DIRECTIONS" -> Outcome(false, "Location commands require the location permission and location workflow in the app.")
                "BRIGHTNESS_SET", "VOLUME_SET", "WIFI_TOGGLE", "POWER_OFF", "SHARE_CONTENT", "EMERGENCY_CALL" -> Outcome(false, "That command requires an Android capability not exposed by this build.")
                else -> Outcome(false, "That phone command is not supported on this Android build.")
            }
        } catch (t: Throwable) {
            Outcome(false, t.message?.take(160) ?: "Android could not complete that command.")
        }
    }

    private fun setTorch(context: Context, enabled: Boolean): Outcome {
        val manager = context.getSystemService(Context.CAMERA_SERVICE) as android.hardware.camera2.CameraManager
        val id = manager.cameraIdList.firstOrNull { cameraId ->
            manager.getCameraCharacteristics(cameraId).get(android.hardware.camera2.CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
        } ?: return Outcome(false, "This phone does not expose a camera torch.")
        manager.setTorchMode(id, enabled)
        return Outcome(true, "Torch is now ${if (enabled) "on" else "off"}.")
    }

    private fun open(context: Context, intent: Intent, success: String): Outcome {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (context.packageManager.resolveActivity(intent, 0) == null) return Outcome(false, "Android has no application available for that command.")
        context.startActivity(intent)
        return Outcome(true, success)
    }

    private fun openApp(context: Context, app: String): Outcome {
        val packages = mapOf(
            "facebook" to "com.facebook.katana", "instagram" to "com.instagram.android",
            "whatsapp" to "com.whatsapp", "youtube" to "com.google.android.youtube",
            "x" to "com.twitter.android", "tiktok" to "com.zhiliaoapp.musically",
            "telegram" to "org.telegram.messenger", "maps" to "com.google.android.apps.maps",
            "gmail" to "com.google.android.gm", "spotify" to "com.spotify.music",
            "linkedin" to "com.linkedin.android"
        )
        val key = app.trim().lowercase()
        val launch = packages[key]?.let(context.packageManager::getLaunchIntentForPackage)
            ?: return Outcome(false, "$app is not installed or is not a supported app.")
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(launch)
        return Outcome(true, "$app opened.")
    }

    private fun setAlarm(context: Context, fields: org.json.JSONObject): Outcome {
        val hour = fields.optInt("hour", -1)
        val minute = fields.optInt("minute", -1)
        if (hour !in 0..23 || minute !in 0..59) return Outcome(false, "I couldn't determine the alarm time.")
        return open(context, Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, hour).putExtra(AlarmClock.EXTRA_MINUTES, minute), "Alarm screen opened for %02d:%02d.".format(hour, minute))
    }

    private fun setTimer(context: Context, fields: org.json.JSONObject): Outcome {
        val seconds = fields.optInt("seconds", -1)
        if (seconds !in 1..86_400) return Outcome(false, "I couldn't determine the timer duration.")
        return open(context, Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, seconds), "Timer screen opened for $seconds seconds.")
    }

    private fun dial(context: Context, rawNumber: String): Outcome {
        val number = rawNumber.trim()
        if (number.isBlank()) return Outcome(false, "I need a phone number before opening the dialer.")
        return open(context, Intent(Intent.ACTION_DIAL, Uri.parse("tel:${Uri.encode(number)}")), "Dialer opened. Review the number and press call.")
    }

    private fun composeMessage(context: Context, fields: org.json.JSONObject): Outcome {
        val number = fields.optString("number").trim()
        val message = fields.optString("message").trim()
        val uri = if (number.isBlank()) Uri.parse("smsto:") else Uri.parse("smsto:${Uri.encode(number)}")
        val intent = Intent(Intent.ACTION_SENDTO, uri)
        if (message.isNotBlank()) intent.putExtra("sms_body", message)
        return open(context, intent, "Message composer opened. Review it before sending.")
    }
}
