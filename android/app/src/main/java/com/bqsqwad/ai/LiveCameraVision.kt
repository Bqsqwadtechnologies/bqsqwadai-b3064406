package com.bqsqwad.ai

import android.graphics.Bitmap
import android.util.Base64
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.util.UUID

object LiveCameraVision {

    data class Observation(
        val text: String,
        val timestamp: Long = System.currentTimeMillis()
    )

    private const val DATA_URL_PREFIX =
        "data:image/jpeg;base64,"

    private const val DEFAULT_QUALITY = 78

    private const val DEFAULT_MAX_DIMENSION = 1280

    private const val MIN_MAX_DIMENSION = 320

    private const val MAX_MAX_DIMENSION = 2048

    /**
     * Converts a camera Bitmap into a JPEG data URL suitable for
     * the existing BQ Sqwad AI backend.
     */
    fun bitmapToDataUrl(
        bitmap: Bitmap,
        quality: Int = DEFAULT_QUALITY,
        maxDimension: Int = DEFAULT_MAX_DIMENSION
    ): String {

        require(!bitmap.isRecycled) {
            "Camera frame bitmap is no longer valid."
        }

        require(
            bitmap.width > 0 &&
                bitmap.height > 0
        ) {
            "Camera frame has invalid dimensions."
        }

        val safeMaxDimension =
            maxDimension.coerceIn(
                MIN_MAX_DIMENSION,
                MAX_MAX_DIMENSION
            )

        val safeQuality =
            quality.coerceIn(
                40,
                95
            )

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

                val bytes =
                    output.toByteArray()

                if (bytes.isEmpty()) {
                    throw IllegalStateException(
                        "Camera frame encoding produced no data."
                    )
                }

                val encoded =
                    Base64.encodeToString(
                        bytes,
                        Base64.NO_WRAP
                    )

                DATA_URL_PREFIX + encoded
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

    /**
     * Sends one camera frame to the existing BQ Sqwad AI backend.
     *
     * This deliberately uses the existing Backend.streamChat()
     * pipeline instead of creating a second AI networking system.
     */
    suspend fun analyze(
        imageDataUrl: String,
        instruction: String = DEFAULT_INSTRUCTION
    ): Observation? =
        withContext(Dispatchers.IO) {

            validateImageDataUrl(
                imageDataUrl
            )

            val cleanInstruction =
                instruction.trim()

            if (cleanInstruction.isBlank()) {
                throw IllegalArgumentException(
                    "Camera AI instruction is empty."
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

            /*
             * A unique request chat ID prevents separate camera
             * frames from accidentally becoming one growing
             * conversation unless the backend itself chooses to
             * persist them.
             */
            val requestId =
                UUID.randomUUID().toString()

            val chatId =
                "live_camera_${userId}_$requestId"

            val message =
                ChatMessage(
                    id = "vision_$requestId",
                    role = "user",
                    text = cleanInstruction,
                    imageDataUrl = imageDataUrl
                )

            val response =
                StringBuilder()

            try {

                Backend.streamChat(
                    chatId = chatId,
                    messages = listOf(message),
                    deep = false,
                    mode = AiMode.LIVE_CAMERA.id
                ) { delta ->

                    if (
                        delta.isNotEmpty()
                    ) {
                        response.append(delta)
                    }
                }

            } catch (e: CancellationException) {
                throw e

            } catch (e: Exception) {
                throw IllegalStateException(
                    e.message
                        ?: "Unable to connect to BQ Sqwad AI.",
                    e
                )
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

    /**
     * Makes sure the controller never sends an obviously invalid
     * image payload into the chat backend.
     */
    private fun validateImageDataUrl(
        imageDataUrl: String
    ) {
        val value =
            imageDataUrl.trim()

        if (value.isBlank()) {
            throw IllegalArgumentException(
                "Camera image is empty."
            )
        }

        if (
            !value.startsWith(
                DATA_URL_PREFIX,
                ignoreCase = true
            )
        ) {
            throw IllegalArgumentException(
                "Camera image must be a JPEG data URL."
            )
        }

        val base64Part =
            value
                .substringAfter(
                    ',',
                    missingDelimiterValue = ""
                )
                .trim()

        if (base64Part.isBlank()) {
            throw IllegalArgumentException(
                "Camera image contains no encoded data."
            )
        }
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
                maxDimension.toFloat() /
                    width.toFloat(),

                maxDimension.toFloat() /
                    height.toFloat()
            )

        val newWidth =
            (width * scale)
                .toInt()
                .coerceAtLeast(1)

        val newHeight =
            (height * scale)
                .toInt()
                .coerceAtLeast(1)

        if (
            newWidth == width &&
            newHeight == height
        ) {
            return bitmap
        }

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

        Carefully examine the current camera frame.

        Describe only information that can actually be seen in
        the supplied image.

        Prioritize useful visible information such as:
        - people or objects
        - surroundings
        - actions
        - colors
        - signs
        - readable text
        - important scene details

        Do not guess, assume, or invent information.

        Never claim to identify a person, object, location, text,
        or event when the image does not provide enough evidence.

        If something is unclear, say that it is unclear.

        If readable text is visible, reproduce only text that can
        actually be read reliably.

        Keep the response concise and natural because this is a
        live camera interaction.

        Do not describe hidden information outside the frame.

        If there is nothing particularly important to report,
        briefly describe the main visible scene.
    """
}
