package com.bqsqwad.ai

import android.content.Intent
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
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Security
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
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaymentScreen(
    onBack: () -> Unit = {}
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var pricing by remember { mutableStateOf<PaymentPricing?>(null) }
    var billing by remember { mutableStateOf<BillingState?>(null) }
    var selectedPlan by remember { mutableStateOf<PaymentPlan?>(null) }
    var preview by remember { mutableStateOf<PaymentPreview?>(null) }
    var loading by remember { mutableStateOf(true) }
    var previewLoading by remember { mutableStateOf(false) }
    var checkoutLoading by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }

    suspend fun load() {
        loading = true
        message = null
        try {
            val snapshot = withContext(Dispatchers.IO) {
                PaymentRepository.refresh()
            }
            pricing = snapshot.pricing
            billing = snapshot.billing
            selectedPlan = snapshot.pricing.plans.firstOrNull { it.active }
        } catch (t: Throwable) {
            message = t.message ?: "Unable to load billing information."
        } finally {
            loading = false
        }
    }

    LaunchedEffect(Unit) { load() }

    LaunchedEffect(selectedPlan?.id) {
        val plan = selectedPlan ?: return@LaunchedEffect
        previewLoading = true
        message = null
        try {
            preview = withContext(Dispatchers.IO) {
                PaymentRepository.previewPayment(plan.id)
            }
        } catch (t: Throwable) {
            preview = null
            message = t.message ?: "Unable to calculate the payment."
        } finally {
            previewLoading = false
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Plans & billing", fontWeight = FontWeight.Bold) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Back")
                    }
                }
            )
        }
    ) { padding ->
        if (loading) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                CircularProgressIndicator()
                Spacer(Modifier.height(12.dp))
                Text("Loading live plans…")
            }
            return@Scaffold
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Security, contentDescription = null)
                            Spacer(Modifier.padding(horizontal = 5.dp))
                            Text("Secure server-authorized billing", fontWeight = FontWeight.Bold)
                        }
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "Current plan: ${billing?.plan ?: "free"} • ${billing?.credits ?: 0} credits",
                            style = MaterialTheme.typography.bodyMedium
                        )
                        billing?.subscriptionStatus?.takeIf { it.isNotBlank() }?.let {
                            Text("Subscription: $it")
                        }
                    }
                }
            }

            message?.let { text ->
                item {
                    Card(Modifier.fillMaxWidth()) {
                        Text(
                            text,
                            modifier = Modifier.padding(16.dp),
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            }

            item {
                Text("Choose your plan", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            }

            items(pricing?.plans.orEmpty().filter { it.active }, key = { it.id }) { plan ->
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(plan.name, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                            if (plan.popular) {
                                Text("POPULAR", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                            }
                        }
                        if (plan.description.isNotBlank()) {
                            Spacer(Modifier.height(5.dp))
                            Text(plan.description)
                        }
                        Spacer(Modifier.height(8.dp))
                        plan.monthlyPriceUsd?.let { Text("$${money(it)} / month", fontWeight = FontWeight.Bold) }
                        plan.yearlyPriceUsd?.let { Text("$${money(it)} / year") }
                        plan.credits?.let { Text("$it BQ credits") }
                        if (plan.features.isNotEmpty()) {
                            Spacer(Modifier.height(8.dp))
                            plan.features.take(6).forEach { feature ->
                                Row(verticalAlignment = Alignment.Top) {
                                    Icon(Icons.Default.CheckCircle, contentDescription = null, modifier = Modifier.height(18.dp))
                                    Spacer(Modifier.padding(horizontal = 4.dp))
                                    Text(feature, style = MaterialTheme.typography.bodySmall)
                                }
                                Spacer(Modifier.height(3.dp))
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        Button(
                            onClick = {
                                if (!checkoutLoading) {
                                    selectedPlan = plan
                                    message = null
                                }
                            },
                            enabled = !checkoutLoading,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            if (selectedPlan?.id == plan.id) Text("Selected") else Text("Select plan")
                        }
                    }
                }
            }

            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp)) {
                        Text("Payment preview", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        if (previewLoading) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                CircularProgressIndicator(modifier = Modifier.height(20.dp), strokeWidth = 2.dp)
                                Spacer(Modifier.padding(horizontal = 5.dp))
                                Text("Calculating with the live billing service…")
                            }
                        } else if (preview != null) {
                            preview!!.listedAmount?.let {
                                Text("Listed amount: ${amountText(preview!!.listedCurrency, it)}")
                            }
                            preview!!.settlementAmount?.let {
                                Text("Settlement amount: ${amountText(preview!!.settlementCurrency, it)}")
                            }
                            Text("Cards enabled: ${if (preview!!.cards) "Yes" else "No"}")
                            if (preview!!.otherMethods.isNotEmpty()) {
                                Text("Other methods: ${preview!!.otherMethods.joinToString()}")
                            }
                        } else {
                            Text("Select a plan to preview checkout.")
                        }
                    }
                }
            }

            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp)) {
                        Text("Secure checkout", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(6.dp))
                        Text("All payment methods enabled by the server/provider are handled by the hosted checkout. Android does not hard-code provider credentials or payment amounts.")
                        Spacer(Modifier.height(10.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.Lock, contentDescription = null)
                            Spacer(Modifier.padding(horizontal = 4.dp))
                            Text("Server verification before account crediting")
                        }
                    }
                }
            }

            item {
                Button(
                    onClick = {
                        val plan = selectedPlan ?: return@Button
                        checkoutLoading = true
                        message = null
                        scope.launch {
                            try {
                                val session = withContext(Dispatchers.IO) {
                                    PaymentRepository.startCheckout(plan.id)
                                }
                                val uri = PaymentRepository.checkoutUri(session.authorizationUrl)
                                    ?: throw IllegalStateException("The billing service returned an invalid checkout URL.")
                                context.startActivity(Intent(Intent.ACTION_VIEW, uri))
                            } catch (t: Throwable) {
                                message = t.message ?: "Unable to start secure checkout."
                            } finally {
                                checkoutLoading = false
                            }
                        }
                    },
                    enabled = selectedPlan != null && !previewLoading && !checkoutLoading,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp)
                ) {
                    if (checkoutLoading) CircularProgressIndicator(strokeWidth = 2.dp)
                    else Text("Continue to secure checkout", fontWeight = FontWeight.Bold)
                }
            }

            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

private fun money(value: Double): String =
    String.format(Locale.US, "%.2f", value)

private fun amountText(currency: String?, value: Double): String =
    "${currency?.takeIf { it.isNotBlank() } ?: ""} ${money(value)}".trim()
