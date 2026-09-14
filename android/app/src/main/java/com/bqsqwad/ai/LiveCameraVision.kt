package com.bqsqwad.ai

import android.graphics.Bitmap
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.util.UUID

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
        require(!bitmap.isRecycled) {
            "Camera frame bitmap is no longer valid."
        }

        val safeMaxDimension =
            maxDimension.coerceIn(320, 2048)

        val safeQuality =
            quality.coerceIn(40, 95)

        val scaled =
            scaleBitmap(
                bitmap = bitmap,
                maxDimension = safeMaxDimension
            )

        return try {
            ByteArrayOutputStream().use { output ->
                val compressed =
                    scaled.compress(
                        Bitmap.CompressFormat.JPEG,
                        safeQuality,
                        output
                    )

                if (!compressed) {
                    throw IllegalStateException(
                        "Unable to encode camera frame."
                    )
                }

                val encoded =
                    Base64.encodeToString(
                        output.toByteArray(),
                        Base64.NO_WRAP
                    )

                "data:image/jpeg;base64,$encoded"
            }
        } finally {
            if (
                scaled !== bitmap &&
                !scaled.isRecycled
            ) {
                scaled.recycle()
            }
        }
    }

    suspend fun analyze(
        imageDataUrl: String,
        instruction: String = DEFAULT_INSTRUCTION
    ): Observation? = withContext(Dispatchers.IO) {

        if (imageDataUrl.isBlank()) {
            throw IllegalArgumentException(
                "Camera image is empty."
            )
        }

        val userId =
            Backend.currentUserId()

        if (
            userId.isBlank() ||
            userId == "anonymous"
        ) {
            throw IllegalStateException(
                "Please sign in to use AI Live Camera."
            )
        }

        val sessionId =
            "live_camera_$userId"

        val message =
            ChatMessage(
                id = "vision_${UUID.randomUUID()}",
                role = "user",
                text = instruction,
                imageDataUrl = imageDataUrl
            )

        val response =
            StringBuilder()

        Backend.streamChat(
            chatId = sessionId,
            messages = listOf(message),
            deep = false,
            mode = AiMode.LIVE_CAMERA.id
        ) { delta ->
            if (delta.isNotEmpty()) {
                response.append(delta)
            }
        }

        val result =
            response
                .toString()
                .trim()

        if (result.isBlank()) {
            throw IllegalStateException(
                "BQ Sqwad AI returned an empty camera response."
            )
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
            width <= 0 ||
            height <= 0
        ) {
            throw IllegalArgumentException(
                "Invalid camera frame dimensions."
            )
        }

        if (
            width <= maxDimension &&
            height <= maxDimension
        ) {
            return bitmap
        }

        val scale =
            minOf(
                maxDimension.toFloat() / width.toFloat(),
                maxDimension.toFloat() / height.toFloat()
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

    private const val DEFAULT_INSTRUCTION = """
        You are BQ Sqwad AI Live Camera.

        You are the user's visual AI eyes.

        Examine the supplied camera frame carefully and respond only
        from information that can actually be seen.

        Identify useful visible objects, people, surroundings,
        actions, colors, signs, readable text, and relevant scene
        details.

        Do not guess or invent details.

        If an object, person, word, or situation cannot be identified
        confidently, say that it is unclear or uncertain.

        Keep the response concise and natural because this is a
        real-time camera conversation.

        If the frame contains readable text, report the text when
        it can be read reliably.

        If there is nothing useful to report, briefly explain what
        is visible rather than inventing an observation.
    """
}
