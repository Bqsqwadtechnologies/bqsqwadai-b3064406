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
        id = "messenger",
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
        id = "widget",
        displayName = "Website Chat"
    ),

    SMS(
        id = "sms",
        displayName = "SMS"
    ),

    PHONE(
        id = "voice",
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

/** A trained business assistant owned by this account. */
data class BusinessAssistant(
    val id: String,
    val name: String,
    val department: String = "",
    val greeting: String = "",
    val enabled: Boolean = true,
    val messagesUsed: Int = 0,
    val publicKey: String = ""
)

/**
 * A Business plan exactly as the server publishes it.
 * Android never calculates or stores its own prices.
 */
data class BusinessPlan(
    val id: String,
    val name: String,
    val monthly: Double,
    val yearly: Double,
    val tagline: String? = null
)

/**
 * A connected customer communication channel.
 */
data class BusinessChannelConnection(
    val id: String,
    val type: BusinessChannelType?,
    val kind: String,
    val displayName: String,
    val status: BusinessConnectionStatus,
    val assistantId: String = "",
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
    val chars: Int = 0,
    val assistantId: String = "",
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
    val note: String? = null,
    val lastMessageAt: String? = null
)

/**
 * Business conversation summary.
 */
data class BusinessConversation(
    val id: String,
    val customerId: String?,
    val customerName: String?,
    val channel: BusinessChannelType?,
    val channelId: String,
    val preview: String,
    val messageCount: Int = 0,
    val resolved: Boolean = false,
    val updatedAt: String? = null
)

/** One stored turn inside a business conversation. */
data class BusinessMessage(
    val id: String,
    val role: String,
    val text: String,
    val createdAt: String? = null
)

/**
 * Business automation configuration.
 *
 * AUTOMATIC means the trained AI can actually send replies
 * through the connected backend channel.
 */
data class BusinessAutomationSettings(
    val mode: BusinessAutomationMode = BusinessAutomationMode.AUTOMATIC,
    val useBusinessKnowledge: Boolean = true
)

/**
 * High-level Business workspace state, as published by the server.
 */
data class BusinessWorkspace(
    val businessId: String,
    val businessName: String,
    val planName: String? = null,
    val planActive: Boolean = false,
    val planExpiresAt: String? = null,
    val planPrice: Double? = null,
    val currency: String = "NGN",
    val plans: List<BusinessPlan> = emptyList(),
    val features: List<String> = emptyList(),
    val isAdmin: Boolean = false,
    val trained: Boolean = false,
    val assistants: List<BusinessAssistant> = emptyList(),
    val automation: BusinessAutomationSettings =
        BusinessAutomationSettings(),
    val channels: List<BusinessChannelConnection> = emptyList(),
    val knowledgeSources: List<BusinessKnowledgeSource> = emptyList(),
    val conversations: List<BusinessConversation> = emptyList(),
    val customers: List<BusinessCustomer> = emptyList(),
    val unreadConversations: Int = 0,
    val activeCustomers: Int = 0,
    val totalConversations: Int = 0,
    val resolutionRate: Int = 0,
    val messagesThisPeriod: Int = 0,
    val bookings: Int = 0
) {
    fun hasFeature(feature: String): Boolean =
        isAdmin || features.contains(feature)
}
