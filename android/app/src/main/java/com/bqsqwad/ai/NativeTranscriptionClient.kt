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
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/** Native client for the existing /api/transcribe endpoint. */
object NativeTranscriptionClient {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()

    suspend fun transcribe(file: File, language: String? = null): String = withContext(Dispatchers.IO) {
        val user = FirebaseAuth.getInstance().currentUser
            ?: throw BackendException("Please sign in to use voice dictation.")
        val token = Tasks.await(user.getIdToken(false)).token
            ?: throw BackendException("Your session has expired. Please sign in again.")

        val bodyBuilder = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("file", file.name, file.asRequestBody("audio/wav".toMediaType()))
        if (!language.isNullOrBlank() && language != "auto") {
            bodyBuilder.addFormDataPart("language", language.take(2))
        }

        client.newCall(
            Request.Builder()
                .url("${BuildConfig.BACKEND_ORIGIN}/api/transcribe")
                .header("Authorization", "Bearer $token")
                .header("Accept", "application/json")
                .post(bodyBuilder.build())
                .build()
        ).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val message = runCatching { JSONObject(raw).optString("error") }.getOrNull().orEmpty()
                throw BackendException(message.ifBlank { "Transcription failed. Please try again." })
            }
            val text = runCatching { JSONObject(raw).optString("text") }.getOrNull().orEmpty().trim()
            if (text.isBlank()) throw BackendException("I couldn't hear any words. Please try again.")
            text
        }
    }
}
