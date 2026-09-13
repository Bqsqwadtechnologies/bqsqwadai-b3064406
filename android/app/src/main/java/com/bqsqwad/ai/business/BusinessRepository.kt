package com.bqsqwad.ai.business

/**
 * Contract between the native Business experience and the
 * BQ Sqwad Business backend.
 *
 * IMPORTANT:
 * - Automatic customer replies are server-side.
 * - The trained business knowledge stays server-side.
 * - OAuth/API credentials are never stored in the Android UI.
 * - No fake/local message sending is implemented here.
 */
interface BusinessRepository {

    suspend fun getWorkspace(): Result<BusinessWorkspace>

    suspend fun getChannels(): Result<List<BusinessChannelConnection>>

    suspend fun connectChannel(
        channel: BusinessChannelType
    ): Result<BusinessChannelConnection>

    suspend fun disconnectChannel(
        channelId: String
    ): Result<Unit>

    suspend fun getKnowledgeSources(): Result<List<BusinessKnowledgeSource>>

    suspend fun getConversations(): Result<List<BusinessConversation>>

    suspend fun getCustomers(): Result<List<BusinessCustomer>>

    suspend fun getAutomationSettings(): Result<BusinessAutomationSettings>

    suspend fun updateAutomationSettings(
        settings: BusinessAutomationSettings
    ): Result<BusinessAutomationSettings>
}

/**
 * Default unavailable implementation.
 *
 * This prevents the native UI from pretending that an integration
 * exists before the corresponding BQ Sqwad server endpoint has been
 * connected.
 */
class UnavailableBusinessRepository : BusinessRepository {

    private fun unavailable(): Result<Nothing> {
        return Result.failure(
            IllegalStateException(
                "BQ Business backend integration is not connected yet."
            )
        )
    }

    override suspend fun getWorkspace(): Result<BusinessWorkspace> {
        return unavailable()
    }

    override suspend fun getChannels():
        Result<List<BusinessChannelConnection>> {
        return unavailable()
    }

    override suspend fun connectChannel(
        channel: BusinessChannelType
    ): Result<BusinessChannelConnection> {
        return unavailable()
    }

    override suspend fun disconnectChannel(
        channelId: String
    ): Result<Unit> {
        return unavailable()
    }

    override suspend fun getKnowledgeSources():
        Result<List<BusinessKnowledgeSource>> {
        return unavailable()
    }

    override suspend fun getConversations():
        Result<List<BusinessConversation>> {
        return unavailable()
    }

    override suspend fun getCustomers():
        Result<List<BusinessCustomer>> {
        return unavailable()
    }

    override suspend fun getAutomationSettings():
        Result<BusinessAutomationSettings> {
        return unavailable()
    }

    override suspend fun updateAutomationSettings(
        settings: BusinessAutomationSettings
    ): Result<BusinessAutomationSettings> {
        return unavailable()
    }
}
