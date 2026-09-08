package com.bqsqwad.ai

import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Holds one conversation while the app is open, and keeps it in step with the
 * BQ Sqwad AI backend: the same conversation, credits and history the website
 * uses. Shared by the Chat, Voice and Live Camera screens.
 */
class ChatViewModel : ViewModel() {
    val messages = mutableStateListOf<ChatMessage>()

    var chatId = mutableStateOf(newChatId())
        private set
    val streaming = mutableStateOf(false)
    val error = mutableStateOf<String?>(null)

    private fun newChatId(): String =
        "c_${System.currentTimeMillis().toString(36)}_${(1..8).map { ('a'..'z').random() }.joinToString("")}"

    fun startNewChat() {
        messages.clear()
        error.value = null
        chatId.value = newChatId()
    }

    fun open(id: String) {
        chatId.value = id
        error.value = null
        viewModelScope.launch {
            runCatching { Backend.loadChat(id) }
                .onSuccess {
                    messages.clear()
                    messages.addAll(it)
                }
                .onFailure { error.value = it.message }
        }
    }

    /**
     * Sends a turn and streams the reply. A photo from the Live Camera screen is
     * passed as `imageDataUrl`.
     */
    fun send(text: String, imageDataUrl: String? = null, deep: Boolean = false) {
        if (streaming.value) return
        if (text.isBlank() && imageDataUrl == null) return
        error.value = null

        val userMessage = ChatMessage(
            id = "u_${System.currentTimeMillis()}",
            role = "user",
            text = text.trim(),
            imageDataUrl = imageDataUrl,
        )
        messages.add(userMessage)

        val replyIndex = messages.size
        messages.add(ChatMessage(id = "a_${System.currentTimeMillis()}", role = "assistant", text = ""))
        streaming.value = true

        viewModelScope.launch {
            val outgoing = messages.subList(0, replyIndex).toList()
            try {
                Backend.streamChat(chatId.value, outgoing, deep) { delta ->
                    val current = messages[replyIndex]
                    messages[replyIndex] = current.copy(text = current.text + delta)
                }
                if (messages[replyIndex].text.isBlank()) {
                    messages[replyIndex] = messages[replyIndex].copy(
                        text = "No reply came back. Please try again.",
                    )
                }
                withContext(Dispatchers.IO) {
                    runCatching { Backend.saveChat(chatId.value, messages.toList()) }
                }
            } catch (e: Exception) {
                error.value = e.message ?: "Something went wrong. Please try again."
                messages.removeAt(replyIndex)
            } finally {
                streaming.value = false
            }
        }
    }
}
