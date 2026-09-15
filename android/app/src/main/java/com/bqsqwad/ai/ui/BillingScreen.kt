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
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.OpenInBrowser
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.PaymentPlan
import com.bqsqwad.ai.PaymentPricing
import com.bqsqwad.ai.PaymentRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@OptIn(ExperimentalMaterial3Api::class)
@androidx.compose.runtime.Composable
fun BillingScreen(
    onBack: () -> Unit,
) {
    val context = LocalContext.current

    var pricing by remember { mutableStateOf<PaymentPricing?>(null) }
    var billingText by remember { mutableStateOf("Loading your billing status…") }
    var loading by remember { mutableStateOf(true) }
    var busyPlanId by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    suspend fun refresh() {
        loading = true
        error = null
        try {
            val snapshot = withContext(Dispatchers.IO) {
                PaymentRepository.refresh()
            }
            pricing = snapshot.pricing
            billingText = buildString {
                append("Current plan: ")
                append(snapshot.billing.plan.ifBlank { "free" })
                append(" • ")
                append(snapshot.billing.credits)
                append(" credits")
                snapshot.billing.subscriptionStatus
                    ?.takeIf { it.isNotBlank() }
                    ?.let {
                        append(" • ")
                        append(it)
                    }
            }
        } catch (t: Throwable) {
            error = t.message ?: "Could not load billing information."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(Unit) {
        refresh()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Plans & billing") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Back")
                    }
                }
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Spacer(Modifier.height(8.dp))
                Text(
                    text = "Billing",
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = billingText,
                    style = MaterialTheme.typography.bodyMedium
                )
            }

            error?.let { message ->
                item {
                    Card(Modifier.fillMaxWidth()) {
                        Text(
                            text = message,
                            modifier = Modifier.padding(16.dp),
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            }

            if (loading && pricing == null) {
                item {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        CircularProgressIndicator()
                    }
                }
            }

            val plans = pricing?.plans.orEmpty().filter { it.active }
            if (plans.isEmpty() && !loading) {
                item {
                    Card(Modifier.fillMaxWidth()) {
                        Text(
                            "No active plans were returned by the billing service.",
                            modifier = Modifier.padding(16.dp)
                        )
                    }
                }
            }

            items(plans, key = { it.id }) { plan ->
                PlanCard(
                    plan = plan,
                    currency = pricing?.currency ?: "USD",
                    busy = busyPlanId == plan.id,
                    onSubscribe = {
                        busyPlanId = plan.id
                        error = null
                        kotlinx.coroutines.MainScope().launch {
                            try {
                                val checkout = PaymentRepository.startCheckout(plan.id)
                                val uri = PaymentRepository.checkoutUri(checkout.authorizationUrl)
                                    ?: throw IllegalStateException("The billing service returned an invalid checkout URL.")
                                context.startActivity(
                                    Intent(Intent.ACTION_VIEW, uri).apply {
                                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                    }
                                )
                            } catch (t: Throwable) {
                                error = t.message ?: "Could not start checkout."
                            } finally {
                                busyPlanId = null
                            }
                        }
                    }
                )
            }

            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            "Payment methods",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.SemiBold
                        )
                        Spacer(Modifier.height(6.dp))
                        Text(
                            "The checkout page shows every payment method currently enabled by the server/provider for your account and currency. The app does not hard-code or process payment credentials.",
                            style = MaterialTheme.typography.bodyMedium
                        )
                        Spacer(Modifier.height(10.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.OpenInBrowser, contentDescription = null)
                            Spacer(Modifier.padding(horizontal = 4.dp))
                            Text("Secure hosted checkout")
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(20.dp)) }
        }
    }
}

@androidx.compose.runtime.Composable
private fun PlanCard(
    plan: PaymentPlan,
    currency: String,
    busy: Boolean,
    onSubscribe: () -> Unit,
) {
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    plan.name,
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )
                if (plan.popular) {
                    Text(
                        "Popular",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }

            if (plan.description.isNotBlank()) {
                Spacer(Modifier.height(4.dp))
                Text(plan.description, style = MaterialTheme.typography.bodyMedium)
            }

            Spacer(Modifier.height(10.dp))
            plan.monthlyPriceUsd?.let {
                Text("Monthly: $currency ${formatAmount(it)}")
            }
            plan.yearlyPriceUsd?.let {
                Text("Yearly: $currency ${formatAmount(it)}")
            }
            plan.credits?.let {
                Text("Credits: $it")
            }

            plan.features.take(5).forEach { feature ->
                Spacer(Modifier.height(4.dp))
                Row(verticalAlignment = Alignment.Top) {
                    Icon(
                        Icons.Default.CheckCircle,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary
                    )
                    Spacer(Modifier.padding(horizontal = 4.dp))
                    Text(feature, style = MaterialTheme.typography.bodySmall)
                }
            }

            Spacer(Modifier.height(12.dp))
            Button(
                onClick = onSubscribe,
                enabled = !busy,
                modifier = Modifier.fillMaxWidth()
            ) {
                if (busy) {
                    CircularProgressIndicator(strokeWidth = 2.dp)
                } else {
                    Text("Continue to secure checkout")
                }
            }
        }
    }
}

private fun formatAmount(value: Double): String =
    if (value % 1.0 == 0.0) value.toLong().toString()
    else String.format(java.util.Locale.US, "%.2f", value)
