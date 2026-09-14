package com.bqsqwad.ai

import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * Coordinates payment-related communication between the native UI
 * and the existing BQ Sqwad AI backend.
 *
 * IMPORTANT:
 * - No Paystack secret key belongs here.
 * - No payment amount is hard-coded here.
 * - The server remains authoritative for pricing, checkout,
 *   payment verification, credits and subscriptions.
 *
 * This repository intentionally keeps payment operations behind one
 * native abstraction so the Compose screens do not contain networking
 * or payment-provider logic.
 */
object PaymentRepository {

    /**
     * Existing pricing endpoint exposed by Backend.kt.
     *
     * The response is converted into the native PaymentPricing model.
     */
    suspend fun getPricing(): PaymentPricing = withContext(Dispatchers.IO) {
        val response = Backend.pricing()
        parsePricing(response)
    }

    /**
     * Existing billing endpoint exposed by Backend.kt.
     *
     * The response is converted into BillingState.
     */
    suspend fun getBilling(): BillingState = withContext(Dispatchers.IO) {
        val response = Backend.billing()
        parseBilling(response)
    }

    /**
     * Refreshes both pricing and billing information.
     *
     * Useful after:
     * - app launch
     * - returning from payment
     * - successful verification
     * - subscription changes
     */
    suspend fun refresh(): PaymentSnapshot = withContext(Dispatchers.IO) {
        val pricingResponse = Backend.pricing()
        val billingResponse = Backend.billing()

        PaymentSnapshot(
            pricing = parsePricing(pricingResponse),
            billing = parseBilling(billingResponse)
        )
    }

    /**
     * Opens a server-provided checkout URL.
     *
     * This method does NOT create a Paystack transaction itself.
     * Checkout creation must be connected to the exact existing
     * website/server payment function once its native contract is
     * confirmed.
     */
    fun checkoutUri(url: String): Uri? {
        if (url.isBlank()) return null

        return runCatching {
            Uri.parse(url)
        }.getOrNull()
    }

    /**
     * Validates a Paystack return/reference without performing
     * verification locally.
     *
     * Actual verification MUST remain server-side.
     */
    fun extractPaymentReference(uri: Uri?): String? {
        if (uri == null) return null

        val candidates = listOf(
            uri.getQueryParameter("reference"),
            uri.getQueryParameter("trxref"),
            uri.getQueryParameter("ref")
        )

        return candidates
            .firstOrNull { !it.isNullOrBlank() }
            ?.trim()
    }

    /**
     * Detects the subscription-reference convention already used
     * by the website.
     */
    fun isSubscriptionReference(reference: String?): Boolean {
        return reference
            ?.trim()
            ?.uppercase()
            ?.startsWith("BQSUB-") == true
    }

    /**
     * Returns the current user's account state through Backend.kt.
     *
     * This is useful after payment verification because credits,
     * plan and account state are server-owned.
     */
    suspend fun getAccount(): Account = withContext(Dispatchers.IO) {
        Backend.account()
    }

    /**
     * Refreshes billing + account information after a successful
     * payment verification.
     */
    suspend fun refreshAfterPayment(): PaymentSnapshot =
        withContext(Dispatchers.IO) {
            val billingResponse = Backend.billing()
            val account = Backend.account()
            val pricingResponse = Backend.pricing()

            PaymentSnapshot(
                pricing = parsePricing(pricingResponse),
                billing = parseBilling(billingResponse),
                account = account
            )
        }

    private fun parsePricing(root: JSONObject): PaymentPricing {
        val pricing = root.optJSONObject("pricing")
            ?: root

        val currency = pricing.optString(
            "currency",
            "USD"
        ).ifBlank { "USD" }

        val plans = mutableListOf<PaymentPlan>()
        val packages = mutableListOf<CreditPackage>()

        val planArray = firstArray(
            pricing,
            "plans",
            "subscriptionPlans",
            "subscriptions"
        )

        if (planArray != null) {
            for (i in 0 until planArray.length()) {
                val item = planArray.optJSONObject(i)
                    ?: continue

                plans += parsePlan(item)
            }
        }

        val packageArray = firstArray(
            pricing,
            "creditPackages",
            "packages",
            "credits"
        )

        if (packageArray != null) {
            for (i in 0 until packageArray.length()) {
                val item = packageArray.optJSONObject(i)
                    ?: continue

                packages += parseCreditPackage(item)
            }
        }

        return PaymentPricing(
            currency = currency,
            plans = plans,
            creditPackages = packages
        )
    }

    private fun parsePlan(item: JSONObject): PaymentPlan {
        val features = mutableListOf<String>()

        val featureArray = item.optJSONArray("features")

        if (featureArray != null) {
            for (i in 0 until featureArray.length()) {
                val value = featureArray.optString(i)

                if (value.isNotBlank()) {
                    features += value
                }
            }
        }

        return PaymentPlan(
            id = item.optString(
                "id",
                item.optString("slug")
            ),
            name = item.optString(
                "name",
                item.optString("title", "Plan")
            ),
            description = item.optString(
                "description",
                ""
            ),
            monthlyPriceUsd = item.optNullableDouble(
                "monthlyPriceUsd",
                "monthlyUsd",
                "monthlyPrice"
            ),
            yearlyPriceUsd = item.optNullableDouble(
                "yearlyPriceUsd",
                "yearlyUsd",
                "yearlyPrice"
            ),
            credits = item.optNullableLong(
                "credits",
                "creditAmount"
            ),
            features = features,
            popular = item.optBoolean(
                "popular",
                false
            ),
            active = item.optBoolean(
                "active",
                true
            )
        )
    }

    private fun parseCreditPackage(item: JSONObject): CreditPackage {
        return CreditPackage(
            id = item.optString(
                "id",
                item.optString("slug")
            ),
            name = item.optString(
                "name",
                item.optString("title", "Credits")
            ),
            credits = item.optLong(
                "credits",
                item.optLong("amount", 0L)
            ),
            priceUsd = item.optNullableDouble(
                "priceUsd",
                "usdPrice",
                "price"
            ),
            description = item.optString(
                "description",
                ""
            ),
            active = item.optBoolean(
                "active",
                true
            )
        )
    }

    private fun parseBilling(root: JSONObject): BillingState {
        val billing = root.optJSONObject("billing")
            ?: root

        val creditsObject = billing.optJSONObject("credits")

        val credits = when {
            creditsObject != null ->
                creditsObject.optLong(
                    "total",
                    creditsObject.optLong("balance", 0L)
                )

            billing.has("credits") ->
                billing.optLong("credits", 0L)

            else -> 0L
        }

        val plan = when {
            !billing.optString("plan").isNullOrBlank() ->
                billing.optString("plan")

            creditsObject != null ->
                creditsObject.optString("plan", "free")

            else -> "free"
        }

        val subscription =
            billing.optJSONObject("subscription")
                ?: billing.optJSONObject("currentSubscription")

        val transactions =
            parseTransactions(
                firstArray(
                    billing,
                    "transactions",
                    "history",
                    "paymentHistory"
                )
            )

        return BillingState(
            credits = credits,
            plan = plan.ifBlank { "free" },
            subscriptionStatus =
                subscription?.optStringOrNull("status"),
            subscriptionCycle =
                subscription?.optStringOrNull("cycle"),
            subscriptionEndsAt =
                subscription?.optStringOrNull("endsAt")
                    ?: subscription?.optStringOrNull("endDate"),
            paymentReady =
                billing.optBoolean(
                    "paymentReady",
                    billing.optBoolean(
                        "ready",
                        false
                    )
                ),
            transactions = transactions
        )
    }

    private fun parseTransactions(
        array: JSONArray?
    ): List<PaymentTransaction> {

        if (array == null) return emptyList()

        val result = mutableListOf<PaymentTransaction>()

        for (i in 0 until array.length()) {
            val item = array.optJSONObject(i)
                ?: continue

            result += PaymentTransaction(
                id = item.optString(
                    "id",
                    item.optString("transactionId")
                ),
                reference =
                    item.optStringOrNull("reference")
                        ?: item.optStringOrNull("ref"),
                type = item.optString(
                    "type",
                    "payment"
                ),
                status = item.optString(
                    "status",
                    "unknown"
                ),
                amount = item.optNullableDouble(
                    "amount"
                ),
                currency =
                    item.optStringOrNull("currency"),
                description =
                    item.optStringOrNull("description")
                        ?: item.optStringOrNull("reason"),
                createdAt =
                    item.optStringOrNull("createdAt")
                        ?: item.optStringOrNull("created_at")
            )
        }

        return result
    }

    private fun firstArray(
        json: JSONObject,
        vararg names: String
    ): JSONArray? {
        for (name in names) {
            val array = json.optJSONArray(name)

            if (array != null) {
                return array
            }
        }

        return null
    }

    private fun JSONObject.optStringOrNull(
        key: String
    ): String? {
        val value = optString(key, "")
            .trim()

        return value.ifBlank { null }
    }

    private fun JSONObject.optNullableDouble(
        vararg keys: String
    ): Double? {
        for (key in keys) {
            if (!has(key)) continue

            val value = opt(key)

            when (value) {
                is Number -> return value.toDouble()

                is String -> {
                    value.toDoubleOrNull()
                        ?.let { return it }
                }
            }
        }

        return null
    }

    private fun JSONObject.optNullableLong(
        vararg keys: String
    ): Long? {
        for (key in keys) {
            if (!has(key)) continue

            val value = opt(key)

            when (value) {
                is Number -> return value.toLong()

                is String -> {
                    value.toLongOrNull()
                        ?.let { return it }
                }
            }
        }

        return null
    }
}

data class PaymentSnapshot(
    val pricing: PaymentPricing,
    val billing: BillingState,
    val account: Account? = null
)
