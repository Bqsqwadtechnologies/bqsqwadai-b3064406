package com.bqsqwad.ai

import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

object LiveCameraVision {

    private val scope =
        CoroutineScope(Dispatchers.IO)

    fun analyze(
        context: Context,
        imageDataUrl: String,
        prompt: String,
        onResult: (String?) -> Unit
    ) {
        scope.launch {
            try {
                val message =
                    ChatMessage(
                        id = "camera_${System.currentTimeMillis()}",
                        role = "user",
                        text = prompt,
                        imageDataUrl = imageDataUrl
                    )

                var answer = ""

                Backend.streamChat(
                    chatId =
                        "live_camera_${Backend.currentUserId()}",
                    messages =
                        listOf(message),
                    deep = false,
                    mode = AiMode.LIVE_CAMERA.id
                ) { delta ->
                    answer += delta
                }

                onResult(
                    if (answer.isBlank())
                        "No vision response."
                    else
                        answer
                )

            } catch (e: Exception) {
                onResult(
                    e.message
                        ?: "Vision analysis failed."
                )
            }
        }
    }
}
