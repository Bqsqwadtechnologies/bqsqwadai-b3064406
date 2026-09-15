package com.bqsqwad.ai.business

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class BusinessUiState(
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val busyAction: String? = null,
    val workspace: BusinessWorkspace? = null,
    val channels: List<BusinessChannelConnection> = emptyList(),
    val conversations: List<BusinessConversation> = emptyList(),
    val customers: List<BusinessCustomer> = emptyList(),
    val knowledgeSources: List<BusinessKnowledgeSource> = emptyList(),
    val assistants: List<BusinessAssistant> = emptyList(),
    val automation: BusinessAutomationSettings =
        BusinessAutomationSettings(),
    /** Currently opened conversation thread, when the inbox is open. */
    val openConversationId: String? = null,
    val openMessages: List<BusinessMessage> = emptyList(),
    val testReply: String? = null,
    val error: String? = null,
    val actionMessage: String? = null
) {
    val primaryAssistant: BusinessAssistant?
        get() = assistants.firstOrNull()

    val automationEnabled: Boolean
        get() = automation.mode == BusinessAutomationMode.AUTOMATIC
}

class BusinessViewModel(
    private val repository: BusinessRepository =
        HttpBusinessRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(BusinessUiState())
    val uiState: StateFlow<BusinessUiState> = _uiState.asStateFlow()

    fun load() {
        if (_uiState.value.loading) return
        fetch(refresh = false)
    }

    fun refresh() {
        if (_uiState.value.refreshing) return
        fetch(refresh = true)
    }

    private fun fetch(refresh: Boolean) {
        _uiState.value = _uiState.value.copy(
            loading = !refresh,
            refreshing = refresh,
            error = null
        )

        viewModelScope.launch {
            repository.getWorkspace().fold(
                onSuccess = { workspace ->
                    _uiState.value = _uiState.value.copy(
                        loading = false,
                        refreshing = false,
                        workspace = workspace,
                        channels = workspace.channels,
                        knowledgeSources = workspace.knowledgeSources,
                        conversations = workspace.conversations,
                        customers = workspace.customers,
                        assistants = workspace.assistants,
                        automation = workspace.automation,
                        error = null
                    )
                },
                onFailure = { error ->
                    _uiState.value = _uiState.value.copy(
                        loading = false,
                        refreshing = false,
                        error = error.message
                            ?: "Unable to load AI Business."
                    )
                }
            )
        }
    }

    private fun begin(action: String) {
        _uiState.value = _uiState.value.copy(
            busyAction = action,
            error = null,
            actionMessage = null
        )
    }

    private fun fail(error: Throwable, fallback: String) {
        _uiState.value = _uiState.value.copy(
            busyAction = null,
            error = error.message ?: fallback
        )
    }

    fun connectTelegram(botToken: String) {
        val assistantId = _uiState.value.primaryAssistant?.id
            ?: run {
                _uiState.value = _uiState.value.copy(
                    error = "Create a business assistant first."
                )
                return
            }

        begin("connect")

        viewModelScope.launch {
            repository.connectTelegram(assistantId, botToken).fold(
                onSuccess = { channels ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        channels = channels,
                        actionMessage = "Telegram channel connected."
                    )
                },
                onFailure = { fail(it, "Unable to connect Telegram.") }
            )
        }
    }

    fun disconnectChannel(channelId: String) {
        begin("disconnect")

        viewModelScope.launch {
            repository.disconnectChannel(channelId).fold(
                onSuccess = { channels ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        channels = channels,
                        actionMessage = "Channel disconnected."
                    )
                },
                onFailure = { fail(it, "Unable to disconnect channel.") }
            )
        }
    }

    fun addKnowledge(
        title: String,
        kind: String,
        content: String
    ) {
        val assistantId = _uiState.value.primaryAssistant?.id
            ?: run {
                _uiState.value = _uiState.value.copy(
                    error = "Create a business assistant first."
                )
                return
            }

        begin("knowledge")

        viewModelScope.launch {
            repository.addKnowledge(
                assistantId,
                title,
                kind,
                content
            ).fold(
                onSuccess = { knowledge ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        knowledgeSources = knowledge,
                        actionMessage = "Business knowledge saved."
                    )
                },
                onFailure = { fail(it, "Unable to save that knowledge.") }
            )
        }
    }

    fun removeKnowledge(knowledgeId: String) {
        begin("knowledge")

        viewModelScope.launch {
            repository.removeKnowledge(knowledgeId).fold(
                onSuccess = { knowledge ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        knowledgeSources = knowledge,
                        actionMessage = "Knowledge removed."
                    )
                },
                onFailure = { fail(it, "Unable to remove that knowledge.") }
            )
        }
    }

    fun createAssistant(
        name: String,
        greeting: String,
        persona: String
    ) {
        begin("assistant")

        viewModelScope.launch {
            repository.createAssistant(name, greeting, persona).fold(
                onSuccess = { assistant ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        assistants = listOf(assistant) +
                            _uiState.value.assistants
                                .filterNot { it.id == assistant.id },
                        actionMessage = "${assistant.name} is ready."
                    )
                },
                onFailure = { fail(it, "Unable to create the assistant.") }
            )
        }
    }

    fun setAutomationEnabled(enabled: Boolean) {
        val assistantId = _uiState.value.primaryAssistant?.id
            ?: run {
                _uiState.value = _uiState.value.copy(
                    error = "Create a business assistant first."
                )
                return
            }

        begin("automation")

        viewModelScope.launch {
            repository.setAutomationEnabled(assistantId, enabled).fold(
                onSuccess = { saved ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        automation = _uiState.value.automation.copy(
                            mode = if (saved) {
                                BusinessAutomationMode.AUTOMATIC
                            } else {
                                BusinessAutomationMode.HUMAN_ONLY
                            }
                        ),
                        assistants = _uiState.value.assistants.map {
                            if (it.id == assistantId) {
                                it.copy(enabled = saved)
                            } else {
                                it
                            }
                        },
                        actionMessage = if (saved) {
                            "Automatic AI replies are on."
                        } else {
                            "Automatic AI replies are paused."
                        }
                    )
                },
                onFailure = { fail(it, "Unable to update automation.") }
            )
        }
    }

    fun openConversation(conversationId: String) {
        begin("inbox")

        _uiState.value = _uiState.value.copy(
            openConversationId = conversationId,
            openMessages = emptyList()
        )

        viewModelScope.launch {
            repository.openConversation(conversationId).fold(
                onSuccess = { messages ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        openMessages = messages
                    )
                },
                onFailure = { fail(it, "Unable to open that conversation.") }
            )
        }
    }

    fun closeConversation() {
        _uiState.value = _uiState.value.copy(
            openConversationId = null,
            openMessages = emptyList()
        )
    }

    fun replyToConversation(text: String) {
        val conversationId = _uiState.value.openConversationId ?: return

        begin("reply")

        viewModelScope.launch {
            repository.replyToConversation(conversationId, text).fold(
                onSuccess = { messages ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        openMessages = messages.ifEmpty {
                            _uiState.value.openMessages
                        },
                        actionMessage = "Reply sent to the customer."
                    )
                },
                onFailure = { fail(it, "Unable to send that reply.") }
            )
        }
    }

    fun setConversationResolved(
        conversationId: String,
        resolved: Boolean
    ) {
        begin("resolve")

        viewModelScope.launch {
            repository.setConversationResolved(
                conversationId,
                resolved
            ).fold(
                onSuccess = { conversations ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        conversations = conversations,
                        actionMessage = if (resolved) {
                            "Conversation resolved."
                        } else {
                            "Conversation reopened."
                        }
                    )
                },
                onFailure = { fail(it, "Unable to update the conversation.") }
            )
        }
    }

    fun testAssistant(message: String) {
        val assistantId = _uiState.value.primaryAssistant?.id
            ?: run {
                _uiState.value = _uiState.value.copy(
                    error = "Create a business assistant first."
                )
                return
            }

        begin("test")

        viewModelScope.launch {
            repository.testAssistant(assistantId, message).fold(
                onSuccess = { reply ->
                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        testReply = reply
                    )
                },
                onFailure = { fail(it, "The test message failed.") }
            )
        }
    }

    fun clearTestReply() {
        _uiState.value = _uiState.value.copy(testReply = null)
    }

    fun clearMessage() {
        _uiState.value = _uiState.value.copy(actionMessage = null)
    }

    fun clearError() {
        _uiState.value = _uiState.value.copy(error = null)
    }
}
