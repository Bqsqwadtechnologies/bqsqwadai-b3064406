package com.bqsqwad.ai

import android.graphics.Bitmap
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream

object LiveCameraVision {

    data class Observation(
        val text: String,
        val timestamp: Long = System.currentTimeMillis()
    )

    fun bitmapToDataUrl(
        bitmap: Bitmap,
        quality: Int = 78,
        maxDimension: Int = 1280
    ): String {
        val scaled = scaleBitmap(
            bitmap,
            maxDimension
        )

        val output =
            ByteArrayOutputStream()

        scaled.compress(
            Bitmap.CompressFormat.JPEG,
            quality.coerceIn(40, 95),
            output
        )

        if (scaled !== bitmap) {
            scaled.recycle()
        }

        val encoded =
            Base64.encodeToString(
                output.toByteArray(),
                Base64.NO_WRAP
            )

        return "data:image/jpeg;base64,$encoded"
    }

    suspend fun analyze(
        imageDataUrl: String,
        instruction: String = DEFAULT_INSTRUCTION
    ): Observation? = withContext(Dispatchers.IO) {

        if (imageDataUrl.isBlank()) {
            return@withContext null
        }

        val userId =
            Backend.currentUserId()

        if (userId == "anonymous") {
            return@withContext null
        }

        val sessionId =
            "live_camera_$userId"

        val message =
            ChatMessage(
                id =
                    "vision_${System.currentTimeMillis()}",
                role = "user",
                text = instruction,
                imageDataUrl = imageDataUrl
            )

        val response =
            StringBuilder()

        val success =
            runCatching {
                Backend.streamChat(
                    chatId = sessionId,
                    messages = listOf(message),
                    deep = false,
                    mode = AiMode.LIVE_CAMERA.id
                ) { delta ->
                    response.append(delta)
                }
            }.isSuccess

        if (!success) {
            return@withContext null
        }

        val result =
            response
                .toString()
                .trim()

        if (result.isBlank()) {
            return@withContext null
        }

        Observation(
            text = result
        )
    }

    private fun scaleBitmap(
        bitmap: Bitmap,
        maxDimension: Int
    ): Bitmap {

        val width =
            bitmap.width

        val height =
            bitmap.height

        if (
            width <= maxDimension &&
            height <= maxDimension
        ) {
            return bitmap
        }

        val scale =
            minOf(
                maxDimension.toFloat() / width,
                maxDimension.toFloat() / height
            )

        val newWidth =
            (width * scale)
                .toInt()
                .coerceAtLeast(1)

        val newHeight =
            (height * scale)
                .toInt()
                .coerceAtLeast(1)

        return Bitmap.createScaledBitmap(
            bitmap,
            newWidth,
            newHeight,
            true
        )
    }

    private val DEFAULT_INSTRUCTION =
        """
        You are BQ Sqwad AI Live Camera.

        Act as the user's visual AI eyes.

        Carefully examine the supplied camera frame and describe
        only what is genuinely visible.

        Identify useful objects, people, readable text, signs,
        surroundings, actions, colors, approximate scene context,
        and anything important to the user.

        Do not invent details that cannot be seen.

        Keep the observation concise but useful because it may be
        used as real-time visual context for a voice conversation.

        If something is uncertain, clearly say that it is uncertain.
        """.trimIndent()
}
