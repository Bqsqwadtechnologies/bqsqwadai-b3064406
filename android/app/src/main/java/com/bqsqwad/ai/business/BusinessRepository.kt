package com.bqsqwad.ai.business

import com.bqsqwad.ai.Backend
import org.json.JSONArray
import org.json.JSONObject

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

    suspend fun connectTelegram(
        assistantId: String,
        botToken: String
    ): Result<List<BusinessChannelConnection>>

    suspend fun disconnectChannel(
        channelId: String
    ): Result<List<BusinessChannelConnection>>

    suspend fun addKnowledge(
        assistantId: String,
        title: String,
        kind: String,
        content: String
    ): Result<List<BusinessKnowledgeSource>>

    suspend fun removeKnowledge(
        knowledgeId: String
    ): Result<List<BusinessKnowledgeSource>>

    suspend fun setAutomationEnabled(
        assistantId: String,
        enabled: Boolean
    ): Result<Boolean>

    suspend fun createAssistant(
        name: String,
        greeting: String,
        persona: String
    ): Result<BusinessAssistant>

    suspend fun openConversation(
        conversationId: String
    ): Result<List<BusinessMessage>>

    suspend fun replyToConversation(
        conversationId: String,
        text: String
    ): Result<List<BusinessMessage>>

    suspend fun setConversationResolved(
        conversationId: String,
        resolved: Boolean
    ): Result<List<BusinessConversation>>

    suspend fun testAssistant(
        assistantId: String,
        message: String
    ): Result<String>
}

/**
 * The real repository: it talks to `/api/native/business`, which runs the same
 * server logic the website uses. Plans, features, credits and channel
 * credentials all stay on the server.
 */
class HttpBusinessRepository : BusinessRepository {

    override suspend fun getWorkspace(): Result<BusinessWorkspace> =
        runCatching {
            BusinessMapper.workspace(Backend.businessSnapshot())
        }

    override suspend fun connectTelegram(
        assistantId: String,
        botToken: String
    ): Result<List<BusinessChannelConnection>> =
        runCatching {
            val payload = JSONObject()
                .put("action", "connectTelegram")
                .put("assistantId", assistantId)
                .put("botToken", botToken)

            BusinessMapper.channels(
                Backend.businessAction(payload)
                    .optJSONArray("channels")
            )
        }

    override suspend fun disconnectChannel(
        channelId: String
    ): Result<List<BusinessChannelConnection>> =
        runCatching {
            val payload = JSONObject()
                .put("action", "disconnectChannel")
                .put("id", channelId)

            BusinessMapper.channels(
                Backend.businessAction(payload)
                    .optJSONArray("channels")
            )
        }

    override suspend fun addKnowledge(
        assistantId: String,
        title: String,
        kind: String,
        content: String
    ): Result<List<BusinessKnowledgeSource>> =
        runCatching {
            val payload = JSONObject()
                .put("action", "addKnowledge")
                .put("assistantId", assistantId)
                .put("title", title)
                .put("kind", kind)
                .put("content", content)

            BusinessMapper.knowledge(
                Backend.businessAction(payload)
                    .optJSONArray("knowledge")
            )
        }

    override suspend fun removeKnowledge(
        knowledgeId: String
    ): Result<List<BusinessKnowledgeSource>> =
        runCatching {
            val payload = JSONObject()
                .put("action", "removeKnowledge")
                .put("id", knowledgeId)

            BusinessMapper.knowledge(
                Backend.businessAction(payload)
                    .optJSONArray("knowledge")
            )
        }

    override suspend fun setAutomationEnabled(
        assistantId: String,
        enabled: Boolean
    ): Result<Boolean> =
        runCatching {
            val payload = JSONObject()
                .put("action", "setAssistantEnabled")
                .put("id", assistantId)
                .put("enabled", enabled)

            Backend.businessAction(payload)
                .optJSONObject("assistant")
                ?.optBoolean("enabled", enabled)
                ?: enabled
        }

    override suspend fun createAssistant(
        name: String,
        greeting: String,
        persona: String
    ): Result<BusinessAssistant> =
        runCatching {
            val payload = JSONObject()
                .put("action", "saveAssistant")
                .put("name", name)
                .put("greeting", greeting)
                .put("persona", persona)
                .put("enabled", true)

            val assistant =
                Backend.businessAction(payload)
                    .optJSONObject("assistant")
                    ?: throw IllegalStateException(
                        "The assistant could not be created."
                    )

            BusinessMapper.assistant(assistant)
        }

    override suspend fun openConversation(
        conversationId: String
    ): Result<List<BusinessMessage>> =
        runCatching {
            BusinessMapper.messages(
                Backend.businessConversation(conversationId)
                    .optJSONArray("messages")
            )
        }

    override suspend fun replyToConversation(
        conversationId: String,
        text: String
    ): Result<List<BusinessMessage>> =
        runCatching {
            val payload = JSONObject()
                .put("action", "replyToConversation")
                .put("id", conversationId)
                .put("text", text)

            BusinessMapper.messages(
                Backend.businessAction(payload)
                    .optJSONArray("messages")
            )
        }

    override suspend fun setConversationResolved(
        conversationId: String,
        resolved: Boolean
    ): Result<List<BusinessConversation>> =
        runCatching {
            val payload = JSONObject()
                .put("action", "resolveConversation")
                .put("id", conversationId)
                .put("resolved", resolved)

            BusinessMapper.conversations(
                Backend.businessAction(payload)
                    .optJSONArray("conversations")
            )
        }

    override suspend fun testAssistant(
        assistantId: String,
        message: String
    ): Result<String> =
        runCatching {
            val payload = JSONObject()
                .put("action", "testAssistant")
                .put("assistantId", assistantId)
                .put("message", message)

            Backend.businessAction(payload)
                .optString("reply")
                .ifBlank {
                    "The assistant did not return a reply."
                }
        }
}

/** Maps the backend JSON into the native Business models. */
object BusinessMapper {

    fun workspace(payload: JSONObject): BusinessWorkspace {
        val access = payload.optJSONObject("access")
        val tier = payload.optJSONObject("tier")
        val analytics = payload.optJSONObject("analytics")
        val assistants = assistants(payload.optJSONArray("assistants"))
        val primary = assistants.firstOrNull()

        val features = mutableListOf<String>()
        payload.optJSONArray("features")?.let { array ->
            for (index in 0 until array.length()) {
                features.add(array.optString(index))
            }
        }

        return BusinessWorkspace(
            businessId = access?.optString("tierId").orEmpty(),
            businessName = access?.optString("companyName")
                ?.takeIf { it.isNotBlank() && it != "null" }
                ?: "Your business",
            planName = tier?.optString("name")
                ?.takeIf { it.isNotBlank() }
                ?: access?.optString("tierName")
                    ?.takeIf { it.isNotBlank() && it != "null" },
            planActive = access?.optBoolean("active") == true,
            planExpiresAt = access?.optString("expiresAt")
                ?.takeIf { it.isNotBlank() && it != "null" },
            planPrice = tier?.optDouble("monthly", 0.0)?.takeIf { it > 0 },
            currency = payload.optString("currency").ifBlank { "NGN" },
            plans = plans(payload.optJSONArray("plans")),
            features = features,
            isAdmin = payload.optBoolean("isAdmin"),
            trained = (payload.optJSONArray("knowledge")?.length() ?: 0) > 0,
            assistants = assistants,
            automation = BusinessAutomationSettings(
                mode = if (primary?.enabled != false) {
                    BusinessAutomationMode.AUTOMATIC
                } else {
                    BusinessAutomationMode.HUMAN_ONLY
                },
                useBusinessKnowledge = true
            ),
            channels = channels(payload.optJSONArray("channels")),
            knowledgeSources = knowledge(payload.optJSONArray("knowledge")),
            conversations = conversations(payload.optJSONArray("conversations")),
            customers = customers(payload.optJSONArray("leads")),
            unreadConversations = analytics
                ?.optInt("activeConversations") ?: 0,
            activeCustomers = analytics?.optInt("leads") ?: 0,
            totalConversations = analytics?.optInt("conversations") ?: 0,
            resolutionRate = analytics?.optInt("resolutionRate") ?: 0,
            messagesThisPeriod = analytics?.optInt("messagesThisPeriod") ?: 0,
            bookings = analytics?.optInt("bookings") ?: 0
        )
    }

    fun plans(array: JSONArray?): List<BusinessPlan> =
        map(array) { item ->
            BusinessPlan(
                id = item.optString("id"),
                name = item.optString("name"),
                monthly = item.optDouble("monthly", 0.0),
                yearly = item.optDouble("yearly", 0.0),
                tagline = item.optString("tagline")
                    .takeIf { it.isNotBlank() }
            )
        }

    fun assistant(item: JSONObject): BusinessAssistant =
        BusinessAssistant(
            id = item.optString("id"),
            name = item.optString("name").ifBlank { "AI Assistant" },
            department = item.optString("department"),
            greeting = item.optString("greeting"),
            enabled = item.optBoolean("enabled", true),
            messagesUsed = item.optInt("messagesUsed"),
            publicKey = item.optString("publicKey")
        )

    fun assistants(array: JSONArray?): List<BusinessAssistant> =
        map(array) { assistant(it) }

    fun channels(array: JSONArray?): List<BusinessChannelConnection> =
        map(array) { item ->
            val kind = item.optString("kind")

            BusinessChannelConnection(
                id = item.optString("id"),
                type = BusinessChannelType.fromId(kind),
                kind = kind,
                displayName = item.optString("label")
                    .ifBlank {
                        BusinessChannelType.fromId(kind)
                            ?.displayName
                            ?: kind
                    },
                status = when (item.optString("status")) {
                    "connected" -> BusinessConnectionStatus.CONNECTED
                    "pending" -> BusinessConnectionStatus.CONNECTING
                    "error" -> BusinessConnectionStatus.ERROR
                    else -> BusinessConnectionStatus.DISCONNECTED
                },
                assistantId = item.optString("assistantId"),
                lastConnectedAt = item.optString("connectedAt")
                    .takeIf { it.isNotBlank() },
                errorMessage = item.optString("lastError")
                    .takeIf { it.isNotBlank() }
            )
        }

    fun knowledge(array: JSONArray?): List<BusinessKnowledgeSource> =
        map(array) { item ->
            BusinessKnowledgeSource(
                id = item.optString("id"),
                title = item.optString("title"),
                type = item.optString("kind").ifBlank { "text" },
                chars = item.optInt("chars"),
                assistantId = item.optString("assistantId"),
                updatedAt = item.optString("createdAt")
                    .takeIf { it.isNotBlank() }
            )
        }

    fun conversations(array: JSONArray?): List<BusinessConversation> =
        map(array) { item ->
            val channel = item.optString("channel")

            BusinessConversation(
                id = item.optString("id"),
                customerId = item.optString("contactId")
                    .takeIf { it.isNotBlank() },
                customerName = item.optString("contactName")
                    .takeIf { it.isNotBlank() },
                channel = BusinessChannelType.fromId(channel),
                channelId = channel,
                preview = item.optString("lastMessage"),
                messageCount = item.optInt("messageCount"),
                resolved = item.optBoolean("resolved"),
                updatedAt = item.optString("updatedAt")
                    .takeIf { it.isNotBlank() }
            )
        }

    fun customers(array: JSONArray?): List<BusinessCustomer> =
        map(array) { item ->
            BusinessCustomer(
                id = item.optString("id"),
                name = item.optString("name").takeIf { it.isNotBlank() },
                email = item.optString("email").takeIf { it.isNotBlank() },
                phone = item.optString("phone").takeIf { it.isNotBlank() },
                note = item.optString("note").takeIf { it.isNotBlank() },
                lastMessageAt = item.optString("createdAt")
                    .takeIf { it.isNotBlank() }
            )
        }

    fun messages(array: JSONArray?): List<BusinessMessage> =
        map(array) { item ->
            BusinessMessage(
                id = item.optString("id"),
                role = item.optString("role").ifBlank { "user" },
                text = item.optString("text"),
                createdAt = item.optString("createdAt")
                    .takeIf { it.isNotBlank() }
            )
        }

    private fun <T> map(
        array: JSONArray?,
        transform: (JSONObject) -> T
    ): List<T> {
        if (array == null) return emptyList()

        val items = mutableListOf<T>()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            items.add(transform(item))
        }
        return items
    }
}
