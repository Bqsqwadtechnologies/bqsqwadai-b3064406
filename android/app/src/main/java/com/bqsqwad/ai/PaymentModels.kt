package com.bqsqwad.ai

/**
 * Native payment models used by the BQ Sqwad AI Android client.
 *
 * Important:
 * - Prices/amounts are supplied by the server.
 * - The Android client never contains payment-provider secret credentials.
 * - Payment verification must always happen server-side.
 * - Payment methods are returned by the server preview/hosted checkout and
 *   are never hard-coded in the Android client.
 */

data class PaymentPlan(
    val id: String,
    val name: String,
    val description: String = "",
    val monthlyPriceUsd: Double? = null,
    val yearlyPriceUsd: Double? = null,
    val credits: Long? = null,
    val features: List<String> = emptyList(),
    val popular: Boolean = false,
    val active: Boolean = true
)

data class PaymentPricing(
    val currency: String = "USD",
    val plans: List<PaymentPlan> = emptyList(),
    val creditPackages: List<CreditPackage> = emptyList()
)

data class CreditPackage(
    val id: String,
    val name: String,
    val credits: Long,
    val priceUsd: Double? = null,
    val description: String = "",
    val active: Boolean = true
)

data class BillingState(
    val credits: Long = 0L,
    val plan: String = "free",
    val subscriptionStatus: String? = null,
    val subscriptionCycle: String? = null,
    val subscriptionEndsAt: String? = null,
    val paymentReady: Boolean = false,
    val transactions: List<PaymentTransaction> = emptyList()
)

data class PaymentTransaction(
    val id: String,
    val reference: String? = null,
    val type: String,
    val status: String,
    val amount: Double? = null,
    val currency: String? = null,
    val description: String? = null,
    val createdAt: String? = null
)

data class SubscriptionState(
    val active: Boolean = false,
    val plan: String? = null,
    val cycle: String? = null,
    val status: String? = null,
    val reference: String? = null,
    val startsAt: String? = null,
    val endsAt: String? = null
)

data class CheckoutSession(
    val reference: String,
    val authorizationUrl: String,
    val accessCode: String? = null
)

data class PaymentVerification(
    val success: Boolean,
    val reference: String,
    val status: String? = null,
    val message: String? = null
)

/**
 * Used by the UI while a payment operation is running.
 */
sealed class PaymentUiState {
    data object Idle : PaymentUiState()
    data object Loading : PaymentUiState()

    data class Success(
        val message: String
    ) : PaymentUiState()

    data class Error(
        val message: String
    ) : PaymentUiState()
}
