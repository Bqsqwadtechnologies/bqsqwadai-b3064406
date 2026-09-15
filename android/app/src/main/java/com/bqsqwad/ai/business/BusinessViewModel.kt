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
    val uiState: StateFlow<BusinessUiState> =
        _uiState.asStateFlow()

    // -------------------------------------------------------------------------
    // Workspace loading
    // -------------------------------------------------------------------------

    fun load() {
        if (
            _uiState.value.loading ||
            _uiState.value.refreshing
        ) {
            return
        }

        fetch(refresh = false)
    }

    fun refresh() {
        if (
            _uiState.value.loading ||
            _uiState.value.refreshing
        ) {
            return
        }

        fetch(refresh = true)
    }

    private fun fetch(refresh: Boolean) {

        _uiState.value = _uiState.value.copy(
            loading = !refresh,
            refreshing = refresh,
            error = null,
            actionMessage = null
        )

        viewModelScope.launch {

            repository.getWorkspace().fold(

                onSuccess = { workspace ->

                    applyWorkspace(
                        workspace = workspace,
                        loading = false,
                        refreshing = false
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

    private fun applyWorkspace(
        workspace: BusinessWorkspace,
        loading: Boolean = _uiState.value.loading,
        refreshing: Boolean = _uiState.value.refreshing
    ) {

        _uiState.value = _uiState.value.copy(
            loading = loading,
            refreshing = refreshing,
            workspace = workspace,
            channels = workspace.channels,
            conversations = workspace.conversations,
            customers = workspace.customers,
            knowledgeSources = workspace.knowledgeSources,
            assistants = workspace.assistants,
            automation = workspace.automation,
            error = null
        )
    }

    /**
     * Refreshes the complete server-side Business workspace after a mutation.
     *
     * This is important because the server may update more than the single
     * object returned by an action: analytics, conversations, assistants,
     * channel state, knowledge counts and entitlements can all change.
     */
    private suspend fun refreshWorkspaceAfterAction() {

        repository.getWorkspace().fold(

            onSuccess = { workspace ->

                _uiState.value = _uiState.value.copy(
                    workspace = workspace,
                    channels = workspace.channels,
                    conversations = workspace.conversations,
                    customers = workspace.customers,
                    knowledgeSources = workspace.knowledgeSources,
                    assistants = workspace.assistants,
                    automation = workspace.automation
                )
            },

            onFailure = {
                // The original action already succeeded.
                // Keep its result rather than replacing it with a refresh error.
            }
        )
    }

    // -------------------------------------------------------------------------
    // Action state
    // -------------------------------------------------------------------------

    private fun begin(action: String): Boolean {

        val current = _uiState.value

        if (
            current.loading ||
            current.refreshing ||
            current.busyAction != null
        ) {
            return false
        }

        _uiState.value = current.copy(
            busyAction = action,
            error = null,
            actionMessage = null
        )

        return true
    }

    private fun fail(
        error: Throwable,
        fallback: String
    ) {

        _uiState.value = _uiState.value.copy(
            busyAction = null,
            error = error.message
                ?.takeIf { it.isNotBlank() }
                ?: fallback
        )
    }

    private fun validationError(
        message: String
    ) {

        _uiState.value = _uiState.value.copy(
            busyAction = null,
            error = message
        )
    }

    // -------------------------------------------------------------------------
    // Telegram
    // -------------------------------------------------------------------------

    fun connectTelegram(
        botToken: String
    ) {

        val token = botToken.trim()

        if (token.isBlank()) {
            validationError(
                "Enter your Telegram bot token."
            )
            return
        }

        val assistantId =
            _uiState.value.primaryAssistant?.id
                ?.takeIf { it.isNotBlank() }

        if (assistantId == null) {
            validationError(
                "Create a business assistant first."
            )
            return
        }

        if (!begin("connect")) {
            return
        }

        viewModelScope.launch {

            repository.connectTelegram(
                assistantId = assistantId,
                botToken = token
            ).fold(

                onSuccess = { channels ->

                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        channels = channels,
                        actionMessage =
                            "Telegram channel connected."
                    )

                    refreshWorkspaceAfterAction()
                },

                onFailure = {
                    fail(
                        it,
                        "Unable to connect Telegram."
                    )
                }
            )
        }
    }

    fun disconnectChannel(
        channelId: String
    ) {

        if (channelId.isBlank()) {
            validationError(
                "The channel could not be identified."
            )
            return
        }

        if (!begin("disconnect")) {
            return
        }

        viewModelScope.launch {

            repository.disconnectChannel(
                channelId
            ).fold(

                onSuccess = { channels ->

                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        channels = channels,
                        actionMessage =
                            "Channel disconnected."
                    )

                    refreshWorkspaceAfterAction()
                },

                onFailure = {
                    fail(
                        it,
                        "Unable to disconnect channel."
                    )
                }
            )
        }
    }

    // -------------------------------------------------------------------------
    // Knowledge
    // -------------------------------------------------------------------------

    fun addKnowledge(
        title: String,
        kind: String,
        content: String
    ) {

        val cleanTitle = title.trim()
        val cleanKind = kind.trim()
        val cleanContent = content.trim()

        if (cleanTitle.isBlank()) {
            validationError(
                "Enter a title for this knowledge."
            )
            return
        }

        if (cleanContent.isBlank()) {
            validationError(
                "Enter some business knowledge first."
            )
            return
        }

        val assistantId =
            _uiState.value.primaryAssistant?.id
                ?.takeIf { it.isNotBlank() }

        if (assistantId == null) {
            validationError(
                "Create a business assistant first."
            )
            return
        }

        if (!begin("knowledge")) {
            return
        }

        viewModelScope.launch {

            repository.addKnowledge(
                assistantId = assistantId,
                title = cleanTitle,
                kind = cleanKind.ifBlank { "text" },
                content = cleanContent
            ).fold(

                onSuccess = { knowledge ->

                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        knowledgeSources = knowledge,
                        actionMessage =
                            "Business knowledge saved."
                    )

                    refreshWorkspaceAfterAction()
                },

                onFailure = {
                    fail(
                        it,
                        "Unable to save that knowledge."
                    )
                }
            )
        }
    }

    fun removeKnowledge(
        knowledgeId: String
    ) {

        if (knowledgeId.isBlank()) {
            validationError(
                "The knowledge source could not be identified."
            )
            return
        }

        if (!begin("knowledge")) {
            return
        }

        viewModelScope.launch {

            repository.removeKnowledge(
                knowledgeId
            ).fold(

                onSuccess = { knowledge ->

                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        knowledgeSources = knowledge,
                        actionMessage =
                            "Knowledge removed."
                    )

                    refreshWorkspaceAfterAction()
                },

                onFailure = {
                    fail(
                        it,
                        "Unable to remove that knowledge."
                    )
                }
            )
        }
    }

    // -------------------------------------------------------------------------
    // Assistants
    // -------------------------------------------------------------------------

    fun createAssistant(
        name: String,
        greeting: String,
        persona: String
    ) {

        val cleanName = name.trim()
        val cleanGreeting = greeting.trim()
        val cleanPersona = persona.trim()

        if (cleanName.isBlank()) {
            validationError(
                "Enter a name for the business assistant."
            )
            return
        }

        if (!begin("assistant")) {
            return
        }

        viewModelScope.launch {

            repository.createAssistant(
                name = cleanName,
                greeting = cleanGreeting,
                persona = cleanPersona
            ).fold(

                onSuccess = { assistant ->

                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        assistants =
                            listOf(assistant) +
                                _uiState.value.assistants
                                    .filterNot {
                                        it.id == assistant.id
                                    },
                        actionMessage =
                            "${assistant.name} is ready."
                    )

                    refreshWorkspaceAfterAction()
                },

                onFailure = {
                    fail(
                        it,
                        "Unable to create the assistant."
                    )
                }
            )
        }
    }

    fun setAutomationEnabled(
        enabled: Boolean
    ) {

        val assistantId =
            _uiState.value.primaryAssistant?.id
                ?.takeIf { it.isNotBlank() }

        if (assistantId == null) {
            validationError(
                "Create a business assistant first."
            )
            return
        }

        if (!begin("automation")) {
            return
        }

        viewModelScope.launch {

            repository.setAutomationEnabled(
                assistantId = assistantId,
                enabled = enabled
            ).fold(

                onSuccess = { saved ->

                    val mode =
                        if (saved) {
                            BusinessAutomationMode.AUTOMATIC
                        } else {
                            BusinessAutomationMode.HUMAN_ONLY
                        }

                    _uiState.value =
                        _uiState.value.copy(
                            busyAction = null,
                            automation =
                                _uiState.value.automation.copy(
                                    mode = mode
                                ),
                            assistants =
                                _uiState.value.assistants.map {
                                    if (it.id == assistantId) {
                                        it.copy(
                                            enabled = saved
                                        )
                                    } else {
                                        it
                                    }
                                },
                            actionMessage =
                                if (saved) {
                                    "Automatic AI replies are on."
                                } else {
                                    "Automatic AI replies are paused."
                                }
                        )

                    refreshWorkspaceAfterAction()
                },

                onFailure = {
                    fail(
                        it,
                        "Unable to update automation."
                    )
                }
            )
        }
    }

    // -------------------------------------------------------------------------
    // Customer inbox
    // -------------------------------------------------------------------------

    fun openConversation(
        conversationId: String
    ) {

        val id = conversationId.trim()

        if (id.isBlank()) {
            validationError(
                "That conversation could not be opened."
            )
            return
        }

        if (!begin("inbox")) {
            return
        }

        _uiState.value = _uiState.value.copy(
            openConversationId = id,
            openMessages = emptyList()
        )

        viewModelScope.launch {

            repository.openConversation(
                id
            ).fold(

                onSuccess = { messages ->

                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        openMessages = messages
                    )
                },

                onFailure = {
                    _uiState.value = _uiState.value.copy(
                        openConversationId = null,
                        openMessages = emptyList()
                    )

                    fail(
                        it,
                        "Unable to open that conversation."
                    )
                }
            )
        }
    }

    fun closeConversation() {

        _uiState.value = _uiState.value.copy(
            openConversationId = null,
            openMessages = emptyList(),
            busyAction = null
        )
    }

    fun replyToConversation(
        text: String
    ) {

        val conversationId =
            _uiState.value.openConversationId
                ?: return

        val cleanText = text.trim()

        if (cleanText.isBlank()) {
            validationError(
                "Enter a reply before sending."
            )
            return
        }

        if (!begin("reply")) {
            return
        }

        viewModelScope.launch {

            repository.replyToConversation(
                conversationId = conversationId,
                text = cleanText
            ).fold(

                onSuccess = { messages ->

                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        openMessages =
                            messages.ifEmpty {
                                _uiState.value.openMessages
                            },
                        actionMessage =
                            "Reply sent to the customer."
                    )

                    refreshWorkspaceAfterAction()
                },

                onFailure = {
                    fail(
                        it,
                        "Unable to send that reply."
                    )
                }
            )
        }
    }

    fun setConversationResolved(
        conversationId: String,
        resolved: Boolean
    ) {

        val id = conversationId.trim()

        if (id.isBlank()) {
            validationError(
                "The conversation could not be identified."
            )
            return
        }

        if (!begin("resolve")) {
            return
        }

        viewModelScope.launch {

            repository.setConversationResolved(
                conversationId = id,
                resolved = resolved
            ).fold(

                onSuccess = { conversations ->

                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        conversations = conversations,
                        actionMessage =
                            if (resolved) {
                                "Conversation resolved."
                            } else {
                                "Conversation reopened."
                            }
                    )

                    refreshWorkspaceAfterAction()
                },

                onFailure = {
                    fail(
                        it,
                        "Unable to update the conversation."
                    )
                }
            )
        }
    }

    // -------------------------------------------------------------------------
    // Assistant testing
    // -------------------------------------------------------------------------

    fun testAssistant(
        message: String
    ) {

        val cleanMessage = message.trim()

        if (cleanMessage.isBlank()) {
            validationError(
                "Enter a message to test the assistant."
            )
            return
        }

        val assistantId =
            _uiState.value.primaryAssistant?.id
                ?.takeIf { it.isNotBlank() }

        if (assistantId == null) {
            validationError(
                "Create a business assistant first."
            )
            return
        }

        if (!begin("test")) {
            return
        }

        viewModelScope.launch {

            repository.testAssistant(
                assistantId = assistantId,
                message = cleanMessage
            ).fold(

                onSuccess = { reply ->

                    _uiState.value = _uiState.value.copy(
                        busyAction = null,
                        testReply = reply
                            .ifBlank {
                                "The assistant did not return a reply."
                            },
                        actionMessage =
                            "Assistant test completed."
                    )
                },

                onFailure = {
                    fail(
                        it,
                        "The test message failed."
                    )
                }
            )
        }
    }

    // -------------------------------------------------------------------------
    // UI messages
    // -------------------------------------------------------------------------

    fun clearTestReply() {
        _uiState.value = _uiState.value.copy(
            testReply = null
        )
    }

    fun clearMessage() {
        _uiState.value = _uiState.value.copy(
            actionMessage = null
        )
    }

    fun clearError() {
        _uiState.value = _uiState.value.copy(
            error = null
        )
    }
}