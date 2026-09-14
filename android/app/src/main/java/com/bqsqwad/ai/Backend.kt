package com.bqsqwad.ai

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
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * One turn in a conversation. `imageDataUrl` is a photo the user attached or an
 * image BQ Sqwad AI generated; `videoUrl` is a video it rendered.
 */
data class ChatMessage(
    val id: String,
    val role: String,
    val text: String,
    val imageDataUrl: String? = null,
    val videoUrl: String? = null,
)

/** A saved conversation as listed in history. */
data class ChatSummary(
    val id: String,
    val title: String,
    val preview: String,
    val updatedAt: String,
)

/** Account details and the live credit balance. */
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
 * The app's only connection to BQ Sqwad AI.
 *
 * Every request carries the signed-in user's Firebase ID token, and the backend
 * does all the work it already does for the website: model routing, credits,
 * tools, history and safety. The app holds no keys and makes no direct provider
 * calls.
 */
object Backend {
    private const val ORIGIN = BuildConfig.BACKEND_ORIGIN
    private val json = "application/json; charset=utf-8".toMediaType()

    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(300, TimeUnit.SECONDS)
        .writeTimeout(120, TimeUnit.SECONDS)
        .build()

    /** Fresh Firebase ID token, or null when nobody is signed in. */
    private fun idTokenBlocking(): String? {
        val user = FirebaseAuth.getInstance().currentUser ?: return null
        return runCatching {
            Tasks.await(user.getIdToken(false)).token
        }.getOrNull()
    }

    /**
     * Returns the Firebase UID of the currently signed-in user.
     *
     * Used by Live Camera and other native AI sessions to keep their
     * temporary session/context identifiers tied to the signed-in account.
     */
    fun currentUserId(): String {
        return FirebaseAuth
            .getInstance()
            .currentUser
            ?.uid
            ?: "anonymous"
    }

    private fun Request.Builder.auth(token: String?): Request.Builder =
        if (token.isNullOrBlank()) {
            this
        } else {
            header("Authorization", "Bearer $token")
        }

    private fun messagesJson(messages: List<ChatMessage>): JSONArray {
        val array = JSONArray()

        for (message in messages) {
            val parts = JSONArray()

            if (!message.imageDataUrl.isNullOrBlank()) {
                parts.put(
                    JSONObject()
                        .put("type", "file")
                        .put("mediaType", "image/jpeg")
                        .put("filename", "photo.jpg")
                        .put("url", message.imageDataUrl),
                )
            }

            if (message.text.isNotBlank()) {
                parts.put(
                    JSONObject()
                        .put("type", "text")
                        .put("text", message.text),
                )
            }

            array.put(
                JSONObject()
                    .put("id", message.id)
                    .put("role", message.role)
                    .put("parts", parts),
            )
        }

        return array
    }

    /**
     * Streams an assistant reply. `onDelta` is called with each new piece of
     * text as it arrives, exactly like the website's typing effect.
     */
    suspend fun streamChat(
        chatId: String,
        messages: List<ChatMessage>,
        deep: Boolean = false,
        mode: String = "general",
        onDelta: (String) -> Unit,
    ): String = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()

        val body = JSONObject()
            .put("messages", messagesJson(messages))
            .put("chatId", chatId)
            .put("deep", deep)
            .put("mode", mode)
            .toString()
            .toRequestBody(json)

        val request = Request.Builder()
            .url("$ORIGIN/api/chat")
            .auth(token)
            .header("Accept", "text/event-stream")
            .post(body)
            .build()

        client.newCall(request).execute().use { response ->

            if (!response.isSuccessful) {
                val detail = response.body?.string()?.take(300).orEmpty()

                throw BackendException(
                    when (response.code) {
                        401 -> "Please sign in again."
                        402 -> "You are out of credits."
                        429 -> "Too many requests right now. Please try again shortly."
                        else -> {
                            if (detail.isNotBlank()) {
                                detail
                            } else {
                                "The assistant is unavailable right now."
                            }
                        }
                    },
                )
            }

            val source = response.body?.source()
                ?: throw BackendException("Empty response.")

            val full = StringBuilder()

            while (true) {
                val line = source.readUtf8Line() ?: break

                if (!line.startsWith("data:")) {
                    continue
                }

                val payload = line
                    .removePrefix("data:")
                    .trim()

                if (payload.isEmpty() || payload == "[DONE]") {
                    continue
                }

                val event = runCatching {
                    JSONObject(payload)
                }.getOrNull() ?: continue

                when (event.optString("type")) {

                    "text-delta" -> {
                        val delta = event.optString(
                            "delta",
                            event.optString("textDelta"),
                        )

                        if (delta.isNotEmpty()) {
                            full.append(delta)
                            onDelta(delta)
                        }
                    }

                    "error" -> {
                        throw BackendException(
                            event.optString("errorText")
                                .ifBlank {
                                    "The assistant stopped unexpectedly."
                                },
                        )
                    }
                }
            }

            full.toString()
        }
    }

    /** History list, newest first, shared with the website. */
    suspend fun listChats(): List<ChatSummary> = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()
            ?: return@withContext emptyList()

        val request = Request.Builder()
            .url("$ORIGIN/api/native/chats")
            .auth(token)
            .get()
            .build()

        client.newCall(request).execute().use { response ->

            val text = response.body?.string().orEmpty()

            if (!response.isSuccessful) {
                throw BackendException(
                    errorOf(
                        text,
                        "Could not load your conversations.",
                    ),
                )
            }

            val array = JSONObject(text)
                .optJSONArray("chats")
                ?: JSONArray()

            (0 until array.length()).map { index ->

                val row = array.getJSONObject(index)

                ChatSummary(
                    id = row.optString("id"),
                    title = row.optString(
                        "title",
                        "New chat",
                    ),
                    preview = row.optString("preview"),
                    updatedAt = row.optString("updatedAt"),
                )
            }
        }
    }

    /** Loads the full messages of one saved conversation. */
    suspend fun loadChat(
        chatId: String,
    ): List<ChatMessage> = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()
            ?: return@withContext emptyList()

        val request = Request.Builder()
            .url("$ORIGIN/api/native/chats?chatId=$chatId")
            .auth(token)
            .get()
            .build()

        client.newCall(request).execute().use { response ->

            val text = response.body?.string().orEmpty()

            if (!response.isSuccessful) {
                throw BackendException(
                    errorOf(
                        text,
                        "Could not open that conversation.",
                    ),
                )
            }

            val stored = JSONObject(text)
                .optJSONObject("chat")
                ?.optString("messagesJson")
                ?: "[]"

            parseStoredMessages(stored)
        }
    }

    /** Saves the conversation so it appears on the website too. */
    suspend fun saveChat(
        chatId: String,
        messages: List<ChatMessage>,
    ) = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()
            ?: return@withContext

        val body = JSONObject()
            .put("chatId", chatId)
            .put("messages", messagesJson(messages))
            .toString()
            .toRequestBody(json)

        val request = Request.Builder()
            .url("$ORIGIN/api/native/chats")
            .auth(token)
            .post(body)
            .build()

        client.newCall(request).execute().close()
    }

    suspend fun deleteChat(
        chatId: String,
    ) = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()
            ?: return@withContext

        val request = Request.Builder()
            .url("$ORIGIN/api/native/chats?chatId=$chatId")
            .auth(token)
            .delete()
            .build()

        client.newCall(request).execute().close()
    }

    /** Profile plus live credit balance. */
    suspend fun account(): Account? = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()
            ?: return@withContext null

        val request = Request.Builder()
            .url("$ORIGIN/api/native/me")
            .auth(token)
            .get()
            .build()

        client.newCall(request).execute().use { response ->

            val text = response.body?.string().orEmpty()

            if (!response.isSuccessful) {
                return@withContext null
            }

            val row = JSONObject(text)
            val credits = row.optJSONObject("credits")

            Account(
                uid = row.optString("uid"),
                email = row.optString("email"),
                name = row.optString("name"),
                photo = row.optString("photo"),
                isAdmin = row.optBoolean("isAdmin"),
                credits = credits?.optInt("total") ?: 0,
                plan = credits?.optString(
                    "plan",
                    "free",
                ) ?: "free",
            )
        }
    }

    /**
     * Asks BQ Sqwad AI to delete this account. Nothing is deleted straight away:
     * the same confirmation email the website sends has to be opened first.
     */
    suspend fun requestAccountDeletion(): Boolean =
        withContext(Dispatchers.IO) {

            val token = idTokenBlocking()
                ?: return@withContext false

            val request = Request.Builder()
                .url("$ORIGIN/api/native/me")
                .auth(token)
                .delete()
                .build()

            client.newCall(request).execute().use { response ->
                response.isSuccessful
            }
        }

    /**
     * Shared reader for the small read-only account endpoints below.
     *
     * Every one of them returns the exact same records the website shows, so
     * the app never calculates prices, credits or rewards on the phone.
     */
    private fun getJson(
        path: String,
        authenticated: Boolean,
    ): JSONObject? {
        val token = if (authenticated) {
            idTokenBlocking() ?: return null
        } else {
            null
        }

        val request = Request.Builder()
            .url("$ORIGIN$path")
            .auth(token)
            .get()
            .build()

        return client.newCall(request).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful || text.isBlank()) {
                null
            } else {
                runCatching { JSONObject(text) }.getOrNull()
            }
        }
    }

    /** Live prices and plans, exactly as the admin dashboard has set them. */
    suspend fun pricing(): JSONObject? = withContext(Dispatchers.IO) {
        getJson("/api/native/pricing", authenticated = false)
            ?.optJSONObject("pricing")
    }

    /** Receipts, credit history and the caller's current plan access. */
    suspend fun billing(): JSONObject? = withContext(Dispatchers.IO) {
        getJson("/api/native/billing", authenticated = true)
    }

    /** The caller's own referral code, points, history and rewards. */
    suspend fun referrals(): JSONObject? = withContext(Dispatchers.IO) {
        getJson("/api/native/referrals", authenticated = true)
    }

    /** Current privacy wording plus the choices this account has recorded. */
    suspend fun consent(): JSONObject? = withContext(Dispatchers.IO) {
        getJson("/api/native/consent", authenticated = true)
    }

    /**
     * Records an explicit privacy choice. Optional consent stays off unless the
     * person accepts it, and the choice is stored on the account, so it shows
     * up on the website too.
     */
    suspend fun saveConsent(
        privacyAccepted: Boolean? = null,
        aiImprovement: String? = null,
        analyticsCookies: Boolean? = null,
        preferenceCookies: Boolean? = null,
    ): Boolean = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()
            ?: return@withContext false

        val payload = JSONObject()
        if (privacyAccepted == true) payload.put("privacyAccepted", true)
        if (aiImprovement == "accepted" || aiImprovement == "rejected") {
            payload.put("aiImprovement", aiImprovement)
        }
        if (analyticsCookies != null || preferenceCookies != null) {
            payload.put(
                "cookies",
                JSONObject()
                    .put("analytics", analyticsCookies == true)
                    .put("preferences", preferenceCookies == true),
            )
        }
        if (payload.length() == 0) return@withContext false

        val request = Request.Builder()
            .url("$ORIGIN/api/native/consent")
            .auth(token)
            .post(payload.toString().toRequestBody(json))
            .build()

        client.newCall(request).execute().use { response ->
            response.isSuccessful
        }
    }


    /**
     * Asks the server to create a payment for a plan or credit package.
     *
     * The phone never states a price and never handles card details: the server
     * decides the amount from the live pricing record and returns the payment
     * provider's own secure page, which we open outside the app.
     */
    suspend fun startCheckout(
        kind: String,
        planId: String,
        promoCode: String? = null,
        autoRenew: Boolean = false,
    ): JSONObject? = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()
            ?: return@withContext null

        val payload = JSONObject()
            .put("action", "start")
            .put("kind", kind)
            .put("planId", planId)
            .put("autoRenew", autoRenew)
        if (!promoCode.isNullOrBlank()) payload.put("promoCode", promoCode.trim())

        postCheckout(token, payload)
    }

    /**
     * Asks the server to check a payment reference with the provider and, if the
     * money really arrived, add the credits. Safe to call more than once.
     */
    suspend fun confirmCheckout(
        reference: String,
    ): JSONObject? = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()
            ?: return@withContext null

        postCheckout(
            token,
            JSONObject()
                .put("action", "confirm")
                .put("reference", reference),
        )
    }

    private fun postCheckout(
        token: String,
        payload: JSONObject,
    ): JSONObject? {

        val request = Request.Builder()
            .url("$ORIGIN/api/native/checkout")
            .auth(token)
            .post(payload.toString().toRequestBody(json))
            .build()

        return client.newCall(request).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (text.isBlank()) null else runCatching { JSONObject(text) }.getOrNull()
        }
    }

    /** Speech to text for the Voice screen. Returns what the user said. */
    suspend fun transcribe(
        audio: File,
    ): String = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()

        val form = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart(
                "file",
                audio.name,
                audio.asRequestBody(
                    "audio/mp4".toMediaType(),
                ),
            )
            .build()

        val request = Request.Builder()
            .url("$ORIGIN/api/transcribe")
            .auth(token)
            .post(form)
            .build()

        client.newCall(request).execute().use { response ->

            val text = response.body?.string().orEmpty()

            if (!response.isSuccessful) {
                throw BackendException(
                    errorOf(
                        text,
                        "Could not hear that. Please try again.",
                    ),
                )
            }

            JSONObject(text).optString("text")
        }
    }

    /**
     * Text to speech. Writes the spoken audio to `target` and returns true;
     * a false result means the backend has no voice engine available, and the
     * caller falls back to the device's own voice.
     */
    suspend fun speak(
        text: String,
        target: File,
    ): Boolean = withContext(Dispatchers.IO) {

        val token = idTokenBlocking()

        val body = JSONObject()
            .put("text", text.take(4000))
            .toString()
            .toRequestBody(json)

        val request = Request.Builder()
            .url("$ORIGIN/api/tts")
            .auth(token)
            .post(body)
            .build()

        client.newCall(request).execute().use { response ->

            if (!response.isSuccessful) {
                return@withContext false
            }

            val bytes = response.body?.bytes()
                ?: return@withContext false

            target.writeBytes(bytes)

            true
        }
    }

    private fun errorOf(
        payload: String,
        fallback: String,
    ): String =
        runCatching {
            JSONObject(payload)
                .optString("error")
                .ifBlank { fallback }
        }.getOrDefault(fallback)

    /** Reads the website's stored message format back into app messages. */
    private fun parseStoredMessages(
        stored: String,
    ): List<ChatMessage> {

        val array = runCatching {
            JSONArray(stored)
        }.getOrNull() ?: return emptyList()

        val result = mutableListOf<ChatMessage>()

        for (index in 0 until array.length()) {

            val row = array.optJSONObject(index)
                ?: continue

            val role = row.optString("role")

            if (role != "user" && role != "assistant") {
                continue
            }

            val parts = row.optJSONArray("parts")
                ?: JSONArray()

            val text = StringBuilder()

            var image: String? = null
            var video: String? = null

            for (partIndex in 0 until parts.length()) {

                val part = parts.optJSONObject(partIndex)
                    ?: continue

                when (part.optString("type")) {

                    "text" -> {
                        text.append(
                            part.optString("text"),
                        )
                    }

                    "file" -> {

                        val url = part.optString("url")
                        val kind = part.optString("mediaType")

                        val isVideo =
                            kind.startsWith("video") ||
                                url.substringBefore("?")
                                    .endsWith(
                                        ".mp4",
                                        ignoreCase = true,
                                    )

                        if (url.startsWith("http")) {

                            if (isVideo) {
                                if (video == null) {
                                    video = url
                                }
                            } else if (image == null) {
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
                    id = row.optString("id")
                        .ifBlank { "m_$index" },
                    role = role,
                    text = text.toString(),
                    imageDataUrl = image,
                    videoUrl = video,
                ),
            )
        }

        return result
    }
}
