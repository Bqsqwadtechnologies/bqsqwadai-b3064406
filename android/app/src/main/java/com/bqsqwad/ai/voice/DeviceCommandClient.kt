package com.bqsqwad.ai.voice

import com.bqsqwad.ai.BackendException
import com.bqsqwad.ai.BuildConfig
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Calls the existing server-side Gemini phone-command interpreter.
 *
 * This client must only be used after the local phone-command gate has decided
 * that the utterance may be a direct device instruction. It must never be used
 * as a fallback for ordinary AI conversation.
 */
object DeviceCommandClient {
    private val json = "application/json; charset=utf-8".toMediaType()
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .callTimeout(25, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    data class Interpretation(
        val type: String?,
        val reason: String,
        val fields: JSONObject,
    )

    suspend fun interpret(text: String): Interpretation = withContext(Dispatchers.IO) {
        val user = FirebaseAuth.getInstance().currentUser
            ?: throw BackendException("Please sign in to use phone commands.")

        val token = Tasks.await(user.getIdToken(false)).token
            ?: throw BackendException("Your session has expired. Please sign in again.")

        val body = JSONObject()
            .put("text", text.trim().take(400))
            .toString()
            .toRequestBody(json)

        val request = Request.Builder()
            .url("${BuildConfig.BACKEND_ORIGIN}/api/native/device-command")
            .header("Accept", "application/json")
            .header("Authorization", "Bearer $token")
            .post(body)
            .build()

        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw BackendException(
                    runCatching { JSONObject(raw).optString("error") }
                        .getOrNull()
                        .orEmpty()
                        .ifBlank { "Phone command interpretation is unavailable." }
                )
            }

            val result = JSONObject(raw)
            val intent = result.optJSONObject("intent")
            Interpretation(
                type = intent?.optString("type")?.takeIf { it.isNotBlank() && it != "NONE" },
                reason = result.optString("reason", "not_a_command"),
                fields = intent ?: JSONObject(),
            )
        }
    }
}
