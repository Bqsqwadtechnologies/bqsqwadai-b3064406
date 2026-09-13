package com.bqsqwad.ai

import android.graphics.Bitmap
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream

/**
 * Shared AI vision bridge for BQ Sqwad AI Live Camera.
 *
 * Camera frames are compressed locally before being sent through the existing
 * authenticated BQ Sqwad AI backend. No provider API keys are stored in the app.
 */
object LiveCameraVision {

    /**
     * Result of one visual observation.
     */
    data class Observation(
        val text: String,
        val timestamp: Long = System.currentTimeMillis(),
    )

    /**
     * Compresses a bitmap into a JPEG data URL suitable for ChatMessage.
     */
    fun bitmapToDataUrl(
        bitmap: Bitmap,
        quality: Int = 78,
        maxDimension: Int = 1280,
    ): String {

        val scaled = scaleBitmap(
            bitmap = bitmap,
            maxDimension = maxDimension,
        )

        val output = ByteArrayOutputStream()

        scaled.compress(
            Bitmap.CompressFormat.JPEG,
            quality.coerceIn(40, 95),
            output,
        )

        if (scaled !== bitmap) {
            scaled.recycle()
        }

        val encoded = Base64.encodeToString(
            output.toByteArray(),
            Base64.NO_WRAP,
        )

        return "data:image/jpeg;base64,$encoded"
    }

    /**
     * Sends one visual frame through the existing BQ Sqwad AI vision-capable
     * chat backend.
     *
     * The request is deliberately throttled by the caller rather than here,
     * allowing the camera UI and background service to choose their own
     * observation frequency.
     */
    suspend fun analyze(
        imageDataUrl: String,
        instruction: String = DEFAULT_INSTRUCTION,
    ): Observation? = withContext(Dispatchers.IO) {

        if (imageDataUrl.isBlank()) {
            return@withContext null
        }

        val userId = Backend.currentUserId()

        if (userId == "anonymous") {
            return@withContext null
        }

        val sessionId =
            "live_camera_${userId}"

        val message = ChatMessage(
            id = "vision_${System.currentTimeMillis()}",
            role = "user",
            text = instruction,
            imageDataUrl = imageDataUrl,
        )

        val response = StringBuilder()

        runCatching {

            Backend.streamChat(
                chatId = sessionId,
                messages = listOf(message),
                deep = false,
                mode = AiMode.LIVE_CAMERA.id,
            ) { delta ->
                response.append(delta)
            }

        }.getOrNull()
            ?: return@withContext null

        val result = response
            .toString()
            .trim()

        if (result.isBlank()) {
            return@withContext null
        }

        Observation(
            text = result,
        )
    }

    private fun scaleBitmap(
        bitmap: Bitmap,
        maxDimension: Int,
    ): Bitmap {

        val width = bitmap.width
        val height = bitmap.height

        if (width <= maxDimension && height <= maxDimension) {
            return bitmap
        }

        val scale = minOf(
            maxDimension.toFloat() / width,
            maxDimension.toFloat() / height,
        )

        val newWidth = (width * scale)
            .toInt()
            .coerceAtLeast(1)

        val newHeight = (height * scale)
            .toInt()
            .coerceAtLeast(1)

        return Bitmap.createScaledBitmap(
            bitmap,
            newWidth,
            newHeight,
            true,
        )
    }

    private const val DEFAULT_INSTRUCTION =
        """
        You are BQ Sqwad AI Live Camera.

        Act as the user's visual AI eyes.

        Carefully examine the supplied camera frame and describe what is
        genuinely visible.

        Identify useful objects, people, text, signs, surroundings, actions,
        colors, approximate scene context and anything important to the user.

        Do not invent details that cannot be seen.

        Keep the observation concise but useful because it may be used as
        real-time visual context for a voice conversation.
        """.trimIndent()
}
