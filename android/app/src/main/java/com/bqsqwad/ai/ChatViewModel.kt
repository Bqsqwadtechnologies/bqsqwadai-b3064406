package com.bqsqwad.ai

import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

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

    /** The active BQ Sqwad AI feature. Shown in the chat header. */
    val mode = mutableStateOf(AiMode.GENERAL)

    /** Live credit balance from the account, or null while it is loading. */
    val credits = mutableStateOf<Int?>(null)

    /** The last turn, kept so the user can retry after a failure. */
    private var lastAttempt: Pair<String, String?>? = null
    val canRetry = mutableStateOf(false)

    private fun newChatId(): String =
        "c_${System.currentTimeMillis().toString(36)}_${(1..8).map { ('a'..'z').random() }.joinToString("")}"

    fun startNewChat() {
        messages.clear()
        error.value = null
        canRetry.value = false
        lastAttempt = null
        chatId.value = newChatId()
    }

    fun setMode(next: AiMode) {
        mode.value = next
    }

    fun refreshCredits() {
        viewModelScope.launch {
            credits.value = runCatching { Backend.account()?.credits }.getOrNull() ?: credits.value
        }
    }

    fun open(id: String) {
        chatId.value = id
        error.value = null
        canRetry.value = false
        viewModelScope.launch {
            runCatching { Backend.loadChat(id) }
                .onSuccess {
                    messages.clear()
                    messages.addAll(it)
                }
                .onFailure { error.value = it.message }
        }
    }

    fun retry() {
        val attempt = lastAttempt ?: return
        if (streaming.value) return
        canRetry.value = false
        error.value = null
        // Drop the undelivered copy that is still on screen, then send it again.
        while (messages.isNotEmpty() && messages.last().failed) messages.removeAt(messages.size - 1)
        send(attempt.first, attempt.second)
    }

    /**
     * Sends a turn and streams the reply. A photo from the Live Camera screen or
     * the gallery is passed as `imageDataUrl`.
     */
    fun send(text: String, imageDataUrl: String? = null, deep: Boolean = false) {
        if (streaming.value) return
        if (text.isBlank() && imageDataUrl == null) return
        error.value = null
        canRetry.value = false
        lastAttempt = text to imageDataUrl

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
                Backend.streamChat(chatId.value, outgoing, deep, mode.value.id) { delta ->
                    val current = messages[replyIndex]
                    messages[replyIndex] = current.copy(text = current.text + delta)
                }
                if (messages[replyIndex].text.isBlank()) {
                    messages[replyIndex] = messages[replyIndex].copy(
                        text = "No reply came back. Please try again.",
                    )
                    canRetry.value = true
                }
                lastAttempt = null
                syncAfterReply()
                refreshCredits()
            } catch (e: Exception) {
                val backendMessage = e.message.orEmpty()
                error.value = if (
                    backendMessage.contains("out of credits", ignoreCase = true) ||
                    backendMessage.contains("insufficient credits", ignoreCase = true) ||
                    backendMessage.contains("not enough credits", ignoreCase = true)
                ) {
                    "You’re out of credits. Buy more credits or upgrade your plan."
                } else {
                    backendMessage.ifBlank { "Something went wrong. Please try again." }
                }
                // Keep what the user typed on screen, marked as undelivered, so it
                // can be resent instead of being lost.
                if (replyIndex in messages.indices) messages.removeAt(replyIndex)
                val typedIndex = replyIndex - 1
                if (typedIndex in messages.indices) {
                    messages[typedIndex] = messages[typedIndex].copy(failed = true)
                }
                canRetry.value = true
            } finally {
                streaming.value = false
            }
        }
    }

    /**
     * The backend saves the finished turn itself, including any image or video it
     * generated, so the app reads that saved version back instead of writing over
     * it. Nothing is generated twice and no extra credit is spent.
     */
    private suspend fun syncAfterReply() {
        val id = chatId.value
        repeat(3) { attempt ->
            delay(if (attempt == 0) 900L else 1800L)
            val saved = runCatching { Backend.loadChat(id) }.getOrNull() ?: return@repeat
            if (saved.size >= messages.size) {
                val hasMedia = saved.any { it.imageDataUrl != null || it.videoUrl != null }
                val wantedMedia = messages.any { it.imageDataUrl != null || it.videoUrl != null }
                messages.clear()
                messages.addAll(saved)
                if (hasMedia || !wantedMedia) return
            }
        }
        // The backend never stored it (for example a signed-out session), so keep
        // the conversation from being lost.
        runCatching { Backend.saveChat(id, messages.toList()) }
    }
}