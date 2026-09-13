package com.bqsqwad.ai.business

/**
 * Business communication channels supported by BQ Sqwad AI.
 *
 * The Android app represents the connection and status.
 * Actual OAuth/API communication and automatic sending remain
 * server-side so the trained business AI can operate continuously.
 */
enum class BusinessChannelType(
    val id: String,
    val displayName: String
) {
    WHATSAPP(
        id = "whatsapp",
        displayName = "WhatsApp Business"
    ),

    FACEBOOK_MESSENGER(
        id = "facebook_messenger",
        displayName = "Facebook Messenger"
    ),

    INSTAGRAM(
        id = "instagram",
        displayName = "Instagram"
    ),

    TELEGRAM(
        id = "telegram",
        displayName = "Telegram"
    ),

    EMAIL(
        id = "email",
        displayName = "Business Email"
    ),

    WEBSITE_CHAT(
        id = "website_chat",
        displayName = "Website Chat"
    ),

    SMS(
        id = "sms",
        displayName = "SMS"
    ),

    PHONE(
        id = "phone",
        displayName = "Phone / Voice"
    );

    companion object {
        fun fromId(id: String): BusinessChannelType? {
            return entries.firstOrNull { it.id == id }
        }
    }
}

/**
 * Connection state reported by the BQ Business backend.
 */
enum class BusinessConnectionStatus {
    DISCONNECTED,
    CONNECTING,
    CONNECTED,
    REAUTH_REQUIRED,
    ERROR
}

/**
 * How the trained business AI handles incoming conversations.
 */
enum class BusinessAutomationMode {
    AUTOMATIC,
    APPROVAL_REQUIRED,
    HUMAN_ONLY
}

/**
 * A connected customer communication channel.
 */
data class BusinessChannelConnection(
    val id: String,
    val type: BusinessChannelType,
    val displayName: String,
    val status: BusinessConnectionStatus,
    val accountName: String? = null,
    val accountId: String? = null,
    val lastConnectedAt: String? = null,
    val errorMessage: String? = null
)

/**
 * Approved information the business AI is allowed to use.
 */
data class BusinessKnowledgeSource(
    val id: String,
    val title: String,
    val type: String,
    val enabled: Boolean = true,
    val updatedAt: String? = null
)

/**
 * Customer/lead representation returned by the backend.
 */
data class BusinessCustomer(
    val id: String,
    val name: String?,
    val email: String?,
    val phone: String?,
    val channel: BusinessChannelType?,
    val tags: List<String> = emptyList(),
    val lastMessageAt: String? = null
)

/**
 * Business conversation summary.
 */
data class BusinessConversation(
    val id: String,
    val customerId: String?,
    val customerName: String?,
    val channel: BusinessChannelType,
    val preview: String,
    val unread: Boolean = false,
    val aiHandled: Boolean = false,
    val requiresHuman: Boolean = false,
    val updatedAt: String? = null
)

/**
 * Business automation configuration.
 *
 * The important distinction:
 * AUTOMATIC means the trained AI can actually send replies
 * through the connected backend channel.
 */
data class BusinessAutomationSettings(
    val mode: BusinessAutomationMode = BusinessAutomationMode.AUTOMATIC,
    val useBusinessKnowledge: Boolean = true,
    val allowFollowUps: Boolean = false,
    val escalateUnknownRequests: Boolean = true,
    val escalateSensitiveRequests: Boolean = true,
    val maxAutomaticRepliesPerConversation: Int? = null
)

/**
 * High-level Business workspace state.
 */
data class BusinessWorkspace(
    val businessId: String,
    val businessName: String,
    val trained: Boolean = false,
    val trainingVersion: String? = null,
    val automation: BusinessAutomationSettings =
        BusinessAutomationSettings(),
    val channels: List<BusinessChannelConnection> = emptyList(),
    val knowledgeSources: List<BusinessKnowledgeSource> = emptyList(),
    val unreadConversations: Int = 0,
    val activeCustomers: Int = 0,
    val activeLeads: Int = 0
)
