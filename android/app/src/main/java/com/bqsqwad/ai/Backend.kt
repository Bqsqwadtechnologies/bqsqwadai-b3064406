package com.bqsqwad.ai

import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * One turn in a conversation.
 *
 * imageDataUrl may contain a user-selected image/data URL.
 * videoUrl contains a rendered or stored video URL.
 */
data class ChatMessage(
    val id: String,
    val role: String,
    val text: String,
    val imageDataUrl: String? = null,
    val videoUrl: String? = null,
    /** True when this turn could not be delivered; it stays visible so it can be resent. */
    val failed: Boolean = false,
)

/** A saved conversation listed in history. */
data class ChatSummary(
    val id: String,
    val title: String,
    val preview: String,
    val updatedAt: String,
)

/** Account details and current credit balance. */
data class Account(
    val uid: String,
    val email: String,
    val name: String,
    val photo: String,
    val isAdmin: Boolean,
    val credits: Int,
    val plan: String,
)

class BackendException(message: String) : Exception(message)

/**
 * The native app's connection to the BQ Sqwad AI backend.
 *
 * Provider API keys remain server-side.
 * Native requests authenticate with the Firebase ID token.
 */
object Backend {

    private const val ORIGIN = BuildConfig.BACKEND_ORIGIN

    private val json =
        "application/json; charset=utf-8".toMediaType()

    private val client =
        OkHttpClient.Builder()
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(300, TimeUnit.SECONDS)
            .writeTimeout(120, TimeUnit.SECONDS)
            .callTimeout(330, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()

    // -------------------------------------------------------------------------
    // Authentication
    // -------------------------------------------------------------------------

    private fun idTokenBlocking(
        forceRefresh: Boolean = false,
    ): String? {

        val user =
            FirebaseAuth.getInstance().currentUser
                ?: return null

        return runCatching {
            Tasks.await(
                user.getIdToken(forceRefresh)
            ).token
        }.getOrNull()
    }

    fun currentUserId(): String {
        return FirebaseAuth
            .getInstance()
            .currentUser
            ?.uid
            ?: "anonymous"
    }

    private fun Request.Builder.auth(
        token: String?,
    ): Request.Builder {

        if (!token.isNullOrBlank()) {
            header(
                "Authorization",
                "Bearer $token",
            )
        }

        return this
    }

    private fun requestWithAuth(
        builder: Request.Builder,
        forceRefresh: Boolean = false,
    ): Request {

        val token =
            idTokenBlocking(forceRefresh)

        return builder
            .auth(token)
            .build()
    }

    /**
     * Executes an authenticated request and retries once after refreshing
     * the Firebase token when the server returns 401.
     */
    private fun executeAuthenticated(
        builderFactory: (String?) -> Request,
    ): Response {

        var token = idTokenBlocking(false)

        var response =
            client.newCall(
                builderFactory(token)
            ).execute()

        if (response.code == 401) {

            response.close()

            token = idTokenBlocking(true)

            if (token.isNullOrBlank()) {
                throw BackendException(
                    "Your session has expired. Please sign in again."
                )
            }

            response =
                client.newCall(
                    builderFactory(token)
                ).execute()
        }

        return response
    }

    // -------------------------------------------------------------------------
    // Main AI chat
    // -------------------------------------------------------------------------

    private fun messagesJson(
        messages: List<ChatMessage>,
    ): JSONArray {

        val array = JSONArray()

        for (message in messages) {

            val parts = JSONArray()

            if (!message.imageDataUrl.isNullOrBlank()) {

                parts.put(
                    JSONObject()
                        .put("type", "file")
                        .put(
                            "mediaType",
                            detectImageMediaType(
                                message.imageDataUrl
                            )
                        )
                        .put(
                            "filename",
                            "photo.jpg"
                        )
                        .put(
                            "url",
                            message.imageDataUrl
                        )
                )
            }

            if (message.text.isNotBlank()) {

                parts.put(
                    JSONObject()
                        .put("type", "text")
                        .put(
                            "text",
                            message.text
                        )
                )
            }

            if (!message.videoUrl.isNullOrBlank()) {

                parts.put(
                    JSONObject()
                        .put("type", "file")
                        .put(
                            "mediaType",
                            "video/mp4"
                        )
                        .put(
                            "filename",
                            "video.mp4"
                        )
                        .put(
                            "url",
                            message.videoUrl
                        )
                )
            }

            array.put(
                JSONObject()
                    .put("id", message.id)
                    .put("role", message.role)
                    .put("parts", parts)
            )
        }

        return array
    }

    private fun detectImageMediaType(
        value: String,
    ): String {

        val lower =
            value.lowercase()

        return when {
            lower.startsWith("data:image/png") ->
                "image/png"

            lower.startsWith("data:image/webp") ->
                "image/webp"

            lower.startsWith("data:image/gif") ->
                "image/gif"

            lower.startsWith("data:image/heic") ->
                "image/heic"

            lower.startsWith("data:image/heif") ->
                "image/heif"

            else ->
                "image/jpeg"
        }
    }

    // -------------------------------------------------------------------------
    // Main AI chat
    // -------------------------------------------------------------------------

    suspend fun streamChat(
        chatId: String,
        messages: List<ChatMessage>,
        deep: Boolean = false,
        mode: String = "general",
        onDelta: (String) -> Unit,
    ): String = withContext(Dispatchers.IO) {

        if (FirebaseAuth.getInstance().currentUser == null) {
            throw BackendException(
                "Please sign in to use BQ Sqwad AI."
            )
        }

        val body =
            JSONObject()
                .put(
                    "messages",
                    messagesJson(messages)
                )
                .put(
                    "chatId",
                    chatId
                )
                .put(
                    "deep",
                    deep
                )
                .put(
                    "mode",
                    mode
                )
                .toString()
                .toRequestBody(json)

        val requestBuilder =
            Request.Builder()
                .url("$ORIGIN/api/chat")
                .header(
                    "Accept",
                    "text/event-stream"
                )
                .header(
                    "Cache-Control",
                    "no-cache"
                )
                .post(body)

        client.newCall(
            requestWithAuth(requestBuilder)
        ).execute().use { firstResponse ->

            val response =
                if (firstResponse.code == 401) {

                    firstResponse.close()

                    val refreshedToken =
                        idTokenBlocking(true)
                            ?: throw BackendException(
                                "Your session has expired. Please sign in again."
                            )

                    client.newCall(
                        Request.Builder()
                            .url(
                                "$ORIGIN/api/chat"
                            )
                            .header(
                                "Accept",
                                "text/event-stream"
                            )
                            .header(
                                "Cache-Control",
                                "no-cache"
                            )
                            .header(
                                "Authorization",
                                "Bearer $refreshedToken"
                            )
                            .post(body)
                            .build()
                    ).execute()

                } else {
                    firstResponse
                }

            if (response !== firstResponse) {

                response.use {
                    parseStreamingResponse(
                        response = it,
                        onDelta = onDelta,
                    )
                }

            } else {

                parseStreamingResponse(
                    response = response,
                    onDelta = onDelta,
                )
            }
        }
    }

    private fun parseStreamingResponse(
        response: Response,
        onDelta: (String) -> Unit,
    ): String {

        if (!response.isSuccessful) {

            val detail =
                response.body
                    ?.string()
                    ?.take(500)
                    .orEmpty()

            throw BackendException(
                backendErrorMessage(
                    response.code,
                    detail,
                    "The assistant is unavailable right now."
                )
            )
        }

        val source =
            response.body?.source()
                ?: throw BackendException(
                    "Empty response from the assistant."
                )

        val full =
            StringBuilder()

        var sawStreamEvent = false

        while (true) {

            val line =
                source.readUtf8Line()
                    ?: break

            if (!line.startsWith("data:")) {
                continue
            }

            sawStreamEvent = true

            val payload =
                line
                    .removePrefix("data:")
                    .trim()

            if (
                payload.isEmpty() ||
                payload == "[DONE]"
            ) {
                continue
            }

            val event =
                runCatching {
                    JSONObject(payload)
                }.getOrNull()
                    ?: continue

            val type =
                event.optString("type")

            when (type) {

                "text-delta",
                "textDelta",
                "delta" -> {

                    val delta =
                        event.optString(
                            "delta",
                            event.optString(
                                "textDelta",
                                event.optString("text")
                            )
                        )

                    if (delta.isNotEmpty()) {

                        full.append(delta)

                        onDelta(delta)
                    }
                }

                "error",
                "error-event" -> {

                    val message =
                        event.optString(
                            "errorText"
                        ).ifBlank {
                            event.optString(
                                "error"
                            )
                        }.ifBlank {
                            event.optString(
                                "message"
                            )
                        }.ifBlank {
                            "The assistant stopped unexpectedly."
                        }

                    throw BackendException(message)
                }

                "finish",
                "finish-step",
                "message-finish",
                "done" -> {
                    // Stream finished normally.
                }
            }
        }

        if (
            sawStreamEvent &&
            full.isEmpty()
        ) {
            throw BackendException(
                "The assistant returned an empty response."
            )
        }

        if (!sawStreamEvent) {
            throw BackendException(
                "The assistant returned no stream data."
            )
        }

        return full.toString()
    }

    // -------------------------------------------------------------------------
    // History
    // -------------------------------------------------------------------------

    suspend fun listChats():
        List<ChatSummary> = withContext(Dispatchers.IO) {

        val response =
            executeAuthenticated { token ->

                Request.Builder()
                    .url(
                        "$ORIGIN/api/native/chats"
                    )
                    .auth(token)
                    .get()
                    .build()
            }

        response.use {

            val text =
                it.body?.string().orEmpty()

            if (!it.isSuccessful) {

                throw BackendException(
                    errorOf(
                        text,
                        "Could not load your conversations."
                    )
                )
            }

            val array =
                runCatching {
                    JSONObject(text)
                        .optJSONArray("chats")
                }.getOrNull()
                    ?: JSONArray()

            (0 until array.length()).mapNotNull { index ->

                val row =
                    array.optJSONObject(index)
                        ?: return@mapNotNull null

                val id =
                    row.optString("id")

                if (id.isBlank()) {
                    return@mapNotNull null
                }

                ChatSummary(
                    id = id,
                    title = row.optString(
                        "title",
                        "New chat"
                    ),
                    preview = row.optString(
                        "preview"
                    ),
                    updatedAt = row.optString(
                        "updatedAt"
                    ),
                )
            }
        }
    }

    suspend fun loadChat(
        chatId: String,
    ): List<ChatMessage> =
        withContext(Dispatchers.IO) {

            val encoded =
                Uri.encode(chatId)

            val response =
                executeAuthenticated { token ->

                    Request.Builder()
                        .url(
                            "$ORIGIN/api/native/chats?chatId=$encoded"
                        )
                        .auth(token)
                        .get()
                        .build()
                }

            response.use {

                val text =
                    it.body?.string().orEmpty()

                if (!it.isSuccessful) {

                    throw BackendException(
                        errorOf(
                            text,
                            "Could not open that conversation."
                        )
                    )
                }

                val stored =
                    runCatching {
                        JSONObject(text)
                            .optJSONObject("chat")
                            ?.optString(
                                "messagesJson"
                            )
                    }.getOrNull()
                        ?: "[]"

                parseStoredMessages(stored)
            }
        }

    suspend fun saveChat(
        chatId: String,
        messages: List<ChatMessage>,
    ): Boolean =
        withContext(Dispatchers.IO) {

            val body =
                JSONObject()
                    .put(
                        "chatId",
                        chatId
                    )
                    .put(
                        "messages",
                        messagesJson(messages)
                    )
                    .toString()
                    .toRequestBody(json)

            val response =
                executeAuthenticated { token ->

                    Request.Builder()
                        .url(
                            "$ORIGIN/api/native/chats"
                        )
                        .auth(token)
                        .post(body)
                        .build()
                }

            response.use {
                it.isSuccessful
            }
        }

    suspend fun deleteChat(
        chatId: String,
    ): Boolean =
        withContext(Dispatchers.IO) {

            val encoded =
                Uri.encode(chatId)

            val response =
                executeAuthenticated { token ->

                    Request.Builder()
                        .url(
                            "$ORIGIN/api/native/chats?chatId=$encoded"
                        )
                        .auth(token)
                        .delete()
                        .build()
                }

            response.use {
                it.isSuccessful
            }
        }

    // -------------------------------------------------------------------------
    // Account
    // -------------------------------------------------------------------------

    suspend fun account():
        Account? = withContext(Dispatchers.IO) {

        val response =
            executeAuthenticated { token ->

                Request.Builder()
                    .url(
                        "$ORIGIN/api/native/me"
                    )
                    .auth(token)
                    .get()
                    .build()
            }

        response.use {

            if (!it.isSuccessful) {
                return@withContext null
            }

            val text =
                it.body?.string().orEmpty()

            val row =
                runCatching {
                    JSONObject(text)
                }.getOrNull()
                    ?: return@withContext null

            val credits =
                row.optJSONObject("credits")

            Account(
                uid = row.optString("uid"),
                email = row.optString("email"),
                name = row.optString("name"),
                photo = row.optString("photo"),
                isAdmin = row.optBoolean(
                    "isAdmin"
                ),
                credits =
                    credits?.optInt(
                        "total"
                    ) ?: 0,
                plan =
                    credits?.optString(
                        "plan",
                        "free"
                    ) ?: "free",
            )
        }
    }

    suspend fun requestAccountDeletion():
        Boolean = withContext(Dispatchers.IO) {

        val response =
            executeAuthenticated { token ->

                Request.Builder()
                    .url(
                        "$ORIGIN/api/native/me"
                    )
                    .auth(token)
                    .delete()
                    .build()
            }

        response.use {
            it.isSuccessful
        }
    }

    // -------------------------------------------------------------------------
    // Generic JSON GET
    // -------------------------------------------------------------------------

    private fun getJson(
        path: String,
        authenticated: Boolean,
    ): JSONObject? {

        val requestBuilder =
            Request.Builder()
                .url("$ORIGIN$path")
                .get()

        val response =
            if (authenticated) {

                executeAuthenticated { token ->
                    requestBuilder
                        .auth(token)
                        .build()
                }

            } else {

                client.newCall(
                    requestBuilder.build()
                ).execute()
            }

        return response.use {

            val text =
                it.body?.string().orEmpty()

            if (
                !it.isSuccessful ||
                text.isBlank()
            ) {
                null
            } else {
                runCatching {
                    JSONObject(text)
                }.getOrNull()
            }
        }
    }

    // -------------------------------------------------------------------------
    // Generic authenticated JSON POST
    // -------------------------------------------------------------------------

    private fun postJson(
        path: String,
        payload: JSONObject,
    ): JSONObject {

        val body =
            payload
                .toString()
                .toRequestBody(json)

        val response =
            executeAuthenticated { token ->

                Request.Builder()
                    .url("$ORIGIN$path")
                    .auth(token)
                    .header(
                        "Accept",
                        "application/json"
                    )
                    .post(body)
                    .build()
            }

        response.use {

            val text =
                it.body?.string().orEmpty()

            if (!it.isSuccessful) {

                throw BackendException(
                    backendErrorMessage(
                        it.code,
                        text,
                        "The payment request could not be completed."
                    )
                )
            }

            return runCatching {
                if (text.isBlank()) {
                    JSONObject()
                } else {
                    JSONObject(text)
                }
            }.getOrElse {
                throw BackendException(
                    "The payment server returned an invalid response."
                )
            }
        }
    }

    // -------------------------------------------------------------------------
    // Pricing / billing / referrals / consent
    // -------------------------------------------------------------------------

    suspend fun pricing():
        JSONObject? = withContext(Dispatchers.IO) {

        getJson(
            "/api/native/pricing",
            authenticated = false
        )?.optJSONObject("pricing")
    }

    suspend fun billing():
        JSONObject? = withContext(Dispatchers.IO) {

        getJson(
            "/api/native/billing",
            authenticated = true
        )
    }

    suspend fun referrals():
        JSONObject? = withContext(Dispatchers.IO) {

        getJson(
            "/api/native/referrals",
            authenticated = true
        )
    }

    suspend fun consent():
        JSONObject? = withContext(Dispatchers.IO) {

        getJson(
            "/api/native/consent",
            authenticated = true
        )
    }

    suspend fun saveConsent(
        privacyAccepted: Boolean? = null,
        aiImprovement: String? = null,
        analyticsCookies: Boolean? = null,
        preferenceCookies: Boolean? = null,
    ): Boolean =
        withContext(Dispatchers.IO) {

            val token =
                idTokenBlocking(false)
                    ?: return@withContext false

            val payload =
                JSONObject()

            if (privacyAccepted != null) {
                payload.put(
                    "privacyAccepted",
                    privacyAccepted
                )
            }

            if (
                aiImprovement == "accepted" ||
                aiImprovement == "rejected"
            ) {
                payload.put(
                    "aiImprovement",
                    aiImprovement
                )
            }

            if (
                analyticsCookies != null ||
                preferenceCookies != null
            ) {

                payload.put(
                    "cookies",
                    JSONObject()
                        .put(
                            "analytics",
                            analyticsCookies == true
                        )
                        .put(
                            "preferences",
                            preferenceCookies == true
                        )
                )
            }

            if (payload.length() == 0) {
                return@withContext false
            }

            val body =
                payload
                    .toString()
                    .toRequestBody(json)

            val response =
                executeAuthenticated { refreshedToken ->

                    Request.Builder()
                        .url(
                            "$ORIGIN/api/native/consent"
                        )
                        .auth(
                            refreshedToken ?: token
                        )
                        .post(body)
                        .build()
                }

            response.use {
                it.isSuccessful
            }
        }

    // -------------------------------------------------------------------------
    // Native payment API
    // -------------------------------------------------------------------------

    /**
     * Returns the server's payment configuration/status.
     *
     * Android does not calculate or decide payment amounts.
     */
    suspend fun paymentStatus():
        JSONObject = withContext(Dispatchers.IO) {

        val response =
            getJson(
                "/api/native/payments?action=status",
                authenticated = true
            )

        response
            ?: throw BackendException(
                "Could not load payment information."
            )
    }

    /**
     * Returns the user's receipts from the server.
     */
    suspend fun paymentReceipts():
        JSONObject = withContext(Dispatchers.IO) {

        val response =
            getJson(
                "/api/native/payments?action=receipts",
                authenticated = true
            )

        response
            ?: throw BackendException(
                "Could not load your payment receipts."
            )
    }

    /**
     * Returns the user's recurring subscriptions.
     */
    suspend fun subscriptions():
        JSONObject = withContext(Dispatchers.IO) {

        val response =
            getJson(
                "/api/native/payments?action=subscriptions",
                authenticated = true
            )

        response
            ?: throw BackendException(
                "Could not load your subscriptions."
            )
    }

    /**
     * Gets the live server-side payment preview.
     *
     * planId and promoCode are inputs only.
     * The server remains authoritative for price, currency,
     * conversion and settlement.
     */
    suspend fun paymentPreview(
        planId: String,
        promoCode: String? = null,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            if (planId.isBlank()) {
                throw BackendException(
                    "A payment plan is required."
                )
            }

            val payload =
                JSONObject()
                    .put(
                        "action",
                        "preview"
                    )
                    .put(
                        "planId",
                        planId
                    )

            if (!promoCode.isNullOrBlank()) {
                payload.put(
                    "promoCode",
                    promoCode
                )
            }

            postJson(
                "/api/native/payments",
                payload
            )
        }

    /**
     * Starts the existing hosted Paystack checkout.
     *
     * No Paystack secret or payment verification occurs in Android.
     */
    suspend fun startPaymentCheckout(
        planId: String,
        promoCode: String? = null,
        autoRenew: Boolean? = null,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            if (planId.isBlank()) {
                throw BackendException(
                    "A payment plan is required."
                )
            }

            val payload =
                JSONObject()
                    .put(
                        "action",
                        "checkout"
                    )
                    .put(
                        "planId",
                        planId
                    )

            if (!promoCode.isNullOrBlank()) {
                payload.put(
                    "promoCode",
                    promoCode
                )
            }

            if (autoRenew != null) {
                payload.put(
                    "autoRenew",
                    autoRenew
                )
            }

            postJson(
                "/api/native/payments",
                payload
            )
        }

    /**
     * Sends a Paystack reference to the server.
     *
     * The server performs the actual verification and fulfilment.
     */
    suspend fun confirmPayment(
        reference: String,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            if (reference.isBlank()) {
                throw BackendException(
                    "Payment reference is required."
                )
            }

            val payload =
                JSONObject()
                    .put(
                        "action",
                        "confirm"
                    )
                    .put(
                        "reference",
                        reference
                    )

            postJson(
                "/api/native/payments",
                payload
            )
        }

    /**
     * Starts the existing recurring Paystack subscription engine.
     */
    suspend fun startSubscriptionCheckout(
        planId: String,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            if (planId.isBlank()) {
                throw BackendException(
                    "A subscription plan is required."
                )
            }

            val payload =
                JSONObject()
                    .put(
                        "action",
                        "subscription_checkout"
                    )
                    .put(
                        "planId",
                        planId
                    )

            postJson(
                "/api/native/payments",
                payload
            )
        }

    /**
     * Confirms a recurring subscription reference on the server.
     */
    suspend fun confirmSubscription(
        reference: String,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            if (reference.isBlank()) {
                throw BackendException(
                    "Payment reference is required."
                )
            }

            val payload =
                JSONObject()
                    .put(
                        "action",
                        "subscription_confirm"
                    )
                    .put(
                        "reference",
                        reference
                    )

            postJson(
                "/api/native/payments",
                payload
            )
        }

    /**
     * Cancels an existing recurring subscription through the server.
     */
    suspend fun cancelSubscription(
        planId: String,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            if (planId.isBlank()) {
                throw BackendException(
                    "A subscription plan is required."
                )
            }

            val payload =
                JSONObject()
                    .put(
                        "action",
                        "subscription_cancel"
                    )
                    .put(
                        "planId",
                        planId
                    )

            postJson(
                "/api/native/payments",
                payload
            )
        }

    /**
     * Changes auto-renew through the existing website payment backend.
     */
    suspend fun setPaymentAutoRenew(
        enabled: Boolean,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            val payload =
                JSONObject()
                    .put(
                        "action",
                        "auto_renew"
                    )
                    .put(
                        "enabled",
                        enabled
                    )

            postJson(
                "/api/native/payments",
                payload
            )
        }

    // -------------------------------------------------------------------------
    // Speech-to-text
    // -------------------------------------------------------------------------

    suspend fun transcribe(
        audio: File,
    ): String = withContext(Dispatchers.IO) {

        if (!audio.exists()) {
            throw BackendException(
                "The audio recording could not be found."
            )
        }

        if (audio.length() <= 0L) {
            throw BackendException(
                "The audio recording is empty."
            )
        }

        val form =
            MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart(
                    "file",
                    audio.name,
                    audio.asRequestBody(
                        "audio/mp4".toMediaType()
                    )
                )
                .build()

        val response =
            executeAuthenticated { token ->

                Request.Builder()
                    .url(
                        "$ORIGIN/api/transcribe"
                    )
                    .auth(token)
                    .post(form)
                    .build()
            }

        response.use {

            val text =
                it.body?.string().orEmpty()

            if (!it.isSuccessful) {

                throw BackendException(
                    errorOf(
                        text,
                        "Could not hear that. Please try again."
                    )
                )
            }

            val result =
                runCatching {
                    JSONObject(text)
                }.getOrNull()
                    ?: throw BackendException(
                        "The transcription service returned an invalid response."
                    )

            val transcript =
                result.optString("text")

            if (transcript.isBlank()) {
                throw BackendException(
                    "I couldn't detect any speech in that recording."
                )
            }

            transcript
        }
    }

    // -------------------------------------------------------------------------
    // Text-to-speech
    // -------------------------------------------------------------------------

    suspend fun speak(
        text: String,
        target: File,
    ): Boolean = withContext(Dispatchers.IO) {

        if (text.isBlank()) {
            return@withContext false
        }

        val body =
            JSONObject()
                .put(
                    "text",
                    text.take(4000)
                )
                .toString()
                .toRequestBody(json)

        val response =
            executeAuthenticated { token ->

                Request.Builder()
                    .url(
                        "$ORIGIN/api/tts"
                    )
                    .auth(token)
                    .post(body)
                    .build()
            }

        response.use {

            if (!it.isSuccessful) {
                return@withContext false
            }

            val bytes =
                it.body?.bytes()
                    ?: return@withContext false

            if (bytes.isEmpty()) {
                return@withContext false
            }

            runCatching {
                target.parentFile?.mkdirs()
                target.writeBytes(bytes)
            }.isSuccess
        }
    }

    // -------------------------------------------------------------------------
    // Stored-message parsing
    // -------------------------------------------------------------------------

    private fun parseStoredMessages(
        stored: String,
    ): List<ChatMessage> {

        val array =
            runCatching {
                JSONArray(stored)
            }.getOrNull()
                ?: return emptyList()

        val result =
            mutableListOf<ChatMessage>()

        for (index in 0 until array.length()) {

            val row =
                array.optJSONObject(index)
                    ?: continue

            val role =
                row.optString("role")

            if (
                role != "user" &&
                role != "assistant"
            ) {
                continue
            }

            val parts =
                row.optJSONArray("parts")
                    ?: JSONArray()

            val text =
                StringBuilder()

            var image: String? = null
            var video: String? = null

            for (
                partIndex in
                0 until parts.length()
            ) {

                val part =
                    parts.optJSONObject(
                        partIndex
                    ) ?: continue

                when (
                    part.optString("type")
                ) {

                    "text" -> {

                        text.append(
                            part.optString("text")
                        )
                    }

                    "file" -> {

                        val url =
                            part.optString("url")

                        val mediaType =
                            part.optString(
                                "mediaType"
                            )

                        if (
                            url.isBlank() ||
                            !url.startsWith("http")
                        ) {
                            continue
                        }

                        val lowerUrl =
                            url.substringBefore("?")
                                .lowercase()

                        val isVideo =
                            mediaType.startsWith(
                                "video/"
                            ) ||
                                lowerUrl.endsWith(".mp4") ||
                                lowerUrl.endsWith(".webm") ||
                                lowerUrl.endsWith(".mov") ||
                                lowerUrl.endsWith(".m4v")

                        if (isVideo) {

                            if (video == null) {
                                video = url
                            }

                        } else {

                            if (image == null) {
                                image = url
                            }
                        }
                    }
                }
            }

            if (
                text.isBlank() &&
                image == null &&
                video == null
            ) {
                continue
            }

            result.add(
                ChatMessage(
                    id =
                        row.optString("id")
                            .ifBlank {
                                "m_$index"
                            },
                    role = role,
                    text = text.toString(),
                    imageDataUrl = image,
                    videoUrl = video,
                )
            )
        }

        return result
    }

    // -------------------------------------------------------------------------
    // Error handling
    // -------------------------------------------------------------------------

    private fun backendErrorMessage(
        code: Int,
        detail: String,
        fallback: String,
    ): String {

        return when (code) {

            400 ->
                errorOf(
                    detail,
                    "The request could not be processed."
                )

            401 ->
                "Please sign in again."

            402 ->
                "You are out of credits."

            403 ->
                "You do not have permission to use this feature."

            404 ->
                "The requested BQ Sqwad AI service was not found."

            408 ->
                "The request timed out. Please try again."

            409 ->
                errorOf(
                    detail,
                    "The request conflicts with another operation."
                )

            429 ->
                "Too many requests right now. Please try again shortly."

            in 500..599 ->
                "BQ Sqwad AI is temporarily unavailable. Please try again."

            else ->
                errorOf(
                    detail,
                    fallback
                )
        }
    }

    // -------------------------------------------------------------------------
    // AI Business
    //
    // Every call goes to /api/native/business, which reuses the website's
    // Business workspace engine: same subscription gate, same plan features,
    // same records. No channel tokens or prices are decided on the phone.
    // -------------------------------------------------------------------------

    suspend fun businessSnapshot(): JSONObject =
        withContext(Dispatchers.IO) {

            businessRequest(
                Request.Builder()
                    .url("$ORIGIN/api/native/business")
                    .get(),
                "AI Business could not be loaded."
            )
        }

    suspend fun businessConversation(
        conversationId: String,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            businessRequest(
                Request.Builder()
                    .url(
                        "$ORIGIN/api/native/business" +
                            "?conversationId=" +
                            Uri.encode(conversationId)
                    )
                    .get(),
                "That conversation could not be opened."
            )
        }

    suspend fun businessAction(
        payload: JSONObject,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            businessRequest(
                Request.Builder()
                    .url("$ORIGIN/api/native/business")
                    .post(
                        payload
                            .toString()
                            .toRequestBody(json)
                    ),
                "That business action could not be completed."
            )
        }

    private fun businessRequest(
        builder: Request.Builder,
        fallback: String,
    ): JSONObject {

        val response =
            executeAuthenticated { token ->
                builder
                    .auth(token)
                    .header(
                        "Accept",
                        "application/json"
                    )
                    .build()
            }

        response.use {

            val text =
                it.body?.string().orEmpty()

            if (!it.isSuccessful) {
                throw BackendException(
                    backendErrorMessage(
                        it.code,
                        text,
                        fallback
                    )
                )
            }

            return runCatching {
                if (text.isBlank()) {
                    JSONObject()
                } else {
                    JSONObject(text)
                }
            }.getOrElse {
                throw BackendException(fallback)
            }
        }
    }

    private fun errorOf(
        payload: String,
        fallback: String,
    ): String {

        if (payload.isBlank()) {
            return fallback
        }

        return runCatching {

            val objectPayload =
                JSONObject(payload)

            objectPayload
                .optString("error")
                .ifBlank {
                    objectPayload.optString(
                        "message"
                    )
                }
                .ifBlank {
                    objectPayload.optString(
                        "errorText"
                    )
                }
                .ifBlank {
                    fallback
                }

        }.getOrElse {

            payload
                .trim()
                .replace(
                    Regex("\\s+"),
                    " "
                )
                .take(500)
                .ifBlank {
                    fallback
                }
        }
    }
}
