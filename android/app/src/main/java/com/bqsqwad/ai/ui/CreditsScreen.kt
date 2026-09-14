package com.bqsqwad.ai.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.Backend
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/** A plan exactly as the server published it — never priced on the phone. */
private data class Plan(
    val id: String,
    val name: String,
    val period: String,
    val price: Double,
    val credits: Double,
    val currency: String,
)

private data class Receipt(
    val title: String,
    val detail: String,
)

private fun readPlans(pricing: JSONObject?): List<Plan> {
    if (pricing == null) return emptyList()
    val currency = pricing.optString("currency", "USD").ifBlank { "USD" }
    val out = mutableListOf<Plan>()
    val array: JSONArray = pricing.optJSONArray("subscriptions") ?: JSONArray()
    for (i in 0 until array.length()) {
        val plan = array.optJSONObject(i) ?: continue
        if (!plan.optBoolean("enabled", false)) continue
        out += Plan(
            id = plan.optString("id"),
            name = plan.optString("name"),
            period = plan.optString("period"),
            price = plan.optDouble("price", 0.0),
            credits = plan.optDouble("credits", 0.0),
            currency = currency,
        )
    }
    return out.filter { it.id.isNotBlank() }
}

private fun readReceipts(billing: JSONObject?): List<Receipt> {
    if (billing == null) return emptyList()
    val array: JSONArray = billing.optJSONArray("receipts") ?: JSONArray()
    val out = mutableListOf<Receipt>()
    for (i in 0 until array.length()) {
        val r = array.optJSONObject(i) ?: continue
        val amount = r.optDouble("amount", 0.0)
        val currency = r.optString("currency", "")
        val status = r.optString("status", "")
        out += Receipt(
            title = r.optString("planName").ifBlank { r.optString("receiptNo") },
            detail = "$currency ${"%.2f".format(amount)} · $status",
        )
    }
    return out
}

/**
 * Credits, plans and receipts.
 *
 * Everything shown here is read live from BQ Sqwad AI: the balance, the plan
 * prices and the receipts are the same records the website shows. Paying opens
 * the payment provider's own secure page; the app never sees card details and
 * never adds credits itself — the server checks the payment first.
 */
@Composable
fun CreditsScreen(
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var loading by remember { mutableStateOf(true) }
    var plans by remember { mutableStateOf<List<Plan>>(emptyList()) }
    var receipts by remember { mutableStateOf<List<Receipt>>(emptyList()) }
    var balance by remember { mutableStateOf<Double?>(null) }
    var plan by remember { mutableStateOf("") }
    var busyPlanId by remember { mutableStateOf<String?>(null) }
    var pendingReference by remember { mutableStateOf<String?>(null) }
    var message by remember { mutableStateOf<String?>(null) }

    suspend fun refresh() {
        val pricing = runCatching { Backend.pricing() }.getOrNull()
        val billing = runCatching { Backend.billing() }.getOrNull()
        plans = readPlans(pricing)
        receipts = readReceipts(billing)
        balance = billing?.optJSONObject("credits")?.optDouble("total")
        plan = billing?.optJSONObject("entitlements")?.optString("planName").orEmpty()
        loading = false
    }

    LaunchedEffect(Unit) { refresh() }

    Surface(modifier = Modifier.fillMaxSize()) {

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(20.dp)
        ) {

            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "Credits & plans",
                        style = MaterialTheme.typography.headlineSmall
                    )
                    TextButton(onClick = onBack) { Text("Back") }
                }

                Spacer(modifier = Modifier.height(12.dp))

                Text(
                    text = balance?.let { "You have ${"%.2f".format(it)} credits" }
                        ?: "Checking your balance…",
                    style = MaterialTheme.typography.titleMedium
                )

                if (plan.isNotBlank()) {
                    Text(
                        text = "Current plan: $plan",
                        style = MaterialTheme.typography.bodyMedium
                    )
                }

                Spacer(modifier = Modifier.height(20.dp))
            }

            if (loading) {
                item { CircularProgressIndicator() }
            }

            items(plans.size) { index ->

                val item = plans[index]

                Card(modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp)) {

                    Column(modifier = Modifier.padding(16.dp)) {

                        Text(
                            text = "${item.name} · ${item.period}",
                            style = MaterialTheme.typography.titleMedium
                        )

                        Text(
                            text = "${item.currency} ${"%.2f".format(item.price)} · " +
                                "${"%.0f".format(item.credits)} credits",
                            style = MaterialTheme.typography.bodyMedium
                        )

                        Spacer(modifier = Modifier.height(12.dp))

                        Button(
                            enabled = busyPlanId == null,
                            onClick = {
                                busyPlanId = item.id
                                message = null
                                scope.launch {
                                    val session = runCatching {
                                        Backend.startCheckout(
                                            kind = "subscription",
                                            planId = item.id,
                                        )
                                    }.getOrNull()

                                    busyPlanId = null

                                    val url = session?.optString("checkoutUrl").orEmpty()
                                    val error = session?.optString("error").orEmpty()

                                    if (url.startsWith("https://")) {
                                        pendingReference =
                                            session?.optString("reference")?.ifBlank { null }
                                        message =
                                            "Finish the payment, then come back and tap " +
                                                "“I have paid”."
                                        runCatching {
                                            context.startActivity(
                                                Intent(Intent.ACTION_VIEW, Uri.parse(url))
                                            )
                                        }.onFailure {
                                            message =
                                                "We could not open the payment page on this " +
                                                    "device."
                                        }
                                    } else {
                                        message = error.ifBlank {
                                            "We could not start that payment. Please try again."
                                        }
                                    }
                                }
                            }
                        ) {
                            Text(
                                if (busyPlanId == item.id) "Opening payment…" else "Subscribe"
                            )
                        }
                    }
                }
            }

            if (pendingReference != null) {
                item {
                    OutlinedButton(
                        modifier = Modifier.fillMaxWidth(),
                        onClick = {
                            val reference = pendingReference ?: return@OutlinedButton
                            message = "Checking your payment…"
                            scope.launch {
                                val result = runCatching {
                                    Backend.confirmCheckout(reference)
                                }.getOrNull()

                                when (result?.optString("status")) {
                                    "completed" -> {
                                        pendingReference = null
                                        message = "Payment confirmed. Your credits are ready."
                                        refresh()
                                    }
                                    "processing" -> {
                                        message =
                                            "The payment has not completed yet. Try again in a " +
                                                "moment."
                                    }
                                    "failed" -> {
                                        pendingReference = null
                                        message = "That payment did not go through."
                                    }
                                    else -> {
                                        message = result?.optString("error")?.ifBlank { null }
                                            ?: "We could not check that payment right now."
                                    }
                                }
                            }
                        }
                    ) {
                        Text("I have paid")
                    }
                }
            }

            if (message != null) {
                item {
                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = message ?: "",
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }

            item {
                Spacer(modifier = Modifier.height(24.dp))
                Divider()
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = "Receipts",
                    style = MaterialTheme.typography.titleMedium
                )
                Spacer(modifier = Modifier.height(8.dp))
                if (receipts.isEmpty() && !loading) {
                    Text(
                        text = "No payments yet.",
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }

            items(receipts.size) { index ->
                val receipt = receipts[index]
                Column(modifier = Modifier.padding(vertical = 8.dp)) {
                    Text(
                        text = receipt.title,
                        style = MaterialTheme.typography.bodyLarge
                    )
                    Text(
                        text = receipt.detail,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }
    }
}
