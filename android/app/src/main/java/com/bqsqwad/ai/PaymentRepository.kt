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

    // -------------------------------------------------------------------------
    // Pricing / billing
    // -------------------------------------------------------------------------

    suspend fun getPricing(): PaymentPricing =
        withContext(Dispatchers.IO) {
            parsePricing(Backend.pricing())
        }

    suspend fun getBilling(): BillingState =
        withContext(Dispatchers.IO) {
            parseBilling(Backend.billing())
        }

    suspend fun refresh(): PaymentSnapshot =
        withContext(Dispatchers.IO) {

            val pricingResponse =
                Backend.pricing()

            val billingResponse =
                Backend.billing()

            PaymentSnapshot(
                pricing = parsePricing(pricingResponse),
                billing = parseBilling(billingResponse)
            )
        }

    // -------------------------------------------------------------------------
    // Server payment status
    // -------------------------------------------------------------------------

    /**
     * Returns the server-authoritative payment configuration.
     */
    suspend fun getPaymentStatus(): JSONObject =
        withContext(Dispatchers.IO) {
            Backend.paymentStatus()
        }

    /**
     * Returns the user's server-side payment receipts.
     */
    suspend fun getReceipts(): JSONObject =
        withContext(Dispatchers.IO) {
            Backend.paymentReceipts()
        }

    /**
     * Returns the user's recurring subscriptions.
     */
    suspend fun getSubscriptions(): JSONObject =
        withContext(Dispatchers.IO) {
            Backend.subscriptions()
        }

    // -------------------------------------------------------------------------
    // Payment preview
    // -------------------------------------------------------------------------

    /**
     * Gets the authoritative payment preview from the server.
     *
     * The Android app does not calculate:
     * - final price
     * - exchange rate
     * - settlement amount
     * - Paystack amount
     *
     * Those remain server-side.
     */
    suspend fun previewPayment(
        planId: String,
        promoCode: String? = null,
    ): PaymentPreview {

        val response =
            Backend.paymentPreview(
                planId = planId,
                promoCode = promoCode
            )

        return parsePaymentPreview(response)
    }

    // -------------------------------------------------------------------------
    // Hosted Paystack checkout
    // -------------------------------------------------------------------------

    /**
     * Starts the existing server-side Paystack checkout.
     *
     * The server creates the transaction.
     * Android only receives the hosted checkout URL/reference.
     */
    suspend fun startCheckout(
        planId: String,
        promoCode: String? = null,
        autoRenew: Boolean? = null,
    ): CheckoutSession =
        withContext(Dispatchers.IO) {

            val response =
                Backend.startPaymentCheckout(
                    planId = planId,
                    promoCode = promoCode,
                    autoRenew = autoRenew
                )

            parseCheckoutSession(response)
        }

    /**
     * Starts the existing recurring subscription checkout engine.
     */
    suspend fun startSubscriptionCheckout(
        planId: String,
    ): CheckoutSession =
        withContext(Dispatchers.IO) {

            val response =
                Backend.startSubscriptionCheckout(
                    planId = planId
                )

            parseCheckoutSession(response)
        }

    // -------------------------------------------------------------------------
    // Payment confirmation
    // -------------------------------------------------------------------------

    /**
     * Sends the payment reference to the server.
     *
     * IMPORTANT:
     * This does NOT verify Paystack locally.
     *
     * The server performs:
     * - ownership check
     * - Paystack verification
     * - amount/currency validation
     * - idempotency
     * - credit fulfilment
     * - subscription fulfilment
     */
    suspend fun confirmPayment(
        reference: String,
    ): PaymentVerification =
        withContext(Dispatchers.IO) {

            val response =
                Backend.confirmPayment(
                    reference = reference
                )

            parsePaymentVerification(response)
        }

    /**
     * Confirms a recurring subscription payment on the server.
     */
    suspend fun confirmSubscription(
        reference: String,
    ): PaymentVerification =
        withContext(Dispatchers.IO) {

            val response =
                Backend.confirmSubscription(
                    reference = reference
                )

            parsePaymentVerification(response)
        }

    // -------------------------------------------------------------------------
    // Subscription management
    // -------------------------------------------------------------------------

    suspend fun cancelSubscription(
        planId: String,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            Backend.cancelSubscription(
                planId = planId
            )
        }

    suspend fun setAutoRenew(
        enabled: Boolean,
    ): JSONObject =
        withContext(Dispatchers.IO) {

            Backend.setPaymentAutoRenew(
                enabled = enabled
            )
        }

    // -------------------------------------------------------------------------
    // Account / post-payment refresh
    // -------------------------------------------------------------------------

    /**
     * Returns the current server-owned account.
     *
     * Nullable because Backend.account() can legitimately return null
     * when the server cannot load the account.
     */
    suspend fun getAccount(): Account? =
        withContext(Dispatchers.IO) {
            Backend.account()
        }

    /**
     * Refreshes billing + account + pricing after payment.
     */
    suspend fun refreshAfterPayment(): PaymentSnapshot =
        withContext(Dispatchers.IO) {

            val billingResponse =
                Backend.billing()

            val account =
                Backend.account()

            val pricingResponse =
                Backend.pricing()

            PaymentSnapshot(
                pricing = parsePricing(pricingResponse),
                billing = parseBilling(billingResponse),
                account = account
            )
        }

    // -------------------------------------------------------------------------
    // Checkout / callback utilities
    // -------------------------------------------------------------------------

    /**
     * Opens a server-provided HTTPS checkout URL.
     *
     * This only parses the URL.
     * It does not perform payment-provider communication.
     */
    fun checkoutUri(url: String): Uri? {

        if (url.isBlank()) {
            return null
        }

        return runCatching {

            val uri =
                Uri.parse(url)

            if (
                uri.scheme.equals(
                    "https",
                    ignoreCase = true
                ) &&
                !uri.host.isNullOrBlank()
            ) {
                uri
            } else {
                null
            }

        }.getOrNull()
    }

    /**
     * Extracts a reference from the hosted-checkout callback.
     *
     * This is only extraction.
     * Verification remains server-side.
     */
    fun extractPaymentReference(
        uri: Uri?,
    ): String? {

        if (uri == null) {
            return null
        }

        val candidates =
            listOf(
                uri.getQueryParameter(
                    "reference"
                ),
                uri.getQueryParameter(
                    "trxref"
                ),
                uri.getQueryParameter(
                    "ref"
                )
            )

        return candidates
            .asSequence()
            .map {
                it?.trim()
            }
            .firstOrNull {
                !it.isNullOrBlank()
            }
    }

    /**
     * Detects the recurring subscription reference convention
     * already used by the website.
     */
    fun isSubscriptionReference(
        reference: String?,
    ): Boolean {

        return reference
            ?.trim()
            ?.uppercase()
            ?.startsWith("BQSUB-") == true
    }

    /**
     * Determines whether the callback looks like the website's
     * credits callback.
     */
    fun isCreditsCallback(
        uri: Uri?,
    ): Boolean {

        if (uri == null) {
            return false
        }

        return uri.path
            ?.trimEnd('/')
            ?.equals(
                "/credits",
                ignoreCase = true
            ) == true &&
            !extractPaymentReference(uri)
                .isNullOrBlank()
    }

    // -------------------------------------------------------------------------
    // Parsing
    // -------------------------------------------------------------------------

    private fun parsePaymentPreview(
        root: JSONObject,
    ): PaymentPreview {

        val preview =
            root.optJSONObject("preview")
                ?: root

        return PaymentPreview(
            planId =
                preview.optStringOrNull(
                    "planId"
                ),
            planName =
                preview.optStringOrNull(
                    "planName"
                ) ?: preview.optStringOrNull(
                    "name"
                ),
            cycle =
                preview.optStringOrNull(
                    "cycle"
                ),
            listedAmount =
                preview.optNullableDouble(
                    "listedAmount",
                    "price",
                    "amount"
                ),
            listedCurrency =
                preview.optStringOrNull(
                    "listedCurrency",
                    "currency"
                ),
            settlementAmount =
                preview.optNullableDouble(
                    "settlementAmount"
                ),
            settlementCurrency =
                preview.optStringOrNull(
                    "settlementCurrency"
                ),
            converted =
                preview.optBoolean(
                    "converted",
                    false
                ),
            cards =
                preview.optBoolean(
                    "cards",
                    false
                ),
            otherMethods =
                parseStringList(
                    preview.optJSONArray(
                        "otherMethods"
                    )
                )
        )
    }

    private fun parseCheckoutSession(
        root: JSONObject,
    ): CheckoutSession {

        val checkout =
            root.optJSONObject("checkout")
                ?: root

        return CheckoutSession(
            checkoutUrl =
                checkout.optStringOrNull(
                    "checkoutUrl"
                ) ?: checkout.optStringOrNull(
                    "url"
                ),
            reference =
                checkout.optStringOrNull(
                    "reference"
                ),
            receipt =
                checkout.optStringOrNull(
                    "receipt"
                ),
            amount =
                checkout.optNullableDouble(
                    "amount"
                ),
            currency =
                checkout.optStringOrNull(
                    "currency"
                ),
            credits =
                checkout.optNullableLong(
                    "credits"
                ),
            plan =
                checkout.optStringOrNull(
                    "plan"
                )
        )
    }

    private fun parsePaymentVerification(
        root: JSONObject,
    ): PaymentVerification {

        val result =
            root.optJSONObject("result")
                ?: root

        val balanceObject =
            result.optJSONObject(
                "balance"
            )

        return PaymentVerification(
            status =
                result.optString(
                    "status",
                    if (
                        result.optBoolean(
                            "ok",
                            false
                        )
                    ) {
                        "completed"
                    } else {
                        "unknown"
                    }
                ),
            reference =
                result.optStringOrNull(
                    "reference"
                ),
            balance =
                balanceObject?.optNullableLong(
                    "total",
                    "balance"
                ) ?: result.optNullableLong(
                    "balance"
                ),
            purchaseId =
                result.optStringOrNull(
                    "purchaseId"
                ),
            message =
                result.optStringOrNull(
                    "message"
                )
        )
    }

    private fun parsePricing(
        root: JSONObject?,
    ): PaymentPricing {

        val source =
            root ?: JSONObject()

        val pricing =
            source.optJSONObject("pricing")
                ?: source

        val currency =
            pricing.optString(
                "currency",
                "USD"
            ).ifBlank {
                "USD"
            }

        val plans =
            mutableListOf<PaymentPlan>()

        val packages =
            mutableListOf<CreditPackage>()

        val planArray =
            firstArray(
                pricing,
                "plans",
                "subscriptionPlans",
                "subscriptions"
            )

        if (planArray != null) {

            for (
                i in
                0 until planArray.length()
            ) {

                val item =
                    planArray.optJSONObject(i)
                        ?: continue

                plans += parsePlan(item)
            }
        }

        val packageArray =
            firstArray(
                pricing,
                "creditPackages",
                "packages",
                "credits"
            )

        if (packageArray != null) {

            for (
                i in
                0 until packageArray.length()
            ) {

                val item =
                    packageArray.optJSONObject(i)
                        ?: continue

                packages +=
                    parseCreditPackage(item)
            }
        }

        return PaymentPricing(
            currency = currency,
            plans = plans,
            creditPackages = packages
        )
    }

    private fun parsePlan(
        item: JSONObject,
    ): PaymentPlan {

        val features =
            mutableListOf<String>()

        val featureArray =
            item.optJSONArray(
                "features"
            )

        if (featureArray != null) {

            for (
                i in
                0 until featureArray.length()
            ) {

                val value =
                    featureArray.optString(i)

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
                item.optString(
                    "title",
                    "Plan"
                )
            ),
            description = item.optString(
                "description",
                ""
            ),
            monthlyPriceUsd =
                item.optNullableDouble(
                    "monthlyPriceUsd",
                    "monthlyUsd",
                    "monthlyPrice"
                ),
            yearlyPriceUsd =
                item.optNullableDouble(
                    "yearlyPriceUsd",
                    "yearlyUsd",
                    "yearlyPrice"
                ),
            credits =
                item.optNullableLong(
                    "credits",
                    "creditAmount"
                ),
            features = features,
            popular =
                item.optBoolean(
                    "popular",
                    false
                ),
            active =
                item.optBoolean(
                    "active",
                    true
                )
        )
    }

    private fun parseCreditPackage(
        item: JSONObject,
    ): CreditPackage {

        return CreditPackage(
            id = item.optString(
                "id",
                item.optString("slug")
            ),
            name = item.optString(
                "name",
                item.optString(
                    "title",
                    "Credits"
                )
            ),
            credits =
                item.optLong(
                    "credits",
                    item.optLong(
                        "amount",
                        0L
                    )
                ),
            priceUsd =
                item.optNullableDouble(
                    "priceUsd",
                    "usdPrice",
                    "price"
                ),
            description =
                item.optString(
                    "description",
                    ""
                ),
            active =
                item.optBoolean(
                    "active",
                    true
                )
        )
    }

    private fun parseBilling(
        root: JSONObject?,
    ): BillingState {

        val source =
            root ?: JSONObject()

        val billing =
            source.optJSONObject(
                "billing"
            ) ?: source

        val creditsObject =
            billing.optJSONObject(
                "credits"
            )

        val credits =
            when {

                creditsObject != null ->
                    creditsObject.optLong(
                        "total",
                        creditsObject.optLong(
                            "balance",
                            0L
                        )
                    )

                billing.has("credits") ->
                    billing.optLong(
                        "credits",
                        0L
                    )

                else ->
                    0L
            }

        val plan =
            when {

                billing.optString(
                    "plan"
                ).isNotBlank() ->
                    billing.optString(
                        "plan"
                    )

                creditsObject != null ->
                    creditsObject.optString(
                        "plan",
                        "free"
                    )

                else ->
                    "free"
            }

        val subscription =
            billing.optJSONObject(
                "subscription"
            )
                ?: billing.optJSONObject(
                    "currentSubscription"
                )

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
            plan =
                plan.ifBlank {
                    "free"
                },
            subscriptionStatus =
                subscription?.optStringOrNull(
                    "status"
                ),
            subscriptionCycle =
                subscription?.optStringOrNull(
                    "cycle"
                ),
            subscriptionEndsAt =
                subscription?.optStringOrNull(
                    "endsAt"
                )
                    ?: subscription?.optStringOrNull(
                        "endDate"
                    ),
            paymentReady =
                billing.optBoolean(
                    "paymentReady",
                    billing.optBoolean(
                        "ready",
                        false
                    )
                ),
            transactions =
                transactions
        )
    }

    private fun parseTransactions(
        array: JSONArray?,
    ): List<PaymentTransaction> {

        if (array == null) {
            return emptyList()
        }

        val result =
            mutableListOf<PaymentTransaction>()

        for (
            i in
            0 until array.length()
        ) {

            val item =
                array.optJSONObject(i)
                    ?: continue

            result += PaymentTransaction(
                id = item.optString(
                    "id",
                    item.optString(
                        "transactionId"
                    )
                ),
                reference =
                    item.optStringOrNull(
                        "reference"
                    )
                        ?: item.optStringOrNull(
                            "ref"
                        ),
                type = item.optString(
                    "type",
                    "payment"
                ),
                status = item.optString(
                    "status",
                    "unknown"
                ),
                amount =
                    item.optNullableDouble(
                        "amount"
                    ),
                currency =
                    item.optStringOrNull(
                        "currency"
                    ),
                description =
                    item.optStringOrNull(
                        "description"
                    )
                        ?: item.optStringOrNull(
                            "reason"
                        ),
                createdAt =
                    item.optStringOrNull(
                        "createdAt"
                    )
                        ?: item.optStringOrNull(
                            "created_at"
                        )
            )
        }

        return result
    }

    private fun firstArray(
        json: JSONObject,
        vararg names: String,
    ): JSONArray? {

        for (name in names) {

            val array =
                json.optJSONArray(name)

            if (array != null) {
                return array
            }
        }

        return null
    }

    private fun parseStringList(
        array: JSONArray?,
    ): List<String> {

        if (array == null) {
            return emptyList()
        }

        val result =
            mutableListOf<String>()

        for (
            i in
            0 until array.length()
        ) {

            val value =
                array.optString(i)
                    .trim()

            if (value.isNotBlank()) {
                result += value
            }
        }

        return result
    }

    private fun JSONObject.optStringOrNull(
        vararg keys: String,
    ): String? {

        for (key in keys) {

            val value =
                optString(
                    key,
                    ""
                ).trim()

            if (value.isNotBlank()) {
                return value
            }
        }

        return null
    }

    private fun JSONObject.optNullableDouble(
        vararg keys: String,
    ): Double? {

        for (key in keys) {

            if (!has(key)) {
                continue
            }

            when (val value = opt(key)) {

                is Number ->
                    return value.toDouble()

                is String ->
                    value.toDoubleOrNull()
                        ?.let {
                            return it
                        }
            }
        }

        return null
    }

    private fun JSONObject.optNullableLong(
        vararg keys: String,
    ): Long? {

        for (key in keys) {

            if (!has(key)) {
                continue
            }

            when (val value = opt(key)) {

                is Number ->
                    return value.toLong()

                is String ->
                    value.toLongOrNull()
                        ?.let {
                            return it
                        }
            }
        }

        return null
    }
}

/**
 * Server-authoritative payment preview.
 */
data class PaymentPreview(
    val planId: String? = null,
    val planName: String? = null,
    val cycle: String? = null,
    val listedAmount: Double? = null,
    val listedCurrency: String? = null,
    val settlementAmount: Double? = null,
    val settlementCurrency: String? = null,
    val converted: Boolean = false,
    val cards: Boolean = false,
    val otherMethods: List<String> = emptyList(),
)

data class PaymentSnapshot(
    val pricing: PaymentPricing,
    val billing: BillingState,
    val account: Account? = null,
)
