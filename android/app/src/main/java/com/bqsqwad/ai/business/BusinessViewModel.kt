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
    val workspace: BusinessWorkspace? = null,
    val channels: List<BusinessChannelConnection> = emptyList(),
    val conversations: List<BusinessConversation> = emptyList(),
    val customers: List<BusinessCustomer> = emptyList(),
    val knowledgeSources: List<BusinessKnowledgeSource> = emptyList(),
    val automation: BusinessAutomationSettings =
        BusinessAutomationSettings(),
    val error: String? = null,
    val actionMessage: String? = null
)

class BusinessViewModel(
    private val repository: BusinessRepository =
        UnavailableBusinessRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(BusinessUiState())
    val uiState: StateFlow<BusinessUiState> = _uiState.asStateFlow()

    fun load() {
        if (_uiState.value.loading) return

        _uiState.value = _uiState.value.copy(
            loading = true,
            error = null
        )

        viewModelScope.launch {
            val workspaceResult = repository.getWorkspace()

            workspaceResult.fold(
                onSuccess = { workspace ->
                    _uiState.value = _uiState.value.copy(
                        loading = false,
                        workspace = workspace,
                        channels = workspace.channels,
                        knowledgeSources = workspace.knowledgeSources,
                        automation = workspace.automation,
                        error = null
                    )

                    loadSupportingData()
                },
                onFailure = { error ->
                    _uiState.value = _uiState.value.copy(
                        loading = false,
                        error = error.message
                            ?: "Unable to load AI Business."
                    )
                }
            )
        }
    }

    fun refresh() {
        if (_uiState.value.refreshing) return

        _uiState.value = _uiState.value.copy(
            refreshing = true,
            error = null
        )

        viewModelScope.launch {
            val workspaceResult = repository.getWorkspace()

            workspaceResult.fold(
                onSuccess = { workspace ->
                    _uiState.value = _uiState.value.copy(
                        refreshing = false,
                        workspace = workspace,
                        channels = workspace.channels,
                        knowledgeSources = workspace.knowledgeSources,
                        automation = workspace.automation,
                        error = null
                    )

                    loadSupportingData()
                },
                onFailure = { error ->
                    _uiState.value = _uiState.value.copy(
                        refreshing = false,
                        error = error.message
                            ?: "Unable to refresh AI Business."
                    )
                }
            )
        }
    }

    private fun loadSupportingData() {
        viewModelScope.launch {
            val channels = repository.getChannels()
            val knowledge = repository.getKnowledgeSources()
            val conversations = repository.getConversations()
            val customers = repository.getCustomers()
            val automation = repository.getAutomationSettings()

            channels.onSuccess {
                _uiState.value = _uiState.value.copy(
                    channels = it
                )
            }

            knowledge.onSuccess {
                _uiState.value = _uiState.value.copy(
                    knowledgeSources = it
                )
            }

            conversations.onSuccess {
                _uiState.value = _uiState.value.copy(
                    conversations = it
                )
            }

            customers.onSuccess {
                _uiState.value = _uiState.value.copy(
                    customers = it
                )
            }

            automation.onSuccess {
                _uiState.value = _uiState.value.copy(
                    automation = it
                )
            }
        }
    }

    fun connectChannel(channel: BusinessChannelType) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                error = null,
                actionMessage = null
            )

            repository.connectChannel(channel).fold(
                onSuccess = { connection ->
                    val updated = _uiState.value.channels
                        .filterNot { it.id == connection.id } +
                        connection

                    _uiState.value = _uiState.value.copy(
                        channels = updated,
                        actionMessage =
                            "${connection.displayName} connection started."
                    )
                },
                onFailure = { error ->
                    _uiState.value = _uiState.value.copy(
                        error = error.message
                            ?: "Unable to connect channel."
                    )
                }
            )
        }
    }

    fun disconnectChannel(channelId: String) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                error = null,
                actionMessage = null
            )

            repository.disconnectChannel(channelId).fold(
                onSuccess = {
                    _uiState.value = _uiState.value.copy(
                        channels = _uiState.value.channels.map {
                            if (it.id == channelId) {
                                it.copy(
                                    status =
                                        BusinessConnectionStatus.DISCONNECTED
                                )
                            } else {
                                it
                            }
                        },
                        actionMessage = "Channel disconnected."
                    )
                },
                onFailure = { error ->
                    _uiState.value = _uiState.value.copy(
                        error = error.message
                            ?: "Unable to disconnect channel."
                    )
                }
            )
        }
    }

    fun updateAutomation(
        settings: BusinessAutomationSettings
    ) {
        viewModelScope.launch {
            _uiState.value = _uiState.value.copy(
                error = null,
                actionMessage = null
            )

            repository.updateAutomationSettings(settings).fold(
                onSuccess = { updated ->
                    _uiState.value = _uiState.value.copy(
                        automation = updated,
                        actionMessage =
                            "Business automation updated."
                    )
                },
                onFailure = { error ->
                    _uiState.value = _uiState.value.copy(
                        error = error.message
                            ?: "Unable to update automation."
                    )
                }
            )
        }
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
