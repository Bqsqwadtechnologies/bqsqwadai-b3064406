package com.bqsqwad.ai

import android.net.Uri

/**
 * Native Paystack payment coordinator.
 *
 * IMPORTANT:
 * - Paystack secret credentials never belong in the Android app.
 * - The server remains responsible for creating checkout sessions,
 *   calculating settlement amounts, and verifying payments.
 * - This service only coordinates the native client-side payment flow.
 */
object PaystackService {

    /**
     * Validates and returns a hosted Paystack checkout URL.
     *
     * The URL must come from the authenticated BQ Sqwad AI backend.
     */
    fun checkoutUri(checkoutUrl: String): Uri? {
        if (checkoutUrl.isBlank()) return null

        return runCatching {
            val uri = Uri.parse(checkoutUrl)

            val scheme = uri.scheme?.lowercase()
            val host = uri.host?.lowercase()

            if (scheme != "https" || host.isNullOrBlank()) {
                null
            } else {
                uri
            }
        }.getOrNull()
    }

    /**
     * Extracts a Paystack/BQ Sqwad payment reference from a
     * callback URL.
     *
     * Website callback:
     * /credits?reference=<reference>
     *
     * Paystack may also provide trxref depending on the return URL.
     */
    fun extractReference(callbackUri: Uri?): String? {
        if (callbackUri == null) return null

        val candidates = listOf(
            callbackUri.getQueryParameter("reference"),
            callbackUri.getQueryParameter("trxref"),
            callbackUri.getQueryParameter("ref")
        )

        return candidates
            .asSequence()
            .map { it?.trim() }
            .firstOrNull { !it.isNullOrBlank() }
    }

    /**
     * Determines whether a reference follows the subscription
     * reference convention used by the website.
     */
    fun isSubscriptionReference(reference: String?): Boolean {
        return reference
            ?.trim()
            ?.uppercase()
            ?.startsWith("BQSUB-") == true
    }

    /**
     * Determines whether a callback belongs to the BQ Sqwad
     * credits/payment return route.
     */
    fun isCreditsCallback(uri: Uri?): Boolean {
        if (uri == null) return false

        return uri.path?.trimEnd('/') == "/credits" &&
            !extractReference(uri).isNullOrBlank()
    }

    /**
     * Safely checks whether a URI is an HTTPS hosted checkout URL.
     */
    fun isValidCheckoutUrl(uri: Uri?): Boolean {
        if (uri == null) return false

        return uri.scheme?.equals("https", ignoreCase = true) == true &&
            !uri.host.isNullOrBlank()
    }
}
